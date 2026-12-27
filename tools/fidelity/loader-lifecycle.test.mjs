import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';

const code=ts.transpileModule(readFileSync(new URL('../../components/ui/PortfolioLoader.tsx',import.meta.url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const jsx=(type,props)=>({type,props}),runtime={jsx,jsxs:jsx,Fragment:'fragment'};
class Target {
 listeners=new Map();
 addEventListener(name,fn){this.listeners.set(name,fn)}
 removeEventListener(name,fn){if(this.listeners.get(name)===fn)this.listeners.delete(name)}
 fire(name){this.listeners.get(name)?.()}
}
const flat=tree=>{const rows=[];function add(n){if(Array.isArray(n))return n.forEach(add);if(!n?.props)return;rows.push(n);add(n.props.children)}add(tree);return rows};
function fixture({hidden=false,reduced=false,contextFails=false,idl=true}={}){
 const win=new Target(),doc=new Target(),media=new Target(),classes=new Set(),timers=new Map(),frames=new Map(),idles=new Map(),listeners=new Set(),draws={calls:0,gradients:0,allocations:0};
 let id=0,now=100,ready=false,si=0,ri=0,ei=0,state=[],refs=[],effects=[],pending=[];
 doc.hidden=hidden;doc.body={style:{overflow:'auto'},dataset:{},classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)}};doc.fonts={ready:Promise.resolve()};
 media.matches=reduced;Object.assign(win,{innerWidth:390,innerHeight:844,devicePixelRatio:2,matchMedia:()=>media});
 const setTimer=(fn,ms=0)=>{const k=++id;timers.set(k,{fn,at:now+ms});return k};const clearTimer=k=>timers.delete(k);
 const requestFrame=fn=>{const k=++id;frames.set(k,fn);return k};const cancelFrame=k=>frames.delete(k);
 if(idl){win.requestIdleCallback=fn=>{const k=++id;idles.set(k,fn);return k};win.cancelIdleCallback=k=>idles.delete(k)}
 const gradient={addColorStop(){}};
 const context=new Proxy({createRadialGradient(){draws.gradients++;return gradient},clearRect(){draws.calls++}}, {get:(o,k)=>k in o?o[k]:(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 let width=0,height=0;const canvas={style:{},get width(){return width},set width(v){width=v;draws.allocations++},get height(){return height},set height(v){height=v;draws.allocations++},getContext(){if(contextFails)throw Error('mock blocked canvas');return context}};
 const ring={style:{}},display={textContent:''},React={useState:v=>{const i=si++;if(!(i in state))state[i]=typeof v==='function'?v():v;return [state[i],v=>state[i]=typeof v==='function'?v(state[i]):v]},useRef:v=>refs[ri++]??={current:v},useEffect:(fn,dep)=>{const i=ei++;if(effects[i]&&dep.length===effects[i].dep.length&&dep.every((v,j)=>Object.is(v,effects[i].dep[j])))return;pending.push(()=>{effects[i]?.cleanup?.();effects[i]={dep,cleanup:fn()}})}};
 const intro={markIntroReady(){if(ready)return;ready=true;for(const cb of [...listeners])cb()},subscribeIntro(fn){listeners.add(fn);return()=>listeners.delete(fn)}};
 const exports={},styles=new Proxy({},{get:(_,name)=>String(name)});
 vm.runInNewContext(code,{exports,window:win,document:doc,performance:{now:()=>now},setTimeout:setTimer,clearTimeout:clearTimer,requestAnimationFrame:requestFrame,cancelAnimationFrame:cancelFrame,queueMicrotask:fn=>fn(),console,require:id=>id==='react'?React:id==='react/jsx-runtime'?runtime:id==='@/lib/intro'?intro:id.endsWith('.css')?{__esModule:true,default:styles}:null});
 function render(){si=ri=ei=0;pending=[];const tree=exports.PortfolioLoader();for(const n of flat(tree)){if(n.props.ref){n.props.ref.current=n.type==='canvas'?canvas:n.type==='circle'?ring:display}}if(!tree&&refs[0])refs[0].current=null;pending.forEach(fn=>fn());return tree;}
 function tickTimer(ms){const target=now+ms;for(let count=0;count<500;count++){const tasks=[...timers.entries()].filter(([,v])=>v.at<=target).sort((a,b)=>a[1].at-b[1].at);if(!tasks.length)break;const [k,t]=tasks[0];timers.delete(k);now=t.at;t.fn();render()}now=target}
 function runIdle(){for(const [k,fn] of [...idles]){idles.delete(k);fn()}render()}
 function frame(ms=34){now+=ms;for(const [k,fn] of [...frames]){frames.delete(k);fn(now)}render()}
 const dispose=()=>effects.forEach(e=>e.cleanup?.());
 return {win,doc,media,canvas,classes,timers,frames,idles,listeners,draws,render,tickTimer,runIdle,frame,intro,dispose,ready:()=>ready};
}

test('the original normal shatter completes and releases all intro resize/visibility handlers, backing store, timers and RAF',async()=>{
 const f=fixture();assert.ok(f.render());assert.equal(f.doc.body.style.overflow,'hidden');assert.equal(f.canvas.width,390);
 f.runIdle();f.frame();assert.ok(f.draws.calls>0);assert.ok(f.frames.size);
 await Promise.resolve();f.tickTimer(5000);
 assert.equal(f.render(),null);assert.ok(f.ready());assert.equal(f.doc.body.style.overflow,'auto');assert.equal(f.classes.size,0);
 assert.equal(f.canvas.width,1);assert.equal(f.canvas.height,1);assert.equal(f.frames.size+f.timers.size+f.idles.size+f.listeners.size,0);
 assert.ok(!f.win.listeners.has('resize')&&!f.doc.listeners.has('visibilitychange')&&!f.media.listeners.has('change'));
 const allocated=f.draws.allocations;f.win.innerWidth=844;f.win.fire('resize');assert.equal(f.draws.allocations,allocated);f.dispose();
});

test('same-size resize does no work, hidden loader pauses frames, visible resize catches orientation, hard/failsafe handoff cleans up',()=>{
 const f=fixture();f.render();f.runIdle();f.frame();
 const before=f.draws.allocations;f.win.fire('resize');assert.equal(f.draws.allocations,before);
 f.doc.hidden=true;f.doc.fire('visibilitychange');assert.equal(f.frames.size,0);
 f.win.innerWidth=844;f.win.innerHeight=390;f.win.fire('resize');assert.equal(f.draws.allocations,before);
 f.doc.hidden=false;f.doc.fire('visibilitychange');assert.ok(f.frames.size);assert.ok(f.draws.allocations>before);assert.equal(f.canvas.width,1055);
 f.intro.markIntroReady();f.render();f.tickTimer(200);assert.equal(f.render(),null);assert.equal(f.frames.size+f.idles.size+f.timers.size,0);assert.equal(f.canvas.width,1);
});

test('motion reduction during the intro clears pending animation and unlocks without replaying the shatter',()=>{
 const f=fixture({idl:false});f.render();f.frame();assert.ok(f.frames.size);
 f.media.matches=true;f.media.fire('change');f.render();assert.ok(f.ready());assert.equal(f.doc.body.style.overflow,'auto');
 assert.equal(f.frames.size+f.idles.size,0);f.tickTimer(200);assert.equal(f.render(),null);assert.equal(f.timers.size,0);
});

test('a reduced-motion static canvas redraws on visible orientation changes; blocked canvas cannot trap the page',async()=>{
 const f=fixture({reduced:true});f.render();assert.equal(f.frames.size+f.idles.size,0);
 const before=f.draws.calls;f.win.innerWidth=844;f.win.innerHeight=390;f.win.fire('resize');assert.ok(f.draws.calls>before);
 await Promise.resolve();f.tickTimer(1000);assert.equal(f.render(),null);
 const blocked=fixture({contextFails:true});blocked.render();assert.equal(blocked.frames.size+blocked.idles.size,0);await Promise.resolve();blocked.tickTimer(5000);assert.equal(blocked.render(),null);assert.ok(blocked.ready());assert.equal(blocked.doc.body.style.overflow,'auto');
});

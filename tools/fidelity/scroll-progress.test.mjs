// Executes the real root progress-bar effect. No browser/network/account IO.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=readFileSync(new URL('../../components/ui/ScrollProgress.tsx',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const jsx=(type,props)=>({type,props});
function rig({ro=true,mo=true,roFault=null,moFault=null}={}) {
 const win=new EventTarget(),doc={},roList=[],moList=[],frames=new Map(),timers=new Map();
 let height=1844,reads=0,loader=false,id=0,effect,cleanup;
 const root={get scrollHeight(){reads++;return height;}};
 Object.assign(doc,{documentElement:root,body:{classList:{contains:()=>loader}}});
 const raf=fn=>{frames.set(++id,fn);return id};
 Object.assign(win,{innerHeight:844,scrollY:0,requestAnimationFrame:raf});
 class RO{
  constructor(cb){if(roFault==='constructor')throw Error('RO unavailable');this.cb=cb;this.disconnected=false;this.targets=[];roList.push(this)}
  observe(target){this.targets.push(target);if(roFault==='observe'&&this.targets.length===2)throw Error('partial RO failure')}
  disconnect(){this.disconnected=true}
 }
 class MO{
  constructor(cb){if(moFault==='constructor')throw Error('MO unavailable');this.cb=cb;this.disconnected=false;moList.push(this)}
  observe(target){this.target=target;if(moFault==='observe')throw Error('partial MO failure')}
  disconnect(){this.disconnected=true}
 }
 const react={useRef:current=>({current}),useEffect:fn=>{effect=fn}};
 const exports={},imports={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'}};
 vm.runInNewContext(code,{exports,require:id=>imports[id],window:win,document:doc,
  ...(ro?{ResizeObserver:RO}:{}),...(mo?{MutationObserver:MO}:{}),
  cancelAnimationFrame:n=>frames.delete(n),setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:n=>timers.delete(n),
 });
 const view=exports.ScrollProgress(),bar={style:{}};view.props.children.props.ref.current=bar;cleanup=effect();
 function flush(){const list=[...frames.values()];frames.clear();for(const fn of list)fn(0)}
 const emit=name=>win.dispatchEvent(new Event(name));
 return {win,bar,frames,timers,roList,moList,flush,
  get reads(){return reads},get percent(){return Number(bar.style.transform?.match(/scaleX\(([^)]+)\)/)?.[1])},
  height(v){height=v},loader(v){loader=v},scroll(v){win.scrollY=v;emit('scroll')},resize(){emit('resize')},
  fireTimers(){const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn())},
  stop(){cleanup()},remount(){cleanup();cleanup=effect()},
 };
}

test('healthy progress caches document dimensions outside native scroll frames and updates for actual lazy growth',()=>{
 const f=rig();f.flush();assert.equal(f.percent,0);const initial=f.reads;
 for(let n=0;n<15;n++)f.scroll(500);
 assert.equal(f.frames.size,1);f.flush();assert.equal(f.percent,.5);assert.equal(f.reads,initial);
 f.height(2844);f.roList[0].cb();f.moList[0].cb();assert.equal(f.frames.size,1);
 f.flush();f.flush();assert.equal(f.percent,.25);assert.equal(f.reads,initial+1);
 f.loader(true);for(let n=0;n<15;n++)f.moList[0].cb();assert.equal(f.frames.size,0);
 f.loader(false);f.stop();assert.equal(f.roList[0].disconnected,true);assert.equal(f.moList[0].disconnected,true);
});
for(const failures of [{roFault:'constructor'},{roFault:'observe'},{moFault:'constructor'},{moFault:'observe'},{roFault:'observe',moFault:'observe'},{ro:false,mo:false}]){
 test('broken '+JSON.stringify(failures)+' progress uses one truthful native-scroll measurement and safely releases partial observation',()=>{
  const f=rig(failures);f.flush();const initial=f.reads;
  if(failures.roFault==='observe'){assert.equal(f.roList[0].disconnected,true);assert.equal(f.roList[0].targets.length,2);f.roList[0].cb();}
  if(failures.moFault==='observe'){assert.equal(f.moList[0].disconnected,true);f.moList[0].cb();}
  assert.equal(f.frames.size,0,'callback from a rejected observer is ignored');
  f.height(2844);for(let n=0;n<20;n++)f.scroll(1000);assert.equal(f.frames.size,1);f.flush();
  assert.equal(f.percent,.5);assert.equal(f.reads,initial+1);
  f.height(3844);f.resize();f.fireTimers();f.flush();f.flush();assert.equal(f.percent,1/3);
  f.stop();assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);
  f.scroll(1600);f.roList.forEach(o=>o.cb());f.moList.forEach(o=>o.cb());assert.equal(f.frames.size,0);
 });
}
test('effect re-admission clears old queued frame ownership instead of carrying a stale ref across StrictMode cleanup',()=>{
 const f=rig({roFault:'observe'});const stale=[...f.frames.values()][0];f.remount();assert.equal(f.frames.size,1);
 stale();f.scroll(500);assert.equal(f.frames.size,1);f.flush();assert.equal(f.percent,.5);f.stop();
});

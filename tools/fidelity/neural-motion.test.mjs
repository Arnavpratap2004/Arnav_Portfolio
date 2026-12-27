// Source-executed lifecycle regression of the exact canvas component. The
// drawing context is a counting double, not real GPU/battery instrumentation.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {limitedConnection} from '../../lib/chapter-admission.mjs';
import {ambientPaintPaused,watchAmbientPause} from '../../lib/decorative-renderer.mjs';

const source=readFileSync(new URL('../../components/ui/NeuralCanvas.tsx',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const jsx=(type,props)=>({type,props:props??{}});
function fixture({reduce=false,hidden=false,observerAvailable=true,contextFailure=false,saver=false,ambientAvailable=true,resizeAvailable=true,observerThrows=false,ioObserveThrows=false,roObserveThrows=false}={}){
 const win=new EventTarget(),motion=new EventTarget(),doc=new EventTarget(),network=new EventTarget();motion.matches=reduce;doc.hidden=hidden;
 Object.assign(network,{saveData:saver,effectiveType:'4g'});
 const classes=new Set(),bodyClasses=new Set();
 doc.documentElement={classList:{contains:c=>classes.has(c)}};doc.body={classList:{contains:c=>bodyClasses.has(c)}};doc.defaultView=win;
 Object.assign(win,{innerWidth:390,innerHeight:844,devicePixelRatio:2,matchMedia:()=>motion,navigator:{hardwareConcurrency:4,connection:network}});
 const frames=new Map(),timers=new Map();
 let nextId=0,clock=0,draws=0,resizes=0,effect,observer,cleanup,resizeObserver,contextLost=false,drawThrows=false;
 const ambientObservers=[],points=[];let latestPoints=[];
 const raf=fn=>{frames.set(++nextId,fn);return nextId;};const cancel=n=>frames.delete(n);
 const setTimeout=fn=>{timers.set(++nextId,fn);return nextId;};const clearTimeout=n=>timers.delete(n);
 const ctx=new Proxy({
  createLinearGradient:()=>({addColorStop(){}}),
  clearRect(){if(drawThrows)throw Error('injected 2D draw failure');draws++;latestPoints=[];points.push(latestPoints);},
  arc(x,y,r){if(r<=3)latestPoints.push([x,y]);},
  isContextLost(){return contextLost;},
  setTransform(){resizes++;},
 },{get:(obj,k)=>k in obj?obj[k]:(()=>{})});
 const parentElement={clientWidth:390,clientHeight:944};
 const canvas=new EventTarget();Object.assign(canvas,{parentElement,style:{},width:0,height:0,getContext(){if(contextFailure)throw Error('canvas unavailable');return ctx;}});
 const react={memo:fn=>fn,useRef:current=>({current}),useEffect:fn=>{effect=fn;}};
 const Observer=class {
  constructor(callback){if(observerThrows)throw Error('observer unavailable');observer={callback,disconnected:false,target:null};}
  observe(target){observer.target=target;if(ioObserveThrows)throw Error('partial IO observe failure');}
  disconnect(){observer.disconnected=true;}
 };
 const Resize=class {
  constructor(callback){resizeObserver={callback,disconnected:false};}
  observe(){if(roObserveThrows)throw Error('partial RO observe failure');}
  disconnect(){resizeObserver.disconnected=true;}
 };
 const Ambient=class {
  constructor(callback){this.callback=callback;this.disconnected=false;ambientObservers.push(this);}
  observe(){}
  disconnect(){this.disconnected=true;}
 };
 if(ambientAvailable)win.MutationObserver=Ambient;
 const exports={};
 const imports={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'@/lib/chapter-admission.mjs':{limitedConnection},'@/lib/decorative-renderer.mjs':{ambientPaintPaused,watchAmbientPause}};
 vm.runInNewContext(code,{exports,require:n=>imports[n],window:win,document:doc,navigator:win.navigator,
  performance:{now:()=>clock},requestAnimationFrame:raf,cancelAnimationFrame:cancel,setTimeout,clearTimeout,
  ...(observerAvailable?{IntersectionObserver:Observer}:{}),...(resizeAvailable?{ResizeObserver:Resize}:{}),
 });
 const view=exports.default();view.props.ref.current=canvas;cleanup=effect();
 const emit=(target,name)=>target.dispatchEvent(new Event(name));
 return {frames,timers,canvas,parentElement,observer,resizeObserver,ambientObservers,context:ctx,points,
  get draws(){return draws},get resizes(){return resizes},
  enter(){observer?.callback([{isIntersecting:true}]);},leave(){observer?.callback([{isIntersecting:false}]);},
  changeMotion(v){motion.matches=v;emit(motion,'change');},
  changeSaver(v,notify=true){network.saveData=v;if(notify)emit(network,'change');},
  setAmbient(kind,v){const set=kind==='scroll'?classes:bodyClasses,name=kind==='scroll'?'is-scrolling':'portfolio-loader-active';if(v)set.add(name);else set.delete(name);for(const o of ambientObservers)if(!o.disconnected)o.callback([]);},
  loseContext(notify=true){contextLost=true;if(notify)emit(canvas,'contextlost');},
  restoreContext(){contextLost=false;emit(canvas,'contextrestored');},
  failDraw(){drawThrows=true;},

  changeHidden(v){doc.hidden=v;emit(doc,'visibilitychange');},
  resize(width,height,viewportWidth=win.innerWidth,dpr=win.devicePixelRatio,windowEvent=true){
   parentElement.clientWidth=width;parentElement.clientHeight=height;win.innerWidth=viewportWidth;win.devicePixelRatio=dpr;
   if(windowEvent)emit(win,'resize');resizeObserver?.callback([]);
  },
  frame(){clock+=50;const work=[...frames.values()];frames.clear();work.forEach(fn=>fn(clock));},
  fireResize(){const work=[...timers.values()];timers.clear();work.forEach(fn=>fn());},
  dispose(){cleanup?.();},
 };
}

test('default original neural field keeps drawing only while visible',()=>{
 const f=fixture();assert.equal(f.frames.size,0);f.enter();assert.equal(f.frames.size,1);
 f.frame();f.frame();assert.equal(f.draws,2);assert.equal(f.frames.size,1);
 f.leave();assert.equal(f.frames.size,0);f.frame();assert.equal(f.draws,2);f.enter();f.frame();assert.equal(f.draws,3);
 f.dispose();assert.equal(f.frames.size,0);
});
test('the actual active neural canvas freezes its existing pixels immediately on live OS reduced-motion change and resumes once',()=>{
 const f=fixture();f.enter();f.frame();assert.equal(f.draws,1);assert.equal(f.frames.size,1);
 f.changeMotion(true);assert.equal(f.frames.size,0);f.frame();f.frame();assert.equal(f.draws,1);
 f.changeMotion(false);assert.equal(f.frames.size,1);f.changeMotion(false);assert.equal(f.frames.size,1);
 f.frame();assert.equal(f.draws,2);assert.equal(f.frames.size,1);f.dispose();
});
test('initial reduced motion and visible resize each require just a single still paint',()=>{
 const f=fixture({reduce:true});f.enter();f.frame();assert.equal(f.draws,1);assert.equal(f.frames.size,0);
 f.resize(360,800);f.resize(430,930);assert.equal(f.timers.size,1);
 f.fireResize();assert.equal(f.canvas.width,860);assert.equal(f.canvas.height,1860);assert.equal(f.frames.size,1);
 f.frame();f.frame();assert.equal(f.draws,2);assert.equal(f.frames.size,0);f.leave();f.enter();assert.equal(f.frames.size,0);
 f.dispose();
});
test('hidden motion change never draws or allocates a resize; visibility restoration uses the fresh policy',()=>{
 const f=fixture();f.enter();f.frame();f.changeHidden(true);assert.equal(f.frames.size,0);
 f.changeMotion(true);f.resize(420,950);assert.equal(f.timers.size,0);assert.equal(f.resizes,1);
 f.frame();assert.equal(f.draws,1);f.changeHidden(false);assert.equal(f.resizes,2);assert.equal(f.frames.size,1);
 f.frame();assert.equal(f.draws,2);assert.equal(f.frames.size,0);
 f.changeMotion(false);assert.equal(f.frames.size,1);f.dispose();
});
test('unmounted or hidden callbacks cannot draw; cleanup disconnects observers and empties all outstanding work',()=>{
 const f=fixture();f.enter();f.frame();const stale=[...f.frames.values()][0];const before=f.draws;
 f.changeHidden(true);stale(150);assert.equal(f.draws,before);assert.equal(f.frames.size,0);
 f.changeHidden(false);f.resize(420,900);const after=[...f.frames.values()][0],resize=[...f.timers.values()][0];
 f.dispose();assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);assert.equal(f.observer.disconnected,true);
 after(200);resize();f.enter();f.changeMotion(true);f.changeMotion(false);f.changeHidden(true);f.changeHidden(false);
 assert.equal(f.draws,before);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);
});
test('unavailable visibility observation degrades to one genuine still instead of an unbounded offscreen loop',()=>{
 const f=fixture({observerAvailable:false});assert.equal(f.frames.size,1);f.frame();assert.equal(f.draws,1);assert.equal(f.frames.size,0);
 f.changeMotion(false);f.changeHidden(true);f.changeHidden(false);assert.equal(f.frames.size,0);f.dispose();
});
test('a rejected 2D context leaves the existing static hero and installs no work',()=>{
 const f=fixture({contextFailure:true});assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);assert.equal(f.observer,undefined);
 f.changeMotion(true);f.resize(420,900);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);assert.equal(f.draws,0);
 f.dispose();
});


test('the first backing store is allocated only while actually visible and the data-saver canvas is one unchanged still',()=>{
 const f=fixture({hidden:true,saver:true});assert.equal(f.resizes,0);f.enter();assert.equal(f.resizes,0);
 f.changeHidden(false);assert.equal(f.resizes,1);f.frame();assert.equal(f.draws,1);assert.equal(f.frames.size,0);
 f.changeSaver(false);assert.equal(f.frames.size,1);f.frame();assert.equal(f.draws,2);
 f.changeSaver(true,false);f.frame();assert.equal(f.frames.size,0);assert.equal(f.draws,2);f.dispose();
});
test('scroll and intro freeze cancel idle RAF work altogether, defer resize, and reattach one observer on actual return',()=>{
 const f=fixture();f.enter();f.frame();assert.equal(f.draws,1);assert.equal(f.ambientObservers.length,1);
 f.setAmbient('scroll',true);assert.equal(f.frames.size,0);f.resize(430,900);assert.equal(f.timers.size,0);f.frame();assert.equal(f.draws,1);
 f.setAmbient('loader',true);f.setAmbient('scroll',false);assert.equal(f.frames.size,0);
 f.setAmbient('loader',false);assert.equal(f.resizes,2);assert.equal(f.frames.size,1);f.frame();assert.equal(f.draws,2);
 f.leave();assert.equal(f.ambientObservers[0].disconnected,true);assert.equal(f.frames.size,0);
 f.enter();assert.equal(f.ambientObservers.length,2);assert.equal(f.frames.size,1);f.dispose();assert.equal(f.ambientObservers[1].disconnected,true);
});
test('parent-only layout changes and DPR/rotation are coalesced and keep particles distributed across the new field',()=>{
 const f=fixture();f.enter();f.frame();const before=f.points.at(-1);assert.equal(before.length,60);
 f.resize(900,600,900,1.5,false);assert.equal(f.timers.size,1);f.fireResize();f.frame();
 assert.equal(f.canvas.width,1350);assert.equal(f.canvas.height,900);const landscape=f.points.at(-1);assert.equal(landscape.length,90);
 // The original 60 particles are preserved in normalized coordinates
 // (small artist-authored per-frame drift), with only the new density added.
 for(const [x,y] of before){
  const dx=x*900/390,dy=y*600/944;
  assert.ok(landscape.some(([a,b])=>Math.abs(a-dx)<3&&Math.abs(b-dy)<3));
 }
 f.resize(320,850,320,2,false);f.fireResize();f.frame();const portrait=f.points.at(-1);assert.equal(portrait.length,60);
 assert.ok(portrait.some(([x])=>x<160)&&portrait.some(([x])=>x>160),'density cull spans the field, not only one X-sorted side');f.dispose();
});
test('observer construction failure falls back to a single still rather than a permanent animation loop',()=>{
 const f=fixture({observerThrows:true});assert.equal(f.frames.size,1);f.frame();assert.equal(f.draws,1);assert.equal(f.frames.size,0);f.dispose();
});
test('2D context loss/failing draw cancels future frames and restoration while hidden waits for visible repaint',()=>{
 const f=fixture();f.enter();f.frame();f.loseContext();assert.equal(f.frames.size,0);assert.equal(f.draws,1);
 f.changeHidden(true);f.resize(420,900,420,1.5);f.restoreContext();assert.equal(f.frames.size,0);assert.equal(f.resizes,1);
 f.changeHidden(false);assert.equal(f.resizes,2);f.frame();assert.equal(f.draws,2);assert.equal(f.frames.size,1);
 f.failDraw();f.frame();assert.equal(f.frames.size,0);assert.equal(f.draws,2);f.dispose();
});


test('neural partial IO observation failure uses one still and rejects a delayed callback from the failed observer',()=>{
 const f=fixture({ioObserveThrows:true});assert.equal(f.observer.disconnected,true);assert.equal(f.frames.size,1);
 f.frame();assert.equal(f.draws,1);assert.equal(f.frames.size,0);
 f.leave();f.enter();f.frame();assert.equal(f.draws,1);assert.equal(f.frames.size,0);f.dispose();
});
test('neural partial RO observation failure is disconnected while native resize remains sufficient and stale callbacks do no work',()=>{
 const f=fixture({roObserveThrows:true,reduce:true});f.enter();f.frame();assert.equal(f.draws,1);assert.equal(f.resizeObserver.disconnected,true);
 f.resizeObserver.callback([]);assert.equal(f.timers.size,0);
 f.resize(430,900,430,1.5,true);assert.equal(f.timers.size,1);f.fireResize();f.frame();
 assert.equal(f.canvas.width,645);assert.equal(f.draws,2);f.dispose();
});

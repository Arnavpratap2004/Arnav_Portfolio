// Integrates the exact installed Lenis ESM engine with the transpiled real
// provider and a deterministic viewport/event clock. No imitation of its
// Animate, reset, resize, input filtering or RAF. The DOM/paint are fixtures;
// a separate real-browser pass is still required for parity/adoption.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import Lenis from 'lenis';
import {limitedConnection} from '../../lib/chapter-admission.mjs';

const source = readFileSync(new URL('../../components/ui/SmoothScrollProvider.tsx', import.meta.url),'utf8');
const code = ts.transpileModule(source, {compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;

class FixtureEvent {
 constructor(type, fields={}) {this.type=type;this.cancelable=true;this.defaultPrevented=false;Object.assign(this,fields);}
 preventDefault(){if(this.cancelable)this.defaultPrevented=true;}
 stopPropagation(){}
}
class Events {
 listeners=new Map();
 addEventListener(type,fn,options){
  const capture=options===true||Boolean(options?.capture),list=this.listeners.get(type)??[];
  if(!list.some(x=>x.fn===fn&&x.capture===capture))list.push({fn,capture,once:Boolean(options?.once)});
  this.listeners.set(type,list);
 }
 removeEventListener(type,fn,options){const capture=options===true||Boolean(options?.capture);this.listeners.set(type,(this.listeners.get(type)??[]).filter(x=>x.fn!==fn||x.capture!==capture));}
 dispatchEvent(event){
  for(const x of [...(this.listeners.get(event.type)??[])].sort((a,b)=>Number(b.capture)-Number(a.capture))){
   if(!(this.listeners.get(event.type)??[]).includes(x))continue;
   if(x.once)this.removeEventListener(event.type,x.fn,x.capture);
   x.fn(event);
  }
  return !event.defaultPrevented;
 }
 emit(type,fields){const event=new FixtureEvent(type,fields);this.dispatchEvent(event);return event;}
 count(type){return this.listeners.get(type)?.length??0;}
}

function fixture({cold=false,reduced=false,failResize=false,initial=1000}={}){
 const win=new Events(),doc=new Events(),motion=new Events();motion.matches=reduced;
 const frames=new Map(),timers=new Map(),effects=[],drivers=[],moves=[],observers=[],mutationObservers=[],history=[],focused=[];
 let now=1000,nextId=0,dirty=false,frameCalls=0;
 const schedule=(map,fn,ms)=>{const id=++nextId;map.set(id,{fn,ms});return id;};
 const raf=fn=>schedule(frames,fn),cancelRaf=id=>frames.delete(id);
 const setTimer=(fn,ms)=>schedule(timers,fn,ms),clearTimer=id=>timers.delete(id);
 class NodeElement extends Events {
  constructor(id,position=0){super();this.id=id;this.position=position;this.isConnected=true;this.tabIndex=-1;this.attrs=new Map();const values=new Set();this.classList={add:(...v)=>v.forEach(x=>values.add(x)),remove:(...v)=>v.forEach(x=>values.delete(x)),contains:v=>values.has(v),[Symbol.iterator]:()=>values[Symbol.iterator]()};}
  hasAttribute(name){return this.attrs.has(name);}
  setAttribute(name,value){this.attrs.set(name,value);}
  getAttribute(name){return this.attrs.get(name)??null;}
  removeAttribute(name){this.attrs.delete(name);}
  getBoundingClientRect(){return {top:this.position-win.scrollY,bottom:this.position+650-win.scrollY};}
  querySelector(selector){return selector==='[data-chapter-loading]'&&this.loading?{}:null;}
  focus(options){focused.push({id:this.id,options});}
  scrollIntoView(options){win.scrollTo({top:this.position,behavior:options.behavior});}
 }
 class Link extends NodeElement {
  constructor(href){super('link');this.href=href;}
  closest(selector){return (selector==="a[href^='#']"&&this.href.startsWith('#'))||(selector==="a[href='/']"&&this.href==='/')?this:null;}
  getAttribute(name){return name==='href'?this.href:super.getAttribute(name);}
 }
 const root=new NodeElement('html'),main=new NodeElement('main'),body=new NodeElement('body'),targetElement=new NodeElement('hit');
 Object.assign(root,{clientHeight:844,clientWidth:390,scrollHeight:5000,scrollWidth:390,scrollTop:initial,scrollLeft:0});
 const about=new NodeElement('about',1300),experience=new NodeElement('experience',1700),projects=new NodeElement('projects',2000),contact=new NodeElement('contact',3100);
 experience.previousElementSibling=about;projects.previousElementSibling=experience;contact.previousElementSibling=projects;
 const targets={about,experience,projects,contact};
 for(const target of Object.values(targets)){target.setAttribute('data-chapter-admitted',String(!cold));target.parentElement=main;}
 const actual=position=>{const next=Math.min(root.scrollHeight-root.clientHeight,Math.max(0,position));dirty||=next!==win.scrollY;root.scrollTop=win.scrollY=next;};
 Object.assign(win,{innerHeight:844,innerWidth:390,scrollX:0,scrollY:initial,navigator:{userAgent:'Test Android'},location:{pathname:'/',hash:'',search:''},matchMedia:()=>motion,
  setTimeout:setTimer,clearTimeout:clearTimer,scrollTo(options){moves.push(options);actual(options.top);}});
 Object.assign(doc,{documentElement:root,scrollingElement:root,body,hidden:false,getElementById:id=>targets[id]??null,querySelector:()=>main});
 class RO {
  constructor(fn){if(failResize)throw Error('ResizeObserver blocked');this.fn=fn;this.active=true;observers.push(this);}
  observe(){}disconnect(){this.active=false;}
 }
 class MO {
  constructor(fn){this.fn=fn;this.active=true;mutationObservers.push(this);}
  observe(){}disconnect(){this.active=false;}
 }
 // Use the actual package untouched, in the Node realm with injected DOM and
 // frame primitives. The small subclass only records its created instance.
 class RecordedLenis extends Lenis {constructor(options){super(options);drivers.push(this);}}
 const react={useEffect:fn=>effects.push(fn()),useRef:current=>({current})};
 const jsx=(type,props)=>({type,props});const exports={};
 const imports={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},lenis:{__esModule:true,default:RecordedLenis},'../../lib/chapter-admission.mjs':{limitedConnection}};
 const injected={window:win,document:doc,navigator:win.navigator,Window:Events,Element:NodeElement,HTMLElement:NodeElement,Event:FixtureEvent,CustomEvent:FixtureEvent,
  ResizeObserver:RO,MutationObserver:MO,requestAnimationFrame:raf,cancelAnimationFrame:cancelRaf,setTimeout:setTimer,clearTimeout:clearTimer,
  getComputedStyle:()=>({scrollMarginTop:'0px',scrollPaddingTop:'0px'})};
 const originals=new Map();for(const [key,value] of Object.entries(injected)){originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});}
 const restore=()=>{for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}};
 try {vm.runInNewContext(code,{...injected,exports,require:name=>imports[name],history:{pushState(_,__,value){history.push(value);win.location.hash=value.startsWith('#')?value:'';}}});exports.SmoothScrollProvider({children:null});}
 catch(error){restore();throw error;}
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const flushScroll=()=>{if(dirty){dirty=false;win.emit('scroll');}};
 function frame(){now+=1000/60;const batch=[...frames.entries()];frames.clear();for(const [,item] of batch){frameCalls++;item.fn(now);}flushScroll();}
 function drain(max=600){let count=0;while(frames.size&&count++<max)frame();assert.equal(frames.size,0,'the Lenis/render-verification loop must become quiescent');return count;}
 function timer(ms){for(const [id,item] of [...timers.entries()].filter(([,t])=>t.ms===ms))if(timers.delete(id))item.fn();}
 function wheel(deltaY,more={}){return win.emit('wheel',{deltaY,deltaX:0,deltaMode:0,composedPath:()=>[targetElement,body,root,doc,win],...more});}
 function touch(type,x,y){return win.emit(type,{targetTouches:[{clientX:x,clientY:y}],touches:[{}],composedPath:()=>[targetElement,root,doc,win]});}
 async function click(hash,detail=0){const event=doc.emit('click',{target:new Link(hash),button:0,detail});await flush();return event;}
 return {win,doc,root,targets,motion,frames,timers,drivers,moves,observers,mutationObservers,history,focused,targetElement,wheel,touch,frame,drain,timer,click,
  get lenis(){return drivers.at(-1);},get frameCalls(){return frameCalls;},
  async boot(){timer(600);await flush();return drivers.at(-1);},
  nativeScroll(position){actual(position);flushScroll();},
  shift(id,delta){targets[id].position+=delta;root.scrollHeight+=delta;for(const x of observers)if(x.active)x.fn([]);},
  admit(id,loading=false){targets[id].setAttribute('data-chapter-admitted','true');targets[id].loading=loading;for(const x of mutationObservers)if(x.active)x.fn([]);},
  async changeMotion(value){motion.matches=value;motion.emit('change');await flush();},
  close(){try{for(const release of effects)release?.();drain();}finally{restore();}},
 };
}

const nearly=(actual,expected,epsilon=.001)=>assert.ok(Math.abs(actual-expected)<=epsilon,`${actual} ≠ ${expected}`);

test('exact installed v1.3.32 driver owns no idle RAF; real wheels resume one loop with original multiplier/lerp',async()=>{
 const f=fixture();try{
  const driver=await f.boot();assert.equal(f.win.lenisVersion,'1.3.32');assert.equal(driver.options.autoRaf,true);
  assert.equal(driver.options.lerp,.1);assert.equal(driver.options.wheelMultiplier,1.1);assert.equal(driver.options.smoothWheel,true);
  assert.equal(driver.options.syncTouch,false);assert.equal(driver.options.smoothKeyboard,false);assert.equal(driver.options.anchors,false);
  assert.equal(f.frames.size,0);for(let i=0;i<600;i++)f.frame();assert.equal(f.frameCalls,0,'10 simulated idle seconds require no Lenis callbacks');
  assert.ok(f.wheel(100).defaultPrevented);assert.ok(f.wheel(100).defaultPrevented);assert.equal(f.frames.size,1);assert.equal(driver.targetScroll,1220);
  f.frame();nearly(f.win.scrollY,1000+220*(1-Math.exp(-.1)));assert.equal(f.frames.size,1);
  const untilIdle=f.drain();nearly(f.win.scrollY,1220);assert.equal(driver.isAnimating,false);assert.equal(driver.isScrolling,false);assert.ok(untilIdle>0&&untilIdle<150);
  const count=f.frameCalls;for(let i=0;i<600;i++)f.frame();assert.equal(f.frameCalls,count,'settled wheel does not leave a permanent loop');
  assert.ok(f.wheel(-50).defaultPrevented);assert.equal(f.frames.size,1);f.drain();nearly(f.win.scrollY,1165);assert.equal(f.frames.size,0);
 }finally{f.close();}
});

test('native touch, modifier zoom, horizontal input and the real project archive prevent attribute stay native',async()=>{
 const f=fixture();try{
  const driver=await f.boot();const count=f.moves.length;
  assert.equal(f.touch('touchstart',100,400).defaultPrevented,false);assert.equal(f.touch('touchmove',100,280).defaultPrevented,false);
  f.nativeScroll(1120);f.touch('touchend',100,280);assert.equal(driver.targetScroll,1120);assert.equal(f.frames.size,0);
  f.timer(400);assert.equal(driver.isScrolling,false);assert.equal(f.moves.length,count);
  assert.equal(f.wheel(120,{ctrlKey:true}).defaultPrevented,false);assert.equal(f.wheel(0,{deltaX:120}).defaultPrevented,false);
  f.targetElement.setAttribute('data-lenis-prevent','');assert.equal(f.wheel(120).defaultPrevented,false);assert.equal(f.frames.size,0);
 }finally{f.close();}
});

test('the actual changed resize/same-target semantics demonstrate why an unadapted dependency bump is unsafe',async()=>{
 const f=fixture();try{
  const driver=await f.boot();driver.scrollTo(2800,{duration:1.05});f.frame();f.frame();
  const before=f.win.scrollY;assert.ok(before>1000&&before<2800);assert.equal(driver.isAnimating,true);
  // Literal old provider interruption sequence. In maintained Lenis the
  // refreshed target equals actual, so immediate scrollTo returns too early.
  driver.resize();driver.scrollTo(before,{immediate:true});assert.equal(driver.isAnimating,true);
  f.frame();assert.ok(f.win.scrollY>before,'the obsolete cancellation sequence really moves another frame');
  const after=f.win.scrollY;driver.reset();f.drain();assert.equal(f.win.scrollY,after);assert.equal(driver.isAnimating,false);
 }finally{f.close();}
});

test('real provider reset owns and cancels only its current anchor, without sailing on after pointer or genuine wheel interruption',async()=>{
 const f=fixture();try{
  await f.click('#contact');const d=f.lenis;f.frame();f.frame();assert.equal(d.isAnimating,true);
  const atPointer=f.win.scrollY;f.doc.emit('pointerdown');assert.equal(d.isAnimating,false);f.drain();assert.equal(f.win.scrollY,atPointer);
  await f.click('#projects');f.frame();const atWheel=f.win.scrollY;
  assert.ok(f.wheel(100).defaultPrevented);assert.equal(d.targetScroll,atWheel+110);f.drain();nearly(f.win.scrollY,atWheel+110);
  f.shift('contact',289);f.timer(4500);f.drain();nearly(f.win.scrollY,atWheel+110);assert.equal(f.root.classList.contains('portfolio-anchor-journey'),false);
 }finally{f.close();}
});

test('real numeric duration-based anchor reaches live geometry, retargets the original cold shift and uses actual viewport limits',async()=>{
 const f=fixture({cold:true,initial:0});try{
  await f.click('#projects');f.drain();nearly(f.targets.projects.getBoundingClientRect().top,12);assert.deepEqual(f.history,['#projects']);
  f.shift('projects',1151);f.admit('experience',true);f.drain();assert.ok(f.targets.projects.getBoundingClientRect().top>844);
  f.shift('projects',1104);f.admit('about');f.admit('experience');f.admit('projects');f.timer(200);f.drain();nearly(f.targets.projects.getBoundingClientRect().top,12);
  assert.equal(f.lenis.options.naiveDimensions,true);assert.equal(f.lenis.options.autoResize,false);
  f.root.clientHeight=700;assert.equal(f.lenis.limit,f.root.scrollHeight-700,'fresh browser root dimensions, not last observer/innerHeight');
  f.timer(4500);f.drain();assert.equal(f.root.classList.contains('portfolio-anchor-journey'),false);assert.deepEqual(f.history,['#projects']);
 }finally{f.close();}
});

test('true missing/throwing ResizeObserver does not prevent Lenis boot; live reduced-motion changes cancel and later re-admit one idle engine',async()=>{
 const f=fixture({failResize:true});try{
  await f.click('#contact');assert.ok(f.lenis);const first=f.lenis;f.frame();assert.equal(first.isAnimating,true);
  await f.changeMotion(true);assert.equal(first.isAnimating,false);assert.ok(!f.win.listeners.get('wheel').some(x=>x.fn===first.virtualScroll.onWheel),'the exact destroyed driver wheel listener is gone');
  f.drain();assert.equal(f.win.scrollY,3100);const count=f.moves.length;assert.equal(f.wheel(80).defaultPrevented,false);f.drain();assert.equal(f.moves.length,count);
  await f.changeMotion(false);assert.equal(f.drivers.length,2);assert.notEqual(f.lenis,first);assert.equal(f.frames.size,0);
  f.wheel(-90);assert.equal(f.frames.size,1);f.drain();assert.equal(f.frames.size,0);
 }finally{f.close();}
 assert.equal(f.win.count('wheel'),0);assert.equal(f.win.count('scroll'),0);assert.equal(f.frames.size,0);
});

test('first anchor and late correction retain the authored 1.05s and 0.32s easing trajectory on the installed driver',async()=>{
 const f=fixture();try{
  await f.click('#contact');assert.equal(f.lenis.animate.duration,1.05);
  const easing=t=>Math.min(1,1.001-Math.pow(2,-10*t));
  f.frame();nearly(f.win.scrollY,1000+(3088-1000)*easing((1/60)/1.05));
  f.drain();nearly(f.targets.contact.getBoundingClientRect().top,12);
  f.shift('contact',289);f.frame();assert.equal(f.lenis.animate.duration,.32);
  f.frame();nearly(f.win.scrollY,3088+289*easing((1/60)/.32));
  f.drain();nearly(f.targets.contact.getBoundingClientRect().top,12);assert.deepEqual(f.history,['#contact']);
 }finally{f.close();}
});

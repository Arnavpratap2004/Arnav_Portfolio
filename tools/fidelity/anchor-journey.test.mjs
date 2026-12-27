// Executes the real SmoothScrollProvider with deterministic DOM geometry and a
// small Lenis contract double based on the installed 1.3.32 reset/clamp/onComplete
// semantics. It is a layout/interaction regression, not a browser trace.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {limitedConnection} from '../../lib/chapter-admission.mjs';

const source=readFileSync(new URL('../../components/ui/SmoothScrollProvider.tsx',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
class Events {
 listeners=new Map();
 addEventListener(name,fn,options){
  const capture=options===true||Boolean(options?.capture);
  const list=this.listeners.get(name)??[];
  if(!list.some(x=>x.fn===fn&&x.capture===capture))list.push({fn,capture,once:Boolean(options?.once)});
  this.listeners.set(name,list);
 }
 removeEventListener(name,fn,options){
  const capture=options===true||Boolean(options?.capture);
  this.listeners.set(name,(this.listeners.get(name)??[]).filter(x=>x.fn!==fn||x.capture!==capture));
 }
 emit(name,event={}){
  const list=[...(this.listeners.get(name)??[])].sort((a,b)=>Number(b.capture)-Number(a.capture));
  for(const item of list){
   if(!(this.listeners.get(name)??[]).includes(item))continue;
   if(item.once)this.removeEventListener(name,item.fn,item.capture);
   item.fn(event);
  }
 }
 count(name){return (this.listeners.get(name)??[]).length;}
}
const microtasks=()=>new Promise(r=>setImmediate(r));
function rig({reduced=false,initialY=1000,initialLimit=1900,nativeOnly=false,limitGap=0,saveData=false,cold=false,resizeFault=null,mutationFault=null}={}){
 const win=new Events(),doc=new Events(),media=new Events(),connection=new Events();
 Object.assign(connection,{saveData,effectiveType:"4g"});
 const timers=new Map(),frames=new Map(),pushes=[],native=[],focus=[],instances=[],observers=[],mutations=[],chapterRequests=[];
 let timerId=0;
 const set=(map,fn,ms)=>{const id=++timerId;map.set(id,{fn,ms});return id;};
 const clr=(map,id)=>map.delete(id);
 const classes=new Set();
 const root={scrollHeight:5000,clientHeight:844,scrollTop:initialY,classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}};
 const main={id:'main'},body={id:'body'};
 const actualLimit=()=>root.scrollHeight-root.clientHeight;
 function actual(position,emit=false){win.scrollY=root.scrollTop=Math.max(0,Math.min(actualLimit(),position));if(emit)win.emit('scroll');}
 Object.assign(win,{
  scrollY:initialY,innerHeight:844,navigator:{connection},location:{pathname:'/',search:'?qa=1',hash:''},matchMedia:()=>media,
  setTimeout:(fn,ms)=>set(timers,fn,ms),clearTimeout:id=>clr(timers,id),
  scrollTo:options=>{native.push({type:'window',...options});actual(options.top);},
  dispatchEvent:event=>{if(event.type==='portfolio:chapter-request')chapterRequests.push(win.location.hash);win.emit(event.type,event);return true;},
 });
 media.matches=reduced;
 class NodeElement extends Events {
  constructor(id,top){super();this.id=id;this.absoluteTop=top;this.isConnected=true;this.tabIndex=-1;this.attrs=new Map();}
  getBoundingClientRect(){return{top:this.absoluteTop-win.scrollY,bottom:this.absoluteTop+650-win.scrollY};}
  hasAttribute(name){return this.attrs.has(name);}
  getAttribute(name){return this.attrs.get(name)??null;}
  setAttribute(name,value){this.attrs.set(name,value);}
  querySelector(selector){return selector==="[data-chapter-loading]"&&this.loading?{}:null;}
  removeAttribute(name){this.attrs.delete(name);}
  focus(options){focus.push({id:this.id,...options});}
  scrollIntoView(options){native.push({type:this.id,...options});actual(this.absoluteTop);}
 }
 class LinkElement extends NodeElement {
  constructor(href){super('link',0);this.href=href;}
  closest(selector){return (selector==="a[href^='#']"&&this.href.startsWith('#'))||(selector==="a[href='/']"&&this.href==='/')?this:null;}
  getAttribute(name){return name==='href'?this.href:null;}
 }
 const about=new NodeElement('about',1300),experience=new NodeElement('experience',1700),projects=new NodeElement('projects',2000),contact=new NodeElement('contact',3100);
 contact.parentElement=main;contact.previousElementSibling=projects;projects.previousElementSibling=experience;experience.previousElementSibling=about;
 const targets={about,experience,projects,contact};
 for(const target of Object.values(targets))target.setAttribute('data-chapter-admitted',String(!cold));
 const focusMain=new NodeElement('main',0);
 Object.assign(doc,{documentElement:root,scrollingElement:root,body,hidden:false,getElementById:id=>targets[id]??null,querySelector:()=>focusMain});
 class MockLenis {
  constructor(){if(nativeOnly)throw Error('optional import failed');this.limit=initialLimit;this.animatedScroll=win.scrollY;this.isScrolling=false;this.moves=[];this.resets=[];this.resizes=0;this.destroyed=false;instances.push(this);}
  resize(){this.resizes++;this.limit=Math.max(0,actualLimit()-limitGap);this.animatedScroll=win.scrollY;}
  reset(){this.resets.push(win.scrollY);this.pending=null;this.isScrolling=false;this.animatedScroll=win.scrollY;}
  scrollTo(target,options={}){
   const desired=typeof target==='number'?target:target.getBoundingClientRect().top+this.animatedScroll+(options.offset??0);
   const goal=Math.max(0,Math.min(this.limit,Math.round(desired)));
   this.moves.push({target,goal,options});
   if(options.immediate){this.pending=null;this.isScrolling=false;actual(goal);this.animatedScroll=win.scrollY;options.onComplete?.();}
   else{this.pending={goal,callback:options.onComplete};this.isScrolling=true;}
  }
  complete(){
   const p=this.pending;if(!p)return;this.pending=null;this.isScrolling=false;actual(p.goal);this.animatedScroll=win.scrollY;p.callback?.();
  }
  destroy(){this.destroyed=true;this.pending=null;this.isScrolling=false;}
 }
 class Observer {
  constructor(callback){if(resizeFault==='constructor')throw Error('RO unavailable');this.record={callback,observed:[],disconnected:false};observers.push(this.record);}
  observe(target){this.record.observed.push(target);if(resizeFault==='observe'&&this.record.observed.length===2)throw Error('partial RO rejected');}
  disconnect(){this.record.disconnected=true;}
 }
 class Mutation {
  constructor(callback){if(mutationFault==='constructor')throw Error('MO unavailable');this.record={callback,observed:[],disconnected:false};mutations.push(this.record);}
  observe(target,opts){this.record.observed.push({target,opts});if(mutationFault==='observe'&&this.record.observed.length===2)throw Error('partial MO rejected');}
  disconnect(){this.record.disconnected=true;}
 }
 const hooks=[];const react={useEffect:fn=>hooks.push(fn()),useRef:current=>({current})};
 const jsx=(type,props)=>({type,props});const exports={};
 const imports={'react':react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},'lenis':{__esModule:true,default:MockLenis},'../../lib/chapter-admission.mjs':{limitedConnection}};
 vm.runInNewContext(code,{exports,require:name=>imports[name],window:win,document:doc,Element:NodeElement,Event,ResizeObserver:Observer,MutationObserver:Mutation,
  history:{pushState(_state,_title,path){pushes.push(path);win.location.hash=path.startsWith('#')?path:'';}},
  requestAnimationFrame:fn=>set(frames,fn),cancelAnimationFrame:n=>clr(frames,n),
 });
 exports.SmoothScrollProvider({children:'layout'});
 function clickNow(href,detail=1,more={}){
  const event={button:0,detail,defaultPrevented:false,target:new LinkElement(href),preventDefault(){this.defaultPrevented=true;},...more};
  doc.emit('click',event);return event.defaultPrevented;
 }
 const click=async(...args)=>{const prevented=clickNow(...args);await microtasks();return prevented;};
 function frame(){const list=[...frames.values()];frames.clear();for(const item of list)item.fn(1);}
 function timer(ms){const list=[...timers.entries()].filter(([,x])=>x.ms===ms);for(const [id,item] of list){if(timers.delete(id))item.fn();}}
 return {
  win,doc,media,root,targets,pushes,focus,native,instances,observers,mutations,frames,timers,chapterRequests,classes,connection,click,clickNow,frame,timer,
  get lenis(){return instances.at(-1);},get observer(){return observers.at(-1);},
  actual,shift(id,delta,totalDelta=delta){targets[id].absoluteTop+=delta;root.scrollHeight+=totalDelta;},
  changeMotion(value){media.matches=value;media.emit('change');},
  hash(value,event='hashchange'){win.location.hash=value;win.emit(event);},
  layout(){const o=observers.at(-1);o?.callback([]);},
  admit(id,loading=false){targets[id].setAttribute('data-chapter-admitted','true');targets[id].loading=loading;mutations.at(-1)?.callback([]);},
  changeConnection(save){connection.saveData=save;connection.emit('change');},
  pointer(){doc.emit('pointerdown',{});},
  dispose(){for(const fn of hooks)fn?.();},
 };
}
const ordinaryMoves=f=>f.lenis.moves.filter(m=>!m.options.immediate);
const settle=f=>{f.lenis.complete();f.frame();};

test('fresh dimensions and actual DOM target replace the previously stale cached clamp',async()=>{
 const f=rig();assert.equal(await f.click('#contact',0),true);
 const m=ordinaryMoves(f)[0];assert.equal(m.target,3088);assert.equal(m.goal,3088);assert.equal(m.options.duration,1.05);
 assert.ok(f.lenis.resizes>0);assert.deepEqual(f.pushes,['#contact']);assert.deepEqual(f.chapterRequests,['#contact']);
 assert.deepEqual(f.focus,[{id:'contact',preventScroll:true}]);settle(f);
 assert.equal(f.targets.contact.getBoundingClientRect().top,12);assert.equal(ordinaryMoves(f).length,1);
 f.timer(4500);assert.equal(f.observer.disconnected,true);f.dispose();assert.equal(f.frames.size,0);
});
test('a 289px rapid-collapse/lazy reflow after dispatch retargets the real section instead of the old landing',async()=>{
 const f=rig();await f.click('#contact');
 f.shift('contact',289);f.layout(); // same active motion; don't restart mid-frame
 assert.equal(ordinaryMoves(f).length,1);settle(f);
 assert.equal(ordinaryMoves(f).length,2);
 assert.equal(ordinaryMoves(f)[1].target,3377);assert.equal(ordinaryMoves(f)[1].options.duration,.32);
 settle(f);assert.equal(f.targets.contact.getBoundingClientRect().top,12);
 assert.deepEqual(f.pushes,['#contact']);f.dispose();
});
test('a genuine late chapter mount is observed only during the bounded active journey',async()=>{
 const f=rig();await f.click('#contact');settle(f);
 assert.ok(f.observer.observed.includes(f.targets.projects));
 f.shift('contact',180);f.layout();f.layout();assert.equal(f.frames.size,1,'one verification, idle Lenis does not consume a frame');
 f.frame();settle(f);assert.equal(f.targets.contact.getBoundingClientRect().top,12);
 f.timer(4500);assert.equal(f.observer.disconnected,true);
 const count=ordinaryMoves(f).length;f.shift('contact',80);f.layout();f.frame();assert.equal(ordinaryMoves(f).length,count);f.dispose();
});
test('a layout-induced discrepancy between animatedScroll and the browser is reconciled in place before the normal move',async()=>{
 const f=rig();await f.click('#about');settle(f);f.actual(890);
 f.lenis.animatedScroll=1200;await f.click('#contact');
 const move=f.lenis.moves.at(-1);
 assert.equal(f.lenis.resets.at(-1),890);assert.equal(f.lenis.animatedScroll,890);assert.equal(f.win.scrollY,890);
 assert.equal(move.target,3088);assert.equal(move.options.duration,1.05);f.dispose();
});
test('genuine vertical wheel or touch interruption clears pending correction without consuming user input',async()=>{
 for(const [type,event] of [['wheel',{deltaY:200,ctrlKey:false}],['touchmove',{touches:[{}]}]]){
  const f=rig();await f.click('#contact');const stale=f.lenis.pending.callback;
  f.actual(1700);f.win.emit(type,event);assert.equal(f.observer.disconnected,true);
  assert.equal(f.lenis.resets.at(-1),1700);assert.equal(f.lenis.animatedScroll,1700);assert.equal(f.lenis.pending,null);
  f.actual(1850,true);f.shift('contact',289);f.layout();stale();f.frame();f.timer(4500);
  assert.equal(ordinaryMoves(f).length,1);assert.equal(f.win.scrollY,1850);f.dispose();
 }
});
test('no measured correction after an unsolicited scrollbar/assistive viewport move once the target was reached',async()=>{
 const f=rig();await f.click('#contact');settle(f);f.actual(2900,true);
 assert.equal(f.observer.disconnected,true);
 f.shift('contact',200);f.layout();f.frame();assert.equal(ordinaryMoves(f).length,1);assert.equal(f.win.scrollY,2900);f.dispose();
});
test('pinch modifier and horizontal wheel do not consume navigation, while actual key/pointer activity does',async()=>{
 const f=rig();await f.click('#contact');
 f.win.emit('wheel',{ctrlKey:true,deltaY:50});f.win.emit('wheel',{ctrlKey:false,deltaY:0});
 assert.equal(f.observer.disconnected,false);
 f.doc.emit('keydown',{key:'PageUp'});assert.equal(f.observer.disconnected,true);
 await f.click('#projects');f.pointer();assert.equal(f.observer.disconnected,true);f.dispose();
});
test('rapid newer hash and external hash change supersede stale callbacks without another history entry',async()=>{
 const f=rig();f.clickNow('#projects',0);f.clickNow('#contact',0);await microtasks();
 assert.equal(ordinaryMoves(f).length,1);assert.equal(ordinaryMoves(f)[0].target,3088);
 assert.deepEqual(f.pushes,['#projects','#contact']);assert.deepEqual(f.chapterRequests,['#projects','#contact']);
 const stale=f.lenis.pending.callback;f.hash('#about','popstate');await microtasks();
 const next=ordinaryMoves(f).at(-1);assert.equal(next.target,1288);assert.equal(f.pushes.length,2);
 stale();f.frame();assert.equal(ordinaryMoves(f).at(-1),next);
 f.hash('','hashchange');assert.equal(f.observer.disconnected,true);f.dispose();
});
test('reduced-motion change cancels the active smooth programme and reuses only its selected anchor natively',async()=>{
 const f=rig();await f.click('#contact',0);const old=f.lenis,stale=old.pending.callback;
 f.changeMotion(true);await microtasks();
 assert.ok(old.destroyed);assert.equal(f.native.at(-1).type,'contact');assert.equal(f.native.at(-1).behavior,'auto');
 assert.deepEqual(f.pushes,['#contact']);assert.equal(f.focus.length,1);stale();f.frame();assert.equal(f.win.scrollY,3100);f.dispose();
});
test('native fallback remains non-blocking if optional Lenis boot is delayed or fails',async()=>{
 const delayed=rig();delayed.clickNow('#contact');delayed.timer(450);await microtasks();
 assert.equal(delayed.native[0].type,'contact');assert.equal(delayed.native[0].behavior,'smooth');
 assert.equal(ordinaryMoves(delayed).length,0,'late import must not restart chosen native navigation');
 delayed.timer(160);delayed.frame();delayed.dispose();
 const failed=rig({nativeOnly:true});await failed.click('#contact');
 assert.equal(failed.native[0].type,'contact');failed.timer(160);failed.frame();
 failed.shift('contact',100);failed.layout();failed.frame();assert.equal(failed.native.at(-1).top,3200);
 failed.timer(160);failed.frame();failed.dispose();
});
test('browser live maximum is authoritative; a smaller refreshed easing limit falls back natively',async()=>{
 const f=rig({limitGap:1100});await f.click('#contact');
 assert.equal(f.native.at(-1).type,'contact');assert.equal(f.win.scrollY,3100);f.dispose();
});
test('bounded watchdog and corrective count cannot leave permanent observers or repeat retries',async()=>{
 const stalled=rig();await stalled.click('#contact');stalled.shift('contact',289);
 stalled.timer(4500);assert.equal(stalled.lenis.moves.at(-1).options.immediate,true);
 assert.equal(stalled.win.scrollY,3377);assert.equal(stalled.observer.disconnected,true);stalled.dispose();
 const f=rig();await f.click('#contact');
 for(let i=0;i<4;i++){f.shift('contact',120);settle(f);}
 assert.equal(ordinaryMoves(f).length,4);assert.equal(f.observer.disconnected,false);
 f.timer(4500);assert.equal(f.observer.disconnected,true);
 assert.equal(f.targets.contact.getBoundingClientRect().top,12);assert.equal(f.lenis.moves.at(-1).options.immediate,true);
 f.dispose();assert.equal(f.frames.size,0);
});
test('a bottom-clamped destination is considered reached without fighting browser scroll range',async()=>{
 const f=rig();f.targets.contact.absoluteTop=4700;await f.click('#contact');settle(f);
 assert.equal(f.win.scrollY,4156);assert.equal(ordinaryMoves(f).length,1);
 f.timer(4500);assert.equal(ordinaryMoves(f).length,1);f.dispose();
});
test('native hashless Back releases the watcher without cancelling the browser’s replacement scroll restoration',async()=>{
 const f=rig({nativeOnly:true});await f.click('#contact');
 const nativeCount=f.native.length;f.hash('','popstate');
 assert.equal(f.observer.disconnected,true);assert.equal(f.native.length,nativeCount);assert.deepEqual(f.pushes,['#contact']);
 f.actual(900,true);f.layout();f.timer(4500);f.frame();assert.equal(f.win.scrollY,900);f.dispose();
});
test('reselecting the same valid hash intentionally admits it but does not create a duplicate history entry',async()=>{
 const f=rig();await f.click('#contact',0);settle(f);await f.click('#contact',1);settle(f);
 assert.deepEqual(f.pushes,['#contact']);assert.deepEqual(f.chapterRequests,['#contact','#contact']);
 assert.equal(f.focus.length,1);assert.equal(f.targets.contact.getBoundingClientRect().top,12);f.dispose();
});


// These chapter sizes and the long pending period model the actual V8 cold
// mobile trace: 844px placeholders, then 1994.9px Experience and 1947.7px About.
// The fixture is deterministic, not a live browser performance measurement.
test('cold hero to Projects does not certify a 12-second unrendered prefix as a landing',async()=>{
 const f=rig({cold:true,initialY:0});
 f.targets.projects.absoluteTop=2557;f.targets.contact.absoluteTop=3401;f.root.scrollHeight=4245;
 await f.click('#projects',0);
 assert.equal(f.targets.about.getAttribute('data-anchor-prefix'),'#projects');
 assert.equal(f.targets.experience.getAttribute('data-anchor-prefix'),'#projects');
 assert.equal(f.targets.contact.hasAttribute('data-anchor-layout'),false);
 assert.ok(f.classes.has('portfolio-anchor-journey'));assert.equal(f.mutations.at(-1).observed.length,3);
 settle(f);
 f.admit('experience',true);
 f.shift('projects',1150.9);f.layout();f.admit('experience',false);f.frame();
 f.timer(4500);assert.equal(f.observer.disconnected,false);
 assert.equal(ordinaryMoves(f).length,1,'do not spend the correction budget on unresolved predecessors');
 f.admit('about',true);f.shift('projects',1103.7);f.actual(f.win.scrollY+1103.7,true);f.layout();
 assert.equal(f.observer.disconnected,false,'an earlier measured no-scroll reflow must not make the next native anchoring shift look like user input');
 f.admit('projects',true);f.root.scrollHeight+=2220.7;f.layout();
 f.admit('about',false);f.admit('projects',false);
 f.frame();assert.equal(ordinaryMoves(f).length,1,'wait for measured layout quiet after the actual loading marker is removed');
 f.timer(200);f.frame();assert.equal(ordinaryMoves(f)[1].target,4800);
 settle(f);assert.ok(Math.abs(f.targets.projects.getBoundingClientRect().top-12)<=1);
 assert.deepEqual(f.pushes,['#projects']);assert.deepEqual(f.focus,[{id:'projects',preventScroll:true}]);
 f.timer(4500);assert.equal(f.observer.disconnected,true);assert.equal(f.mutations.at(-1).disconnected,true);
 assert.equal(f.classes.has('portfolio-anchor-journey'),false);assert.equal(f.targets.about.hasAttribute('data-anchor-prefix'),false);
 f.dispose();
});
test('cold direct navigation asserts loading only for its requested prefix, waits for actual chunks, and has a hard cap',async()=>{
 const f=rig({cold:true});await f.click('#contact');settle(f);
 f.admit('contact',true);
 for(let i=0;i<5;i++){f.shift('contact',200);f.layout();f.frame();f.timer(200);}
 assert.equal(ordinaryMoves(f).length,1);assert.equal(f.observer.disconnected,false);
 f.timer(22000);assert.equal(f.observer.disconnected,true);
 assert.equal(f.mutations.at(-1).disconnected,true);assert.equal(f.targets.contact.getBoundingClientRect().top,12);
 const count=f.lenis.moves.length;f.admit('contact',false);f.layout();f.frame();assert.equal(f.lenis.moves.length,count);f.dispose();
});
test('Save-Data explicit navigation promotes only its target plus naturally admitted prefix, never distant speculative content',async()=>{
 const f=rig({cold:true,saveData:true});await f.click('#projects');settle(f);
 for(const id of ['about','experience','contact'])assert.equal(f.targets[id].hasAttribute('data-anchor-prefix'),false);
 assert.equal(f.targets.about.hasAttribute('data-anchor-layout'),false);
 f.admit('projects',false);
 // A predecessor that genuinely entered the viewport during the transition
 // has now been admitted. It can change target geometry once its chunk resolves.
 f.admit('experience',true);f.shift('projects',280);f.layout();f.timer(200);f.frame();
 assert.equal(ordinaryMoves(f).length,1);assert.equal(f.targets.experience.hasAttribute('data-anchor-layout'),true);
 f.admit('experience',false);f.timer(200);f.frame();settle(f);
 assert.equal(f.targets.projects.getBoundingClientRect().top,12);assert.equal(f.targets.about.hasAttribute('data-anchor-layout'),false);
 f.dispose();
});
test('switching to Saver during a cold prefix request revokes speculative requests without delaying the requested chapter',async()=>{
 const f=rig({cold:true});await f.click('#projects');settle(f);
 assert.ok(f.targets.about.hasAttribute('data-anchor-prefix'));f.changeConnection(true);
 assert.equal(f.targets.about.hasAttribute('data-anchor-prefix'),false);assert.equal(f.targets.experience.hasAttribute('data-anchor-prefix'),false);
 f.admit('projects',false);f.timer(200);f.frame();assert.equal(ordinaryMoves(f).length,1);
 f.timer(4500);assert.equal(f.observer.disconnected,true);f.dispose();
});
test('an actual layout-proven native anchor adjustment does not disown the target; arbitrary movement still interrupts',async()=>{
 const f=rig();await f.click('#contact');settle(f);
 const old=f.win.scrollY;f.shift('contact',500);f.actual(old+500,true);
 assert.equal(f.observer.disconnected,false);f.shift('contact',80);f.layout();f.frame();settle(f);
 assert.equal(f.targets.contact.getBoundingClientRect().top,12);
 f.actual(f.win.scrollY-90,true);assert.equal(f.observer.disconnected,true);assert.equal(f.classes.has('portfolio-anchor-journey'),false);
 f.dispose();
});
test('all cold readiness observers, marker overrides and timers disappear before genuine wheel input or a newer history destination',async()=>{
 for(const interruption of ['wheel','pagehide','history']){
  const f=rig({cold:true});await f.click('#projects');settle(f);
  const oldObserver=f.observer,oldMutation=f.mutations.at(-1);
  if(interruption==='wheel')f.win.emit('wheel',{deltaY:150,ctrlKey:false});
  else if(interruption==='pagehide')f.win.emit('pagehide');
  else {f.hash('#about','popstate');await microtasks();}
  assert.equal(oldObserver.disconnected,true);assert.equal(oldMutation.disconnected,true);
  const oldMoves=ordinaryMoves(f).length;f.targets.projects.absoluteTop+=1151;oldMutation.callback([]);oldObserver.callback([]);f.frame();
  assert.equal(ordinaryMoves(f).length,oldMoves);
  assert.equal(f.targets.projects.hasAttribute('data-anchor-layout'),false);
  assert.equal(f.targets.experience.hasAttribute('data-anchor-prefix'),false);
  if(interruption==='history'){
   assert.deepEqual(f.pushes,['#projects']);assert.equal(f.targets.about.hasAttribute('data-anchor-prefix'),false);
  }else assert.equal(f.classes.has('portfolio-anchor-journey'),false);
  f.dispose();
 }
});

test('a ready destination half a screen away can receive one provisional cold move, without using up the final measured correction',async()=>{
 const f=rig({cold:true});await f.click('#projects');settle(f);
 f.shift('projects',1000);f.admit('projects',false);f.layout();f.frame();
 assert.equal(ordinaryMoves(f).length,2);settle(f);assert.equal(f.targets.projects.getBoundingClientRect().top,12);
 f.shift('projects',700);f.layout();f.frame();assert.equal(ordinaryMoves(f).length,2,'do not continually animate through pending prefix chunks');
 f.admit('experience',false);f.admit('about',false);f.timer(200);f.frame();settle(f);
 assert.equal(ordinaryMoves(f).length,3);assert.equal(f.targets.projects.getBoundingClientRect().top,12);f.dispose();
});
test('live reduced motion change during a cold geometry wait continues natively without losing the selected loading chapter',async()=>{
 const f=rig({cold:true});await f.click('#projects',0);settle(f);
 f.changeMotion(true);await microtasks();
 assert.equal(f.lenis.destroyed,true);assert.equal(f.native.at(-1).type,'projects');
 f.shift('projects',1000);f.admit('projects',false);f.admit('experience',false);f.admit('about',false);
 f.timer(200);f.frame();assert.equal(f.targets.projects.getBoundingClientRect().top,0);
 assert.deepEqual(f.pushes,['#projects']);assert.equal(f.focus.length,1);f.dispose();
});

test('anchor observer constructor/partial observe failures never abort navigation or strand event/root ownership',async()=>{
 for(const [resizeFault,mutationFault] of [['constructor','observe'],['observe','constructor'],['observe','observe']]){
  const f=rig({resizeFault,mutationFault});assert.equal(await f.click('#contact',0),true);
  assert.deepEqual(f.pushes,['#contact']);assert.equal(ordinaryMoves(f).length,1);
  if(resizeFault==='observe')assert.equal(f.observer.disconnected,true);
  if(mutationFault==='observe')assert.equal(f.mutations.at(-1).disconnected,true);
  settle(f);f.shift('contact',289);
  f.layout();f.frame();assert.equal(ordinaryMoves(f).length,1,'rejected observer callback is stale');
  f.timer(250);f.frame();assert.equal(ordinaryMoves(f).length,2);settle(f);
  assert.equal(f.targets.contact.getBoundingClientRect().top,12);
  f.timer(4500);assert.equal(f.classes.has('portfolio-anchor-journey'),false);
  assert.equal([...f.timers.values()].filter(t=>t.ms===250).length,0);
  assert.equal(f.win.count('pagehide'),0);f.dispose();assert.equal(f.frames.size,0);
 }
});
test('when both native observation paths reject, real cold prefix loading and later geometry still get measured without a permanent watcher',async()=>{
 const f=rig({cold:true,initialY:0,resizeFault:'constructor',mutationFault:'observe'});
 await f.click('#projects',0);settle(f);assert.equal(ordinaryMoves(f).length,1);
 f.shift('projects',1151);f.admit('experience',true);f.timer(250);f.frame();assert.equal(ordinaryMoves(f).length,1);
 f.shift('projects',1104);f.admit('about',false);f.admit('experience',false);f.admit('projects',false);
 // Only the bounded compatibility check can read these newly resolved DOM
 // markers. A queued notification from the rejected MO is ignored.
 f.timer(250);f.frame();assert.equal(ordinaryMoves(f).length,1);
 f.timer(200);f.frame();assert.equal(ordinaryMoves(f).length,2);settle(f);
 assert.equal(f.targets.projects.getBoundingClientRect().top,12);
 f.timer(4500);assert.equal(f.classes.has('portfolio-anchor-journey'),false);
 assert.equal([...f.timers.values()].filter(t=>t.ms===250).length,0);f.dispose();
});
test('a fallback compatibility check is canceled before user wheel/assistive movement and never appears on healthy observers',async()=>{
 const healthy=rig();await healthy.click('#contact');assert.equal([...healthy.timers.values()].filter(t=>t.ms===250).length,0);healthy.dispose();
 const f=rig({cold:true,resizeFault:'observe',mutationFault:'observe'});await f.click('#projects');settle(f);
 f.win.emit('wheel',{deltaY:200,ctrlKey:false});assert.equal([...f.timers.values()].filter(t=>t.ms===250).length,0);
 f.actual(900,true);f.shift('projects',700);f.admit('projects',false);f.timer(250);f.timer(22000);f.frame();
 assert.equal(f.win.scrollY,900);assert.equal(ordinaryMoves(f).length,1);assert.equal(f.classes.has('portfolio-anchor-journey'),false);f.dispose();
});

test('a stale maintained Lenis synthetic scrollend cannot prematurely settle another native fallback journey',async()=>{
 const f=rig({nativeOnly:true});await f.click('#contact');
 assert.equal([...f.timers.values()].filter(t=>t.ms===160).length,1);
 f.win.emit('scrollend',{detail:{lenisScrollEnd:true}});
 assert.equal([...f.timers.values()].filter(t=>t.ms===160).length,1);assert.equal(f.frames.size,0);
 f.win.emit('scrollend',{});assert.equal([...f.timers.values()].filter(t=>t.ms===160).length,0);assert.equal(f.frames.size,1);
 f.frame();f.dispose();
});

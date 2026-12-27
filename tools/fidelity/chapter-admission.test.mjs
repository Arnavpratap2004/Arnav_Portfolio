import assert from 'node:assert/strict';
import {test} from 'node:test';
import {watchChapter,limitedConnection} from '../../lib/chapter-admission.mjs';
class Events{
 listeners=new Map();
 addEventListener(k,fn){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(fn)}
 removeEventListener(k,fn){this.listeners.get(k)?.delete(fn)}
 emit(k){for(const f of [...this.listeners.get(k)??[]])f()}
 count(){return [...this.listeners.values()].reduce((s,v)=>s+v.size,0)}
}
function rig({save=false,net='4g',hash='',io=true,visible=true,rect=[1200,2200],idle=true,intro=true,prefix=null}={}){
 let ids=0,calls=0;const timers=new Map(),idles=new Map(),frames=new Map(),observers=[];
 const info=new Events(),win=new Events(),doc=new Events();Object.assign(info,{saveData:save,effectiveType:net});
 const add=(map,fn)=>{const n=++ids;map.set(n,fn);return n};
 Object.assign(win,{innerHeight:800,location:{hash},navigator:{connection:info},setTimeout:f=>add(timers,f),clearTimeout:id=>timers.delete(id),requestAnimationFrame:f=>add(frames,f),cancelAnimationFrame:id=>frames.delete(id)});
 if(idle)Object.assign(win,{requestIdleCallback:f=>add(idles,f),cancelIdleCallback:id=>idles.delete(id)});
 if(io)win.IntersectionObserver=class{constructor(cb,opts){if(io==='throw')throw Error('observer unavailable');this.slot={cb,opts,target:null,cleared:false};observers.push(this.slot)}observe(el){this.slot.target=el;if(io==='observe-throw')throw Error('observe unavailable')}disconnect(){this.slot.cleared=true}};
 Object.assign(doc,{defaultView:win,hidden:!visible});
 const attrs=new Map();if(prefix)attrs.set('data-anchor-prefix',prefix);
 const el={id:'projects',ownerDocument:doc,getAttribute:name=>attrs.get(name)??null,getBoundingClientRect:()=>({top:rect[0],bottom:rect[1]})};
 const stop=watchChapter(el,{preloadMargin:'1200px 0px',premountDelay:2100,introDone:intro},()=>calls++);
 const run=map=>{const a=[...map.values()];map.clear();a.forEach(f=>f())};
 const enter=(o=observers.at(-1))=>o.cb([{target:el,isIntersecting:true,intersectionRatio:.2}]);
 return {info,win,doc,el,rect,attrs,timers,idles,frames,observers,stop,run,enter,calls:()=>calls,subscriptions:()=>win.count()+doc.count()+info.count()};
}
test('data budget is explicit; supported ordinary networks retain the authored warmup',()=>{
 [null,{}, {saveData:false},{effectiveType:'3g'}].forEach(c=>assert.equal(limitedConnection(c),false));
 for(const c of [{saveData:true},{effectiveType:'2g'},{effectiveType:'slow-2g'}])assert.equal(limitedConnection(c),true);
 const t=rig();assert.equal(t.observers[0].opts.rootMargin,'1200px 0px');assert.equal(t.timers.size,1);t.run(t.timers);assert.equal(t.idles.size,1);t.run(t.idles);assert.equal(t.calls(),1);assert.equal(t.subscriptions(),0);t.stop();
});
test('explicit Save-Data/2G suppresses distant idle imports; actual intersection reveals content once',()=>{
 for(const opt of [{save:true},{net:'2g'},{net:'slow-2g'}]){
  const t=rig(opt);assert.equal(t.observers[0].opts.rootMargin,'0px');assert.equal(t.timers.size,0);t.enter();t.enter();assert.equal(t.calls(),1);assert.equal(t.subscriptions(),0);t.stop();
 }
});
test('deep links and already-visible content never wait for the intro or speculative fetching',()=>{
 for(const opts of [{save:true,hash:'#projects',intro:false},{save:true,rect:[-100,700],intro:false}]){const t=rig(opts);assert.equal(t.calls(),1);assert.equal(t.subscriptions(),0);t.stop()}
 const t=rig({save:true});t.win.location.hash='#experience';t.win.emit('hashchange');assert.equal(t.calls(),0);t.win.location.hash='#projects';t.win.emit('hashchange');assert.equal(t.calls(),1);t.stop();
});
test('an actual policy change cancels a broad observer and pending idle callback; stale callbacks do not mount',()=>{
 const t=rig();t.run(t.timers);const late=[...t.idles.values()][0],old=t.observers[0];t.info.saveData=true;t.info.emit('change');assert.ok(old.cleared);assert.equal(t.idles.size,0);assert.equal(t.observers.at(-1).opts.rootMargin,'0px');late();t.enter(old);assert.equal(t.calls(),0);t.info.saveData=false;t.info.emit('change');t.run(t.timers);t.run(t.idles);assert.equal(t.calls(),1);t.stop();
});
test('missing network events still suppress stale broad intersection and deferred admission',()=>{
 for(const phase of ['timer','idle','intersection']){
  const t=rig();if(phase==='idle')t.run(t.timers);t.info.effectiveType='2g';
  if(phase==='timer')t.run(t.timers);else if(phase==='idle')t.run(t.idles);else t.enter();
  assert.equal(t.calls(),0);assert.equal(t.observers.at(-1).opts.rootMargin,'0px');assert.equal(t.idles.size,0);t.stop();
 }
});
test('hidden documents do no warmup; return and cleanup do not resurrect stale callbacks',()=>{
 const t=rig({visible:false});assert.equal(t.observers.length,0);assert.equal(t.timers.size,0);t.win.location.hash='#projects';t.win.emit('hashchange');assert.equal(t.calls(),0);t.doc.hidden=false;t.doc.emit('visibilitychange');assert.equal(t.calls(),1);t.stop();
 const u=rig();const f=[...u.timers.values()][0];u.stop();f();u.enter();assert.equal(u.calls(),0);assert.equal(u.idles.size,0);assert.equal(u.subscriptions(),0);
});
test('without IntersectionObserver a saver still reaches chapters on scroll, coalescing input into one frame',()=>{
 const t=rig({io:false,save:true});assert.equal(t.calls(),0);for(let n=0;n<18;n++)t.win.emit('scroll');assert.equal(t.frames.size,1);t.run(t.frames);assert.equal(t.calls(),0);t.rect[0]=600;t.win.emit('resize');t.run(t.frames);assert.equal(t.calls(),1);assert.equal(t.subscriptions(),0);t.stop();
});
test('a non-idle-callback engine keeps the ordinary warmup and hidden tabs release work',()=>{
 const t=rig({idle:false});t.doc.hidden=true;t.doc.emit('visibilitychange');assert.equal(t.timers.size,0);t.doc.hidden=false;t.doc.emit('visibilitychange');t.run(t.timers);assert.equal(t.calls(),1);t.stop();
});

test('same-document programmatic selection admits only its requested saver chapter without a native hashchange',()=>{
 const t=rig({save:true,intro:false});
 assert.equal(t.timers.size,0);
 t.win.location.hash='#about';t.win.emit('portfolio:chapter-request');assert.equal(t.calls(),0);
 t.win.location.hash='#projects';t.win.emit('portfolio:chapter-request');assert.equal(t.calls(),1);
 t.win.emit('portfolio:chapter-request');t.win.emit('hashchange');assert.equal(t.calls(),1);
 assert.equal(t.subscriptions(),0);t.stop();
});

test('an explicit ordinary-network anchor can admit just its marked predecessor before initial geometry is measured',()=>{
 const t=rig({intro:false});t.win.location.hash='#contact';t.attrs.set('data-anchor-prefix','#contact');
 t.win.emit('portfolio:chapter-request');assert.equal(t.calls(),1);assert.equal(t.subscriptions(),0);t.stop();
});
test('late effect setup honors only the active prefix, while saver changes/native hashes never admit a stale predecessor',()=>{
 const t=rig({intro:false,hash:'#contact',prefix:'#contact'});assert.equal(t.calls(),1);t.stop();
 for(const options of [{save:true,hash:'#contact',prefix:'#contact'},{net:'slow-2g',hash:'#contact',prefix:'#contact'},{hash:'#about',prefix:'#contact'}]){
  const u=rig({...options,intro:false});u.win.emit('portfolio:chapter-request');u.win.emit('hashchange');
  assert.equal(u.calls(),0);u.stop();
 }
 const v=rig({intro:false});v.win.location.hash='#contact';v.attrs.set('data-anchor-prefix','#contact');
 v.info.saveData=true;v.win.emit('portfolio:chapter-request');assert.equal(v.calls(),0);v.stop();
});

for(const io of ['throw','observe-throw']) test('broken native '+io+' keeps actual saver scroll admission and invalidates queued callbacks',()=>{
 const t=rig({io,save:true});assert.equal(t.calls(),0);assert.equal(t.timers.size,0);
 if(io==='observe-throw'){assert.ok(t.observers[0].cleared);t.enter(t.observers[0]);assert.equal(t.calls(),0)}
 t.rect[0]=650;for(let i=0;i<8;i++)t.win.emit('scroll');assert.equal(t.frames.size,1);t.run(t.frames);assert.equal(t.calls(),1);assert.equal(t.subscriptions(),0);t.stop();
});

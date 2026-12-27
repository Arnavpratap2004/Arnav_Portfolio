import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decorativeRenderer, disposeDecorative, ownedDecorativeLoads, watchDecorativeScene, decorativeSize} from '../../lib/decorative-renderer.mjs';

const host=()=>({dataset:{}}), factory=c=>({canvas:c});
function make(options) {
  const el=host(), canvas=new EventTarget(), renderer=factory(canvas);
  const surface=decorativeRenderer(el,()=>renderer,r=>r.canvas,options);
  return {el,canvas,renderer,surface};
}
const lost=canvas=>{
  const event=new Event('webglcontextlost',{cancelable:true});
  canvas.dispatchEvent(event);
  return event.defaultPrevented;
};
const restore=canvas=>canvas.dispatchEvent(new Event('webglcontextrestored'));

test('a rejected context leaves the original section, without throwing into React',()=>{
  const el=host();
  assert.equal(decorativeRenderer(el,()=>{throw Error('GPU unavailable')},r=>r.canvas),null);
  assert.equal(el.dataset.renderState,'still');
});
test('a driver that returns no drawing surface is handled',()=>{
  const el=host();
  assert.equal(decorativeRenderer(el,()=>factory(null),r=>r.canvas),null);
  assert.equal(el.dataset.renderState,'still');
});
test('loss suspends drawing; a supported restoration retains the still until a successful repaint',()=>{
  const {el,canvas,renderer,surface}=make(), changes=[];
  surface.onChange(state=>changes.push(state));
  assert.equal(surface.renderer,renderer);
  assert.equal(surface.available(),true);
  assert.equal(lost(canvas),true); // request native restoration
  assert.equal(surface.available(),false);
  assert.equal(el.dataset.renderState,'still');
  let frames=0;
  assert.equal(surface.draw(()=>frames++),false);
  assert.equal(frames,0);
  restore(canvas);
  assert.equal(surface.available(),true);
  assert.equal(el.dataset.renderState,'still');
  assert.equal(surface.draw(()=>frames++),true);
  assert.equal(frames,1);
  assert.equal(el.dataset.renderState,'live');
  assert.deepEqual(changes,['lost','ready']);
  surface.dispose();
  assert.equal(surface.draw(()=>frames++),false);
  lost(canvas);
  assert.equal(el.dataset.renderState,'live');
});
test('ordinary animation frames do not repeatedly mutate CSS fallback state',()=>{
  let state, mutations=0;
  const el={dataset:{get renderState(){return state},set renderState(value){state=value;mutations++}}};
  const canvas=new EventTarget(), surface=decorativeRenderer(el,()=>factory(canvas),r=>r.canvas);
  for(let i=0;i<240;i++) assert.equal(surface.draw(()=>{}),true);
  assert.equal(mutations,2);
  lost(canvas);restore(canvas);surface.draw(()=>{});
  assert.equal(mutations,4);
  surface.dispose();
});
test('non-restoring OGL does not reveal or draw with destroyed GPU resource handles',()=>{
  const {el,canvas,surface}=make({restoresContext:false}), changes=[];
  surface.onChange(state=>changes.push(state));
  assert.equal(lost(canvas),false);
  restore(canvas);
  assert.equal(el.dataset.renderState,'still');
  assert.equal(surface.available(),false);
  assert.deepEqual(changes,['failed']);
  surface.dispose();
});
test('texture or draw errors latch the still even after a native restoration and release once',()=>{
  const {el,canvas,surface}=make();
  let cleaned=0;
  surface.onChange(state=>{ if(state==='failed') cleaned++; });
  assert.equal(surface.draw(()=>{throw Error('draw failed');}),false);
  surface.unavailable();
  restore(canvas);
  assert.equal(surface.draw(()=>assert.fail('paint after terminal failure')),false);
  assert.equal(cleaned,1);
  assert.equal(el.dataset.renderState,'still');
});
test('restoration failure immediately returns to the still without exposing a blank canvas',()=>{
  const {el,canvas,surface}=make(), changes=[];
  surface.onChange(state=>changes.push(state));
  lost(canvas);restore(canvas);
  assert.equal(surface.draw(()=>{throw Error('restore rejected');}),false);
  assert.equal(el.dataset.renderState,'still');
  assert.deepEqual(changes,['lost','ready','failed']);
});
test('disposal during failure callback is safe, idempotent, and cannot restart animation',()=>{
  const {el,canvas,surface}=make();
  let calls=0;
  surface.onChange(state=>{if(state==='failed'){calls++;surface.dispose();}});
  assert.equal(surface.draw(()=>{throw Error('device lost');}),false);
  surface.dispose();
  restore(canvas);
  assert.equal(calls,1);
  assert.equal(el.dataset.renderState,'still');
});
test('one failed disposer cannot stop later owned resources from being freed',()=>{
  const released=[];
  disposeDecorative(()=>released.push('mesh'),()=>{throw Error('GL lost');},()=>released.push('textures'));
  assert.deepEqual(released,['mesh','textures']);
});

function fakeClock() {
  let id=0;
  const pending=new Map();
  return {
    get pending(){return pending.size},
    setTimeout(callback){ pending.set(++id,callback);return id; },
    clearTimeout(id){pending.delete(id);},
    expire(){ for(const cb of [...pending.values()])cb(); },
  };
}
function fixture() {
  const timer=fakeClock(), owner=ownedDecorativeLoads({timer,timeoutMs:50});
  let disposed=0, loaded, rejected;
  const placeholder={dispose(){disposed++;}};
  const promise=owner.load((resolve,reject)=>{
    loaded=resolve;rejected=reject;return placeholder;
  });
  return {timer,owner,promise,placeholder,loaded,rejected,get disposed(){return disposed;}};
}
test('a rejected texture immediately allows cleanup of its allocated placeholder', async()=>{
  const f=fixture();
  const rejected=assert.rejects(f.promise,/404/);
  f.rejected(Error('404 texture unavailable'));
  await rejected;
  assert.equal(f.timer.pending,0);
  f.owner.dispose();f.owner.dispose();
  assert.equal(f.disposed,1);
});
test('a stalled texture times out instead of holding the hidden renderer forever',async()=>{
  const f=fixture();
  const rejected=assert.rejects(f.promise,/timed out/);
  f.timer.expire();await rejected;
  f.owner.dispose();
  assert.equal(f.disposed,1);
  f.loaded(f.placeholder); // Late callback cannot restart the scene.
  assert.equal(f.timer.pending,0);
});
test('strict-mode remount/unmount cancels the wait and frees exactly the old resource',async()=>{
  const old=fixture();
  const oldRejected=assert.rejects(old.promise,/closed/);
  old.owner.dispose();await oldRejected;
  const next=fixture();
  old.loaded(old.placeholder);
  next.loaded(next.placeholder);
  assert.equal(await next.promise,next.placeholder);
  assert.equal(old.disposed,1);
  assert.equal(next.disposed,0);
  next.owner.dispose();assert.equal(next.disposed,1);
  assert.equal(old.timer.pending+next.timer.pending,0);
});


test('initialization and a drawing-buffer resize cannot claim live art until a successful paint',()=>{
 const {el,surface}=make();
 assert.equal(el.dataset.renderState,'still');
 assert.equal(surface.draw(()=>{}),true);assert.equal(el.dataset.renderState,'live');
 surface.invalidate();assert.equal(el.dataset.renderState,'still');assert.equal(surface.available(),true);
 surface.draw(()=>{});assert.equal(el.dataset.renderState,'live');
 surface.dispose();
});
test('an unusable returned drawing surface releases any renderer resource before retaining the still',()=>{
 const el=host();let disposed=0,contexts=0;
 const result=decorativeRenderer(el,()=>({canvas:null,dispose:()=>disposed++,forceContextLoss:()=>contexts++}),r=>r.canvas);
 assert.equal(result,null);assert.equal(disposed,1);assert.equal(contexts,1);assert.equal(el.dataset.renderState,'still');
});
test('a failing state listener cannot prevent subsequent owners from releasing during context loss',()=>{
 const {surface,canvas}=make();let notified=0;
 surface.onChange(()=>{throw Error('injected owner failure')});surface.onChange(()=>notified++);
 lost(canvas);assert.equal(notified,1);assert.equal(surface.available(),false);surface.dispose();
});
function sceneFixture({hidden=false,save=false,reduced=false,io=true,ro=true,creationFails=false,initialDpr=2,ioObserveFail=false,ioSyncEntry=false}={}){
 const doc=new EventTarget(),win=new EventTarget(),motion=new EventTarget(),network=new EventTarget();let observer,opens=0,releases=0,changes=0,scene;
 Object.assign(network,{saveData:save,effectiveType:'4g'});motion.matches=reduced;doc.hidden=hidden;
 Object.assign(win,{navigator:{connection:network},devicePixelRatio:initialDpr,matchMedia:()=>motion});
 doc.defaultView=win;
 if(io)win.IntersectionObserver=class{constructor(fn,opts){observer={fn,opts,disconnects:0}}observe(el){observer.el=el;if(ioSyncEntry)observer.fn([{target:el,isIntersecting:true,intersectionRatio:1}]);if(ioObserveFail)throw Error('partial observe failure')}disconnect(){observer.disconnects++}};
 if(ro)win.ResizeObserver=class{};
 const el={ownerDocument:doc,dataset:{},clientWidth:390,clientHeight:730};
 const stop=watchDecorativeScene(el,context=>{
  opens++;scene=context;
  if(creationFails)throw Error('injected setup failure');
  const unsubscribe=context.onVisibility(()=>changes++);
  return ()=>{unsubscribe();releases++};
 });
 const emit=(target,type)=>target.dispatchEvent(new Event(type));
 return {el,doc,win,motion,network,observer,stop,get scene(){return scene},get opens(){return opens},get releases(){return releases},get changes(){return changes},
  visibility(value,ratio=value?1:0){observer?.fn([{target:el,isIntersecting:value,intersectionRatio:ratio}])},
  setHidden(value){doc.hidden=value;emit(doc,'visibilitychange')},
  setReduced(value){motion.matches=value;emit(motion,'change')},
  setSaver(value,notify=true){network.saveData=value;if(notify)emit(network,'change')},
 };
}
test('no decorative context or still asset marker while an ordinary chapter is offscreen, hidden or only touches the viewport edge',()=>{
 const f=sceneFixture({hidden:true});
 assert.equal(f.opens,0);assert.equal(f.el.dataset.renderState,undefined);
 f.visibility(true,0);f.setHidden(false);assert.equal(f.opens,0);
 f.setHidden(true);f.visibility(true);assert.equal(f.opens,0);
 f.setHidden(false);assert.equal(f.opens,1);assert.equal(f.scene.visible(),true);
 f.visibility(false);assert.equal(f.scene.visible(),false);assert.equal(f.releases,0);
 f.visibility(true);assert.equal(f.opens,1);assert.equal(f.scene.visible(),true);
 f.stop();assert.equal(f.releases,1);assert.equal(f.observer.disconnects,1);assert.equal(f.scene.visible(),false);
});
test('Saver/reduced motion use the same exact still without constructing a GPU scene; explicit changes safely re-admit',()=>{
 for(const policy of ['save','reduced']){
  const f=sceneFixture({[policy]:true});f.visibility(true);
  assert.equal(f.opens,0);assert.equal(f.el.dataset.renderState,'still');
  (policy==='save'?f.setSaver:f.setReduced)(false);assert.equal(f.opens,1);
  const old=f.scene;(policy==='save'?f.setSaver:f.setReduced)(true);
  assert.equal(f.releases,1);assert.equal(old.visible(),false);
  assert.equal(f.el.dataset.renderState,'still');
  f.visibility(false);(policy==='save'?f.setSaver:f.setReduced)(false);assert.equal(f.opens,1);
  f.visibility(true);assert.equal(f.opens,2);f.stop();assert.equal(f.releases,2);
 }
});
test('a network preference change without an event is read before the next actual render',()=>{
 const f=sceneFixture();f.visibility(true);f.setSaver(true,false);
 assert.equal(f.scene.visible(),false);assert.equal(f.releases,1);assert.equal(f.el.dataset.renderState,'still');
 f.stop();
});
test('missing observer APIs and failed scene creation retain still and do not spin on subsequent viewport entry',()=>{
 for(const option of ['io','ro']){
  const f=sceneFixture({[option]:false});assert.equal(f.opens,0);assert.equal(f.el.dataset.renderState,'still');f.stop();
 }
 const fail=sceneFixture({creationFails:true});fail.visibility(true);fail.visibility(false);fail.visibility(true);
 assert.equal(fail.opens,1);assert.equal(fail.el.dataset.renderState,'still');fail.stop();
});
test('renderer size describes the actual chapter host and freshly capped display pixel ratio',()=>{
 const f=sceneFixture();assert.deepEqual(decorativeSize(f.el,1.25),{width:390,height:730,pixelRatio:1.25});
 f.el.clientWidth=700;f.el.clientHeight=430;f.win.devicePixelRatio=1.1;
 assert.deepEqual(decorativeSize(f.el,1.5),{width:700,height:430,pixelRatio:1.1});f.stop();
});

test('a released scene lease cannot see or subscribe to the new visible lease',()=>{
 const f=sceneFixture();f.visibility(true);const old=f.scene;
 f.setSaver(true);f.setSaver(false);
 assert.equal(f.opens,2);assert.notEqual(f.scene,old);assert.equal(old.visible(),false);assert.equal(f.scene.visible(),true);
 let staleCalls=0;old.onVisibility(()=>staleCalls++);f.visibility(false);f.visibility(true);
 assert.equal(staleCalls,0);assert.equal(old.visible(),false);f.stop();
});


test('a rejected partial visibility observation invalidates queued callbacks and releases even a synchronously admitted owner',()=>{
 for(const ioSyncEntry of [false,true]){
  const f=sceneFixture({ioObserveFail:true,ioSyncEntry});
  assert.equal(f.observer.disconnects,1);assert.equal(f.el.dataset.renderState,'still');
  assert.equal(f.opens,ioSyncEntry?1:0);assert.equal(f.releases,ioSyncEntry?1:0);
  f.visibility(true);f.setHidden(false);assert.equal(f.opens,ioSyncEntry?1:0);
  if(ioSyncEntry)assert.equal(f.scene.visible(),false);f.stop();
 }
});

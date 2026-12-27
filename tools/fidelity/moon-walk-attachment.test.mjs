// Execute the actual component with controlled native-media, preference, timer
// and hook doubles. No browser claims, real decoding or network requests.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {syncBackdrop} from '../../lib/backdrop-playback.mjs';

const source=readFileSync(new URL('../../components/contact/MoonWalkMedia.tsx',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const jsx=(type,props)=>({type,props:props??{}});
const runtime={jsx,jsxs:jsx,Fragment:'fragment'};
function find(tree,type) {
 if(Array.isArray(tree)){for(const n of tree){const found=find(n,type);if(found)return found;}return null;}
 if(!tree?.props)return null;
 return tree.type===type?tree:find(tree.props.children,type);
}
function fixture({saveData=false,width=1280,hidden=false,reduce=false,effectiveType='4g',inView=true,connectionEvents=true,hasConnection=true,rejectPlay=false}={}) {
 const doc=new EventTarget(),win=new EventTarget(),narrow=new EventTarget(),motion=new EventTarget();
 const network=connectionEvents?new EventTarget():{};
 Object.assign(network,{saveData,effectiveType});doc.hidden=hidden;narrow.matches=width<=767;motion.matches=reduce;
 win.matchMedia=query=>query.includes('max-width')?narrow:motion;
 const timers=new Map(),intervals=new Map();let id=0;
 win.setTimeout=fn=>{timers.set(++id,fn);return id;};win.clearTimeout=n=>timers.delete(n);
 win.setInterval=fn=>{intervals.set(++id,fn);return id;};win.clearInterval=n=>intervals.delete(n);
 const slots=[],effects=[],refs=[],pending=[],created=[];
 let cursor=0,dirty,tree,node,media,closed=false;
 const react={
  useRef(initial){const i=cursor++;if(!refs[i])refs[i]={current:initial};return refs[i];},
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{
   const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}
  }];},
  useEffect(fn,deps){const i=cursor++;const old=effects[i];if(!old||deps.length!==old.deps.length||deps.some((v,j)=>!Object.is(v,old.deps[j])))pending.push({i,fn,deps});},
 };
 const imports={'react':react,'react/jsx-runtime':runtime,'framer-motion':{useReducedMotion:()=>motion.matches},'@/lib/backdrop-playback.mjs':{syncBackdrop},'next/image':{__esModule:true,default:'posterImage'}};
 const exports={};vm.runInNewContext(code,{exports,require:name=>imports[name],window:win,document:doc,navigator:hasConnection?{connection:network}:{},console});
 function createVideo(props){
  const v=new EventTarget(),attrs=new Map([['src',props.src]]);
  v.props=props;v.paused=true;v.readyState=4;v.playCalls=0;v.pauseCalls=0;v.loadCalls=0;
  v.hasAttribute=name=>attrs.has(name);v.removeAttribute=name=>attrs.delete(name);
  v.play=()=>{v.playCalls++;if(rejectPlay)return Promise.reject(Error('autoplay blocked'));
   v.paused=false;v.props.onPlaying?.({currentTarget:v});return Promise.resolve();};
  v.pause=()=>{if(!v.paused){v.paused=true;v.pauseCalls++;v.props.onPause?.({currentTarget:v});}};
  // Native `load` with no source aborts the previous media selection. Deliver
  // a synthetic stale error too, so the component must not latch intentional teardown.
  v.load=()=>{v.loadCalls++;v.readyState=0;v.props.onError?.({currentTarget:v});};
  created.push(v);return v;
 }
 function render(){
  if(closed)return;
  let count=0;
  do{
   if(++count>30)throw Error('Unexpected React render loop');
   dirty=false;cursor=0;pending.length=0;
   tree=exports.MoonWalkMedia({isInView:inView});
   node=find(tree,'video');
   if(node){if(!media)media=createVideo(node.props);media.props=node.props;node.props.ref.current=media;}
   else {if(refs[0])refs[0].current=null;media=null;}
   for(const {i,fn,deps} of pending){effects[i]?.cleanup?.();effects[i]={deps,cleanup:fn()};}
  }while(dirty);
 }
 render();
 const emit=(target,name)=>{target.dispatchEvent?.(new Event(name));if(dirty)render();};
 return {
  timers,intervals,created,doc,win,network,
  get video(){return media},get node(){return node},get poster(){return find(tree,'posterImage')},
  attach(){const work=[...timers.values()];timers.clear();work.forEach(fn=>fn());if(dirty)render();},
  tickPolicy(){for(const fn of [...intervals.values()])fn();if(dirty)render();},
  changeData(value){network.saveData=value;if(connectionEvents)emit(network,'change');},
  changeNetwork(type){network.effectiveType=type;if(connectionEvents)emit(network,'change');},
  changeWidth(value,notify=true){narrow.matches=value<=767;if(notify)emit(narrow,'change');},
  changeHidden(value,notify=true){doc.hidden=value;if(notify)emit(doc,'visibilitychange');},
  changeMotion(value,notify=true){motion.matches=value;if(notify){emit(motion,'change');render();}},
  setInView(value){inView=value;render();},
  posterError(){find(tree,'posterImage').props.onError();if(dirty)render();},
  videoError(){media.props.onError({currentTarget:media});if(dirty)render();},
  flush(){if(dirty)render();},
  dispose(){closed=true;for(const e of effects)e?.cleanup?.();},
 };
}

test('first-render low-data/phone/reduced/hidden cases never mount a video source',()=>{
 for(const options of [{saveData:true},{effectiveType:'2g'},{effectiveType:'slow-2g'},{width:390},{reduce:true},{hidden:true},{inView:false}]){
  const f=fixture(options);assert.equal(f.timers.size,0);assert.equal(f.video,null);
  assert.equal(f.poster.props.src,'/moon-walk/moon-walk-poster.webp');assert.equal(f.poster.props.style.opacity,1);
  if(options.width||options.reduce||options.hidden||options.inView===false)assert.equal(f.intervals.size,0);
  f.dispose();assert.equal(f.intervals.size,0);
 }
});
test('connection, width, visibility and motion changes cancel an in-flight 180ms attachment immediately',()=>{
 for(const change of [f=>f.changeData(true),f=>f.changeNetwork('2g'),f=>f.changeWidth(390),f=>f.changeHidden(true),f=>f.changeMotion(true),f=>f.setInView(false)]){
  const f=fixture();assert.equal(f.timers.size,1);change(f);assert.equal(f.timers.size,0);
  f.attach();assert.equal(f.video,null);assert.equal(f.created.length,0);assert.equal(f.poster.props.style.opacity,1);f.dispose();
 }
});
test('an unsignalled preference change during the debounce is read fresh before any HTML video attaches',()=>{
 const f=fixture({connectionEvents:false});
 assert.equal(f.timers.size,1);f.changeData(true);assert.equal(f.timers.size,1);
 f.attach();assert.equal(f.created.length,0);assert.equal(f.video,null);
 f.changeData(false);f.tickPolicy();assert.equal(f.timers.size,1);f.attach();
 assert.equal(f.video.paused,false);assert.equal(f.created.length,1);
 f.dispose();
});
test('fresh debounce checks also catch an unsignalled width, hidden-tab or reduced-motion change',()=>{
 for(const change of [f=>f.changeWidth(390,false),f=>f.changeHidden(true,false),f=>f.changeMotion(true,false)]){
  const f=fixture();assert.equal(f.timers.size,1);change(f);f.attach();
  assert.equal(f.created.length,0);assert.equal(f.video,null);f.dispose();
 }
});
test('an already-queued stale timer cannot reverse changed permission or resurrect an old mount',()=>{
 const f=fixture();const stale=[...f.timers.values()][0];f.changeData(true);stale();f.flush();
 assert.equal(f.video,null);assert.equal(f.created.length,0);
 f.changeData(false);const after=[...f.timers.values()][0];f.dispose();after();f.flush();
 assert.equal(f.created.length,0);assert.equal(f.timers.size,0);
});
test('playing desktop drops the real source immediately when Save-Data/2G or phone policy is enabled',()=>{
 for(const deny of [f=>f.changeData(true),f=>f.changeNetwork('2g'),f=>f.changeWidth(390),f=>f.changeMotion(true)]){
  const f=fixture();f.attach();const old=f.video;
  assert.equal(old.paused,false);assert.equal(old.hasAttribute('src'),true);
  deny(f);
  assert.equal(f.video,null);assert.equal(old.paused,true);assert.equal(old.hasAttribute('src'),false);assert.equal(old.loadCalls,1);
  assert.equal(f.poster.props.style.opacity,1);
  f.dispose();
 }
});
test('restoring a permitted network/width/visibility/motion state creates a fresh debounced movie, including a deliberately aborted source',()=>{
 const scenarios=[
  [f=>f.changeData(true),f=>f.changeData(false)],
  [f=>f.changeWidth(390),f=>f.changeWidth(1280)],
  [f=>f.changeMotion(true),f=>f.changeMotion(false)],
 ];
 for(const [deny,allow] of scenarios){
  const f=fixture();f.attach();const old=f.video;deny(f);assert.equal(f.video,null);
  allow(f);assert.equal(f.timers.size,1);f.attach();assert.ok(f.video);assert.notEqual(f.video,old);
  assert.equal(f.video.hasAttribute('src'),true);assert.equal(f.video.paused,false);assert.equal(f.created.length,2);f.dispose();
 }
 for(const [deny,allow] of [[f=>f.changeHidden(true),f=>f.changeHidden(false)],[f=>f.setInView(false),f=>f.setInView(true)]]){
  const f=fixture();deny(f);assert.equal(f.timers.size,0);allow(f);assert.equal(f.timers.size,1);f.attach();
  assert.equal(f.video.paused,false);f.dispose();
 }
});
test('policy fallback also halts an already playing source if Network Information omits its change event',()=>{
 const f=fixture({connectionEvents:false});f.attach();const old=f.video;assert.equal(old.paused,false);
 f.changeData(true);assert.equal(f.video,old);f.tickPolicy();
 assert.equal(f.video,null);assert.equal(old.hasAttribute('src'),false);assert.equal(old.loadCalls,1);
 f.changeData(false);f.tickPolicy();assert.equal(f.timers.size,1);f.attach();assert.equal(f.video.paused,false);f.dispose();
});
test('a normal desktop retains the existing poster/MP4 and plays without the duplicate JPEG poster request',()=>{
 const f=fixture();f.attach();
 assert.equal(f.node.props.src,'/moon-walk/moon-walk-1080.mp4');
 assert.equal(f.node.props.poster,undefined);
 assert.equal(f.node.props.preload,'metadata');assert.equal(f.node.props.style.opacity,1);
 assert.equal(f.poster.props.src,'/moon-walk/moon-walk-poster.webp');
 assert.equal(f.poster.props.style.opacity,.08);
 f.posterError();assert.equal(f.poster.props.src,'/moon-walk/moon-walk-poster.jpg');
 f.posterError();assert.equal(f.poster.props.src,'/moon-walk/moon-walk-poster.jpg');
 assert.equal(f.node.props.poster,undefined);f.dispose();
});
test('an ordinary desktop pauses offscreen/hidden, reuses otherwise valid media and does no background policy polling',()=>{
 const f=fixture();f.attach();const first=f.video;
 f.changeHidden(true);assert.equal(first.paused,true);assert.equal(first.hasAttribute('src'),true);assert.equal(f.intervals.size,0);
 f.changeHidden(false);assert.equal(f.video,first);assert.equal(first.paused,false);
 f.setInView(false);assert.equal(first.paused,true);assert.equal(f.intervals.size,0);
 f.setInView(true);assert.equal(f.video,first);assert.equal(first.paused,false);f.dispose();assert.equal(f.intervals.size,0);
});
test('genuine video error leaves the original poster without trying a new movie every poll or preference change',()=>{
 const f=fixture();f.attach();const old=f.video;f.videoError();assert.equal(f.video,null);assert.equal(f.poster.props.style.opacity,1);
 assert.equal(old.hasAttribute('src'),false);assert.equal(old.loadCalls,1);
 assert.equal(f.intervals.size,0);f.changeData(true);f.changeData(false);f.changeWidth(390);f.changeWidth(1280);
 f.tickPolicy();f.attach();assert.equal(f.created.length,1);assert.equal(f.video,null);
 f.dispose();
});
test('an autoplay rejection does not manufacture a playing state or hide the still',async()=>{
 const f=fixture({rejectPlay:true});f.attach();await Promise.resolve();await Promise.resolve();f.flush();
 assert.equal(f.poster.props.style.opacity,1);assert.equal(f.node.props.style.opacity,0);assert.equal(f.video.paused,true);f.dispose();
});
test('without Network Information, existing desktop visuals remain possible and ordinary cleanup releases every timer',()=>{
 const f=fixture({hasConnection:false});assert.equal(f.intervals.size,0);assert.equal(f.timers.size,1);
 f.attach();assert.equal(f.video.paused,false);assert.equal(f.intervals.size,0);const old=f.video;f.dispose();
 assert.equal(old.paused,true);assert.equal(f.timers.size,0);
});
test('effect cleanup cancels pending work and unsubscribes all preference sources',()=>{
 const f=fixture();assert.equal(f.timers.size,1);assert.equal(f.intervals.size,1);f.dispose();
 assert.equal(f.timers.size,0);assert.equal(f.intervals.size,0);
 f.changeData(true);f.changeWidth(390);f.changeHidden(true);f.changeMotion(true);
 // Direct fake media changes after unmount must not revive an attachment.
 f.attach();assert.equal(f.created.length,0);assert.equal(f.intervals.size,0);assert.equal(f.timers.size,0);
});

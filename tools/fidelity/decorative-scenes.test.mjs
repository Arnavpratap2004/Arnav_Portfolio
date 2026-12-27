// Run the actual three TSX scene effects against deterministic WebGL/OGL and
// DOM doubles. This counts work/resource ownership, not physical GPU timings,
// battery drain, or real driver restoration. Shader source/art are unchanged.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as helpers from '../../lib/decorative-renderer.mjs';

const sources = Object.fromEntries(['GlassBackground','ParticleNebula','LineWaves'].map(name => {
 const path = new URL('../../components/ui/'+name+'.tsx', import.meta.url);
 return [name, ts.transpileModule(readFileSync(path,'utf8'), {
  compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
 }).outputText];
}));
const jsx=(type,props)=>({type,props:props??{}});

function rig(name,{hidden=false,saver=false,reduced=false,observer=true,resizeObserver=true,resizeThrows=false,ioObserveThrows=false,roObserveThrows=false,contextThrows=false,geometryThrowAt=0,programFails=false,ambientObserver=true}={}) {
 const win=new EventTarget(),doc=new EventTarget(),network=new EventTarget(),motion=new EventTarget();
 const frames=new Map(),timers=new Map(),ios=[],ros=[],mos=[],renderers=[],geometries=[],materials=[],textures=[],composers=[],passes=[],programs=[],cameras=[];
 let nextId=0,clock=100,effect,cleanup,drawFailure=false;
 const classes=new Set(),bodyClasses=new Set();
 const element=values=>({classList:{contains:x=>values.has(x)}});
 doc.documentElement=element(classes);doc.body=element(bodyClasses);doc.hidden=hidden;doc.defaultView=win;
 motion.matches=reduced;Object.assign(network,{saveData:saver,effectiveType:'4g'});
 Object.assign(win,{innerWidth:390,innerHeight:844,devicePixelRatio:2,scrollY:0,navigator:{hardwareConcurrency:4,connection:network},matchMedia:()=>motion});
 const container={ownerDocument:doc,dataset:{},clientWidth:390,clientHeight:name==='GlassBackground'?1950:620,children:[],
  appendChild(c){this.children.push(c);return c;},contains(c){return this.children.includes(c);},
  removeChild(c){const i=this.children.indexOf(c);if(i<0)throw Error('missing canvas');this.children.splice(i,1);},
  getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight}},
 };
 const raf=fn=>{frames.set(++nextId,fn);return nextId;};
 const cancel=id=>frames.delete(id);
 const setTimer=(fn,ms)=>{timers.set(++nextId,{fn,ms});return nextId;};
 const clearTimer=id=>timers.delete(id);
 class IO {
  constructor(fn,opts){this.fn=fn;this.opts=opts;this.disconnected=false;ios.push(this);}
  observe(el){this.el=el;if(ioObserveThrows)throw Error('injected partial IO observe failure');}
  disconnect(){this.disconnected=true;}
 }
 class RO {
  constructor(fn){if(resizeThrows)throw Error('injected RO constructor failure');this.fn=fn;this.disconnected=false;ros.push(this);}
  observe(el){this.el=el;if(roObserveThrows)throw Error('injected partial RO observe failure');}
  disconnect(){this.disconnected=true;}
 }
 class MO {
  constructor(fn){this.fn=fn;this.disconnected=false;this.seen=[];mos.push(this);}
  observe(el,opts){this.seen.push({el,opts});}
  disconnect(){this.disconnected=true;}
 }
 if(observer)win.IntersectionObserver=IO;
 if(resizeObserver)win.ResizeObserver=RO;
 if(ambientObserver)win.MutationObserver=MO;

 function canvas() {
  const c=new EventTarget();Object.assign(c,{style:{},width:300,height:150,getBoundingClientRect:()=>container.getBoundingClientRect()});return c;
 }
 class WebGLRenderer {
  constructor(opts){if(contextThrows)throw Error('context unavailable');this.opts=opts;this.domElement=canvas();this.debug={};this.sizes=[];this.draws=0;this.disposes=0;this.losses=0;renderers.push(this);}
  setDrawingBufferSize(w,h,dpr){this.sizes.push({w,h,dpr});this.domElement.width=Math.floor(w*dpr);this.domElement.height=Math.floor(h*dpr);}
  setClearColor(){}
  render(){if(drawFailure)throw Error('injected shader draw failure');this.draws++;}
  dispose(){this.disposes++;}
  forceContextLoss(){this.losses++;}
 }
 class Geometry {
  constructor(){if(geometryThrowAt&&geometries.length+1===geometryThrowAt)throw Error('geometry allocation failed');this.attributes={};this.disposes=0;geometries.push(this);}
  setAttribute(name,value){this.attributes[name]=value;}
  dispose(){this.disposes++;}
 }
 class Material {
  constructor(opts){this.opts=opts;this.uniforms=opts.uniforms;this.disposes=0;materials.push(this);}
  dispose(){this.disposes++;}
 }
 class Object3D {
  constructor(geometry,material){this.geometry=geometry;this.material=material;this.position={x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z})}};this.rotation={x:0,y:0,z:0};}
 }
 class Scene extends Object3D {
  children=[];
  add(object){this.children.push(object);}
  traverse(fn){fn(this);this.children.forEach(fn);}
 }
 class Camera extends Object3D {
  constructor(_fov,aspect){super();this.aspect=aspect;this.updates=0;cameras.push(this);}
  lookAt(){}
  updateProjectionMatrix(){this.updates++;}
 }
 class Vector2 {
  constructor(x=0,y=0){this.x=x;this.y=y;}
  set(x,y){this.x=x;this.y=y;}
  lerp(v,r){this.x+=(v.x-this.x)*r;this.y+=(v.y-this.y)*r;}
  copy(v){this.x=v.x;this.y=v.y;}
 }
 class Color {constructor(){this.r=this.g=this.b=0.7;}}
 class TextureLoader {
  load(path,resolve,_progress,reject){const resource={path,disposes:0,dispose(){this.disposes++;}};
   textures.push({path,resource,resolve:()=>resolve(resource),reject});return resource;}
 }
 class Composer {
  constructor(renderer){this.renderer=renderer;this.disposes=0;this.draws=0;this.sizes=[];composers.push(this);}
  addPass(){}
  setSize(w,h){this.sizes.push({w,h});}
  render(){this.renderer.render();this.draws++;}
  dispose(){this.disposes++;}
 }
 class ShaderPass {
  constructor(opts){this.uniforms=opts.uniforms;this.disposes=0;passes.push(this);}
  dispose(){this.disposes++;}
 }
 class OGLRenderer {
  constructor(opts){
   if(contextThrows)throw Error('context unavailable');this.opts=opts;this.dpr=opts.dpr;this.sizes=[];this.draws=0;this.losses=0;this.gl={
    canvas:canvas(),LINK_STATUS:1,clearColor(){},getProgramParameter:()=>!programFails,
    deleteShader:()=>{},getExtension:()=>({loseContext:()=>this.losses++}),
   };renderers.push(this);
  }
  setSize(w,h){this.sizes.push({w,h,dpr:this.dpr});this.gl.canvas.width=Math.floor(w*this.dpr);this.gl.canvas.height=Math.floor(h*this.dpr);}
  render(){if(drawFailure)throw Error('injected OGL draw failure');this.draws++;}
 }
 class Triangle {constructor(){this.disposes=0;geometries.push(this);}remove(){this.disposes++;}}
 class Program {constructor(_gl,opts){this.uniforms=opts.uniforms;this.program={};this.vertexShader={};this.fragmentShader={};this.disposes=0;programs.push(this);}remove(){this.disposes++;}}
 class OGLMesh {}
 const three={
  WebGLRenderer,Scene,PerspectiveCamera:Camera,Vector2,TextureLoader,PlaneGeometry:Geometry,BufferGeometry:Geometry,
  BufferAttribute:class{},ShaderMaterial:Material,Points:Object3D,Mesh:Object3D,FogExp2:class{},Color,
  AmbientLight:Object3D,DirectionalLight:Object3D,Clock:class{getElapsedTime(){return clock/1000;}},
  AdditiveBlending:1,RepeatWrapping:2,ACESFilmicToneMapping:3,
 };
 const imports={
  react:{memo:x=>x,useEffect:fn=>{effect=fn;},useRef:current=>({current})},
  'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},
  '@/lib/decorative-renderer.mjs':{...helpers,ownedDecorativeLoads:options=>helpers.ownedDecorativeLoads({...options,timer:{setTimeout:setTimer,clearTimeout:clearTimer}})},
  three,
  'three/examples/jsm/postprocessing/EffectComposer.js':{EffectComposer:Composer},
  'three/examples/jsm/postprocessing/RenderPass.js':{RenderPass:class{}},
  'three/examples/jsm/postprocessing/ShaderPass.js':{ShaderPass},
  ogl:{Renderer:OGLRenderer,Program,Triangle,Mesh:OGLMesh},
 };
 const exports={};
 vm.runInNewContext(sources[name],{exports,require:id=>{if(id in imports)return imports[id];throw Error('Unexpected import '+id);},
  window:win,document:doc,navigator:win.navigator,requestAnimationFrame:raf,cancelAnimationFrame:cancel,
  setTimeout:setTimer,clearTimeout:clearTimer,performance:{now:()=>clock},
  ...(resizeObserver?{ResizeObserver:RO}:{}),...(observer?{IntersectionObserver:IO}:{}),
 });
 const view=(exports[name]??exports.default)({});view.props.ref.current=container;cleanup=effect();
 const emit=(target,event)=>target.dispatchEvent(new Event(event));
 const state=()=>{
  const r=renderers.at(-1);return {renderState:container.dataset.renderState,frames:frames.size,canvases:container.children.length,draws:r?.draws??0};
 };
 return {name,win,doc,network,motion,view,container,renderers,geometries,materials,textures,composers,passes,programs,cameras,frames,timers,ios,ros,mos,state,
  get renderer(){return renderers.at(-1)},get drawCanvas(){return renderers.at(-1)?.domElement??renderers.at(-1)?.gl.canvas},
  enter(){const io=ios[0];io?.fn([{target:container,isIntersecting:true,intersectionRatio:.25}]);},
  leave(){const io=ios[0];io?.fn([{target:container,isIntersecting:false,intersectionRatio:0}]);},
  setHidden(v){doc.hidden=v;emit(doc,'visibilitychange');},
  setSaver(v,notify=true){network.saveData=v;if(notify)emit(network,'change');},
  setReduced(v){motion.matches=v;emit(motion,'change');},
  resize(w,h,viewportWidth=win.innerWidth,dpr=win.devicePixelRatio){
   container.clientWidth=w;container.clientHeight=h;win.innerWidth=viewportWidth;win.devicePixelRatio=dpr;
   for(const ro of ros)if(!ro.disconnected)ro.fn([{target:container,contentRect:{width:w,height:h}}]);
   emit(win,'resize');
  },
  fireTimers(ms=150){for(const [id,record] of [...timers])if(record.ms===ms&&timers.delete(id))record.fn();},
  frame(ms=50){clock+=ms;const work=[...frames.values()];frames.clear();for(const fn of work)fn(clock);},
  advance(ms=50){clock+=ms;},
  pointer(){const event=new Event('pointermove');Object.assign(event,{clientX:120,clientY:230});win.dispatchEvent(event);},
  scroll(){emit(win,'scroll');},
  setScroll(v){if(v)classes.add('is-scrolling');else classes.delete('is-scrolling');for(const mo of mos)if(!mo.disconnected)mo.fn([]);},
  async finishTextures(){for(const t of textures)t.resolve();await Promise.resolve();await Promise.resolve();await new Promise(r=>setImmediate(r));},
  async rejectTexture(i=0){textures[i].reject(Error('texture unavailable'));await new Promise(r=>setImmediate(r));},
  lose(){const e=new Event('webglcontextlost',{cancelable:true});this.drawCanvas?.dispatchEvent(e);return e.defaultPrevented;},
  restore(){this.drawCanvas?.dispatchEvent(new Event('webglcontextrestored'));},
  failDraw(){drawFailure=true;},
  stop(){cleanup?.();},
 };
}

for(const name of Object.keys(sources)) {
 test(name+' creates no offscreen/hidden GPU work, shows a real still before first draw and reuses its visible resource',async()=>{
  const f=rig(name,{hidden:true});assert.equal(f.renderers.length,0);assert.equal(f.frames.size,0);
  f.enter();assert.equal(f.renderers.length,0);f.setHidden(false);assert.equal(f.renderers.length,1);
  assert.equal(f.container.dataset.renderState,'still');
  await f.finishTextures();f.frame();assert.equal(f.container.dataset.renderState,'live');assert.equal(f.renderer.draws,1);
  const initial=f.renderer;f.leave();assert.equal(f.frames.size,0);f.resize(420,710);assert.equal(f.timers.size,0);
  f.frame();assert.equal(initial.draws,1);assert.equal(f.renderers.length,1);
  f.enter();assert.equal(f.renderer,initial);assert.equal(f.container.dataset.renderState,'still');
  f.frame();assert.equal(f.container.dataset.renderState,'live');assert.equal(initial.draws,2);
  f.stop();assert.equal(f.frames.size,0);assert.equal(f.container.children.length,0);assert.equal(initial.losses,1);
 });
 test(name+' applies real reduced-motion/Saver fallbacks without context/texture creation and releases on live preference change',async()=>{
  const f=rig(name,{saver:true});f.enter();assert.equal(f.container.dataset.renderState,'still');
  assert.equal(f.renderers.length,0);assert.equal(f.textures.length,0);assert.equal(f.view.props['data-original-scene'],name==='GlassBackground'?'glass':name==='ParticleNebula'?'nebula':'waves');
  f.setSaver(false);assert.equal(f.renderers.length,1);await f.finishTextures();f.frame();
  const first=f.renderer;f.setReduced(true);assert.equal(first.losses,1);assert.equal(f.container.dataset.renderState,'still');assert.equal(f.frames.size,0);
  f.leave();f.setReduced(false);assert.equal(f.renderers.length,1);
  f.enter();assert.equal(f.renderers.length,2);await f.finishTextures();f.frame();assert.equal(f.container.dataset.renderState,'live');
  f.setSaver(true,false);f.frame();assert.equal(f.renderer.losses,1);assert.equal(f.frames.size,0);assert.equal(f.container.dataset.renderState,'still');
  f.stop();assert.equal(f.container.children.length,0);
 });
 test(name+' degrades cleanly when a visibility or size observer is absent or throws',()=>{
  for(const config of [{observer:false},{resizeObserver:false},{resizeThrows:true},{contextThrows:true}]){
   const f=rig(name,config);f.enter();assert.equal(f.container.dataset.renderState,'still');assert.equal(f.frames.size,0);
   assert.equal(f.container.children.length,0);
   if(config.resizeThrows)assert.equal(f.renderer.losses,1);
   f.stop();
  }
 });
}

test('glass texture completion after leaving the chapter does not build an offscreen composer or paint',async()=>{
 const f=rig('GlassBackground');f.enter();assert.deepEqual(f.textures.map(t=>t.path),['/assets/fracture.webp','/assets/noise.webp']);
 assert.equal(f.composers.length,0);f.leave();f.resize(440,1600);await f.finishTextures();
 assert.equal(f.composers.length,0);assert.equal(f.renderer.draws,0);assert.equal(f.frames.size,0);
 f.enter();assert.equal(f.composers.length,1);assert.equal(f.renderer.sizes.at(-1).w,440);
 assert.equal(f.renderer.sizes.at(-1).h,1600);assert.equal(f.container.dataset.renderState,'still');
 f.frame();assert.equal(f.container.dataset.renderState,'live');
 f.setScroll(true);assert.equal(f.frames.size,0);const sizes=f.renderer.sizes.length;
 f.resize(400,1720);assert.equal(f.timers.size,0);assert.equal(f.renderer.sizes.length,sizes);
 f.setScroll(false);assert.equal(f.renderer.sizes.length,sizes+1);assert.equal(f.container.dataset.renderState,'still');
 f.frame();assert.equal(f.container.dataset.renderState,'live');
 f.stop();assert.ok(f.geometries.every(g=>g.disposes===1));assert.ok(f.materials.every(m=>m.disposes===1));assert.ok(f.textures.every(t=>t.resource.disposes===1));assert.equal(f.passes[0].disposes,1);assert.equal(f.composers[0].disposes,1);
});
test('nebula tracks the actual compact/sticky box and recalculates the capped device scale only on visible resize',()=>{
 const f=rig('ParticleNebula');f.enter();assert.deepEqual(f.renderer.sizes,[{w:390,h:620,dpr:1.25}]);
 assert.equal(f.cameras[0].aspect,390/620);f.frame();const renderer=f.renderer;
 f.resize(820,500,1024,1.1);f.fireTimers();assert.deepEqual(renderer.sizes.at(-1),{w:820,h:500,dpr:1.1});
 assert.equal(f.container.dataset.renderState,'still');f.frame();assert.equal(f.container.dataset.renderState,'live');
 f.resize(820,500,1024,1.1);f.fireTimers();assert.equal(renderer.sizes.length,2,'unchanged backing store not reallocated');
 f.leave();f.resize(790,450,1024,2);f.fireTimers();assert.equal(renderer.sizes.length,2);
 f.enter();assert.deepEqual(renderer.sizes.at(-1),{w:790,h:450,dpr:1.5});f.stop();
 assert.ok(f.geometries.every(g=>g.disposes===1));assert.ok(f.materials.every(m=>m.disposes===1));
});
test('wave resolution changes repaint immediately instead of exposing a cleared canvas during frame-rate throttling',()=>{
 const f=rig('LineWaves');f.enter();f.frame(50);const before=f.renderer.draws;
 f.setScroll(true);f.frame(16);assert.equal(f.renderer.sizes.at(-1).dpr,.5);assert.equal(f.renderer.draws,before+1);
 assert.equal(f.container.dataset.renderState,'live');f.setScroll(false);f.frame(16);
 assert.equal(f.renderer.sizes.at(-1).dpr,1);assert.equal(f.renderer.draws,before+2);f.stop();
});
for(const name of ['GlassBackground','ParticleNebula'])test(name+' Three restoration while offscreen retains the still and awaits a real visible repaint',async()=>{
 const f=rig(name);f.enter();await f.finishTextures();f.frame();assert.equal(f.lose(),true);
 assert.equal(f.frames.size,0);assert.equal(f.container.dataset.renderState,'still');const r=f.renderer;
 f.leave();f.resize(420,800);f.restore();f.fireTimers();assert.equal(r.sizes.length,1);assert.equal(r.draws,1);
 f.enter();assert.equal(f.container.dataset.renderState,'still');assert.equal(r.sizes.at(-1).w,420);
 f.frame();assert.equal(f.container.dataset.renderState,'live');assert.equal(r.draws,2);f.stop();
});
test('non-restoring OGL loss releases the old program/geometry and refuses an invalid automatic redraw',()=>{
 const f=rig('LineWaves');f.enter();f.frame();const old=f.drawCanvas;
 assert.equal(f.lose(),false);assert.equal(f.renderer.losses,1);assert.equal(f.container.children.length,0);
 old.dispatchEvent(new Event('webglcontextrestored'));f.leave();f.enter();f.frame();
 assert.equal(f.renderers.length,1);assert.equal(f.container.dataset.renderState,'still');assert.equal(f.frames.size,0);
 assert.equal(f.programs[0].disposes,1);assert.equal(f.geometries[0].disposes,1);f.stop();
});
test('injected texture/program/partial geometry failures release the initialized resources and never expose a false live scene',async()=>{
 const glass=rig('GlassBackground');glass.enter();await glass.rejectTexture();
 assert.equal(glass.textures.length,2);assert.ok(glass.textures.every(t=>t.resource.disposes===1));assert.equal(glass.renderer.losses,1);assert.equal(glass.container.dataset.renderState,'still');glass.stop();
 const waves=rig('LineWaves',{programFails:true});waves.enter();assert.equal(waves.renderer.losses,1);assert.equal(waves.programs[0].disposes,1);assert.equal(waves.geometries[0].disposes,1);waves.stop();
 const nebula=rig('ParticleNebula',{geometryThrowAt:2});nebula.enter();assert.equal(nebula.renderer.losses,1);assert.equal(nebula.geometries[0].disposes,1);assert.equal(nebula.materials[0].disposes,1);assert.equal(nebula.container.dataset.renderState,'still');nebula.stop();
});

for(const name of Object.keys(sources))test(name+' old callbacks from a disposed preference lease cannot clear new RAF or pointer ownership',async()=>{
 const f=rig(name);f.enter();await f.finishTextures();f.frame();f.pointer();if(name==='ParticleNebula')f.scroll();
 const old=Array.from(f.frames.values()),oldRenderer=f.renderer;
 assert.equal(old.length,name==='ParticleNebula'?3:2);
 f.setSaver(true);assert.equal(f.frames.size,0);f.setSaver(false);await f.finishTextures();f.advance();
 f.pointer();if(name==='ParticleNebula')f.scroll();
 const current=f.renderer,expected=name==='ParticleNebula'?3:2;
 assert.notEqual(current,oldRenderer);assert.equal(f.frames.size,expected);
 // Deliver callbacks already selected for dispatch from the old lease
 // despite its cancellation, then repeat actual visibility/pointer events.
 for(const stale of old)stale(1000);
 f.enter();f.advance();f.pointer();if(name==='ParticleNebula')f.scroll();
 assert.equal(f.frames.size,expected,'new frame/pointer IDs were not erased by old closures');
 assert.equal(oldRenderer.draws,1);f.frame();assert.equal(current.draws,1);assert.equal(f.frames.size,1);
 f.stop();assert.equal(f.frames.size,0);assert.equal(oldRenderer.losses,1);assert.equal(current.losses,1);
});


for(const name of Object.keys(sources))test(name+' partial observer registration failures cannot revive leaked scene work',()=>{
 const io=rig(name,{ioObserveThrows:true});
 assert.equal(io.ios.length,1);assert.equal(io.ios[0].disconnected,true);assert.equal(io.container.dataset.renderState,'still');
 // A stale callback from the rejected IO would have opened a live context
 // in the old gate; it must now be lifetime-invalidated.
 io.enter();io.frame();assert.equal(io.renderers.length,0);assert.equal(io.frames.size,0);io.stop();
 const ro=rig(name,{roObserveThrows:true});ro.enter();assert.equal(ro.ros.length,1);assert.equal(ro.ros[0].disconnected,true);
 assert.equal(ro.renderer.losses,1);assert.equal(ro.container.children.length,0);assert.equal(ro.container.dataset.renderState,'still');
 ro.ros[0].fn([]);ro.resize(500,800);ro.fireTimers();ro.frame();assert.equal(ro.frames.size,0);assert.equal(ro.renderer.draws,0);ro.stop();
});

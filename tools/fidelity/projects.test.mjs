// Deterministic behavior tests for the original archive and actual TSX handlers.
// No external navigation, mail composition, WebGL, or browser is invoked.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {limitedConnection} from '../../lib/chapter-admission.mjs';

const directory=new URL('../../',import.meta.url);
const renderCode=new Map();
const jsx=(type,props)=>({type,props});
const runtime={jsx,jsxs:jsx,Fragment:'fragment'};
const cn=(...classes)=>classes.filter(Boolean).join(' ');
const flatten=tree=>{
 const out=[];const add=node=>{if(Array.isArray(node))return node.forEach(add);if(!node?.props)return;out.push(node);add(node.props.children);};add(tree);return out;
};
const txt=node=>Array.isArray(node)?node.map(txt).join(' '):node?.props?txt(node.props.children):typeof node==='string'||typeof node==='number'?String(node):'';
function run(file,env,extra={}){
 if(!renderCode.has(file))renderCode.set(file,ts.transpileModule(readFileSync(new URL(file,directory),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText);
 const exports={};const imports={'react':env.react,'react/jsx-runtime':runtime,'@/lib/utils':{cn},'next/image':{__esModule:true,default:'image'},'framer-motion':env.motion,
  '@/components/ui/ParticleNebula':{ParticleNebula:'nebula'},'@/components/ui/NarrativeProjectCard':{NarrativeProjectCard:'narrative'},'@/components/ui/VortexPanel':{VortexPanel:'panel'},'@/lib/chapter-admission.mjs':{limitedConnection}};
 vm.runInNewContext(renderCode.get(file),{exports,require:id=>imports[id]??(()=>{throw Error('Unexpected import '+id)})(),...env.globals,...extra});return exports;
}
class Target {
 listeners=new Map();
 addEventListener(name,callback){this.listeners.set(name,callback);}
 removeEventListener(name,callback){if(this.listeners.get(name)===callback)this.listeners.delete(name);}
}
const focusable=()=>({focuses:[],focus(opts){this.focuses.push(opts);}});
function harness(opts={}){
 const {width=1440,height=900,coarse=false,reduced=false,overflow=true,io=true,saver=false,net="4g",ioFault=null,roFault=null}=opts;
 const window=new Target(),document={activeElement:null},connection=new Target(),ioList=[],roList=[],frames=new Map(),timers=new Map(),schedule=new Map(),modes=new Map(),animations=[];
 Object.assign(connection,{saveData:saver,effectiveType:net});
 let state=[],refs=[],effects=[],si=0,ri=0,ei=0,ui=0,id=0,mvi=0,mvs=[],pending=[];
 const matches=query=>query.includes('max-height: 500px')?height<=500:query.includes('max-height: 420px')?height<=420:query.includes('coarse')?coarse:query.includes('reduced-motion')?reduced:query.includes('max-width: 639px')?width<640:query.includes('max-width: 767px')?width<768:false;
 Object.assign(window,{innerHeight:height,innerWidth:width,matchMedia(q){
  if(!modes.has(q)){const v=new Target();v.matches=matches(q);modes.set(q,v);}
  return modes.get(q);
 }});
 class IO{constructor(fn,options){if(ioFault==="constructor")throw Error("IO unavailable");this.cb=fn;this.opts=options;ioList.push(this);}observe(el){this.el=el;if(ioFault==="observe")throw Error("IO observe rejected");}disconnect(){this.disconnected=true;}}
 class RO{constructor(fn){if(roFault==="constructor")throw Error("RO unavailable");this.cb=fn;roList.push(this);}observe(el){this.el=el;if(roFault==="observe")throw Error("RO observe rejected");}disconnect(){this.disconnected=true;}}
 const value=initial=>({val:initial,get(){return this.val;},set(v){this.val=v;this.on?.(v);}});
 const scroll=value(0);
 const motion={m:{div:'m-div'},animate:(value,target,options)=>{const a={value,target,options,stopped:false,stop(){this.stopped=true;}};animations.push(a);value.set(target);return a},useMotionValue:(v)=>mvs[mvi++]??=(value(v)),useMotionValueEvent:(v,_event,fn)=>v.on=fn,
  useScroll:()=>({scrollYProgress:scroll}),
  useTransform:(v,fn)=>({get:()=>Array.isArray(v)?fn(v.map(m=>m.get())):fn(v.get())})};
 const react={memo:x=>x,useId:()=>':id'+(ui++)+':',useRef:x=>refs[ri++]??=({current:x}),useMemo:fn=>fn(),useCallback:x=>x,
  useState:initial=>{const i=si++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;
   return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v; schedule.set(i,(schedule.get(i)||0)+1);}];},
  useEffect:(cb,deps)=>{const i=ei++;if(effects[i]&&deps?.length===effects[i].deps?.length&&deps.every((v,j)=>Object.is(v,effects[i].deps[j])))return;
   pending.push(()=>{effects[i]?.cleanup?.();effects[i]={deps,cleanup:cb()};});}
 };
 const globals={window,document,navigator:{maxTouchPoints:coarse?5:0,connection},ResizeObserver:RO,IntersectionObserver:io?IO:undefined,
  requestAnimationFrame:fn=>{const k=++id;frames.set(k,fn);return k;},cancelAnimationFrame:k=>frames.delete(k),
  setTimeout:fn=>{const k=++id;timers.set(k,fn);return k;},clearTimeout:k=>timers.delete(k),queueMicrotask:fn=>fn(),console};
 const frameFlush=()=>{for(const [k,fn] of [...frames]){frames.delete(k);fn(0);}};
 const component=(mod,props={},assign=()=>{})=>{si=ri=ei=ui=mvi=0;pending=[];const tree=mod(props);assign(tree,flatten(tree));for(const fn of pending)fn();return tree;};
 return {react,motion,globals,component,window,document,connection,animations,ioList,roList,frames,frameFlush,timers,scroll,modes,mvs,schedule,overflow,dispose(){effects.forEach(e=>e.cleanup?.());}};
}
const sourcePaths={
  projects:'components/sections/Projects.tsx', narrative:'components/ui/NarrativeProjectCard.tsx', panel:'components/ui/VortexPanel.tsx'
};
const demoProject={title:'Fixture project',description:'A real project description fixture with enough words to exercise the readable details, without using a fabricated link or claiming a real deliverable.',imageSrc:'/fixture.webp',imageAlt:'A project illustration',techStack:['React','TypeScript'],highlight:'Fixture result',projectLink:'https://example.invalid/repo'};
const getUtility=tree=>flatten(tree).find(n=>n.type==='button'&&txt(n).includes('Read all project details'));
function gallery(opts={}){
 const h=harness(opts),mod=run(sourcePaths.projects,h),opener=focusable(),heading=focusable();const stageHeight=opts.height??900,travel=stageHeight*2.6;let extraTop=0;const viewport={getBoundingClientRect:()=>{const top=extraTop-h.scroll.get()*travel,height=stageHeight+travel;return{top,height,bottom:top+height}}},stage={clientHeight:stageHeight};
 const dialog={open:false,opens:0,closes:0,showModal(){this.open=true;this.opens++;},close(){this.open=false;this.closes++;}};
 let tree;
 function render(){
  opener.connected=false;heading.connected=false;
  tree=h.component(mod.Projects,{},(tree,nodes)=>{
   if(tree.props.ref)tree.props.ref.current=viewport;const stageNode=nodes.find(n=>String(n.props.className).includes('orbit-viewport'));if(stageNode?.props.ref)stageNode.props.ref.current=stage;
   const util=nodes.find(n=>n.type==='button'&&txt(n).includes('Read all project details'));
   if(util){util.props.ref.current=opener;opener.connected=true;}else if(tree.props.className.includes('min-h-screen')){
    // Model React unsetting the previous desktop ref when the list mounts.
    const previous=getUtility(lastTree??{});if(previous)previous.props.ref.current=null;
   }
   const head=nodes.find(n=>n.type==='h2'&&n.props.ref);
   if(head){head.props.ref.current=heading;heading.connected=true;}else if(lastTree){
    const previous=flatten(lastTree).find(n=>n.type==='h2'&&n.props.ref);if(previous)previous.props.ref.current=null;
   }
   const d=nodes.find(n=>n.type==='dialog');if(d)d.props.ref.current=dialog;
  });
  lastTree=tree;return tree;
 }
 let lastTree;
 return {h,mod,render,opener,heading,dialog,setHostOffset(n){extraTop=n;},nativeScroll(f){h.scroll.set(f);h.window.listeners.get('scroll')?.();h.frameFlush();}};
}
test('shared orbit policy matches the original trajectory: exactly the nearest genuinely front card is tabbable, and all six take their turn',()=>{
 const h=harness(),mod=run(sourcePaths.projects,h);const earned=new Set();
 for(let sample=0;sample<=1000;sample++){
  const s=sample/1000;const actual=mod.projectOrbitAccess(s,6,1);
  let mask=0,max=-Infinity,selected=-1;
  for(let i=0;i<6;i++){
   const raw=.5+i/6*(.62+.38*Math.min(1,s/.2))-s,p=((raw%1)+1)%1;
   assert.ok(Math.abs(mod.projectOrbitPhase(s,i,6)-p)<1e-12);
   const depth=Math.sin(3*Math.PI/2-p*2*Math.PI);
   if(depth>.35){ mask|=1<<i; if(depth>max+1e-9){max=depth;selected=i;}}
  }
  assert.equal(actual.frontMask,mask);assert.equal(actual.primary,selected);assert.ok(actual.frontMask&(1<<actual.primary));earned.add(actual.primary);
 }
 assert.equal(earned.size,6);
});
test('desktop gallery retains the six actual studies and enables only primary sequential focus',()=>{
 const x=gallery();const tree=x.render(),cards=flatten(tree).filter(n=>n.type===x.mod.VortexCard);
 assert.equal(cards.length,6);assert.equal(cards.filter(n=>n.props.foreground).length,1);assert.ok(cards.find(n=>n.props.foreground).props.front);
 const actual=cards.map(n=>n.props.project);assert.ok(actual.every(p=>p.imageAlt&&p.imageAlt!==p.title));
 assert.ok(actual.some(p=>p.projectLink==='https://github.com/Arnavpratap2004/DyHate-RAG'));
 assert.ok(!actual.some(p=>p.projectLink.includes('HateSpeech_using_CAD-RAG')));
 assert.ok(actual.find(p=>p.title.includes('Auction')).sourceUnverified);
 for(const p of actual){assert.ok(p.projectLink.startsWith('https://github.com/Arnavpratap2004/'));}
 x.h.dispose();
});
test('back orbit planes become inert and non-intercepting without replacing their original transform or source panel',()=>{
 const h=harness(),mod=run(sourcePaths.projects,h);
 const config={driftX:360,xRadius:320,zRadius:500,riseVh:1.6,turns:1,spin:.8,roll:2,cardScale:1,yOffset:58,thickness:16};
 for(const [front,foreground] of [[false,false],[true,false],[true,true]]){
  const tree=mod.VortexCard({project:demoProject,index:0,total:6,progress:h.scroll,config,viewportH:900,front,foreground});
  const nodes=flatten(tree);const slab=nodes.find(n=>n.type==='m-div');
  assert.match(tree.props.className,/pointer-events-none/);assert.equal(slab.props.inert,!front);assert.equal(slab.props['aria-hidden'],!front);
  assert.equal(slab.props.style.transformStyle,'preserve-3d');
  assert.equal(nodes.find(n=>n.type==='panel').props.foreground,foreground);
 }
});
test('the actual front face is a real safe link, with description, decorative faces and primary tab policy',()=>{
 const h=harness(),mod=run(sourcePaths.panel,h);
 for(const foreground of [true,false]){
  const nodes=flatten(mod.VortexPanel({...demoProject,foreground}));
  const link=nodes.find(n=>n.type==='a');assert.equal(link.props.href,demoProject.projectLink);assert.equal(link.props.tabIndex,foreground?0:-1);
  assert.equal(link.props.rel,'noopener noreferrer');
  const desc=nodes.find(n=>n.props.id===link.props['aria-describedby']);assert.match(txt(desc),/real project description fixture/);
  const faces=nodes.filter(n=>String(n.props['aria-hidden'])==='true');
  assert.ok(faces.length>=5);assert.ok(faces.every(n=>String(n.props.className).includes('pointer-events-none')));
 }
});
test('native dialog uses the same six actual list cards; close and Escape-equivalent close event restore opener focus',()=>{
 const x=gallery();let tree=x.render();assert.equal(flatten(tree).filter(n=>n.type==='narrative').length,0);
 const utility=getUtility(tree);assert.equal(utility.props['aria-haspopup'],'dialog');utility.props.onClick();assert.equal(x.dialog.opens,1);
 tree=x.render();const nodes=flatten(tree),dialog=nodes.find(n=>n.type==='dialog');
 assert.equal(dialog.props.id,utility.props['aria-controls']);assert.equal(dialog.props['data-lenis-prevent'],'');
 const studies=flatten(dialog).filter(n=>n.type==='narrative');
 assert.equal(studies.length,6);assert.equal(new Set(studies.map(n=>n.props.projectLink)).size,6);
 assert.ok(studies.every(n=>n.props.revealImmediately&&n.props.expandDetails));
 const close=flatten(dialog).find(n=>n.type==='button'&&txt(n).trim()==='Close');
 close.props.onClick();assert.equal(x.dialog.closes,1);dialog.props.onClose();x.render();x.h.frameFlush();
 assert.equal(x.opener.focuses.length,1);assert.ok(x.opener.focuses[0].preventScroll);
 assert.equal(flatten(x.render()).filter(n=>n.type==='narrative').length,0);x.h.dispose();
});
test('modal survives a viewport/input-policy change until close, then restores to the readable-section heading',()=>{
 const x=gallery();let tree=x.render();getUtility(tree).props.onClick();tree=x.render();
 const reduced=x.h.modes.get('(prefers-reduced-motion: reduce)');reduced.matches=true;reduced.listeners.get('change')();tree=x.render();
 const dialog=flatten(tree).find(n=>n.type==='dialog');assert.ok(dialog);
 x.dialog.close();dialog.props.onClose();tree=x.render();x.h.frameFlush();
 assert.equal(flatten(tree).filter(n=>n.type==='narrative').length,6);assert.equal(x.heading.focuses.length,1);
 x.h.dispose();
});
for(const [label,opts] of [['reduced-motion phone',{width:390,reduced:true}],['Saver phone',{width:390,saver:true}],['2G coarse tablet',{width:1024,coarse:true,net:'2g'}],['reduced-motion desktop',{reduced:true}]]){
 test(label+' keeps all six complete projects in the existing stacked layout',()=>{
  const x=gallery(opts);const nodes=flatten(x.render());assert.equal(nodes.filter(n=>n.type==='narrative').length,6);assert.equal(nodes.filter(n=>n.type===x.mod.VortexCard).length,0);
  x.h.dispose();
 });
}
test('orbit movement restores focus before the old focused link becomes inert, avoiding a stranded tab target',()=>{
 const x=gallery();x.render();const observer=x.h.ioList.find(o=>o.opts.rootMargin==='600px 0px');observer.cb([{isIntersecting:true}]);
 x.h.document.activeElement={closest:()=>({dataset:{vortexIndex:'0'}})};
 x.h.scroll.set(.5);x.h.frameFlush();
 const tree=x.render();assert.equal(x.opener.focuses.length,1);assert.equal(x.opener.focuses[0].preventScroll,true);
 const cards=flatten(tree).filter(n=>n.type===x.mod.VortexCard);assert.equal(cards.filter(n=>n.props.foreground).length,1);assert.ok(!cards[0].props.front);
 x.h.dispose();
});
function card(opts={}){
 const h=harness(opts),mod=run(sourcePaths.narrative,h);const element={getBoundingClientRect:()=>({left:0,top:0,width:300,height:400})};
 const paragraph={clientHeight:60,scrollHeight:opts.overflow===false?60:160};
 const props={...demoProject,...opts.props};
 const render=()=>h.component(mod.NarrativeProjectCard,props,(tree,nodes)=>{
  tree.props.ref.current=element;const p=nodes.find(n=>n.type==='p'&&n.props.id);p.props.ref.current=paragraph;
 });
 return {h,render,paragraph,props};
}
const readControl=tree=>flatten(tree).find(n=>n.type==='button'&&n.props['aria-controls']);
test('stacked card description actually expands/collapses the same text without fake links or spoken hover-mirror duplicates',()=>{
 const x=card({width:390});let tree=x.render();x.h.frameFlush();tree=x.render();
 let control=readControl(tree);let p=flatten(tree).find(n=>n.props.id===control.props['aria-controls']);assert.match(p.props.className,/line-clamp-3/);
 assert.equal(control.props['aria-expanded'],false);control.props.onClick();tree=x.render();
 control=readControl(tree);p=flatten(tree).find(n=>n.props.id===control.props['aria-controls']);assert.equal(control.props['aria-expanded'],true);
 assert.ok(!p.props.className.includes('line-clamp'));assert.equal(p.props.children,x.props.description);
 const mirrored=flatten(tree).find(n=>String(n.props['aria-hidden'])==='true'&&txt(n).includes('Project details below'));assert.ok(mirrored);
 const link=flatten(tree).find(n=>n.type==='a'&&n.props.href===demoProject.projectLink);assert.ok(link&&link.props.target==='_blank');
 control.props.onClick();tree=x.render();assert.equal(readControl(tree).props['aria-expanded'],false);x.h.dispose();
});
test('description control is not shown when the text fits, but changing size while focused does not remove the focused action',()=>{
 const x=card({width:390,overflow:false});let tree=x.render();x.h.frameFlush();assert.equal(readControl(x.render()),undefined);
 x.paragraph.scrollHeight=180;x.h.roList.at(-1).cb();tree=x.render();const button=readControl(tree);assert.ok(button);button.props.onFocus();tree=x.render();
 x.paragraph.scrollHeight=60;x.h.roList.at(-1).cb();tree=x.render();assert.ok(readControl(tree));
 readControl(tree).props.onBlur();assert.equal(readControl(x.render()),undefined);x.h.dispose();
});
test('keyboard focus bypasses incomplete scroll reveal, with existing links and source-status behavior intact',()=>{
 const x=card({width:390,props:{sourceUnverified:true,liveLink:'https://example.invalid/demo'}});let tree=x.render();tree.props.onFocusCapture();tree=x.render();
 const nodes=flatten(tree),image=nodes.find(n=>n.type==='image'),links=nodes.filter(n=>n.type==='a');
 assert.equal(image.props.alt,demoProject.imageAlt);
 assert.ok(!nodes.find(n=>n.type==='h3'&&txt(n).trim()===demoProject.title&&String(n.props.className).includes('text-lg')).props.className.includes('opacity-0'));
 assert.ok(links.find(n=>n.props.href===demoProject.projectLink).props['aria-label'].includes('public access not verified'));
 assert.ok(links.find(n=>n.props.href==='https://example.invalid/demo').props['aria-label'].includes(demoProject.title));
 assert.ok(links.some(n=>n.props.href==='mailto:arnavpratap2003@gmail.com'));x.h.dispose();
});
test('the explicitly opened archive starts with all descriptions visible, independent of scroll animations',()=>{
 const x=card({props:{revealImmediately:true,expandDetails:true}});const tree=x.render(),control=readControl(tree);
 assert.equal(control.props['aria-expanded'],true);assert.ok(!flatten(tree).find(n=>n.props.id===control.props['aria-controls']).props.className.includes('line-clamp'));
 assert.equal(x.h.ioList.length,0);x.h.dispose();
});

// Rendering regression: near panels overlapped mid-word on the original opening shot.
// The effective layer changes only on depth crossings, not for every scrolling pixel.
test('all six independent 3D slabs receive physical-depth order; gallery focus is always the painted foreground',()=>{const h=harness(),m=run(sourcePaths.projects,h);let changes=0,old='';for(let i=0;i<=1000;i++){const a=m.projectOrbitAccess(i/1000,6,1);assert.equal(new Set(a.layers).size,6);assert.equal(a.layers[a.primary],6);if(a.stackKey!==old){changes++;old=a.stackKey}}assert.ok(changes>5 && changes<80,changes);const a=m.projectOrbitAccess(0,6,1);assert.equal(a.primary,0);assert.equal(a.layers[0],6);assert.ok(a.layers[1]<6)});
test('each optical index button and scroll share the same authored focal pose, including spin-up',()=>{const h=harness(),m=run(sourcePaths.projects,h);for(let i=0;i<6;i++){const s=m.projectFocusProgress(i,6);assert.ok(s>=0&&s<1);assert.equal(m.projectOrbitAccess(s,6,1).primary,i);assert.ok(Math.abs(m.projectOrbitPhase(s,i,6)-.5)<1e-7)}const g=gallery(),tree=g.render();const index=flatten(tree).find(n=>n.type==='nav'&&n.props['aria-label']?.includes('orbital gallery'));assert.ok(index);const nodes=flatten(index).filter(n=>n.type==='button');assert.equal(nodes.length,6);assert.equal(nodes.filter(n=>n.props['aria-current']==='true').length,1);assert.ok(nodes.every(n=>typeof n.props.onClick==='function'&&n.props['aria-label'].startsWith('Show ')));g.h.dispose();});

test('the sticky orbital stage is clipped without becoming a focus-scroll container',()=>{
 const component=readFileSync(new URL('components/sections/Projects.tsx',directory),'utf8');
 const css=readFileSync(new URL('app/original-finishing.css',directory),'utf8');
 assert.match(component,/"orbit-viewport sticky [^"]+"/);
 assert.doesNotMatch(component,/className="orbit-viewport[^"]*overflow-hidden/);
 assert.match(css,/\.orbit-viewport\{overflow:hidden;overflow:clip\}/);
});


const activeSlab=(x,tree)=>flatten(tree).find(n=>n.type===x.mod.VortexCard&&n.props.foreground);
const track=tree=>flatten(tree).find(n=>String(n.props.className).includes('orbit-compact-track'));
const near=x=>x.h.ioList.find(o=>o.opts.rootMargin==='600px 0px');
for(const [width,coarse] of [[320,false],[390,true],[430,false],[1024,true]])test('normal '+width+'px touch/compact stage uses finite native sticky scroll and six real 3D slabs with only one accessible active link',()=>{
 const x=gallery({width,coarse});let tree=x.render();const nodes=flatten(tree),cards=nodes.filter(n=>n.type===x.mod.VortexCard);
 assert.equal(cards.length,6);assert.ok(cards.every(c=>c.props.compact));assert.equal(cards.filter(c=>c.props.front).length,1);
 assert.equal(nodes.filter(n=>n.type==='narrative').length,0);
 assert.match(tree.props.className,/orbit-compact-section/);assert.ok(nodes.some(n=>String(n.props.className).includes('orbit-compact-stage sticky')));
 assert.equal(activeSlab(x,tree).props.index,0);
 assert.ok(!nodes.some(n=>n.type==='nav'&&n.props['aria-label']?.includes('orbital gallery')));
 assert.ok(!nodes.some(n=>n.type==='button'&&/Previous project|Next project|Show .* in the orbit/.test(n.props['aria-label']||'')));
 assert.ok(!track(tree).props.onPointerDown&&!track(tree).props.onPointerMove&&!track(tree).props.onClickCapture);
 assert.ok(nodes.find(n=>n.props.className==='orbit-scroll-guide'&&n.props['aria-hidden']==='true'));
 x.h.dispose();
});
test('compact scroll traverses all six upright cards in order, reverses exactly, and finishes on project six instead of wrapping',()=>{
 const x=gallery({width:390});let tree=x.render(),m=x.mod;near(x).cb([{isIntersecting:true}]);
 const seen=[];let prev=-1;
 for(let f=0;f<=1000;f++){
  const s=f/1000,v=m.compactScrollProgress(s,6),a=m.projectOrbitAccess(v,6,1,true);
  assert.ok(v>=prev&&v>=0&&v<=5/6);prev=v;
  if(seen.at(-1)!==a.primary)seen.push(a.primary);
  assert.equal(a.primary,m.projectOrbitAccess(m.compactScrollProgress((1000-(1000-f))/1000,6),6,1,true).primary);
 }
 assert.deepEqual(seen,[0,1,2,3,4,5]);
 for(const [s,want] of [[0,0],[.065,0],[.234,1],[.403,2],[.572,3],[.741,4],[.91,5],[1,5],[.572,3],[.234,1],[0,0]]){
  x.nativeScroll(s);tree=x.render();const card=activeSlab(x,tree);
  assert.equal(card.props.index,want);assert.ok(Math.abs(m.compactOrbitPhase(card.props.progress.get(),want,6)-.5)<1e-8);
 }
 assert.equal(m.compactScrollProgress(-1,6),0);assert.equal(m.compactScrollProgress(2,6),5/6);
 assert.equal(m.compactScrollProgress(.5,1),0);assert.equal(m.compactCorridorFraction(-500,2000,1000),.5);assert.equal(m.compactCorridorFraction(100,2000,1000),0);assert.equal(m.compactCorridorFraction(-2000,2000,1000),1);assert.equal(m.compactCorridorFraction(0,200,300),0);
 x.nativeScroll(1);tree=x.render();assert.match(txt(flatten(tree).find(n=>n.props.className==='orbit-scroll-guide')),/Continue to contact/);
 x.h.dispose();
});
test('motion values respond continuously to fractional scroll; offscreen animation work is gated and re-entry resynchronizes',()=>{
 const x=gallery({width:390});let tree=x.render();const io=near(x);io.cb([{isIntersecting:true}]);
 x.nativeScroll(.234);tree=x.render();const card=activeSlab(x,tree);const previous=card.props.progress.get();
 x.nativeScroll(.24);assert.ok(card.props.progress.get()>previous);
 x.setHostOffset(10000);io.cb([{isIntersecting:false}]);const paused=card.props.progress.get();x.nativeScroll(.91);assert.equal(card.props.progress.get(),paused);
 x.setHostOffset(0);io.cb([{isIntersecting:true}]);tree=x.render();assert.equal(activeSlab(x,tree).props.index,5);x.h.dispose();
});
test('compact readable option remains accessible and automatic reduced-motion, data-saver and short-height fallbacks keep the original six cards',()=>{
 const x=gallery({width:390});let tree=x.render();
 const list=flatten(tree).find(n=>n.type==='button'&&txt(n).trim()==='View as list');assert.ok(list);list.props.onClick();tree=x.render();
 assert.equal(flatten(tree).filter(n=>n.type==='narrative').length,6);
 const back=flatten(tree).find(n=>n.type==='button'&&txt(n).trim()==='Back to animated gallery');assert.ok(back);back.props.onClick();tree=x.render();assert.ok(track(tree));
 x.h.connection.saveData=true;x.h.connection.listeners.get('change')();tree=x.render();assert.equal(flatten(tree).filter(n=>n.type==='narrative').length,6);
 assert.ok(!flatten(tree).some(n=>n.type==='button'&&txt(n).trim()==='Back to animated gallery'));x.h.dispose();
 for(const opts of [{width:390,height:460},{width:844,height:390,coarse:true},{width:1024,height:400}]){
  const short=gallery(opts),nodes=flatten(short.render());assert.equal(nodes.filter(n=>n.type==='narrative').length,6);assert.ok(!nodes.some(n=>n.type===short.mod.VortexCard));short.h.dispose();
 }
});
test('compact artwork retains its 3D perspective, native touch action and a noninteractive passive progress cue',()=>{
 const x=gallery({width:320});const tree=x.render(),card=activeSlab(x,tree),base=Math.min(320*.75,320);
 const nearWidth=base*card.props.config.perspective/(card.props.config.perspective-card.props.config.zRadius);
 assert.ok(nearWidth<320-18&&nearWidth>260);const slab=flatten(x.mod.VortexCard(card.props)).find(n=>n.type==='m-div');
 assert.ok(Math.abs(slab.props.style.rotateY.get())<1e-5);assert.ok(Math.abs(slab.props.style.rotateZ.get())<1e-5);
 assert.equal(slab.props.style.transformStyle,'preserve-3d');
 const css=readFileSync(new URL('app/original-finishing.css',directory),'utf8');
 assert.match(css,/\.orbit-compact-track\{touch-action:pan-y pinch-zoom/);
 assert.match(css,/\.orbit-compact-section\{height:360svh\}/);assert.match(css,/\.orbit-compact-stage\{height:100svh\}/);
 assert.match(css,/\.orbit-scroll-guide\{[^}]*pointer-events:none/);
 x.h.dispose();
});
test('scrolling a focused compact source out of the foreground restores focus to the project detail control without changing page scroll',()=>{
 const x=gallery({width:390});let tree=x.render();near(x).cb([{isIntersecting:true}]);
 x.h.document.activeElement={closest:()=>({dataset:{vortexIndex:'0'}})};
 x.nativeScroll(.403);tree=x.render();assert.equal(activeSlab(x,tree).props.index,2);
 assert.equal(x.opener.focuses.length,1);assert.ok(x.opener.focuses[0].preventScroll);x.h.dispose();
});

test('cold mobile chapter reserves the native-scroll corridor through its dynamic chunk loading placeholder',()=>{const css=readFileSync(new URL('app/globals.css',directory),'utf8');const page=readFileSync(new URL('app/page.tsx',directory),'utf8');assert.match(page,/minHeight="400vh" mobileMinHeight="360svh"/);assert.match(css,/\.lazy-section-projects:has\(\[data-chapter-loading\]\)\s*\{\s*min-height: 360svh/);assert.match(css,/\.lazy-section-projects:has\(\[data-chapter-loading\]\)\s*\{\s*min-height: 100svh/);assert.match(css,/\.lazy-section-projects\[data-chapter-admitted="true"\]\s*\{\s*contain-intrinsic-size: 0 360svh/);});

test('a finite mobile helix cannot recycle project six above the first or project one below the final project',()=>{
 const x=gallery({width:390});let tree=x.render();near(x).cb([{isIntersecting:true}]);
 const nodes=flatten(tree),slabs=nodes.filter(n=>n.type===x.mod.VortexCard);
 const rendered=(slot)=>flatten(x.mod.VortexCard(slabs[slot].props)).find(n=>n.type==='m-div');
 assert.ok(x.mod.compactOrbitPhase(0,5,6)>1);
 assert.equal(rendered(5).props.style.opacity.get(),0);
 assert.equal(rendered(5).props.style.visibility.get(),'hidden');
 assert.equal(rendered(0).props.style.opacity.get(),1);
 x.nativeScroll(1);tree=x.render();assert.equal(activeSlab(x,tree).props.index,5);
 assert.ok(x.mod.compactOrbitPhase(5/6,0,6)<0);
 assert.equal(rendered(0).props.style.opacity.get(),0);
 assert.equal(rendered(0).props.style.visibility.get(),'hidden');
 assert.equal(rendered(5).props.style.opacity.get(),1);
 x.nativeScroll(.572);tree=x.render();assert.equal(activeSlab(x,tree).props.index,3);
 assert.equal(rendered(2).props.style.visibility.get(),'visible');assert.equal(rendered(4).props.style.visibility.get(),'visible');
 x.h.dispose();
});

test('compact sticky heading clears the floating reverse-navigation bar, keeps 44px utility actions and does not introduce transport controls',()=>{
 const x=gallery({width:390});const tree=x.render(),nodes=flatten(tree);
 const header=nodes.find(n=>String(n.props.className).includes('orbit-heading'));assert.ok(header);
 const links=flatten(header).filter(n=>n.type==='button');
 assert.equal(links.length,2);assert.ok(links.every(n=>String(n.props.className).includes('min-h-11')));
 const css=readFileSync(new URL('app/original-finishing.css',directory),'utf8');
 assert.match(css,/main:has\(#portfolio-navigation:not\(\[inert\]\)\) \.orbit-compact-stage \.orbit-heading\{top:calc\(82px \+ env\(safe-area-inset-top\)\)\}/);
 assert.match(css,/\.orbit-compact-stage \.orbit-heading::before\{[^}]*pointer-events:none/);
 assert.match(css,/\.orbit-compact-stage \.orbit-heading \.orbit-archive-link,\.orbit-compact-stage \.orbit-heading \.orbit-list-link\{[^}]*color:#ded9ec/);
 assert.ok(!nodes.some(n=>n.type==='button'&&/Previous project|Next project|Show .* in the orbit/.test(n.props['aria-label']||'')));
 x.h.dispose();
});

test('project cards remain fully readable after a present IO constructor or observe rejects registration',()=>{
 for(const ioFault of ['constructor','observe']){
  const x=card({width:390,ioFault});x.render();x.h.frameFlush();const tree=x.render(),nodes=flatten(tree);
  const title=nodes.find(n=>n.type==='h3'&&txt(n).trim()===demoProject.title&&String(n.props.className).includes('text-lg'));
  assert.ok(title&&title.props.className.includes('opacity-100'));
  const control=readControl(tree);assert.ok(control);control.props.onClick();
  const expanded=x.render();assert.equal(readControl(expanded).props['aria-expanded'],true);
  if(ioFault==='observe'){
   const bad=x.h.ioList[0];assert.equal(bad.disconnected,true);const pending=x.h.timers.size;bad.cb([{isIntersecting:true}]);assert.equal(x.h.timers.size,pending);
  }
  x.h.dispose();assert.equal(x.h.frames.size,0);
 }
});
test('project disclosure measurement falls back to initial/native resize if RO constructor or observe throws',()=>{
 for(const roFault of ['constructor','observe']){
  const x=card({width:390,roFault,overflow:false});x.render();x.h.frameFlush();assert.equal(readControl(x.render()),undefined);
  if(roFault==='observe')assert.ok(x.h.roList[0].disconnected);
  x.paragraph.scrollHeight=180;x.h.window.listeners.get('resize')();assert.ok(readControl(x.render()));
  x.paragraph.scrollHeight=60;x.h.window.listeners.get('resize')();assert.equal(readControl(x.render()),undefined);
  x.h.dispose();assert.equal(x.h.frames.size,0);assert.equal(x.h.window.listeners.has('resize'),false);
 }
});
test('throwing IO and RO preserve the actual finite compact native-scroll orbit, with coalesced manual proximity fallback',()=>{
 for(const fault of ['constructor','observe']){
  const x=gallery({width:390,ioFault:fault,roFault:fault});let tree=x.render();
  assert.equal(activeSlab(x,tree).props.index,0);
  if(fault==='observe'){
   assert.ok(x.h.ioList.every(o=>o.disconnected));assert.ok(x.h.roList.every(o=>o.disconnected));
   x.h.ioList[0].cb([{isIntersecting:false}]);x.h.roList[0].cb();assert.equal(x.h.frames.size,0);
  }
  x.nativeScroll(.55);tree=x.render();assert.equal(activeSlab(x,tree).props.index,3);
  const old=activeSlab(x,tree).props.progress.get();x.setHostOffset(10000);x.nativeScroll(.8);
  assert.equal(activeSlab(x,x.render()).props.progress.get(),old,'offscreen fallback does not update the orbit');
  x.setHostOffset(0);x.nativeScroll(1);tree=x.render();assert.equal(activeSlab(x,tree).props.index,5);
  x.nativeScroll(0);tree=x.render();assert.equal(activeSlab(x,tree).props.index,0);
  x.h.dispose();assert.equal(x.h.frames.size,0);assert.equal(x.h.window.listeners.has('scroll'),false);
 }
});
test('desktop orbit preserves its authored scroll progress when IO setup fails, and releases its compatibility listeners',()=>{
 const x=gallery({ioFault:'observe'});let tree=x.render();
 assert.ok(x.h.ioList[0].disconnected);x.nativeScroll(.5);tree=x.render();
 assert.equal(activeSlab(x,tree).props.index,x.mod.projectOrbitAccess(.5,6,1).primary);
 assert.ok(x.h.window.listeners.has('scroll'));x.h.dispose();assert.equal(x.h.window.listeners.has('scroll'),false);
});

test('ordinary and short desktop viewports retain the same six original 3D controls; only extreme short height falls back',()=>{
 for(const opts of [{width:1440,height:900},{width:1024,height:512},{width:932,height:430}]){
  const g=gallery(opts),nodes=flatten(g.render());assert.equal(nodes.filter(n=>n.type===g.mod.VortexCard).length,6);
  assert.equal(nodes.filter(n=>n.type==='button'&&/^Show .* in the orbit$/.test(n.props['aria-label']||'')).length,6);g.h.dispose();
 }
 const css=readFileSync(new URL('app/original-finishing.css',directory),'utf8');
 assert.match(css,/main:has\(#portfolio-navigation:not\(\[inert\]\)\) \.orbit-viewport:not\(\.orbit-compact-stage\) \.orbit-heading\{top:102px\}/);
 assert.match(css,/@media\(min-width:768px\) and \(max-height:635px\)\{[\s\S]*width:min\(420px,max\(190px,calc\(100svh - 190px\)\)\)/);
 const globalCss=readFileSync(new URL('app/globals.css',directory),'utf8');assert.match(globalCss,/\(min-width: 768px\) and \(max-height: 420px\) \{/);
});

test('compact native scrolling remains authoritative before a delayed or stale observer callback, while real offscreen geometry stays parked',()=>{
 const x=gallery({width:390});let tree=x.render();
 assert.equal(activeSlab(x,tree).props.index,0);
 // No intersection callback yet: actual page geometry has already reached the
 // native sticky stage. Cold real browser scrolling must update immediately.
 x.nativeScroll(.95);tree=x.render();assert.equal(activeSlab(x,tree).props.index,5);
 near(x).cb([{isIntersecting:false}]); // a queued stale entry must not freeze actual scrolling
 x.nativeScroll(.234);tree=x.render();assert.equal(activeSlab(x,tree).props.index,1);
 const paused=activeSlab(x,tree).props.progress.get();x.setHostOffset(10000);near(x).cb([{isIntersecting:false}]);x.nativeScroll(.8);
 assert.equal(activeSlab(x,x.render()).props.progress.get(),paused);
 x.setHostOffset(0);x.nativeScroll(.95);tree=x.render();assert.equal(activeSlab(x,tree).props.index,5);
 x.h.dispose();assert.equal(x.h.frames.size,0);
});

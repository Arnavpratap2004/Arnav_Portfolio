// A fidelity proof, not a screenshot replacement. Render actual TSX with local
// hook doubles and preserve all owner-authored experience facts from 16e1e05.
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const root=new URL('../../',import.meta.url);
const source=name=>readFileSync(new URL(name,root),'utf8');
const jsx=(type,props)=>({type,props});
const runtime={jsx,jsxs:jsx,Fragment:'fragment'};
const flatten=tree=>{
 const out=[];const walk=n=>{if(Array.isArray(n))return n.forEach(walk);if(!n?.props)return;out.push(n);walk(n.props.children);};walk(tree);return out;
};
const text=node=>Array.isArray(node)?node.map(text).join(''):node?.props?text(node.props.children):typeof node==='string'||typeof node==='number'?String(node):'';
function run(file,{reduce=false,width=390,inView=false,yearOverride,observer=true}={}){
 const compiled=ts.transpileModule(source(file),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const scroll={type:'scroll-progress'};let id=0;
 const react={useId:()=>':item'+id++ +':',useRef:x=>({current:x}),useState:x=>{const initial=typeof x==='function'?x():x;return [typeof initial==='string'&&yearOverride!==undefined?yearOverride:initial,()=>{}]},useEffect:()=>{}};
 const d={
  'react':react,'react/jsx-runtime':runtime,'framer-motion':{m:{article:'motion-article',div:'motion-div',h2:'motion-h2',p:'motion-p',li:'motion-li'},useScroll:()=>({scrollYProgress:scroll}),useReducedMotion:()=>reduce,useInView:()=>inView},
  '@tabler/icons-react':{IconTrophy:'trophy',IconSchool:'school',IconFileText:'file',IconCode:'code',IconBrandGithub:'github',IconBrandLinkedin:'linkedin',IconMail:'mail'},
  '@/components/ui/LineWaves':{default:'waves',__esModule:true},'@/components/ui/AnimatedTimeline':{AnimatedTimeline:'timeline',TimelineStyles:'styles'},
  '@/lib/utils':{cn:(...classes)=>classes.filter(Boolean).join(' ')},'@/lib/viewport-motion':{viewportObserverAvailable:()=>observer,useSafeInView:(_ref,{fallback})=>observer?inView:fallback},'@/lib/ambient-motion.mjs':{watchAmbientMotion:()=>()=>{}},'./ContactForm':{ContactForm:'contact-form'},'./ContactInfoPanel':{ContactInfoPanel:'contact-info'},'./MoonWalkMedia':{MoonWalkMedia:'moon-media'}
 };
 const exports={};
 vm.runInNewContext(compiled,{exports,console,window:{matchMedia:()=>({matches:width<768})},require:n=>d[n]??(()=>{throw Error('Unexpected import '+n)})()});
 return {exports,scroll};
}
const experiencePath='components/sections/Experience.tsx',timelinePath='components/ui/AnimatedTimeline.tsx';
const content=()=>{
 const e=run(experiencePath).exports.Experience();
 const nodes=flatten(e);
 return {items:nodes.find(n=>n.type==='timeline').props.items,header:nodes.map(text)};
};
const topologyHash='f8bfb988eccfade6967ed394a51418c702f589718f30b60f346aa097da42070e';
test('all career claims, exact periods, grades, locations, titles and existing gradient identities equal the original 16e1e05 values',()=>{
 const {items,header}=content();
 const canonical=Array.from(items,i=>({type:i.type,title:i.title,organization:i.organization,location:i.location,period:i.period,year:i.year,achievements:i.achievements,grade:i.grade??null,gradientFrom:i.gradientFrom,gradientTo:i.gradientTo}));
 assert.equal(createHash('sha256').update(JSON.stringify(canonical)).digest('hex'),topologyHash);
 for(const value of ["My Timeline","Cisco CSR Hackathon — Top 75 Nationally","Amazon ML Summer School '26","IEEE Paper — CAD-RAG","300+ DSA Problems"])assert.ok(header.some(t=>t.trim()===value),value);
});
test('the original timeline alternates left/right, uses original 2px spine and date geometry, and retains all exact achievement text as text nodes',()=>{
 const {items}=content();
 const {exports,scroll}=run(timelinePath);
 const tree=exports.AnimatedTimeline({items});
 const all=flatten(tree);
 const spine=all.find(n=>String(n.props.className).includes('timeline-spine absolute'));assert.match(spine.props.className,/left-\[19px\].*md:left-1\/2.*w-\[2px\]/);
 const progress=all.find(n=>String(n.props.className).includes('timeline-spine-progress'));assert.equal(progress.props.style.scaleY,scroll);
 const cards=all.filter(n=>typeof n.type==='function'&&n.props.item);
 assert.equal(cards.length,3);
 for(const [index,card] of cards.entries()){
  const rendered=card.type(card.props);const nodes=flatten(rendered);const item=items[index];
  assert.match(rendered.props.className,/pl-12 md:pl-0/);
  assert.equal(rendered.props['data-side'],index%2===0?'left':'right');
  assert.equal(rendered.props['data-timeline-year'],item.year);
  assert.ok(!nodes.some(n=>n.props.onViewportEnter),'no per-card year callback');
  assert.ok(nodes.some(n=>String(n.props.className).includes('md:w-[calc(50%-2.5rem)]')));
  const marker=nodes.find(n=>String(n.props.className).includes('timeline-node absolute'));
  assert.equal(marker.props['aria-hidden'],'true');
  assert.match(marker.props.className,/left-\[10px\] top-8/);
  const header=nodes.find(n=>n.type==='h3');assert.equal(rendered.props['aria-labelledby'],header.props.id);assert.equal(text(header),item.title);
  assert.equal(nodes.filter(n=>n.type==='button'||n.type==='a').length,0);
  const lines=nodes.filter(n=>n.type==='motion-li');assert.equal(lines.length,item.achievements.length);
  for(const [i,line] of lines.entries()){
   const words=flatten(line).find(n=>typeof n.type==='function'&&n.props.text);
   const emphasised=words.type(words.props);assert.equal(text(emphasised),item.achievements[i]);
   assert.ok(!flatten(emphasised).some(n=>n.props.dangerouslySetInnerHTML));
   for(const p of item.achievements[i].match(/\b\d+(?:\.\d+)?%/g)||[]){
    assert.ok(flatten(emphasised).some(n=>n.type==='strong'&&n.props.className==='timeline-metric'&&text(n)===p),p);
   }
  }
 }
 const css=text(exports.TimelineStyles());assert.match(css,/width: 28px/);assert.match(css,/width: 56px/);
});
test('reduced motion presents the same full experience without a traveling entrance or animated spine',()=>{
 const {items}=content();
 const {exports}=run(timelinePath,{reduce:true,width:1440});
 const tree=exports.AnimatedTimeline({items}),nodes=flatten(tree);
 assert.equal(nodes.find(n=>String(n.props.className).includes('timeline-spine-progress')).props.style.scaleY,1);
 for(const card of nodes.filter(n=>typeof n.type==='function'&&n.props.item)){
  const rendered=card.type(card.props);assert.equal(rendered.props.initial,'visible');assert.equal(rendered.props.animate,'visible');assert.equal(rendered.props.whileInView,undefined);
  for(const node of flatten(rendered).filter(n=>n.props.variants?.visible?.transition))assert.equal(node.props.variants.visible.transition.duration,0);
 }
});
test('contact retains the responsive viewport min-height and reduced-motion copy visibility is independent of the media playback signal',()=>{
 const mod=run('components/contact/ContactSection.tsx',{reduce:true,inView:false}).exports;
 const tree=mod.default(),nodes=flatten(tree);assert.match(tree.props.className,/min-h-\[100svh\]/);
 assert.match(tree.props.className,/lg:min-h-\[calc\(100svh-56px\)\]/);
 assert.ok(nodes.some(n=>String(n.props.className).includes('lg:grid-cols-[2fr_3fr]')));
 assert.equal(nodes.find(n=>n.type==='moon-media').props.isInView,false);
 assert.equal(nodes.find(n=>n.type==='contact-info').props.isInView,true);
 assert.equal(nodes.find(n=>n.type==='contact-form').props.isInView,true);
 assert.ok(nodes.some(n=>text(n)==='Have a project in mind, or just want to connect?'));
});
const mix=(foreground,background,a)=>foreground.map((x,i)=>x*a+background[i]*(1-a));
const rgb=hex=>hex.match(/../g).map(s=>parseInt(s,16));
const luma=color=>{
 const c=color.map(x=>{const t=x/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4;});
 return c[0]*.2126+c[1]*.7152+c[2]*.0722;
};
const contrast=(a,b)=>(Math.max(luma(a),luma(b))+.05)/(Math.min(luma(a),luma(b))+.05);
const tuple=match=>[match.slice(1,4).map(Number),Number(match[4])];
test('conservative color model: contact labels retain readable contrast even against a hypothetical white backdrop',()=>{
 const css=source('components/contact/ContactSection.tsx'),field=source('components/contact/FloatingLabelInput.tsx'),area=source('components/contact/FloatingLabelTextarea.tsx');
 const match=css.match(/--contact-glass: radial-gradient\(ellipse at 6% 0%, rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
 const base=css.match(/linear-gradient\(150deg, rgba\((\d+),(\d+),(\d+),([\d.]+)\), rgba\((\d+),(\d+),(\d+),([\d.]+)\) 60%, rgba\((\d+),(\d+),(\d+),([\d.]+)\)\)/);
 const coat=field.match(/background: "linear-gradient\(155deg, rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
 const labels=field.match(/color: active \? "#([0-9a-f]+)" : "#([0-9a-f]+)"/i);
 const counter=area.match(/const countColor = .* : "#([0-9a-f]+)";/i);
 const reflection=tuple(match),tint=tuple(coat);
 for(let i=1;i<=9;i+=4){
  const bg=mix(base.slice(i,i+3).map(Number),[255,255,255],Number(base[i+3]));
  const panel=mix(...[reflection[0],bg,reflection[1]]);
  const input=mix(tint[0],panel,tint[1]);
  for(const color of [labels[1],labels[2],counter[1]])assert.ok(contrast(rgb(color),input)>=4.5,color+' model '+contrast(rgb(color),input).toFixed(2));
  assert.ok(contrast(rgb('a8bfd5'),panel)>=4.5);
 }
 // This is an sRGB arithmetic sanity check, not a visual accessibility certification.
});
test('footer keeps all four original destinations and makes phone hit areas 44px without reintroducing fixed-height clipping',()=>{
 const mod=run('components/sections/Footer.tsx').exports,tree=mod.Footer();
 assert.match(tree.props.className,/sm:min-h-14/);
 assert.match(tree.props.className,/pb-\[env\(safe-area-inset-bottom\)\]/);
 const anchors=flatten(tree).filter(n=>n.type==='a');
 assert.equal(anchors.length,4);
 assert.deepEqual(Array.from(anchors,n=>n.props.href),['https://github.com/Arnavpratap2004','https://www.linkedin.com/in/arnavpratap2004/','mailto:arnavpratap2003@gmail.com','/Arnav_Resume.pdf']);
 for(const a of anchors)assert.match(a.props.className,/h-11 w-11/);
 assert.equal(anchors.at(-1).props.download,'Arnav_Pratap_Resume.pdf');
});

const timeline=()=>run(timelinePath).exports;
const row=(year,top,bottom)=>({year,top,bottom});
test('desktop year anchors to the leading actual article, not entry order, in forward/reverse and overlapping layouts',()=>{
 const {selectTimelineYear:select}=timeline(), fallback='2026';
 const first=[row('2026',181,490),row('2025',550,880),row('2023',970,1280)];
 assert.equal(select(first,122,fallback),'2026','badge above first');
 assert.equal(select(first,220,fallback),'2026','inside first');
 assert.equal(select(first,490,fallback),'2025','at trailing boundary/gap');
 assert.equal(select(first,575,fallback),'2025','inside second');
 assert.equal(select(first,900,fallback),'2023','gap labels leading next article');
 assert.equal(select(first,1600,fallback),'2023','below all articles');
 assert.equal(select(first,120,fallback),'2026','reverse back to start');
 const overlap=[row('2025',430,760),row('2023',800,1210),row('2026',110,480)];
 assert.equal(select(overlap,450,fallback),'2026','still-leading article wins even if later article overlaps');
 assert.equal(select(overlap,481,fallback),'2025');
 assert.equal(select([row('invalid',0,0),row('',0,180),row('2026',180,500)],122,fallback),'2026');
 assert.equal(select([],120,fallback),fallback);
 assert.equal(select(first,NaN,fallback),fallback);
});
function timelineFixture({compact=false,offscreen=false,ioFault=null,roFault=null}={}){
 const doc=new EventTarget(),win=new EventTarget(),media=new EventTarget();
 doc.hidden=false;doc.defaultView=win;media.matches=compact;win.innerHeight=720;
 win.matchMedia=()=>media;
 let nextId=0,offset=0,articleReads=0,markerTop=96,hostTop=offscreen?2000:110;
 const frames=new Map(),dates=[],breakpoints=[];
 win.requestAnimationFrame=cb=>{frames.set(++nextId,cb);return nextId;};
 win.cancelAnimationFrame=id=>frames.delete(id);
 let viewport,resize;
 win.IntersectionObserver=class {
  constructor(cb,options){if(ioFault==='constructor')throw Error('IO unavailable');viewport={options,disconnected:false,emit:isIntersecting=>cb([{isIntersecting}])};}
  observe(target){viewport.target=target;if(ioFault==='observe')throw Error('IO observe rejected');} disconnect(){viewport.disconnected=true;}
 };
 win.ResizeObserver=class {
  constructor(cb){if(roFault==='constructor')throw Error('RO unavailable');resize={targets:[],disconnected:false,emit:()=>cb([])};}
  observe(target){resize.targets.push(target);if(roFault==='observe'&&resize.targets.length===2)throw Error('partial RO observe rejected');} disconnect(){resize.disconnected=true;}
 };
 const positions=[[180,510],[568,900],[970,1290]];
 const cards=['2026','2025','2023'].map((year,i)=>({dataset:{timelineYear:year},getBoundingClientRect(){articleReads++;const [top,bottom]=positions[i];return {top:top-offset,bottom:bottom-offset}}}));
 const host={ownerDocument:doc,getBoundingClientRect:()=>({top:hostTop-offset,bottom:hostTop+1290-offset}),querySelectorAll:()=>cards};
 const marker={getBoundingClientRect:()=>({top:markerTop,bottom:markerTop+50})};
 const release=timeline().bindTimelineYear(host,marker,'2026',year=>dates.push(year),value=>breakpoints.push(value));
 const emit=(target,name)=>target.dispatchEvent(new Event(name));
 const flush=()=>{const work=[...frames.values()];frames.clear();work.forEach(cb=>cb(1));};
 return {doc,win,media,dates,breakpoints,frames,release,flush,viewport,resize,positions,
  get reads(){return articleReads},scroll(value){offset=value;emit(win,'scroll')},
  moveMarker(top){markerTop=top;resize.emit()},
  setCompact(value){media.matches=value;emit(media,'change')},
  setHidden(value){doc.hidden=value;emit(doc,'visibilitychange')},
  enter(){hostTop=110;viewport.emit(true)},
  leave(){viewport.emit(false)}};
}
test('the actual desktop tracker coalesces scroll frames and recomputes the year in reverse after deep navigation',()=>{
 const f=timelineFixture();
 assert.equal(f.frames.size,1);
 f.scroll(0);f.scroll(0);f.scroll(0);assert.equal(f.frames.size,1);
 f.flush();assert.deepEqual(f.dates,['2026']);
 let reads=f.reads;
 f.scroll(440);f.scroll(450);assert.equal(f.frames.size,1);assert.equal(f.reads,reads);
 f.flush();assert.deepEqual(f.dates,['2026','2025']);assert.equal(f.reads,reads+3);
 f.scroll(820);f.flush();assert.deepEqual(f.dates,['2026','2025','2023']);
 f.scroll(0);f.flush();assert.deepEqual(f.dates,['2026','2025','2023','2026']);
 f.scroll(4);f.flush();assert.deepEqual(f.dates,['2026','2025','2023','2026'],'identical year does not set state again');
 f.release();
});
test('resize and sticky marker position are read from current DOM geometry, not viewport-center assumptions',()=>{
 const f=timelineFixture();
 f.flush();f.scroll(420);f.flush();assert.equal(f.dates.at(-1),'2025');
 // A responsive card can grow through the badge anchor without any scroll event.
 f.positions[0][1]=650;f.resize.emit();assert.equal(f.frames.size,1);f.flush();
 assert.equal(f.dates.at(-1),'2026');
 // The real marker can move at the bottom of the timeline or on a resize.
 f.moveMarker(250);f.flush();assert.equal(f.dates.at(-1),'2025');
 f.release();
});
test('the nonsticky mobile badge always shows the first year, even after previously viewing a later desktop card',()=>{
 const f=timelineFixture();
 f.flush();f.scroll(440);f.flush();assert.equal(f.dates.at(-1),'2025');
 f.setCompact(true);assert.equal(f.dates.at(-1),'2026');assert.equal(f.frames.size,0);
 const reads=f.reads;f.scroll(820);f.resize.emit();f.flush();
 assert.equal(f.reads,reads,'mobile makes no article reads');assert.equal(f.dates.at(-1),'2026');
 f.setCompact(false);assert.equal(f.frames.size,1);f.flush();assert.equal(f.dates.at(-1),'2023');
 assert.deepEqual(f.breakpoints,[false,true,false]);
 f.release();
 const initiallyCompact=timelineFixture({compact:true});
 assert.deepEqual(initiallyCompact.dates,['2026']);assert.equal(initiallyCompact.frames.size,0);
 initiallyCompact.release();
 // Actual JSX renders the static first year on mobile even with a stale live state.
 const {items}=content();
 const ui=run(timelinePath,{width:390,yearOverride:'2025'}).exports.AnimatedTimeline({items});
 const marker=flatten(ui).find(n=>String(n.props.className).includes('timeline-year relative'));
 assert.equal(text(marker),'2026');
});
test('offscreen and hidden timelines schedule no work, resume on re-entry and clean up every observer and pending frame',()=>{
 const f=timelineFixture({offscreen:true});
 assert.equal(f.frames.size,0);f.scroll(0);f.resize.emit();assert.equal(f.frames.size,0);
 f.enter();assert.equal(f.frames.size,1);f.flush();assert.equal(f.dates.at(-1),'2026');
 f.scroll(440);assert.equal(f.frames.size,1);f.leave();assert.equal(f.frames.size,0);
 let reads=f.reads;f.scroll(0);f.resize.emit();assert.equal(f.frames.size,0);assert.equal(f.reads,reads);
 f.enter();f.flush();f.setHidden(true);f.scroll(440);f.resize.emit();
 assert.equal(f.frames.size,0);f.setHidden(false);f.flush();assert.equal(f.dates.at(-1),'2025');
 f.scroll(820);assert.equal(f.frames.size,1);f.release();f.release();
 assert.equal(f.frames.size,0);assert.equal(f.viewport.disconnected,true);assert.equal(f.resize.disconnected,true);
 f.enter();f.scroll(0);f.resize.emit();f.setCompact(true);assert.equal(f.frames.size,0);assert.equal(f.dates.at(-1),'2025');
});

test('missing native viewport observation reveals original experience and contact while media remains unadmitted',()=>{
 const exp=flatten(run('components/sections/Experience.tsx',{observer:false}).exports.Experience());
 const highlights=exp.find(n=>String(n.props.className).includes('mt-6 grid grid-cols-2'));
 assert.equal(highlights.props.initial,false);assert.equal(highlights.props.whileInView,undefined);
 assert.equal(highlights.props.animate.opacity,1);
 const {items}=content(),timeline=run(timelinePath,{observer:false}).exports.AnimatedTimeline({items});
 for(const card of flatten(timeline).filter(n=>typeof n.type==='function'&&n.props.item)){
  const rendered=card.type(card.props);assert.equal(rendered.props.initial,'visible');assert.equal(rendered.props.whileInView,undefined);
 }
 const contact=flatten(run('components/contact/ContactSection.tsx',{observer:false}).exports.default());
 assert.equal(contact.find(n=>n.type==='moon-media').props.isInView,false);
 assert.equal(contact.find(n=>n.type==='contact-form').props.isInView,true);
 assert.equal(contact.find(n=>n.type==='contact-info').props.isInView,true);
});


test('timeline IO constructor/partial observe failure keeps its one-frame desktop fallback, and no offscreen article scans',()=>{
 for(const ioFault of ['constructor','observe']){
  const f=timelineFixture({offscreen:true,ioFault});
  f.flush();assert.equal(f.reads,0);
  if(ioFault==='observe')assert.equal(f.viewport.disconnected,true);
  f.scroll(1800);f.flush();assert.equal(f.dates.at(-1),'2023');assert.equal(f.reads,3);
  const reads=f.reads;f.scroll(0);f.flush();assert.equal(f.reads,reads);
  // A notification already queued by the rejected observer cannot turn
  // off the manual fallback or change the label.
  f.viewport?.emit(false);f.scroll(1800);f.flush();assert.equal(f.reads,reads+3);
  f.release();f.scroll(2000);assert.equal(f.frames.size,0);
 }
});
test('timeline partial RO failure disconnects all observed elements; ordinary scroll/resize still updates the actual leading year',()=>{
 for(const roFault of ['constructor','observe']){
  const f=timelineFixture({roFault});f.flush();
  if(roFault==='observe'){assert.equal(f.resize.disconnected,true);assert.equal(f.resize.targets.length,2);f.resize.emit();assert.equal(f.frames.size,0);}
  f.scroll(440);f.flush();assert.equal(f.dates.at(-1),'2025');
  f.positions[0][1]=650;f.win.dispatchEvent(new Event('resize'));f.flush();assert.equal(f.dates.at(-1),'2026');
  f.release();assert.equal(f.frames.size,0);
 }
});

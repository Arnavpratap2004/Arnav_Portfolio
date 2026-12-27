import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';

const path=new URL('../../components/ui/FloatingNavbar.tsx',import.meta.url);
const src=readFileSync(path,'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const jsx=(type,props)=>({type,props}),runtime={jsx,jsxs:jsx,Fragment:'fragment'};
class Target {
 listeners=new Map();
 addEventListener(name,cb){this.listeners.set(name,cb)}
 removeEventListener(name,cb){if(this.listeners.get(name)===cb)this.listeners.delete(name)}
}
const flat=tree=>{const rows=[];function add(n){if(Array.isArray(n))return n.forEach(add);if(!n?.props)return;rows.push(n);add(n.props.children)}add(tree);return rows};
function fixture({io=true,ro=true,height=900}={}){
 const win=new Target(),doc=Object.assign(new Target(),{body:{},activeElement:null,querySelector:q=>q==='[data-portfolio-hero]'?elements.home:null,getElementById:id=>elements[id]??null}),compact=Object.assign(new Target(),{matches:false});win.innerWidth=1280;win.matchMedia=()=>compact;
 const element=(top,bottom)=>({top,bottom,getBoundingClientRect(){return {top:this.top,bottom:this.bottom}}});
 const elements={home:element(-850,50),about:element(50,360),experience:element(360,600),projects:element(600,2600),contact:element(2600,3500)};
 win.innerHeight=height;const frames=new Map(),observers=[],resizers=[];let id=0,si=0,ri=0,ei=0,state=[],refs=[],effects=[],pending=[],scrollCallback=null;
 const scroll={value:.5,previous:.6,get(){return this.value},getPrevious(){return this.previous}};
 class IO{constructor(fn,opts){if(io==='throw')throw Error('native observer unavailable');this.fn=fn;this.opts=opts;this.targets=[];observers.push(this)}observe(el){this.targets.push(el);if(io==='observe-throw')throw Error('observe blocked')}disconnect(){this.closed=true}}
 class RO{constructor(fn){if(ro==='throw')throw Error('native resize unavailable');this.fn=fn;resizers.push(this)}observe(el){this.el=el;if(ro==='observe-throw')throw Error('resize observe blocked')}disconnect(){this.closed=true}}
 const React={useState:v=>{const i=si++;if(!(i in state))state[i]=typeof v==='function'?v():v;return [state[i],v=>state[i]=typeof v==='function'?v(state[i]):v]},useRef:v=>refs[ri++]??=( {current:v} ),useEffect:(fn,dep)=>{const i=ei++;if(effects[i]&&dep?.every((v,j)=>Object.is(v,effects[i].dep[j]))&&dep.length===effects[i].dep.length)return;pending.push(()=>{effects[i]?.clean?.();effects[i]={dep,clean:fn()}})}};
 const motion={m:{nav:'nav',span:'span'},useScroll:()=>({scrollYProgress:scroll}),useMotionValueEvent:(v,e,fn)=>scrollCallback=fn};
 const exports={};vm.runInNewContext(compiled,{exports,window:win,document:doc,IntersectionObserver:io?IO:undefined,ResizeObserver:ro?RO:undefined,requestAnimationFrame:fn=>{const k=++id;frames.set(k,fn);return k},cancelAnimationFrame:k=>frames.delete(k),require:x=>x==='react'?React:x==='react/jsx-runtime'?runtime:x==='framer-motion'?motion:x==='@/lib/utils'?{cn:(...p)=>p.filter(Boolean).join(' ')}:null});
 const navItems=[['Home','/'],['About','#about'],['Experience','#experience'],['Projects','#projects'],['Contact','#contact']].map(([name,link])=>({name,link}));
 const render=()=>{si=ri=ei=0;pending=[];const tree=exports.FloatingNav({navItems});pending.forEach(f=>f());return flat(tree)};
 const flush=()=>{for(const [k,fn] of [...frames]){frames.delete(k);fn(0)}};
 return {exports,elements,win,doc,compact,frames,observers,resizers,render,flush,scroll,scrollEvent(){scrollCallback(scroll.value)},dispose(){effects.forEach(e=>e.clean?.())}};
}
const active=nodes=>nodes.filter(n=>n.type==='a'&&n.props['aria-current']==='location').map(n=>n.props.href);
test('active navigation uses a two-pixel band measured against viewport HEIGHT even on wide desktops',()=>{
 const f=fixture(),a=f.exports.navigationBand(900),b=f.exports.navigationBand(844),c=f.exports.navigationBand(1);
 assert.equal(a.line,270);assert.equal(a.rootMargin,'-270px 0px -628px 0px');
 assert.equal(b.line,253);assert.equal(b.rootMargin,'-253px 0px -589px 0px');
 assert.equal(c.rootMargin,'-0px 0px -0px 0px');
});
test('one chapter wins at exact boundaries, placeholder gaps and the end of the contact page',()=>{
 const f=fixture(),spans=[{id:'/',top:-850,bottom:50},{id:'#about',top:50,bottom:360},{id:'#projects',top:500,bottom:2000},{id:'#contact',top:2000,bottom:2500}];
 assert.equal(f.exports.sectionAtLine(spans,50),'#about');
 assert.equal(f.exports.sectionAtLine(spans,450),'#about');
 assert.equal(f.exports.sectionAtLine(spans,500),'#projects');
 assert.equal(f.exports.sectionAtLine(spans,5000),'#contact');
});
test('real navbar observer resolves initial, reverse and resized chapter state without callback entry order dependence',()=>{
 const f=fixture();f.render();f.flush();
 assert.deepEqual(active(f.render()),['#about']);const initial=f.observers[0];assert.equal(initial.targets.length,5);
 assert.equal(initial.opts.rootMargin,'-270px 0px -628px 0px');
 assert.ok(!f.win.listeners.has('scroll'));
 Object.assign(f.elements.projects,{top:0,bottom:1500});Object.assign(f.elements.about,{top:-900,bottom:-400});Object.assign(f.elements.experience,{top:-400,bottom:0});initial.fn([{target:f.elements.experience,isIntersecting:false},{target:f.elements.projects,isIntersecting:true}]);f.flush();assert.deepEqual(active(f.render()),['#projects']);
 f.win.innerHeight=540;f.win.listeners.get('resize')();f.flush();assert.ok(initial.closed);assert.equal(f.observers.at(-1).opts.rootMargin,'-162px 0px -376px 0px');assert.deepEqual(active(f.render()),['#projects']);
 f.dispose();assert.ok(f.observers.at(-1).closed&&f.resizers[0].closed);assert.equal(f.frames.size,0);assert.equal(f.win.listeners.size,0);
});
test('without observers native scroll provides a bounded fallback, and keyboard reveal exposes its expanded state',()=>{
 const f=fixture({io:false,ro:false});let nodes=f.render();f.flush();nodes=f.render();assert.deepEqual(active(nodes),['#about']);assert.ok(f.win.listeners.has('scroll'));
 const utility=nodes.find(n=>n.type==='button');assert.equal(utility.props['aria-expanded'],false);assert.equal(nodes.find(n=>n.type==='nav').props.inert,true);
 utility.props.onFocus();nodes=f.render();assert.equal(nodes.find(n=>n.type==='button').props['aria-expanded'],true);assert.equal(nodes.find(n=>n.type==='nav').props.inert,false);
 Object.assign(f.elements.contact,{top:0,bottom:1000});Object.assign(f.elements.about,{top:-800,bottom:-600});Object.assign(f.elements.experience,{top:-600,bottom:-400});Object.assign(f.elements.projects,{top:-400,bottom:0});
 f.win.listeners.get('scroll')();f.win.listeners.get('scroll')();assert.equal(f.frames.size,1);f.flush();assert.deepEqual(active(f.render()),['#contact']);
 f.dispose();assert.equal(f.win.listeners.size,0);assert.equal(f.frames.size,0);
});

for(const mode of ['throw','observe-throw'])test('failed '+mode+' preserves one active navigation chapter and releases partially bound observation',()=>{
 const f=fixture({io:mode,ro:mode});f.render();f.flush();assert.deepEqual(active(f.render()),['#about']);assert.ok(f.win.listeners.has('scroll'));
 if(mode==='observe-throw')assert.ok(f.observers[0].closed&&f.resizers[0].closed);
 Object.assign(f.elements.contact,{top:0,bottom:1000});Object.assign(f.elements.about,{top:-800,bottom:-600});Object.assign(f.elements.experience,{top:-600,bottom:-400});Object.assign(f.elements.projects,{top:-400,bottom:0});
 f.win.listeners.get('scroll')();f.win.listeners.get('scroll')();assert.equal(f.frames.size,1);f.flush();assert.deepEqual(active(f.render()),['#contact']);f.dispose();assert.equal(f.win.listeners.size,0);assert.equal(f.frames.size,0);
});


test('ambient phone navigation clears focused contact editing without disabling the explicit keyboard launcher',()=>{
 const f=fixture();f.compact.matches=true;f.render();f.flush();f.scrollEvent();let nodes=f.render();
 assert.equal(nodes.find(n=>n.type==='nav').props.inert,false);
 f.doc.activeElement={matches:q=>q.includes('.contact-fidelity input')};f.doc.listeners.get('focusin')();f.flush();nodes=f.render();
 assert.equal(nodes.find(n=>n.type==='nav').props.inert,true);assert.equal(nodes.find(n=>n.type==='button').props['aria-expanded'],false);
 nodes.find(n=>n.type==='button').props.onFocus();nodes=f.render();assert.equal(nodes.find(n=>n.type==='nav').props.inert,false);
 nodes.find(n=>n.type==='button').props.onBlur({relatedTarget:null});f.doc.activeElement=null;f.doc.listeners.get('focusout')();f.flush();nodes=f.render();assert.equal(nodes.find(n=>n.type==='nav').props.inert,false);
 f.dispose();assert.equal(f.doc.listeners.size,0);assert.equal(f.compact.listeners.size,0);assert.equal(f.frames.size,0);
});

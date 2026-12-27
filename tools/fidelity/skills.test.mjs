// Exercise the real skill disclosure handlers through TSX with deterministic DOM and hook doubles.
// This is not a browser visual test. The native button supplies Enter/Space activation in the browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../../components/ui/AnimatedSkillGrid.tsx', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop:true }
}).outputText;
class Target {
  listeners = new Map();
  addEventListener(name, cb) { this.listeners.set(name, cb); }
  removeEventListener(name, cb) { if (this.listeners.get(name) === cb) this.listeners.delete(name); }
}
const list = (tree) => {
  const items = [];
  const visit = value => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value?.props) return;
    items.push(value); visit(value.props.children);
  };
  visit(tree); return items;
};
const text = tree => Array.isArray(tree) ? tree.map(text).join(' ') : tree?.props ? text(tree.props.children) : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
function mount({ marker = 'skill', left = 128, width = 64, itemWidth = width, tooltipWidth = 180, viewportWidth = 320, visualOffset = 0 } = {}) {
  const frame = new Map(), timers = new Map(), css = new Map(), effects = [];
  let states = [], refs = [], si=0, ri=0, ei=0, pending=[];
  const doc=new Target(), win=new Target(), viewport=new Target(), item=new Target(), tooltip=new Target(), inside={};
  Object.assign(doc,{documentElement:{clientWidth:viewportWidth}});
  Object.assign(viewport,{width:viewportWidth,offsetLeft:visualOffset});
  win.visualViewport=viewport;
  Object.assign(item,{getBoundingClientRect:()=>({left,width,top:10,height:80}),offsetWidth:itemWidth,contains:n=>n===inside||n===item||n===tooltip});
  Object.assign(tooltip,{offsetWidth:tooltipWidth,style:{setProperty:(k,v)=>css.set(k,v)}});
  const jsx=(type,props)=>({type,props});
  const React={
    memo:x=>x,useCallback:x=>x,useId:()=>marker,
    useState:initial=>{const i=si++;if(!(i in states))states[i]=initial;return [states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},
    useRef:initial=>{const i=ri++;return refs[i]??=( {current:initial} );},
    useEffect:(cb,deps=[])=>{
      const i=ei++;if(effects[i]&&deps.every((v,j)=>Object.is(v,effects[i].deps[j])))return;
      pending.push(()=>{effects[i]?.cleanup?.();effects[i]={deps,cleanup:cb()};});
    }
  };
  const exports={};
  const deps={'react':React,'react/jsx-runtime':{jsx,jsxs:jsx},'next/image':{default:'image',__esModule:true},
    'framer-motion':{m:{div:'div'},useMotionValue:()=>({set(){}}),useSpring:x=>x,useReducedMotion:()=>false},
    '@/lib/utils':{cn:(...classes)=>classes.filter(Boolean).join(' ')},'@/lib/viewport-motion':{viewportObserverAvailable:()=>true}};
  vm.runInNewContext(js,{exports,require:id=>deps[id],window:win,document:doc,console,
    requestAnimationFrame:fn=>(frame.set(1,fn),1),cancelAnimationFrame:id=>frame.delete(id),
    setTimeout:fn=>{let id=timers.size+1;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)});
  // Walk actual component boundaries and mount one skill without exporting internals.
  const skill={name:'Python',icon:'/icons/example.png'};
  const grid=exports.AnimatedSkillGrid({categories:[{title:'Languages',icon:'icon',skills:[skill]}]});
  const category=list(grid).find(e=>typeof e.type==='function');
  const categoryTree=category.type(category.props);
  const node=list(categoryTree).find(e=>typeof e.type==='function'&&e.props.skill);
  states=[];refs=[];effects.length=0;
  function render() {
    si=ri=ei=0;pending=[];
    const tree=node.type(node.props);
    const nodes=list(tree);
    tree.props.ref.current=item;
    const control=nodes.find(n=>n.type==='button');
    const popup=nodes.find(n=>n.props.id===marker);
    popup.props.ref.current=tooltip;
    for(const effect of pending)effect();
    return {tree,nodes,control,popup,ripple:nodes.find(n=>String(n.props.className).includes('animate-ripple'))};
  }
  const click=(control,detail=0)=>control.props.onClick({detail,clientX:left+10,clientY:35});
  const close=()=>effects.forEach(e=>e.cleanup?.());
  return {render,click,close,doc,win,item,inside,tooltip,css,frame,timers};
}
test('native skill button names the original icon once, with the closed detail hidden from assistive technology',()=>{
  const t=mount();const v=t.render();
  assert.equal(v.control.props.type,'button');assert.equal(v.control.props['aria-label'],'Python');
  assert.equal(v.control.props['aria-expanded'],false);assert.equal(v.control.props['aria-controls'],v.popup.props.id);
  assert.equal(v.control.props['aria-describedby'],undefined);assert.equal(v.popup.props['aria-hidden'],true);
  assert.equal(v.nodes.find(n=>n.props.src==='/icons/example.png').props.alt,'');
  assert.match(v.control.props.className,/focus-visible:outline/);t.close();
});
test('keyboard activation expands and describes genuine existing skill content with a centered ripple; Escape closes without stealing focus',()=>{
  const t=mount();let v=t.render();t.click(v.control);v=t.render();
  assert.equal(v.control.props['aria-expanded'],true);assert.equal(v.control.props['aria-describedby'],v.popup.props.id);
  assert.equal(v.popup.props['aria-hidden'],false);assert.match(text(v.popup),/Python/);assert.match(text(v.popup),/4 yrs/);assert.match(text(v.popup),/8\s+projects/);assert.match(text(v.popup),/92\s*%/);
  assert.equal(v.ripple.props.style.left,-18);assert.equal(v.ripple.props.style.top,-10);
  v.tree.props.onPointerLeave({pointerType:'mouse'});assert.ok(t.render().control.props['aria-expanded']);
  let prevented=false;v.control.props.onKeyDown({key:'Escape',preventDefault(){prevented=true}});
  assert.ok(prevented);assert.equal(t.render().control.props['aria-expanded'],false);t.close();
});
test('pointer and touch retain original ripple position, toggling, pointer hover departure and outside dismissal',()=>{
  const t=mount();let v=t.render();t.click(v.control,1);v=t.render();
  assert.equal(v.ripple.props.style.left,-40);assert.equal(v.ripple.props.style.top,-25);
  v.tree.props.onPointerLeave({pointerType:'touch'});assert.equal(t.render().control.props['aria-expanded'],true);
  v.tree.props.onPointerLeave({pointerType:'mouse'});v=t.render();assert.equal(v.control.props['aria-expanded'],false);
  t.click(v.control,1);v=t.render();t.doc.listeners.get('pointerdown')({target:t.inside});assert.equal(t.render().control.props['aria-expanded'],true);
  t.doc.listeners.get('pointerdown')({target:{}});v=t.render();assert.equal(v.control.props['aria-expanded'],false);
  assert.ok(!t.doc.listeners.has('pointerdown'));
  t.click(v.control,1);v=t.render();t.click(v.control,1);assert.equal(t.render().control.props['aria-expanded'],false);t.close();
});
test('leaving focus closes only when focus leaves the item',()=>{
 const t=mount();let v=t.render();t.click(v.control);v=t.render();
 v.control.props.onBlur({relatedTarget:t.inside});assert.equal(t.render().control.props['aria-expanded'],true);
 v.control.props.onBlur({relatedTarget:null});assert.equal(t.render().control.props['aria-expanded'],false);t.close();
});
for(const [name,opts,want] of [
 ['centered column',{left:128},0],
 ['320px left edge',{left:8},62],
 ['320px right edge',{left:250},-64],
 ['400px scrolled visual viewport',{left:220,viewportWidth:400,visualOffset:180},30],
 ['scaled item',{left:8,width:80,itemWidth:64},61.2]
])test('popover placement: '+name,()=>{
  const t=mount(opts);const v=t.render();t.click(v.control);t.render();
  const actual=parseFloat(t.css.get('--skill-tooltip-shift'));assert.ok(Math.abs(actual-want)<1e-8,`${actual} != ${want}`);
  t.close();
});
test('responsive placement and document handlers are released on close and unmount',()=>{
  const t=mount();const v=t.render();t.click(v.control);const open=t.render();
  assert.ok(t.win.listeners.has('resize'));assert.ok(t.win.visualViewport.listeners.has('resize'));assert.ok(t.item.listeners.has('transitionend'));
  open.control.props.onKeyDown({key:'Escape',preventDefault(){}});t.render();
  assert.ok(!t.win.listeners.size&&!t.doc.listeners.size&&!t.item.listeners.size&&!t.frame.size);
  const closed=t.render();t.click(closed.control);t.render();t.close();
  assert.ok(!t.win.listeners.size&&!t.doc.listeners.size&&!t.item.listeners.size&&!t.timers.size);
});

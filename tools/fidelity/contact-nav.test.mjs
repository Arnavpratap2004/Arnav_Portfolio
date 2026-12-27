// Behavior tests of the actual TSX handlers, using the project's existing transpiler.
// I/O, browser events and form hooks are injected: no POST, email client or broker is invoked.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {limitedConnection} from '../../lib/chapter-admission.mjs';

const base = new URL('../../', import.meta.url);
const jsx = (type,props)=>({type,props}); const runtime={ jsx, jsxs:jsx,Fragment:'fragment' };
const source = path => readFileSync(new URL(path,base),'utf8');
const compiled = new Map();
function load(path, imports, globals={}) {
  if(!compiled.has(path)) compiled.set(path,ts.transpileModule(source(path),{
    compilerOptions:{ jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS }
  }).outputText);
  const exports={};
  vm.runInNewContext(compiled.get(path),{
    exports,URL,console,Promise,...globals,
    require(id) { if(id==='react/jsx-runtime')return runtime;
      if(Object.hasOwn(imports,id))return imports[id];throw new Error('unexpected dependency '+id); }
  });
  return exports;
}
const contactFields=load('lib/contact-fields.ts',{});
const initial={name:' Jane Example ',email:'demo@example.invalid',subject:' A & B? ',message:' A message with\nnew lines. '};
function contact({preview=false,timers={setTimeout,clearTimeout},response=()=>Response.json({success:true})}={}){
  const calls=[],state=[],resets=[],actual={...initial},location={href:'about:blank',assign(href){this.href=href}};
  let registeredSubmissions=0;
  const React={useEffect:()=>{},useState:(x)=>[x,v=>state.push(v)],useCallback:x=>x,useRef:x=>({current:x})};
  const rhf={useWatch:()=>actual,useForm:()=>({register:()=>({}),control:{},reset:()=>resets.push(true),getValues:()=>actual,
    formState:{errors:{}},handleSubmit:cb=>{registeredSubmissions++;return ()=>cb({...actual});}})};
  const mod=load('components/contact/ContactForm.tsx', {
    react:React,'react-hook-form':rhf,'framer-motion':{m:{div:'div'}},'./FloatingLabelInput':{},'./FloatingLabelTextarea':{},'./SubmitButton':{},'@/lib/contact-fields':contactFields
  },{process:{env:{NEXT_PUBLIC_PORTFOLIO_PREVIEW:preview?'1':'0'}},window:{location,...timers},AbortController,
    fetch:async(url,opts)=>{calls.push([url,opts]);return response(url,opts);}});
  const tree=mod.ContactForm({isInView:true});
  function findForm(node){
    if(Array.isArray(node))return node.map(findForm).find(Boolean);
    if(!node?.props)return null;
    return node.type==='form'?node:findForm(node.props.children);
  }
  const form=findForm(tree);assert.ok(form,'actual form event handler available');
  assert.equal(registeredSubmissions,0,'RHF event is not invoked while rendering');
  return {calls,state,resets,actual,location,submit:()=>form.props.onSubmit({preventDefault(){}}),draft:mod.emailDraft,
    registeredSubmissions:()=>registeredSubmissions};
}
test('private preview produces only a user-addressed draft, preserving all four fields',async()=>{
  const t=contact({preview:true});await t.submit();const target=new URL(t.location.href);
  assert.equal(target.protocol,'mailto:');assert.equal(target.pathname,'arnavpratap2003@gmail.com');
  assert.equal(target.searchParams.get('subject'),'A & B?');assert.equal(target.searchParams.get('body'),'A message with\r\nnew lines.\r\n\r\nJane Example\r\ndemo@example.invalid');
  assert.equal(t.calls.length,0);assert.equal(t.resets.length,0);assert.ok(!t.state.includes('success'));assert.equal(t.registeredSubmissions(),1);
});
test('draft URI does not turn a subject, newline or an ampersand into another recipient',()=>{
  const t=contact();const u=new URL(t.draft({...initial,subject:'Hi\r\nBcc: x@example.invalid&cc=z',message:'A # + & ? 😀 \udc00'}));
  assert.deepEqual([...u.searchParams.keys()],['subject','body']);assert.ok(!u.searchParams.get('subject').includes('\n'));
  assert.match(u.searchParams.get('body'), /😀 �/);assert.equal(u.hash,'');
});
for(const [label,response] of [
  ['static 200 HTML',()=>new Response('<html>Fallback</html>',{headers:{'Content-Type':'text/html'}})],
  ['HTTP failure',()=>Response.json({success:true},{status:502})],
  ['negative API result',()=>Response.json({success:false})],
  ['unrecognised JSON',()=>Response.json({sent:true})],
  ['malformed JSON',()=>new Response('{',{headers:{'Content-Type':'application/json'}})],
  ['network unavailable',()=>{throw new Error('fixture offline');}]
])test(label+' preserves the draft without confirming delivery',async()=>{
  const t=contact({response});await t.submit();assert.equal(t.calls.length,1);assert.equal(t.resets.length,0);
  assert.ok(t.state.includes('unconfirmed'));assert.ok(!t.state.includes('success'));
});
test('production only accepts the original JSON acknowledgement and uses the original POST contract',async()=>{
 const t=contact();await t.submit();assert.equal(t.calls.length,1);
 const [url,req]=t.calls[0];assert.equal(url,'/api/contact');assert.equal(req.method,'POST');
 assert.deepEqual(JSON.parse(req.body),{name:'Jane Example',email:initial.email,subject:'A & B?',message:'A message with\nnew lines.'});
 assert.ok(t.state.includes('accepted'));assert.equal(t.resets.length,1);assert.equal(t.location.href,'about:blank');
});
test('an edit during an in-flight request is retained and double submission is not replayed',async()=>{
 let resolve;const t=contact({response:()=>new Promise(r=>resolve=r)});const first=t.submit();t.actual.message='Written after sending.';await t.submit();
 assert.equal(t.calls.length,1);resolve(Response.json({success:true}));await first;assert.equal(t.resets.length,0);
});
test('explicit pre-provider rejections preserve the visitor draft and distinguish this blocked attempt from unknown delivery',async()=>{
 for(const x of [
  {status:500,body:{error:'Email service is not configured.'}},
  {status:503,body:{error:'Not safely configured',code:'service_unavailable'}},
  {status:403,body:{error:'Wrong site',code:'origin_not_allowed'}},
  {status:415,body:{error:'Wrong MIME',code:'invalid_request'}},
  {status:429,body:{error:'Limited',code:'rate_limited'}},
 ]){
  const t=contact({response:()=>Response.json(x.body,{status:x.status})});await t.submit();
  assert.equal(t.calls.length,1);assert.equal(t.resets.length,0);assert.ok(t.state.includes('not-sent'));assert.ok(!t.state.includes('accepted'));
 }
});
test('uncertain provider acceptance including concurrent idempotency conflicts is not falsely classified as a pre-send rejection',async()=>{
 for(const status of [409,502,504]){
  const t=contact({response:()=>Response.json({error:'Unconfirmed',code:'delivery_unconfirmed'},{status})});await t.submit();
  assert.ok(t.state.includes('unconfirmed'));assert.ok(!t.state.includes('not-sent'));assert.equal(t.resets.length,0);
 }
});
test('strict shared validation stops malformed restored/client-script input in both preview and production',async()=>{
 for(const preview of [false,true]){
  const t=contact({preview});t.actual.subject='Unsafe\r\nBcc: other@example.invalid';await t.submit();
  assert.equal(t.calls.length,0);assert.equal(t.location.href,'about:blank');assert.ok(t.state.includes('not-sent'));assert.equal(t.resets.length,0);
 }
});
test('a deliberate unchanged retry after a lost response submits the exact same normalized payload',async()=>{
 let attempts=0;
 const t=contact({response:()=>{if(++attempts===1)throw Error('fixture lost response');return Response.json({success:true})}});
 await t.submit();assert.ok(t.state.includes('unconfirmed'));assert.equal(t.resets.length,0);
 await t.submit();assert.equal(t.calls.length,2);assert.equal(t.calls[0][1].body,t.calls[1][1].body);assert.equal(t.resets.length,1);
});
class Target {
 listeners = new Map(); addEventListener(type,fn){this.listeners.set(type,fn);}
 removeEventListener(type,fn){if(this.listeners.get(type)===fn)this.listeners.delete(type);}
}
class LinkElement extends Target {
 constructor(href){super();this.href=href;}
 closest(selector){return (selector==="a[href^='#']"&&this.href.startsWith('#'))||(selector==="a[href='/']"&&this.href==='/')?this:null;}
 getAttribute(name){return name==='href'?this.href:null;}
}
const flush=()=>new Promise(r=>setImmediate(r));
function navigation(){
 const effects=[],frames=new Map(),moves=[],focus=[],pushes=[],lenisInstances=[],media=new Target(),win=new Target(),doc=new Target();
 media.matches=true;const target=new Target();target.tabIndex=-1;target.hasAttribute=()=>false;target.removeAttribute=()=>{};
 target.focus=o=>focus.push(o);target.scrollIntoView=o=>moves.push(o);
 doc.documentElement={classList:{add(){},remove(){}}};doc.getElementById=id=>id==='about'?target:null;doc.querySelector=()=>target;
 Object.assign(win,{location:{pathname:'/',search:'?demo=1',hash:''},setTimeout:()=>1,clearTimeout(){},matchMedia:()=>media,scrollTo(){}});
 class MockLenis {constructor(){this.destroyed=false;lenisInstances.push(this);}reset(){}destroy(){this.destroyed=true;}scrollTo(){}}
 const React={useEffect:fn=>effects.push(fn()),useRef:x=>({current:x})};
 const page=load('components/ui/SmoothScrollProvider.tsx',{react:React,'lenis':{default:MockLenis},'../../lib/chapter-admission.mjs':{limitedConnection}},
  {window:win,document:doc,Element:LinkElement,history:{pushState(_a,_b,path){pushes.push(path);win.location.hash=path.startsWith('#')?path:'';}},
  requestAnimationFrame(fn){frames.set(1,fn);return 1;},cancelAnimationFrame(id){frames.delete(id);}});
 page.SmoothScrollProvider({children:'content'});
 const click=async(href,detail=0,extra={})=>{const event={button:0,defaultPrevented:false,detail,target:new LinkElement(href),
  preventDefault(){this.defaultPrevented=true;},...extra};doc.listeners.get('click')(event);await flush();return event.defaultPrevented;};
 return {click,effects,frames,moves,focus,pushes,lenisInstances,media,win,close:()=>effects.forEach(fn=>fn?.())};
}
test('keyboard section navigation changes focus without an extra scroll and preserves repeated hash history',async()=>{
 const t=navigation();assert.equal(await t.click('#about'),true);assert.equal(t.focus[0].preventScroll,true);assert.equal(t.moves[0].behavior,'auto');
 assert.equal(await t.click('#about',1),true);assert.deepEqual(t.pushes,['#about']);assert.equal(t.focus.length,1);
 assert.equal(await t.click('/',0),true);assert.equal(t.pushes.at(-1),'/?demo=1');assert.equal(t.focus.length,2);t.close();
});
test('modified and unknown anchors retain browser defaults',async()=>{
 const t=navigation();assert.equal(await t.click('#other',0),false);assert.equal(await t.click('#about',1,{ctrlKey:true}),false);
 assert.equal(t.pushes.length,0);assert.equal(t.focus.length,0);t.close();
});
test('changing to reduced motion destroys existing easing, releases the RAF and uses native navigation',async()=>{
 const t=navigation();t.media.matches=false;t.win.listeners.get('wheel')();await flush();assert.equal(t.lenisInstances.length,1);
 t.media.matches=true;t.media.listeners.get('change')();assert.ok(t.lenisInstances[0].destroyed);assert.equal(t.frames.size,0);
 await t.click('#about');assert.equal(t.moves.at(-1).behavior,'auto');t.close();assert.ok(!t.media.listeners.has('change'));
});

function contactPanel({clipboard,legacy}){
  const refs=[],states=[],after=[],timers=[];let r,s;
  const field={focus(){field.focused=true;},select(){field.selected=true;}},button={focus(){button.focused=true;}};
  const React={useRef:v=>(refs[r]??={current:v},refs[r++]),useState:start=>{const i=s++;if(!(i in states))states[i]=start;return [states[i],v=>states[i]=v];},
    useEffect:cb=>after.push(cb)};
  const tray={style:{},setAttribute(){},select(){},remove(){}};const writes=[];
  const mod=load('components/contact/ContactInfoPanel.tsx',{react:React,'framer-motion':{m:{div:'div',h3:'h3',p:'p'}},'lucide-react':{}},{
    navigator:{clipboard:{writeText:async value=>{writes.push(value);if(!clipboard)throw new Error('fixture denied');}}},
    document:{body:{appendChild(){}},createElement:()=>tray,execCommand:()=>legacy},
    setTimeout:cb=>(timers.push(cb),timers.length),clearTimeout(){}});
  function render(){
    r=0;s=0;after.length=0;const root=mod.ContactInfoPanel({isInView:true});const els=[];
    function walk(n){if(Array.isArray(n))return n.forEach(walk);if(!n?.props)return;els.push(n);walk(n.props.children);}walk(root);
    const action=els.find(el=>el.type==='button');action.props.ref.current=button;
    const address=els.find(el=>el.type==='input'&&el.props.readOnly);if(address)address.props.ref.current=field;
    for(const cb of after)cb();return {action,address,emailLink:els.find(el=>el.type==="a"&&el.props.href?.startsWith("mailto:"))};
  }
  return {render,writes,timers,field,button};
}
test('denied modern and legacy clipboards expose an unexpired selectable address',async()=>{
 const x=contactPanel({clipboard:false,legacy:false});const first=x.render();await first.action.props.onClick();
 const next=x.render();assert.equal(next.address.props.value,'arnavpratap2003@gmail.com');
 assert.equal(next.action.props['aria-label'],'Select email address for manual copying');
 assert.ok(x.field.focused&&x.field.selected);assert.equal(x.timers.length,0);
 next.action.props.onClick();assert.equal(x.writes.length,1);
});
test('successful legacy fallback preserves feedback and returns focus from its temporary textarea',async()=>{
 const x=contactPanel({clipboard:false,legacy:true});const initial=x.render();await initial.action.props.onClick();
 const next=x.render();assert.equal(next.address,undefined);assert.equal(next.action.props.children,'Copied!');
 assert.ok(x.button.focused);assert.equal(x.timers.length,1);
});

test('no stuck spinner or silent retry when contact acknowledgement times out',async()=>{
 let callback,cleared=false;
 const t=contact({timers:{setTimeout(fn,ms){assert.equal(ms,15000);callback=fn;return 9},clearTimeout(id){assert.equal(id,9);cleared=true}},
   response:(_url,{signal})=>new Promise((_res,rej)=>signal.addEventListener('abort',()=>rej(Error('test timeout')),{once:true}))});
 const pending=t.submit();callback();await pending;assert.deepEqual(t.resets,[]);assert.ok(t.state.includes('unconfirmed'));assert.equal(t.calls.length,1);assert.ok(cleared);
});

test('narrow contact layouts wrap the address only before the domain and keep the original copyable mailto',()=>{
 const link=contactPanel({clipboard:true,legacy:false}).render().emailLink;
 const [name,breakPoint,domain]=link.props.children;
 assert.equal(breakPoint.type,'wbr');
 assert.equal(name.props.children+domain.props.children,'arnavpratap2003@gmail.com');
 assert.equal(link.props.href,'mailto:'+name.props.children+domain.props.children);
 for(const part of [name,domain])assert.equal(part.props.className,'whitespace-nowrap');
});

test('the original email text retains its word-break behavior and receives a 44px mobile link target and keyboard outline',()=>{
 const link=contactPanel({clipboard:true,legacy:false}).render().emailLink;
 assert.match(link.props.className,/\bmin-h-11\b/);
 assert.match(link.props.className,/\bsm:min-h-6\b/);
 assert.match(link.props.className,/focus-visible:ring-2/);
});

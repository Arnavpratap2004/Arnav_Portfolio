// Execute the real local table primitives and the constrained server-route serializer.
// No provider or HTML parser is substituted, and no external mail is sent.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash,createHmac} from 'node:crypto';
import {createElement} from 'react';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const loadedDependencies=new Set();
function load(path,imports={},globals={}){
 const root=new URL('../../',import.meta.url);
 const code=ts.transpileModule(readFileSync(new URL(path,root),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const out={};vm.runInNewContext(code,{exports:out,URL,Response,...globals,require:id=>{
  loadedDependencies.add(id);
  if(Object.hasOwn(imports,id))return imports[id];
  if(['react/jsx-runtime','react'].includes(id))return require(id);
  throw new Error('Unexpected template dependency '+id);
 }});return out;
}
const fields=load('lib/contact-fields.ts'),theme=load('emails/theme.ts');
const primitives=load('emails/primitives.tsx',{'@/lib/contact-fields':fields});
const renderer=load('emails/render.ts',{'./primitives':primitives});
const owner=load('emails/ContactNotification.tsx',{'./primitives':primitives,'./theme':theme,'@/lib/contact-fields':fields});
const reply=load('emails/ContactAutoReply.tsx',{'./primitives':primitives,'./theme':theme});
const payload={name:'Example Visitor',email:'fixture?bcc=other%40example.invalid#@example.invalid',subject:'A & B?',message:'A fictional <script>alert("not markup")</script> message.',timestamp:'See message date in your mail client'};
const render=(Component,props)=>renderer.renderEmail(Component(props));
const wrap=child=>createElement(primitives.EmailDocument,{preview:"Fixture",style:theme.body},child);
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
function documentShape(html){
 assert.match(html,/^<!doctype html><html lang="en" dir="ltr">/i);
 assert.equal((html.match(/<!doctype html>/gi)||[]).length,1);
 const head=html.match(/<head>([\s\S]*?)<\/head><body/i)?.[1];
 assert.ok(head,'a real head precedes the body');
 assert.match(head,/<meta charSet="utf-8"\/>/i);
 assert.match(head,/<meta http-equiv="Content-Type" content="text\/html; charset=UTF-8"\/>/i);
 assert.match(head,/<meta name="viewport" content="width=device-width, initial-scale=1"\/>/i);
 assert.match(html,/<body[^>]*><div aria-hidden="true" style="display:none;/);
 assert.match(html,/<table[^>]*role="presentation"/);
 assert.equal((html.match(/<table\b/g)||[]).length,(html.match(/<\/table>/g)||[]).length);
 assert.equal((html.match(/<tbody\b/g)||[]).length,(html.match(/<\/tbody>/g)||[]).length);
 assert.equal((html.match(/<td\b/g)||[]).length,(html.match(/<\/td>/g)||[]).length);
 assert.match(html,/width:100%;max-width:600px/);
 assert.match(html,/background-color:#F1F4F7/);
 assert.match(html,/background-color:#0A0F1A/);
 assert.match(html,/border-radius:13px 13px 0 0/);
 assert.match(html,/<\/body><\/html>$/);
 assert.doesNotMatch(html,/<script\b|<iframe\b|<form\b|\son[a-z]+="|javascript:/i);
}
test('owner native static markup preserves branded hierarchy and deterministic escaped HTML/text',()=>{
 const a=render(owner.ContactNotification,payload),b=render(owner.ContactNotification,{...payload});
 assert.equal(a,b);documentShape(a);
 assert.equal(owner.contactNotificationText(payload),owner.contactNotificationText({...payload}));
 const labels=['Portfolio contact form','New message','A &amp; B?','Example Visitor','See message date in your mail client','>Message<','A fictional &lt;script&gt;','Reply to Example','arnavpratap.tech'];
 let prior=-1;for(const label of labels){const next=a.indexOf(label,prior+1);assert.ok(next>prior,label);prior=next}
 assert.match(a,/background-color:#F7F9FB/);assert.match(a,/border-left:3px solid #48B8D8/);
 assert.match(a,/white-space:pre-wrap/);
 const links=[...a.matchAll(/href="(mailto:[^"]+)"/g)].map(x=>new URL(x[1].replace(/&amp;/g,'&')));
 assert.equal(links.length,2);
 for(const url of links){
  assert.equal(decodeURIComponent(url.pathname),payload.email);
  assert.equal(url.hash,'');assert.equal(url.searchParams.get('bcc'),null);assert.ok([...url.searchParams.keys()].every(k=>k==='subject'));
 }
 assert.equal(links.find(x=>x.searchParams.has('subject')).searchParams.get('subject'),'Re: A & B?');
 assert.doesNotMatch(a,/<script>alert\(/);assert.match(a,/&lt;script&gt;/);
 assert.ok(owner.contactNotificationText(payload).includes(payload.message));
});
test('invalid address and unsafe generic link are never rendered as actionable URI attributes',()=>{
 const html=render(owner.ContactNotification,{...payload,email:'a@example.invalid,b@example.invalid'});
 assert.doesNotMatch(html,/href="mailto:/);assert.match(html,/No validated reply link is available/);
 const unsafe=renderer.renderEmail(wrap(createElement(primitives.Link,{href:'javascript:alert(1)'},'Unsafe text')));
 assert.doesNotMatch(unsafe,/href=/);
 const badHeader=renderer.renderEmail(wrap(createElement(primitives.Link,{href:'mailto:a@example.invalid?bcc=b%40example.invalid'},'Unsafe header')));
 assert.doesNotMatch(badHeader,/href=/);
});
test('local illustrative reply keeps header/card/body, original fixed links, plaintext copy, and automatic escaping',()=>{
 const fixture={name:'<b>Visitor</b>',subject:'A & B',message:'Untrusted <img src=x onerror=alert(1)> text.'};
 const html=render(reply.ContactAutoReply,fixture);documentShape(html);
 assert.equal(html,render(reply.ContactAutoReply,{...fixture}));
 assert.match(html,/Thanks for reaching out, &lt;b&gt;Visitor&lt;\/b&gt;/);
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.doesNotMatch(html,/<img src=x/);
 for(const url of [theme.SITE,theme.GITHUB,theme.LINKEDIN,theme.SITE+'/Arnav_Resume.pdf'])assert.ok(html.includes('href="'+url+'"'),url);
 assert.ok(reply.contactAutoReplyText(fixture).includes(fixture.message));
 assert.ok(reply.contactAutoReplyText(fixture).includes(theme.SITE+'/Arnav_Resume.pdf'));
});
test('actual preview route renders both local illustrative samples; production always denies preview',async()=>{
 const imports={'@/emails/render':renderer,'@/emails/ContactAutoReply':reply,'@/emails/ContactNotification':owner};
 const prod=load('app/api/preview-emails/route.ts',imports,{process:{env:{NODE_ENV:'production'}}});
 const dev=load('app/api/preview-emails/route.ts',imports,{process:{env:{NODE_ENV:'development'}}});
 for(const suffix of ['', '?t=reply']){
  const request={url:'https://local.example.invalid/api/preview-emails'+suffix};
  const denied=await prod.GET(request);
  assert.equal(denied.status,404);assert.equal(await denied.text(),'Not found');assert.equal(denied.headers.get('cache-control'),'no-store');
  const sample=await dev.GET(request),html=await sample.text();
  assert.equal(sample.status,200);assert.equal(sample.headers.get('content-type'),'text/html; charset=utf-8');assert.equal(sample.headers.get('x-robots-tag'),'noindex');assert.equal(sample.headers.get('cache-control'),'no-store');
  documentShape(html);
  assert.match(html,suffix?/Thanks for reaching out, Priya/:/Backend role — Northwind/);
 }
});
test('actual contact route with native HTML/text produces identical provider payload and idempotency key across independent workers',async()=>{
 const fakeProviderCalls=[],origin='https://portfolio.example.invalid';
 const imports={
  'node:crypto':{createHmac},'@/emails/render':renderer,
  resend:{Resend:class{emails={send:async(body,options)=>{fakeProviderCalls.push({body,options});return {data:{id:'fixture-no-real-send'},error:null}}}}},
  'next/server':{NextResponse:{json:(body,options)=>Response.json(body,options)}},
  '@/emails/ContactNotification':owner,'@/lib/contact-fields':fields,
 };
 const env={NODE_ENV:'production',RESEND_API_KEY:'offline-fixture-not-real',CONTACT_DELIVERY_MODE:'single-process',
  CONTACT_ALLOWED_ORIGINS:origin,CONTACT_TO_EMAIL:'owner@example.invalid',CONTACT_FROM_EMAIL:'Fixture <fixture@example.invalid>'};
 const make=()=>load('app/api/contact/route.ts',imports,{process:{env},TextDecoder,Uint8Array,Date,setTimeout,clearTimeout,console:{log(){},error(){},warn(){}}});
 const data={name:payload.name,email:payload.email,subject:payload.subject,message:payload.message};
 for(const handler of [make(),make()]){
  const res=await handler.POST(new Request(origin+'/api/contact',{method:'POST',headers:{'content-type':'application/json','origin':origin,'sec-fetch-site':'same-origin'},body:JSON.stringify(data)}));
  assert.equal(res.status,200);assert.deepEqual(await res.json(),{success:true});
 }
 assert.equal(fakeProviderCalls.length,2);
 assert.equal(JSON.stringify(fakeProviderCalls[0]),JSON.stringify(fakeProviderCalls[1]));
 const first=fakeProviderCalls[0];
 assert.match(first.options.idempotencyKey,/^portfolio-contact\/v3\/owner\/[a-f0-9]{64}$/);
 assert.equal(first.body.to,'owner@example.invalid');assert.equal(first.body.replyTo,payload.email);
 assert.equal(first.body.react,undefined);assert.match(first.body.html,/&lt;script&gt;/);
 assert.equal(first.body.text,owner.contactNotificationText(payload));documentShape(first.body.html);
});
test('application email rendering is dependency-light: server-safe JSX only, no DOM renderer, parser or raw HTML',()=>{
 assert.ok(loadedDependencies.has('react/jsx-runtime'));
 assert.ok(loadedDependencies.has('react'));
 for(const dep of loadedDependencies)assert.doesNotMatch(dep,/react-email|react-dom|htmlparser|html-to-text|domutils|jsdom|cheerio/i);
 for(const file of ['emails/primitives.tsx','emails/render.ts','emails/ContactNotification.tsx','emails/ContactAutoReply.tsx','app/api/contact/route.ts','app/api/preview-emails/route.ts']){
   const source=read(file);
   assert.doesNotMatch(source,/from\s+['"](?:@react-email\/|react-dom\/server|html-to-text|htmlparser2|domutils|jsdom|cheerio)|dangerouslySetInnerHTML/);
 }
});
test('constrained email tree rejects unapproved components, tags, raw markup and event handlers without executing them',()=>{
 let executed=0;
 function arbitrary(){executed++;return createElement('span',{},'unexpected')}
 const reject=child=>assert.throws(()=>renderer.renderEmail(wrap(child)),/Unsupported static email markup/);
 reject(createElement(arbitrary));
 reject(createElement('script',{},'alert(1)'));
 reject(createElement('img',{src:'https://example.invalid/tracker.png'}));
 reject(createElement('iframe',{src:'https://example.invalid'}));
 reject(createElement('div',{dangerouslySetInnerHTML:{__html:'<script>alert(1)</script>'}}));
 reject(createElement('div',{onClick:()=>{executed++}},'bad'));
 reject(createElement('strong',{}, {__html:'<b>raw</b>'}));
 reject(createElement(primitives.Text,{as:'script'},'bad'));
 reject(createElement(primitives.Heading,{as:'script'},'bad'));
 reject(createElement('meta',{httpEquiv:'refresh',content:'0;url=https://example.invalid'}));
 assert.throws(()=>renderer.renderEmail(createElement(arbitrary)),/Unsupported static email markup/);
 assert.equal(executed,0);
 const html=renderer.renderEmail(wrap('<img src=x onerror="alert(1)">'));
 assert.match(html,/&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
});
test('restricted attributes/styles reject unsafe protocols, CSS grammar and unknown or callable values',()=>{
 const reject=child=>assert.throws(()=>renderer.renderEmail(wrap(child)),/Unsupported static email markup/);
 for(const href of ['javascript:alert(1)','data:text/html,%3Csvg%3E','https://user:password@example.invalid','mailto:a@example.invalid?bcc=b%40example.invalid','mailto:a@example.invalid?subject=a%0d%0ab'])reject(createElement('a',{href},'bad'));
 reject(createElement('a',{href:'https://example.invalid',target:'_blank'},'missing safe rel'));
 for(const style of [{color:'red;position:fixed'},{backgroundColor:'url(https://example.invalid)'},{color:'expression(alert(1))'},{position:'fixed'},{color:'red\\3b'},{color:()=>{throw Error('must not execute')}},{margin:Infinity}]){
  reject(createElement('p',{style},'unsafe'));
 }
 let getterCalled=false;
 const style={};Object.defineProperty(style,'color',{enumerable:true,get(){getterCalled=true;return 'red'}});
 reject(createElement('p',{style},'getter'));
 reject(createElement(primitives.Text,{style},'getter'));
 const hidden=Object.create({get marginTop(){getterCalled=true;throw Error('hidden getter')}});
 Object.defineProperty(hidden,'marginRight',{get(){getterCalled=true;throw Error('hidden getter')}});
 assert.ok(renderer.renderEmail(wrap(createElement(primitives.Text,{style:hidden},'plain'))).includes('>plain</p>'));
 assert.equal(getterCalled,false);
 const html=renderer.renderEmail(wrap(createElement('a',{href:'https://example.invalid/?a=1&b=2',target:'_blank',rel:'noopener noreferrer',style:{fontFamily:"'Example Safe Font', sans-serif",color:'#112233'}},'A & B')));
 assert.match(html,/href="https:\/\/example.invalid\/\?a=1&amp;b=2"/);
 assert.match(html,/font-family:&#x27;Example Safe Font&#x27;, sans-serif;color:#112233/);
 assert.match(html,/>A &amp; B<\/a>/);
});

test('owner and reply retain the exact previous static email fixture bytes without a DOM renderer',()=>{
 const digest=value=>createHash('sha256').update(value).digest('hex');
 // Measured against the previous native ReactDOM markup + original doctype
 // in an isolated offline comparison during the renderer migration.
 assert.equal(digest(render(owner.ContactNotification,payload)),'c21cba931b47ff14e923b32ecefd6f3dc84c829c8f4e4b68f60bfdeae1ce8767');
 assert.equal(digest(render(reply.ContactAutoReply,payload)),'bb7d4f3ff0a9013dc980618b377747bb56fd6e5446a699bbe5c821741350997c');
});

// Actual production handler contract, isolated from network and secrets.
// Resend and renderer are injected doubles; no provider or email call occurs.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import ts from 'typescript';
const compile=(path,jsx=false)=>ts.transpileModule(readFileSync(new URL('../../'+path,import.meta.url),'utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,...(jsx?{jsx:ts.JsxEmit.ReactJSX}:{})}
}).outputText;
const js=compile('app/api/contact/route.ts');
const fields={};vm.runInNewContext(compile('lib/contact-fields.ts'),{exports:fields});
const origin='https://portfolio.example.invalid';
const payload={name:'Example Visitor',email:'visitor@example.invalid',subject:'Original portfolio',message:'Testing the contact workflow, locally.'};
const defaultEnv={NODE_ENV:'production',RESEND_API_KEY:'offline-fixture-not-real',CONTACT_DELIVERY_MODE:'single-process',CONTACT_ALLOWED_ORIGINS:origin,CONTACT_TO_EMAIL:'owner@example.invalid',CONTACT_FROM_EMAIL:'Fixture <fixture@example.invalid>'};
const standardHeaders={'content-type':'application/json','origin':origin,'sec-fetch-site':'same-origin'};
const ready={data:{id:'fixture-accepted'},error:null};
function handler(replies=[],env=defaultEnv,opts={}){
 const sends=[],rendered=[],out={};
 const imports={
  'node:crypto':{createHmac},'@/lib/contact-fields':fields,
  '@/emails/render':{renderEmail:element=>{rendered.push(element.p);return JSON.stringify(element.p)}},
  resend:{Resend:class{emails={send:async(data,options)=>{
   const sent={data,options};sends.push(sent);const reply=opts.provider?opts.provider(sent):replies.shift();
   if(reply instanceof Error)throw reply;
   return reply??ready;
  }}}},
  'next/server':{NextResponse:{json:(body,settings)=>Response.json(body,settings)}},
  '@/emails/ContactNotification':{ContactNotification:p=>({p}),contactNotificationText: p=>JSON.stringify(p)}
 };
 vm.runInNewContext(js,{exports:out,require:id=>{if(!Object.hasOwn(imports,id))throw Error('unexpected dependency '+id);return imports[id]},
  process:{env},URL,TextDecoder,Uint8Array,Date:opts.clock??Date,
  setTimeout:opts.setTimeout??setTimeout,clearTimeout:opts.clearTimeout??clearTimeout,
  console:{log(){},error(){},warn(){}}});
 const request=(body=JSON.stringify(payload),headers=standardHeaders,extra={})=>out.POST(new Request(origin+'/api/contact',{method:'POST',headers,body,...extra}));
 return {sends,rendered,request,submit:(p=payload,headers=standardHeaders)=>request(JSON.stringify(p),headers)};
}
function keys(t){return t.sends.map(s=>s.options?.idempotencyKey)}
const result=async(r,status,code)=>{
 assert.equal(r.status,status);const p=await r.json();if(code)assert.equal(p.code,code);
 assert.notEqual(p.success,true);assert.equal(r.headers.get('cache-control'),'no-store');return p;
};
test('no configured provider preserves original no-mail response and requires no secrets',async()=>{
 const t=handler([],{}),r=await t.submit();
 assert.equal(r.status,500);assert.deepEqual(await r.json(),{error:'Email service is not configured.'});assert.equal(t.sends.length,0);
});
test('configured provider needs explicit operating model and exact origin allowlist; serverless may not claim single-process protection',async()=>{
 for(const change of [{CONTACT_DELIVERY_MODE:undefined},{CONTACT_ALLOWED_ORIGINS:undefined},{CONTACT_ALLOWED_ORIGINS:'https://not-an-origin.example.invalid/path'},{CONTACT_ALLOWED_ORIGINS:'http://insecure.example.invalid'},{CONTACT_TO_EMAIL:'a@example.invalid,b@example.invalid'},{VERCEL:'1'}]){
  const t=handler([],{...defaultEnv,...change});
  await result(await t.submit(),503,'service_unavailable');assert.equal(t.sends.length,0);
 }
 const edge=handler([],{...defaultEnv,VERCEL:'1',CONTACT_DELIVERY_MODE:'edge-protected'});assert.equal((await edge.submit()).status,200);assert.equal(edge.sends.length,1);
});
test('only exact configured browser origin; absent/inconsistent Fetch Metadata and origin rejected before provider',async()=>{
 for(const headers of [
  {'content-type':'application/json'},
  {...standardHeaders,origin:'null'},
  {...standardHeaders,origin:'https://other.example.invalid'},
  {...standardHeaders,'sec-fetch-site':'cross-site'},
  {...standardHeaders,'sec-fetch-site':'same-site'},
 ]){
  const t=handler();await result(await t.submit(payload,headers),403,'origin_not_allowed');assert.equal(t.sends.length,0);
 }
 // Older browsers may omit Fetch Metadata, but still have the exact POST Origin.
 const t=handler();assert.equal((await t.submit(payload,{'content-type':'application/json',origin})).status,200);
});
test('rejects non-JSON, non-UTF8, malformed MIME and encoded requests without reading/sending',async()=>{
 for(const [mime,encoding] of [['text/plain',''],['application/json; charset=iso-8859-1',''],['application/json; charset="utf-8',''],['application/json','gzip']]){
  const t=handler();await result(await t.submit(payload,{...standardHeaders,'content-type':mime,...(encoding?{'content-encoding':encoding}:{})}),415,'invalid_request');assert.equal(t.sends.length,0);
 }
 const valid=handler();assert.equal((await valid.submit(payload,{...standardHeaders,'content-type':'application/json; charset="utf-8"'})).status,200);
});
test('bounds declared size and actual streamed raw bytes, including missing Content-Length',async()=>{
 const t=handler();
 await result(await t.submit(payload,{...standardHeaders,'content-length':'8193'}),413,'invalid_request');
 await result(await t.submit(payload,{...standardHeaders,'content-length':'NaN'}),400,'invalid_request');
 let cancelled=false,steps=0;
 const stream=new ReadableStream({pull(controller){steps++;controller.enqueue(new Uint8Array(4096));},cancel(){cancelled=true}});
 await result(await t.request(stream,standardHeaders,{duplex:'half'}),413,'invalid_request');
 assert.equal(cancelled,true);assert.ok(steps<10);assert.equal(t.sends.length,0);
});
test('bounded slow body returns 408 without blocking on a streaming sender',async()=>{
 let cancelled=false;
 const stream=new ReadableStream({pull(){return new Promise(()=>{})},cancel(){cancelled=true}});
 const t=handler([],defaultEnv,{setTimeout(fn,ms){return setTimeout(fn,ms===4000?0:ms)}});
 await result(await t.request(stream,standardHeaders,{duplex:'half'}),408,'invalid_request');assert.equal(cancelled,true);assert.equal(t.sends.length,0);
});
test('malformed UTF-8, JSON bytes, top-level shape and unexpected fields do not reach provider',async()=>{
 const t=handler();
 await result(await t.request(new Uint8Array([0xff])),400,'invalid_request');
 await result(await t.request('{'),400,'invalid_request');
 for(const v of [null,[],1,'message',{...payload,unexpected:'field'},{...payload,name:null},{...payload,email:{}},{...payload,subject:null}]){
  await result(await t.submit(v),400,'invalid_request');
 }
 assert.equal(t.sends.length,0);
});
test('rejects oversized values instead of silently truncating; all four fields typed',async()=>{
 const t=handler();
 for(const [field,max] of Object.entries(fields.CONTACT_MAX)){
  const r=await t.submit({...payload,[field]:'x'.repeat(max+1)});
  const p=await result(r,400,'invalid_request');assert.match(p.error,/characters or fewer/);
 }
 assert.equal(t.sends.length,0);
});
test('rejects header controls, malformed Unicode, invalid mailbox forms and unsupported message bytes',async()=>{
 const t=handler();
 for(const bad of [
  {name:'QA\r\nInjected'},{subject:'Hi\nX-Test: yes'},{email:'person@example.invalid\0'},
  {message:'Fictional data\x00 with NUL'},{message:'Invalid surrogate \ud800 ends'},
  {email:'<person@example.invalid>'},{email:'a..b@example.invalid'},{email:'person@example.invalid,other@example.invalid'},
  {email:'person@-bad.example.invalid'},{email:'person@x'},{email:'person@invalid..example'},{name:'  x  '},{message:'short'}
 ])await result(await t.submit({...payload,...bad}),400,'invalid_request');
 assert.equal(t.sends.length,0);
});
test('ordinary valid fields preserved, meaningful whitespace normalized, no automatic public recipient reply',async()=>{
 const t=handler();const r=await t.submit({...payload,email:'  Visitor+job@EXAMPLE.invalid  ',message:'  Line one\nLine two 😀  '});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{success:true});
 assert.equal(t.sends.length,1);assert.equal(t.sends[0].data.to,defaultEnv.CONTACT_TO_EMAIL);
 assert.equal(t.sends[0].data.replyTo,'Visitor+job@example.invalid');
 assert.equal(t.rendered[0].message,'Line one\nLine two 😀');
 assert.match(keys(t)[0],/^portfolio-contact\/v3\/owner\/[a-f0-9]{64}$/);
 assert.equal(r.headers.get('cache-control'),'no-store');
});
test('RFC-style mailto encodes a valid unusual local part as data, never as URI headers or fragment',()=>{
 const unusual='fixture?bcc=other%40example.invalid#@example.invalid';
 assert.equal(fields.contactMailbox(unusual),unusual);
 const uri=new URL(fields.contactReplyMailto(unusual,'Re: original & approved?'));
 assert.equal(decodeURIComponent(uri.pathname),unusual);
 assert.deepEqual([...uri.searchParams.keys()],['subject']);
 assert.equal(uri.searchParams.get('subject'),'Re: original & approved?');assert.equal(uri.hash,'');
 assert.equal(fields.contactReplyMailto('a@example.invalid,other@example.invalid'),null);
 assert.equal(fields.contactReplyMailto('a@example.invalid','subject\r\nBcc: other@example.invalid'),null);
});
test('same normalized owner request produces byte-identical mocked render payload and provider key across independent handlers',async()=>{
 let simulatedDeliveries=0;const providerCache=new Map();
 const mockProvider=({data,options})=>{
  const key=options.idempotencyKey,body=JSON.stringify(data);
  if(providerCache.has(key)){assert.equal(providerCache.get(key),body);return ready}
  providerCache.set(key,body);simulatedDeliveries++;return ready;
 };
 const first=handler([],defaultEnv,{provider:mockProvider}),again=handler([],defaultEnv,{provider:mockProvider});
 await first.submit(payload);await again.submit({...payload,name:' '+payload.name+' ',email:'visitor@EXAMPLE.invalid'});
 assert.equal(keys(first)[0],keys(again)[0]);assert.equal(simulatedDeliveries,1);
 await again.submit({...payload,message:payload.message+' Changed.'});
 assert.notEqual(keys(again)[1],keys(first)[0]);assert.equal(simulatedDeliveries,2);
});
for(const [label,fixture] of Object.entries({missingId:{data:{},error:null},absentReceipt:{data:null,error:null},blankId:{data:{id:'  '},error:null},rejection:{data:null,error:{name:'validation_error',message:'declined'}}}))
 test('no accepted owner receipt: '+label,async()=>{const t=handler([fixture]);await result(await t.submit(),502,'delivery_unconfirmed');assert.equal(t.sends.length,1)});
test('concurrent provider idempotency conflict is unconfirmed, not misreported as delivery',async()=>{
 const t=handler([{data:null,error:{name:'concurrent_idempotent_requests',statusCode:409}}]);
 await result(await t.submit(),409,'delivery_unconfirmed');assert.equal(t.sends.length,1);
});
test('provider timeout is explicitly unconfirmed; subsequent identical retry uses the same key; old in-flight slot retained until settled',async()=>{
 let resolve,call=0;
 const t=handler([],defaultEnv,{
  provider:()=>++call===1?new Promise(r=>{resolve=r}):ready,
  setTimeout(fn,ms){return setTimeout(fn,ms===8000?0:ms)}
 });
 await result(await t.submit(),504,'delivery_unconfirmed');
 const retry=await t.submit();assert.equal(retry.status,200);assert.equal(keys(t)[0],keys(t)[1]);
 resolve(ready);assert.equal(t.sends.length,2);
});
test('unresolved timed-out provider sends consume all three process slots until an actual completion',async()=>{
 const pending=[];let calls=0;
 const t=handler([],defaultEnv,{provider:()=>++calls<=3?new Promise(r=>pending.push(r)):ready,
   setTimeout(fn,ms){return setTimeout(fn,ms===8000?0:ms)}});
 for(let i=0;i<3;i++)await result(await t.submit({...payload,email:'timeout'+i+'@example.invalid'}),504,'delivery_unconfirmed');
 await result(await t.submit({...payload,email:'blocked@example.invalid'}),429,'rate_limited');
 assert.equal(t.sends.length,3);
 pending[0](ready);await new Promise(r=>setImmediate(r));
 assert.equal((await t.submit({...payload,email:'after@example.invalid'})).status,200);
 pending.slice(1).forEach(r=>r(ready));
});
test('in-process per-sender attempt cap includes retries and returns bounded Retry-After',async()=>{
 const t=handler();for(let i=0;i<5;i++)assert.equal((await t.submit()).status,200);
 const limited=await t.submit({...payload,email:'VISITOR@example.invalid'});await result(limited,429,'rate_limited');
 assert.ok(Number(limited.headers.get('retry-after'))>=1);assert.ok(Number(limited.headers.get('retry-after'))<=900);
 assert.equal(t.sends.length,5);
});
test('bounded global attempt window cannot be bypassed by rotating email or spoofed forwarding headers',async()=>{
 const t=handler();for(let i=0;i<20;i++)assert.equal((await t.submit({...payload,email:'v'+i+'@example.invalid'},{...standardHeaders,'x-forwarded-for':'fixture-'+i})).status,200);
 await result(await t.submit({...payload,email:'new@example.invalid'}),429,'rate_limited');
 assert.equal(t.sends.length,20);
});
test('process limiter permits later admissions when its local 15-minute window expires',async()=>{
 let millis=1;class Clock extends Date{static now(){return millis}}
 const t=handler([],defaultEnv,{clock:Clock});
 for(let i=0;i<5;i++)assert.equal((await t.submit()).status,200);
 await result(await t.submit(),429,'rate_limited');
 millis+=15*60000+1;assert.equal((await t.submit()).status,200);
});
test('provider concurrency cap and release preserve capacity during real unresolved mocked operations',async()=>{
 const pending=[];let signal;const entered=new Promise(r=>{signal=r});
 const t=handler([],defaultEnv,{provider:()=>new Promise(r=>{pending.push(r);if(pending.length===3)signal()})});
 const requests=[0,1,2].map(i=>t.submit({...payload,email:'c'+i+'@example.invalid'}));
 await entered;
 await result(await t.submit({...payload,email:'next@example.invalid'}),429,'rate_limited');
 pending.forEach(r=>r(ready));for(const p of requests)assert.equal((await p).status,200);
 assert.equal(t.sends.length,3);
});
test('optional acknowledgement is explicitly allowlisted fixed text only, never an arbitrary visitor relay',async()=>{
 const env={...defaultEnv,CONTACT_ENABLE_KNOWN_REPLY:'1',CONTACT_KNOWN_REPLY_TO:'known@example.invalid'};
 const t=handler([],env);
 assert.equal((await t.submit()).status,200);assert.equal(t.sends.length,1);
 const known={...payload,email:'KNOWN@example.invalid',message:'Fictional text must not be echoed to the inbox.'};
 assert.equal((await t.submit(known)).status,200);assert.equal(t.sends.length,3);
 const ack=t.sends[2];assert.equal(ack.data.to,'known@example.invalid');assert.equal(ack.data.replyTo,'owner@example.invalid');
 assert.equal(ack.data.html,undefined);assert.ok(!ack.data.text.includes(known.message));
 assert.match(ack.options.idempotencyKey,/^portfolio-contact\/v3\/known-reply\//);
 await t.submit({...known,subject:'Another original enquiry'});
 assert.equal(keys(t)[4],ack.options.idempotencyKey);
 const invalid=handler([],{...env,CONTACT_KNOWN_REPLY_TO:'known@example.invalid,invalid'});
 await invalid.submit(known);assert.equal(invalid.sends.length,1);
});
test('owner receipt accepted even when optional authorized inbox acknowledgement fails',async()=>{
 const t=handler([ready,new Error('fixture offline')],{...defaultEnv,CONTACT_ENABLE_KNOWN_REPLY:'1',CONTACT_KNOWN_REPLY_TO:'visitor@example.invalid'});
 const r=await t.submit();assert.equal(r.status,200);assert.deepEqual(await r.json(),{success:true});assert.equal(t.sends.length,2);
});

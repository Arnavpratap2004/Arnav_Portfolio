// Timer/storage policy only. These doubles do not execute any portfolio cycle
// or simulate successful in-page interactions. Browser receipts are separate.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./session-audit.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
const KEY='original-portfolio-mobile-continuity-v1',START=1700000000000,WINDOW=7200000;
function make(initial=null,hidden=false){
 let current=START,id=0,changes=[], timers=new Map(), stores=new Map(), documentEvents={};
 if(initial)stores.set(KEY,JSON.stringify(initial));
 const elements=Object.fromEntries(['portfolio','status','totals','receipts','start','pause','resume','stop','download','duration'].map(k=>[k,{textContent:'',disabled:false,addEventListener(){}}]));
 elements.portfolio.setAttribute=(k,v)=>changes.push([k,v]);
 elements.portfolio.getAttribute=()=> 'about:blank';
 const document={hidden,getElementById:k=>elements[k],addEventListener:(k,v)=>documentEvents[k]=v};
 class Clock extends Date{static now(){return current}}
 vm.runInNewContext(script,{document,Date:Clock,sessionStorage:{getItem:k=>stores.get(k)||null,setItem:(k,v)=>stores.set(k,v)},location:{origin:'http://127.0.0.1'},setTimeout:(f,ms)=>{timers.set(++id,{f,ms});return id},clearTimeout:k=>timers.delete(k),console});
 const read=()=>JSON.parse(stores.get(KEY)||'null');
 const press=k=>elements[k].onclick();
 const advance=value=>{current=value;for(const [key,t]of [...timers])if(t.ms>=WINDOW){timers.delete(key);t.f();}};
 return {elements,document,documentEvents,timers,changes,read,press,advance};
}
test('single frame is initially blank and has no form/pop-up capability; startup is inert',()=>{
 assert.equal([...html.matchAll(/<iframe\b/g)].length,1);
 const tag=html.match(/<iframe[^>]+>/s)[0];assert.match(tag,/src="about:blank"/);
 assert.match(tag,/width="390" height="844"/);assert.match(tag,/sandbox="allow-scripts allow-same-origin"/);
 assert.doesNotMatch(tag,/allow-(?:forms|popups|top-navigation|downloads)/);
 const x=make();assert.equal(x.timers.size,0);assert.deepEqual(x.changes,[]);assert.equal(x.read(),null);
 assert.equal(x.elements.resume.disabled,true);assert.equal(x.elements.start.disabled,false);
});
test('Start schedules an immediate first cycle and an independent two-hour cutoff without auto-loading before the task executes',()=>{
 const x=make();x.press('start');const state=x.read().run;
 assert.equal(state.phase,'running');assert.equal(state.deadline-state.started,WINDOW);assert.equal(state.nextDue,state.started);
 assert.deepEqual([...x.timers.values()].map(t=>t.ms).sort((a,b)=>a-b),[0,WINDOW]);assert.deepEqual(x.changes,[]);
});
test('Pause cancels only the next cycle; Resume does not extend the wall deadline; Stop cancels all future timers',()=>{
 const x=make();x.press('start');const deadline=x.read().run.deadline;
 x.press('pause');assert.equal(x.read().run.phase,'paused');assert.equal(x.timers.size,1);
 x.press('resume');assert.equal(x.read().run.phase,'running');assert.equal(x.read().run.deadline,deadline);assert.equal(x.timers.size,2);
 x.press('stop');assert.equal(x.read().run.phase,'stopped');assert.equal(x.timers.size,0);assert.deepEqual(x.changes,[]);
});
test('hidden startup does not run fake geometry checks or load the portfolio until visibility returns',()=>{
 const x=make(null,true);x.press('start');assert.equal(x.read().run.phase,'running');
 assert.ok([...x.timers.values()].every(t=>t.ms>0));assert.deepEqual(x.changes,[]);
 x.document.hidden=false;x.documentEvents.visibilitychange();
 assert.ok([...x.timers.values()].some(t=>t.ms===0));assert.deepEqual(x.changes,[]);
});
test('refresh caps receipts at 36, counts interrupted work honestly, and never automatically resumes a loaded frame',()=>{
 const rows=Array.from({length:36},(_,i)=>({runId:'previous',cycle:i+1,started:new Date(START).toISOString(),ended:new Date(START).toISOString(),result:'PASS',steps:[],findings:[]}));
 const x=make({version:1,epochs:8,receipts:rows,run:{id:'previous',started:START,deadline:START+WINDOW,nextDue:START+300000,phase:'running',cycle:37,pending:{cycle:37,started:new Date(START).toISOString(),epoch:'document-8'}}});
 const state=x.read();assert.equal(state.run.phase,'paused');assert.equal(state.run.pending,null);assert.equal(state.receipts.length,36);
 assert.equal(state.receipts.at(-1).result,'INTERRUPTED');assert.equal(state.receipts.at(-1).cycle,37);assert.deepEqual(x.changes,[]);
 assert.equal(x.elements.resume.disabled,false);assert.equal(x.timers.size,1);
});
test('the deadline ends a paused session and cannot be extended by Resume',()=>{
 const x=make();x.press('start');x.press('pause');x.advance(START+WINDOW);
 assert.equal(x.read().run.phase,'completed');assert.equal(x.timers.size,0);
 x.press('resume');assert.equal(x.read().run.phase,'completed');assert.deepEqual(x.changes,[]);
});

test('recorded epoch marker uses only local immutable assets, even after scripts are removed',()=>{
 const source=script.slice(script.indexOf('function bundleMarkers('),script.indexOf('function attachDocument('));
 const f=vm.runInNewContext('('+source.trim()+')');
 const rows=xs=>xs.map(v=>({getAttribute:()=>v}));
 const d={querySelectorAll:key=>key==='script[src]'?rows(['/_next/static/chunks/runtime-ab.js','/_next/static/chunks/app/layout-abc123.js','https://other.example/collect?token=secret']):rows(['/_next/static/css/abe12.css','/_next/static/css/abe12.css','/unrelated?key=not-recorded'])};
 assert.deepEqual([...f(d)],['/_next/static/chunks/app/layout-abc123.js','/_next/static/css/abe12.css']);
 assert.deepEqual([...f({querySelectorAll:key=>key==='script[src]'?[]:rows(['/_next/static/css/012ab.css'])})],['/_next/static/css/012ab.css']);
 assert.deepEqual([...f(null)],[]);
});

test('explicit 8-hour cadence preserves bounded receipt capacity and does not auto-load or extend its deadline',()=>{
 const x=make();x.elements.duration.value='8';x.press('start');const run=x.read().run;
 assert.equal(run.deadline-run.started,8*60*60*1000);assert.equal(run.intervalMs,15*60*1000);assert.deepEqual(x.changes,[]);
 x.press('pause');x.press('resume');assert.equal(x.read().run.deadline,run.deadline);x.press('stop');assert.equal(x.timers.size,0);
});
test('invalid duration is constrained to the truthful default two-hour window',()=>{
 const x=make();x.elements.duration.value='10000000';x.press('start');assert.equal(x.read().run.deadline-x.read().run.started,WINDOW);x.press('stop');
});

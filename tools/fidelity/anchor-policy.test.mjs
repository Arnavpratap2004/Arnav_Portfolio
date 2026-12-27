// Isolated policies for the actual in-page harness. No real browser interaction
// or visual success is inferred from these deterministic synthetic samples.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./session-audit.html',import.meta.url),'utf8');
const policy=html.slice(html.indexOf('function anchorArrived('),html.indexOf('function printedAnchor('));
const settle=html.slice(html.indexOf('async function settle('),html.indexOf('function immediateScroll('));
const accepts=vm.runInNewContext('('+policy+')');
const valid={hash:'#contact',headingPresent:true,headingVisible:true,section:{top:12,bottom:1335},viewport:844};
test('strict navigation needs correct real hash, heading visibility, and unchanged upper/lower wrapper thresholds',()=>{
  assert.equal(accepts(valid,'#contact'),true);
  for(const override of [{hash:'#projects'},{headingPresent:false},{headingVisible:false},{section:null},
   {section:{top:203,bottom:1300}},{section:{top:0,bottom:295}}]){
    assert.equal(accepts({...valid,...override},'#contact'),false,JSON.stringify(override));
  }
});
async function runSettle(timeline,limit=4000,maxMs=3500){
  let now=0;
  const ctx={now:()=>now,guard:(_,limit)=>{if(now>=limit)throw Error('cutoff')},sleep:async ms=>{now+=ms},
   verifyDocument:()=>{const {y,height,scrolling}=timeline(now);return {w:{scrollY:y},d:{documentElement:{scrollHeight:height,classList:{contains:k=>k==='lenis-scrolling'&&scrolling}}}}}};
  const f=vm.runInNewContext('('+settle+')',ctx);
  await f(null,limit,maxMs);
  return now;
}
test('settle waits beyond Lenis dimension debounce even when stationary',async()=>{
 const at=await runSettle(()=>({y:400,height:9000,scrolling:false}));
 assert.equal(at,540);
});
test('a late document resize and scrolling restart reset full quiet period',async()=>{
 const at=await runSettle(t=>({y:t<225?900:910,height:t<630?8100:8300,scrolling:t<225||t>=450&&t<630}));
 assert.equal(at,1170);
});
test('stationary Lenis in progress never becomes a successful settle',async()=>{
 await assert.rejects(runSettle(()=>({y:600,height:8300,scrolling:true}),3000,1000),/Viewport and document height did not settle/);
});
test('navigation does not manufacture arrival using hash mutation or scroll, and first failed attempt remains a finding',()=>{
 const fn=html.slice(html.indexOf('async function visit('),html.indexOf('async function skillCheck('));
 assert.match(fn,/anchor.focus\(\{preventScroll:true\}\)/);
 assert.match(fn,/anchor.click\(\)/);
 assert.doesNotMatch(fn,/history\.|scrollTo\(|scrollIntoView|location\.hash\s*=/);
 assert.match(fn,/findings.push\('First navigation attempt/);
 assert.match(fn,/pre-park=/);
 assert.match(fn,/Reactivation .*also failed/);
});

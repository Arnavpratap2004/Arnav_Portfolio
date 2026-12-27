// Receipt fixture policies only, not a substitute for real mobile browser QA.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./mobile-orbit-audit.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
test('local mobile receipt fixture parses and does not load the portfolio until intentionally invoked',()=>{
 assert.doesNotThrow(()=>new vm.Script(script));
 const frame=html.match(/<iframe[^>]+>/)?.[0];
 assert.match(frame,/src="about:blank"/);
 assert.match(frame,/sandbox="allow-scripts allow-same-origin"/);
 assert.doesNotMatch(frame,/allow-(?:forms|popups|top-navigation|downloads)/);
 assert.match(html,/noindex,nofollow/);
});
test('all three exact phone sizes and six original project names remain enumerated',()=>{
 assert.match(script,/sizes=\[\[320,740\],\[390,844\],\[430,932\]\]/);
 for(const title of ['CAD-RAG Framework','Real-time Auction Platform','Mess Feedback System','Smart Study Material Organizer','StockSense — Inventory Management','Homelia — E-Commerce Platform'])assert.ok(script.includes(title),title);
});
test('fixture exercises actual selector and arrow controls and both cyclic boundaries',()=>{
 assert.match(script,/for\(const i of \[0,2,5,0\]\)await select/);
 assert.match(script,/\['Previous project',5\],\['Next project',0\]/);
 assert.match(script,/aria-current/);
 assert.match(script,/button\.click\(\)/);
 assert.match(script,/Math\.abs\(e\.scrollY-before\.scrollY\)<=8/);
 assert.match(script,/e\.tabOwners\.length===1/);
});
test('native continuation and flat archive use original app controls, not direct Contact jumps',()=>{
 const continuation=script.slice(script.indexOf('async function continueToContact('),script.indexOf('async function runMatrix('));
 assert.match(continuation,/w\.scrollBy\(/);
 assert.doesNotMatch(continuation,/scrollAt\(.*contact|history\.|location\.hash\s*=/i);
 assert.match(script,/View as list/);
 assert.match(script,/dialog\[open\]/);
 assert.match(script,/d\.activeElement===opener/);
 assert.match(script,/Guard blocked contact form control/);
});
test('trusted gesture evidence is explicit; no synthetic touch, pointer, wheel or key event is dispatched',()=>{
 assert.match(script,/if\(!e\.isTrusted/);
 assert.match(script,/Math\.abs\(dx\)>=45&&Math\.abs\(dx\)>Math\.abs\(dy\)\*1\.35/);
 assert.match(script,/trustedTouchSwipeConfirmed/);
 assert.doesNotMatch(script,/new (?:TouchEvent|PointerEvent|WheelEvent|KeyboardEvent)\(/);
 assert.doesNotMatch(script,/\.dispatchEvent\(/);
 assert.match(script,/No verified trusted touch swipe/);
});

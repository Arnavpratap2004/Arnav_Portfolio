import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./mobile-scroll-audit.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
test('mobile scroll test harness parses, loads no site until explicitly invoked, and guards forms and external links',()=>{
 assert.doesNotThrow(()=>new vm.Script(script));assert.match(html,/src="about:blank"/);assert.match(html,/sandbox="allow-scripts allow-same-origin"/);assert.match(script,/event\.preventDefault\(\)/);
});
test('phone receipt covers all six source cards, reverse direction, sticky geometry and native exit',()=>{
 assert.match(script,/\[320,740\],\[390,844\],\[430,932\]/);assert.match(script,/\[0,1,2,3,4,5,3,1,0\]/);assert.match(script,/w\.scrollBy/);assert.match(script,/Math\.abs\(x\.stage\.top\)<2/);assert.match(script,/manualButtons===0/);
 assert.doesNotMatch(script,/new (?:TouchEvent|PointerEvent|WheelEvent|KeyboardEvent)\(/);
});

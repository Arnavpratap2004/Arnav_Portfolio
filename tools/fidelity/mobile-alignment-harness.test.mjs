import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const get=name=>readFileSync(new URL('./'+name,import.meta.url),'utf8');
for(const file of ['mobile-detail-audit.html','mobile-contact-layout-audit.html']){
 const text=get(file);const script=text.split('<script>')[1].split('</script>')[0];
 test(file+' is executable, isolated and only opens deliberate local test content',()=>{assert.doesNotThrow(()=>new vm.Script(script));assert.match(text,/sandbox="allow-scripts allow-same-origin"/);assert.doesNotMatch(script,/https?:\/\/|requestSubmit\(/)});
}
test('phone QA includes the requested real sizes and actual ink/rotated hero/skill checks',()=>{const s=get('mobile-detail-audit.html');assert.match(s,/\[320,740\],\[360,800\],\[375,812\],\[390,844\],\[430,932\]/);assert.match(s,/\[568,320\],\[844,390\]/);assert.match(s,/selectNodeContents/);assert.match(s,/Incomplete skill row not centered/);assert.match(s,/Rotated phone primary actions\/portrait/);});
test('Contact QA must use the separately labelled synthetic clipboard; never call a real clipboard or submit function',()=>{const s=get('mobile-contact-layout-audit.html');assert.match(s,/policy-contact-layout\.html/);assert.match(s,/__contactLayoutQA/);assert.match(s,/resized populated draft/);assert.match(s,/beforeFocus\.inert/);assert.doesNotMatch(s,/navigator\.clipboard|\.submit\(/);});

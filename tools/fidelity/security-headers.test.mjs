import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../next.config.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
function config(preview){const exports={};vm.runInNewContext(js,{exports,process:{env:{NEXT_PUBLIC_PORTFOLIO_PREVIEW:preview?'1':'0'}},require:id=>id==='@next/bundle-analyzer'?{__esModule:true,default:()=>value=>value}:null});return exports.default}
test('normal Next runtime applies a narrow security policy without changing WebGL scripts or the contact API',async()=>{
 const c=config(false),rows=await c.headers();assert.equal(rows.length,1);assert.equal(rows[0].source,'/:path*');
 const h=Object.fromEntries(rows[0].headers.map(x=>[x.key,x.value]));
 assert.equal(h['X-Content-Type-Options'],'nosniff');assert.equal(h['X-Frame-Options'],'SAMEORIGIN');
 assert.equal(h['Referrer-Policy'],'strict-origin-when-cross-origin');assert.match(h['Permissions-Policy'],/camera=\(\), microphone=\(\), geolocation=\(\)/);
 assert.match(h['Content-Security-Policy'],/base-uri 'self'; object-src 'none'; frame-ancestors 'self'/);
 assert.doesNotMatch(h['Content-Security-Policy'],/script-src|default-src/);assert.equal(c.poweredByHeader,false);
});
test('private static review retains its owner-only host embedding policy and does not issue unsupported export headers',()=>{
 const c=config(true);assert.equal(c.headers,undefined);assert.equal(c.poweredByHeader,false);
});

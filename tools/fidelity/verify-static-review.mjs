// Run after build:review. Byte-check the original art, decoded portrait pixels and
// server-side privacy properties rather than assuming the bundle is representative.
import assert from 'node:assert/strict';
import {readFile,readdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import sharp from 'sharp';
import {portraitWidths} from './prepare-static-portrait.mjs';
const dir=process.argv[2]&&resolve(process.argv[2]);if(!dir)throw Error('Pass a completed static review export.');
sharp.concurrency(1);
const html=await readFile(join(dir,'index.html'),'utf8');
const canonical=JSON.parse(await readFile(new URL('./identity-assets.json',import.meta.url)));
const file=path=>join(dir,path);
for(const [name,digest] of Object.entries(canonical)){
 const bytes=await readFile(file(name.replace(/^public\//,'')));assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,name);
}
const roots=await readdir(dir);for(const forbidden of ['api','.env','.git','.openai','node_modules','__portfolio-qa__','.local-portfolio-qa-only','capture-download.html'])assert.ok(!roots.includes(forbidden),forbidden);for(const name of roots)assert.ok(!/^(?:policy-.*|.*-audit)\.html$/.test(name),'QA fixture present in deployment candidate: '+name);
assert.match(await readFile(file('robots.txt'),'utf8'),/Disallow:\s*\//);
assert.match(html,/noindex/);assert.match(html,/Portfolio loading help/);assert.match(html,/Portrait of Arnav Pratap/);
const photo=file('hero-portrait-arnav.png'),sizes=[];
for(const w of portraitWidths){
 const path=file('portrait-sizes/arnav-'+w+'.webp');
 const expected=await sharp(photo).resize({width:w,withoutEnlargement:true}).ensureAlpha().raw().toBuffer();
 const actual=await sharp(path).ensureAlpha().raw().toBuffer();
 assert.equal(actual.length,expected.length);let different=0;
 for(let i=0;i<expected.length;i+=4){if(expected[i+3]!==actual[i+3]||(expected[i+3]&&(expected[i]!==actual[i]||expected[i+1]!==actual[i+1]||expected[i+2]!==actual[i+2])))different++}
 assert.equal(different,0,'Visible or alpha pixels differ from the source at width '+w);assert.match(html,new RegExp('/portrait-sizes/arnav-'+w));sizes.push({width:w,bytes:(await stat(path)).size});
}
console.log(JSON.stringify({result:'passed',originalAssetCount:Object.keys(canonical).length,originalPortraitBytes:(await stat(photo)).size,losslessStaticSizes:sizes,visibleRgbaDifferences:0,noIndex:true,noServerOrTestRoutes:true},null,2));

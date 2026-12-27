// Creates an isolated local test copy of an already-completed private review.
// The test-only early script witnesses or simulates browser policy. Never use
// the resulting directory as a deployable artifact. No external service calls.
import {readFile,writeFile,cp,stat,readdir} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
const [sourceArg,targetArg]=process.argv.slice(2),source=sourceArg&&resolve(sourceArg),target=targetArg&&resolve(targetArg);
if(!source||!target||!relative(source,target)||(!relative(source,target).startsWith('..')&&!isAbsolute(relative(source,target))))throw Error('Supply a completed review and a new separate QA directory');
try{await stat(target);throw Error('Choose a new target directory')}catch(e){if(e.code!=='ENOENT')throw e}
const html=await readFile(join(source,'index.html'),'utf8');
if(!html.includes('noindex')||!html.includes('hero-portrait-arnav.png'))throw Error('Source must be a private original-design static review');
const dir=fileURLToPath(new URL('./',import.meta.url));
await cp(source,target,{recursive:true,errorOnExist:true,force:false});
for(const file of ['policy-audit.html','finishing-audit.html','mobile-scroll-audit.html','session-audit.html','viewport-audit.html','interaction-audit.html','navigation-audit.html','cold-anchor-audit.html','accessibility-audit.html','startup-fallback-audit.html','profile-audit.html','project-failure-audit.html','mobile-detail-audit.html','mobile-contact-layout-audit.html'])await cp(join(dir,file),join(target,file));
for(const mode of ['normal','reduce','saver','webgl-blocked','no-io','no-ro','io-constructor-failure','io-observe-failure','ro-constructor-failure','ro-observe-failure','dynamic','locked-io','profile']){
 const code=`(()=>{const mode=${JSON.stringify(mode)},qa=window.__portfolioPolicyQA={mode,contexts:{webgl:0,canvas2d:0},errors:[],events:[]};
 window.addEventListener('error',e=>{if(qa.errors.length<12)qa.errors.push({kind:e.message?'runtime':'resource',detail:String(e.message||e.target?.getAttribute?.('src')||e.target?.tagName||'').slice(0,240),stack:String(e.error?.stack||'').slice(0,1400)})},true);
 window.addEventListener('unhandledrejection',e=>{if(qa.errors.length<12)qa.errors.push({kind:'promise',detail:String(e.reason?.message||e.reason).slice(0,240)})});
 if(mode==='profile'){const original=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);qa.raf={requested:0,executed:0,cancelled:0};window.requestAnimationFrame=callback=>{qa.raf.requested++;return original(time=>{qa.raf.executed++;callback(time)})};window.cancelAnimationFrame=id=>{qa.raf.cancelled++;return cancel(id)}};
 const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(/^webgl|experimental-webgl$/i.test(type)){qa.contexts.webgl++;if(mode==='webgl-blocked')return null}else if(type==='2d')qa.contexts.canvas2d++;return get.call(this,type,...args)};
 if(mode==='reduce'||mode==='dynamic'){const real=window.matchMedia.bind(window),queries=[];qa.reduced=mode==='reduce';qa.setReduced=value=>{qa.reduced=!!value;for(const fake of queries){const next=fake.media.includes('no-preference')?!qa.reduced:qa.reduced;if(fake.matches!==next){fake.matches=next;const event=new Event('change');Object.defineProperty(event,'matches',{value:next});Object.defineProperty(event,'media',{value:fake.media});fake.dispatchEvent(event);fake.onchange?.(event)}}};window.matchMedia=query=>{if(!/prefers-reduced-motion/.test(query))return real(query);const fake=new EventTarget;Object.assign(fake,{matches:query.includes('no-preference')?!qa.reduced:qa.reduced,media:query,onchange:null,addListener:fn=>fake.addEventListener('change',fn),removeListener:fn=>fake.removeEventListener('change',fn)});queries.push(fake);return fake}};
 if(mode==='saver'||mode==='dynamic'){const c=Object.assign(new EventTarget,{saveData:mode==='saver',effectiveType:mode==='saver'?'2g':'4g',downlink:mode==='saver' ? 0.15 : 10,rtt:mode==='saver'?900:25});qa.setSaver=value=>{Object.assign(c,{saveData:!!value,effectiveType:value?'2g':'4g'});c.dispatchEvent(new Event('change'))};Object.defineProperty(navigator,'connection',{configurable:true,get:()=>c})}
 if(mode==='no-io')Object.defineProperty(window,'IntersectionObserver',{configurable:true,value:undefined});
 if(mode==='no-ro')Object.defineProperty(window,'ResizeObserver',{configurable:true,value:undefined});
 if(mode==='io-constructor-failure')window.IntersectionObserver=class{constructor(){throw Error('QA: simulated IO constructor failure')}};
 if(mode==='locked-io')Object.defineProperty(window,'IntersectionObserver',{value:class{constructor(){throw Error('QA: locked disabled IO')}},writable:false,configurable:false});
 if(mode==='ro-constructor-failure')window.ResizeObserver=class{constructor(){throw Error('QA: simulated RO constructor failure')}};
 if(mode==='io-observe-failure')window.IntersectionObserver=class extends window.IntersectionObserver{observe(){throw Error('QA: simulated IO observe failure')}};
 if(mode==='ro-observe-failure')window.ResizeObserver=class extends window.ResizeObserver{observe(){throw Error('QA: simulated RO observe failure')}};
 document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();qa.events.push('Blocked form submit')},true);
 document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(a&&!(a.getAttribute('href')||'').startsWith('#')){e.preventDefault();e.stopImmediatePropagation();qa.events.push('Blocked outbound link')}},true);
})()`;
 const fixture=html.replace('<head>','<head><script>'+code+'</script>');if(fixture===html)throw Error('Could not insert local policy fixture before app bootstrap');await writeFile(join(target,'policy-'+mode+'.html'),fixture);
}
// A separate QA-only browser fixture redirects just the actual authored
// project dynamic chunk to a deliberately absent local path, then permits
// its genuine URL after the harness explicitly restores availability.
const chunkDir=join(source,'_next','static','chunks'),projectChunks=[];
for(const f of await readdir(chunkDir))if(f.endsWith('.js')&&(await readFile(join(chunkDir,f),'utf8')).includes('CAD-RAG Framework'))projectChunks.push('/_next/static/chunks/'+f);
if(projectChunks.length!==1)throw Error('Expected exactly one lazy project chunk for targeted failure QA, observed '+JSON.stringify(projectChunks));
const projectFault=`(()=>{const target=${JSON.stringify(projectChunks[0])},state=window.__portfolioProjectFault={target,blocked:0,restored:sessionStorage.getItem('original-qa-project-resource-restore')==='yes'};if(state.restored)return;const proto=HTMLScriptElement.prototype,src=Object.getOwnPropertyDescriptor(proto,'src'),attr=proto.setAttribute;const redirected=value=>{try{if(new URL(String(value),location.href).pathname===target){state.blocked++;return '/policy-deliberately-missing-project-resource.js'}}catch{}return value};if(src?.set&&src.configurable)Object.defineProperty(proto,'src',{...src,set:function(value){return src.set.call(this,redirected(value))}});proto.setAttribute=function(name,value){return attr.call(this,name,String(name).toLowerCase()==='src'?redirected(value):value)}})()`;
await writeFile(join(target,'policy-project-resource-failure.html'),html.replace('<head>','<head><script>'+projectFault+'</script>'));
// Safe local contact alignment: simulated clipboard records only a local count.
const contactFixture = `(()=>{const state=window.__contactLayoutQA={mock:true,writes:0};Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{if(value!=='arnavpratap2003@gmail.com')throw Error('Unexpected synthetic clipboard value');state.writes++}}});document.execCommand=()=>false;document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation()},true);document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(a&&!(a.getAttribute('href')||'').startsWith('#')){e.preventDefault();e.stopImmediatePropagation()}},true)})()`;
await writeFile(join(target,'policy-contact-layout.html'),html.replace('<head>','<head><script>'+contactFixture+'</script>'));
const noScripts=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');if(noScripts===html||/<script\b/i.test(noScripts))throw Error('Could not make script-blocked QA copy');await writeFile(join(target,'policy-no-scripts.html'),noScripts);
await writeFile(join(target,'.local-portfolio-qa-only'),'This directory contains fault injection. Never package or deploy it.\n');
console.log('Local policy QA copy (do not deploy): '+target);

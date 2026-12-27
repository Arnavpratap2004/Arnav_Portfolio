// Local, read-only QA for a completed build:review. Not part of the deployed site.
// Use --diagnostics only on your own machine: enables intentional project-chunk
// unavailability and script-blocking via the QA frame controls; no provider calls.
import {createServer} from 'node:http';
import {readFile,readdir,realpath,stat} from 'node:fs/promises';
import {basename,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const argv=process.argv.slice(2),value=(key,fallback)=>{const i=argv.indexOf(key);return i<0?fallback:argv[i+1]};
const base=await realpath(value('--directory','out')),port=Number(value('--port','4173')),host=value('--host','127.0.0.1'),diag=argv.includes('--diagnostics');
if(!['127.0.0.1','::1','localhost'].includes(host))throw Error('Use a loopback host for local QA.');
if(!Number.isInteger(port)||port<=0||port>65535)throw Error('Invalid port.');
const qa=fileURLToPath(new URL('./',import.meta.url)),testFiles=new Map([['/layout','viewport-audit.html'],['/failure','failure-audit.html'],['/interactions','interaction-audit.html'],['/navigation','navigation-audit.html'],['/cold-anchor','cold-anchor-audit.html'],['/session','session-audit.html']]);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.woff2':'font/woff2','.ico':'image/x-icon','.svg':'image/svg+xml','.avif':'image/avif','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.mp4':'video/mp4','.pdf':'application/pdf','.txt':'text/plain','.json':'application/json'};
const chunks=join(base,'_next/static/chunks');const broken=new Set();
if(diag){for(const f of await readdir(chunks)){if(f.endsWith('.js')&&(await readFile(join(chunks,f),'utf8')).includes('CAD-RAG Framework'))broken.add('/_next/static/chunks/'+f);}}
createServer(async(q,r)=>{try{
 const path=decodeURIComponent(new URL(q.url,'http://localhost').pathname);
 if(!['GET','HEAD'].includes(q.method)||path.startsWith('/api/')){r.writeHead(405);return r.end('Read-only review');}
 const mode=diag&&q.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('original_static_qa='))?.split('=')[1];
 if(mode==='projects'&&broken.has(path)){r.writeHead(503,{'cache-control':'no-store'});return r.end('Local test: project chunk unavailable');}
 let target;
 if(diag&&path.startsWith('/__portfolio-qa__/')){const fixture=testFiles.get(path.slice('/__portfolio-qa__'.length));if(!fixture)throw Error('unknown fixture');target=join(qa,fixture);}
 else{
  const file=resolve(base,'.'+path);if(file!==base&&!file.startsWith(base+sep))throw Error('outside');
  const info=await stat(file);target=await realpath(info.isDirectory()?join(file,'index.html'):file);
  if(!target.startsWith(base+sep)||basename(target).startsWith('.'))throw Error('unavailable');
 }
 if(mode==='blocked'&&!path.startsWith('/__portfolio-qa__/'))r.setHeader('Content-Security-Policy',"script-src 'none'; object-src 'none'; base-uri 'self'");
 const b=await readFile(target);r.setHeader('Cache-Control','no-store');r.setHeader('X-Content-Type-Options','nosniff');r.setHeader('X-Robots-Tag','noindex');r.setHeader('Content-Type',mime[extname(target)]||'application/octet-stream');r.setHeader('Content-Length',b.length);r.end(q.method==='HEAD'?undefined:b);
 }catch{r.writeHead(404);r.end('Not found');}
}).listen(port,host,()=>console.log('Original portfolio QA: http://'+host+':'+port+(diag?' · local diagnostics enabled':'')));

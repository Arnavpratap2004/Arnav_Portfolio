// Exports the ORIGINAL design to a new private-review directory; does not alter a working checkout or its server routes.
import {generateStaticPortrait} from './prepare-static-portrait.mjs';
import {mkdtemp,cp,symlink,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {spawn} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url)),dest=process.argv[2]&&resolve(process.argv[2]);if(!dest)throw Error('Pass an unused destination directory.');
try{await stat(dest);throw Error('Choose a new output directory.');}catch(e){if(e.code!=='ENOENT')throw e}
const staging=await mkdtemp(join(tmpdir(),'arnav-original-review-'));
try{
 for(const p of ['app','components','lib','public','package.json','tsconfig.json','postcss.config.mjs','tailwind.config.ts','next.config.ts']){
  await cp(join(root,p),join(staging,p),{recursive:true,filter:f=>!f.startsWith(join(root,'app/api'))&&!f.includes('__portfolio-qa__')});}
 const variants=await generateStaticPortrait(join(staging,'public'));console.log('Static original portrait variants: '+JSON.stringify(variants));
 await writeFile(join(staging,'public/robots.txt'),'User-agent: *\nDisallow: /\n');
 const n=join(staging,'next.config.ts');let config=await readFile(n,'utf8');
 config=config.replace('const nextConfig: NextConfig = {','const nextConfig: NextConfig = {\n  output: "export",').replace('  images: {','  images: {\n    unoptimized: true,');await writeFile(n,config);
 await symlink(join(root,'node_modules'),join(staging,'node_modules'),process.platform==='win32'?'junction':'dir');
 const proc=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'build','--webpack'],{cwd:staging,env:{...process.env,RESEND_API_KEY:'',NEXT_PUBLIC_PORTFOLIO_PREVIEW:'1',NEXT_PUBLIC_PORTFOLIO_REVIEW_ASSETS:'1',NEXT_TELEMETRY_DISABLED:'1',UV_THREADPOOL_SIZE:'2'},stdio:'inherit'});
 const code=await new Promise((res,rej)=>{proc.on('error',rej);proc.on('exit',res)});
 if(code!==0)throw Error('Original-design static build failed');
 const h=await readFile(join(staging,'out/index.html'),'utf8');
 if(!h.includes('noindex')||!h.includes('/hero-portrait-arnav.png')||h.includes('Optical Studio'))throw Error('Private preview or original portrait identity not preserved.');
 await cp(join(staging,'out'),dest,{recursive:true,errorOnExist:true,force:false});
 console.log('Original-design private review: '+dest);
}finally{await rm(staging,{recursive:true,force:true})}

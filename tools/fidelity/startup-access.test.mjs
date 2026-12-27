import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const layout=readFileSync(new URL('../../app/layout.tsx',import.meta.url),'utf8');const css=readFileSync(new URL('../../app/globals.css',import.meta.url),'utf8');
test('script/CSP blockers see direct HTML links by default, without depending on an animation',()=>{assert.match(css,/\.portfolio-startup-help\s*{[^}]*visibility:\s*visible/s);assert.doesNotMatch(css,/original-slow-help/);assert.match(layout,/className="portfolio-startup-help"[\s\S]*href="\/Arnav_Resume.pdf"[\s\S]*href="https:\/\/github.com\/Arnavpratap2004"[\s\S]*href="mailto:arnavpratap2003@gmail.com"/)});
test('normal boot temporarily conceals help, and a stalled bundle leaves a bounded escape without a refresh',()=>{let now=new Set(),tasks=[];const src=JSON.parse(layout.match(/const startupGuard = ("[^"\n]+")/)[1]);vm.runInNewContext(src,{document:{documentElement:{setAttribute:k=>now.add(k),removeAttribute:k=>now.delete(k)}},setTimeout:(cb,ms)=>tasks.push({cb,ms})});assert.ok(now.has('data-portfolio-starting'));assert.equal(tasks.length,1);assert.equal(tasks[0].ms,8000);tasks[0].cb();assert.equal(now.size,0);assert.match(css,/html\[data-portfolio-starting\] .portfolio-startup-help \{ visibility: hidden/);assert.match(css,/body\[data-portfolio-hydrated\] .portfolio-startup-help \{ display: none/)});
test('forced-color users receive a solid system foreground instead of disappearing gradient glyphs',()=>{assert.match(css,/@media \(forced-colors: active\)[\s\S]*color: CanvasText !important;[\s\S]*outline: 2px solid Highlight/)});

test('framework pre-bootstrap observer guard distinguishes a healthy API from a broken one without installing any shim',()=>{
 const code=JSON.parse(layout.match(/const viewportBootstrapGuard = ("[^"\n]+")/)[1]);assert.match(layout,/id="portfolio-viewport-availability" strategy="beforeInteractive"/);
 for(const failure of [null,'constructor','observe','disconnect','missing','locked']){
  let constructed=0,observed=0,disconnected=0;const target={detached:true};const win={};class IO{constructor(cb,options){constructed++;assert.equal(options.rootMargin,'200px');if(failure==='constructor'||failure==='locked')throw Error('disabled')}observe(el){observed++;assert.equal(el,target);if(failure==='observe')throw Error('disabled')}disconnect(){disconnected++;if(failure==='disconnect')throw Error('disabled')}}
  if(failure!=='missing')Object.defineProperty(win,'IntersectionObserver',{value:IO,writable:failure!=='locked',configurable:failure!=='locked'});
  assert.doesNotThrow(()=>vm.runInNewContext(code,{window:win,document:{createElement:()=>target}}));
  if(failure===null){assert.equal(win.IntersectionObserver,IO);assert.equal(constructed,1);assert.equal(observed,1);assert.equal(disconnected,1)}
  else if(failure==='locked'){assert.equal(win.IntersectionObserver,IO);assert.equal(constructed,1)}
  else{assert.equal(win.IntersectionObserver,undefined);if(failure==='constructor')assert.equal(observed,0);if(failure==='observe')assert.equal(disconnected,1);if(failure==='missing')assert.equal(constructed,0)}
 }
});

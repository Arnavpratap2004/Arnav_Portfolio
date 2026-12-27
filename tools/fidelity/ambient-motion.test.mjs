import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {watchAmbientMotion} from '../../lib/ambient-motion.mjs';

class EventTargetFixture{
 listeners=new Map();
 addEventListener(name,fn){this.listeners.set(name,fn)}
 removeEventListener(name,fn){if(this.listeners.get(name)===fn)this.listeners.delete(name)}
 event(name){this.listeners.get(name)?.()}
}
function fixture({visible=true,io=true,reduced=false,saver=false,hidden=false}={}){
 const doc=new EventTargetFixture(),win=new EventTargetFixture(),motion=new EventTargetFixture(),connection=new EventTargetFixture();
 doc.hidden=hidden;motion.matches=reduced;connection.saveData=saver;connection.effectiveType='4g';
 Object.assign(win,{innerWidth:390,innerHeight:844,matchMedia:()=>motion,navigator:{connection}});
 const element={dataset:{},rect:{top:visible?20:900,bottom:visible?600:1200,left:0,right:390},getBoundingClientRect(){return this.rect}};
 const observers=[];if(io)win.IntersectionObserver=class{
  constructor(fn,options){if(io==='throw')throw Error('constructor unavailable');this.fn=fn;this.options=options;observers.push(this)}
  observe(el){this.target=el;if(io==='observe-throw')throw Error('observe unavailable')}
  disconnect(){this.closed=true}
  notify(intersecting,ratio=intersecting?.5:0){this.fn([{target:element,isIntersecting:intersecting,intersectionRatio:ratio}])}
 };
 const cleanup=watchAmbientMotion(element,{win,doc});return {doc,win,motion,connection,element,observers,cleanup,state:()=>element.dataset.portfolioAmbient};
}
test('ambient motion appears only while its own chapter is onscreen; scroll elsewhere pauses it and re-entry resumes',()=>{
 const f=fixture({visible:false});assert.equal(f.state(),'idle');const io=f.observers[0];assert.equal(io.target,f.element);
 io.notify(true);assert.equal(f.state(),'active');io.notify(false);assert.equal(f.state(),'idle');io.notify(true,0);assert.equal(f.state(),'idle');io.notify(true);assert.equal(f.state(),'active');f.cleanup();assert.equal(f.state(),'idle');assert.ok(io.closed);
});
test('hidden document and fresh orientation geometry override stale viewport intersections',()=>{
 const f=fixture();assert.equal(f.state(),'active');f.doc.hidden=true;f.doc.event('visibilitychange');assert.equal(f.state(),'idle');
 f.element.rect={top:950,bottom:1330,left:0,right:390};f.doc.hidden=false;f.doc.event('visibilitychange');assert.equal(f.state(),'idle');
 f.win.innerHeight=1050;f.win.event('resize');assert.equal(f.state(),'active');f.cleanup();
});
test('reduced motion and Save-Data/2G stop decorative loops without removing or hiding chapter content',()=>{
 const f=fixture({reduced:true});assert.equal(f.state(),'idle');f.motion.matches=false;f.motion.event('change');assert.equal(f.state(),'active');
 f.connection.saveData=true;f.connection.event('change');assert.equal(f.state(),'idle');f.connection.saveData=false;f.connection.effectiveType='2g';f.connection.event('change');assert.equal(f.state(),'idle');
 f.connection.effectiveType='4g';f.connection.event('change');assert.equal(f.state(),'active');
 f.cleanup();assert.equal(f.doc.listeners.size+f.win.listeners.size+f.connection.listeners.size+f.motion.listeners.size,0);
 f.observers[0].notify(true);assert.equal(f.state(),'idle');
});
test('missing observers leave the original static ornaments and do not start an unsafe permanent loop',()=>{
 const f=fixture({io:false});assert.equal(f.state(),'idle');f.win.event('resize');assert.equal(f.state(),'idle');f.cleanup();assert.equal(f.win.listeners.size,0);
});
test('ambient pausing is scoped to decorative controls, and the original hero afterglow unmounts after its one-time entrance',()=>{
 const css=readFileSync(new URL('../../app/globals.css',import.meta.url),'utf8');
 assert.match(css,/\[data-portfolio-ambient="idle"\] :is\(\.shard-rotate,[^)]*\.portal-dot/);
 assert.doesNotMatch(css,/\[data-portfolio-ambient="idle"\]\s*\*/);
 const hero=readFileSync(new URL('../../components/sections/Hero.tsx',import.meta.url),'utf8');
 assert.match(hero,/introStarted && !shouldReduceMotion && !afterglowComplete/);
 assert.match(hero,/onAnimationComplete=\{\(\) => setAfterglowComplete\(true\)\}/);
 for(const file of ['components/sections/Hero.tsx','components/contact/ContactSection.tsx','components/sections/Footer.tsx']){
  assert.match(readFileSync(new URL('../../'+file,import.meta.url),'utf8'),/data-portfolio-ambient="idle"/);
 }
});

for(const mode of ['throw','observe-throw'])test('broken ambient '+mode+' leaves the exact original static artwork and no listener/callback work',()=>{
 const f=fixture({io:mode});assert.equal(f.state(),'idle');
 if(mode==='observe-throw'){const observer=f.observers[0];assert.ok(observer.closed);observer.notify(true);assert.equal(f.state(),'idle')}
 assert.equal(f.doc.listeners.size+f.win.listeners.size+f.motion.listeners.size+f.connection.listeners.size,0);
 f.cleanup();
});

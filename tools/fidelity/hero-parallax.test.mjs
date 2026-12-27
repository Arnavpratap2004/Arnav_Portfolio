import test from 'node:test';
import assert from 'node:assert/strict';
import { bindHeroScroll } from '../../lib/hero-parallax.mjs';
class Surface extends EventTarget {}
function fixture(){
 const win=new Surface(),doc=new Surface(),frames=new Map(),values=[];let serial=0;
 win.document=doc;doc.hidden=false;win.scrollY=0;win.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial};win.cancelAnimationFrame=id=>frames.delete(id);
 const stop=bindHeroScroll(win,v=>values.push(v)),fire=(event,target=win)=>target.dispatchEvent(new Event(event)),flush=()=>{for(const [id,fn] of [...frames]){frames.delete(id);fn()}};
 return {win,doc,values,frames,stop,fire,flush};
}
test('original hero curves receive actual native position, coalesce work and have no off-range polling',()=>{
 const f=fixture(); assert.deepEqual(f.values,[0]);f.win.scrollY=100;f.fire('scroll');f.win.scrollY=250;f.fire('scroll');assert.equal(f.frames.size,1);f.flush();assert.deepEqual(f.values,[0,250]);f.win.scrollY=3500;f.fire('scroll');f.flush();assert.equal(f.values.at(-1),1000);f.win.scrollY=5200;f.fire('scroll');assert.equal(f.frames.size,0);f.stop();
});
test('native return-to-top and resize cannot retain old maximum hero translation',()=>{
 const f=fixture();f.win.scrollY=1500;f.fire('scroll');f.flush();f.win.scrollY=900;f.fire('scroll');assert.equal(f.frames.size,1);f.win.scrollY=0;f.fire('scroll');assert.equal(f.values.at(-1),0);assert.equal(f.frames.size,0);f.win.scrollY=450;f.fire('resize');assert.equal(f.values.at(-1),450);f.win.scrollY=0;f.fire('resize');assert.equal(f.values.at(-1),0);f.stop();
});
test('hidden and disposed hero never schedule work; visible/page return synchronizes fresh scroll',()=>{
 const f=fixture();f.win.scrollY=20;f.fire('scroll');f.doc.hidden=true;f.fire('visibilitychange',f.doc);assert.equal(f.frames.size,0);f.win.scrollY=100;f.fire('scroll');assert.deepEqual(f.values,[0]);f.doc.hidden=false;f.fire('visibilitychange',f.doc);assert.equal(f.values.at(-1),100);f.win.scrollY=0;f.fire('pageshow');assert.equal(f.values.at(-1),0);f.stop();const n=f.values.length;f.win.scrollY=300;f.fire('scroll');f.fire('resize');assert.equal(f.frames.size,0);assert.equal(f.values.length,n);
});

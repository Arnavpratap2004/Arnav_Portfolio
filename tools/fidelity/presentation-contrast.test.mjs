// Declared solid and gradient pairs only. Moving artwork still requires actual visual inspection.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const sheets=[postcss.parse(read('app/original-finishing.css')),postcss.parse(read('components/sections/HeroFinishing.module.css'))];
const src=read('components/sections/Hero.tsx');
const value=(selector,prop)=>{for(const sheet of sheets){for(const rule of sheet.nodes){if(rule.type==='rule'&&rule.selector===selector){const d=rule.nodes.find(n=>n.type==='decl'&&n.prop===prop);if(d)return d.value}}}throw Error('Missing '+selector+' '+prop)};
const hexes=v=>[...v.matchAll(/#([a-f\d]{6})(?![a-f\d])/gi)].map(x=>x[1]);
const lin=n=>{const c=parseInt(n,16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4};
const l=n=>[0,2,4].map(i=>lin(n.slice(i,i+2))).reduce((a,c,i)=>a+c*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05);
function atLeast(fg,bg){assert.ok(contrast(fg,bg)>=4.5,fg+' / '+bg+': '+contrast(fg,bg).toFixed(2)+':1');}
test('all original-style purple primary CTA stops meet normal-text contrast',()=>{assert.ok(src.includes('text-[#FAFAFA]'));const stops=hexes(value('.contactAction','background'));assert.equal(stops.length,3);for(const bg of stops)atLeast('fafafa',bg)});
test('small project tags meet normal-text contrast against the actual archive chip',()=>{atLeast(hexes(value('.archive-tech','color'))[0],hexes(value('.archive-tech','background'))[0])});
test('description meets normal-text contrast at every gradient stop of the archive card',()=>{const stops=hexes(value('.archive-study','background'));assert.ok(stops.length>=2);for(const bg of stops)atLeast(hexes(value('.archive-description','color'))[0],bg)});

test('the signature portrait has a narrow static edge finish without retouching or replacing the original photo',()=>{
 const edge=value('.portraitImage','mask-image');
 assert.equal(edge,value('.portraitImage','-webkit-mask-image'));
 assert.match(edge,/#000 2%, #000 95%/);
 assert.match(src,/src="\/hero-portrait-arnav\.png"/);
 assert.match(src,/alt="Portrait of Arnav Pratap"/);
 assert.match(src,/className="hero-portrait-fade relative z-\[1\]"/);
});

// The preceding h2 filter creates its own stacking layer. Both compact utilities must paint above it.
test("compact project reading utilities share a stacking layer above the heading backplate",()=>{
 const row=".orbit-compact-stage .orbit-utility-row";
 assert.equal(value(row,"position"),"relative");
 assert.equal(value(row,"z-index"),"1");
 atLeast(hexes(value(".orbit-compact-stage .orbit-heading .orbit-archive-link,.orbit-compact-stage .orbit-heading .orbit-list-link","color"))[0],"06090f");
});

test('all original blue/cyan, success and error Contact button stops preserve white text contrast even under the decorative shimmer',()=>{
 const src=read('components/contact/SubmitButton.tsx');
 const colors=[...src.matchAll(/"linear-gradient\(135deg, ([^"]+)\)"/g)].flatMap(m=>hexes(m[1]));
 assert.equal(colors.length,7);
 assert.ok(!src.includes('hover:brightness-110'));
 const alpha=Number(src.match(/rgba\(255,255,255,([\d.]+)\)_50%/)[1]);
 assert.ok(alpha<=.08);
 for (const bg of colors){
  atLeast('ffffff',bg);
  const mixed=bg.match(/.{2}/g).map(n=>Math.round(parseInt(n,16)*(1-alpha)+255*alpha).toString(16).padStart(2,'0')).join('');
  atLeast('ffffff',mixed);
 }
});

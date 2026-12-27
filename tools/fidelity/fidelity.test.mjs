// Narrow original-design invariants. These avoid meaningless pixel snapshots of randomly animated components.
import assert from 'node:assert/strict';import {test} from 'node:test';
import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
const text=p=>readFile(new URL('../../'+p,import.meta.url),'utf8');
const bytes=p=>readFile(new URL('../../'+p,import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');
const locked=JSON.parse(await text('tools/fidelity/identity-assets.json'));
for(const [file,sha] of Object.entries(locked))
 test('retained original design asset: '+file,async()=>assert.equal(digest(await bytes(file)),sha));
test('original sections and their order are retained',async()=>{const s=await text('app/page.tsx');let i=-1;for(const marker of ['<Hero />','<About />','<Experience />','<Projects />','<Contact />','<Footer />']){const next=s.indexOf(marker);assert.ok(next>i,marker);i=next}});
test('original spatial work and timeline are not replaced by flat alternatives',async()=>{const proj=await text('components/sections/Projects.tsx');for(const part of ['<VortexCard','<ParticleNebula','<NarrativeProjectCard','h-[400vh]'])assert.ok(proj.includes(part),part);assert.ok((await text('components/sections/Experience.tsx')).includes('<AnimatedTimeline'));const hero=await text('components/sections/Hero.tsx');for (const p of ['<CrystalShards','<NeuralCanvas','<TypedName','/hero-portrait-arnav.png','aria-label="Arnav Pratap"'])assert.ok(hero.includes(p),p)});
test('unsupported shader fallback assets are available without JS or an external service',async()=>{const css=await text('app/globals.css');for(const name of ['glass-desktop','glass-mobile','particle-nebula','line-waves']){assert.ok(css.includes('/fallback/'+name+'.webp'));const b=await bytes('public/fallback/'+name+'.webp');assert.equal(b.toString('ascii',8,12),'WEBP')}});

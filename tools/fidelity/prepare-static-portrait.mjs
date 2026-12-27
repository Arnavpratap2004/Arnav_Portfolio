// Static hosting has no next/image service. Derive actual photo variants; no AI,
// retouch, alternate crop, color grading or new imagery is involved.
import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
export const portraitWidths=[280,440,560,660,880,1016];
export async function generateStaticPortrait(publicDirectory) {
  const source=join(publicDirectory,'hero-portrait-arnav.png');
  const out=join(publicDirectory,'portrait-sizes');await mkdir(out,{recursive:true});
  const result=[];
  for(const width of portraitWidths){
    const filename='arnav-'+width+'.webp';
    const record=await sharp(source).resize({width,withoutEnlargement:true}).webp({lossless:true,effort:3}).toFile(join(out,filename));
    result.push({width:record.width,height:record.height,bytes:record.size});
  }
  return result;
}

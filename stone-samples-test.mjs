import {strict as assert} from 'node:assert';
import {stoneSamples} from './stone-samples.js';
let total=0;
for(const w of [9,13,15,19])for(const s of [30,40])for(const base of [[239,220,196],[221,180,120],[210,210,210],[234,221,183],[97,161,102]]){
 const width=s*w,data=new Uint8ClampedArray(width*width*4);
 const expect=new Array(w*w).fill(0);
 for(const i of [2*w+1,w*(w-1)+1,w*w-1,w*(w>>1)+(w>>1)])expect[i]=1;
 for(const i of [0,2*w+2,w*(w-2),w*(w>>1)+(w>>1)+1])expect[i]=-1;
 for(let y=0;y<width;y++)for(let x=0;x<width;x++){
  const idx=(y/s|0)*w+(x/s|0),r=Math.hypot(x%s-s*.5,y%s-s*.5);
  const target=r<s*.414?expect[idx]:0;
  const bound=base[0]===base[1]?[255,255,255]:[234,233,231];
  let pixel=target>0?[37,44,47]:target<0?bound:Math.min(Math.abs(x%s-s*.5),Math.abs(y%s-s*.5))<1?[76,63,51]:base;
  const k=(y*width+x)*4,noise=3*Math.cos(y*.44)+2*Math.cos(x*3.23);
  for(let j=0;j<3;j++)data[k+j]=pixel[j]+noise;
  data[k+3]=255;
 }
 const result=stoneSamples({width,data},w,w,s);
 result.adjusted.forEach((v,i)=>assert.equal(v>40?-1:v< -40?1:0,expect[i],JSON.stringify({w,s,base,v,i})));
 total++;
}
console.log('All',total,'synthetic combinations of wood, neutral and green boards, sizes and sampling budgets passed');

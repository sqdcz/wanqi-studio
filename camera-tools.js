import {locate} from './locate.js';

export const cameraKinds=[
  ["gomoku",15,"五子棋"],["renju",15,"连珠"],["xiangqi",9,"中国象棋"],["chess",8,"国际象棋"],
  ["go",9,"围棋 · 9 路"],["go",13,"围棋 · 13 路"],["go",19,"围棋 · 19 路"],["reversi",8,"黑白棋"]
];
// A generated reference image exercises the same detector as the live camera, without opening a device.
export function referenceBoard(n=15,unit=48){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext("2d");
  canvas.width=canvas.height=(n+1)*unit;
  const wood=ctx.createLinearGradient(0,0,canvas.width,canvas.height);
  wood.addColorStop(0,"#f3d59c");wood.addColorStop(1,"#dca762");ctx.fillStyle=wood;ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle="#5a371d";ctx.lineWidth=Math.max(1.4,unit*.04);
  ctx.beginPath();
  for(let i=1;i<=n;i++){
    ctx.moveTo(i*unit,unit);ctx.lineTo(i*unit,n*unit);
    ctx.moveTo(unit,i*unit);ctx.lineTo(n*unit,i*unit);
  }
  ctx.stroke();
  const center=(n+1)/2;
  for(const [dx,dy,black] of [[0,0,true],[-1,0,false],[1,-1,true],[2,-1,false],[-1,1,true],[0,-1,false],[1,0,true],[1,1,false]]){
    const x=(center+dx)*unit,y=(center+dy)*unit,r=.435*unit;
    const fill=ctx.createRadialGradient(x-.26*r,y-.4*r,r*.1,x,y,r);
    fill.addColorStop(0,black?"#3d4748":"#ffffff");fill.addColorStop(1,black?"#111617":"#f8f5ef");
    ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
  }
  return canvas;
}
export function selfCheck(){
  const start=performance.now();
  const frame=referenceBoard(15,24);
  const pixels=frame.getContext("2d").getImageData(0,0,frame.width,frame.height);
  const test=locate(pixels,'gomoku',15,15);
  return `定位自测 · ${test?.matches?'通过 15 × 15':'未通过'} · ${Math.round(performance.now()-start)} ms（合成图）`;
}
export function sampleQuality({data,width,height}){
  let n=0,l=0,dark=0,bright=0,gradient=0;
  for(let y=1;y<height;y+=3)for(let x=1;x<width;x+=3){
    const i=(y*width+x)*4,v=(data[i]*3+data[i+1]*6+data[i+2])*.1;
    n++;l+=v;if(v<15)dark++;if(v>245)bright++;
    gradient+=Math.abs(data[i+1]-data[i-3])+Math.abs(data[i+1]-data[i-width*4+1]);
  }
  if(!n)return "";
  const hint=dark/n>.75||l/n<34?"光线较暗，建议补光":bright/n>.78?"过亮，请避开反光":gradient/n<1.4?"画面缺少细节，请检查对焦":"";
  return `亮度 ${Math.round(l/n)}/255 · 边缘对比 ${(gradient/n).toFixed(1)}${hint?" · "+hint:""}`;
}
export function cameraReport({kind,phase,stream,source,policy,permission,facing,errors,quality,total,timings}){
  const track=stream?.getVideoTracks?.()[0];
  let settings={};
  try{settings=track?.getSettings?.()||{}}catch{}
  const ch=source||"等待输入";
  const cam=settings.facingMode||facing;
  const engine=typeof WebAssembly==="object"&&typeof Worker==="function";
  return [
    "万棋 3.2 · 摄像头检查",
    stream?`输入 ${ch} · ${cam==="user"?"前置":"后置"}${settings.facingMode?"":"（偏好）"}${track?.muted?" · 信号暂停":""}`:"输入 "+ch,
    `浏览器权限 ${({prompt:"等待询问",granted:"已允许",denied:"已拒绝"})[permission]||permission} · 页面策略 ${policy}`,
    timings?`上次启动 ${timings} ms`:"",
    quality,
    `本机引擎接口 ${engine?"可用":"受限"} · 语音合成 ${window.speechSynthesis?"可用":"未提供"} · ${navigator.onLine?"在线":"离线"}`,
    `已记录 ${total} 手 · 异常 ${errors.length?errors.slice(-3).join(" / "):"无"}`
  ].filter(Boolean).join("\n");
}
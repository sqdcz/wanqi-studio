import {isToy,publicEdition,roomFetch} from "./hosting.js";
import {authorMid,LIVE_TOY,latestVideo,queryFan,statusText} from "./fan-rules.js";

const sdk=()=>globalThis.window?.toy;
function usableSDK(){
  if(sdk()?.getAuthorVideoRange)return Promise.resolve(sdk());
  return new Promise((resolve)=>{
    let waited=0;const timer=setInterval(()=>{
      waited+=100;
      if(sdk()?.getAuthorVideoRange||waited>=3500){clearInterval(timer);resolve(sdk())}
    },100);
  })
}
let ver=null, inFlight=null, version=0, currentDialog=null;
export function clearBenefits(){
  ver=null;version++;inFlight=null;
}
if(typeof window!=="undefined"){
  window.addEventListener('pagehide',clearBenefits);
  document.addEventListener("visibilitychange",()=>{if(document.hidden) clearBenefits()});
}
export const verified=()=>!!(isToy && ver?.expires>Date.now() && ver.result?.unlocked && sdk()===ver.provider);
function deadline(promise,ms=14000){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Object.assign(Error("timeout"),{codeName:"timeout"})),ms))]).finally(()=>clearTimeout(timer))
}
export async function checkFans(show=()=>{},force=false){
  if(!isToy)return false;
  if(!force&&verified())return true;
  if(inFlight)return inFlight;
  clearBenefits();
  const key=version;
  let provider;
  const flight=deadline(usableSDK().then(current=>{
    if(key!==version)return {unlocked:false};
    provider=current;
    return queryFan(current,show);
  })).then(result=>{
    if(key!==version)return false;
    ver={result,provider,expires:Date.now()+90000};
    return result.unlocked;
  });
  inFlight=flight;
  try{return await flight}finally{if(inFlight===flight)inFlight=null}
}
function linkTo(type,id){
  if(type==="video"&&!/^BV[A-Za-z0-9]{10}$/.test(id))return;
  const fallback=()=>window.open(type==="video"?"https://www.bilibili.com/video/"+id+"/":"https://space.bilibili.com/"+authorMid,"_blank","noopener,noreferrer");
  if(!sdk()?.navigate)return fallback();
  try{Promise.resolve(sdk().navigate({type,id})).catch(fallback)}catch{fallback()}
}

export async function benefits(label="粉丝功能",force=false){
  if(!publicEdition)return true;
  if(!force&&verified())return true;
  if(currentDialog)return currentDialog;
  const box=document.createElement("dialog");
  box.className="wqfans";
  box.setAttribute("aria-label","粉丝功能核验");
  box.innerHTML=`<div class="fan-head"><h2></h2><button type="button" data-fan="close" aria-label="关闭核验">关闭</button></div>
    <section class="fan-banner"><strong>粉丝棋室</strong><span>个人云棋谱　·　自然语音　·　教练问答</span></section>
    <p>关注 UP 主「衰气的船只」，并为最新投稿点赞、投币至少 1 枚、收藏。每次核验以最新公开投稿为准。</p>
    <div data-fan="inside">
    <div class="fan-video"><small>最新投稿</small><b data-fan="title">正在查找最新投稿…</b><small data-fan="bvid"></small></div>
    <div class="fan-ticks">${["关注","点赞","投币","收藏"].map(n=>'<span><i>·</i>'+n+'</span>').join("")}</div>
    <div class="netrow"><button class="outline" data-fan="space">UP 主主页</button><button class="outline" disabled data-fan="video">看最新视频</button></div>
    <button class="green fan-verify" data-fan="verify">核验关注与三连</button>
    <p data-fan="status" role="status"></p>
    <small>只读核验，不代你互动。投币会消耗 B 站硬币。调用语音或问答时，向万棋服务发送投稿编号和互动是否满足，不发送账号资料。</small></div>
    <div data-fan="outside" hidden><p>请在哔哩哔哩内打开万棋并核验，个人云棋谱与当前 B 站账号绑定。</p><a class="fan-go" target="_blank" rel="noopener noreferrer">打开 B 站万棋</a></div>
    <p class="fan-free">本机棋谱、系统朗读、棋局分析和真人对战直接可用。</p>`;
  const el=n=>box.querySelector('[data-fan="'+n+'"]');
  const status=el("status"),button=el("verify"),items=box.querySelectorAll(".fan-ticks span");
  box.querySelector("h2").textContent=label;
  el('inside').hidden=!isToy;
  el('outside').hidden=isToy;
  box.querySelector('.fan-go').href=LIVE_TOY;
  let target,finished=false,attempt=0;
  function progress(result){
    const states=result?[result.following,result.liked,result.coins>=1,result.favorite]:[];
    items.forEach((x,i)=>{
      x.dataset.done=states[i]===true?"yes":states[i]===false?"no":"unknown";
      x.firstElementChild.textContent=states[i]===true?"✓":states[i]===false?"○":"·";
    });
  }
  function show(video){
    if(!box.open||finished)return;
    if(target?.bvid!==video.bvid)progress();
    target=video;
    el("title").textContent=video.title||"最新投稿";
    el("bvid").textContent=video.bvid+"　"+new Date(video.publishTime*1000).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"});
    el("video").disabled=false;
  }
  let resolve;
  currentDialog=new Promise(ok=>resolve=ok);
  function done(ok){
    if(finished)return;
    finished=true;
    if(!ok&&inFlight)clearBenefits();
    box.close();box.remove();currentDialog=null;resolve(!!ok);
  }
  el("close").onclick=()=>done(false);
  box.oncancel=e=>{e.preventDefault();done(false)};
  el("space").onclick=()=>linkTo("space",authorMid);
  el("video").onclick=()=>target&&linkTo('video',target.bvid);
  button.onclick=async()=>{
    if(button.disabled)return;
    button.disabled=true;status.textContent="正在核验当前账号…";progress();attempt++;
    try{
      const ok=await checkFans(show,true);
      if(!box.open)return;
      if(ok){done(true);return}
      const result=ver?.result;
      if(result?.author)status.textContent="这是作品作者账号，不能给自己投币。请用符合条件的普通账号体验。";
      else if(result){
        progress(result);
        status.textContent="还有未完成的项目。完成后返回这里重新核验，互动状态可能稍有延迟。";
      }else status.textContent="页面已切换，请重新核验。";
    }catch(e){
      status.textContent=statusText(e);
      if(!target)el("title").textContent="暂时无法读取，请重新核验。";
    }finally{button.textContent="重新核验";button.disabled=false}
  };
  document.body.append(box);box.showModal();
  if(isToy){
    if(verified()){show(ver.result.video);progress(ver.result);status.textContent="当前已核验。"}
    else deadline(usableSDK().then(current=>latestVideo(current))).then(v=>{if(!attempt)show(v)}).catch(()=>{if(!attempt)el("title").textContent="暂未读到最新投稿，点击核验重试。"});
  }
  return currentDialog;
}
export async function modelFetch(route,options){
  if(!publicEdition)return roomFetch(route,options);
  if(!verified())throw Error("请先核验关注与三连");
  const grant=ver;
  if(!grant.token){
    if(!grant.ticket){
      const {following,liked,coins,favorite,video:{aid,bvid,publishTime}}=grant.result;
      grant.ticket=deadline(roomFetch("benefits",{body:JSON.stringify({following,liked,coins:coins>0?1:0,favorite,video:{aid,bvid,publishTime}})})).then(async r=>{
        if(!r.ok)throw Error("权益暂不可用");
        const data=await r.json();
        if(!/^[a-f0-9]{64}$/.test(data.ticket))throw Error("核验异常");
        grant.token=data.ticket;
      }).finally(()=>{grant.ticket=null});
    }
    await grant.ticket;
  }
  if(ver!==grant||!verified()||options.signal?.aborted)throw Error("核验已过期");
  const response=await roomFetch(route,options,grant.token);
  if(response.status===403)clearBenefits();
  return response;
}
export async function checkInput(text,scene){
  if(!isToy)return true;
  if(!text.trim()||!sdk()?.checkInputSafety)return false;
  try{
    const result=await deadline(sdk().checkInputSafety({text,scene}),9000);
    return result?.status==="ok"&&result.passed===true;
  }catch{return false}
}

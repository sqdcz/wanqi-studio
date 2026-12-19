import {roomFetch} from './hosting.js';
import { game } from "./games.js";
export const proNames = {
  gomoku: "Rapfi 0.44.01",
  renju: "Rapfi 0.44.01 · 连珠",
  xiangqi: "葵花鱼 · Pikafish 改版",
  chess: "Stockfish 18 Lite",
  go: "KataGo 1.15.3 · 10b",
};
let engine, active, pending, controller, hosted=false;
export const hostLabel=()=>hosted?"云端 · ":"";
export function useHost(value){
  if(hosted!==value)cancelPro();
  hosted=value;
}
export function cancelPro(){
  controller?.abort();
  controller=undefined;
  if(engine)engine.onmessage=engine.onerror=null;
  engine?.terminate();
  engine=active=undefined;
  pending?.(new DOMException("已取消","AbortError"));
  pending=undefined;
}
// Validate every variation in the user's rule set, including Renju forbidden moves and Go ko.
export function legalLines(kind,s,data){
  if(!Array.isArray(data))return [];
  const g=game(kind,kind==="go"||kind==="gomoku"?Math.sqrt(s.b.length):undefined);
  const cleaned=[],seen=new Set();
  const same=(a,b)=>a?.to===b?.to&&(a?.from??-1)===(b?.from??-1)&&(a?.promotion||"")===(b?.promotion||"");
  for(const line of data.slice(0,12)){
    if(!Number.isInteger(line?.to))continue;
    const id=[line.from,line.to,line.promotion].join(":");
    if(seen.has(id))continue;
    let pos=s;
    const pv=[];
    const path=Array.isArray(line.pv)&&same(line,line.pv[0])?line.pv:[line];
    for(const m of path.slice(0,24)){
      if(!Number.isInteger(m?.to)||m.to< -1||m.to>=s.b.length)break;
      const step={to:m.to};
      if(kind==="chess"||kind==="xiangqi"){
        if(!Number.isInteger(m.from)||m.from<0||m.from>=s.b.length)break;
        step.from=m.from;
        if(m.promotion!=null){
          if(kind!=="chess"||!["q","r","b","n"].includes(m.promotion))break;
          step.promotion=m.promotion;
        }
      }
      const next=g.play(pos,step);
      if(!next)break;
      pv.push(step);pos=next;
      if(g.end(pos))break;
    }
    if(!pv.length)continue;
    seen.add(id);
    cleaned.push({...pv[0],pv,note:String(line.note||"").slice(0,100),score:typeof line.score==="number"?line.score:0});
    if(cleaned.length===3)break;
  }
  return cleaned;
}
export async function proAnalyze(kind,s,fen,ms,history=[],progress){
  if(!Object.hasOwn(proNames,kind))throw Error("未知引擎");
  if(pending||controller||active!==kind)cancelPro();
  ms=Math.min(8000,Math.max(100,Math.round(ms)||800));
  const q={kind,b:Array.from(s.b),t:s.t,fen,ms,history:kind==='go'?history.map(m=>m.to):[],komi:s.komi};
  if(hosted){
    const job=controller=new AbortController();
    const timer=setTimeout(()=>job.abort(),ms+20000);
    try{
      const r=await roomFetch('compute',{method:'POST',body:JSON.stringify(q),headers:{'Content-Type':'application/json'},signal:job.signal,redirect:'error',cache:'no-store',credentials:'same-origin'});
      if(!r.ok)throw Error(({401:"请刷新并重新登录棋室",429:"棋室繁忙，稍后重试",503:"棋室计算暂不可用"})[r.status]||"无法计算此局面");
      return legalLines(kind,s,(await r.json()).lines)
    }finally{clearTimeout(timer);if(controller===job)controller=undefined}
  }
  if(!engine){
    engine=new Worker(new URL((import.meta.env?.BASE_URL||"./")+"pro/worker.js",document.baseURI));
    active=kind;
  }
  const current=engine;
  return new Promise((resolve,reject)=>{
    let timer;
    const fail=e=>{
      if(engine!==current || !pending)return;
      const end=pending;pending=undefined;cancelPro();end(e);
    };
    const reset=delay=>{clearTimeout(timer);timer=setTimeout(()=>fail(Error("引擎加载超时")),delay)};
    reset(ms+65000);
    pending=e=>{clearTimeout(timer);reject(e)};
    current.onerror=e=>fail(Error(e.message||"无法加载引擎"));
    current.onmessage=({data})=>{
      if(engine!==current || !pending)return;
      if(data?.progress){reset(60000+ms);progress?.(data.progress);return}
      if(data?.error)return fail(Error(data.error));
      let result;try{result=legalLines(kind,s,data)}catch(e){return fail(e)}
      clearTimeout(timer);pending=undefined;
      resolve(result)
    };
    current.postMessage(q);
  });
}

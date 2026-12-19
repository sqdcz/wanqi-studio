// The public build and owner's site have distinct API roots and player stores.
const page=typeof document!=="undefined"?document:null;
export const privateSite=!!page?.querySelector('meta[name=wanqi-private]');
export const webRoom=!!page?.querySelector('meta[name=wanqi-public]');
export const remoteArena=import.meta.env?.VITE_ARENA_URL || "";
export const isToy=!!remoteArena && !privateSite && !webRoom;
export const publicEdition=isToy||webRoom;
export const roomReady=()=>privateSite || publicEdition;
export function localArena(){
  const url=new URL("./arena",document.baseURI);
  url.protocol=url.protocol==="https:"?"wss:":"ws:";
  return url.href;
}
export function hasFeature(key){
 if(privateSite)return (page.querySelector('meta[name=wanqi-features]')?.content||"").split(" ").includes(key);
 return isToy && ["voice","coach"].includes(key);
}
export function roomUrl(route){
  if(!['logout','status','compute','speech','coach','vault','benefits'].includes(route))throw Error("未知服务");
  if(privateSite||webRoom)return new URL("./"+route,document.baseURI).href;
  if(!isToy)throw Error("请在在线棋室中使用");
  const url=new URL(remoteArena);
  if(url.protocol!=="wss:"||url.username||url.password||url.search||url.hash)throw Error("对战服务地址无效");
  url.protocol="https:";
  return new URL("./"+route,url).href;
}
export async function roomFetch(route,options={},ticket){
  if(!roomReady())throw Error("未配置在线服务");
  if(publicEdition && ["speech","coach"].includes(route)&&!ticket)throw Error("需要粉丝权益核验");
  return fetch(roomUrl(route),{
    ...options,method:"POST",headers:{"Content-Type":"application/json",...(ticket?{"X-Wanqi-Ticket":ticket}:{})},
    credentials:privateSite?"same-origin":"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"
  });
}
export async function logout(toast){
 if(!privateSite)return;
 try{
  const r=await roomFetch("logout",{body:"{}"});
  if(r.ok||r.status===401)location.replace('./');
  else throw Error();
 }catch{toast('暂时无法锁定，请检查网络。')}
}

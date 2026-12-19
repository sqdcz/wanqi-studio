import {chromium} from 'playwright-core';
const b=await chromium.launch({channel:"msedge"});const p=await b.newPage();
try{
 await p.goto('https://www.bilibili.com/toy/wanqi-studio/index.html',{waitUntil:'domcontentloaded',timeout:60000});
 const app=p.frameLocator('iframe[src*="wanqi-studio"]');
 await p.waitForTimeout(3000);
 let frame=p.frames().find(f=>f.url().startsWith('https://www.bilibilitoy.com/toy/wanqi-studio/'));
 if(!frame)throw Error('Game iframe pending');
 await frame.waitForSelector('#lobby .scenery',{timeout:30000});
 await frame.waitForFunction(()=>window.toy && !!window.toy.getAuthorVideoRange);
 console.log(JSON.stringify(await frame.evaluate(async()=>{
  const methods=['getAuthorVideoRange','getVideoUserActions','getAuthorRelation','getAuthorProfile','getUserProfile','getIdentityToken','isSupport','navigate','requestCamera','getCloudStorage','llmChat'];
  const infos=Object.fromEntries(methods.map(m=>[m,typeof window.toy[m]]));
  for (let k of ['getAuthorVideoRange','getVideoUserActions','getAuthorRelation','navigate','requestCamera','getCloudStorage','llmChat','getIdentityToken']){
    try{infos[k]=await window.toy.isSupport(k)}catch{infos[k]='check unavailable'}
  }
  const now=Math.floor(Date.now()/1000);
  try{
    const info=await window.toy.getAuthorVideoRange({start:now-86400*7,end:now});
    infos.videos={hasMore:info.hasMore,count:info.items?.length,last:info.items?.slice(-3).map(({aid,bvid,title,publishTime,isCooperation})=>({aid,bvid,title,publishTime,isCooperation}))};
  }catch(e){infos.videos={error:e.name,type:e.type,code:e.code}}
  try{
    const resp=await window.toy.getAuthorProfile();
    infos.author={status:resp.status,name:resp.data?.nickname,mid:resp.data?.mid};
  }catch(e){infos.author={type:e.type,code:e.code}}
  return infos;
 })));
}finally{await b.close()}

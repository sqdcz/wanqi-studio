import {strict as assert} from 'node:assert';
import {latestVideo,queryFan,validateFan} from './fan-rules.js';
import {chromium} from 'playwright-core';
import {preview} from 'vite';
import {mkdirSync} from 'node:fs';
const now=Math.floor(Date.now()/1000);
const v1={aid:101,bvid:'BV1111111111',title:'以前的投稿',publishTime:now-3600};
const v2={aid:102,bvid:'BV2222222222',title:'新的公开投稿',publishTime:now-300};
const v3={aid:103,bvid:'BV3333333333',title:'刚发布的投稿',publishTime:now-15};
const yes={video:v2,following:true,liked:true,coins:1,favorite:true};
for(let mask=0;mask<16;mask++){
 const flags={...yes,following:!!(mask&1),liked:!!(mask&2),coins:(mask&4)?1:0,favorite:!!(mask&8)};
 assert.equal(validateFan(flags),mask===15);
 const r=await queryFan({
  getAuthorVideoRange:async()=>({items:[v2,v1],hasMore:false}),
  getAuthorRelation:async()=>({status:"ok",data:{isFollowing:flags.following,isAuthor:false}}),
  getVideoUserActions:async({videos})=>{
   assert.equal(videos[0].bvid,v2.bvid);
   return {status:"ok",items:[{...v2,status:"ok",liked:flags.liked,coinCount:flags.coins,favorited:flags.favorite}]}
  }
 });
 assert.equal(r.unlocked,mask===15);
}
assert.equal(validateFan({...yes,coins:2}),true);
assert.equal(validateFan({...yes,coins:"1"}),false);
const paged=await latestVideo({getAuthorVideoRange:async({start})=>start<v2.publishTime?{items:[v1,v2],hasMore:true}:{items:[v2,v3],hasMore:false}});
assert.equal(paged.aid,v3.aid);
for(const status of ['unsupported','unauthorized','denied','unavailable','partial']){
 await assert.rejects(queryFan({getAuthorVideoRange:async()=>({items:[v2],hasMore:false}),getAuthorRelation:async()=>({status}),getVideoUserActions:async()=>{throw Error('unexpected')}}),e=>e.codeName===status);
}
await assert.rejects(queryFan({getAuthorVideoRange:async()=>({items:[v2],hasMore:false}),getAuthorRelation:async()=>({status:"ok",data:{isFollowing:true}}),getVideoUserActions:async()=>({status:'ok',items:[{...v1,status:'ok',liked:true,coinCount:2,favorited:true}]})}));
console.log('16 combinations, stale video, paging, two coins, unavailable and logged-out detection OK');
const srv=await preview({base:'/toy/wanqi-studio/',build:{outDir:'.release/toy'},preview:{host:'127.0.0.1',port:4357}});
const browser=await chromium.launch({channel:'msedge'});
const errors=[],posts=[];
const p=await browser.newPage({viewport:{width:320,height:815},isMobile:true,hasTouch:true,deviceScaleFactor:1});
p.setDefaultTimeout(16000);
p.on('pageerror',e=>{console.log('page error',e.message);errors.push(e.message)});
const url=srv.resolvedUrls.local[0];
const headers={'Access-Control-Allow-Origin':new URL(url).origin,'Access-Control-Allow-Headers':'Content-Type,X-Wanqi-Ticket','Access-Control-Allow-Methods':'POST, OPTIONS'};
const audio=Buffer.alloc(32044);
audio.write("RIFF");audio.writeUInt32LE(32036,4);audio.write("WAVEfmt ",8);audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write("data",36);audio.writeUInt32LE(32000,40);
await p.route('https://**/wanqi/*',async r=>{
 const req=r.request(),key=new URL(req.url()).pathname.split('/').at(-1);
 if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
 posts.push(key);
 if(key==='benefits'){
  const result=req.postDataJSON();assert(validateFan(result));assert.equal(Object.keys(result.video).length,3);
  return r.fulfill({headers,json:{ticket:'0'.repeat(64),features:{voice:true,coach:true}}})
 }
 if(req.headers()['x-wanqi-ticket']!=='0'.repeat(64))errors.push('ticket missing');
 if(key==='speech')return r.fulfill({headers,body:audio,contentType:'audio/wav'});
 if(key==='coach')return r.fulfill({headers,json:{source:"qwen",text:'示例讲解。'}});
 errors.push('unexpected network: '+key);return r.abort();
});
await p.addInitScript(({v1,v2,v3})=>{
 window.fixtures={v1,v2,v3};
 window.fan={mode:"unauthorized",following:false,liked:false,coins:0,favorite:false,latest:v2};
 window.counts={gets:0,sets:0,relations:0,videos:0,checks:0,navigate:[]};
 const state=window.fan;
 let cloud={};
 window.toy={
   getAuthorVideoRange:async()=>({hasMore:false,items:[v1,state.latest]}),
   async getAuthorRelation(){counts.relations++;return {status:state.mode,data:{isFollowing:state.following,isAuthor:state.owner===true}}},
   async getVideoUserActions({videos}){
     counts.videos++;counts.last=videos[0].bvid;
     return {status:'ok',items:[{status:'ok',...state.latest,liked:state.liked,favorited:state.favorite,coinCount:state.coins}]}
   },
   async getCloudStorage(){counts.gets++;return cloud},
   async setCloudStorage(d){counts.sets++;cloud=d},
   async checkInputSafety({text}){counts.checks++;return {status:'ok',passed:true}},
   async navigate(data){counts.navigate.push(data)}
 };
 localStorage.setItem("wq2-settings",JSON.stringify({mode:'lite',ms:300,power:'normal',voice:false}));
},{v1,v2,v3});
const ui=s=>p.locator(s).first();
const click=s=>ui(s).click();
const get=()=>p.evaluate(()=>window.counts);
const update=v=>p.evaluate(v=>Object.assign(window.fan,v),v);
const waitStatus=async word=>p.waitForFunction(word=>document.querySelector('[data-fan=status]')?.textContent.includes(word),word);
const verify=()=>click('[data-fan=verify]');
const shot=name=>p.screenshot({path:'.reports/'+name+'.png',fullPage:false});
const hub=a=>click('[data-hub="'+a+'"]:visible');
const exitFan=()=>click('[data-fan=close]');
const hide=async()=>p.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
mkdirSync(".reports",{recursive:true});
try{
 await p.goto(url+"index.html");
 await hub('quick');
 assert(!await p.locator('#netNick').isVisible());
 assert(!await p.locator('#netUrl').isVisible());
 assert.equal(await p.locator('#netAccess').count(),0);
 assert(await p.locator('[data-net=quick]').isEnabled());
 await shot('public-match');
 await click('[data-net=exit]');
 assert.equal((await get()).relations,0);
 await hub('mine');await hub('cloud');
 assert(await ui('#cExport').isEnabled());
 await click('#cUpload');await verify();await waitStatus("登录");
 assert.equal((await get()).sets,0);
 await update({following:true,mode:'ok',coins:0,liked:true,favorite:true});await verify();await waitStatus('未完成');
 assert.equal(await p.locator('[data-done=yes]').count(),3);
 await shot('fan-missing');
 assert.equal((await get()).gets,0);
 await click('[data-fan=video]');await click('[data-fan=space]');
 assert.deepEqual((await get()).navigate.map(v=>v.id),[v2.bvid,'1219488529']);
 await update({latest:v3,coins:1,liked:false});await verify();await waitStatus('未完成');
 assert.equal((await get()).last,v3.bvid);assert.equal(await ui('[data-fan=title]').textContent(),v3.title);
 await update({liked:true});await verify();
 await p.waitForFunction(()=>window.counts.sets===1);
 await click('#cDownload');await p.waitForFunction(()=>window.counts.gets===2);
 await click('#cClose');
 await hide();await update({following:false});await hub('learn');await hub('ask');await verify();await waitStatus('未完成');
 assert.equal(await p.locator('[data-coach=reply]').count(),0);
 await update({following:true});await verify();
 await ui('[data-coach=reply]').waitFor();
 await p.fill('.cc-input','现在应该怎么走？');
 await click('[data-coach=private]');
 await p.waitForFunction(()=>document.querySelector('.cc-log')?.innerText.includes('示例讲解'));
 assert((await get()).checks>0);
 await click('[data-coach=tab3]');
 await hide();await update({coins:0});
 await click('[data-coach=verifyVoice]');await verify();await waitStatus('未完成');
 assert(!posts.includes('speech'));await exitFan();
 await update({coins:1});await click('[data-coach=verifyVoice]');await verify();
 await p.waitForFunction(()=>document.querySelector(".cc-voice").value==="wanqi-melo");
 const sound=p.waitForResponse(r=>r.url().endsWith("/speech"));
 await click('[data-coach=demo]');await sound;
 await click('[data-coach=close]');await hide();
 await click('[data-act=home]:visible');await hub('mine');await hub('benefits');await update({mode:'unsupported'});await verify();await waitStatus('当前环境');
 assert.equal(await p.evaluate(()=>document.querySelector(".wqfans").scrollWidth>document.querySelector(".wqfans").clientWidth+1),false);
 await exitFan();
 assert.deepEqual(errors,[]);
 assert.deepEqual(posts,['benefits','coach','benefits','speech']);
 console.log('UI gates OK: public arena, no cloud I/O before approval, latest changes, navigation, cloud write and read, QA + safety, voice, 320px layout. SDK and model replies are simulated.')
}catch(e){
 console.log('last gate',await p.locator('[data-fan=status]').allInnerTexts(),await get(),posts);
 await shot('fan-failure');throw e;
}finally{await browser.close();await srv.close()}
import {strict as assert} from 'node:assert';
import {chromium} from 'playwright-core';
import {preview} from 'vite';
import {mkdirSync} from 'node:fs';
const server=await preview({base:'/toy/wanqi-studio/',preview:{host:'127.0.0.1',port:4352}});
const browser=await chromium.launch({channel:'msedge'});
const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
p.setDefaultTimeout(16000);
const errors=[],outgoing=[];
p.on('pageerror',e=>{errors.push(e.message); console.log('error',e.message)});
p.on('request',r=>{if(r.method()==='POST')outgoing.push(new URL(r.url()).pathname)});
mkdirSync('.reports',{recursive:true});
await p.addInitScript(()=>{
  const image=document.createElement('canvas');image.width=image.height=800;
  const d=image.getContext('2d');
  let moves=[],hide=false,shift=0;
  window.setBoard=(list,hidden=false,dx=0)=>{moves=list;hide=hidden;shift=dx};
  window.toy={
    async requestCamera(o){
      window.asked=o.facingMode;
      window.seen=0;
      const refresh=()=>{
        d.fillStyle='#ecbe82';d.fillRect(0,0,800,800);d.fillStyle='#52351a';
        for(let i=50;i<=750;i+=50){
          d.fillRect(i+shift,50,2,700);d.fillRect(50+shift,i,700,2)
        }
        for(const [x,y,k] of moves){
          d.beginPath();d.fillStyle=k>0?'black':'white';d.arc(x*50+50+shift,y*50+50,21,0,7);d.fill();
        }
        if(hide){d.fillStyle='#121719';d.fillRect(0,0,800,800)}
        window.seen++;
      };
      refresh();
      window.t=setInterval(refresh,70);
      return window.videoStream=image.captureStream(12)
    },
    stopMedia(media){clearInterval(window.t);window.released=media===window.videoStream;for(const track of media.getTracks())track.stop()}
  };
  localStorage.setItem("wq2-settings",JSON.stringify({mode:"lite",power:"normal",ms:300,voice:false}))
});
const ui=x=>p.locator('[data-v="'+x+'"]'),click=x=>ui(x).click(),act=x=>p.locator('[data-act="'+x+'"]:visible').first().click();
const screen=async name=>p.screenshot({path:'.reports/'+name+'.png',fullPage:false});
try{
  await p.goto(server.resolvedUrls.local[0]+'index.html');
  await p.click('[data-hub=scan]');
  await screen('source');
  await click('debug');await click('check');
  assert.match(await ui('checks').textContent(),/通过 15/);
  const download=p.waitForEvent('download');await click('save-report');
  const file=await download;
  const content=await (await import('node:fs/promises')).readFile(await file.path(),'utf8');
  assert(!/https?:\/\/|data:image|token=|session=/.test(content));
  assert(content.includes("定位自测"));
  await click("debug");
  for(const kind of ["go:9","go:13","go:19","renju:15","gomoku:15"]){
    await ui('kind').selectOption(kind);
    await p.waitForFunction(k=>document.querySelector('[data-v=kind]')?.value===k,kind);
    await click('sample');
    await ui('review').waitFor();
    assert.match(await p.innerText('.wqv-msg'),/黑 4 · 白 4/);
    if(kind==="gomoku:15"){
      await p.waitForFunction(()=>document.querySelector('[data-v=tip]').textContent.includes('推荐'));
      await screen('demo');await click("overlay");await screen('original');
      await click("overlay");await click('digital');await screen('digital');
      await click("debug");await p.click(".wqv-view canvas");await screen('diagnostic');
      assert.match(await ui('info').textContent(),/列.*行/);await click("debug");
    }
    await click('back');await click('again');
    console.log(kind,'synthetic self-check OK')
  }
  await ui('automatic').check();
  await click('flipcam');await click('camera');
  await ui('review').waitFor();
  assert(await p.evaluate(()=>window.asked==='user'));
  assert.equal(await ui('track').getAttribute('aria-pressed'),'true');
  const set=(moves,hide=false,shift=0)=>p.evaluate(x=>setBoard(...x),[moves,hide,shift]);
  const move1=[[7,7,1]],move2=[...move1,[8,7,-1]];
  const count=async n=>p.waitForFunction(n=>document.querySelectorAll('[data-v=timeline] span').length===n,n);
  await set([[6,6,-1]]);
  await p.waitForFunction(()=>document.querySelector('.wqv-msg').textContent.includes('未匹配'));
  await count(0);
  await set(move1);await count(1);
  await set(move1,true);
  await p.waitForFunction(()=>document.querySelector('.wqv-msg').textContent.includes('暂停更新'));
  await count(1);
  await set(move2,false,19);await count(2);
  await screen('tracked');
  await click("undo");await count(1);
  await click("track");await count(2);
  await click("checkpoint");
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("wq2-lib"))[0].moves.length),2);
  await p.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
  assert(await p.evaluate(()=>window.released && window.videoStream.getVideoTracks()[0].readyState==="ended"));
  await click('confirm');
  await p.waitForFunction(()=>document.querySelector('#turn').textContent==="第 2 手");
  await act("back");assert.equal(await p.innerText('#turn'),'第 1 手');
  assert.deepEqual(errors,[]);assert.deepEqual(outgoing,[]);
  console.log("Autotrack, wrong side, occlusion, re-localisation, undo, record, camera release, replay passed.");
} catch(e){
 console.log('state',await p.locator('.wqv-msg').allTextContents(),await ui('info').allTextContents());
 await screen('failure');throw e
}finally{await browser.close();await server.close()}
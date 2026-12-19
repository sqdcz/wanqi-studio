import {chromium} from "playwright-core";
import {startArena} from "./server/arena.mjs";
import {strict as assert} from "node:assert";
import {mkdtempSync,rmSync,writeFileSync,readFileSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {randomBytes,createHash} from "node:crypto";
import {createServer} from "node:net";
const remote=process.env.WQ_VERIFY_SITE, browser=await chromium.launch({channel:"msedge",headless:true});
const repro=mkdtempSync(join(tmpdir(),'wanqi-status-'));
const key=remote?readFileSync('.private/enter.txt','utf8').trim():randomBytes(16).toString("hex");
let local,page,guard;
const err=[],warn=[];
try{
 let url=remote;
 if(!remote){
  const ln=createServer();await new Promise(r=>ln.listen(0,'127.0.0.1',r));
  const {port}=ln.address();await new Promise(r=>ln.close(r));
  const origin="http://127.0.0.1:"+port;
  const accessFile=join(repro,"invite");
  writeFileSync(accessFile,createHash("sha256").update(key).digest("hex"));
  local=await startArena({port,site:{origin,accessFile,secure:false},file:join(repro,'test.json')});
  url=origin+"/";
 }
 mkdirSync('.reports',{recursive:true});
 const p=page=await browser.newPage({viewport:{width:375,height:820},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(45000);
 p.on("pageerror",e=>err.push(e.message));
 p.on("response",r=>{if(r.status()>=400)err.push(new URL(r.url()).pathname+' '+r.status())});
 p.on('console',m=>{if(m.type()==='error')warn.push(m.text().slice(0,90))});
 const go=async a=>p.locator(a).first().click(),act=a=>go('[data-act="'+a+'"]:visible'),hub=a=>go('[data-hub="'+a+'"]:visible');
 const shot=async name=>p.screenshot({path:'.reports/'+name+'.png',fullPage:false});
 await p.goto(url,{waitUntil:'domcontentloaded'});
 await p.fill("#code",key);await p.click("form button");await p.waitForSelector('.scenery');
 await hub('mine');await hub('diagnose');
 await p.waitForFunction(()=>!document.querySelector('[data-check=run]').disabled);
 const summary=await p.innerText('[data-check=rows]');
 console.log(summary);
 assert(summary.includes('8 / 8'));assert(summary.includes('Rapfi 已返回合法落点'));
 await shot('diagnose');
 await act('testcam');await p.waitForSelector('.wqv-debug');
 await p.click('[data-v=debug]');await p.click('[data-v=sample]');
 await p.waitForFunction(()=>document.querySelector('[data-v=tip]').textContent.includes('推荐'));
 console.log('AR',await p.innerText('[data-v=tip]'));await shot('realview');
 await p.click('[data-v=close]');
 for (const [k,name] of Object.entries({gomoku:'Rapfi',renju:'Rapfi',xiangqi:'葵花鱼',go:'KataGo',chess:'Stockfish',reversi:'轻量',ttt:'轻量',connect4:'轻量'})){
  await act('game-'+k);
  await p.waitForSelector('#best:enabled');
  let actual=await p.innerText('#engine');
  if(!actual.includes(name))throw Error(k+' '+actual);
  console.log(k,actual,(await p.innerText('#results .lead strong')));
  await act("best");await p.waitForSelector('#best:enabled');
  assert.equal(await p.innerText('#turn'),'第 1 手');
  if(k==='xiangqi')await shot('online-xiangqi');
 }
 await act('game-gomoku');await p.waitForSelector('#best:enabled');
 await act("coach");await go('[data-coach=tab3]');await shot("voice");
 if(remote){
   assert.equal(await p.locator(".cc-voice").inputValue(),"wanqi-melo");
   const reply=p.waitForResponse(r=>r.url()===url+'speech',{timeout:60000});
   await go('[data-coach=demo]');
   const audio=await reply;
   console.log('speech status',audio.status(),audio.headers()['content-type']);
   assert.equal(audio.status(),200);
   const sample=await audio.body();assert(sample.length>5000);writeFileSync('.reports/move.mp3',sample);
   assert(await p.evaluate(async data=>{let ctx=new AudioContext();const snd=await ctx.decodeAudioData(new Uint8Array(data).buffer);await ctx.close();return snd.duration>1.0&&snd.duration<20},Array.from(sample)));
   await go('[data-coach=tab4]');await p.fill('.cc-input','解释引擎当前建议的第一手，为什么这样走？');
   const answer=p.waitForResponse(r=>r.url()===url+'coach',{timeout:85000});
   await go('[data-coach=private]');
   const resp=await answer;
   console.log('coach status',resp.status());assert.equal(resp.status(),200);
   const data=await resp.json();
   console.log('model',data.source,data.text.slice(0,135));
   assert.ok(data.text.length>3);await p.waitForSelector('.cc-log .cc-mine');
   await shot("coach-online");
 }
 await go('[data-coach=close]');await act('home');
 for(const width of [320,360,393,768,1024,1366]){
   await p.setViewportSize({width,height:width>800?900:825});
   for(const s of ['home','battle','learn','mine']){
    await hub(s);
    let extra=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    if(extra>1)throw Error('overflow on '+s+' at '+width+' by '+extra);
   }
 }
 console.log('Screen widths OK, warnings',warn.slice(0,2));
 assert.deepEqual(err,[]);
} catch(e){
 console.error(String(e.stack).split('\n').slice(0,4).join(' ').replaceAll(key,'[redacted]').slice(0,380),err.slice(0,4));
 if(page&&await page.locator('#lobby').count())await page.screenshot({path:'.reports/problem.png'});
 process.exitCode=1;
}finally{
 await browser.close();await local?.close();if(resolve(repro).startsWith(join(tmpdir(),'wanqi-status-')))rmSync(repro,{recursive:true,force:true});
}
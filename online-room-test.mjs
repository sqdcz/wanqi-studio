import {chromium} from 'playwright-core';
import {createServer} from 'node:net';
import {startArena} from './server/arena.mjs';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const work=mkdtempSync(join(tmpdir(),'wanqi-hall-'));
const errors=[];
const remote=process.env.WQ_PUBLIC_SITE;
const readOnly=process.argv.includes('--status-only');
let service,origin,url=remote,browser,a,b,c;
const partner="https://www.bilibilitoy.com";
const shot=(p,key)=>p.screenshot({path:'.reports/'+key+'.png'});
const press=(p,k)=>p.locator('[data-net="'+k+'"]:visible').click();
const go=(p,k)=>p.locator('[data-hub="'+k+'"]:visible').first().click();
const see=(p,word)=>p.getByText(word,{exact:false}).first().waitFor();
async function visit(width=390,hash=''){
 const p=await browser.newPage({viewport:{width,height:820},hasTouch:true,isMobile:true});
 p.setDefaultTimeout(remote?47000:19000);
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url+hash,{waitUntil:'domcontentloaded'});
 await p.waitForSelector("meta[name=wanqi-public]",{state:'attached'});
 await p.waitForSelector("#lobby .scenery");
 return p;
}
async function setup(){
 if(!url){
   const bind=createServer();
   await new Promise(ok=>bind.listen(0,'127.0.0.1',ok));
   const {port}=bind.address();await new Promise(ok=>bind.close(ok));
   origin='http://127.0.0.1:'+port;
   service=await startArena({port,file:join(work,'test.json'),publicSite:{origin},origins:[partner]});
   url=origin+'/';
 }else origin=new URL(url).origin;
 mkdirSync('.reports',{recursive:true});
 browser=await chromium.launch({channel:'msedge',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
}
async function check(){
 await setup();
 a=await visit();
 await shot(a,'public-'+(remote?'live':'local'));
 await go(a,'mine');await go(a,'cloud');await a.click('#cUpload');
 assert(await a.locator('.fan-go').isVisible());
 await a.click('[data-fan=close]');await a.click('#cClose');
 await go(a,'benefits');await a.click('[data-fan=close]');
 await go(a,'home');await go(a,'pick-gomoku');await a.waitForSelector('#best:enabled');assert.match(await a.innerText('#engine'),/云端.*Rapfi/);
 await a.locator('[data-act=home]:visible').first().click();
 await go(a,'scan');await a.click('[data-v=camera]');await a.click('[data-v=debug]');
 await a.waitForFunction(()=>/预览 [1-9]/.test(document.querySelector('[data-v=info]').innerText));
 await a.click('[data-v=close]');await a.locator('[data-act=home]:visible').first().click();
 await go(a,'quick');assert(!await a.isVisible('#netNick'));assert(!await a.isVisible('#netUrl'));assert(!await a.locator('#netAccess').count());
 await press(a,'rank');await see(a,'真人积分榜');await press(a,'back');
 console.log('Public entry, guest rankings, AR permission simulation, hosted engine and fan link OK');
 if(readOnly)return;
 if(!remote){
   b=await visit(360);await go(b,'quick');
   await press(a,'quick');await see(a,'正在匹配');await press(b,'quick');
   await see(a,'轮到你了');await see(b,'等待对方走棋');
   await a.locator('.arena canvas').click();
   await see(b,'轮到你了');
   await press(b,'resign');await press(b,'yesresign');await see(a,'保存并复盘');
   await press(a,'rank');await a.waitForSelector('.netstat');assert.equal(await a.locator('.netstat').count(),2);
   await press(a,'back');await press(a,'leave');await press(b,'leave');await b.close();
   console.log('Public pairing, result and rankings isolated OK')
 }
 await press(a,'create');await see(a,'等待加入');
 const code=(await a.innerText('.arena h2')).match(/\d{6}/)[0];
 assert(await a.isVisible('[data-net=invite]'));
 b=await visit(360,'#join='+code);
 await b.waitForSelector('#netCode');
 assert.equal(await b.inputValue('#netCode'),code);assert.equal(new URL(b.url()).hash,"");
 await press(b,'join');await see(b,'等待对方走棋');
 const watchCode=(await a.innerText('[data-net=share]')).split(' ').at(-1);
 c=await visit(350,'#watch='+watchCode);await c.waitForSelector('#netCode');assert.equal(await c.inputValue('#netCode'),watchCode);
 await press(c,'watch');await see(c,'观战席');
 await a.locator('.arena canvas').click();
 await see(b,'轮到你了');await see(c,'第 1 手');assert.equal(await c.locator('[data-net=resign]').count(),0);
 await shot(b,'public-game');
 await press(b,'resign');await press(b,'yesresign');
 await see(a,'保存并复盘');await see(c,'保存并复盘');
 await press(b,'rematch');await see(a,'对手邀你再战');await press(a,'rematch');await see(b,'轮到你了');
 await see(c,'第 2 局');await press(c,'leave');
 await press(a,'resign');await press(a,'yesresign');
 await see(b,'保存并复盘');await press(b,'review');await see(b,'第 0 手');
 assert.deepEqual(errors,[]);
 console.log('Invitation, watch link, synchronized move, non-rated result, rematch, replay OK')
}
try{await check()}catch(e){console.log('Errors',errors,e.message.slice(0,190),e.stack.split('\n').filter(l=>l.includes('online-room-test')).slice(-2));if(a&&!a.isClosed())await shot(a,'public-issue');process.exitCode=1}finally{
 await browser?.close();await service?.close();
 if(resolve(work).startsWith(join(tmpdir(),'wanqi-hall-')))rmSync(work,{recursive:true,force:true})
}

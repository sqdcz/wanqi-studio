import {strict as assert} from "node:assert";
import {randomBytes, createHash} from 'node:crypto';
import {readFileSync, writeFileSync, mkdtempSync, readdirSync, rmSync, mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import {chromium} from 'playwright-core';
import {startArena} from './server/arena.mjs';
import WebSocket from "ws";
const remote=process.env.WQ_VERIFY_SITE;
const verifyLive=process.argv.includes('--read-only');
const portProbe=createServer();
const dir=mkdtempSync(join(tmpdir(),'wanqi-private-test-'));
const authCode=remote?readFileSync('.private/enter.txt','utf8').trim():randomBytes(16).toString('hex');
const gateFile=join(dir,'access.sha256');
const toyOrigin="https://www.bilibilitoy.com";
let server,browser;
const errors=[];
const print=e=>console.error(String(e.stack).split('\n').find(l=>l.includes('private-test.mjs:'))?.trim(),e.name,String(e.message).split('\n')[0].slice(0,115).replaceAll(authCode,'[removed]'));
async function setup(){
  if(remote)return remote;
  await new Promise(ok=>portProbe.listen(0,'127.0.0.1',ok));
  const {port}=portProbe.address();
  await new Promise(ok=>portProbe.close(ok));
  const origin='http://127.0.0.1:'+port;
  writeFileSync(gateFile,createHash('sha256').update(authCode).digest('hex'));
  server=await startArena({port,origins:[toyOrigin],file:join(dir,'members.json'),site:{secure:false,origin,accessFile:gateFile}});
  return origin+'/';
}
async function check(){
  const site=await setup();
  mkdirSync('.reports',{recursive:true});
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  async function visit(width=390){
    const p=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    p.setDefaultTimeout(remote?50000:14000);
    p.on('pageerror',e=>errors.push(e.message));
    if(remote){
      p.on('console',m=>{if(['error','warning'].includes(m.type()))console.log('Browser',m.text().replaceAll(authCode,'***').slice(0,260))});
      p.on('requestfailed',req=>console.log('request failed',new URL(req.url()).pathname, req.failure()?.errorText));
      p.on('response',r=>{if(r.status()>=400||r.url().includes('/pro/'))console.log('resource',new URL(r.url()).pathname, r.status(), r.headers()['content-type'])})
      p.on('worker',w=>console.log('worker',new URL(w.url()).pathname))
    }
    await p.goto(site,{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#code');
    assert.equal(await p.locator('script[src]').count(),0);
    if(!remote)assert.equal((await p.request.get(new URL('lobby.svg',site).href)).status(),401);
    await p.screenshot({path:'.reports/access.png'});
    await p.fill('#code',authCode);
    await p.click('form button');
    await p.waitForSelector('#lobby .scenery');
    assert.equal(await p.locator('meta[name=wanqi-private]').count(),1);
    assert.ok(await p.evaluate(()=>window.isSecureContext));
    return p;
  }
  const a=await visit();
  console.log('Private site: login + secure context OK');
  if(remote)await a.screenshot({path:'.reports/online.png',fullPage:true});
  const hub=(p,a)=>p.locator('[data-hub="'+a+'"]').first().click();
  const net=(p,n)=>p.click('[data-net="'+n+'"]');
  const txt=(p,s)=>p.getByText(s,{exact:false}).first().waitFor();
  await hub(a,'pick-gomoku');
  await a.waitForSelector('#best:enabled',{timeout:90000});
  let engine=await a.innerText('#engine');
  if(!/Rapfi/.test(engine)){
    console.log('Initial advice', (await a.innerText('#results')).slice(0,90));
    await a.locator('[data-act=settings]').first().click();
    console.log('Power',await a.innerText('.meter'));
    await a.selectOption('#power','normal');await a.click('[data-act=set]');
    await a.waitForSelector('#best:enabled',{timeout:90000});
    engine=await a.innerText('#engine')
  }
  if(!/云端.*Rapfi/.test(engine)) throw Error('Unexpected engine: '+engine);
  await a.click('#best');await a.waitForSelector('#best:enabled',{timeout:90000});
  await a.locator('[data-act=home]:visible').first().click();
  await hub(a,'scan');
  await a.click('[data-v=camera]');
  await a.locator('.wqv canvas:visible').waitFor();
  await a.click('[data-v=debug]');
  await a.waitForFunction(()=>/预览 [1-9]/.test(document.querySelector('[data-v=info]').textContent));
  await a.click('[data-v=close]');
  await a.locator('[data-act=home]:visible').first().click();
  console.log('Private site: Rapfi + media stream + debug OK');
  if(!verifyLive){
    const b=await visit(360);
    const toCloud=async p=>{await hub(p,'mine');await hub(p,'cloud');await p.waitForSelector('.vault')};
    await toCloud(a);
    await a.check('#progressSync');await a.click('#cUpload');await txt(a,'已上传');
    const pin=await a.inputValue('[data-vault=input]');
    assert.ok(pin.length===43);
    if(!remote){
      const files=readdirSync(join(dir,'vaults'));assert.equal(files.length,1);
      const encoded=readFileSync(join(dir,'vaults',files[0]),'utf8');
      assert(!encoded.includes('gomoku')&&!encoded.includes(pin)&&!encoded.includes("wanqi_v3"));
    }
    await a.click('#cClose');
    await toCloud(b);
    await b.locator('.vault summary').click();
    await b.fill('[data-vault=input]',pin);
    await b.check('#progressSync');await b.click('#cDownload');await txt(b,'已合并到本机');
    assert.equal(await b.evaluate(()=>JSON.parse(localStorage.getItem('wq2-lib'))[0].moves.length),1);
    await b.click('#cClose');
    console.log('Cloud: distinct devices, encrypted save and restore OK');
    await hub(a,'battle');await hub(b,'battle');
    await hub(a,'quick');await hub(b,'quick');
    for(const [p,nick] of [[a,'验收甲'],[b,'验收乙']]){
      assert.equal(await p.inputValue('#netUrl'),site.replace(/^http/,'ws')+'arena');
      await p.fill('#netNick',nick);
    }
    await net(a,'quick');await txt(a,'正在匹配');await net(b,'quick');await txt(a,'轮到你了');
    await a.locator('.arena canvas').click();await txt(b,'轮到你了');
    await net(b,'resign');await net(b,'yesresign');await txt(a,'保存并复盘');
    await net(a,'rank');await a.waitForSelector(".netstat");await txt(a,'验收乙');
    assert((await a.locator('.netstat').count())>=2);
    await net(a,'back');await net(a,'leave');await net(b,'leave');
    await net(a,'create');await txt(a,'等待加入');
    const code=(await a.innerText('.arena h2')).match(/\d{6}/)[0];
    await b.fill('#netCode',code);await net(b,'join');await txt(b,'等待对方走棋');
    await net(b,'resign');await net(b,'yesresign');await txt(a,'保存并复盘');
    await net(a,'leave');await net(a,'exit');
    await b.close();
    console.log('Match, synchronized move, ratings, private invite OK');
    await new Promise((resolve,reject)=>{
      const ws=new WebSocket(site.replace(/^http/,'ws')+'arena',{origin:toyOrigin});
      const t=setTimeout(()=>{ws.terminate();reject(Error('Toy WS timeout'))},15000);
      ws.on('error',reject);
      ws.on('open',()=>ws.send(JSON.stringify({type:'hello',nick:'预览访客',kind:'xiangqi',access:authCode})));
      ws.on('message',d=>{
        const m=JSON.parse(d);if(m.type==='idle'){clearTimeout(t);ws.close();resolve()}
      })
    });
    console.log('WSS with explicitly configured Toy origin and valid invite OK');
  }
  await hub(a,'mine');await hub(a,'lock');await a.waitForSelector('#code');
  assert.equal(errors.length,0);
  console.log('Logout OK. No uncaught browser errors.');
}
try{await check()}catch(e){print(e);process.exitCode=1}finally{
 await browser?.close();await server?.close();
 if(resolve(dir).startsWith(join(tmpdir(),'wanqi-private-test-')))rmSync(dir,{recursive:true,force:true})
}
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const target="https://www.bilibili.com/toy/wanqi-studio/index.html";
const b=await chromium.launch({channel:"msedge",args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
const desktop=process.argv.includes("--desktop");
const p=await b.newPage({viewport:desktop?{width:1390,height:920}:{width:390,height:844},isMobile:!desktop,hasTouch:!desktop,deviceScaleFactor:1});
p.setDefaultTimeout(24000);p.setDefaultNavigationTimeout(65000);
mkdirSync(".reports",{recursive:true});
const mode=desktop?"desktop":"mobile";
let app;
const safeLink=s=>{try{let u=new URL(s);return u.origin+u.pathname.slice(0,145)}catch{return "invalid"}};
p.on('response',r=>{if(r.url().includes('wanqi-studio')&&(/\.wasm|worker\.js|index\.html|index-[\w-]+\.js/.test(r.url())||r.status()>=400))console.log(r.status(),safeLink(r.url()))});
p.on('pageerror',e=>console.log('page error',e.name,e.message.replace(/https?:\/\/\S+/g,'').slice(0,95)));
p.on('requestfailed',r=>{if(r.url().includes("wanqi-studio"))console.log('failed',safeLink(r.url()),r.failure()?.errorText)});
p.on('console',m=>{if(m.type()==="error"&&(/WebAssembly|Content Security|worker|importScripts/i.test(m.text())))console.log("runtime",m.text().replace(/https?:\/\/\S+/g,'').slice(0,120))});
try{
 const r=await p.goto(target,{waitUntil:'domcontentloaded'});
 console.log('Public page',r.status(),await p.title());
 for(let i=0;i<35&&!app;i++){
   for(const f of p.frames())if(await f.locator('#lobby .scenery').count().catch(()=>0)){app=f;break}
   if(!app)await p.waitForTimeout(1000)
 }
 console.log('frame addresses',p.frames().map(f=>safeLink(f.url())).slice(0,8));
 await p.screenshot({path:'.reports/toy-'+mode+'.png'});
 if(!app){console.log('public state', (await p.locator('body').innerText()).slice(0,198));throw Error('Public page did not show game lobby')}
 console.log("App state",await app.locator('.heroText').innerText(),await app.evaluate(()=>({origin:location.origin,api:!!window.toy?.requestCamera,secure:isSecureContext,cloud:!!window.toy?.getCloudStorage,embed:self!==top})));
 await app.locator('[data-hub=scan]').first().click();
 await app.locator('[data-v=debug]').click();await app.locator('[data-v=check]').click();
 const result=await app.locator('[data-v=checks]').innerText();
 console.log(result);assert.match(result,/通过/);
 await app.locator('[data-v=debug]').click();await app.locator('[data-v=sample]').click();
 await app.waitForFunction(()=>/推荐|确认后分析/.test(document.querySelector('[data-v=tip]')?.textContent||''),undefined,{timeout:105000});
 console.log('public AR',await app.locator('.wqv-msg').innerText(),await app.locator('[data-v=tip]').innerText());
 await p.screenshot({path:'.reports/toy-'+mode+'-ar.png'});
 await app.locator('[data-v=close]').click();
 await app.locator('#best:enabled').waitFor({timeout:105000});
 console.log('public engine',await app.innerText('#engine'));
 await app.locator('#best').click();
 assert.equal(await app.innerText('#turn'),'第 1 手');
 console.log('Public first move OK');
 await p.screenshot({path:'.reports/toy-'+mode+'-board.png'});
} catch(e){console.log('test status',e.name,e.message.split('\n')[0].slice(0,140));process.exitCode=1}finally{await b.close()}

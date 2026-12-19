import {privateSite,remoteArena,roomFetch,roomReady,publicEdition,isToy} from "./hosting.js";
import {metrics,capacity} from "./power.js";
import {selfCheck} from "./camera-tools.js";
import {game,types} from "./games.js";
import {proNames} from "./pro.js";

export function diagnostics({settings,modal,btn}){
 const w=document;
 const id=k=>w.querySelector('[data-check="'+k+'"]');
 modal('运行诊断',`<section class="sys-check"><div class="sys-head"><strong>万棋 3.2</strong><span>${privateSite?"私人棋室":isToy?"B 站 Toy":publicEdition?"公共棋室":"独立网页"}</span></div>
 <p>自检不打开相机，不读取棋谱。连接棋室后会用空棋盘测试一次引擎。</p>
 <div data-check="rows"></div><p class="sys-status" data-check="status" role="status"></p>
 <div class="netrow"><button data-check="run" class="green">重新检测</button><button class="outline" data-check="copy">复制报告</button></div>
 <textarea hidden readonly aria-label="可复制的检查报告"></textarea>
 <div class="netrow">${btn("testcam","相机调试","outline")}${btn("settings","分析设置","outline")}</div></section>`);
 const rows=id('rows'),status=id('status'),button=id('run'),area=w.querySelector('.sys-check textarea');
 const reports=[];
 function row(name,value,mode="pass"){
  if(!rows.isConnected)return;
  const item=w.createElement("div");item.className="sys-row "+mode;
  const k=w.createElement("b"),v=w.createElement("span");k.textContent=name;v.textContent=value;
  item.append(k,v);rows.append(item);reports.push(name+"　"+value)
 }
 async function run(){
  if(button.disabled)return;
  area.hidden=true;button.disabled=true;
  rows.replaceChildren();reports.length=0;status.textContent='正在检查…';
  try{
    const device=capacity(settings.power);
    row("设备策略",({eco:"省电",normal:"均衡",boost:"性能"})[device]+" · "+(metrics.cores||"未知")+" 核",'info');
    row("访问环境",(isSecureContext?"安全上下文":"请用 HTTPS 或本机地址")+" · "+(self===top?"独立页":"嵌入页"),isSecureContext?'pass':'warn');
    const sdk=typeof window.toy?.requestCamera==="function";
    const browser=!!navigator.mediaDevices?.getUserMedia;
    let policy,permission="";
    try{policy=(document.permissionsPolicy||document.featurePolicy)?.allowsFeature?.('camera')}catch{}
    try{permission=(await navigator.permissions.query({name:'camera'})).state}catch{}
    row("相机接口",sdk?'Toy SDK':browser?"浏览器相机":"请用拍照或相册",browser||sdk?"pass":"warn");
    row("原生权限",policy===false?"嵌入策略限制":({granted:"已允许",prompt:"点击打开时询问",denied:"已拒绝，请检查系统权限"})[permission]||"由系统决定",permission==='denied'||policy===false?"warn":"info");
    try{const result=selfCheck();row("视觉算法",result.replace("定位自测 · ",""),result.includes("通过 15")?"pass":"warn")}catch{row("视觉算法","请改用手动标角","warn")}
    let count=0;
    for(const [k,[,size]] of Object.entries(types)){const g=game(k,size);const s=g.initial(),m=g.moves(s)?.[0];if(m&&g.play(s,m))count++}
    row("棋规自测",count+" / "+Object.keys(types).length+" 种已走子",count===Object.keys(types).length?"pass":"warn");
    row('本机运行时',typeof WebAssembly==="object"&&typeof Worker==="function"?"WASM 与 Worker 可用":"功能受限，建议棋室计算",typeof WebAssembly==="object"&&typeof Worker==="function"?'pass':'warn');
    row("分析记录",metrics.requested?(metrics.source in proNames?proNames[metrics.source]:metrics.source.length>0&&Object.values(proNames).some(n=>metrics.source.endsWith(n))?metrics.source:metrics.source==="轻量搜索"?"轻量搜索":"已完成")+" · "+metrics.elapsed+" ms":"尚未计算","info");
    let storage=false;
    try{const key="wq-check-"+Date.now();localStorage.setItem(key,'1');storage=localStorage.getItem(key)==='1';localStorage.removeItem(key)}catch{}
    row("本机存档",storage?"可读写":"存储不可用，建议导出",storage?"pass":"warn");
    row("本机语音",window.speechSynthesis?(speechSynthesis.getVoices().filter(v=>/^(zh|cmn)/i.test(v.lang)).length+" 个中文音色，部分设备需等待加载"):"未提供","info");
    row("云棋谱",publicEdition?(isToy?"B 站存档 · 需核验":"请在 B 站万棋中核验"):privateSite?"棋室加密存档":window.toy?.getCloudStorage?"Toy 接口已加载，权限待实际同步验证":"可导出本机棋谱","info");
    if(roomReady()){
      try{
        const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),15000);
        try{
          const started=performance.now();
          const r=await roomFetch('status',{body:'{}',signal:ctrl.signal});
          if(!r.ok)throw Error();
          const meta=await r.json();
          row(publicEdition?"公共棋室":"私人棋室",'已连接 · '+Math.round(performance.now()-started)+' ms');
          row("教练服务",[meta.voice?'MeloTTS':'系统音色',meta.coach?'Qwen3':'规则讲解'].join(" · "),'info');
          const board=game('gomoku',15).initial();
          const test=await roomFetch('compute',{body:JSON.stringify({kind:'gomoku',b:board.b,t:1,ms:150}),signal:ctrl.signal});
          const result=test.ok?(await test.json()).lines?.[0]:null;
          row("云端试算",result&&game('gomoku',15).play(board,result)?"Rapfi 已返回合法落点":"暂不可用，可改本机",result?"pass":"warn")
        }finally{clearTimeout(timeout)}
      }catch{row(publicEdition?"公共棋室":"私人棋室","连接失败或登录过期","warn")}
    }else row("联机入口",remoteArena?"已配置":"可在对战大厅设置","info");
    if(w.querySelector('.sys-check .warn'))status.textContent="请检查橙色提示，其他功能仍可使用。";
    else status.textContent="检查完成。实拍效果需打开相机查看。";
  }catch{status.textContent="部分检查未完成，可重新检测。"}finally{button.disabled=false}
 }
 button.onclick=run;
 id("copy").onclick=async()=>{
  const report=["万棋 3.2 · 运行诊断",...reports].join("\n");
  try{await navigator.clipboard.writeText(report);status.textContent="诊断报告已复制。"}catch{area.value=report;area.hidden=false;area.focus();area.select();status.textContent="已选中文本，可手动复制。"}
 };
 run();
}

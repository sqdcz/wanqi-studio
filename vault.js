import {roomFetch} from './hosting.js';
// One random sync code per private library. Only encrypted data and an opaque id leave the device.
const keyName="wanqi-vault-v1";
const utf8=new TextEncoder();
const domain=utf8.encode("wanqi / personal library / v1");
function encode(bytes){
  let value="";
  for(let i=0;i<bytes.length;i+=16384)value+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(value).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
function decode(txt){
  return Uint8Array.from(atob(txt.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
}
async function vault(code){
  if(!globalThis.crypto?.subtle)throw Error("需要支持本机加密的 HTTPS 浏览器。");
  if(!/^[a-zA-Z0-9_-]{43}$/.test(code)||encode(decode(code))!==code)throw Error("个人同步码格式不正确，请完整复制原设备的同步码。");
  const bytes=decode(code);
  const idBytes=await crypto.subtle.digest("SHA-256",new Uint8Array([...domain,...bytes]));
  const id=Array.from(new Uint8Array(idBytes),v=>v.toString(16).padStart(2,"0")).join("");
  const key=await crypto.subtle.importKey("raw",bytes,{name:"AES-GCM"},false,["encrypt","decrypt"]);
  async function request(action,data={}){
    const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),25000);
    try{
      const response=await roomFetch("vault",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id,action,...data}),signal:ctrl.signal,
        credentials:"same-origin",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"
      });
      if(!response.ok)throw Error(({400:"请求无效，未覆盖已有数据。",401:"请刷新网页，重新输入棋室访问码。",413:"棋谱库较大，请先导出本机备份。",409:"另一台设备刚刚修改了存档。请重新合并上传。"})[response.status]||"暂时无法连接棋室存档服务。");
      return await response.json()
    }finally{clearTimeout(timeout)}
  }
  let version, existing;
  return {
    async getCloudStorage(keys){
      const data=await request("read");
      version=data.version;
      existing={};
      if(version){
        try{
          const buf=decode(data.blob);
          const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:buf.subarray(0,12),additionalData:domain},key,buf.subarray(12));
          existing=JSON.parse(new TextDecoder().decode(plain));
        }catch{throw Error("个人存档未通过校验，已停止合并。")}
      }
      return Object.fromEntries(keys.filter(k=>typeof existing[k]==="string").map(k=>[k,existing[k]]))
    },
    async setCloudStorage(values){
      if(!Number.isInteger(version))throw Error("请先读取云棋谱。");
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const bytes=utf8.encode(JSON.stringify({...existing,...values}));
      if(bytes.length>2300000)throw Error("棋谱库较大，请先导出本机备份。");
      const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:domain},key,bytes));
      const content=new Uint8Array(iv.length+cipher.length);
      content.set(iv);content.set(cipher,iv.length);
      await request("save",{version,blob:encode(content)});
    }
  }
}
export function privateLibrary(box,report){
  const first=box.querySelector(".head");
  first.querySelector("h2").textContent="我的云棋谱";
  first.nextElementSibling.textContent="使用私人棋室存档。每位棋友有自己的个人同步码。多人共用棋室访问码，棋谱彼此分开。";
  first.nextElementSibling.nextElementSibling.textContent="上传前在设备上加密。相机画面、服务地址和登录凭据留在本机。";
  first.nextElementSibling.insertAdjacentHTML("afterend",`<details class="vault"><summary>跨设备同步</summary>
  <p>首次上传时自动创建个人同步码。换设备时复制原设备的同步码，粘贴到这里再点「从云端取回」。</p>
  <label>个人同步码<input data-vault="input" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="首次上传可留空" maxlength="70"></label>
  <div class="netrow"><button data-vault="copy" class="outline">复制本机同步码</button><button data-vault="reveal">显示</button></div>
  <small>拿到此码的受邀用户可以读写这份存档。请私下备份，清除浏览器数据后无法找回。切换同步码前请先备份旧码。</small></details>`);
  const input=box.querySelector("[data-vault=input]"),reveal=box.querySelector("[data-vault=reveal]");
  let saved="";
  try{saved=localStorage.getItem(keyName)||""}catch{}
  input.value=saved;
  reveal.onclick=()=>{
    input.type=input.type==="password"?"text":"password";reveal.textContent=input.type==="password"?"显示":"隐藏";
  };
  box.querySelector("[data-vault=copy]").onclick=async()=>{
    if(!saved)return report("本机暂无同步码。请先合并上传一份棋谱。");
    try{await navigator.clipboard.writeText(saved);report("已复制个人同步码，请勿发给其他棋友。")}
    catch{input.value=saved;input.type="text";reveal.textContent="隐藏";input.select();report("已选中同步码，请手动复制。")}
  };
  return async upload=>{
    let code=input.value.trim();
    if(!code){
      if(!upload)throw Error("请先在「跨设备同步」中粘贴已有的个人同步码。");
      if(saved)throw Error("本机已有同步码，请勿清空。重新打开此窗口即可恢复。");
      code=encode(crypto.getRandomValues(new Uint8Array(32)));
      input.value=code;
    }
    if(saved!==code&&upload&&saved)throw Error("切换同步码时，请先从云端取回确认，再上传本机棋谱。");
    const service=await vault(code);
    return {...service,commit(){
      localStorage.setItem(keyName,code);saved=code;input.value=code;
    }}
  };
}
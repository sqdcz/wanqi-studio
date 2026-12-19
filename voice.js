import {verified,modelFetch} from './fans.js';
import {hasFeature,roomUrl,publicEdition} from './hosting.js';
// System speech is always available as the fallback when the browser exposes it.
let epoch = 0,
  pending,
  player,
  blobUrl;
const clips = new Map();
export function proxyUrl(input, path) {
  const u = new URL(input || "http://127.0.0.1:8791/" + path);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(u.hostname))
    )
  )
    throw Error("仅接受 HTTPS 或本机地址，请勿填写密钥");
  return u.href;
}
export function cancelSpeech() {
  epoch++;
  pending?.abort();
  pending = undefined;
  if (player) {
    player.pause();
    player.removeAttribute("src");
    player = null;
  }
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = null;
  window.speechSynthesis?.cancel();
}
function chooseVoice(voices, id) {
  return (
    voices.find((v) => v.voiceURI === id) ||
    voices.find(
      (v) =>
        /^zh[-_]CN/i.test(v.lang) &&
        /natural|neural|晓晓|晓伊|enhanced|premium|自然|精品/i.test(v.name),
    ) ||
    voices.find((v) => /^zh[-_]CN/i.test(v.lang)) ||
    voices.find((v) => /^(zh|cmn)/i.test(v.lang))
  );
}
function nativeSpeech(text, pref, notify) {
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance)
    return notify?.("浏览器未提供语音合成，请使用系统浏览器或配置语音代理。");
  const msg = new SpeechSynthesisUtterance(text),
    v = chooseVoice(synth.getVoices(), pref.voice);
  if (v) msg.voice = v;
  msg.lang = v?.lang || "zh-CN";
  msg.rate = pref.rate;
  msg.pitch = pref.pitch;
  msg.volume = pref.volume;
  msg.onerror = (e) => {
    if (!["interrupted", "canceled"].includes(e.error))
      notify?.("播报未启动，请检查浏览器播放权限与中文音色包。");
  };
  synth.speak(msg);
}
async function synthesize(url, text, pref) {
  const key = JSON.stringify([url, text, pref.rate]);
  if (clips.has(key)) return clips.get(key);
  const job = (pending = new AbortController());
  const timeout = setTimeout(() => job.abort(), pref.voice==="wanqi-melo"?41000:18000);
  try {
    const res = await (pref.voice==="wanqi-melo" && !pref.remote ? modelFetch.bind(null,"speech") : fetch.bind(window,url))({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, rate: pref.rate }),
      signal: job.signal,
      credentials: url===new URL("./speech",document.baseURI).href ? "same-origin":"omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok || !/^audio\//i.test(res.headers.get("Content-Type")))
      throw Error();
    const audio = await res.blob();
    if (!audio.size || audio.size > 2e6) throw Error();
    if (clips.size >= 8) clips.delete(clips.keys().next().value);
    clips.set(key, audio);
    return audio;
  } finally {
    clearTimeout(timeout);
    if (pending === job) pending = undefined;
  }
}
export async function speak(text, pref, notify) {
  cancelSpeech();
  const current = epoch;
  const melo=!pref.remote && pref.voice==="wanqi-melo" && hasFeature("voice");
  if(publicEdition && (pref.remote || (melo&&!verified()))){
    if(melo)notify?.("模型语音需重新核验，已改用系统音色。");
    return nativeSpeech(text,{...pref,voice:""},notify);
  }
  if (!pref.remote && !melo) return nativeSpeech(text, pref, notify);
  try {
    const chunks=[];
    if(melo){
      for(const sentence of text.replace(/\s+/g," ").slice(0,600).match(/[^。！？；]{1,98}[。！？；]?/g)||[]){
        if(chunks.length&&chunks.at(-1).length+sentence.length<=96)chunks[chunks.length-1]+=sentence;
        else chunks.push(sentence)
      }
    }else chunks.push(text.slice(0,600));
    const target=melo?roomUrl("speech"):proxyUrl(pref.tts,"speech");
    for(let i=0;i<chunks.length;i++){
      if(current!==epoch)return;
      const clip=await synthesize(target,chunks[i],pref);
      if(current!==epoch)return;
      blobUrl=URL.createObjectURL(clip);
      const audio=player=new Audio(blobUrl);audio.volume=pref.volume;
      await new Promise((resolve,reject)=>{
        audio.onended=audio.onpause=resolve;
        audio.onerror=()=>reject(Error("audio"));
        audio.play().catch(reject)
      });
      if(current!==epoch)return;
      URL.revokeObjectURL(blobUrl);blobUrl=null;player=null;
    }
  } catch {
    if (current !== epoch) return;
    if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=null;player=null;
    notify?.(melo?"棋室音色暂不可用，已切换系统语音。":"语音代理不可用，已切换系统语音。");
    nativeSpeech(text, pref, notify);
  }
}
export function voiceCommand(raw) {
  const t = raw
    .replace(/[。！、，：:,.!？?\s]/g, "")
    .replace(/^(请|请帮我|帮我|麻烦|麻烦你)+/, "");
  if (/^(返回|上|退回|回到上|后退|撤销|退)一[步手]$|^悔棋$/.test(t))
    return "back";
  if (/^(前进一|下[一1]|恢复一|走下一)[手步]$/.test(t)) return "forward";
  if (/^(回到开局|回到起点|返回开局)$/.test(t)) return "start";
  if (/^(回到最新|回到最后一步|回到末手)$/.test(t)) return "last";
  if (/^(打开相机|打开摄像头|重新识别棋盘|扫描棋盘|识别棋盘)$/.test(t))
    return "camera";
  if (/^(重算|重新分析|重新计算|重新分析棋局)$/.test(t)) return "analyze";
  if (/^(切换语音|切换播报|切换语音播报)$/.test(t)) return "voice";
  if (/^(开始复盘|复盘|打开复盘)$/.test(t)) return "review";
  if (/^(停止朗读|停止播报|停止讲解|安静)$/.test(t)) return "silent";
  return "";
}
let activeListen;
export function listenCommand({ onCommand, toast = () => {} }) {
  if (activeListen) {
    activeListen();
    toast("已结束聆听。");
    return;
  }
  activeListen = listenOnce(
    (text) => {
      const action = voiceCommand(text);
      if (action === "silent") {
        cancelSpeech();
        return toast("已停止播报。");
      }
      if (!["back", "forward", "start", "last", "review","analyze", "camera", "voice"].includes(action))
        return toast("可说“上一步”“回到开局”“回到最新”“复盘”“重新分析”“打开相机”或“切换播报”。");
      toast("已识别 · " + text);
      onCommand(action);
    },
    toast,
    () => {
      activeListen = null;
    },
  );
  return activeListen;
}
export function listenOnce(onText, report, onDone) {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) {
    report("此浏览器不支持语音识别，请键入问题或使用键盘听写。");
    onDone();
    return;
  }
  cancelSpeech();
  let done = false,
    received = false,
    rec,
    timer;
  const end = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    onDone();
  };
  function stop() {
    end();
    rec?.abort();
  }
  try {
    rec = new Speech();
    rec.lang = "zh-CN";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      if (done) return;
      const text = e.results[0][0].transcript.trim();
      received = true;
      end();
      if (text) onText(text);
      else report("没有听清，请重试。");
    };
    rec.onerror = (e) => {
      if (done) return;
      report(
        {
          "not-allowed": "麦克风权限未开启。",
          "service-not-allowed": "浏览器未开放语音识别。",
          "audio-capture": "未发现可用麦克风。",
          "no-speech": "没有听清，请再试一次。",
          network: "语音识别服务无法连接。",
        }[e.error] || "语音识别失败，请使用文字输入。",
      );
      end();
    };
    rec.onend = () => {
      if (!done && !received) report("未收到语音，请再试一次。");
      end();
    };
    report("正在听，请说一句话…");
    timer = setTimeout(() => {
      report("本次聆听已结束。");
      stop();
    }, 15000);
    rec.start();
    if (!done) return stop;
  } catch {
    report("无法打开语音输入，请检查麦克风权限。");
    end();
  }
}

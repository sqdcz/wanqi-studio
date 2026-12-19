import {cameraKinds,referenceBoard,cameraReport,selfCheck,sampleQuality} from "./camera-tools.js";
import {letters} from "./board.js";
import "./vision.css";
import { recognize } from "./detect.js";
import { locate } from "./locate.js";

// Project the unit square onto a clockwise quadrilateral.
function project([a, b, c, d]) {
  const u = b.x - c.x,
    v = d.x - c.x,
    w = a.x - b.x + c.x - d.x;
  const p = b.y - c.y,
    q = d.y - c.y,
    r = a.y - b.y + c.y - d.y;
  const det = u * q - v * p,
    g = (w * q - v * r) / det,
    h = (u * r - w * p) / det;
  return (x, y) => {
    const z = 1 / (1 + g * x + h * y);
    return [
      (a.x + (b.x - a.x + g * b.x) * x + (d.x - a.x + h * d.x) * y) * z,
      (a.y + (b.y - a.y + g * b.y) * x + (d.y - a.y + h * d.y) * y) * z,
    ];
  };
}

// Sample diagonal patches, avoiding grid axes and star points.
function contrasts({ data, width }, cols, rows, size) {
  function patch(x, y, offsets) {
    const samples = [];
    for (const u of offsets)
      for (const v of offsets) {
        const k =
          (Math.floor((y + 0.5 + v) * size) * width +
            Math.floor((x + 0.5 + u) * size)) *
          4;
        if (data[k + 3])
          samples.push((3 * data[k] + 6 * data[k + 1] + data[k + 2]) / 10);
      }
    return samples.sort((a, b) => a - b)[samples.length >> 1];
  }
  return Array.from({ length: cols * rows }, (_, i) => {
    const x = i % cols,
      y = Math.floor(i / cols);
    return (
      patch(x, y, [-0.21, -0.15, -0.1, 0.1, 0.15, 0.21]) -
      patch(x, y, [-0.48, -0.43, 0.43, 0.48])
    );
  });
}

export function openVision({
  kind,
  cols,
  rows,
  state,
  onScan,
  onSwitch,
  onCheckpoint,
  hosted=false,
  onClose,
  suggest,
  game,
  power = "normal",
}) {
  const eco =
    power === "eco" ||
    (power !== "boost" &&
      (navigator.deviceMemory <= 3 || navigator.hardwareConcurrency <= 4));
  const stones = ["gomoku", "renju", "go", "reversi"].includes(kind),
    tiles = kind === "chess" || kind === "reversi",
    size = stones ? (eco ? 30 : 40) : eco ? 60 : 72;
  const title = {
    gomoku: "五子棋",
    renju: "连珠",
    go: "围棋",
    chess: "国际象棋",
    xiangqi: "中国象棋",
    reversi: "黑白棋",
  }[kind];
  const side = tiles ? "白" : "红";
  const label = (n) =>
    !n
      ? "擦除"
      : stones
        ? n > 0
          ? "黑子"
          : "白子"
        : (n > 0 ? side : "黑") +
          (tiles
            ? "王后象马车兵"
            : n > 0
              ? "帅仕相马车兵炮"
              : "将士象马车卒炮")[Math.abs(n) - 1];
  const box = document.createElement("dialog");
  box.className = "wqv";
  box.setAttribute("aria-label", "实景录入");
  box.innerHTML = `<div class="wqv-panel">
    <div class="wqv-head wqv-sticky"><strong>实景棋盘</strong><small>${title} · ${cols} × ${rows}</small><button data-v="debug" aria-pressed="false">调试</button><button data-v="close" aria-label="关闭">×</button></div>
    <div class="wqv-debug" hidden><pre data-v="info"></pre><div class="diag-actions"><button data-v="check">定位自检</button><button data-v="copy">复制诊断</button><button data-v="save-report">保存报告</button></div><small data-v="checks"></small><textarea hidden readonly aria-label="诊断文本"></textarea></div>
    <div class="capture-settings" data-v="config">
      <label>棋种 <select data-v="kind" aria-label="实景棋种"></select></label>
      <button data-v="flipcam">后置相机 ⇄</button>
      <button data-v="sample">试用示例</button>
    </div>
    <div data-v="modes" hidden class="wqv-row"><button data-v="raw">原图</button><button data-v="corrected">校正</button><button data-v="digital">数字棋盘</button><button data-v="overlay" aria-pressed="true">辅助框</button></div>
    <div class="wqv-view"><div data-v="empty"><svg width="56" height="56" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 13V6Q4 4 6 4H13M27 4H34Q36 4 36 6V13M4 27V34Q4 36 6 36H13M27 36H34Q36 36 36 34V27"/><circle cx="20" cy="20" r="8"/></svg><b>让棋盘四角完整入镜</b>尽量正对棋盘，避开反光和遮挡</div>
    <video muted playsinline webkit-playsinline autoplay aria-hidden="true"></video><canvas hidden aria-label="点选四角或修正棋盘"></canvas><span hidden data-v="badge"></span></div>
    <div class="wqv-msg" role="status"></div>
    <div data-v="guide"><label><input type="checkbox" data-v="automatic" checked>网格稳定后自动识别并跟踪</label><span data-v="readiness"></span></div>
    <input type="file" accept="image/*" hidden><input type="file" accept="image/*" capture="environment" hidden>
    <div class="wqv-row" data-v="source"><button data-v="file">选择照片</button><button data-v="photo">系统拍照</button><button class="wqv-main" data-v="camera">打开相机</button></div>
    <div class="wqv-row" data-v="setup" hidden><button data-v="again">换画面</button><button data-v="auto">自动定位</button><button data-v="reset">手动标角</button><button data-v="read" class="wqv-main">识别棋子</button></div>
    <div data-v="review" hidden><div class="wqv-row"><button data-v="turn">切换行棋方</button><small data-v="tip"></small></div>
    <div data-v="timeline" hidden></div>
    <details class="wqv-options"><summary>辅助层与跟踪设置</summary><div>${[
      ["grid", "网格"],
      ["boxes", "检测框"],
      ["names", "名称"],
      ["best", "首选"],
      ["more", "次选"],
      ["pv", "后续变化"],
      ["low", "低分提示"],
      ["lock", "锁定四角"],
    ]
      .map(
        ([id, label]) =>
          `<label><input type="checkbox" data-layer="${id}" ${["pv", "lock"].includes(id) ? "" : "checked"}>${label}</label>`,
      )
      .join(
        "",
      )}</div><label>标记透明度<input type="range" data-v="alpha" min="15" max="100" value="92"></label><small>绿色首选 · 蓝色次选 · 紫色推演 · 橙框待复核</small></details>
    <div class="wqv-tools">${stones ? '<label>灵敏度<input data-v="sens" type="range" min="10" max="75" value="45"></label>' : '<button data-v="restore">恢复原局</button><button data-v="clear">清空</button><button data-v="apply">应用识别</button>'}<button data-v="track">跟踪</button><button data-v="rescan">重识别</button></div>
    <small data-v="recognition"></small><button hidden data-v="checkpoint">保存跟踪棋谱</button><div class="wqv-pens"></div><div class="wqv-row"><button data-v="back">重调四角</button><button data-v="undo">撤销</button><button data-v="confirm" class="wqv-main">确认局面</button></div></div>
    <small>图像仅留在本机 · ${hosted?"棋室仅接收棋局":"本机分析"} · 请核对行棋方</small></div>`;
  const $ = (s) => box.querySelector(s),
    el = (n) => $(`[data-v="${n}"]`),
    say = (t) => {
      if ($(".wqv-msg").textContent !== t) $(".wqv-msg").textContent = t;
    };
  const video = $("video"),
    view = $("canvas"),
    ctx = view.getContext("2d"),
    file = $("input[type=file]");
  const frame = document.createElement("canvas"),
    fc = frame.getContext("2d", { willReadFrequently: true });
  const warp = document.createElement("canvas"),
    wc = warp.getContext("2d");
  const thumb = document.createElement("canvas"),
    tc = thumb.getContext("2d", { willReadFrequently: true });
  const layers = {};
  let candidates = [],
    opacity = 0.92,
    manual = false,
    autoMsg = "",
    foundAt = 0,
    locateMs = 0,
    scanMs = 0,
    lost = 0,
    autoPaused = false,
    adjustment = null,
    quality = 0;
  for (const input of box.querySelectorAll("[data-layer]")) {
    const key = input.dataset.layer;
    layers[key] = input.checked;
    input.onchange = () => {
      layers[key] = input.checked;
      if (key === "lock") {
        lost = 0;
        autoPaused = false;
        adjustment = null;
      }
      paint();
    };
  }
  el("alpha").oninput = (e) => {
    opacity = e.target.value / 100;
    paint();
  };
  warp.width = cols * size;
  warp.height = rows * size;
  const image = wc.createImageData(warp.width, warp.height),
    initial = Array.from(state.b),
    undo = [];
  let board = initial.slice(),
    pts = [],
    pen = 1,
    phase,
    stream,
    timer,
    epoch = 0,
    drag = -1,
    mode = "raw",
    overlay = true,
    debug = false,
    confidence = [],
    detected = null,
    track = false,
    last = "",
    stable = 0,
    scores = [];
  let permission = "未知",
    policy = "未知",
    failure = "",
    fps = 0,
    ticks = 0,
    started = 0,
    previewAt = 0,
    scanAt = 0,
    from = null,
    deadline,
    selectedCell = -1;
  let facing="environment", channel="", inputQuality="", startup=0, sample=false, previousGrid, repeated=0, recorded=[], originState=state, closed=false;
  const faults=[];
  const embedded = window.self !== window.top;
  const selectKind=el("kind");
  for(const [k,n,label] of cameraKinds)selectKind.add(new Option(label,k+":"+n,false,k===kind&&cols===n));
  selectKind.disabled=!onSwitch;
  selectKind.onchange=()=>{
    const [k,n]=selectKind.value.split(":");
    if(!onSwitch || k===kind&&cols===Number(n))return;
    close("switch");onSwitch(k,Number(n));
  };
  el("flipcam").onclick=()=>{
    facing=facing==="environment"?"user":"environment";
    el("flipcam").textContent=(facing==="environment"?"后置":"前置")+"相机 ⇄";
    say("将优先申请"+(facing==="user"?"前置":"后置")+"镜头，点击打开相机继续。");
    diagnose();
  };
  el("sample").hidden=!stones || kind==="reversi";
  el("sample").onclick=()=>{
    source();
    sample=true;channel="示例棋盘";failure="";
    capture(referenceBoard(cols));setup();
    if(valid())el('read').click();
    else say("示例已载入，请尝试自动定位或手动标角。");
  };
  el("check").onclick=()=>{
    try{el("checks").textContent=selfCheck()}catch{el("checks").textContent="定位自检失败，请更换浏览器或使用手动标角。"}
    diagnose();
  };
  el("save-report").onclick=()=>{
    diagnose();
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([el("info").textContent+"\n"+el("checks").textContent],{type:"text/plain;charset=utf-8"}));
    a.download="wanqi-camera-report.txt";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
  el("automatic").onchange=()=>{previousGrid=null;repeated=0;};
  function ready(){
    const sdk=typeof window.toy?.requestCamera==="function";
    const canNative=isSecureContext&&policy!=="禁止"&&!!navigator.mediaDevices?.getUserMedia;
    el("readiness").textContent=sdk?"Toy 相机":!isSecureContext?"需 HTTPS":!canNative?"请使用拍照":permission==="denied"?"相机权限已拒绝":"浏览器相机";
  }
  try {
    const api = document.permissionsPolicy || document.featurePolicy;
    if (api?.allowsFeature)
      policy = api.allowsFeature("camera") ? "允许" : "禁止";
  } catch {}
  async function checkPermission() {
    try {
      permission = (await navigator.permissions.query({ name: "camera" }))
        .state;
    } catch {
      permission = "浏览器未提供";
    }
    ready();
    diagnose();
  }
  function diagnose() {
    if (!debug) return;
    const validScores = confidence.filter(Number.isFinite);
    el("info").textContent = [
      cameraReport({kind,phase,stream,source:channel,policy,permission,facing,errors:faults,quality:inputQuality,total:recorded.length,timings:startup}),
      `${title} · ${cols} × ${rows} · ${{source:"等待拍摄",setup:"定位中",review:"已识别"}[phase]} / ${{raw:"原图",digital:"数字棋盘",corrected:"校正"}[mode]}`,
      `安全环境 ${window.isSecureContext ? "是" : "否"} · ${embedded ? "嵌入页" : "独立页"} · 相机接口 ${navigator.mediaDevices?.getUserMedia ? "有" : "无"}`,
      `相机通道 ${window.toy?.requestCamera ? "Toy SDK" : "浏览器"} · ${hosted?"棋室计算":"本机计算"}`,
      stream?`视频 ${video.videoWidth} × ${video.videoHeight} · 预览 ${fps.toFixed(1)} FPS · ${stream?.getVideoTracks()[0]?.readyState || "无视频流"}`:"",
      `采样 ${phase === "source" ? "无" : frame.width + " × " + frame.height} · 四角 ${pts.length}/4 · ${track ? "稳定帧 " + stable : "未跟踪"}`,
      `${eco ? "省电" : power === "boost" ? "高性能" : "均衡"} · 定位 ${locateMs.toFixed(0)} ms · 识别 ${scanMs.toFixed(0)} ms`,
      `${manual ? "手动校准" : "自动网格"} · 匹配分 ${Math.round(quality * 100)} · ${autoPaused ? "等待恢复" : layers.lock ? "四角已锁定" : "允许重定位"}`,
      validScores.length
        ? `识别分值 0–100 · 均值 ${Math.round((validScores.reduce((a, b) => a + b) * 100) / validScores.length)} · 低于 60 的格数 ${validScores.filter((x) => x < 0.6).length}`
        : "暂无识别分值",
      selectedCell >= 0
        ? `格 ${(selectedCell % cols) + 1} 列 ${Math.floor(selectedCell / cols) + 1} 行 · 分值 ${Math.round((confidence[selectedCell] || 0) * 100)}${stones ? " · 亮度差 " + Math.round(scores[selectedCell]) : ""}`
        : "",
      failure ? "最近错误 " + failure : "无相机错误",
      "报告不含画面、地址、设备标识和访问码",
    ]
      .filter(Boolean)
      .join("\n");
  }
  el("debug").onclick = () => {
    debug = !debug;
    el("debug").setAttribute("aria-pressed", String(debug));
    $(".wqv-debug").hidden = !debug;
    diagnose();
    checkPermission();
    if (phase === "review") paint();
    box.scrollTop = 0;
  };
  el("copy").onclick = async () => {
    const text = el("info").textContent;
    try {
      await navigator.clipboard.writeText(text);
      el("copy").textContent = "已复制";
      setTimeout(() => (el("copy").textContent = "复制诊断"), 1500);
    } catch {
      const area = $("textarea");
      area.hidden = false;
      area.value = text;
      area.focus();
      area.select();
      el("copy").textContent = "请长按复制";
    }
  };
  function stage(name) {
    phase = name;
    for (const n of ["source", "setup", "review"]) el(n).hidden = n !== name;
    el("config").hidden=name!=="source";
    el("guide").hidden=name==="review"||name==="setup"&&!stream;
    view.hidden = name === "source";
    el("empty").hidden = !view.hidden;
    el("modes").hidden = name !== "review";
    el("badge").hidden = !stream || name === "source";
    el("badge").textContent = "● 实时";
    diagnose();
  }
  const sdkStreams = new WeakMap();
  function release(media) {
    if (!media?.getTracks) return;
    const sdk = sdkStreams.get(media);
    if (sdk) {
      try {
        Promise.resolve(sdk.stopMedia(media)).catch(()=>{});
        for(const track of media.getTracks()) if(track.readyState==="live")track.stop();
      } catch {
        media.getTracks().forEach((t) => t.stop());
      }
      sdkStreams.delete(media);
    } else media.getTracks().forEach((t) => t.stop());
  }
  function stop() {
    epoch++;
    clearInterval(timer);
    clearTimeout(deadline);
    fps = 0;
    release(stream);
    stream = null;
    video.pause();
    video.srcObject = null;
  }
  let live = state,
    mark = null,
    requested = "",
    job = 0;
  function close(reason) {
    if(closed)return;
    closed=true;
    window.removeEventListener("pagehide", leave);
    document.removeEventListener("visibilitychange",visibility);
    stop();
    job++;
    box.close();
    box.remove();
    onClose(reason);
  }
  function leave() {
    if(!stream && !el("camera").disabled)return;
    if(phase==="review" && stream){
      tracking(false);stop();
      el("track").hidden=true;el("badge").hidden=true;
      say("已停止相机并保留棋局。可确认局面或重调四角后换画面。");diagnose();
    }else source("视频已暂停，请重新打开相机。");
  }
  function visibility(){
    if(document.hidden && stream)leave();
    else if(!document.hidden)checkPermission();
  }
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("pagehide", leave);
  el("turn").onclick = () => {
    tracking(false);
    saveUndo();
    live = { ...live, t: -live.t, key:"" };
    originState=live;recorded=[];
    render();
  };
  function advise() {
    const who = live.t > 0 ? (stones ? "黑" : side) : stones ? "白" : "黑";
    el("turn").textContent = who + "先走 ↔";
    const key = board.join(",") + ":" + live.t+":"+live.ko+":"+live.passes;
    if (key === requested) return;
    requested = key;
    mark = null;
    from = null;
    candidates = [];
    const ticket = ++job;
    el("tip").textContent = hosted?"棋室计算中…":"本机分析中…";
    if (
      !stones &&
      ([1, -1].some((v) => board.filter((p) => p === v).length !== 1) ||
        (kind === "xiangqi" &&
          [1, -1].some((v) => {
            const i = board.indexOf(v);
            return i % 9 < 3 || i % 9 > 5 || (v > 0 ? i < 63 : i >= 27);
          })))
    ) {
      el("tip").textContent = "请先核对双方王将位置";
      return;
    }
    suggest(live,recorded)
      .then((r) => {
        if (ticket !== job || phase !== "review") return;
        mark = r.to;
        from = r.from;
        candidates = r.lines || [];
        el("tip").textContent = r.text;
        render();
      })
      .catch(() => {
        if (ticket === job) el("tip").textContent = "确认后分析";
      });
  }
  function source(msg) {
    stop();
    job++;sample=false;channel="";inputQuality="";startup=0;repeated=0;previousGrid=null;
    recorded=[];originState=state;undo.length=0;live=state;
    requested="";mark=null;detected=null;mode="raw";
    el("flipcam").disabled=false;
    el("readiness").textContent="";
    ready();
    pts = [];
    manual = false;
    autoMsg = "";
    quality = 0;
    foundAt = 0;
    lost = 0;
    adjustment = null;
    autoPaused = false;
    confidence = [];
    scores = [];
    selectedCell = -1;
    track = false;
    checkPermission();
    drag = -1;
    stage("source");
    el("camera").disabled = false;
    say(
      msg ||
        (stones
          ? "自动寻找棋盘网格，必要时可手动标角。"
          : `请让${side}方在下，保持棋盘完整入镜。`),
    );
  }
  function valid() {
    return (
      pts.length === 4 &&
      pts.every((a, i) => {
        const b = pts[(i + 1) % 4],
          c = pts[(i + 2) % 4];
        return (
          (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >
          frame.width * frame.height * 0.005
        );
      })
    );
  }
  const dx = cols - 1 + Number(tiles),
    dy = rows - 1 + Number(tiles);
  function find(force = false) {
    if (manual || drag >= 0 || (phase === "review" && layers.lock)) return;
    const now = performance.now();
    if (
      !force &&
      now - foundAt <
        Math.max(eco ? 1500 : power === "boost" ? 550 : 900, locateMs * 12)
    )
      return;
    foundAt = now;
    const scale = Math.min(
      1,
      (eco ? 320 : 424) / Math.max(frame.width, frame.height),
    );
    thumb.width = Math.round(frame.width * scale);
    thumb.height = Math.round(frame.height * scale);
    tc.drawImage(frame, 0, 0, thumb.width, thumb.height);
    const miniature=tc.getImageData(0,0,thumb.width,thumb.height);
    inputQuality=sampleQuality(miniature);
    const a = locate(
      miniature,
      kind,
      cols,
      rows,
    );
    locateMs = performance.now() - now;
    quality = a?.score || 0;
    if (!a?.matches) {
      previousGrid=null;repeated=0;
      const reason = a
        ? "疑似" + a.label + "，请核对所选棋种。"
        : "网格不清，请移开遮挡、对焦或手动标角。";
      if (phase === "setup") {
        autoMsg = reason;
        pts = [];
      } else if (++lost >= 2) {
        autoPaused = true;
        stable = 0;
        adjustment = null;
        say(reason + " 暂停更新，等待恢复。");
      }
      return;
    }
    const next = a.points.map((p) => ({
      x: (p.x * frame.width) / thumb.width,
      y: (p.y * frame.height) / thumb.height,
    }));
    const delta = (q) =>
      Math.max(
        ...q.map((p, i) => Math.hypot(p.x - next[i].x, p.y - next[i].y)),
      );
    const cell = Math.min(
      Math.hypot(next[0].x - next[1].x, next[0].y - next[1].y) / dx,
      Math.hypot(next[0].x - next[3].x, next[0].y - next[3].y) / dy,
    );
    if(phase==="setup" && stream && el("automatic").checked && !manual){
      repeated=previousGrid && delta(previousGrid)<cell*.14?repeated+1:1;
      previousGrid=next;
    }
    if (phase === "review" && delta(pts) > cell * 0.2) {
      if (!adjustment || delta(adjustment) > cell * 0.15) {
        adjustment = next;
        autoPaused = true;
        stable = 0;
        say("检测到机位变化，正在重新定位。");
        return;
      }
      pts = next;
      stable = 0;
    } else if (phase === "setup" || delta(pts) > cell * 0.05) pts = next;
    if (autoPaused) say("已恢复定位，请核对棋盘。");
    lost = 0;
    adjustment = null;
    autoPaused = false;
    autoMsg = `已定位 ${a.nx} × ${a.ny} 网格，疑似${a.label}。可拖动微调。`;
  }
  el("auto").onclick = () => {
    manual = false;
    find(true);
    draw();
    diagnose();
  };
  function setup() {
    tracking(false);
    mode = "raw";
    repeated=0;previousGrid=null;
    overlay = true;
    confidence = [];
    selectedCell = -1;
    stage("setup");
    view.width = frame.width;
    view.height = frame.height;
    if (!pts.length) find(true);
    draw();
  }
  function draw() {
    ctx.drawImage(frame, 0, 0);
    const unit = view.width / (view.clientWidth || 320),
      ok = valid();
    el("read").disabled = !ok;
    const msg =
      !manual && autoMsg
        ? autoMsg
        : pts.length < 4
          ? `${pts.length + 1} / 4　点选${["左上", "右上", "右下", "左下"][pts.length]}角${tiles ? "的棋盘外沿" : "最外侧交叉点"}。按顺时针依次标记。`
          : ok
            ? "拖动角点微调，让辅助线贴合棋盘。"
            : "顺序或范围有误，请按左上、右上、右下、左下重选。";
    if ($(".wqv-msg").textContent !== msg) say(msg);
    if (ok) {
      const map = project(pts);
      ctx.beginPath();
      for (let i = 0; i <= dx; i++) {
        ctx.moveTo(...map(i / dx, 0));
        ctx.lineTo(...map(i / dx, 1));
      }
      for (let j = 0; j <= dy; j++) {
        ctx.moveTo(...map(0, j / dy));
        ctx.lineTo(...map(1, j / dy));
      }
      ctx.lineWidth = unit;
      ctx.strokeStyle = "#45f8c990";
      ctx.stroke();
    }
    ctx.beginPath();
    pts.forEach((p) => ctx.lineTo(p.x, p.y));
    if (pts.length === 4) ctx.closePath();
    ctx.lineWidth = 2 * unit;
    ctx.strokeStyle = "#86efd1";
    ctx.stroke();
    pts.forEach(({ x, y }, i) => {
      ctx.beginPath();
      ctx.arc(x, y, 10 * unit, 0, 7);
      ctx.fillStyle = "#101619";
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#86efd1";
      ctx.font = `bold ${12 * unit}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(i + 1, x, y);
    });
  }
  function capture(img) {
    const w = img.videoWidth || img.naturalWidth || img.width,
      h = img.videoHeight || img.naturalHeight || img.height;
    if (!w || !h) throw Error("empty");
    const s = Math.min(1, (eco ? 936 : 1440) / Math.max(w, h)),
      width = Math.round(w * s),
      height = Math.round(h * s);
    if (width !== frame.width || height !== frame.height) {
      frame.width = width;
      frame.height = height;
      pts = [];
      manual = false;
    }
    fc.drawImage(img, 0, 0, width, height);
    if (
      (phase === "setup" && (view.width !== width || view.height !== height)) ||
      (phase === "review" && !pts.length)
    )
      setup();
  }
  function errorMessage(e) {
    const reason =
      {
        BusinessDenied: "未获 Toy 摄像头授权。请在 Toy 中重新授权。",
        NotAllowedError: window.toy?.requestCamera
          ? "系统拒绝相机权限，请在设备设置中允许哔哩哔哩或浏览器使用相机。"
          : embedded
            ? "访问被拒。请检查嵌入页权限，或用系统浏览器独立打开。"
            : "请在系统与浏览器的网站设置中允许相机权限。",
        NotFoundError: "未发现摄像头。",
        NotReadableError: "相机被占用或无法读取，请关闭其他相机应用。",
        OverconstrainedError: "设备不支持所请求的相机参数。",
        AbortError: "相机启动中断，请重新打开。",
        SecurityError: "此页面不允许访问相机。",
        TimeoutError: "等待视频超时，请检查权限或重新打开。",
        PolicyError: "嵌入页策略禁止相机，请在独立浏览器打开。",
        Insecure: "实时相机需要 HTTPS 或本机安全连接。",
        Unsupported: "当前浏览器不支持实时相机。",
      }[e.name] || "无法打开相机。";
    const safeName=/^[A-Za-z]{2,36}$/.test(e.name)?e.name:"MediaError";
    failure = safeName+" · "+reason;
    faults.push(safeName);if(faults.length>6)faults.shift();
    source(reason + "可改用系统拍照或选择照片。");
  }
  function tick() {
    if (document.hidden || video.readyState < 2 || !video.videoWidth || !stream)
      return;
    const now = performance.now();
    if (phase === "review" && !track && mode !== "raw") return;
    if (now - previewAt < (eco || scanMs > 80 ? 115 : 52)) return;
    previewAt = now;
    try {
      capture(video);
      if (phase === "setup" || track) find();
      if (phase === "setup") {
        draw();
        if(stream && !manual && drag<0 && repeated>=3 && valid() && el("automatic").checked){
          el("read").click();
          if(phase==="review" && (stones || detected?.matched) && !game.end(live)){
            tracking(true);render();
          }
        }
      }
      else if (phase === "review") {
        if (
          track &&
          !autoPaused &&
          !lost &&
          now - scanAt >=
            Math.max(eco ? 620 : power === "boost" ? 220 : 320, scanMs * 6)
        ) {
          scanAt = now;
          scan(true);
        }
        if (mode === "raw") paint();
      }
    } catch (e) {
      errorMessage(e);
      return;
    }
    if (++ticks && now - started >= 1000) {
      fps = (ticks * 1000) / (now - started);
      ticks = 0;
      started = now;
      diagnose();
    }
  }
  el("camera").onclick = async () => {
    const id = ++epoch, begin=performance.now();
    const sdk = typeof window.toy?.requestCamera==="function"?window.toy:null;
    channel=sdk?"Toy 相机":"浏览器相机";
    el("flipcam").disabled=true;
    if (!sdk && !window.isSecureContext)
      return errorMessage({ name: "Insecure" });
    if (!sdk && policy === "禁止") return errorMessage({ name: "PolicyError" });
    if (!sdk && !navigator.mediaDevices?.getUserMedia)
      return errorMessage({ name: "Unsupported" });
    el("camera").disabled = true;
    failure = "";
    deadline = setTimeout(
      () => {
        if (epoch === id) errorMessage({ name: "TimeoutError" });
      },
      sdk ? 60000 : 20000,
    );
    say("正在等待相机权限，可随时改用照片。");
    try {
      let media;
      if (sdk) {
        media = await sdk.requestCamera({ facingMode: facing });
        sdkStreams.set(media, sdk);
      } else
        try {
          media = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 1280 },
              frameRate: { ideal: 20 },
            },
            audio: false,
          });
        } catch (e) {
          if (
            id !== epoch ||
            !["OverconstrainedError", "NotFoundError", "TypeError"].includes(
              e.name,
            )
          )
            throw e;
          media = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      if (id !== epoch) {
        release(media);
        return;
      }
      if(!media?.getVideoTracks?.().length){release(media);throw new DOMException("No video track","NotReadableError")}
      stream = media;
      video.srcObject = media;
      video.muted = true;
      media.getVideoTracks()[0].onended = () => {
        if (id === epoch) errorMessage({ name: "AbortError" });
      };
      await video.play();
      while (
        id === epoch &&
        (video.readyState < 2 || !video.videoWidth || !video.videoHeight)
      )
        await new Promise((resolve) => setTimeout(resolve, 70));
      if (id !== epoch) return;
      clearTimeout(deadline);
      checkPermission();
      started = performance.now();
      startup=Math.round(started-begin);
      previewAt=0;scanAt=0;
      ticks = 0;
      capture(video);
      setup();
      timer = setInterval(tick, eco ? 125 : 65);
    } catch (e) {
      if (id === epoch) errorMessage(e);
    }
  };
  const shot = $("input[capture]");
  el("file").onclick = () => {
    source();
    file.click();
  };
  el("photo").onclick = () => {
    source();
    shot.click();
  };
  file.onchange = shot.onchange = async ({ target: file }) => {
    const f = file.files[0];
    if (!f) return;
    source("正在读取照片…");
    failure="";channel="本地照片";
    file.value = "";
    const id = epoch,
      url = URL.createObjectURL(f),
      img = new Image();
    try {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      if (id === epoch) {
        capture(img);
        setup();
      }
    } catch {
      if (id === epoch) source("无法读取照片，请换用清晰的 JPG 或 PNG 图像。");
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  function tracking(on) {
    track = on;
    autoPaused = false;
    lost = 0;
    adjustment = null;
    last = "";
    stable = 0;
    if (el("track")) {
      el("track").textContent = on ? "停止" : "跟踪";
      el("track").setAttribute("aria-pressed", String(on));
    }
  }
  function render() {
    advise();
    for (const n of ["raw", "digital", "corrected"])
      el(n).setAttribute("aria-pressed", String(mode === n));
    el("overlay").setAttribute("aria-pressed", String(overlay));
    el("badge").textContent = track
      ? "● 跟踪中"
      : mode === "raw"
        ? "● 实时 · 标记定格"
        : "定格";
    paint();
    diagnose();
    const pos = board.filter((n) => n > 0).length,
      neg = board.filter((n) => n < 0).length;
    el("undo").disabled = !undo.length;
    const timeline=el("timeline");
    timeline.hidden=!recorded.length;
    timeline.replaceChildren();
    for(const [i,m] of recorded.entries()){
      if(i<recorded.length-10)continue;
      const tag=document.createElement('span');
      const coord=p=>p<0?"停着":letters(kind)[p%cols]+(rows-Math.floor(p/cols));
      tag.textContent=(i+1)+". "+(m.from>=0?coord(m.from)+"→":"")+coord(m.to);
      timeline.append(tag);
    }
    timeline.scrollLeft=timeline.scrollWidth;
    el("checkpoint").hidden=!recorded.length||!onCheckpoint;
    el("checkpoint").textContent="保存跟踪棋谱 · "+recorded.length+" 手";
    el("confirm").textContent=recorded.length?"导入 "+recorded.length+" 手":"确认局面";
    if(sample)el("badge").hidden=false;
    if(sample)el("badge").textContent="示例 · 合成棋盘";
    say(
      `${stones ? "黑" : side} ${pos} · ${stones ? "白" : "黑"} ${neg}　${track ? "请固定机位，每次走一步。" : debug ? "点选格点查看分值，退出调试后可改子。" : mode === "raw" ? "点选校正或数字棋盘可改子。" : `点棋盘${pen ? "放置" + label(pen) : "擦除棋子"}，点同子可移除。`}`,
    );
  }
  for (const n of ["raw", "corrected", "digital"])
    el(n).onclick = () => {
      mode = n;
      render();
    };
  el("overlay").onclick = () => {
    overlay = !overlay;
    render();
  };
  const shift = tiles ? 0.5 : 0;
  function mapper() {
    const map = project(pts);
    return mode === "raw"
      ? (x, y) => map((x + shift) / dx, (y + shift) / dy)
      : (x, y) => [(x + 0.5) * size, (y + 0.5) * size];
  }
  function paint() {
    if (!valid()) return;
    const digital = mode === "digital",
      raw = mode === "raw",
      base = raw ? frame : warp;
    if (view.width !== base.width || view.height !== base.height) {
      view.width = base.width;
      view.height = base.height;
    }
    const xy = mapper(),
      at = (i) => xy(i % cols, Math.floor(i / cols)),
      u = view.width / Math.max(1, view.clientWidth),
      step = (x, y) => {
        const [a, b] = xy(x, y),
          [c, d] = xy(x + 1, y),
          [e, f] = xy(x, y + 1);
        return Math.min(Math.hypot(c - a, d - b), Math.hypot(e - a, f - b));
      };
    function segment(a, b, color, width) {
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function dot(x, y, r, bg, col, wd) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = wd;
      ctx.strokeStyle = col;
      ctx.stroke();
    }
    function text(t, x, y, z, col) {
      ctx.fillStyle = col;
      ctx.font = `bold ${z}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t, x, y);
    }
    ctx.fillStyle = digital ? "#e6c382" : "#101619";
    ctx.fillRect(0, 0, view.width, view.height);
    if (!digital) ctx.drawImage(base, 0, 0);
    else if (tiles)
      for (let i = 0; i < cols * rows; i++) {
        const x = i % cols,
          y = Math.floor(i / cols);
        ctx.fillStyle = (x + y) % 2 ? "#638576" : "#f3efdc";
        ctx.fillRect(x * size, y * size, size, size);
      }
    if (raw && autoPaused && !debug) return;
    if (digital || overlay || debug) {
      ctx.save();
      ctx.globalAlpha = digital ? 1 : opacity;
      if (digital || layers.grid || debug) {
        const col = digital ? "#503511a0" : debug ? "#9cdcffff" : "#5dffd365";
        for (let x = 0; x <= dx; x++) {
          const p = x - shift;
          if (kind === "xiangqi" && x > 0 && x < dx) {
            segment(xy(p, 0), xy(p, 4), col, 0.8 * u);
            segment(xy(p, 5), xy(p, 9), col, 0.8 * u);
          } else segment(xy(p, -shift), xy(p, dy - shift), col, 0.8 * u);
        }
        for (let y = 0; y <= dy; y++)
          segment(
            xy(-shift, y - shift),
            xy(dx - shift, y - shift),
            col,
            0.8 * u,
          );
        if (kind === "xiangqi")
          for (const y of [0, 7])
            for (const x of [3, 5])
              segment(xy(x, y), xy(8 - x, y + 2), col, 0.8 * u);
      }
      board.forEach((n, i) => {
        const [x, y] = at(i),
          s = step(i % cols, Math.floor(i / cols)),
          black = stones ? n > 0 : n < 0,
          score = confidence[i],
          low = layers.low && score < 0.6;
        if (!Number.isFinite(s) || s <= 0) return;
        if (n && digital) {
          dot(
            x,
            y,
            s * 0.415,
            black ? "#101619" : "#fff9ef",
            "#754d28",
            0.7 * u,
          );
          if (!stones)
            text(
              label(n).slice(-1),
              x,
              y,
              s * 0.5,
              black ? "#fff" : tiles ? "#333" : "#b22",
            );
        }
        if ((overlay || debug) && !digital && (n || low)) {
          const border = low ? "#ffb23e" : black ? "#65e6ff" : "#82ffb4";
          ctx.strokeStyle = border;
          ctx.lineWidth = 1.4 * u;
          if (layers.boxes || low)
            ctx.strokeRect(x - 0.4 * s, y - 0.4 * s, 0.8 * s, 0.8 * s);
          if (n) {
            if (layers.boxes)
              dot(
                x - 0.31 * s,
                y - 0.31 * s,
                s * 0.135,
                black ? "#13212a" : "#fff",
                border,
                0.8 * u,
              );
            if (layers.names && !stones) {
              ctx.fillStyle = "#0b141ec9";
              ctx.fillRect(x - 0.28 * s, y + 0.04 * s, 0.56 * s, 0.41 * s);
              text(label(n).slice(-1), x, y + 0.24 * s, 0.36 * s, "white");
            }
          }
        }
        if (debug && Number.isFinite(score) && (n || low || i===selectedCell)) {
          ctx.fillStyle = i === selectedCell ? "#135cbe" : low?"#623b11ed":"#0b141eca";
          ctx.fillRect(x - 0.45 * s, y - 0.24 * s, 0.9 * s, 0.48 * s);
          text(
            Math.round(score * 100),
            x,
            y,
            s * 0.4,
            low ? "#ffcb78" : "#fff",
          );
        }
      });
      if (overlay && !autoPaused) {
        const points = layers.pv
          ? candidates[0]?.pv?.slice(1, 5) || []
          : layers.more
            ? candidates.slice(1, 3)
            : [];
        points.forEach((m, j) => {
          if (!(m.to >= 0 && m.to < board.length)) return;
          const [x, y] = at(m.to),
            s = step(m.to % cols, Math.floor(m.to / cols)),
            color = layers.pv ? "#8348d3" : "#177cdc";
          if (m.from >= 0) segment(at(m.from), [x, y], color, s * 0.085);
          dot(x, y, s * 0.304, color, "white", u);
          text(j + 2, x, y, s * 0.42, "white");
        });
      }
      if (layers.best && !autoPaused && mark != null && mark >= 0 && overlay) {
        const [x, y] = at(mark),
          s = step(mark % cols, Math.floor(mark / cols));
        if (from >= 0) {
          const [a, b] = at(from),
            angle = Math.atan2(y - b, x - a);
          segment([a, b], [x, y], "#00b982", s * 0.13);
          for (const q of [-0.48, 0.48])
            segment(
              [x, y],
              [
                x - Math.cos(angle + q) * s * 0.64,
                y - Math.sin(angle + q) * s * 0.64,
              ],
              "#00b982",
              s * 0.12,
            );
        }
        dot(x, y, s * 0.39, "#04674d", "white", 1.3 * u);
        text("1", x, y, s * 0.56, "white");
      }
      ctx.restore();
    }
  }
  function update(b) {
    live = {
      ...game.initial(),
      b: b.slice(),
      key: "",
      t:
        kind === "gomoku" || kind === "renju"
          ? b.reduce((s, n) => s + n, 0) > 0
            ? -1
            : 1
          : live.t,
    };
    board = b.slice();
  }
  function saveUndo(){
    if(undo.length>=60)undo.shift();
    undo.push({board,live,recorded,originState});
  }
  function put(b) {
    saveUndo();
    update(b);
    if(live.t===state.t && b.every((v,i)=>v===initial[i]))live=state;
    originState=live;recorded=[];
  }
  function acceptMove(next,m){
    saveUndo();
    live=next;board=Array.from(next.b);
    recorded=[...recorded,{to:m.to,...(m.from>=0?{from:m.from}:{}),...(m.promotion?{promotion:m.promotion}:{})}];
    if(game.end(next))tracking(false);
  }
  function sequence(){
    return {kind,cols,initial:originState,moves:recorded.slice(),index:recorded.length};
  }
  el("checkpoint").onclick=()=>{
    if(!recorded.length || !onCheckpoint)return;
    const saved=onCheckpoint({...sequence(),name:title+" · 实景 "+new Date().toLocaleString("zh-CN")});
    el("checkpoint").textContent=saved===false?"空间不足，请先导出旧棋谱":"已保存至棋谱库 · "+recorded.length+" 手";
  };
  function change(b) {
    tracking(false);
    if (mode === "raw") mode = "corrected";
    put(b);
    render();
  }
  function classify(values) {
    const t = 85 - Number(el("sens").value);
    confidence = values.map((v) =>
      Number.isFinite(v)
        ? Math.min(1, Math.abs(Math.abs(v) - t) / Math.max(15, t))
        : 0,
    );
    return values.map((v) => (v > t ? -1 : v < -t ? 1 : 0));
  }
  function scan(auto = false) {
    const before = performance.now();
    try {
      scanBoard(auto);
    } finally {
      scanMs = performance.now() - before;
      diagnose();
    }
  }
  function scanBoard(auto) {
    const map = project(pts),
      { width: w, height: h } = frame,
      src = fc.getImageData(0, 0, w, h).data;
    const dst = new Uint32Array(image.data.buffer),
      origin = new Uint32Array(src.buffer),
      m = tiles ? 0 : 0.5;
    for (let j = 0, k = 0; j < warp.height; j++)
      for (let i = 0; i < warp.width; i++, k++) {
        const [x, y] = map(
          ((i + 0.5) / size - m) / dx,
          ((j + 0.5) / size - m) / dy,
        );
        dst[k] =
          x >= 0 && y >= 0 && x < w && y < h
            ? origin[Math.floor(y) * w + Math.floor(x)]
            : 0;
      }
    wc.putImageData(image, 0, 0);
    if (stones) {
      const next = contrasts(image, cols, rows, size),
        b = classify(next);
      scores=next;
      if (auto) {
        const key = b.join(",");
        stable = last === key ? stable + 1 : 1;
        last = key;
        if (stable < 3 || key === board.join(",")) {
          if (mode === "corrected") paint();
          return;
        }
        if (
          b.filter((n, i) => n !== board[i]).length >
          Math.max(4, board.length * 0.1)
        ) {
          say("画面变化较大，保留原局面。请移开遮挡或重调四角。");
          return;
        }
      }
      if (auto) {
        const to = b.findIndex((v, i) => v === live.t && board[i] === 0);
        const nextState = to < 0 ? null : game.play(live, { to });
        if (!nextState || nextState.b.some((v, i) => b[i] !== v)) {
          say("未匹配单步合法走法，请检查行棋方、遮挡或重新识别。");
          return;
        }
        acceptMove(nextState,{to});
      } else put(b);
    } else {
      try {
        detected = recognize({
          image,
          cols,
          rows,
          size,
          kind,
          state: live,
          game,
        });
        confidence = Array.from(detected.confidence);
        const low = confidence.filter((s) => s < 0.6).length;
        el("recognition").textContent =
          detected.description + (low ? "（橙框）" : "");
        el("apply").disabled = false;
        if (auto) {
          if (!detected.matched || !detected.move) {
            stable = 0;
            last = "";
            if (!detected.matched) say("暂未匹配单步，保留原局面。");
            if (mode === "corrected") paint();
            return;
          }
          const key = detected.b.join(",");
          stable = last === key ? stable + 1 : 1;
          last = key;
          if (stable < 3) return;
        }
        if (detected.matched) applyRecognition();
        else {
          el("recognition").textContent += "。点击应用识别后逐格修正。";
        }
      } catch (e) {
        detected = null;
        confidence = [];
        el("apply").disabled = true;
        el("recognition").textContent = "识别失败，可对照照片手动调整。";
        failure = "识别异常，请核对画面或重新定位。";
      }
    }
    render();
  }
  function applyRecognition() {
    if (!detected) return;
    const next = detected.move ? game.play(live, detected.move) : null;
    if(next && track)acceptMove(next,detected.move);
    else{
      put(Array.from(detected.b));
      if(next){live=next;originState=next;}
    }
    el("apply").disabled = true;
    render();
  }
  el("read").onclick = () => {
    if (!valid()) return;
    stage("review");
    requested = "";
    mode = "raw";
    recorded=[];originState=state;
    board = initial.slice();
    live = state;
    view.width = warp.width;
    view.height = warp.height;
    el("track").hidden = !stream;
    scan();
    undo.length = 0;
    el("undo").disabled = true;
  };
  for (const n of stones
    ? [1, -1, 0]
    : [
        1,
        -1,
        2,
        -2,
        3,
        -3,
        4,
        -4,
        5,
        -5,
        6,
        -6,
        ...(tiles ? [] : [7, -7]),
        0,
      ]) {
    const btn = document.createElement("button");
    btn.textContent = label(n);
    btn.setAttribute("aria-pressed", String(n === pen));
    btn.onclick = () => {
      $(".wqv-pens [aria-pressed=true]").setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-pressed", "true");
      pen = n;
      if (mode === "raw") mode = "corrected";
      debug = false;
      $(".wqv-debug").hidden = true;
      el("debug").setAttribute("aria-pressed", "false");
      tracking(false);
      render();
    };
    $(".wqv-pens").append(btn);
  }
  el("track").onclick = () => {
    if(!track&&game.end(live))return say("当前已结束，无法继续跟踪。");
    tracking(!track);
    render();
  };
  if (stones) {
    el("sens").onchange = () => change(classify(scores));
  } else {
    el("apply").onclick = applyRecognition;
    el("clear").onclick = () => change(Array(cols * rows).fill(0));
    el("restore").onclick = () => change(initial);
  }
  el("rescan").onclick = () => {
    tracking(false);
    if (stream && video.readyState >= 2) capture(video);
    if (phase === "review") scan();
  };
  function coordinate(e) {
    const r = view.getBoundingClientRect(),
      clamp = (t) => Math.max(0, Math.min(0.999999, t));
    return {
      x: clamp((e.clientX - r.left) / r.width) * view.width,
      y: clamp((e.clientY - r.top) / r.height) * view.height,
    };
  }
  view.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const p = coordinate(e);
    if (phase === "review") {
      if (debug) {
        let best = Infinity;
        const xy = mapper();
        board.forEach((_, i) => {
          const [x, y] = xy(i % cols, Math.floor(i / cols)),
            distance = Math.hypot(x - p.x, y - p.y);
          if (distance < best) {
            best = distance;
            selectedCell = i;
          }
        });
        paint();
        diagnose();
        return;
      }
      if (mode === "raw") {
        mode = "corrected";
        render();
        return;
      }
      const i = Math.floor(p.y / size) * cols + Math.floor(p.x / size),
        b = board.slice();
      b[i] = b[i] === pen ? 0 : pen;
      change(b);
      return;
    }
    manual = true;
    autoPaused = false;
    lost = 0;
    const distances = pts.map((q) => Math.hypot(p.x - q.x, p.y - q.y)),
      min = Math.min(...distances);
    if (min < (20 * view.width) / view.clientWidth)
      drag = distances.indexOf(min);
    else if (pts.length < 4) {
      drag = pts.length;
      pts.push(p);
    } else return;
    view.setPointerCapture(e.pointerId);
    draw();
  };
  view.onpointermove = (e) => {
    if (e.isPrimary && drag >= 0 && phase === "setup") {
      pts[drag] = coordinate(e);
      draw();
    }
  };
  view.onlostpointercapture = () => {
    drag = -1;
  };
  el("undo").onclick = () => {
    if (undo.length) {
      tracking(false);
      ({board,live,recorded,originState}=undo.pop());
      requested="";
      render();
    }
  };
  el("reset").onclick = () => {
    manual = true;
    autoPaused = false;
    lost = 0;
    pts = [];
    draw();
  };
  el("again").onclick = () => source();
  el("back").onclick = ()=>{ el("automatic").checked=false; setup() };
  el("confirm").onclick = () => {
    const snapshot=sequence();
    close("apply");
    onScan(board.slice(), live.t,snapshot);
  };
  el("close").onclick = close;
  box.oncancel = close;
  box.onclick = (e) => {
    if (e.target === box) close();
  };
  document.body.append(box);
  source();
  box.showModal();
}

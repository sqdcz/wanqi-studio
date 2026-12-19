import {privateLibrary} from './vault.js';
import {benefits,verified} from "./fans.js";
import {privateSite,publicEdition,isToy} from './hosting.js';
import { types, game } from "./games.js";
const key = "wanqi_v3";
const host =
  isToy || window.top !== window ||
  /(^|\.)(bilibili\.com|hdslb\.com|biligame\.com)$/.test(location.hostname);
export const sdkReady = new Promise((resolve) => {
  if (window.toy || !host || (publicEdition && !isToy)) return resolve(window.toy);
  const script = document.createElement("script");
  script.src = "https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js";
  script.async = true;
  script.onload = () => resolve(window.toy);
  script.onerror = () => resolve(null);
  document.head.append(script);
  setTimeout(() => resolve(window.toy), 8000);
});
const wait = (n) => new Promise((res) => setTimeout(res, n));
export async function request(fn, progress) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (Number(e.code) !== 307044 || i >= 2) throw e;
      progress("Toy 请求繁忙，稍后自动重试…");
      await wait((1000 + Math.random() * 400) * 2 ** i);
    }
  }
}
function clean(d) {
  if (
    !d ||
    !Object.hasOwn(types, d.kind) ||
    !Array.isArray(d.moves) ||
    d.moves.length > 4000 ||
    typeof d.name !== "string"
  )
    throw Error("棋谱格式无效");
  const k = d.kind,
    n = d.cols;
  if (k === "go" ? ![9, 13, 19].includes(n) : n !== types[k][1])
    throw Error("尺寸有误");
  const g = game(k, n),
    start = g.initial();
  const b = d.initial?.b;
  if (
    !Array.isArray(b) ||
    b.length !== start.b.length ||
    !b.every(
      (v) =>
        Number.isInteger(v) &&
        Math.abs(v) <= (k === "chess" ? 6 : k === "xiangqi" ? 7 : 1),
    ) ||
    ![1, -1].includes(d.initial.t)
  )
    throw Error("棋盘数据无效");
  if (
    ["chess", "xiangqi"].includes(k) &&
    [1, -1].some((x) => b.filter((v) => v === x).length !== 1)
  )
    throw Error("缺少王或将帅");
  const initial =
    b.every((v, i) => v === start.b[i]) && d.initial.t === start.t
      ? start
      : { ...start, key: "", b, t: d.initial.t };
  let pos = initial;
  const moves = d.moves.map((m) => {
    if (!m || !Number.isInteger(m.to) || m.to < -1 || m.to >= b.length)
      throw Error("落子无效");
    const step = { to: m.to };
    if (["chess", "xiangqi"].includes(k)) {
      if (!Number.isInteger(m.from) || m.from < 0 || m.from >= b.length)
        throw Error("起点无效");
      step.from = m.from;
      if (["q", "r", "b", "n"].includes(m.promotion))
        step.promotion = m.promotion;
    }
    pos = g.play(pos, step);
    if (!pos) throw Error("棋谱含无效走法");
    return step;
  });
  return {
    kind: k,
    cols: n,
    initial,
    moves,
    index: Number.isInteger(d.index)
      ? Math.max(0, Math.min(d.index, moves.length))
      : moves.length,
    name: d.name.slice(0, 80),
  };
}
const identity = (d) =>
  JSON.stringify([
    d.name,
    d.kind,
    d.initial.b,
    d.initial.t,
    d.moves.map((m) => [m.from, m.to, m.promotion]),
  ]);
function union(list) {
  const unique = new Map();
  for (const d of list) {
    const id = identity(d);
    if (!unique.has(id)) unique.set(id, d);
  }
  return [...unique.values()];
}
const trainingKey = "wanqi_progress_v3";
function mergeProgress(remote = {}) {
  const local = (k) => JSON.parse(localStorage.getItem(k) || "null");
  const days = {};
  for (const data of [remote.days, local("wanqi.training.v3")?.days])
    for (const [d, items] of Object.entries(data || {})) {
      if (/^\d{4,6}$/.test(d) && Array.isArray(items))
        days[d] = [
          ...new Set([
            ...(days[d] || []),
            ...items.filter((k) =>
              ["gomoku", "go", "chess", "xiangqi", "reversi"].includes(k),
            ),
          ]),
        ];
    }
  const list = new Map();
  for (const q of [
    ...(local("wanqi-review-v3") || []),
    ...(remote.mistakes || []),
  ]) {
    if (
      !q?.id ||
      !Object.hasOwn(types, q.kind) ||
      !q.s?.b ||
      !q.good ||
      !q.actual
    )
      continue;
    const old = list.get(q.id);
    list.set(q.id, {
      ...q,
      solved: !!(old?.solved || q.solved),
      tries: Math.max(+old?.tries || 0, +q.tries || 0),
    });
  }
  const results = [
    ...new Map(
      [...(remote.results || []), ...(local("wq2-results") || [])]
        .filter(
          (r) => r && Object.hasOwn(types, r.kind) && Number.isFinite(r.at),
        )
        .map((r) => [r.id || r.at, r]),
    ).values(),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 150);
  return { days, results, mistakes: [...list.values()].slice(0, 100) };
}
function restoreProgress(data) {
  const { days, results, mistakes } = mergeProgress(data);
  localStorage.setItem(
    "wanqi.training.v3",
    JSON.stringify({ days, count: Object.values(days).flat().length }),
  );
  localStorage.setItem("wanqi-review-v3", JSON.stringify(mistakes));
  localStorage.setItem("wq2-results", JSON.stringify(results));
}
export function cloud({ lib, root, accept }) {
  const box = document.createElement("dialog");
  box.className = "wqcloud";
  document.body.append(box);
  const stamp = new Date().toLocaleDateString("zh-CN");
  box.innerHTML = `<div class="head"><h2>云端棋谱</h2><button id="cClose">关闭</button></div><p>用同一 B 站账号在此 Toy 内同步。上传前会合并云端已有棋谱，不会因本机删除而清空另一台设备的记录。</p><p class="muted">仅同步棋谱名称、棋盘和着法。相机画面、联机身份与服务地址保留在本机。作者预览可能尚未开通云存档。</p><label class="cCheck"><input type="checkbox" id="cCurrent" checked> 同时备份当前局面</label><div class="netrow"><button id="cUpload" class="green">合并并上传</button><button id="cDownload" class="outline">从云端取回</button></div><p class="notice" role="status"></p><hr><p class="muted">独立版或暂时无法访问云端时，可使用文件在设备间转移棋谱。</p><div class="netrow"><button id="cExport" class="outline">导出全部</button><button id="cImport" class="outline">导入棋谱</button><input type="file" accept=".json" hidden></div>`;
  box
    .querySelector(".cCheck")
    .insertAdjacentHTML(
      "afterend",
      '<label class="cCheck"><input id="progressSync" type="checkbox"> 同步每日训练、错题及近期战绩（含对手昵称）</label>',
    );
  box.querySelector("p.muted").textContent =
    "默认只同步棋谱。可勾选附加进度，排位积分由对战服务结算。相机画面、身份凭据和服务地址不上传。";
  const $ = (s) => box.querySelector(s),
    report = (t) => ($(".notice").textContent = t),
    all = () =>
      union([
        ...($("#cCurrent").checked
          ? [{ ...root(), name: "进度 " + stamp }]
          : []),
        ...lib,
      ]);
  let privateSync=privateSite?privateLibrary(box,report):null;
  if(publicEdition){
    box.querySelector(".head h2").textContent="个人云棋谱";
    box.querySelector(".head + p").textContent=isToy?"同一 B 站账号可在不同设备取回棋谱。上传和取回前核验关注与三连，导入导出文件不需要核验。":"云棋谱在 B 站万棋中核验和同步。此处可以导出棋谱，再在 B 站万棋中导入。";
    const notice=document.createElement("div");
    notice.className="fan-note";
    notice.textContent=verified()?"已通过核验，可同步棋谱。":"粉丝功能";
    const verify=document.createElement("button");
    verify.textContent=isToy?"查看核验状态":"在 B 站使用";
    verify.onclick=async()=>{if(await benefits("个人云棋谱",true))notice.textContent="已通过核验，可同步棋谱。"};
    notice.append(verify);box.querySelector(".cCheck").before(notice);
  }
  function add(items) {
    const merged = union([...items, ...lib]);
    if (!accept(merged)) throw Error("本机存储空间不足");
    lib=merged;
    report("已合并到本机，共 " + merged.length + " 份棋谱。请打开棋谱库查看。");
  }
  function dispose() {
    box.close();
    box.remove();
  }
  $("#cClose").onclick = dispose;
  box.oncancel = dispose;
  $("#cExport").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(all())], { type: "application/json" }),
    );
    a.download = "wanqi-library.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };
  $("#cImport").onclick = () => $("input[type=file]").click();
  $("input[type=file]").onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 5000000) throw Error("请选择不超过 5 MB 的棋谱");
      const data = JSON.parse(await f.text());
      add((Array.isArray(data) ? data : [data]).map(clean));
    } catch (err) {
      report("无法导入 · " + err.message);
    } finally {
      e.target.value = "";
    }
  };
  async function sync(upload) {
    if(publicEdition && !await benefits("个人云棋谱"))return report("未同步。仍可在下方导出和导入本机棋谱。");
    if(!box.open)return;
    box.querySelectorAll("button,input").forEach((b) => (b.disabled = true));
    report("正在读取云端棋谱…");
    try {
      const toy = privateSync? await privateSync(upload): window.toy || (await sdkReady);
      if (!toy?.getCloudStorage || !toy?.setCloudStorage)
        throw Error(
          "此环境没有 Toy 云存档，请在 B 站 Toy 中登录或使用文件导入。",
        );
      const extra = $("#progressSync").checked;
      const result = await request(
        () => toy.getCloudStorage(extra ? [key, trainingKey] : [key]),
        report,
      );
      if(publicEdition && !verified())throw Error("核验已过期，请重新同步。");
      const progress = extra ? JSON.parse(result[trainingKey] || "{}") : null;
      const records = JSON.parse(result[key] || "[]").map(clean);
      if (!upload) {
        if (!records.length && !result[trainingKey])
          return report("当前账号还没有云棋谱。");
        if(privateSync)toy.commit();
        if (extra && result[trainingKey]) restoreProgress(progress);
        return add(records);
      }
      const merged = union([...all(), ...records]);
      if (!merged.length && !extra) return report("还没有可同步的棋谱。");
      const content = JSON.stringify(
        merged.map((d) => ({
          kind: d.kind,
          cols: d.cols,
          name: d.name,
          initial: { b: d.initial.b, t: d.initial.t },
          index: d.index,
          moves: d.moves,
        })),
      );
      const payload = { [key]: content };
      if (extra) payload[trainingKey] = JSON.stringify(mergeProgress(progress));
      if(publicEdition && !verified())throw Error("核验已过期，请重新同步。");
      await request(() => toy.setCloudStorage(payload), report);
      if(privateSync)toy.commit();
      report(
        "已上传 " + merged.length + " 份棋谱。" + (privateSync?"请在「跨设备同步」中备份个人同步码。":"在其他设备选择「从云端取回」。"),
      );
    } catch (e) {
      report(
        "同步未完成，本机棋谱已保留。" +
          (Number(e.code) === 307044
            ? "服务繁忙，请稍后再试。"
            : e.message || e.type || "请检查登录与云存档权限。"),
      );
    } finally {
      box.querySelectorAll("button,input").forEach((b) => (b.disabled = false));
    }
  }
  $("#cUpload").onclick = () => sync(true);
  $("#cDownload").onclick = () => sync(false);
  box.showModal();
}

import {diagnostics} from "./diagnostics.js";
import "./fans.css";
import {benefits,verified} from "./fans.js";
import {privateSite,publicEdition,webRoom,isToy,logout,roomReady,remoteArena} from './hosting.js';
import "./style.css";
import { showLobby, recentAI } from "./lobby.js";
import {
  performanceInfo,
  capacity,
  metrics,
  budget,
  cached,
  remember,
  selectAI,
  cacheKey,
} from "./power.js";
import { openTraining } from "./training.js";
import { openReview } from "./review.js";
import { cancelSpeech, listenCommand } from "./voice.js";
import { arena } from "./arena.js";
import { cloud } from "./cloud.js";
import { openCoach, sayMove } from "./coach.js";
import {
  Users,
  Cloud,
  AudioLines,
  createIcons,
  House,
  Swords,
  GraduationCap,
  UserRound,
  Trophy,
  Target,
  ChartNoAxesCombined,
  NotebookPen,
  Mic,
  Eye,
  Award,
  Layers,
  Settings2,
  ScanLine,
  Sparkles,
  SlidersHorizontal,
  BookOpen,
  Plus,
  Volume2,
  VolumeX,
  RotateCcw,
  PencilLine,
  ChevronsLeft,
  ChevronLeft,
  ChevronsRight,
  ChevronRight,
  ArrowRight,
  X,
  Save,
  Bot,
  CircleHelp,
  ListTree,
  Trash2,
  Download,
} from "lucide";
import { types, game } from "./games.js";
import { draw, piece, letters } from "./board.js";
import { openVision } from "./vision.js";
import { proNames, proAnalyze, cancelPro, useHost, legalLines } from "./pro.js";
const $ = (id) => document.getElementById(id),
  icons = () =>
    createIcons({
      icons: {
        House,
        Swords,
        GraduationCap,
        UserRound,
        Trophy,
        Target,
        ChartNoAxesCombined,
        NotebookPen,
        Mic,
        Eye,
        Award,
        Layers,
        Settings2,
        Users,
        Cloud,
        AudioLines,
        ScanLine,
        Sparkles,
        SlidersHorizontal,
        BookOpen,
        Plus,
        Volume2,
        VolumeX,
        RotateCcw,
        PencilLine,
        ChevronsLeft,
        ChevronLeft,
        ChevronsRight,
        ChevronRight,
        ArrowRight,
        X,
        Save,
        Bot,
        CircleHelp,
        ListTree,
        Trash2,
        Download,
      },
    }),
  icon = (n) => `<i data-lucide="${n}"></i>`,
  esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const btn = (a, t, c = "") =>
    `<button data-act="${a}" class="${c}">${t}</button>`,
  get = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem("wq2-" + k)) ?? d;
    } catch {
      return d;
    }
  },
  put = (k, v) => {
    try {
      localStorage.setItem("wq2-" + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  };
let timer;
let screen = "home";
const studio = document.querySelector("main");
function display(destination) {
  screen = destination;
  studio.hidden = !!screen;
  $("lobby").hidden = !screen;
  document.body.classList.toggle("isHome", !!screen);
  document.querySelector(".enterStudio").hidden = !screen;
  if (screen) {
    showLobby(context(), screen);
    icons();
  }
  window.scrollTo(0, 0);
}
function lobby(page = "home") {
  if (editing) return toast("请先完成或取消摆棋");
  stop();
  cancelPro();
  cancelSpeech();
  ai = 0;
  display(page);
}
function recordResult(data) {
  const results = get("results", []);
  if (data.id && results.some((e) => e.id === data.id)) return;
  put("results", [{ at: Date.now(), ...data }, ...results].slice(0, 150));
}
function saveCopy(item) {
  if (!put("lib", [item, ...lib])) {toast("本机空间不足");return false}
  lib.unshift(item);
  toast("已保存至棋谱库");
  return true;
}
function resume() {
  if (screen) display(screen);
  else refresh();
}
function toast(t) {
  $("toast").textContent = t;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").textContent = ""), 3300);
}
let kind,
  cols,
  rows,
  g,
  pos,
  frames,
  index,
  selected = null,
  editing = false,
  ink = 1,
  mapper,
  lines = [],
  serial = 0,
  worker,
  ctrl,
  busy = false,
  ai = 0,
  autoTimer,
  source = "",
  hint = "",
  settings = get("settings", { mode: privateSite||webRoom?"host":"pro", ms: 900, voice: false, url: "" }),
  size = get("size", 19),
  lib = get("lib", []);
if(!settings||typeof settings!=="object"||Array.isArray(settings))settings={};
if(![300,900,3000,8000].includes(settings.ms))settings.ms=900;
if(!["host","pro","remote","lite"].includes(settings.mode) || (!roomReady()&&settings.mode==="host") || (publicEdition&&settings.mode==="remote"))settings.mode="pro";
if (!Object.hasOwn(types,get("last","gomoku")))put("last","gomoku");
if(![9,13,19].includes(size))size=19;
if(!Array.isArray(lib))lib=[];
const usesHost=()=>roomReady()&&settings.mode==="host";
useHost(usesHost());
const moving = () => ["chess", "xiangqi"].includes(kind),
  coord = (i) =>
    i < 0 ? "停着" : letters(kind)[i % cols] + (rows - Math.floor(i / cols)),
  moveName = (m) =>
    (m.from >= 0 ? coord(m.from) + " → " : "") +
    coord(m.to) +
    (m.promotion ? "=" + m.promotion.toUpperCase() : ""),
  side = (t) =>
    moving()
      ? t > 0
        ? kind === "chess"
          ? "白"
          : "红"
        : "黑"
      : t === 1
        ? "黑"
        : "白",
  context = () => ({
    kind,
    cols,
    rows,
    pos,
    frames,
    index,
    lib,
    lines,
    source,
    moveName,
    side,
    coord,
    jump,
    toast,
  }),
  root = () => ({
    kind,
    cols,
    initial: frames[0].s,
    moves: frames.slice(1).map((f) => f.m),
    index,
  });
function store() {
  put(kind + cols, root());
  put("last", kind);
}
function modal(title, html) {
  $("title").textContent = title;
  $("content").innerHTML = html;
  icons();
  $("modal").showModal();
}
const close = () => $("modal").close();
function load(k, data) {
  stop();
  if (k !== kind) cancelPro();
  kind = k;
  cols = k === "go" ? data?.cols || size : types[k][1];
  rows = k === "go" ? cols : types[k][2];
  g = game(k, cols);
  ai = 0;
  editing = false;
  selected = null;
  let d = data ?? get(k + cols, null);
  frames = [{ s: d?.initial || g.initial() }];
  for (const m of d?.moves || []) {
    const s = g.play(frames.at(-1).s, m);
    if (!s) break;
    frames.push({ s, m });
  }
  index = Math.min(d?.index ?? 0, frames.length - 1);
  pos = frames[index].s;
  store();
  refresh();
}
function stop() {
  serial++;
  clearTimeout(autoTimer);
  worker?.terminate();
  worker = null;
  ctrl?.abort();
  if (busy) cancelPro();
  busy = false;
  lines = [];
  hint = "";
  source = "";
}
function board() {
  mapper = draw($("board"), {
    kind,
    cols,
    rows,
    b: pos.b,
    focus: selected,
    legal:
      selected == null ? [] : g.moves(pos).filter((m) => m.from === selected),
    last: editing ? null : frames[index].m,
    lines,
    editing,
  });
}
function paint() {
  const end = editing ? "" : g.end(pos);
  $("tabs").innerHTML = Object.entries(types)
    .map(([k, [name, , , sym]]) =>
      btn("game-" + k, `<b>${sym}</b>${name}`, k === kind ? "active" : ""),
    )
    .join("");
  $("side").innerHTML =
    `<span class="piece ${side(pos.t) === "红" ? "red" : side(pos.t) === "白" ? "white" : ""}"></span>` +
    (editing ? "编辑局面" : end || side(pos.t) + "方走棋");
  $("turn").textContent = editing ? "点击棋盘放置棋子" : `第 ${index} 手`;
  $("rule").innerHTML =
    `${cols} × ${rows} · ${types[kind][4]} ${icon("chevron-right")}`;
  $("count").textContent = `${index} / ${frames.length - 1}`;
  for (const a of [
    "back",
    "start",
    "forward",
    "last",
    "new",
    "edit",
    "save",
    "camera",
    "bot",
    "pass",
    "record",
  ])
    document.querySelector(`[data-act=${a}]`).disabled =
      editing ||
      (["back", "start"].includes(a) && !index) ||
      (["forward", "last"].includes(a) && index === frames.length - 1) ||
      (a === "pass" && !!end);
  $("pass").style.display = kind === "go" ? "" : "none";
  document.querySelector("[data-act=camera]").disabled =
    editing || ["ttt", "connect4"].includes(kind);
  const tab = $("tabs").querySelector(".active");
  if (tab)
    $("tabs").scrollLeft = Math.max(
      0,
      tab.offsetLeft - $("tabs").offsetLeft - 30,
    );
  $("moves").innerHTML =
    frames.length === 1
      ? '<span class="muted">落子后可点选任意一步复盘</span>'
      : frames
          .map((f, i) =>
            btn(
              "jump-" + i,
              i ? `<small>${i}</small> ${moveName(f.m)}` : "起局",
              index === i ? "current" : "",
            ),
          )
          .join("");
  const current = $("moves").querySelector(".current");
  if (current)
    $("moves").scrollTop =
      current.offsetTop - $("moves").firstChild.offsetTop - 30;
  $("voice").innerHTML = icon(settings.voice ? "volume-2" : "volume-x");
  $("bot").className = ai ? "on" : "";
  $("bot").innerHTML =
    icon("bot") + (ai ? `电脑执${side(ai)} · 退出` : "人机对弈");
  $("editor").hidden = !editing;
  if (editing) {
    const ids = moving()
      ? [1, 2, 3, 4, 5, 6, ...(kind === "xiangqi" ? [7] : [])]
      : [1];
    $("editor").innerHTML =
      [1, -1]
        .map(
          (d) =>
            `<div>${side(d)}方 ` +
            ids
              .map((v) =>
                btn(
                  "ink:" + v * d,
                  piece(kind, v * d),
                  (ink === v * d ? "selected " : "") +
                    (d > 0 && kind === "xiangqi" ? "red" : ""),
                ),
              )
              .join("") +
            "</div>",
        )
        .join("") +
      btn("ink:0", "擦除", !ink ? "selected" : "") +
      btn("clear", "清空") +
      btn("flip", side(pos.t) + "先走 ↔") +
      btn("cancel", "取消") +
      btn("apply", "完成", "selected");
  }
  board();
  panel(end);
  icons();
}
function panel(end = g.end(pos)) {
  $("engine").textContent = source || "本机分析";
  $("best").disabled = !lines.length;
  $("refresh").disabled = editing || !!end || busy;
  const first = lines[0];
  const main = first
    ? moveName(first)
    : editing
      ? "摆棋中"
      : end || (busy ? "计算中…" : "暂无建议");
  const description = editing
    ? "确认行棋方后点击完成"
    : end
      ? "使用底部箭头回看整局"
      : hint || first?.note || "点击棋盘落子，查看下一步变化";
  $("results").innerHTML =
    `<div class="lead"><small>${first ? "首选走法" : busy ? "正在分析" : "当前局面"}</small><strong>${esc(main)}</strong><p>${esc(description)}</p></div>` +
    lines
      .map((m, i) =>
        btn(
          "line-" + i,
          `<em>${i + 1}</em>${esc(moveName(m))}<small>${esc(m.note || "查看推演")}</small>${icon("chevron-right")}`,
          "row " + (!i ? "first" : ""),
        ),
      )
      .join("");
  icons();
}
function refresh() {
  stop();
  selected = null;
  if (screen) return;
  paint();
  if (!editing && !g.end(pos)) analyze();
}
function light(s, ms) {
  return new Promise((ok, fail) => {
    worker = new Worker(new URL("./lite.js", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e) => ok(e.data);
    worker.onerror = fail;
    worker.postMessage({ kind, cols, s, ms });
  });
}
async function analyze(force = false) {
  stop();
  const id = serial,
    s = pos,
    power = capacity(settings.power),
    ms = Math.min(
      budget(settings),
      publicEdition && usesHost() ? 1500 : 8000,
      ai === pos.t
        ? { easy: 100, standard: 350, hard: 1500, adaptive: 900 }[
            settings.strength
          ] || 8000
        : 8000,
    ),
    fen = g.fen?.(s) || "",
    history = frames.slice(1, index + 1).map((f) => f.m);
  const started = performance.now(),
    mode = settings.mode === "pro" && power === "eco" ? "lite" : settings.mode;
  const key = cacheKey(kind, cols, s, ms, mode, history),
    hit = force || mode === "remote" ? null : cached(key);
  busy = true;
  source =
    mode === "remote"
      ? "远程计算"
      : (mode === "pro" && proNames[kind]) || (mode === "host" && proNames[kind] && "云端 · "+proNames[kind]) || "轻量搜索";
  hint = mode==="host" && proNames[kind] ? "棋室服务器计算中，画面保留在本机" : "首次使用时按需加载，棋局可继续操作";
  board();
  panel();
  let result,fallback="";
  const valid = (a) =>
    a
      ?.filter(
        (m) =>
          Number.isInteger(m.to) &&
          m.to >= -1 &&
          m.to < cols * rows &&
          (!moving() ||
            (Number.isInteger(m.from) &&
              m.from >= 0 &&
              m.from < cols * rows)) &&
          g.play(s, m),
      )
      .slice(0, 3);
  try {
    if (hit) {
      source = hit.source;
      result = hit.lines;
    } else if (mode === "remote") {
      ctrl = new AbortController();
      const target = new URL(settings.url);
      if (
        target.protocol !== "https:" &&
        !(
          target.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(target.hostname)
        )
      )
        throw Error();
      const resp = await fetch(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, cols, rows, s, ms, fen, history }),
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(ms + 15000)]),
      });
      if (!resp.ok) throw Error();
      const data = await resp.json();
      if (id !== serial) return;
      source = String(data.name || "远程引擎").slice(0, 30);
      result = legalLines(kind,s,data.lines);
    } else if (["pro","host"].includes(mode) && proNames[kind]) {
      const data = await proAnalyze(kind, s, fen, ms, history,({bytes,size})=>{
        if(id!==serial||!busy)return;
        const progress=size?Math.min(100,Math.round(bytes*100/size))+"%":(bytes/1048576).toFixed(1)+" MB";
        hint = "本机引擎资源加载中 · "+progress;
        const p=$("results").querySelector(".lead p");
        if(p)p.textContent=hint;
      });
      if (id !== serial) return;
      result = valid(data);
    }
  } catch (err) {
    if(id===serial){
      fallback=mode==="host"? (err?.message?.includes("登录")?"登录已过期，请刷新网页。":"棋室计算暂不可用。"):"";
      console.warn("引擎未就绪", err?.name||"engine");
    }
  }
  if (id !== serial) return;
  hint = "";
  if (!result?.length) {
    if (source !== "轻量搜索")
      hint = (fallback || "专业或远程引擎不可用，")+"已切换本机轻量搜索";
    source = "轻量搜索";
    panel();
    try {
      const r = await light(s, Math.min(ms, 2500));
      if (id !== serial) return;
      result = valid(r);
    } catch {
      if (id !== serial) return;
      result = valid(g.analyze(s, 160));
    }
  }
  if (id !== serial) return;
  worker?.terminate();
  worker = null;
  busy = false;
  lines = result || [];
  if (!hit && mode !== "remote" && !hint) remember(key, source, lines);
  Object.assign(metrics, {
    source,
    elapsed: Math.round(performance.now() - started),
    requested: ms,
    cached: !!hit,
  });
  if (!lines.length) hint = "请检查棋盘和行棋方";
  board();
  panel();
  if (lines.length && settings.voice) speak();
  if (ai === pos.t && lines.length)
    autoTimer = setTimeout(() => {
      if (id === serial)
        play(selectAI(lines, settings.strength, recentAI(kind)));
    }, 400);
}
function speak() {
  if (!lines[0]) return;
  sayMove(context());
}
function play(m) {
  if (editing || g.end(pos)) return;
  const move = {
    to: m.to,
    ...(moving()
      ? { from: m.from, ...(m.promotion ? { promotion: m.promotion } : {}) }
      : {}),
  };
  const s = g.play(pos, move);
  if (!s) return toast(g.forbidden?.(pos, move.to) || "这里不能落子");
  frames.splice(++index);
  frames.push({ s, m: move });
  pos = s;
  if (ai && g.end(pos)) {
    const outcome = g.end(pos),
      winner = outcome.startsWith(side(1))
        ? 1
        : outcome.startsWith(side(-1))
          ? -1
          : 0;
    recordResult({
      kind,
      mode: "ai",
      opponent: "AI 陪练",
      outcome: winner === 0 ? "和" : winner === ai ? "负" : "胜",
    });
    saveCopy({
      ...root(),
      name: `${types[kind][0]}陪练 · ${outcome} · ${new Date().toLocaleString("zh-CN")}`,
    });
    ai = 0;
  }
  store();
  refresh();
}
$("board").onclick = (e) => {
  const i = mapper(e);
  if (i < 0) return;
  if (editing) {
    if (Math.abs(ink) === 1 && moving())
      pos.b = pos.b.map((v) => (v === ink ? 0 : v));
    pos.b[i] = ink;
    board();
    return;
  }
  if (g.end(pos)) return toast("本局已结束，可复盘或新开一局");
  if (ai === pos.t) return toast("电脑正在思考");
  if (!moving()) return play({ to: i });
  if (pos.b[i] * pos.t > 0) {
    selected = selected === i ? null : i;
    board();
    return;
  }
  if (selected == null) return toast("请先选择己方棋子");
  if (
    kind === "chess" &&
    Math.abs(pos.b[selected]) === 6 &&
    [0, 7].includes(i >> 3) &&
    g.moves(pos).some((m) => m.from === selected && m.to === i)
  )
    return modal(
      "选择升变棋子",
      ["后", "车", "象", "马"]
        .map((v, j) => btn("promote:" + i + ":" + "qrbn"[j], v))
        .join(""),
    );
  play({ from: selected, to: i });
};
function edit(b) {
  stop();
  ai = 0;
  editing = true;
  ink = 1;
  selected = null;
  pos = { ...g.initial(), b: (b || pos.b).slice(), t: pos.t, key: "" };
  if (!moving() && kind !== "reversi")
    pos.t = pos.b.reduce((s, n) => s + n, 0) > 0 ? -1 : 1;
  paint();
  $("editor").scrollIntoView({ block: "nearest" });
}
function jump(i) {
  if (editing) return;
  ai = 0;
  index = Math.max(0, Math.min(i, frames.length - 1));
  pos = frames[index].s;
  store();
  refresh();
}
function reset() {
  close();
  load(kind, { cols: kind === "go" ? size : cols });
}
function lineDialog(i) {
  const m = lines[i];
  if (!m) return;
  let temp = pos;
  const pv = [];
  for (const p of (m.pv?.length ? m.pv : [m]).slice(0, 18)) {
    const next = g.play(temp, p);
    if (!next) break;
    pv.push(p);
    temp = next;
  }
  modal(
    "走法推演",
    `<p>${esc(source)} · ${esc(m.note)} </p><p class="muted">点选某一步，将此前变化放到棋盘上。之后可以逐步回退。</p><div class="pv">${pv.map((p, j) => btn("pv:" + i + ":" + j, `${j + 1}. ${moveName(p)}`)).join("")}</div>${btn("play-" + i, "采用 " + moveName(m), "green")}`,
  );
}
function settingsDialog() {
  const sel = (name, list, value) =>
    `<select id="${name}">${Object.entries(list)
      .map(
        ([k, v]) =>
          `<option value="${k}" ${k == value ? "selected" : ""}>${esc(v)}</option>`,
      )
      .join("")}</select>`;
  modal(
    "分析设置",
    `<label>计算模式${sel("mode", { ...(roomReady()?{host:"棋室云计算 · 只传棋局，不传画面"}:{}),pro: "本机专业引擎 · 按需加载", lite: "轻量搜索 · 节省资源", remote: "自托管计算服务" }, settings.mode)}</label><label>单步思考预算${sel("ms", { 300: "快速 · 0.3 秒", 900: "标准 · 0.9 秒", 3000: "深入 · 3 秒", 8000: "研究 · 8 秒" }, settings.ms)}</label><label id="endpoint">自托管服务地址<input id="url" placeholder="https://…/analyze" value="${esc(settings.url)}"><small>将发送棋局和着法。请使用自己的可信服务。</small></label><p class="muted">${Object.entries(
      proNames,
    )
      .map(([k, v]) => types[k][0] + " · " + esc(v))
      .join(
        "<br>",
      )}<br>黑白棋、四子棋、井字棋 · 本机轻量搜索</p><p class="muted">专业引擎加载失败时自动改用轻量搜索。实际棋力随设备、模型和思考时间变化。轻量模式最多计算 2.5 秒。<a href="./pro/NOTICE.md" target="_blank" rel="noopener">引擎来源与许可</a></p>${btn("set", "应用设置", "green")}`,
  );
  $("content").insertAdjacentHTML(
    "afterbegin",
    performanceInfo(settings.power) +
      `<label>设备策略${sel("power", { auto: "自动 · 根据本机运算与资源判断", eco: "省电 · 本机轻量搜索，最多 0.45 秒", normal: "均衡 · 标准相机采样", boost: "性能 · 提高相机采样质量" }, settings.power || "auto")}</label>`,
  );
  const tools=document.createElement("div");
  tools.className="netrow";
  tools.innerHTML=btn("diagnose","运行诊断","outline")+(publicEdition?btn("benefits","粉丝功能","outline"):"");
  $("content").prepend(tools);
  if(publicEdition){
    $("mode").querySelector('option[value="remote"]')?.remove();
    $("url").value="";
    tools.insertAdjacentHTML("afterend",'<small>在线对弈无需访问码。公共云端每步最多计算 1.5 秒，繁忙时回到本机。</small>');
  }
  if(roomReady())$("mode").parentElement.insertAdjacentHTML("afterend",'<p class="muted">云计算仅向万棋服务发送棋局和着法。本机模式在设备上分析。两种模式下相机图像均留在本机。</p>');
  $("mode").onchange = () => {
    $("endpoint").hidden=$("mode").value!=="remote" || publicEdition;
    for(const opt of $("ms").options)opt.disabled=publicEdition&&$("mode").value==="host"&&+opt.value>1500;
    if(publicEdition&&$("mode").value==="host"&&+$("ms").value>1500)$("ms").value="900";
  };
  $("mode").onchange();
}
function library() {
  modal(
    "棋谱库",
    `<p class="muted">默认保存在此浏览器。可合并云存档，或导入其他设备导出的棋谱。</p>${btn("cloud", "云同步与导入", "outline")}` +
      lib
        .map(
          (d, i) =>
            `<div class="lib">${btn("open-" + i, esc(d.name) + " · " + types[d.kind][0] + " " + d.moves.length + " 手")}${btn("export-" + i, icon("download"))}${btn("delete-" + i, icon("trash-2"))}</div>`,
        )
        .join("") +
      (!lib.length ? "<p>还没有收藏的对局。</p>" : "") +
      btn("save", "保存当前棋局", "green"),
  );
}
function save() {
  modal(
    "保存棋谱",
    `<label>棋谱名称<input id="name" maxlength="36" ${isToy?"readonly":""} value="${types[kind][0]} ${new Date().toLocaleString("zh-CN")}"></label>${btn("keep", "保存在本机", "green")}`,
  );
}
function camera() {
  if (["ttt", "connect4"].includes(kind))
    return toast("当前棋种请使用数字棋盘");
  ai = 0;
  stop();
  selected = null;
  paint();
  openVision({
    hosted:usesHost(),
    kind,
    cols,
    rows,
    state: pos,
    power: capacity(settings.power),
    game: g,
    onClose: (reason) => { if(reason!=="switch"&&reason!=="apply")refresh(); },
    onCheckpoint: saveCopy,
    onSwitch: (k,width)=>{
      if(k==="go"){size=width;put("size",size)}
      load(k);
      camera();
    },
    onScan: (b, t, sequence) => {
      if(sequence?.moves?.length){
        load(kind,{cols,initial:sequence.initial,moves:sequence.moves,index:sequence.moves.length});
        toast("已导入 "+sequence.moves.length+" 手跟踪棋谱，可回退复盘");
        return;
      }
      edit(b);
      pos.t = t;
      paint();
    },
    suggest: async (s,sequence=[]) => {
      stop();
      const id = serial;
      const ended = g.end(s);
      if (ended) return { text: ended };
      let r,
        candidates = [],
        name = "轻量";
      if (
        proNames[kind] &&
        settings.mode !== "lite" &&
        (usesHost() || capacity(settings.power) !== "eco")
      )
        try {
          candidates = await proAnalyze(
            kind,
            s,
            g.fen?.(s) || "",
            Math.min(budget(settings), 1500),
            sequence,
          );
          r = candidates[0];
          name = (usesHost()?"云端 ":"")+proNames[kind].split(" ")[0];
        } catch {}
      if (id !== serial) throw Error();
      if (!r || !g.play(s, r)) {
        name = "轻量";
        candidates = await light(s, 300);
        r = candidates[0];
      }
      if (id!==serial||!r) throw Error();
      return {
        text: name + " · 推荐 " + moveName(r),
        to: r.to,
        from: r.from,
        lines: candidates.slice(0, 3),
      };
    },
  });
}
function action(a) {
  const [op, v, d] = a.split(/[:-]/),
    i = Number(v);
  if (a.startsWith("ink:")) {
    ink = Number(a.slice(4));
    paint();
    return;
  }
  switch (op) {
    case "diagnose":
      diagnostics({settings,kind,modal,btn,icon});
      break;
    case "testcam":
      close();
      if(editing)return toast("请先完成摆棋");
      if(screen)display("");
      if(["ttt","connect4"].includes(kind))load("gomoku");
      camera();
      document.querySelector('.wqv [data-v=debug]')?.click();
      break;
    case "benefits":
      benefits("粉丝功能",true).then(ok=>{if(ok){if(screen)display(screen);toast("核验成功，可使用个人云棋谱、自然语音与问答")}});break;
    case "lock":
      return logout(toast);
    case "studio":
      display("");
      refresh();
      break;
    case "home":
      lobby();
      break;
    case "daily":
    case "tournament":
    case "mistakes":
    case "review": {
      if (editing) return toast("请先完成摆棋");
      ai = 0;
      stop();
      cancelPro();
      cancelSpeech();
      const open =
        op === "review" || op === "mistakes" ? openReview : openTraining;
      open({
        ...context(),
        mode: op,
        onClose: resume,
        onSave: saveCopy,
        jump: (i) => {
          display("");
          jump(i);
        },
      });
      break;
    }
    case "arena":
      if (editing) return toast("请先完成或取消摆棋");
      ai = 0;
      stop();
      cancelPro();
      cancelSpeech();
      paint();
      arena({
        kind,
        cols,
        entry: v,
        onResult: (r) =>
          recordResult({
            id: r.id,
            kind: r.kind,
            mode: r.rated ? "rated" : "friend",
            outcome: !r.winner ? "和" : r.winner === r.side ? "胜" : "负",
            opponent: r.players[r.side === 1 ? 1 : 0]?.nick || "棋友",
          }),
        finish: resume,
        review: (r) => {
          const d = {
            kind: r.kind,
            cols: r.cols,
            initial: game(r.kind, r.cols).initial(),
            moves: r.moves,
            index: r.moves.length,
            name: `${r.players.map((p) => p?.nick || "棋友").join(" 对 ")} · ${r.result}`,
          };
          if (put("lib", [d, ...lib])) {
            lib.unshift(d);
            toast("对局已保存，可逐步复盘");
          } else toast("存储不足，仅打开复盘");
          display("");
          load(d.kind, d);
        },
      });
      break;
    case "listen":
      if (!editing)
        listenCommand({
          onCommand: (cmd) => {
            if (!screen && !editing && !document.querySelector("dialog[open]"))
              action(cmd);
          },
          toast,
        });
      break;
    case "coach":
      if (publicEdition && v==="ask"&&!verified()){
        benefits("教练问答").then(ok=>{if(ok && verified())action("coach-ask")});
        return;
      }
      if (editing) return toast("请先完成或取消摆棋");
      ai = 0;
      clearTimeout(autoTimer);
      paint();
      openCoach({
        ...context(),
        lines: busy && v !== "voice" ? g.analyze(pos, 100) : lines,
        source: busy ? "本机快速推演" : source,
        action,
        initialTab: v === "ask" ? 4 : v === "voice" ? 3 : 0,
      });
      break;
    case "cloud":
      if (editing) return toast("请先完成或取消摆棋");
      close();
      cloud({
        lib,
        root,
        accept: (data) => {
          if (!put("lib", data)) return false;
          lib = data;
          if (screen) display(screen);
          return true;
        },
      });
      break;
    case "game":
      if (!editing) load(v);
      else toast("请先完成或取消摆棋");
      break;
    case "jump":
      close();
      jump(i);
      break;
    case "start":
      jump(0);
      break;
    case "back":
      jump(index - 1);
      break;
    case "forward":
      jump(index + 1);
      break;
    case "last":
      jump(frames.length - 1);
      break;
    case "record":
      $("record").scrollIntoView({ behavior: "smooth" });
      break;
    case "new":
      modal(
        "开启新局",
        `<p>将替换当前${types[kind][0]}进度。需要保留时，请先保存棋谱。</p>${kind === "go" ? '<label>棋盘大小<select id="size">' + [9, 13, 19].map((n) => `<option ${n === cols ? "selected" : ""} value="${n}">${n} 路</option>`).join("") + "</select></label>" : ""}${btn("reset", "开始新局", "green")}${btn("save", "先保存棋谱")}`,
      );
      break;
    case "reset":
      if ($("size")) {
        size = +$("size").value;
        put("size", size);
      }
      reset();
      break;
    case "pass":
      play({ to: -1 });
      break;
    case "best":
      if (lines[0]) play(lines[0]);
      break;
    case "play":
      close();
      play(lines[i]);
      break;
    case "line":
      lineDialog(i);
      break;
    case "pv": {
      close();
      ai = 0;
      const m = lines[i];
      for (const p of (m.pv?.length ? m.pv : [m]).slice(0, +d + 1)) {
        const s = g.play(pos, p);
        if (!s) break;
        frames.splice(++index);
        frames.push({ s, m: p });
        pos = s;
      }
      store();
      refresh();
      break;
    }
    case "analyze":
      analyze(true);
      break;
    case "edit":
      edit();
      break;
    case "cancel":
      editing = false;
      jump(index);
      break;
    case "flip":
      pos.t *= -1;
      paint();
      break;
    case "clear":
      pos.b.fill(0);
      board();
      break;
    case "apply":
      if (
        moving() &&
        [1, -1].some((n) => pos.b.filter((x) => x === n).length !== 1)
      )
        return toast("双方各需一枚王或将帅");
      if (
        kind === "xiangqi" &&
        [1, -1].some((n) => {
          let j = pos.b.indexOf(n);
          return j % 9 < 3 || j % 9 > 5 || (n === 1 ? j < 63 : j >= 27);
        })
      )
        return toast("将帅必须在己方九宫内");
      if (
        kind === "reversi" &&
        !g.moves(pos).length &&
        g.moves({ ...pos, t: -pos.t }).length
      )
        return toast("当前一方无合法落点，请切换行棋方");
      frames = [{ s: pos }];
      index = 0;
      editing = false;
      store();
      refresh();
      break;
    case "promote":
      close();
      play({ from: selected, to: i, promotion: d });
      break;
    case "voice":
      settings.voice = !settings.voice;
      put("settings", settings);
      if (settings.voice) speak();
      else cancelSpeech();
      paint();
      toast(settings.voice ? "已开启语音提示" : "语音已关闭");
      break;
    case "bot":
      if (ai) {
        ai = 0;
        refresh();
      } else
        modal(
          "人机对弈",
          `<p>电脑自动应对，回退棋谱将退出陪练。自适应根据本机最近八局同棋种胜负调整候选走法。</p><label>难度<select id="strength">${Object.entries(
            {
              adaptive: "自适应",
              easy: "入门",
              standard: "进阶",
              hard: "高手",
              max: "全力",
            },
          )
            .map(
              ([k, n]) =>
                `<option value="${k}" ${k === (settings.strength || "adaptive") ? "selected" : ""}>${n}</option>`,
            )
            .join(
              "",
            )}</select></label>${g.end(pos) ? "<p>当前对局已结束，选择执棋方将开始新局。</p>" : ""}${btn("human:1", "我执" + side(1), "green")}${btn("human:2", "我执" + side(-1), "green")}`,
        );
      break;
    case "human":
      settings.strength = $("strength").value;
      put("settings", settings);
      close();
      if (g.end(pos)) load(kind, { cols });
      ai = i === 1 ? -1 : 1;
      refresh();
      break;
    case "settings":
      settingsDialog();
      break;
    case "set": {
      const mode = $("mode").value,
        url = $("url").value.trim();
      if (
        mode === "remote" &&
        !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url)
      )
        return $("url").focus();
      settings = {
        ...settings,
        mode,
        url,
        ms: +$("ms").value,
        power: $("power").value,
      };
      cancelPro();
      useHost(usesHost());
      put("settings", settings);
      close();
      if (!editing) refresh();
      break;
    }
    case "camera":
      if(editing)return toast("请先完成或取消摆棋");
      if(screen)display("");
      camera();
      break;
    case "library":
      if (!editing) library();
      break;
    case "save":
      save();
      break;
    case "keep": {
      const item = {
        ...root(),
        name: $("name").value.trim() || types[kind][0],
      };
      if (!put("lib", [item, ...lib])) {
        close();
        return toast("本机存储空间不足");
      }
      lib.unshift(item);
      close();
      if (screen) display(screen);
      toast("已保存到本机棋谱库");
      break;
    }
    case "open":
      close();
      display("");
      load(lib[i].kind, lib[i]);
      break;
    case "delete":
      modal(
        "删除此棋谱？",
        `<p>${esc(lib[i].name)}</p>${btn("remove-" + i, "确认删除", "green")}${btn("library", "取消")}`,
      );
      break;
    case "remove":
      lib.splice(i, 1);
      put("lib", lib);
      if (screen) display(screen);
      library();
      break;
    case "export": {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(lib[i])], { type: "application/json" }),
      );
      a.download = "wanqi-" + lib[i].kind + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      break;
    }
    case "rules":
      modal(
        types[kind][0] + " · " + types[kind][4],
        `<p>${types[kind][5]}</p><p>${moving() ? "先选己方棋子，再点击目标位置。" : "点击棋盘落子。"} 盘面数字表示引擎推荐顺序。点击候选走法查看后续推演。推演代表一种可能的应对。</p><p>识别实物时先对齐棋盘四角，再核对棋子及行棋方。编辑局面会开启新棋谱，重置劫争及特殊走法历史。</p><p class="muted">仅用于自我练习、复盘或双方同意的教学。摄像头画面在本机处理。${navigator.serviceWorker?.controller ? "已启用本机资源缓存。" : "预览环境可能限制缓存、摄像头和语音。"}</p>${btn("settings", "查看引擎设置", "green")}`,
      );
      break;
    case "close":
      close();
  }
}
document.addEventListener("click", (e) => {
  const hub = e.target.closest("[data-hub]")?.dataset.hub;
  if (hub) {
    if (["home", "learn", "battle", "mine"].includes(hub)) return lobby(hub);
    if (["create", "rank", "watch", "quick"].includes(hub))
      return action("arena-" + hub);
    if (hub.startsWith("pick-")) {
      display("");
      return load(hub.slice(5));
    }
    if (hub === "scan") {
      display("");
      if (["connect4", "ttt"].includes(kind)) load("gomoku");
      return action("camera");
    }
    if (["bot", "ask", "voiceTab", "coach"].includes(hub)) {
      display("");
      refresh();
      return action(
        hub === "ask" ? "coach-ask" : hub === "voiceTab" ? "coach-voice" : hub,
      );
    }
    return action(hub);
  }
  const a = e.target.closest("[data-act]");
  if (a && !a.disabled) action(a.dataset.act);
});
$("modal").onclose = () => {
  if (ai === pos.t && !busy && !editing && !g.end(pos)) refresh();
};
load(get("last", "gomoku"));
display("home");
if((privateSite||webRoom)&&/^#(?:join=[0-9]{6}|watch=[A-F0-9]{10})$/.test(location.hash)){
  action("arena-"+(location.hash.startsWith("#join=")?"join":"watch"));
}
if (
  import.meta.env.PROD && !roomReady() &&
  "serviceWorker" in navigator &&
  window.top === window
)
  navigator.serviceWorker.register("./sw.js").catch(() => {});

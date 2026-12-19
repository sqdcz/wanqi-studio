import {benefits,verified,modelFetch,checkInput} from './fans.js';
import {hasFeature,privateSite,publicEdition,isToy} from './hosting.js';
import "./coach.css";
export { listenCommand } from "./voice.js";
import {
  speak,
  cancelSpeech,
  voiceCommand,
  listenOnce,
  proxyUrl,
} from "./voice.js";
const target = (kind) => ({ renju: 5, gomoku: 5, connect4: 4, ttt: 3 })[kind];
import { game, types } from "./games.js";
import { draw, piece } from "./board.js";

const key = "wq2-coach-voice";
const escape = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const btn = (id, text, style = "") =>
  `<button type="button" data-coach="${id}" class="${style}">${text}</button>`;
const chinese = [
  "零",
  "一",
  "二",
  "三",
  "四",
  "五",
  "六",
  "七",
  "八",
  "九",
  "十",
  "十一",
  "十二",
  "十三",
  "十四",
  "十五",
  "十六",
  "十七",
  "十八",
  "十九",
];
const names = ["", "王", "后", "象", "马", "车", "兵"];
const unit = (kind, v) =>
  kind === "chess" ? names[Math.abs(v)] : piece(kind, v);
const moved = (kind) => kind === "chess" || kind === "xiangqi";
function loadVoice() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(key)) || {};
  } catch {}
  return {
    voice: saved.voice ?? (privateSite && hasFeature("voice")?"wanqi-melo":""),
    pitch: Math.max(0.5, Math.min(1.5, +saved.pitch || 1)),
    volume: Math.max(0, Math.min(1, Number(saved.volume ?? 1))),
    remote: !publicEdition && saved.remote === true,
    tts: saved.tts || "",
    detail: saved.detail === true,
    rate: Math.max(0.6, Math.min(1.6, +saved.rate || 0.95)),
  };
}
function humanMove(ctx, s, m, spoken = false) {
  const { kind, coord } = ctx;
  if (m.to < 0) return "停一手";
  const location = (i) =>
    spoken
      ? coord(i).replace(/(\d+)$/, (_, r) => " " + (chinese[r] || r))
      : coord(i);
  if (!moved(kind)) return "落在 " + location(m.to);
  const value = s.b[m.from],
    p = Math.abs(value),
    name = spoken && kind === "xiangqi" && p === 5 ? "居" : unit(kind, value);
  if (kind === "xiangqi") {
    const file = (i) => chinese[s.t > 0 ? 9 - (i % 9) : (i % 9) + 1];
    const distance = (Math.floor(m.from / 9) - Math.floor(m.to / 9)) * s.t;
    const same = s.b.some(
      (v, i) => v === value && m.from !== i && i % 9 === m.from % 9,
    );
    if (!same) {
      const suffix =
        !distance || [2, 3, 4].includes(p)
          ? file(m.to)
          : chinese[Math.abs(distance)];
      return (
        name +
        file(m.from) +
        (distance > 0 ? "进" : distance < 0 ? "退" : "平") +
        suffix
      );
    }
  }
  if (kind === "chess" && p === 1 && Math.abs(m.from - m.to) === 2)
    return m.to > m.from ? "王翼易位" : "后翼易位";
  const promotion = m.promotion
    ? `，升变为${{ q: "后", r: "车", n: "马", b: "象" }[m.promotion] || names[m.promotion] || "后"}`
    : "";
  return `${name}从 ${location(m.from)} ${s.b[m.to] ? "吃到" : "走到"} ${location(m.to)}${promotion}`;
}
export function sayMove(ctx) {
  const { lines, pos, side, toast } = ctx;
  if (!lines?.length) return;
  const pref = loadVoice(),
    extra = pref.detail
      ? replay(ctx, game(ctx.kind, ctx.cols), lines[0])[0]?.detail || ""
      : "";
  speak(
    `${side(pos.t)}方，建议${humanMove(ctx, pos, lines[0], true)}。${extra}`,
    pref,
    toast,
  );
}
function lost(s, next) {
  let n = 0;
  for (let i = 0; i < s.b.length; i++)
    if (s.b[i] * s.t < 0 && next.b[i] * s.t >= 0) n++;
  return n;
}
function run(b, to, t, n) {
  let longest = 0,
    ends = 0;
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]) {
    let len = 1,
      empty = 0;
    for (const d of [-1, 1])
      for (
        let x = (to % n) + d * dx, y = Math.floor(to / n) + d * dy;
        x >= 0 && y >= 0 && x < n && y < b.length / n;
        x += dx * d, y += dy * d
      ) {
        if (b[x + n * y] !== t) {
          if (!b[x + n * y]) empty++;
          break;
        }
        len++;
      }
    if (len > longest || (len === longest && empty > ends)) {
      longest = len;
      ends = empty;
    }
  }
  return { longest, ends };
}
function chain(b, to, t, n) {
  const group = new Set([to]),
    space = new Set();
  for (const i of group)
    for (const j of [i - n, i + n, i - 1, i + 1]) {
      if (j < 0 || j >= b.length || Math.abs((i % n) - (j % n)) > 1) continue;
      if (!b[j]) space.add(j);
      else if (b[j] === t) group.add(j);
    }
  return `${group.size} 子相连，共 ${space.size} 口气${space.size === 1 ? "，正被打吃" : ""}`;
}
function facts(ctx, g, s, m, next) {
  const { kind, cols, side } = ctx,
    count = lost(s, next),
    to = m.to,
    parts = [];
  if (to < 0) parts.push("本手不落子，连续两次停着将按盘面数子");
  else if (kind === "go") {
    if (count) parts.push(`提掉 ${count} 子`);
    parts.push("落点所在棋块有 " + chain(next.b, to, s.t, cols));
    if (next.ko >= 0) parts.push("对方不能立即回提劫子");
  } else if (target(kind)) {
    const a = run(next.b, to, s.t, cols),
      b = run(s.b, to, -s.t, cols);
    if (b.longest >= target(kind)) parts.push("占住对方的连线点");
    if (a.longest >= target(kind)) parts.push(`连成 ${a.longest} 子`);
    else if (a.longest > 1)
      parts.push(
        `最长连成 ${a.longest} 子，${["两端已封", "一端可延伸", "两端均可延伸"][a.ends]}`,
      );
    else
      parts.push(
        to === (s.b.length - 1) / 2
          ? "占住棋盘正中心，可向四条线展开"
          : "落点暂未连子，可观察下一手的连接机会",
      );
  } else if (kind === "reversi") {
    parts.push(`翻转 ${count} 子`);
    if ([0, 7, 56, 63].includes(to)) parts.push("角上的棋子不会再被翻转");
    const n = g.moves(next).length;
    if (n)
      parts.push(
        next.t === s.t ? "对手无处可下，本方连走" : `对手有 ${n} 个合法落点`,
      );
  } else {
    if (count)
      parts.push(
        s.b[to] ? `吃掉${side(-s.t)}方的${unit(kind, s.b[to])}` : "吃过路兵",
      );
    if (
      kind === "xiangqi" &&
      Math.abs(s.b[m.from]) === 6 &&
      Math.floor(m.from / 9) < 5 !== Math.floor(to / 9) < 5
    )
      parts.push("过河后可向左右走");
    if (
      kind === "chess" &&
      Math.abs(s.b[m.from]) === 1 &&
      Math.abs(to - m.from) === 2
    )
      parts.push("王和车完成易位");
    const n = g.moves(next).length;
    if (n) parts.push(`轮到${side(next.t)}方，有 ${n} 种合法走法`);
  }
  const end = g.end(next);
  if (end) parts.push(end);
  return parts.join("。") + "。";
}
function replay(ctx, g, line) {
  let s = ctx.pos;
  const steps = [];
  for (const m of (line.pv?.length ? line.pv : [line]).slice(0, 12)) {
    if (g.end(s)) break;
    const next = g.play(s, m);
    if (!next) break;
    const label = ctx.side(s.t) + "方 · " + humanMove(ctx, s, m);
    steps.push({
      s: next,
      m,
      label,
      detail: facts(ctx, g, s, m, next),
      speech: ctx.side(s.t) + "方，" + humanMove(ctx, s, m, true),
    });
    s = next;
  }
  return steps;
}
const countMoves = (map, m, moveName) => {
  const key = moveName(m);
  map.set(key, (map.get(key) || 0) + 1);
};
function frequencies(map) {
  const total = [...map.values()].reduce((a, b) => a + b, 0);
  if (!total) return '<p class="cc-muted">尚无符合条件的记录。</p>';
  return [...map]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(
      ([name, n]) =>
        `<div class="cc-stat"><b>${escape(name)}</b><span>${n} / ${total} 次 · ${Math.round((n / total) * 100)}%</span><progress max="${total}" value="${n}"></progress></div>`,
    )
    .join("");
}
// Compare board differences only after checking the active player's rights.
function distance(a, b) {
  for (const k of ["t", "castle", "ep", "ko", "passes", "komi"])
    if (a[k] !== b[k]) return Infinity;
  let diff = 0;
  for (let i = 0; i < a.b.length; i++)
    if (a.b[i] !== b.b[i] && ++diff > 2) break;
  return diff;
}
async function habits(ctx, g, group, who, stale) {
  const exact = new Map(),
    near = new Map(),
    first = new Map();
  let samples = 0,
    used = 0,
    scanned = 0,
    skipped = 0,
    last = performance.now();
  for (const d of group) {
    let s = d.initial || g.initial(),
      seen = false;
    if (s.b?.length !== ctx.pos.b.length || !Array.isArray(d.moves)) {
      skipped++;
      continue;
    }
    for (const m of d.moves) {
      if (++scanned > 6000) break;
      if (performance.now() - last > 14) {
        await new Promise((r) => setTimeout(r, 0));
        if (stale()) return;
        last = performance.now();
      }
      try {
        const next = g.play(s, m);
        if (!next) {
          skipped++;
          break;
        }
        if (s.t === who) {
          if (!seen) {
            countMoves(first, m, ctx.moveName);
            seen = true;
            used++;
          }
          samples++;
          const diff = distance(ctx.pos, s);
          if (diff === 0) countMoves(exact, m, ctx.moveName);
          else if (diff <= 2 && g.play(ctx.pos, m))
            countMoves(near, m, ctx.moveName);
        }
        s = next;
      } catch {
        skipped++;
        break;
      }
    }
    if (scanned > 6000) break;
  }
  return (
    `<p class="cc-muted">${used} 份棋谱 · ${escape(ctx.side(who))}方 ${samples} 手${scanned > 6000 ? " · 仅扫描前 6000 手" : ""}${skipped ? ` · 跳过 ${skipped} 段无效记录` : ""}</p>` +
    (ctx.pos.t === who
      ? `<h4>与当前盘面相同的后续着法</h4>${frequencies(exact)}<h4>与当前盘面相差 1～2 格</h4>${frequencies(near)}<p class="cc-muted">同一行棋方及特殊走法权利，逐格比较，不合并旋转或镜像。相似局面仅计当前仍合法的走法。未比较长将和重复局面历史。</p>`
      : '<p class="cc-muted">切换到该方走棋的局面后，可对照本手与相似局面。</p>') +
    `<h4>每份棋谱中该方的第一手</h4>${frequencies(first)}<p class="cc-muted">列出频率前五的走法。重复存档会重复计入，摆棋记录也包括在内。这些频率不能视为未来落子概率。</p>`
  );
}
export function openCoach(ctx) {
  const {
      kind,
      cols,
      rows,
      pos,
      frames,
      index,
      lib = [],
      lines = [],
      moveName,
      side,
      source,
    } = ctx,
    g = game(kind, cols);
  const box = document.createElement("dialog");
  box.className = "wq-coach";
  box.setAttribute("aria-label", "棋局教练");
  const tabs = ["推演讲解", "本局复盘", "对手习惯", "语音", "问教练"];
  box.innerHTML = `<header><div><small>${escape(types[kind][0])} · 第 ${index} 手</small><h3>棋局教练</h3></div>${btn("close", "关闭")}</header><div class="cc-tabs">${tabs.map((tab, i) => btn("tab" + i, tab)).join("")}</div><div class="cc-body"></div>`;
  const $ = (selector) => box.querySelector(selector),
    body = $(".cc-body"),
    pref = loadVoice();
  let listening,
    lastResult = "",
    messages = [],
    style = "入门老师",
    generation = 0,
    branch = 0,
    step = 0,
    steps = [],
    timer,
    request,
    answer = "",
    spoken = false;
  const voice = window.speechSynthesis;
  function stop() {
    generation++;
    clearTimeout(timer);
    request?.abort();
    listening?.();
    listening = null;
    if (spoken) cancelSpeech();
    spoken = false;
  }
  async function announce(text) {
    if(publicEdition && pref.voice==="wanqi-melo" && !verified()){
      if(!await benefits("自然语音") || !box.open)return;
    }
    spoken = true;
    speak(text, pref, (t) => {
      const out = $(".cc-msg");
      if (out) out.textContent = t;
      else ctx.toast?.(t);
    });
  }
  function showStep() {
    const current = steps[step];
    if (!current) return;
    draw($(".cc-canvas"), {
      kind,
      cols,
      rows,
      b: current.s.b,
      last: current.m,
      lines: [],
      editing: false,
    });
    $(".cc-note").textContent = current.detail;
    $(".cc-step").textContent =
      `${step + 1} / ${steps.length}　${current.label}`;
    $("[data-coach=prev]").disabled = !step;
    $("[data-coach=next]").disabled = step === steps.length - 1;
  }
  function explain() {
    const end = g.end(pos),
      line = lines[branch];
    if (!line || end) {
      body.innerHTML = `<div class="cc-banner">${escape(end || "还没有候选走法")}</div><p>可切换到本局复盘查看棋谱，或在主棋盘分析完成后重新打开。</p>`;
      return;
    }
    steps = replay(ctx, g, line);
    step = 0;
    body.innerHTML = `<div class="cc-choices">${lines.map((m, i) => btn("pick" + i, `${i + 1}　${escape(moveName(m))}`, i === branch ? "cc-active" : "")).join("")}</div><p class="cc-muted">${escape(source)} · ${escape(line.note || "候选变化")} · 仅演示，不修改棋谱</p>`;
    if (!steps.length) {
      body.insertAdjacentHTML(
        "beforeend",
        "<p>当前局面无法验证这条变化，请重新分析。</p>",
      );
      return;
    }
    body.insertAdjacentHTML(
      "beforeend",
      `<div class="cc-stage"><canvas class="cc-canvas" aria-label="推演棋盘"></canvas><section><strong class="cc-step"></strong><p class="cc-note"></p><div class="cc-choices">${btn("prev", "上一步")}${btn("next", "下一步")}${btn("tell", "听讲解")}</div><small class="cc-msg" role="status"></small></section></div><p class="cc-muted">橙点为刚走的一手。后续变化来自引擎，实际应对可能不同。${steps.length === 1 ? "本次引擎只返回了一手。" : ""}</p>
    <details><summary>可选 · 自建大模型讲解</summary><p class="cc-muted">手动请求才会向你的代理发送本次推演的走法及盘面变化描述。代理会转交你配置的模型。不发送图片、历史棋谱、姓名或密钥。</p><label>你的代理地址<input class="cc-url" type="url" autocomplete="off" placeholder="http://127.0.0.1:8791/coach"></label>${btn("ask", "发送本次推演并讲解", "cc-active")}<div class="cc-answer" role="status"></div></details>`,
    );
    $(".cc-url").value = answer;
    presentRoomCoach();
    showStep();
  }
  function presentRoomCoach(){
    const more=$(".cc-url").closest("details");
    if(publicEdition)more.hidden=true;
    if(!hasFeature("coach"))return;
    more.insertAdjacentHTML("beforebegin",`<div class="cc-host"><div class="cc-choices">${btn("private","棋室教练 · Qwen3","cc-active")}</div><p class="cc-muted">按需向本棋室发送问题、风格和已核验的变化。模型可能有误，请以棋谱为准。</p><div class="cc-response" role="status"></div></div>`)
  }
  async function ask(question = "",local=false) {
    if(publicEdition && (!local || !await benefits("教练问答") || !box.open))return;
    const gen=generation;
    if(request && !request.signal.aborted)request.abort();
    const out = $(local?".cc-response":".cc-answer"),
      control = $(local?"[data-coach=private]":"[data-coach=ask]");
    if(!local)try {
      const url = new URL(
        $(".cc-url").value.trim() || "http://127.0.0.1:8791/coach",
      );
      if (
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !(
          url.protocol === "https:" ||
          (url.protocol === "http:" &&
            ["localhost", "127.0.0.1"].includes(url.hostname))
        )
      )
        throw Error();
      answer = url.href;
    } catch {
      out.textContent =
        "请使用 HTTPS 或本机回环地址，地址中不能包含密钥、查询参数或账号。";
      return;
    }
    if(!control||control.disabled)return;
    control.disabled = true;
    const presetQuestions=["为什么这样走？","对方怎么应？","还有其他走法吗？","上一手如何？"];
    if(isToy&&question && !presetQuestions.includes(question) && !await checkInput(question,'wanqi.question')){
      out.textContent="问题未通过检测或暂时无法核对，请换一种说法或使用预设问题。";
      control.disabled=false;return;
    }
    if(!box.open||gen!==generation)return;
    request = new AbortController();
    const cancel = request;
    out.textContent = local?"正在结合推演讲解…":"正在请求你的代理…";
    const limit = setTimeout(() => cancel.abort(), local?80000:35000);
    try {
      const res = await (local?modelFetch.bind(null,"coach"):fetch.bind(window,answer))({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          question,
          style,
          steps: steps.map(({ label, detail, m }) => ({
            move: moveName(m),
            label,
            detail,
          })),
        }),
        credentials: local?"same-origin":"omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: cancel.signal,
      });
      if(local && res.status===429){out.textContent="教练正在回答其他问题，请稍后再试。";return;}
      if (!res.ok) throw Error();
      const data = await res.json();
      if (typeof data.text !== "string" || !data.text.trim()) throw Error();
      const result =
        (local?(data.source==="qwen"?"棋室教练 · Qwen3\n首选　"+steps[0].label:"已核验的引擎变化"):"模型讲解 · 请以棋盘和引擎为准")+"\n"+data.text.slice(0, 2500);
      if (question && out.isConnected) {
        addMessage(question, result);
        out.textContent = "";
      } else out.textContent = result;
    } catch {
      out.textContent =
        local?"棋室教练暂时繁忙，可先查看本地回答。":"讲解服务不可用。请检查代理、浏览器跨域限制与模型配置。上方本地讲解仍可使用。";
    } finally {
      clearTimeout(limit);
      control.disabled = false;
    }
  }
  function addMessage(q, a) {
    messages.push([q, a]);
    messages = messages.slice(-8);
    lastResult = a;
    const log = $(".cc-log");
    log.innerHTML = messages
      .map(
        ([q, a]) =>
          `<div class="cc-mine">${escape(q)}</div><div class="cc-their">${escape(a)}</div>`,
      )
      .join("");
    log.scrollTop = log.scrollHeight;
  }
  function answerHere(q) {
    const end = g.end(pos),
      pv = steps;
    if (/刚才|上一步|上一手|刚刚/.test(q)) {
      if (!index) return "现在是起局，没有上一步。";
      const before = frames[index - 1].s,
        m = frames[index].m;
      return `上一手${side(before.t)}方${humanMove(ctx, before, m)}。${facts(ctx, g, before, m, pos)}如需判断这手是否失误，可以在全盘分析中和引擎推荐比较。`;
    }
    if (/规则|玩法|禁手|怎么下/.test(q)) return types[kind][5];
    if (end) return end + "。可以切换到复盘，回看关键手。";
    if (!pv.length) return "暂无引擎候选。请先重新分析，然后再打开教练。";
    const show = (x) => x.label.replace(" · ", "") + "。" + x.detail;
    if (/其他|第二|备选|另|换一/.test(q))
      return (
        lines
          .slice(1)
          .map((line) => replay(ctx, g, line)[0])
          .filter(Boolean)
          .map(show)
          .join("\n") || "这次引擎只返回了一个候选。"
      );
    if (/对面|对方|对手|应对|反击/.test(q)) {
      const reply = pv.find((_, i) => i > 0 && pv[i - 1].s.t === -pos.t);
      return reply
        ? `假设先走${pv[0].label}，一种后续变化是${show(reply)}实际应对以棋盘为准。`
        : "这条变化还没有对方应手，请尝试增加思考时间。";
    }
    if (/未来|接下来|后续|推演|几步|五步/.test(q))
      return (
        "按引擎给出的变化，接下来可以这样走。\n" +
        pv
          .slice(0, 5)
          .map((s, i) => `${i + 1}. ${show(s)}`)
          .join("\n")
      );
    if (/吃|提子|翻转/.test(q)) {
      const takes = lines
        .map((l) => replay(ctx, g, l)[0])
        .filter((x) => x && lost(pos, x.s));
      return takes.length
        ? `当前候选中有这些直接得子变化。\n${takes.map(show).join("\n")}`
        : "已有候选没有立即得子。若想判断具体吃法，可以先在盘上试走，再看对方回应。";
    }
    if (
      /局势|怎么走|哪|推荐|好|分析|为什么|为何|解释|建议|讲|策略|思路|怎么办|走法|下一/.test(
        q,
      )
    ) {
      const intro =
        style === "温柔陪练"
          ? "先看一个小变化。"
          : style === "严格教练"
            ? "先核对落点，再检查对方应手。"
            : style === "趣味解说"
              ? "来看这一手！"
              : "";
      return (
        intro +
        show(pv[0]) +
        (style === "极简模式"
          ? ""
          : (style === "职业教练"
              ? `\n${source} · ${lines[0].note || "主变"}`
              : "") +
            (pv[1]
              ? "\n下一手可能是" + show(pv[1])
              : "\n本次只算出一手，后续还需验证。"))
      );
    }
    return "我能根据当前棋谱解释首选、备选、对方应手和上一步。要讨论更具体的问题，请展开下方自建模型选项。";
  }
  function chat() {
    if(publicEdition&&!verified()){
      body.innerHTML=`<div class="cc-banner">教练问答</div><p>关注 UP 主并给最新视频三连后，可以就当前棋局提问，或让教练解读引擎变化。</p><div class="cc-choices">${btn("verifyChat",isToy?"查看与核验":"在 B 站核验","cc-active")}${btn("tab0","查看免费推演")}</div><small class="cc-muted">本机推演讲解和逐手复盘一直可用。</small>`;
      return;
    }
    steps = lines[0] ? replay(ctx, g, lines[0]) : [];
    body.innerHTML = `<div class="cc-choices"><select aria-label="教练风格" class="cc-style">${["入门老师", "职业教练", "温柔陪练", "严格教练", "趣味解说", "极简模式"].map((s) => `<option>${s}</option>`).join("")}</select></div><div class="cc-log" role="log"></div><div class="cc-choices">${["为什么这样走？", "对方怎么应？", "还有其他走法吗？", "上一手如何？"].map((q, i) => btn("cue" + i, q)).join("")}</div><label><input aria-label="棋局提问" maxlength="240" class="cc-input" placeholder="问棋局，或说“回到上一步”"></label><div class="cc-choices">${btn("listen", "说一句")}${btn("reply", "本地回答", "cc-active")}${btn("read", "朗读回答")}</div><div class="cc-msg" role="status"></div><p class="cc-muted">语音输入每次仅听一句，浏览器可能联网识别。支持“上一步”“下一步”“打开相机”“重新分析”“复盘”和“停止播报”。相机仍需手动授权。</p><details><summary>自建模型问答</summary><p class="cc-muted">仅点击发送时向代理提交当前问题、风格及已核验的推演，不含图片、密钥或其他棋谱。代理将转发给你配置的模型。</p><input type="url" autocomplete="off" class="cc-url" placeholder="http://127.0.0.1:8791/coach">${btn("ask", "发送输入框问题及推演", "cc-active")}<div class="cc-answer" role="status"></div></details>`;
    const report = (t) => ($(".cc-msg").textContent = t),
      input = $(".cc-input"),
      mic = $("[data-coach=listen]");
    $(".cc-style").value = style;
    $(".cc-style").onchange = (e) => (style = e.target.value);
    $(".cc-url").value = answer;
    presentRoomCoach();
    if (messages.length) {
      const p = messages.pop();
      addMessage(...p);
    } else
      $(".cc-log").innerHTML =
        '<div class="cc-their">你可以直接问我当前走法，也可以点下面的问题。</div>';
    const reply = async (q, spoken = false, preset=false) => {
      q = q.trim().slice(0, 240);
      if (!q) return report("请先输入问题。");
      report("");
      input.value = q;
      const action = voiceCommand(q);
      if (action === "silent") {
        cancelSpeech();
        return report("已停止播报。");
      }
      if (action === "review") return tab(1);
      if (action) {
        if (
          (action === "back" && !index) ||
          (action === "forward" && index + 1 >= frames.length)
        )
          return report("已经是棋谱边界。");
        const run = ["back", "forward", "analyze", "camera", "voice"].includes(
          action,
        )
          ? ctx.onCommand || ctx.action
          : ctx.action;
        if (!run) return report("请使用主棋盘上的控制按钮。");
        box.close();
        run(action);
        return;
      }
      const ticket=generation;
      if(publicEdition&&!await benefits("教练问答"))return;
      if(isToy&&!preset && !await checkInput(q,"wanqi.question"))return report("当前输入无法核验，请使用预设问题或稍后重试。");
      if(ticket!==generation || !box.open)return;
      const result = answerHere(q);
      addMessage(q, result);
      if (spoken) announce(result);
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) reply(input.value);
    };
    $("[data-coach=reply]").onclick = () => reply(input.value);
    $("[data-coach=read]").onclick = () =>
      lastResult ? announce(lastResult) : report("请先提问。");
    body
      .querySelectorAll("[data-coach^=cue]")
      .forEach((n) => (n.onclick = () => reply(n.textContent,false,true)));
    mic.onclick = () => {
      if (listening) {
        listening();
        report("已结束聆听。");
        return;
      }
      mic.textContent = "停止聆听";
      listening = listenOnce(
        (t) => reply(t, true),
        report,
        () => {
          listening = null;
          mic.textContent = "说一句";
        },
      );
    };
  }
  function review() {
    const sum = [0, 0],
      items = [];
    for (let i = 1; i < frames.length; i++) {
      const prev = frames[i - 1].s,
        { s, m } = frames[i],
        n = lost(prev, s);
      sum[prev.t > 0 ? 0 : 1] += n;
      let detail = "";
      if (n)
        detail =
          kind === "reversi"
            ? `翻 ${n} 子`
            : kind === "go"
              ? `提 ${n} 子`
              : "吃子";
      if (m.to < 0) detail = "停着";
      if (m.promotion) detail = "升变";
      if (
        kind === "chess" &&
        Math.abs(prev.b[m.from]) === 1 &&
        Math.abs(m.from - m.to) === 2
      )
        detail = "王车易位";
      if (target(kind) && m.to >= 0) {
        const a = run(s.b, m.to, prev.t, cols),
          b = run(prev.b, m.to, -prev.t, cols);
        if (a.longest >= target(kind) - 1) detail = `连 ${a.longest} 子`;
        else if (b.longest >= target(kind)) detail = "阻挡连线";
      }
      if (kind === "go" && s.ko >= 0) detail += " · 劫";
      if (kind === "reversi" && [0, 7, 56, 63].includes(m.to))
        detail += " · 占角";
      if (i === 1 || i === index || i === frames.length - 1 || detail)
        items.push(
          btn(
            "jump" + i,
            `<small>${i}</small><b>${escape(side(prev.t))}　${escape(moveName(m))}</b><span>${escape(detail || (i === 1 ? "首手" : i === index ? "当前手" : "末手"))}</span>`,
            i === index ? "cc-move cc-mark" : "cc-move",
          ),
        );
    }
    const end = g.end(frames.at(-1).s);
    body.innerHTML = `<div class="cc-banner"><small>整份棋谱 · ${frames.length - 1} 手</small><strong>${escape(end || "尚未终局")}</strong>${target(kind) ? "" : `${kind === "go" ? "提子" : kind === "reversi" ? "累计翻子" : "吃子"}　${side(1)} ${sum[0]} · ${side(-1)} ${sum[1]}`}</div><p class="cc-muted">${items.length ? "点选任一记录回到该手，重新分析。这里只列出首末手、当前手和盘面事件。" : "先在棋盘走几手，再回来看本局变化。"}</p>${btn("jump0", "回到起局")}${items.join("")}`;
  }
  function pattern() {
    body.innerHTML = `<p>用棋谱名称筛选同一位对手。比如保存为「小林 第一局」后，输入「小林」即可。留空会汇总所有同棋种、同尺寸棋谱。</p><label>棋谱名称包含<input class="cc-query" maxlength="50" placeholder="例如 小林"></label><label>对手执棋<select class="cc-who">${[1, -1].map((t) => `<option value="${t}" ${pos.t === t ? "selected" : ""}>${side(t)}方</option>`).join("")}</select></label><div class="cc-data" role="status"></div>`;
    const search = () => {
      const job = ++generation;
      clearTimeout(timer);
      const out = $(".cc-data");
      out.textContent = "正在核对棋谱…";
      timer = setTimeout(async () => {
        const word = $(".cc-query").value.trim().toLowerCase(),
          who = +$(".cc-who").value;
        const group = lib.filter(
          (d) =>
            d.kind === kind &&
            d.cols === cols &&
            String(d.name || "")
              .toLowerCase()
              .includes(word),
        );
        const html = group.length
          ? await habits(ctx, g, group, who, () => job !== generation)
          : '<p class="cc-muted">没有匹配记录。先将对局保存到本机棋谱库。</p>';
        if (job === generation) out.innerHTML = html;
      }, 120);
    };
    $(".cc-query").oninput = search;
    $(".cc-who").onchange = search;
    search();
  }
  function populate() {
    const select = $(".cc-voice");
    if (!select) return;
    select.replaceChildren(new Option("系统默认中文音色", ""));
    if(hasFeature("voice"))select.add(new Option(publicEdition?"自然普通话 · 粉丝音色 / MeloTTS":"棋室 · 自然普通话 / MeloTTS","wanqi-melo"));
    const voices = voice?.getVoices() || [];
    for (const v of voices.filter((v) => /^(zh|cmn|yue)/i.test(v.lang)))
      select.add(
        new Option(
          `${v.name} · ${v.lang}${v.localService ? "" : " · 在线"}`,
          v.voiceURI,
        ),
      );
    if ([...select.options].some((o) => o.value === pref.voice))
      select.value = pref.voice;
  }
  function audio() {
    body.innerHTML = `<label>中文音色<select class="cc-voice"></select></label><label>语速　<output>${Number(pref.rate.toFixed(2))} ×</output><input type="range" min="0.6" max="1.6" step="0.05" value="${pref.rate}"></label><div class="cc-choices">${btn("demo", "试听", "cc-active")}${btn("silent", "停止")}</div><p class="cc-msg" role="status"></p><p class="cc-muted">调整后自动保存。主界面的音量按钮控制自动播报。系统在线音色可能联网处理播报文字。</p>`;
    body.insertAdjacentHTML(
      "beforeend",
      `<label>音调　<output class="cc-pitch">${pref.pitch.toFixed(1)}</output><input class="cc-pitch" type="range" min="0.5" max="1.5" step="0.1" value="${pref.pitch}"></label><label>音量　<output class="cc-volume">${Math.round(pref.volume * 100)}%</output><input class="cc-volume" type="range" min="0" max="1" step="0.05" value="${pref.volume}"></label><label><input type="checkbox" class="cc-detail" ${pref.detail ? "checked" : ""}> 自动播报时补充棋局变化</label><details ${pref.remote ? "open" : ""}><summary>自建神经网络语音</summary><p class="cc-muted">启用后将播报文字和语速发送到你的语音代理，由代理转发给已配置的模型。音色由服务器配置，音调仅对系统音色生效。失败时会使用系统语音。最近八段语音仅在内存中缓存。</p><input class="cc-tts" type="url" autocomplete="off" placeholder="http://127.0.0.1:8791/speech"><label><input type="checkbox" class="cc-remote" ${pref.remote ? "checked" : ""}> 使用语音代理</label></details>`,
    );
    populate();
    if(publicEdition){
      $(".cc-tts").closest("details").hidden=true;
      const tip=document.createElement("div");
      tip.className='fan-note';
      tip.innerHTML=`系统语音可直接试听。自然普通话需关注并三连。<button data-coach="verifyVoice">${isToy?"启用自然语音":"在 B 站核验"}</button>`;
      body.prepend(tip)
    }
    const voiceState=()=>{
      const hosted=hasFeature("voice")&&pref.voice==="wanqi-melo"&&!pref.remote;
      if(publicEdition && hosted && !verified())$(".cc-msg").textContent="本设备偏好自然普通话。请先核验，未核验时自动使用系统音色。";
      $("input.cc-pitch").disabled=hosted||pref.remote;
      if(hosted&&(!publicEdition||verified()))$(".cc-msg").textContent="已选棋室普通话。仅将朗读文字和语速交给本棋室的语音模型，音调由模型决定。";
    };
    voiceState();
    const save = () => {
      try {
        localStorage.setItem(key, JSON.stringify(pref));
        $(".cc-msg").textContent = "语音设置已保存。"; voiceState();
      } catch {
        $(".cc-msg").textContent = "浏览器不允许保存设置。";
      }
    };
    $(".cc-voice").onchange = async (e) => {
      const choice=e.target.value;
      if(publicEdition && choice==="wanqi-melo" && !await benefits("自然语音")){
        e.target.value=pref.voice;return
      }
      pref.voice = choice;
      if(pref.voice==="wanqi-melo"){pref.remote=false;$(".cc-remote").checked=false;}
      save();
    };
    for (const n of ["volume", "pitch"])
      $("input.cc-" + n).oninput = (e) => {
        pref[n] = +e.target.value;
        $("output.cc-" + n).textContent =
          n === "pitch" ? pref[n].toFixed(1) : Math.round(pref[n] * 100) + "%";
        save();
      };
    $(".cc-detail").onchange = (e) => {
      pref.detail = e.target.checked;
      save();
    };
    $(".cc-tts").value = pref.tts;
    $(".cc-remote").onchange = $(".cc-tts").onchange = () => {
      pref.remote = $(".cc-remote").checked;
      try {
        pref.tts = proxyUrl($(".cc-tts").value.trim(), "speech");
        save();
      } catch {
        pref.remote = $(".cc-remote").checked = false;
        pref.tts = "";
        save();
        $(".cc-msg").textContent =
          "请填写 HTTPS 或本机地址，请勿在地址中填写密钥。";
      }
    };
    $("input[type=range]").oninput = (e) => {
      pref.rate = +e.target.value;
      $("output").textContent = Number(pref.rate.toFixed(2)) + " ×";
      save();
    };
  }
  function tab(n) {
    stop();
    box
      .querySelectorAll(".cc-tabs button")
      .forEach((b, i) => b.setAttribute("aria-pressed", String(i === n)));
    [explain, review, pattern, audio, chat][n]();
    body.scrollTop = 0;
  }
  box.onclick = (e) => {
    if (e.target === box) {
      box.close();
      return;
    }
    const id = e.target.closest("[data-coach]")?.dataset.coach;
    if (!id) return;
    if (id === "close") box.close();
    else if (id==="verifyChat" || id==="verifyVoice"){
      benefits(id==="verifyChat"?"教练问答":"自然语音").then(ok=>{
        if(!ok||!box.open)return;
        if(id==="verifyChat")return tab(4);
        const sel=$(".cc-voice");
        if(sel&&hasFeature("voice")){
          sel.value="wanqi-melo";
          sel.dispatchEvent(new Event("change"));
        }
      });
    }
    else if (id.startsWith("tab")) tab(+id.slice(3));
    else if (id.startsWith("pick")) {
      branch = +id.slice(4);
      tab(0);
    } else if (id.startsWith("jump")) {
      box.close();
      ctx.jump(+id.slice(4));
    } else if (id === "prev" || id === "next") {
      step += id === "prev" ? -1 : 1;
      showStep();
    } else if (id === "tell")
      announce(steps[step].speech + "。" + steps[step].detail);
    else if (id === "demo")
      announce(
        lines.length
          ? `${side(pos.t)}方，建议${humanMove(ctx, pos, lines[0], true)}。`
          : "黑方，建议落在 H 八。请留意对方的应手。",
      );
    else if (id === "silent") cancelSpeech();
    else if (id === "ask"||id==="private") {
      if(publicEdition&&id==="ask")return;
      const input = $(".cc-input");
      if (input && (!input.value.trim() || !steps.length)) {
        $(id==="private"?".cc-response":".cc-answer").textContent="请确认当前有候选走法并填写问题。";
        return;
      }
      ask(input?.value.trim() || "",id==="private");
    }
  };
  box.onclose = () => {
    stop();
    voice?.removeEventListener?.("voiceschanged", populate);
    box.remove();
  };
  voice?.addEventListener?.("voiceschanged", populate);
  document.body.append(box);
  tab([0, 1, 2, 3, 4].includes(ctx.initialTab) ? ctx.initialTab : 0);
  box.showModal();
  return box;
}

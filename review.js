import "./review.css";
import { game, types } from "./games.js";
import { draw, letters } from "./board.js";
import { proAnalyze, proNames, cancelPro, hostLabel } from "./pro.js";

const KEY = "wanqi-review-v3";
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const moving = (k) => k === "xiangqi" || k === "chess";
const side = (kind, t) =>
  moving(kind)
    ? t === 1
      ? kind === "chess"
        ? "白"
        : "红"
      : "黑"
    : t === 1
      ? "黑"
      : "白";
const button = (id, text, style = "") =>
  `<button type="button" data-rv="${id}" class="${style}">${text}</button>`;
const wrap = (i, n) => (i + n) % n;
function key(m) {
  return [m.from >= 0 ? m.from : "", m.to, m.promotion || ""].join(":");
}
function step(m) {
  return {
    to: m.to,
    ...(m.from >= 0 ? { from: m.from } : {}),
    ...(m.promotion ? { promotion: m.promotion } : {}),
  };
}
function coord(d, i) {
  return i < 0
    ? "停着"
    : letters(d.kind)[i % d.cols] + (d.rows - Math.floor(i / d.cols));
}
function name(d, m) {
  return (
    (m.from >= 0 ? coord(d, m.from) + " → " : "") +
    coord(d, m.to) +
    (m.promotion ? "=" + m.promotion.toUpperCase() : "")
  );
}
function read() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(arr)
      ? arr.filter(
          (t) =>
            Object.hasOwn(types, t.kind) &&
            t.s?.b?.length === t.cols * t.rows &&
            t.good &&
            t.actual,
        )
      : [];
  } catch {
    return [];
  }
}
export function mistakeStats() {
  const list = read();
  return { total: list.length, solved: list.filter((t) => t.solved).length };
}
const win = (game, kind, p, t) =>
  p && game.end(p).startsWith(side(kind, t)) && game.end(p).includes("胜");
function verify(g, before, m, after) {
  const s = g.play(before, m);
  if (
    !s ||
    s.t !== after.t ||
    s.b.length !== after.b.length ||
    s.b.some((v, i) => v !== after.b[i])
  )
    throw Error("棋谱与局面不符，请先修正此步");
}
// A tactical miss must have a legal immediate win, or allow one when the suggested move prevents all such replies.
function tactical(g, kind, before, after, best, reply) {
  const player = before.t;
  if (win(g, kind, after, player)) return null;
  const recommended = g.play(before, best);
  if (!recommended) return null;
  if (win(g, kind, recommended, player)) return "漏掉一步取胜";
  if (
    !reply ||
    after.t === player ||
    !win(g, kind, g.play(after, reply), -player)
  )
    return null;
  if (
    recommended.t === player ||
    (!g.end(recommended) &&
      !g
        .moves(recommended)
        .some((m) => win(g, kind, g.play(recommended, m), -player)))
  )
    return "给对方留下了一步取胜的机会";
  return null;
}
function assess(
  g,
  kind,
  s,
  actual,
  after,
  beforeLines,
  afterLines,
  professional,
) {
  const best = beforeLines[0],
    chosen = beforeLines.findIndex((x) => key(x) === key(actual));
  if (chosen === 0) return [0, "命中首选", "实战与本次搜索首选一致"];
  if (win(g, kind, after, s.t)) return [0, "成功取胜", "这一步已经取得胜利"];
  const tactic = tactical(g, kind, s, after, best, afterLines?.[0]);
  if (tactic) return [3, "关键失误", tactic];
  // Compare only like-for-like signed scores; avoid comparing truncated mate strings or local shape scores.
  const uci = moving(kind),
    kata = kind === "go" && professional;
  if ((uci || kata) && afterLines?.[0]) {
    const a = best.score,
      b = afterLines[0].score * after.t * s.t;
    const useful =
      !professional ||
      kata ||
      [best, afterLines[0]].every((x) => x.note?.startsWith("深度"));
    const delta = (a - b) / 100;
    if (
      useful &&
      Number.isFinite(delta) &&
      Math.max(Math.abs(a), Math.abs(b)) < 20000 &&
      delta >= (kata ? 4 : 1.25)
    ) {
      const high = delta >= (kata ? 9 : 3);
      return [
        high ? 3 : 2,
        high ? "明显回落" : "值得重练",
        `行棋方的${kata ? "预计领先目数" : "引擎评价"}下降约 ${delta.toFixed(1)} ${kata ? "目" : "兵"}，短时搜索可能有偏差`,
      ];
    }
  }
  return chosen > 0
    ? [0, "候选走法", "实战在本次候选中，未确认明显损失"]
    : [1, "分歧", "实战未进入本次候选，不能据此判定失误"];
}
function plot(entries, i) {
  if (!entries.length)
    return '<p class="rv-sub">首个分析结果会出现在这里。</p>';
  const x = (n) => 10 + (300 * n) / Math.max(1, entries.length - 1),
    y = (v) => 86 - 24 * v;
  const points = entries.map((r, n) => `${x(n)},${y(r.level)}`).join(" ");
  return `<svg viewBox="0 0 320 99" role="img" aria-label="逐手风险曲线，点选跳转"><defs><linearGradient id="rvShade" x2="0" y2="1"><stop stop-color="#e7a762" stop-opacity=".4"/><stop offset="1" stop-color="#52a285" stop-opacity=".05"/></linearGradient></defs>${[0, 1, 2, 3].map((l) => `<path d="M10 ${y(l)}H310" stroke="#d4e1d9" stroke-dasharray="3 3"/>`).join("")}<polygon fill="url(#rvShade)" points="10,90 ${points} ${x(entries.length - 1)},90"/><polyline fill="none" stroke="#328561" stroke-width="1.8" points="${points}"/><path stroke="#154b38" stroke-width="1" d="M${x(i)} 4V93"/>${entries.map((r, n) => (n === i || r.level >= 2 ? `<circle cx="${x(n)}" cy="${y(r.level)}" r="${n === i ? 5 : 3}" fill="${r.level >= 2 ? "#c64a20" : "#105841"}" stroke="white"/>` : "")).join("")}</svg>`;
}
export function openReview(ctx) {
  const { kind, cols, rows, frames, onClose } = ctx,
    g = game(kind, cols),
    n = frames.length - 1;
  const dialog = document.createElement("dialog");
  dialog.className = "wq-review";
  dialog.innerHTML = `<header><strong>复盘训练室</strong>${button("close", "关闭")}</header><div class="rv-tabs">${button("review", "全局复盘")}${button("mistakes", "错题重练")}</div><div class="rv-body"></div>`;
  document.body.append(dialog);
  const $ = (s) => dialog.querySelector(s),
    body = $(".rv-body");
  let tab = ctx.mode === "mistakes" ? "mistakes" : "review",
    questions = read().sort((a, b) => +a.solved - +b.solved),
    qIndex = 0,
    selected = 0,
    entries = [],
    focus = null,
    feedback = "",
    show = false,
    solved = false,
    storageError = "",
    status = "",
    running = false,
    professional = false,
    ticket = 0,
    worker,
    rejectPending,
    cursor = 0,
    lastLines,
    finished = false,
    disposed = false,
    follow = true;
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(questions));
      storageError = "";
    } catch {
      storageError = "本机存储不足，新增记录仅在本窗口有效。";
    }
  };
  function addQuestion(r) {
    const { s, actual, good, reason, turn } = r;
    const identity = JSON.stringify([
      kind,
      cols,
      s.t,
      s.b,
      s.ko,
      s.passes,
      s.castle,
      s.ep,
      key(good),
    ]);
    if (questions.some((t) => t.id === identity)) return;
    questions.unshift({
      kind,
      cols,
      rows,
      s,
      actual,
      good,
      reason,
      turn,
      id: identity,
      tries: 0,
      solved: false,
    });
    questions.length = Math.min(questions.length, 100);
    persist();
  }
  function cancel() {
    ticket++;
    running = false;
    worker?.terminate();
    worker = null;
    rejectPending?.(new Error("已取消"));
    rejectPending = null;
    if (professional) cancelPro();
  }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    cancel();
    dialog.close();
    dialog.remove();
    onClose?.();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    cleanup();
  };
  dialog.onclose = cleanup;
  async function getLines(i) {
    const s = frames[i].s;
    if (g.end(s)) return [];
    const raw = professional
      ? await proAnalyze(
          kind,
          s,
          g.fen?.(s) || "",
          kind === "go" ? 700 : 350,
          frames.slice(1, i + 1).map((f) => f.m),
        )
      : await new Promise((resolve, reject) => {
          worker ??= new Worker(new URL("./lite.js", import.meta.url), {
            type: "module",
          });
          rejectPending = reject;
          worker.onmessage = (e) => {
            rejectPending = null;
            resolve(e.data);
          };
          worker.onerror = () => reject(Error("无法启动轻量分析"));
          worker.postMessage({ kind, cols, s, ms: 95 });
        });
    const list = raw.filter((m) => Number.isInteger(m.to) && g.play(s, m));
    if (!list.length) throw Error("未找到合法候选，请改用其他档位");
    return list;
  }
  async function start() {
    if (running || !n) return;
    if (finished) {
      cursor = 0;
      entries = [];
      lastLines = null;
      finished = false;
      selected = 0;
      follow = true;
    }
    running = true;
    const id = ++ticket;
    status = "";
    render();
    try {
      while (cursor < n && id === ticket) {
        const before = frames[cursor].s,
          actual = frames[cursor + 1].m,
          after = frames[cursor + 1].s;
        verify(g, before, actual, after);
        const a = lastLines || (await getLines(cursor));
        if (id !== ticket) return;
        if (!a.length) throw Error("终局后不应再有落子");
        const b = await getLines(cursor + 1);
        if (id !== ticket) return;
        const [level, label, reason] = assess(
          g,
          kind,
          before,
          actual,
          after,
          a,
          b,
          professional,
        );
        const r = {
          s: before,
          turn: cursor + 1,
          actual: step(actual),
          good: step(a[0]),
          reply: b[0] && step(b[0]),
          level,
          label,
          reason,
          note: a[0].note,
          by: side(kind, before.t),
        };
        entries.push(r);
        if (level >= 2) addQuestion(r);
        lastLines = b;
        if (follow) selected = cursor;
        cursor++;
        if (cursor % 3 === 1 || cursor === n) render();
      }
      if (id !== ticket) return;
      finished = true;
      if (follow)
        selected = entries.reduce(
          (j, r, i) => (r.level > entries[j].level ? i : j),
          0,
        );
      status = "分析完成";
    } catch (e) {
      if (id !== ticket) return;
      status = `第 ${cursor + 1} 手暂停 · ${e.message || "引擎暂不可用"}`;
    }
    if (id === ticket) {
      cancel();
      render();
    }
  }
  function showReview() {
    const r = entries[selected],
      missed = entries.filter((t) => t.level >= 2),
      source = professional ? hostLabel()+proNames[kind] : "轻量搜索";
    body.innerHTML =
      `<div class="rv-flex"><b>${types[kind][0]} · ${n} 手</b><span>${esc(source)}</span></div>` +
      (!n
        ? "<p>还没有实战着法。请先下几步，或从棋谱库打开有记录的棋局。</p>"
        : `<div class="rv-flex">${button("start", running ? "暂停" : finished ? "重新分析" : cursor ? "继续分析" : "开始逐手分析", "rv-primary")}${proNames[kind] ? button("toggle", professional ? "切换轻量" : "切换专业") : ""}</div><progress value="${cursor}" max="${n}"></progress><div class="rv-flex"><small>${esc(running ? "正在检查第 " + (cursor + 1) + " 手" : status || "分析全部棋谱，包括当前手之后的着法")}</small><b>${cursor} / ${n}</b></div>`) +
      (entries.length
        ? `<div class="rv-kpis"><div><b>${entries.filter((t) => t.label === "命中首选").length}</b>命中首选</div><div><b>${entries.filter((t) => t.level === 1).length}</b>存在分歧</div><div><b>${missed.length}</b>建议重练</div></div><div class="rv-flex"><strong>逐手风险</strong><small>点选曲线查看转折</small></div><div class="rv-plot">${plot(entries, selected)}</div><div class="rv-flex"><small>第 1 手</small><small>第 ${entries.length} 手</small></div><input class="rv-slider" aria-label="查看指定手数" type="range" value="${selected + 1}" min="1" max="${entries.length}"><div class="rv-card"><div class="rv-flex"><b>第 ${r.turn} 手 · ${r.by}方</b><strong class="${r.level >= 2 ? "rv-warn" : ""}">${r.label}</strong></div><p>实战 ${esc(name(ctx, r.actual))}　首选 ${esc(name(ctx, r.good))}</p><small>${esc(r.reason)}${r.reply ? "。实战后可应 " + esc(name(ctx, r.reply)) : ""}</small><div class="rv-flex">${button("prev", "上一手")}${button("jump", "回到落子前", "rv-primary")}${button("next", "下一手")}</div></div>${missed.length ? '<p class="rv-sub">已自动收录建议重练的局面，最多存 100 题。</p><div class="rv-links">' + missed.map((d) => button("at" + (d.turn - 1), `第 ${d.turn} 手`)).join("") + "</div>" : ""}`
        : "") +
      `<p class="rv-sub">风险由低到高为候选、分歧、回落和关键失误，不代表胜率。${moving(kind) ? "同一引擎按行棋方视角比较落子前后评价，回落约 1.25 兵以上收录。" : kind === "go" && professional ? "按行棋方视角比较落子前后预计目数，回落约 4 目以上收录。" : "仅收录漏掉立即胜利、可避免的一步败局。"} 短时分析可能漏算，建议用更长时间核对。</p>`;
    if (r) {
      $(".rv-plot").onclick = (e) => {
        const box = $(".rv-plot").getBoundingClientRect();
        choose(
          Math.round(
            ((((e.clientX - box.left) / box.width) * 320 - 10) / 300) *
              (entries.length - 1),
          ),
        );
      };
      $(".rv-slider").onchange = (e) => choose(+e.target.value - 1);
    }
  }
  function choose(i) {
    follow = false;
    selected = Math.min(entries.length - 1, Math.max(0, i));
    render();
  }
  function resetPractice() {
    focus = null;
    feedback = "";
    show = false;
    solved = false;
  }
  function showPractice() {
    if (!questions.length) {
      body.innerHTML =
        "<p>还没有错题。用全局复盘分析已有棋谱，发现明确失误后会自动加入。</p>" +
        button("review", "去复盘", "rv-primary");
      return;
    }
    const q = questions[qIndex],
      rules = game(q.kind, q.cols);
    const s = q.s,
      t = side(q.kind, s.t),
      done = questions.filter((d) => d.solved).length;
    body.innerHTML = `<div class="rv-flex"><strong>${types[q.kind][0]} · ${t}方走棋</strong><small>${qIndex + 1} / ${questions.length}　已掌握 ${done}</small></div><canvas aria-label="错题训练棋盘"></canvas><p class="rv-card" role="status">${esc(feedback || `第 ${q.turn} 手前的局面。${moving(q.kind) ? "先点己方棋子，再点目标位置。" : "点击棋盘选出更好的落点。"}`)}${show ? `<br>实战 ${esc(name(q, q.actual))}　参考 ${esc(name(q, q.good))}<br><small>${esc(q.reason)}</small>` : ""}</p><div class="rv-promote"></div><div class="rv-flex">${button("again", "重试")}${!show ? button("hint", "看答案") : ""}${q.kind === "go" && !show ? button("pass", "停着") : ""}${button("qNext", "下一题", "rv-primary")}</div><p class="rv-sub">命中复盘首选或另一步直接取胜即可掌握。其他合法走法也可能成立。看答案不会计入掌握。</p>`;
    const cv = $("canvas"),
      legal =
        focus === null ? [] : rules.moves(s).filter((m) => m.from === focus),
      map = draw(cv, {
        kind: q.kind,
        cols: q.cols,
        rows: q.rows,
        b: s.b,
        focus,
        legal,
        lines: show ? [q.good] : [],
        editing: false,
      });
    cv.onclick = (e) => {
      if (show) return;
      let to = map(e);
      if (to < 0) return;
      if (moving(q.kind)) {
        if (s.b[to] * s.t > 0) {
          focus = to === focus ? null : to;
          feedback = focus === null ? "重新选择棋子。" : "请选择目标位置。";
          return render();
        }
        if (focus === null) {
          feedback = "请先点选己方棋子。";
          return render();
        }
        const opts = legal.filter((m) => m.to === to);
        if (opts.length > 1) {
          $(".rv-promote").innerHTML =
            "升变为 " +
            ["后", "车", "象", "马"]
              .map((v, j) => button("promo" + to + ":" + "qrbn"[j], v))
              .join("");
          return;
        }
        return attempt({ from: focus, to });
      }
      if (q.kind === "connect4") {
        const choice = rules
          .moves(s)
          .find((m) => m.to % q.cols === to % q.cols);
        if (choice) to = choice.to;
      }
      attempt({ to });
    };
  }
  function attempt(m) {
    if (show) return;
    const q = questions[qIndex],
      rules = game(q.kind, q.cols),
      next = rules.play(q.s, m);
    if (!next) {
      feedback = "这里不能落子，请再试一次。";
      return render();
    }
    q.tries++;
    focus = null;
    solved = key(m) === key(q.good) || win(rules, q.kind, next, q.s.t);
    show = solved;
    if (solved) {
      q.solved = true;
      feedback =
        key(m) === key(q.good)
          ? "答对了！与复盘首选一致。"
          : "这一步同样可以直接取胜。";
    } else
      feedback = `${name(q, m)} 合法，${key(m) === key(q.actual) ? "这也是原局走法。" : "与参考走法不同。"}再找一找。`;
    persist();
    render();
  }
  function render() {
    if (disposed) return;
    for (const b of dialog.querySelectorAll(".rv-tabs button"))
      b.setAttribute("aria-pressed", String(b.dataset.rv === tab));
    $(".rv-tabs button:last-child").textContent =
      "错题重练 · " + questions.length;
    if (tab === "mistakes") showPractice();
    else showReview();
    if (storageError)
      body.insertAdjacentHTML("beforeend", `<p>${storageError}</p>`);
  }
  dialog.onclick = (e) => {
    const a = e.target.closest("[data-rv]")?.dataset.rv;
    if (!a) return;
    if (a === "close") return cleanup();
    if (a === "mistakes" || a === "review") {
      if (running) {
        cancel();
        status = "已暂停";
      }
      tab = a;
      resetPractice();
      return render();
    }
    if (a === "start") {
      if (!running) return start();
      cancel();
      status = "已暂停";
    }
    if (a === "toggle") {
      cancel();
      professional = !professional;
      entries = [];
      cursor = selected = 0;
      finished = false;
      follow = true;
      status = "档位已切换，请重新开始";
      lastLines = null;
    }
    if (a === "jump") {
      cleanup();
      ctx.jump(selected);
      return;
    }
    if (a === "next" || a === "prev")
      return choose(selected + (a === "next" ? 1 : -1));
    if (a.startsWith("at")) return choose(+a.slice(2));
    if (a === "qNext") {
      qIndex = wrap(qIndex + 1, questions.length);
      resetPractice();
    }
    if (a === "again") resetPractice();
    if (a === "hint") {
      focus = null;
      show = true;
      feedback = "参考走法已标在棋盘上。";
    }
    if (a === "pass") return attempt({ to: -1 });
    if (a.startsWith("promo")) {
      const [to, promotion] = a.slice(5).split(":");
      return attempt({ from: focus, to: +to, promotion });
    }
    render();
  };
  render();
  dialog.showModal();
}

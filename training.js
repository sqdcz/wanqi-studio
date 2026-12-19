import "./training.css";
import { game, types } from "./games.js";
import { draw, letters } from "./board.js";
import { cancelPro, proAnalyze, proNames, hostLabel } from "./pro.js";

const topics = ["gomoku", "go", "xiangqi", "chess", "reversi"];
const storage = "wanqi.training.v3";
const dayOf = (date = new Date()) =>
  Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  );
let memory;
function read() {
  if (memory) return memory;
  try {
    const data = JSON.parse(localStorage.getItem(storage));
    if (data?.days) return data;
  } catch {}
  return { days: {}, count: 0 };
}
function record(day, id) {
  const data = read();
  const list = (data.days[day] ??= []);
  if (!list.includes(id)) {
    list.push(id);
    data.count++;
  }
  try {
    localStorage.setItem(storage, JSON.stringify(data));
    return true;
  } catch {
    memory = data;
    return false;
  }
}
export function trainingStats() {
  const day = dayOf(),
    data = read(),
    total = topics.length,
    done = data.days[day]?.length || 0;
  let end = done === total ? day : day - 1,
    streak = 0;
  while (data.days[end - streak]?.length === total) streak++;
  return { done, total, streak, count: data.count };
}
function random(seed) {
  let v = seed >>> 0;
  return (n) => {
    v = (Math.imul(1664525, v) + 1013904223) >>> 0;
    return Math.floor((n * v) / 4294967296);
  };
}
const player = (k, t) =>
  k === "xiangqi"
    ? t === 1
      ? "红"
      : "黑"
    : k === "chess"
      ? t === 1
        ? "白"
        : "黑"
      : t === 1
        ? "黑"
        : "白";
const point = (k, w, h, i) =>
  i < 0 ? "停着" : letters(k)[i % w] + (h - Math.floor(i / w));
const notation = (k, w, h, m) =>
  (m.from >= 0 ? point(k, w, h, m.from) + " → " : "") + point(k, w, h, m.to);
const simpleMove = (m) => ({
  to: m.to,
  ...(m.from >= 0 ? { from: m.from } : {}),
  ...(m.promotion ? { promotion: m.promotion } : {}),
});
const button = (action, text, style = "outline") =>
  `<button type="button" data-train="${action}" class="${style}">${text}</button>`;
const escape = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const otherCount = (b) => b.reduce((a, v) => a + (v === -1), 0);
// A puzzle always accepts all legal moves satisfying the stated objective.
export function puzzle(kind, day = dayOf()) {
  const cols = kind === "go" ? 9 : types[kind][1],
    rows = kind === "go" ? 9 : types[kind][2];
  const g = game(kind, cols),
    r = random(day * 2654435761);
  let s = g.initial(),
    goal,
    title,
    hint,
    explain;
  const mirror = r(2),
    rotate = r(4);
  function place(x, y, v) {
    if (mirror) x = cols - 1 - x;
    if (["go", "gomoku"].includes(kind))
      for (let j = 0; j < rotate; j++) [x, y] = [cols - 1 - y, x];
    s.b[x + y * cols] = v;
  }
  if (kind === "gomoku") {
    const gap = 1 + r(3),
      x = 2 + r(6),
      y = 3 + r(5),
      dy = r(2);
    for (let j = 0; j < 5; j++) if (j !== gap) place(x + j, y + j * dy, 1);
    for (const [a, b] of [
      [0, 1],
      [1, 0],
      [2, 1],
      [4, 0],
    ])
      place(x + a, y + a * dy + b + 1, -1);
    title = "黑先，一步连五";
    hint = "沿横、竖与斜线寻找四颗黑子的共同缺口。";
    explain = "补上断点，五颗黑子连成一线。";
    goal = (next) => g.end(next).startsWith("黑");
  } else if (kind === "go") {
    const len = 2 + r(3),
      x = 1 + r(7 - len),
      y = r(2) ? 0 : 2 + r(4),
      gap = r(len);
    for (let j = 0; j < len; j++) {
      place(x + j, y, -1);
      if (y) place(x + j, y - 1, 1);
      if (j !== gap) place(x + j, y + 1, 1);
    }
    place(x - 1, y, 1);
    place(x + len, y, 1);
    title = `黑先，一手提 ${len} 子`;
    hint = "连在一起的白棋共用气。数清整块白棋四周紧邻的空点。";
    explain = "占据最后一口气，整块白棋就被提走了。";
    goal = (next) => otherCount(next.b) === 0;
  } else if (kind === "xiangqi") {
    s.b.fill(0);
    s.key = "";
    place(4, 0, -1);
    place(5, 7 + r(3), 1);
    place(0, 1, 5);
    place(1 + r(2), 2 + r(6), 5);
    title = "红先，双车一步将死";
    hint = "一辆车封住九宫第二排，另一辆车直达底线。困毙不计入本题。";
    explain = "底线车横向将军，另一车把守将的退路。";
    goal = (next) => g.end(next).includes("将死");
  } else if (kind === "chess") {
    s.b.fill(0);
    s.key = "";
    s.castle = "";
    const queen = r(2);
    if (queen) {
      place(7, 0, -1);
      place(5, 2, 1);
      place(6, 2 + r(5), 2);
    } else {
      place(6, 0, -1);
      for (const x of [5, 6, 7]) place(x, 1, -6);
      place(4, 7, 1);
      place(r(4), 3 + r(5), 5);
    }
    title = "白先，一步将死";
    hint = queen
      ? "白王可以保护皇后，试试紧贴黑王的格子。"
      : "黑王被自己的兵挡住了退路。试试底线。";
    explain = queen
      ? "受白王保护的皇后贴近黑王，封住所有逃生格。"
      : "白车控制底线，黑王被兵墙困住。";
    goal = (next) => g.end(next).includes("将死");
  } else {
    // Generate a reachable position and evaluate every legal move for immediate flips.
    for (let j = 0; j < 12; j++) {
      const ms = g.moves(s);
      if (!ms.length) break;
      s = g.play(s, ms[r(ms.length)]);
    }
    const flips = (next) =>
      s.b.filter((v, i) => v === -s.t && next.b[i] === s.t).length;
    const best = Math.max(...g.moves(s).map((m) => flips(g.play(s, m))));
    title = `${player(kind, s.t)}先，一手翻转 ${best} 子`;
    hint = "横、竖和斜线可以同时夹住对方的棋子。";
    explain = `这一步翻转 ${best} 子，达到本局面单步翻子数上限。`;
    goal = (next) => flips(next) === best;
  }
  const answers = g.moves(s).filter((m) => goal(g.play(s, m)));
  return { kind, cols, rows, g, s, answers, title, hint, explain, goal };
}

export function openTraining(ctx) {
  const box = document.createElement("dialog");
  box.className = "wqt";
  document.body.append(box);
  const daily = ctx.mode === "daily";
  box.setAttribute("aria-label", daily ? "每日挑战" : "AI 竞技场");
  box.innerHTML = `<div class="wqt-body"><div class="wqt-head"><strong>${daily ? "每日挑战" : "AI 竞技场"}</strong><button data-train="close" aria-label="关闭">关闭 ×</button></div><div class="wqt-stage"></div></div>`;
  const $ = (id) => box.querySelector(".wqt-" + id),
    stage = $("stage");
  let release;
  const close = () => {
    if (!box.isConnected) return;
    release?.();
    box.close();
    box.remove();
    ctx.onClose?.();
  };
  box.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  box.querySelector("[data-train=close]").onclick = close;
  box.showModal();
  if (daily) challenge();
  else release = tournament();
  function challenge() {
    const day = dayOf(),
      done = () => read().days[day] || [];
    let index = Math.max(
      0,
      topics.findIndex((k) => !done().includes(k)),
    );
    function show() {
      const kind = topics[index],
        pr = puzzle(kind, day),
        { s, g, cols, rows, answers } = pr;
      const stats = trainingStats();
      let selected = null,
        solved = false,
        map;
      stage.innerHTML = `<div class="wqt-meter"><b>今日 ${stats.done} / ${stats.total}</b><span>连续通关 ${stats.streak} 天</span><span>累计 ${stats.count} 题</span></div><div class="wqt-tabs">${topics.map((k, i) => button(i, (done().includes(k) ? "✓ " : "") + types[k][0], i === index ? "wqt-on" : "")).join("")}</div><div class="wqt-objective"><small>${types[kind][0]}　·　${index + 1} / 5</small><b>${pr.title}</b></div><canvas aria-label="挑战棋盘"></canvas><p role="status" class="wqt-note">${["xiangqi", "chess"].includes(kind) ? "先选择己方棋子，再点目标格。" : "请点选棋盘上的落点。"}${done().includes(kind) ? "本题已通过，可继续练习。" : ""}</p><div class="wqt-row">${button("hint", "提示")}${button("reset", "重试")}${button("next", "下一题", "green")}</div><div class="wqt-badges"></div>`;
      const cv = stage.querySelector("canvas");
      const badges = () => {
        const t = trainingStats();
        $("badges").innerHTML = [
          [t.count, "初试身手"],
          [t.done === 5, "今日全通"],
          [t.streak >= 3, "连续三天"],
          [t.count >= 25, "百战初成 · 25 题"],
        ]
          .map(
            ([yes, t]) =>
              `<span class="${yes ? "earned" : ""}">${yes ? "◆" : "◇"} ${t}</span>`,
          )
          .join("");
      };
      badges();
      const redraw = (b = s.b, last, lines = []) => {
        map = draw(cv, {
          kind,
          cols,
          rows,
          b,
          last,
          focus: selected,
          legal:
            selected === null
              ? []
              : g.moves(s).filter((m) => m.from === selected),
          lines,
        });
      };
      redraw();
      const note = (t) => ($("note").textContent = t);
      cv.onclick = (e) => {
        if (solved) return;
        const to = map(e);
        if (to < 0) return;
        const moving = kind === "chess" || kind === "xiangqi";
        if (moving && s.b[to] * s.t > 0) {
          selected = selected === to ? null : to;
          redraw();
          return;
        }
        if (moving && selected === null) return note("请先选择己方棋子。");
        const m = moving ? { from: selected, to } : { to },
          next = g.play(s, m);
        if (!next) return note("这一步不符合规则，换个位置试试。");
        if (!pr.goal(next))
          return note(
            (g.end(next) || "该走法合法") + "，但没有达到题目目标。再试一次。",
          );
        solved = true;
        selected = null;
        redraw(next.b, m);
        const ok = record(day, kind);
        const t = trainingStats();
        $("meter").innerHTML =
          `<b>今日 ${t.done} / ${t.total}</b><span>连续通关 ${t.streak} 天</span><span>累计 ${t.count} 题</span>`;
        stage.querySelector(`[data-train="${index}"]`).textContent =
          "✓ " + types[kind][0];
        note(
          `正确！${notation(kind, cols, rows, m)}。${pr.explain}${t.done === 5 ? " 今日挑战全部通过！" : ""}${ok ? "" : " 当前浏览器仅本次记分。"}`,
        );
        $("note").classList.add("wqt-correct");
        badges();
      };
      let hinted = false;
      stage.onclick = (e) => {
        const a = e.target.closest("[data-train]")?.dataset.train;
        if (!a) return;
        if (a === "hint") {
          if (solved) return;
          note(pr.hint);
          if (hinted) {
            selected = null;
            redraw(s.b, null, answers.slice(0, 1));
            note(
              "参考答案 · " +
                notation(kind, cols, rows, answers[0]) +
                "。请在棋盘上试走。",
            );
          } else {
            hinted = true;
            e.target.textContent = "看答案";
          }
          return;
        }
        if (a === "next") {
          for (let i = 1; i <= 5; i++) {
            const j = (index + i) % 5;
            if (!done().includes(topics[j]) || done().length === 5) {
              index = j;
              break;
            }
          }
        } else if (a !== "reset") index = Number(a);
        show();
      };
    }
    show();
  }
  function tournament() {
    const labels = {
      fast: "轻量 · 快速",
      deep: "轻量 · 完整预算",
      pro: "专业引擎",
    };
    const options = (list, value) =>
      Object.entries(list)
        .map(
          ([k, v]) =>
            `<option value="${k}" ${k == value ? "selected" : ""}>${escape(v)}</option>`,
        )
        .join("");
    const kinds = Object.keys(types),
      initialKind = kinds.includes(ctx.kind) ? ctx.kind : "gomoku";
    stage.innerHTML = `<div class="wqt-config"><label>棋种<select class="wqt-kind">${options(Object.fromEntries(kinds.map((k) => [k, types[k][0] + (k === "go" ? " · 9 路" : "")])), initialKind)}</select></label><label>赛制<select class="wqt-rounds">${options({ 1: "单局", 2: "交换先后手 · 2 局", 4: "交换先后手 · 4 局" }, 1)}</select></label><label>棋手 A<select class="wqt-A"></select></label><label>棋手 B<select class="wqt-B"></select></label><label>每手上限<select class="wqt-ms">${options({ 200: "0.2 秒", 600: "0.6 秒", 1500: "1.5 秒", 3000: "3 秒" }, 600)}</select></label><label>对局上限<select class="wqt-cap">${options({ 40: "40 手", 100: "100 手", 200: "200 手", 400: "400 手" }, 100)}</select></label></div><div class="wqt-score"></div><canvas aria-label="AI 比赛棋盘"></canvas><p class="wqt-note" role="status"></p><div class="wqt-row">${button("start", "开始比赛", "green")}${button("reset", "重新设置")}${button("save", "保存棋谱")}</div><div class="wqt-log"></div>`;
    const cv = stage.querySelector("canvas"),
      btn = (a) => stage.querySelector(`[data-train=${a}]`);
    let k,
      w,
      h,
      g,
      state,
      initial,
      moves,
      round,
      scores,
      records,
      running = false,
      complete = false,
      turn = 0,
      timer,
      worker,
      epoch = 0,
      failPro = false,
      selectedPlayers;
    const side = (t) => (t === 1 ? round : round + 1) % 2;
    function stop() {
      epoch++;
      running = false;
      clearTimeout(timer);
      if (worker) {
        worker.terminate();
        worker = null;
      }
      cancelPro();
    }
    function roundStart() {
      initial = state = g.initial();
      moves = [];
      turn = 0;
      complete = false;
      selectedPlayers = [$("A").value, $("B").value];
      drawState();
    }
    function drawState() {
      draw(cv, {
        kind: k,
        cols: w,
        rows: h,
        b: state.b,
        last: moves.at(-1),
        lines: [],
      });
      $("score").innerHTML =
        `<span>A 执${player(k, side(1) === 0 ? 1 : -1)}</span><strong>${scores[0]} : ${scores[1]}</strong><span>B 执${player(k, side(1) === 1 ? 1 : -1)}</span><small>第 ${round + 1} 局 · 第 ${moves.length} 手</small>`;
      btn("save").disabled = !moves.length;
    }
    function reset() {
      stop();
      k = $("kind").value;
      w = k === "go" ? 9 : types[k][1];
      h = k === "go" ? 9 : types[k][2];
      g = game(k, w);
      round = 0;
      scores = [0, 0];
      records = [];
      failPro = false;
      const opts = {
        fast: labels.fast,
        deep: labels.deep,
        ...(proNames[k] ? { pro: proNames[k] } : {}),
      };
      $("A").innerHTML = options(opts, proNames[k] ? "pro" : "deep");
      $("B").innerHTML = options(opts, "fast");
      stage.querySelectorAll("select").forEach((s) => (s.disabled = false));
      btn("start").disabled = false;
      btn("start").textContent = "开始比赛";
      $("note").textContent =
        "快速档用四分之一预算。达到手数上限按和局计，胜一分、和半分。";
      $("log").innerHTML = "";
      roundStart();
    }
    function result(text) {
      complete = true;
      const winner = [1, -1].find((t) => text.startsWith(player(k, t)));
      if (winner) scores[side(winner)]++;
      else scores = scores.map((n) => n + 0.5);
      records.push({
        kind: k,
        cols: w,
        initial,
        moves: [...moves],
        index: moves.length,
        name: `AI 竞技场 · ${types[k][0]} 第 ${round + 1} 局 · ${text}`,
      });
      $("log").innerHTML = records
        .map(
          (d, i) =>
            `<div>${escape(d.name)} ${button("save" + i, "保存", "")}</div>`,
        )
        .join("");
      drawState();
      $("note").textContent =
        `${text}。${round + 1 === +$("rounds").value ? "比赛结束，" + (scores[0] === scores[1] ? "双方平分。" : scores[0] > scores[1] ? "A 获胜。" : "B 获胜。") : "下一局交换先后手。"}`;
      if (round + 1 === +$("rounds").value) {
        stop();
        btn("start").textContent = "已结束";
        btn("start").disabled = true;
        return;
      }
      timer = setTimeout(next, 1100);
    }
    function lite(ms) {
      return new Promise((ok, fail) => {
        const wkr = (worker = new Worker(
          new URL("./lite.js", import.meta.url),
          { type: "module" },
        ));
        wkr.onmessage = (e) => {
          wkr.terminate();
          if (worker === wkr) worker = null;
          ok(e.data);
        };
        wkr.onerror = () => {
          wkr.terminate();
          fail(Error("无法加载轻量引擎"));
        };
        wkr.postMessage({ kind: k, cols: w, s: state, ms });
      });
    }
    function pause(msg) {
      stop();
      btn("start").textContent = "继续比赛";
      $("note").textContent = msg;
    }
    async function next() {
      if (!running) return;
      if (complete) {
        round++;
        roundStart();
      }
      const ticket = epoch,
        seat = side(state.t),
        mode = selectedPlayers[seat],
        ms = +$("ms").value,
        tag = seat === 0 ? "A" : "B";
      let rows,
        engine = labels[mode];
      if (!turn)
        $("note").textContent = `${tag} 正在思考，首次加载引擎可能稍慢…`;
      try {
        if (mode === "pro" && !failPro) {
          try {
            rows = await proAnalyze(k, state, g.fen?.(state) || "", ms, moves);
            if (ticket !== epoch) return;
            engine = hostLabel()+proNames[k];
            if (!rows?.some((r) => g.play(state, r)))
              throw Error("暂无合法候选");
          } catch {
            if (ticket !== epoch) return;
            failPro = true;
            cancelPro();
            rows = null;
          }
        }
        if (!rows) {
          engine = mode === "pro" ? "专业引擎不可用 · 轻量替补" : labels[mode];
          rows = await lite(mode === "fast" ? Math.round(ms / 4) : ms);
        }
        if (ticket !== epoch) return;
        const picked = rows.find((r) => g.play(state, r));
        if (!picked) return pause("暂无合法候选，请改用较长的思考预算重试。");
        const m = simpleMove(picked);
        state = g.play(state, m);
        moves.push(m);
        turn++;
        drawState();
        const end = g.end(state);
        if (end || turn >= +$("cap").value)
          return result(end || "和棋（手数上限）");
        const pv = picked.pv
          ?.slice(1, 4)
          .map((p) => notation(k, w, h, p))
          .join("、");
        $("note").textContent =
          `${tag} · ${engine} · ${notation(k, w, h, m)}　${picked.note || ""}${pv ? "　推演 " + pv : ""}　${side(state.t) ? "B" : "A"} 思考中…`;
        timer = setTimeout(next, 280);
      } catch (e) {
        if (ticket === epoch)
          pause("分析中断，" + e.message + "。可暂停后重新设置。");
      }
    }
    $("kind").onchange = reset;
    stage.onclick = (e) => {
      const a = e.target.closest("[data-train]")?.dataset.train;
      if (!a) return;
      if (a === "reset") {
        reset();
        return;
      }
      if (a.startsWith("save")) {
        const d =
          a === "save"
            ? {
                kind: k,
                cols: w,
                initial,
                moves: [...moves],
                index: moves.length,
                name: `AI 竞技场 · ${types[k][0]} 第 ${round + 1} 局 · ${moves.length} 手`,
              }
            : records[Number(a.slice(4))];
        if (ctx.onSave?.(d) !== false) e.target.textContent = "已保存";
        return;
      }
      if (a === "start") {
        if (running) return pause("比赛暂停，双方棋局已保留。");
        if (!moves.length) selectedPlayers = [$("A").value, $("B").value];
        running = true;
        stage.querySelectorAll("select").forEach((s) => (s.disabled = true));
        btn("start").textContent = "暂停";
        next();
      }
    };
    reset();
    return stop;
  }
}

import {verified} from "./fans.js";
import {privateSite,publicEdition,roomReady} from './hosting.js';
import { types } from "./games.js";
import { trainingStats } from "./training.js";
import { mistakeStats } from "./review.js";
import "./lobby.css";
const safe = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const glyph = (n) => `<i data-lucide="${n}"></i>`;
const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const btn = (id, inside, cl = "") =>
  `<button class="${cl}" data-hub="${id}">${inside}</button>`;
const tile = (action, icon, title, desc) =>
  btn(
    action,
    `<span>${glyph(icon)}</span><div><b>${title}</b><small>${desc}</small></div>${glyph("chevron-right")}`,
    "hubtile",
  );
const map = {
  gomoku: "●○",
  renju: "◉",
  go: "●",
  chess: "♞",
  xiangqi: "帥",
  reversi: "◐",
  connect4: "⠿",
  ttt: "×○",
};
export function recentAI(kind) {
  const recent = read("wq2-results", [])
    .filter((e) => e.kind === kind && e.mode === "ai")
    .slice(0, 8);
  return {
    total: recent.length,
    wins: recent.filter((e) => e.outcome === "胜").length,
  };
}
export function showLobby({ kind, index, cols, lib }, screen) {
  const net = read("wq3-player-stats", {}),
    daily = trainingStats(),
    mist = mistakeStats(),
    results = read("wq2-results", []),
    progress = read("wq2-progress", {});
  const name = types[kind][0],
    cont = `${name} · ${index ? "第 " + index + " 手" : cols + " 路"}`;
  const hub = document.getElementById("lobby");
  hub.style.setProperty(
    "--hero-image",
    `url("${new URL("./lobby.svg", document.baseURI).href}")`,
  );
  const nav = [
    ["home", "house", "首页"],
    ["battle", "swords", "对战"],
    ["learn", "graduation-cap", "训练"],
    ["mine", "user-round", "我的"],
  ];
  const pack = Object.entries(types)
    .map(([k, [n]]) =>
      btn(
        "pick-" + k,
        `<span>${map[k] || "◉"}</span>${n}`,
        "kindchip " + (kind === k ? "chosen" : ""),
      ),
    )
    .join("");
  const hero = `<section class="scenery"><div class="heroText"><small>万棋　/　实景分析</small><h1>看清下一步</h1><p>对准棋盘，查看落点与后续变化</p>${btn("scan", glyph("scan-line") + " 识别棋盘", "launch")}</div></section>`;
  const session = `<div class="hubtitle"><h2>选择棋种</h2>${btn("studio", index ? "继续 · " + cont : "打开分析室 " + glyph("arrow-right"))}</div><div class="kindline">${pack}</div>`;
  const battle =
    tile("quick", "swords", "真人匹配", "寻找同棋种对手") +
    tile("create", "users", "好友房间", "创建或加入房间") +
    tile("bot", "bot", "AI 陪练", "按近期胜负调整难度") +
    tile("tournament", "trophy", "AI 竞技场", "观看引擎自动对弈");
  const practice =
    tile(
      "daily",
      "target",
      "每日挑战",
      `今日完成 ${daily.done} / ${daily.total}`,
    ) +
    tile(
      "review",
      "chart-no-axes-combined",
      "全局复盘",
      index ? `当前局面 · ${index} 手` : "逐手分析关键变化",
    ) +
    tile(
      "mistakes",
      "notebook-pen",
      "错题重练",
      `已掌握 ${mist.solved} / ${mist.total}`,
    ) +
    tile("ask", "mic", "问教练", publicEdition?"粉丝功能 · 棋局问答":"语音指令与棋局问答");
  const library =
    `<div class="hubtitle"><h2>最近棋谱</h2>${btn("library", "全部 " + lib.length + glyph("chevron-right"))}</div>` +
    (lib.length
      ? lib
          .slice(0, 3)
          .map((d, i) =>
            btn(
              "open-" + i,
              `<b>${types[d.kind]?.[0] || "棋谱"}</b><span>${safe(d.name)}</span><small>${d.moves.length} 手</small>`,
              "hubline",
            ),
          )
          .join("")
      : `<div class="emptybook">${glyph("book-open")}在分析室保存对局，随时回来复盘。</div>`);
  const cards = (inner) => `<section class="hubgrid">${inner}</section>`;
  const stats = results.length,
    won = results.filter((x) => x.outcome === "胜").length;
  const feats = [
    ["初次落子", index > 0 || lib.length || stats],
    ["实战首胜", won > 0],
    ["勤练五题", daily.done >= 5],
    ["温故知新", mist.solved > 0],
    ["连练三天", daily.streak >= 3],
    ["十局磨砺", stats >= 10],
  ];
  const summary = `<section class="userIntro"><strong>${safe(net.nick || "我的棋室")}</strong><small>本机记录 · ${feats.filter((f) => f[1]).length} 枚徽章</small><div>${[
    [stats, "已完成对局"],
    [won, "胜局"],
    [daily.streak, "连续训练天数"],
    [lib.length, "已存棋谱"],
  ]
    .map(([n, l]) => `<span><b>${n}</b>${l}</span>`)
    .join("")}</div></section>`;
  const profile =
    summary +
    cards(tile("diagnose","settings-2","运行诊断","相机、引擎、网络与存档")+
      (publicEdition?tile("benefits","award","粉丝功能",verified()?"已通过本次核验":"云棋谱、语音与问答"):""))+
    cards(
      tile("cloud", "cloud", "云端同步", publicEdition?"粉丝功能 · 个人棋谱":"棋谱与个人进度") +
        tile("rank", "award", "排行榜", "按棋种查看段位") +
        tile("settings", "settings-2", "引擎与性能", "耗时、缓存与省电") +
        tile("voiceTab", "audio-lines", "播报与音色", "试听与语速调节"),
    ) +
    `<div class="hubtitle"><h2>本机成就</h2></div><div class="medals">${feats.map(([n, v]) => `<span class="${v ? "won" : ""}">${glyph("award")}${n}</span>`).join("")}</div><div class="hubtitle"><h2>排位战绩</h2></div>` +
    (Object.entries(net.ratings || {})
      .map(
        ([k, v]) =>
          `<div class="hubline"><b>${safe(types[k]?.[0])}</b><span>${safe(v.tier)} · ${safe(v.rating)}</span><small>${safe(v.wins)} 胜 ${safe(v.losses)} 负 ${safe(v.draws)} 和</small></div>`,
      )
      .join("") ||
      '<p class="muted">参加排位赛后显示本机段位。积分由对战服务结算。</p>') +
    `<div class="hubtitle"><h2>近期对局</h2></div>` +
    (results
      .slice(0, 10)
      .map(
        (e) =>
          `<div class="hubline"><b>${safe(types[e.kind]?.[0])}</b><span>${safe(e.opponent)} · ${new Date(e.at).toLocaleDateString()}</span><small>${safe(e.outcome)}</small></div>`,
      )
      .join("") || '<p class="muted">完成 AI 陪练或真人对战后显示结果。</p>') +
    library + (privateSite ? '<div class="hubtitle"><span>访问码保护 · 本机棋谱保留</span>' + btn("lock","锁定棋室","outline") + '</div>' : "");
  const screens = {
    home:
      hero +
      (publicEdition?`<div class="hubtitle bridge-banner"><span>真人匹配和房间已开放</span>${btn("battle","进入对战大厅 "+glyph("chevron-right"))}</div>`:"")+
      session +
      cards(battle) +
      `<div class="hubtitle"><h2>今日训练</h2>${btn("learn", "训练中心 " + glyph("chevron-right"))}</div>` +
      cards(practice) +
      library,
    battle:
      `<h1>对战大厅</h1>` +
      session +
      cards(
        battle +
          tile("watch", "eye", "观战", "使用十位观战码") +
          tile("rank", "award", "积分榜", "查看当前棋种排名"),
      ) +
      `<p class="muted">${cont}　·　${publicEdition?"匹配同棋种、同用时的在线玩家。房间和观战不计积分。":"真人匹配需要连接同一台对战服务器。没有服务器时可直接使用 AI 陪练。"}</p>`,
    learn:
      `<h1>训练中心</h1>` +
      cards(
        practice +
          tile("coach", "sparkles", "推演讲解", "分步拆解引擎走法") +
          tile("studio", "layers", "进入分析室", cont) +
          tile("bot", "bot", "自适应陪练", "对局后回到这里复盘") +
          tile("voiceTab", "audio-lines", "语音设置", "调整教练音色"),
      ) +
      library,
    mine: profile,
  };
  hub.innerHTML = `<div class="hubcontent">${screens[screen] || screens.home}</div><div class="hubnav">${nav.map(([id, icon, label]) => btn(id, glyph(icon) + label, screen === id ? "active" : "")).join("")}</div>`;
}

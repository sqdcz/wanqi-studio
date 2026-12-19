import { chessGame } from "./chess.js";
import { stoneGame } from "./stones.js";
import { variant } from "./variants.js";
export const types = {
  gomoku: [
    "五子棋",
    15,
    15,
    "●○",
    "自由规则",
    "先连成五子或以上的一方获胜。黑先，不设禁手。",
  ],
  xiangqi: [
    "中国象棋",
    9,
    10,
    "帥",
    "传统棋规",
    "红方先走，将死或困毙对方获胜。三次重复按和棋处理，未判定比赛中的复杂长捉。",
  ],
  go: [
    "围棋",
    19,
    19,
    "◉",
    "数子法",
    "黑先，贴 7.5 目。禁止自杀与立即回提，连续两次停着按盘面数子，请先把死子提净。",
  ],
  chess: [
    "国际象棋",
    8,
    8,
    "♞",
    "标准棋规",
    "白先，支持王车易位、吃过路兵和升变。重复局面或达到五十回合条件自动判和。",
  ],
  reversi: [
    "黑白棋",
    8,
    8,
    "◐",
    "翻转棋",
    "夹住的对方棋子全部翻转，无棋可下自动让行，双方都无合法走法时以子多为胜。",
  ],
  renju: ["连珠",15,15,"五","黑方禁手","黑先，黑方恰好五连获胜，黑方长连、四四与真三三不能落子；若同时成五，五连优先。白方五连或长连获胜。自由开局，不设交换。"],
  connect4: ["四子棋",7,6,"●","重力落子","黑先，点击任意列，棋子落到该列最低空位。横、竖或斜向先连成四子即胜。"],
  ttt: ["井字棋",3,3,"×○","三子连线","黑方画叉先走，白方画圈。横、竖或斜向先连成三子即胜。"],
};
export function game(k, w) {
  if (["renju", "connect4", "ttt"].includes(k)) return variant(k);
  if (k === "go" || k === "gomoku") return stoneGame(k, w);
  if (k !== "reversi") return chessGame(k);
  const initial = () => {
    const b = Array(64).fill(0);
    b[27] = b[36] = -1;
    b[28] = b[35] = 1;
    return { b, t: 1 };
  };
  function flips({ b, t }, i) {
    const out = [];
    if (b[i] !== 0) return out;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        let line = [];
        for (
          let x = (i % 8) + dx, y = (i >> 3) + dy;
          x >= 0 && x < 8 && y >= 0 && y < 8;
          x += dx, y += dy
        ) {
          const j = y * 8 + x;
          if (b[j] === -t) line.push(j);
          else {
            if (b[j] === t) out.push(...line);
            break;
          }
        }
      }
    return out;
  }
  const moves = (s) =>
    s.b.flatMap((_, to) => (flips(s, to).length ? [{ to }] : []));
  function play(s, { to }) {
    const f = flips(s, to);
    if (!f.length) return null;
    const b = s.b.slice();
    for (const i of f.concat(to)) b[i] = s.t;
    const a = { b, t: -s.t };
    if (!moves(a).length) a.t = s.t;
    return a;
  }
  function end(s) {
    if (moves(s).length || moves({ ...s, t: -s.t }).length) return "";
    const v = s.b.reduce((a, b) => a + b);
    return v ? `${v > 0 ? "黑" : "白"}胜 ${Math.abs(v)} 子` : "和棋";
  }
  const weights = [
    100, -25, 12, 5, 5, 12, -25, 100, -25, -50, -3, -3, -3, -3, -50, -25, 12,
    -3, 6, 2, 2, 6, -3, 12, 5, -3, 2, 1, 1, 2, -3, 5,
  ];
  function analyze(s, ms) {
    let lines = [],
      start = performance.now();
    function search(p, d, a = -Infinity, b = Infinity) {
      if (performance.now() - start > ms) throw "time";
      const list = moves(p);
      if (!d || !list.length)
        return {
          score: list.length
            ? p.b.reduce(
                (v, x, i) => v + x * weights[Math.min(i, 63 - i)] * p.t,
                0,
              ) +
              list.length * 4
            : p.b.reduce((v, x) => v + x * p.t * 1000, 0),
          pv: [],
        };
      let best = { score: -Infinity };
      for (const m of list) {
        const q = play(p, m),
          z = q.t * p.t;
        const l = z < 0 ? search(q, d - 1, -b, -a) : search(q, d - 1, a, b);
        if (z * l.score > best.score)
          best = { score: z * l.score, pv: [m, ...l.pv] };
        a = Math.max(a, best.score);
        if (a >= b) break;
      }
      return best;
    }
    for (let d = 0; d < 12; d++)
      try {
        lines = moves(s)
          .map((m) => {
            const q = play(s, m),
              l = search(q, d);
            return {
              ...m,
              score: l.score * q.t * s.t,
              note: `翻转 ${flips(s, m.to).length} 子`,
              pv: [m, ...l.pv],
            };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);
      } catch {
        break;
      }
    return lines;
  }
  return { initial, moves, play, end, analyze };
}

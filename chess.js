// Board indices run from a8/a9 at the top left. The public state is JSON-safe.
const orth = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const diag = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];
const rays = orth.concat(diag);
const jumps = [
  [1, 2],
  [-1, 2],
  [1, -2],
  [-1, -2],
  [2, 1],
  [2, -1],
  [-2, 1],
  [-2, -1],
];
const promo = { q: 2, r: 5, b: 3, n: 4 };
const MATE = 1000000;
const stop = Symbol("timeout");

export function chessGame(kind) {
  const xq = kind === "xiangqi";
  const w = xq ? 9 : 8,
    h = xq ? 10 : 8,
    size = w * h;
  const piece = xq ? " kabnrpc" : " kqbnrp";
  const values = xq
    ? [0, 20000, 205, 215, 415, 925, 110, 455]
    : [0, 20000, 920, 335, 320, 505, 100];
  const row = (i) => Math.floor(i / w);
  const id = (x, y) => (x < 0 || x >= w || y < 0 || y >= h ? -1 : y * w + x);
  const palace = (x, y, t) => x >= 3 && x <= 5 && (t === 1 ? y >= 7 : y <= 2);
  const crossed = (y, t) => (t === 1 ? y < 5 : y >= 5);
  const coord = (i) => "abcdefghi"[i % w] + (h - row(i) - (xq ? 1 : 0));
  const asPiece = (p) => (p > 0 ? piece[p].toUpperCase() : piece[-p]);
  const signature = (b, t) => `${t}|${b.join(",")}`;
  function reset(b, t, castle = "") {
    return {
      b,
      t,
      castle,
      ep: -1,
      half: 0,
      full: 1,
      history: [],
      key: signature(b, t),
    };
  }
  function normalize(s) {
    if (s.key !== signature(s.b, s.t) || !Array.isArray(s.history))
      return reset(s.b, s.t);
    return s;
  }
  function initial() {
    const b = Array(size).fill(0);
    const back = xq ? [5, 4, 3, 2, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 3, 4, 5];
    for (let x = 0; x < w; x++) {
      b[x] = -back[x];
      b[size - w + x] = back[x];
      if (!xq || x % 2 === 0) {
        b[(xq ? 3 : 1) * w + x] = -6;
        b[6 * w + x] = 6;
      }
      if (xq && (x === 1 || x === 7)) {
        b[2 * w + x] = -7;
        b[7 * w + x] = 7;
      }
    }
    return reset(b, 1, xq ? "" : "KQkq");
  }
  function fen(state) {
    const { b, t, castle, ep, half, full } = normalize(state);
    const ranks = [];
    for (let y = 0; y < h; y++) {
      let line = "",
        spaces = 0;
      for (let x = 0; x < w; x++) {
        const p = b[y * w + x];
        if (!p) {
          spaces++;
          continue;
        }
        if (spaces) {
          line += spaces;
          spaces = 0;
        }
        line += asPiece(p);
      }
      ranks.push(line + (spaces || ""));
    }
    return `${ranks.join("/")} ${t === 1 ? "w" : "b"} ${castle || "-"} ${ep < 0 ? "-" : coord(ep)} ${half} ${full}`;
  }

  // Test attacks directly from the target. A Xiangqi horse's leg is next to
  // its origin, so the blocker differs for incoming and outgoing attacks.
  function attacked(b, k, t) {
    const x = k % w,
      y = row(k),
      e = -t;
    if (b[id(x, y - t)] === e * 6 && xq) return true;
    for (const d of [-1, 1]) {
      if (
        xq
          ? crossed(y, e) && b[id(x + d, y)] === e * 6
          : b[id(x + d, y - t)] === e * 6
      )
        return true;
    }
    for (const [dx, dy] of jumps) {
      if (b[id(x + dx, y + dy)] !== e * 4) continue;
      if (!xq || !b[id(x + Math.sign(dx), y + Math.sign(dy))]) return true;
    }
    for (let d = 0; d < 8; d++) {
      const [dx, dy] = rays[d];
      let screen = false;
      for (let n = 1; ; n++) {
        const i = id(x + n * dx, y + n * dy);
        if (i < 0) break;
        const p = b[i] * e;
        if (xq && d >= 4) {
          if (n === 1 && p === 2 && palace(x, y, e)) return true;
          if (n === 1 && !p) {
            if (b[id(x + 2 * dx, y + 2 * dy)] === e * 3 && !crossed(y, e))
              return true;
          }
          break;
        }
        if (!p) continue;
        if (screen) {
          if (p === 7) return true;
          break;
        }
        if (p === (d < 4 ? 5 : 3) || (p === 1 && (n === 1 || (xq && !dx))))
          return true;
        if (!xq) {
          if (p === 2) return true;
          break;
        }
        screen = true;
      }
    }
    return false;
  }
  function checked(s) {
    return attacked(s.b, s.b.indexOf(s.t), s.t);
  }
  function legal(s, capturesOnly = false) {
    const { b, t } = s,
      king = b.indexOf(t),
      out = [];
    if (king < 0 || b.indexOf(-t) < 0) return out;
    let from, p;
    // Only this private board is changed temporarily. Include en passant
    // removal when testing discovered checks along the rank or diagonal.
    function add(to) {
      if (to < 0 || b[to] * t > 0 || b[to] === -t) return;
      const taken = b[to],
        ep = !xq && p === 6 && to === s.ep && !taken;
      const promotes = !xq && p === 6 && (to < w || to >= size - w);
      if (capturesOnly && !taken && !ep && !promotes) return;
      b[from] = 0;
      b[to] = p * t;
      if (ep) b[to + t * w] = 0;
      const safe = !attacked(b, p === 1 ? to : king, t);
      if (ep) b[to + t * w] = -6 * t;
      b[from] = p * t;
      b[to] = taken;
      if (!safe) return;
      if (promotes)
        for (const promotion of ["q", "r", "b", "n"])
          out.push({ from, to, promotion });
      else out.push({ from, to });
    }
    for (from = 0; from < size; from++) {
      p = b[from] * t;
      if (p <= 0) continue;
      const x = from % w,
        y = row(from);
      if (p === 6) {
        const f = id(x, y - t);
        if (xq) {
          add(f);
          if (crossed(y, t)) {
            add(id(x - 1, y));
            add(id(x + 1, y));
          }
        } else {
          if (f >= 0 && !b[f]) {
            add(f);
            if (y === (t === 1 ? 6 : 1) && !b[f - t * w]) add(f - t * w);
          }
          for (const d of [-1, 1]) {
            const i = id(x + d, y - t);
            if (
              i >= 0 &&
              (b[i] * t < 0 || (i === s.ep && b[i + t * w] === -6 * t))
            )
              add(i);
          }
        }
      } else if (p === 4) {
        for (const [dx, dy] of jumps) {
          if (xq && b[id(x + Math.trunc(dx / 2), y + Math.trunc(dy / 2))])
            continue;
          add(id(x + dx, y + dy));
        }
      } else if (xq && p === 3) {
        for (const [dx, dy] of diag) {
          if (!crossed(y + 2 * dy, t) && !b[id(x + dx, y + dy)])
            add(id(x + 2 * dx, y + 2 * dy));
        }
      } else if (xq && (p === 1 || p === 2)) {
        for (const [dx, dy] of p === 1 ? orth : diag) {
          if (palace(x + dx, y + dy, t)) add(id(x + dx, y + dy));
        }
      } else if (p === 1) {
        for (const [dx, dy] of rays) add(id(x + dx, y + dy));
        if (
          capturesOnly ||
          from !== (t === 1 ? 60 : 4) ||
          !s.castle ||
          attacked(b, from, t)
        )
          continue;
        for (const dir of [-1, 1]) {
          const flag = dir === 1 ? (t === 1 ? "K" : "k") : t === 1 ? "Q" : "q";
          if (
            !s.castle.includes(flag) ||
            b[from + (dir === 1 ? 3 : -4)] !== 5 * t
          )
            continue;
          if (b[from + dir] || b[from + 2 * dir] || (dir < 0 && b[from - 3]))
            continue;
          if (!attacked(b, from + dir, t)) add(from + dir * 2);
        }
      } else {
        for (const [dx, dy] of p === 3 ? diag : p === 2 ? rays : orth) {
          let screen = false;
          for (let n = 1; ; n++) {
            const i = id(x + n * dx, y + n * dy);
            if (i < 0) break;
            if (p === 7 && !screen && b[i]) {
              screen = true;
              continue;
            }
            if (!screen || b[i]) add(i);
            if (b[i]) break;
          }
        }
      }
    }
    return out;
  }
  function moves(s) {
    return legal({ ...normalize(s), b: s.b.slice() });
  }
  function advance(s, m) {
    const { from, to, promotion } = m,
      b = s.b.slice(),
      t = s.t,
      p = Math.abs(b[from]);
    let castle = s.castle,
      ep = -1;
    const half = b[to] || (!xq && p === 6) ? 0 : s.half + 1;
    if (!xq) {
      if (p === 6) {
        if (to === s.ep) b[to + t * w] = 0;
        if (Math.abs(from - to) === 16) ep = (from + to) / 2;
      }
      if (p === 1) {
        if (Math.abs(from - to) === 2) {
          b[from + (from < to ? 3 : -4)] = 0;
          b[(from + to) / 2] = 5 * t;
        }
        castle = castle.replace(t === 1 ? /[KQ]/g : /[kq]/g, "");
      }
      if (castle) {
        if (from === 0 || to === 0) castle = castle.replace("q", "");
        if (from === 7 || to === 7) castle = castle.replace("k", "");
        if (from === 56 || to === 56) castle = castle.replace("Q", "");
        if (from === 63 || to === 63) castle = castle.replace("K", "");
      }
    }
    b[to] = promotion ? t * promo[promotion] : b[from];
    b[from] = 0;
    return { b, t: -t, castle, ep, half, full: s.full + (t < 0 ? 1 : 0) };
  }
  function repKey(s) {
    const ep =
      s.ep >= 0 &&
      legal(s, true).some((m) => m.to === s.ep && Math.abs(s.b[m.from]) === 6)
        ? s.ep
        : -1;
    return `${s.key || signature(s.b, s.t)}|${s.castle}|${ep}`;
  }
  function play(state, m) {
    if (!m) return null;
    const s = normalize(state);
    const promotion =
      typeof m.promotion === "number"
        ? piece[Math.abs(m.promotion)]
        : (m.promotion || "q").toLowerCase();
    const move = moves(s).find(
      (a) =>
        a.from === m.from &&
        a.to === m.to &&
        (!a.promotion || a.promotion === promotion),
    );
    if (!move) return null;
    const next = advance(s, move);
    next.key = signature(next.b, next.t);
    next.history = next.half
      ? [
          ...s.history,
          { key: repKey(s), side: s.t, check: xq && checked(next) },
        ]
      : [];
    return next;
  }
  function insufficient(b) {
    let count = 0,
      knight = false,
      colors = 0;
    for (let i = 0; i < size; i++) {
      const p = Math.abs(b[i]);
      if (p <= 1) continue;
      if (xq) {
        if (p > 3) return false;
        continue;
      }
      if (p === 4) knight = true;
      else if (p === 3) colors |= 1 << ((row(i) + i) % 2);
      else return false;
      count++;
    }
    return count < 2 || (!knight && colors !== 3);
  }
  function end(state) {
    const s = normalize(state),
      white = xq ? "红方" : "白方",
      black = "黑方";
    if (s.b.indexOf(1) < 0 || s.b.indexOf(-1) < 0)
      return "局面不完整，请补齐双方" + (xq ? "将帅" : "国王");
    if (!moves(s).length) {
      const win = (s.t === 1 ? black : white) + "胜";
      if (checked(s)) return win + "（将死）";
      return xq ? win + "（困毙）" : "和棋（逼和）";
    }
    if (insufficient(s.b)) return "和棋（子力不足）";
    if (s.history.length >= 8) {
      const key = repKey(s),
        first = s.history.findIndex((r) => r.key === key);
      if (first >= 0 && s.history.slice(first + 1).some((r) => r.key === key)) {
        if (xq) {
          const cycle = s.history.slice(first);
          const red = cycle.every((r) => r.side === -1 || r.check),
            blackChecks = cycle.every((r) => r.side === 1 || r.check);
          if (red !== blackChecks)
            return (red ? black : white) + "胜（对方长将）";
        }
        return "和棋（三次重复局面）";
      }
    }
    if (s.half >= (xq ? 120 : 100))
      return xq ? "和棋（六十回合未吃子）" : "和棋（五十回合规则）";
    return "";
  }

  // Piece-square bonuses measured in centipawns. Mirror by side, including
  // the forward direction of Chinese soldiers and western pawns.
  const tables = Array.from({ length: 15 }, (_, i) => {
    const t = i < 7 ? -1 : 1,
      p = Math.abs(i - 7);
    return Array.from({ length: size }, (_, sq) => {
      if (!p || !values[p]) return 0;
      const x = sq % w,
        y = t === 1 ? h - 1 - row(sq) : row(sq);
      const center = (w - 1) / 2 - Math.abs(x - (w - 1) / 2);
      const rank = Math.min(y, h - 1 - y);
      let extra = 0;
      if (xq) {
        if (p === 6)
          extra =
            (y >= 5 ? 90 : 0) +
            center * (y >= 5 ? 10 : 3) +
            8 * Math.min(y, 7) -
            (y === 9 ? 55 : 0);
        if (p === 4) extra = (center + rank) * 9 - (y === 0 ? 12 : 0);
        if (p === 5) extra = rank * 5 + center * 3 + (y === 0 ? 0 : 15);
        if (p === 7) extra = center * 5 + rank * 2;
        if (p === 1) extra = -y * 12 + center * 4;
      } else {
        if (p === 6) extra = y * y * 2 + (y >= 2 && y <= 4 ? center * 8 : 0);
        if (p === 4) extra = (center + rank) * 10 - 30;
        if (p === 3) extra = 5 * (center + rank) + (y === 0 ? -12 : 0);
        if (p === 2) extra = center + rank - (y > 1 ? 10 : 0);
        if (p === 5) extra = center * 2 + (y === 6 ? 20 : 0);
        if (p === 1)
          extra = -y * 12 + (y === 0 && (x === 6 || x === 2) ? 32 : 0);
      }
      return t * (values[p] + Math.round(extra));
    });
  });
  function evaluate(s) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += tables[s.b[i] + 7][i];
    return sum * s.t;
  }
  function order(s, list) {
    return list
      .map((m) => {
        const p = s.b[m.from],
          victim = Math.abs(s.b[m.to]),
          table = tables[p + 7];
        return {
          m,
          v:
            (victim ? values[victim] * 16 - values[Math.abs(p)] : 0) +
            (m.promotion ? values[promo[m.promotion]] : 0) +
            s.t * (table[m.to] - table[m.from]),
        };
      })
      .sort((a, b) => b.v - a.v)
      .map((a) => a.m);
  }
  function analyze(state, ms = 500) {
    const deadline =
      performance.now() + Math.max(0, Number.isFinite(ms) ? ms : 500);
    const s = { ...normalize(state), b: state.b.slice() };
    if (end(s)) return [];
    const root = order(s, legal(s));
    const timeCheck = () => {
      if (performance.now() >= deadline) throw stop;
    };
    function search(pos, depth, alpha, beta, ply) {
      timeCheck();
      const inCheck = checked(pos);
      const quiet = depth <= 0 && !inCheck;
      let best = quiet ? evaluate(pos) : -Infinity,
        pv = [];
      if (depth <= -4 || (quiet && best >= beta))
        return { score: evaluate(pos), pv };
      alpha = Math.max(alpha, best);
      const list = legal(pos, quiet);
      if (!list.length) {
        if (quiet && legal(pos).length) return { score: best, pv };
        return { score: inCheck || xq ? -MATE + ply : 0, pv };
      }
      if (insufficient(pos.b) || pos.half >= (xq ? 120 : 100))
        return { score: 0, pv };
      for (const m of order(pos, list)) {
        const reply = search(
          advance(pos, m),
          depth - 1,
          -beta,
          -alpha,
          ply + 1,
        );
        if (-reply.score > best) {
          best = -reply.score;
          pv = [m, ...reply.pv];
        }
        alpha = Math.max(alpha, best);
        if (alpha >= beta) break;
      }
      return { score: best, pv };
    }
    let ranked = root
      .map((m) => ({ ...m, score: -evaluate(advance(s, m)), pv: [m] }))
      .sort((a, b) => b.score - a.score);
    let depth = 0;
    try {
      for (let d = 1; d <= 15; d++) {
        const results = [];
        for (const r of ranked) {
          timeCheck();
          const m = r.pv[0],
            floor = results.length < 3 ? -Infinity : results[2].score;
          const reply = search(advance(s, m), d - 1, -Infinity, -floor, 1);
          results.push({ ...m, score: -reply.score, pv: [m, ...reply.pv] });
          results.sort((a, b) => b.score - a.score);
        }
        depth = d;
        ranked = results;
        if (ranked[0].score === MATE - 1) break;
      }
    } catch (e) {
      if (e !== stop) throw e;
    }
    return ranked.slice(0, 3).map((r) => {
      const move =
        coord(r.from) +
        " → " +
        coord(r.to) +
        (r.promotion ? "=" + r.promotion.toUpperCase() : "");
      const info =
        Math.abs(r.score) > MATE - 100
          ? r.score > 0
            ? "胜势"
            : "败势"
          : depth
            ? `搜索 ${depth} 层`
            : "静态评估";
      return { ...r, note: `${move} · ${info}` };
    });
  }
  return { initial, play, moves, analyze, end, fen };
}

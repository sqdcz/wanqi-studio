// Local, deterministic tactical search. Scores are relative, not probabilities.
const WIN = 1000000;
const now = () => globalThis.performance?.now() ?? Date.now();
const timeout = Symbol("search deadline");

// The center is the hypothetical stone. Count distinct ways to complete a
// five, including broken lines. Reuse the small pattern table between games.
const patterns = new Uint8Array(6561);
function lineType(key) {
  if (patterns[key]) return patterns[key] - 1;
  let cells = 1 << 4,
    walls = 0,
    v = key;
  for (let i = 0; i < 9; i++) {
    if (i === 4) continue;
    if (v % 3 === 1) cells |= 1 << i;
    if (v % 3 === 2) walls |= 1 << i;
    v = Math.floor(v / 3);
  }
  let wins = 0,
    type = 0;
  for (let i = 0; i < 5; i++) {
    const mask = 31 << i;
    if (walls & mask) continue;
    const empty = mask & ~cells;
    if (!empty) {
      type = 7;
      break;
    }
    if (!(empty & (empty - 1))) wins |= empty;
    else {
      let left = empty & (empty - 1);
      const three = !(left & (left - 1));
      // Two adjacent five-cell windows with empty outer ends.
      const open = i < 4 && empty & (1 << i) && !((cells | walls) & (32 << i));
      if (three) type = Math.max(type, open ? 4 : 3);
      else if ((cells & mask) !== 16) type = Math.max(type, open ? 2 : 1);
    }
  }
  if (type !== 7 && wins) type = wins & (wins - 1) ? 6 : 5;
  patterns[key] = type + 1;
  return type;
}

export function stoneGame(kind, n) {
  const go = kind === "go",
    size = n * n;
  const points = Array.from({ length: size }, (_, i) => i);
  const at = (x, y) => (x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x);
  const around = points.map((i) => {
    const x = i % n,
      y = Math.floor(i / n);
    return [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].filter(
      (j) => j >= 0,
    );
  });
  const lines = go
    ? []
    : points.map((i) =>
        [
          [1, 0],
          [0, 1],
          [1, 1],
          [1, -1],
        ].map(([dx, dy]) =>
          [-4, -3, -2, -1, 1, 2, 3, 4].map((d) =>
            at((i % n) + d * dx, Math.floor(i / n) + d * dy),
          ),
        ),
      );
  const initial = () => ({
    b: Array(size).fill(0),
    t: 1,
    ...(go ? { ko: -1, passes: 0, captures: [0, 0], komi: 7.5 } : {}),
  });

  // Area scoring: count stones and empty regions bounded by one colour.
  function margin(s) {
    let black = -(s.komi ?? 7.5);
    const seen = new Uint8Array(size);
    for (const i of points) {
      if (s.b[i]) {
        black += s.b[i];
        continue;
      }
      if (seen[i]) continue;
      let border = 0;
      const region = [i];
      seen[i] = 1;
      for (const p of region)
        for (const j of around[p]) {
          if (s.b[j]) border |= s.b[j] > 0 ? 1 : 2;
          else if (!seen[j]) {
            seen[j] = 1;
            region.push(j);
          }
        }
      if (border === 1) black += region.length;
      if (border === 2) black -= region.length;
    }
    return black;
  }

  function end(s) {
    if (go) {
      if (!(s.passes >= 2)) return "";
      const d = margin(s);
      return d
        ? `${d > 0 ? "黑" : "白"}方胜 ${Math.abs(d)} 目（盘面数子）`
        : "和棋";
    }
    let full = true;
    for (const i of points) {
      const t = s.b[i];
      if (!t) {
        full = false;
        continue;
      }
      for (const l of lines[i])
        if (
          s.b[l[4]] === t &&
          s.b[l[5]] === t &&
          s.b[l[6]] === t &&
          s.b[l[7]] === t
        )
          return t === 1 ? "黑方胜（五子连线）" : "白方胜（五子连线）";
    }
    return full ? "和棋" : "";
  }

  // All stones of one chain share one reference, even when a new stone
  // touches the same chain from two sides. Liberties are unique per chain.
  function chains(b) {
    const map = Array(size),
      seen = new Int32Array(size);
    for (const i of points) {
      if (!b[i] || map[i]) continue;
      const g = { stones: [i], libs: [], color: b[i] };
      map[i] = g;
      for (const p of g.stones)
        for (const j of around[p]) {
          if (!b[j] && seen[j] !== i + 1) {
            seen[j] = i + 1;
            g.libs.push(j);
          } else if (b[j] === b[i] && !map[j]) {
            map[j] = g;
            g.stones.push(j);
          }
        }
    }
    return map;
  }

  function inspectGo(s, map, to) {
    if (to === s.ko) return null;
    const friends = [],
      foes = [],
      taken = [],
      libs = new Set();
    for (const j of around[to]) {
      const g = map[j];
      if (!g) {
        libs.add(j);
        continue;
      }
      if (g.color === s.t) {
        if (friends.includes(g)) continue;
        friends.push(g);
        for (const p of g.libs) if (p !== to) libs.add(p);
      } else if (!foes.includes(g)) {
        foes.push(g);
        if (g.libs.length === 1) taken.push(...g.stones);
      }
    }
    for (const p of taken)
      if (around[p].some((j) => j === to || friends.includes(map[j])))
        libs.add(p);
    if (!libs.size) return null;
    return { to, taken, friends, foes, air: libs.size };
  }

  function place(s, m) {
    const { to } = m,
      t = s.t;
    if (to === -1) return { ...s, t: -t, passes: (s.passes || 0) + 1, ko: -1 };
    const b = s.b.slice();
    b[to] = t;
    if (!go) return { ...s, b, t: -t };
    const captures = (s.captures || [0, 0]).slice();
    captures[t === 1 ? 0 : 1] += m.taken.length;
    for (const p of m.taken) b[p] = 0;
    const ko =
      m.taken.length === 1 && !m.friends.length && m.air === 1
        ? m.taken[0]
        : -1;
    return { ...s, b, t: -t, captures, ko, passes: 0 };
  }

  function play(s, m) {
    const to = m?.to;
    if (
      !Number.isInteger(to) ||
      to < (go ? -1 : 0) ||
      to >= size ||
      s.b[to] ||
      end(s)
    )
      return null;
    const move = go && to !== -1 ? inspectGo(s, chains(s.b), to) : { to };
    return move && place(s, move);
  }
  function moves(s) {
    if (end(s)) return [];
    const map = go && chains(s.b);
    const all = points
      .filter((i) => !s.b[i] && (!go || inspectGo(s, map, i)))
      .map((to) => ({ to }));
    if (go) all.push({ to: -1 });
    return all;
  }

  const weight = [0, 14, 75, 245, 1800, 6800, 130000];
  function shape(b, to, t) {
    let threes = 0,
      fours = 0,
      score = 0;
    for (const l of lines[to]) {
      let key = 0;
      for (const j of l) key = key * 3 + (b[j] === t ? 1 : b[j] === 0 ? 0 : 2);
      const k = lineType(key);
      if (k === 7) return WIN;
      if (k === 5) fours++;
      if (k === 4) threes++;
      score += weight[k];
    }
    if (fours > 1) score += 130000;
    else if (fours && threes) score += 45000;
    else if (threes > 1) score += 15500;
    return score;
  }
  function fiveList(s) {
    const list = [],
      mid = (n - 1) / 2;
    for (const to of points) {
      if (s.b[to]) continue;
      const a = shape(s.b, to, s.t),
        d = shape(s.b, to, -s.t);
      const center =
        n - Math.abs((to % n) - mid) - Math.abs(Math.floor(to / n) - mid);
      const rank =
        a === WIN ? 3 * WIN : d === WIN ? 2 * WIN + a : a + d * 0.86 + center;
      list.push({ to, a, d, rank });
    }
    return list.sort((a, b) => b.rank - a.rank);
  }
  function fiveNote(m) {
    return m.a === WIN
      ? "连成五子"
      : m.d === WIN
        ? "封堵对方五连"
        : m.a >= 130000
          ? "形成双杀"
          : m.a >= 45000
            ? "四三威胁"
            : m.a >= 15500
              ? "形成双三"
              : m.d >= 15500
                ? "阻断复合威胁"
                : m.a >= 6800
                  ? "冲四先手"
                  : m.d >= 6800
                    ? "限制对方成四"
                    : m.a >= 1800
                      ? "形成活三"
                      : m.d >= 1800
                        ? "阻断活三"
                        : "扩展连线空间";
  }

  function goList(s) {
    const map = chains(s.b),
      list = [],
      occupied = points.filter((i) => s.b[i]);
    const star = n === 19 ? 3 : 2;
    for (const to of points) {
      if (s.b[to]) continue;
      const m = inspectGo(s, map, to);
      if (!m) continue;
      const x = to % n,
        y = Math.floor(to / n),
        dx = Math.min(x, n - 1 - x),
        dy = Math.min(y, n - 1 - y);
      const edge = Math.min(dx, dy);
      let save = 0,
        attack = 0,
        connect = 0,
        stones = 1,
        weak = 0;
      for (const g of m.friends) {
        stones += g.stones.length;
        if (g.libs.length === 1 && m.air > 1) save += g.stones.length;
        if (g.libs.length === 2 && m.air > 2) weak += g.stones.length;
      }
      for (const g of m.foes)
        if (g.libs.length === 2) attack += g.stones.length;
      if (m.friends.length > 1 && m.air > 2)
        connect = 95 * (m.friends.length - 1);
      const captured = m.taken.length;
      const self = m.air === 1 && !captured;
      const eye = around[to].every((j) => s.b[j] === s.t) && !save;
      let near = 99,
        mine = 0,
        theirs = 0;
      for (const j of occupied) {
        const r = (x - (j % n)) ** 2 + (y - Math.floor(j / n)) ** 2;
        if (r < near) near = r;
        if (r <= 10) {
          if (s.b[j] === s.t) mine++;
          else theirs++;
        }
      }
      const open = 105 - 14 * (Math.abs(dx - star) + Math.abs(dy - star));
      const space = near >= 9 ? Math.max(10, open) + Math.min(near, 25) : 0;
      const local = Math.min(mine, theirs, 3) * 17 + (theirs && mine ? 24 : 0);
      const gain =
        1050 * captured +
        670 * save +
        245 * attack +
        68 * weak +
        connect +
        space +
        local +
        m.air * 4 -
        (edge === 0 ? 85 : edge === 1 ? 35 : 0) -
        (self ? 850 * stones : 0) -
        (eye ? 1600 : 0) -
        (!theirs && mine >= 4 && !weak ? 100 : 0);
      list.push({
        ...m,
        rank: gain,
        note: captured
          ? `提取 ${captured} 子`
          : save
            ? `救回 ${save} 子`
            : attack
              ? "打吃对方棋块"
              : weak
                ? "补强薄弱棋块"
                : connect
                  ? "连接己方棋块"
                  : space
                    ? "抢占开阔大场"
                    : "争夺局部要点",
      });
    }
    const pass = { to: -1, rank: 0, note: "停着" };
    if (s.passes === 1) {
      const d = margin(s) * s.t;
      pass.rank = d > 0 ? WIN : d < 0 ? -WIN : 0;
      pass.note = "连续停着，按盘面结算";
    }
    list.push(pass);
    return list.sort((a, b) => b.rank - a.rank);
  }

  function analyze(s, ms = 180) {
    if (end(s)) return [];
    const deadline = now() + Math.max(0, Number.isFinite(ms) ? ms : 180);
    function check() {
      if (now() >= deadline) throw timeout;
    }
    const generate = go ? goList : fiveList;
    // Search only plausible replies. A compulsory block extends the line even
    // at the nominal horizon, to avoid overlooking a forcing sequence of fours.
    function search(pos, depth, alpha, beta, ply) {
      check();
      const list = generate(pos),
        first = list[0];
      if (!first) return { value: 0, pv: [] };
      if (!go && first.a === WIN)
        return { value: WIN - ply, pv: [{ to: first.to }] };
      const forced = !go && first.d === WIN;
      if (depth <= 0 && (!forced || ply >= 10)) {
        if (go) return { value: first.rank, pv: [{ to: first.to }] };
        const best = Math.max(...list.map((m) => m.a)),
          danger = Math.max(...list.map((m) => m.d));
        return {
          value: best >= 130000 ? WIN - ply - 2 : best - danger * 0.46,
          pv: [{ to: first.to }],
        };
      }
      let value = -Infinity,
        pv = [];
      const width = forced ? 1 : go ? 5 : depth >= 3 ? 6 : 8;
      for (const m of list.slice(0, width)) {
        const result = branch(pos, m, depth, alpha, beta, ply);
        if (result.value > value) {
          value = result.value;
          pv = result.pv;
        }
        alpha = Math.max(alpha, value);
        if (alpha >= beta) break;
      }
      return { value, pv };
    }
    function branch(pos, m, depth, alpha, beta, ply) {
      const pv = [{ to: m.to }];
      if (!go && m.a === WIN) return { value: WIN - ply, pv };
      if (go && m.to === -1 && pos.passes) return { value: m.rank, pv };
      const reward = go ? m.rank : 0,
        discount = go ? 0.76 : 1;
      // Read the defence to a double three before evaluating its potential.
      const extend =
        !go && depth === 1 && ply < 4 && m.a >= 15500 && m.a < 45000;
      const child = search(
        place(pos, m),
        extend ? 1 : depth - 1,
        (reward - beta) / discount,
        (reward - alpha) / discount,
        ply + 1,
      );
      return {
        value: reward - discount * child.value,
        pv: pv.concat(child.pv),
      };
    }
    const root = generate(s).slice(0, go ? 12 : 16);
    const output = (m, score, pv) => ({
      to: m.to,
      score: Math.round(score),
      note: go ? m.note : fiveNote(m),
      pv,
    });
    let best = root.map((m) =>
      output(
        m,
        go ? m.rank : m.a === WIN ? WIN : m.d === WIN ? 200000 + m.a : m.rank,
        [{ to: m.to }],
      ),
    );
    if (!s.b.some(Boolean)) return best.slice(0, 3);
    try {
      for (let depth = 1; depth <= (go ? 5 : 8); depth++) {
        const round = [];
        for (const m of root) {
          check();
          const r = branch(s, m, depth, -Infinity, Infinity, 0);
          round.push(output(m, r.value, r.pv));
        }
        best = round.sort((a, b) => b.score - a.score);
        if (best[0].score >= WIN - 1) break;
      }
    } catch (e) {
      if (e !== timeout) throw e;
    }
    return best.slice(0, 3);
  }
  return { initial, play, moves, analyze, end };
}

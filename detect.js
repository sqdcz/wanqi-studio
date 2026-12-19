// Cell confidence is a heuristic review priority, not a calibrated probability.
// Only per-cell descriptors are retained during the call. No image is uploaded.
const clip = (v) => Math.min(1, Math.max(0, v));
const D = 16,
  N = D * D;
const variants = [
  ["", "帅帥", "仕", "相", "马馬傌", "车車俥", "兵", "炮砲"],
  ["", "将將", "士", "象", "马馬", "车車", "卒", "炮砲包"],
];
let alphabet;
function descriptor(points) {
  if (points.length < 10) return null;
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const [x, y] of points) {
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  if (r - l < 3 || b - t < 3) return null;
  const v = new Float32Array(N);
  for (const [x, y] of points) {
    const a = 1 + ((x - l) * (D - 3)) / (r - l),
      d = 1 + ((y - t) * (D - 3)) / (b - t),
      i = a | 0,
      j = d | 0,
      k = j * D + i,
      fx = a - i,
      fy = d - j;
    v[k] += (1 - fx) * (1 - fy);
    v[k + 1] += fx * (1 - fy);
    v[k + D] += (1 - fx) * fy;
    v[k + D + 1] += fx * fy;
  }
  let sum = 0;
  for (let i = 0; i < N; i++) {
    v[i] = Math.sqrt(v[i]);
    sum += v[i] * v[i];
  }
  const scale = 1 / Math.sqrt(sum);
  for (let i = 0; i < N; i++) v[i] *= scale;
  return v;
}
function rotated(v) {
  const r = new Float32Array(N);
  for (let i = 0; i < N; i++) r[(i % D) * D + D - 1 - ((i / D) | 0)] = v[i];
  return r;
}
function templates() {
  if (alphabet) return alphabet;
  const sets = [[], []];
  if (typeof document === "undefined" && typeof OffscreenCanvas === "undefined")
    return sets;
  const canvas =
    typeof document === "undefined"
      ? new OffscreenCanvas(64, 64)
      : document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) return sets;
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const face of [
    "KaiTi, STKaiti, serif",
    "SimSun, serif",
    "Microsoft YaHei, PingFang SC, sans-serif",
  ])
    for (const weight of [400, 700]) {
      c.font = `${weight} 45px ${face}`;
      for (const [side, chars] of variants.entries())
        for (let p = 1; p <= 7; p++)
          for (const ch of chars[p]) {
            c.clearRect(0, 0, 64, 64);
            c.fillText(ch, 32, 32);
            const im = c.getImageData(0, 0, 64, 64).data,
              points = [];
            for (let i = 0; i < 4096; i++)
              if (im[i * 4 + 3] > 100) points.push([i % 64, i >> 6]);
            const v = descriptor(points);
            if (v) sets[side].push({ p, v });
          }
    }
  return (alphabet = sets);
}
function identify(cell, i) {
  const t = cell.sign,
    v = cell.glyph;
  if (!v || !t) return { value: 0, quality: 0 };
  const x = i % 9,
    y = t > 0 ? 9 - Math.floor(i / 9) : Math.floor(i / 9);
  const legal = [
    false,
    x >= 3 && x <= 5 && y <= 2,
    x >= 3 && x <= 5 && y <= 2 && (x + y) % 2 === 1,
    y <= 4 && y % 2 === 0 && x % 2 === 0 && (x + y) % 4 === 2,
    true,
    true,
    y >= 3 && (y >= 5 || x % 2 === 0),
    true,
  ];
  const scores = Array(8).fill(0);
  let q = v;
  for (let angle = 0; angle < 4; angle++) {
    for (const { p, v: ref } of templates()[+(t < 0)]) {
      if (!legal[p]) continue;
      let m = 0;
      for (let k = 0; k < N; k++) m += q[k] * ref[k];
      scores[p] = Math.max(scores[p], m - (angle % 2 ? 0.02 : 0));
    }
    q = rotated(q);
  }
  const rank = [1, 2, 3, 4, 5, 6, 7].sort((a, b) => scores[b] - scores[a]),
    best = scores[rank[0]],
    gap = best - scores[rank[1]];
  return {
    value: best > 0.56 ? rank[0] * t : 0,
    quality: clip((best - 0.63) * 2.35) * 0.62 + clip(gap * 9) * 0.35,
  };
}
// XQ: reject isolated grid strokes, retain ink within the inner disk. Use
// local contrast to suppress wood grain, and chroma relative to the disk.
function readCell(image, cols, size, index, xq) {
  const x0 = (index % cols) * size,
    y0 = Math.floor(index / cols) * size,
    { data, width } = image;
  const stride = Math.max(1, Math.floor(size / 60));
  const hist = new Uint16Array(256);
  let count = 0,
    part = 0,
    rr = 0,
    gg = 0,
    bb = 0;
  for (let y = 0; y < size; y += stride)
    for (let x = 0; x < size; x += stride) {
      const u = (x + 0.5) / size - 0.5,
        v = (y + 0.5) / size - 0.5,
        r = u * u + v * v;
      const j = 4 * ((y0 + y) * width + x0 + x);
      if (data[j + 3] < 128) continue;
      if (xq ? r < 0.097 : Math.max(Math.abs(u), Math.abs(v)) < 0.38) {
        const l = ((data[j] * 3 + data[j + 1] * 6 + data[j + 2]) / 10) | 0;
        hist[l]++;
        count++;
      } else if (!xq && Math.max(Math.abs(u), Math.abs(v)) < 0.46) {
        rr += data[j];
        gg += data[j + 1];
        bb += data[j + 2];
        part++;
      }
    }
  const blank = { occ: 0.5, sign: 0, reliable: 0 };
  if (count < 0.16 * (size / stride) ** 2 || (!xq && part === 0)) return blank;
  let sum = 0,
    bg = 0;
  while (bg < 255 && (sum += hist[bg]) < count * 0.8) bg++;
  if (xq && bg < 32) return blank;
  rr /= part || 1;
  gg /= part || 1;
  bb /= part || 1;
  const points = [];
  let red = 0,
    dark = 0,
    light = 0,
    off = 0,
    center = 0;
  const cutoff = Math.max(26, bg * 0.25);
  // A bare cannon/pawn mark has four small right angles but also a straight
  // grid stroke through the disk. Reject that stroke even at the board edge.
  if (xq) {
    let straight = 0;
    for (let axis = 0; axis < 2; axis++)
      for (let d = -2; d <= 2; d++) {
        let hits = 0,
          total = 0;
        for (let a = Math.ceil(size * 0.21); a < size * 0.79; a++) {
          const mid = Math.floor(size * 0.5) + d,
            idx = 4 * ((y0 + (axis ? a : mid)) * width + x0 + (axis ? mid : a));
          if (data[idx + 3] < 128) continue;
          total++;
          if (
            bg - (data[idx] * 3 + data[idx + 1] * 6 + data[idx + 2]) / 10 >
            cutoff * 0.78
          )
            hits++;
        }
        if (total > size * 0.45) straight = Math.max(straight, hits / total);
      }
    if (straight > 0.965) return { occ: 0.02, sign: 0, reliable: 0.9 };
  }
  for (let y = 0; y < size; y += stride)
    for (let x = 0; x < size; x += stride) {
      const u = (x + 0.5) / size - 0.5,
        v = (y + 0.5) / size - 0.5,
        ax = Math.abs(u),
        ay = Math.abs(v);
      if (xq ? u * u + v * v > 0.093 : Math.max(ax, ay) > 0.38) continue;
      const j = 4 * ((y0 + y) * width + x0 + x);
      if (data[j + 3] < 128) continue;
      const r = data[j],
        g = data[j + 1],
        b = data[j + 2],
        l = (3 * r + 6 * g + b) / 10;
      if (xq) {
        const crimson = r > 65 && r > g * 1.54 && r > b * 1.34 && r - g > 42;
        if (bg - l < cutoff && !crimson) continue;
        if (crimson) red++;
        if (ax > 0.045 && ay > 0.045 && Math.abs(ax - ay) > 0.032) off++;
        if (u * u + v * v < 0.047) center++;
        points.push([x, y]);
      } else {
        const delta = (r - rr) * 0.3 + (g - gg) * 0.6 + (b - bb) * 0.1;
        if (
          Math.abs(delta) > 26 ||
          Math.abs(r - rr) + Math.abs(g - gg) + Math.abs(b - bb) > 109
        ) {
          if (delta > 0) light++;
          else dark++;
        }
      }
    }
  if (!xq) {
    const occ = clip(((light + dark) / count - 0.028) / 0.155);
    return {
      occ,
      sign: light >= dark ? 1 : -1,
      reliable: clip(Math.abs(light - dark) / (0.17 * count)),
    };
  }
  const amount = points.length / count;
  const occ = Math.min(
    clip((amount - 0.056) / 0.107),
    clip((off / count - 0.009) / 0.042),
    clip((center / count - 0.012) / 0.044),
  );
  const ratio = red / (points.length || 1);
  return {
    occ,
    sign: ratio > 0.37 ? 1 : -1,
    reliable: clip(Math.abs(ratio - 0.37) * 3),
    glyph: occ > 0.32 ? descriptor(points) : null,
  };
}
function compare(cells, board, xq) {
  let loss = 0;
  for (let i = 0; i < board.length; i++) {
    const v = board[i],
      c = cells[i];
    loss += v ? 1 - c.occ : c.occ;
    if (v && v * c.sign < 0) loss += c.occ * c.reliable * (xq ? 1 : 0.66);
    if (xq && v && c.value && v !== c.value) loss += c.quality * 0.28;
  }
  return loss;
}
function inferred(cells, state, game, xq) {
  const origin = compare(cells, state.b, xq),
    rank = [{ b: state.b, move: null, loss: origin }];
  if (origin < 14) {
    for (const move of game.moves(state)) {
      const s = game.play(state, move);
      if (!s) continue;
      rank.push({ b: s.b, move, loss: compare(cells, s.b, xq) });
    }
  }
  rank.sort((a, b) => a.loss - b.loss);
  const best = rank[0],
    margin = (rank[1]?.loss ?? Infinity) - best.loss;
  if (
    best.loss >
    Math.max(2.5, state.b.filter(Boolean).length * (xq ? 0.23 : 0.32))
  )
    return null;
  // A best-scoring move is not enough if another square clearly contradicts
  // its resulting board (e.g. a skipped turn or a hand still in the frame).
  if (cells.some((c, i) => (best.b[i] ? c.occ < 0.24 : c.occ > 0.78)))
    return null;
  if (best.move) {
    const { from, to } = best.move;
    if (
      margin < 0.32 ||
      cells[from].occ > 0.34 ||
      cells[to].occ < 0.61 ||
      origin - best.loss < 1.23
    )
      return null;
    if (
      state.b[to] &&
      (cells[to].sign !== state.t || cells[to].reliable < 0.44)
    )
      return null;
  } else if (margin < 0.28) return null;
  return best;
}
export function recognize({ image, cols, rows, size, kind, state, game }) {
  const xq = kind === "xiangqi";
  if (
    !["xiangqi", "chess"].includes(kind) ||
    image.width !== size * cols ||
    image.height !== size * rows ||
    state.b.length !== cols * rows
  )
    throw Error("实景棋盘尺寸不符");
  const cells = Array.from({ length: cols * rows }, (_, i) =>
    readCell(image, cols, size, i, xq),
  );
  if (xq) cells.forEach((c, i) => Object.assign(c, identify(c, i)));
  const match = inferred(cells, state, game, xq);
  const move = match?.move || null;
  let b, confidence, description;
  if (match) {
    b = Array.from(match.b);
    confidence = cells.map((c, i) =>
      !b[i]
        ? 1 - c.occ
        : Math.min(
            0.91,
            xq && c.value && c.value !== b[i] ? 0.45 : 1,
            c.occ * (c.sign * b[i] < 0 ? 0.52 : 0.84) +
              (c.value === b[i] ? c.quality * 0.1 : 0),
          ),
    );
    const standard = game.initial().b.every((v, i) => v === b[i]);
    description = move
      ? "按已有局面推断出一步合法走法"
      : standard
        ? "按标准开局位置标定，请确认棋子朝向"
        : "已匹配原有局面的占位";
    if (!xq) description += "，棋子身份沿用原局";
  } else if (xq && cells.some((c) => c.occ > 0.64 && c.value)) {
    b = cells.map((c, i) => (c.occ < 0.4 ? 0 : c.value || state.b[i] || 0));
    confidence = cells.map((c, i) =>
      c.occ < 0.4 ? 1 - c.occ : Math.min(c.occ, c.quality || 0, c.reliable),
    );
    description = "按颜色及字形试读，异体字、角度和遮挡会影响结果";
  } else {
    b = Array.from(state.b);
    confidence = b.map(() => 0.1);
    description = xq
      ? "未能确认字形，保留原局"
      : "无法从原局推断单步，保留原局。立体棋子需从标准开局逐步录入";
  }
  const low = confidence.filter((n) => n < 0.6).length;
  description += low ? `，${low} 格需核对` : "，请核对后确认";
  return { b, confidence, description, move, matched: !!match };
}

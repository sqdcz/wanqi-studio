// Compact two-family Hough transform on a reduced image. Work in centre coordinates
// until intersecting the fitted horizontal and vertical line families.
function peaks(g, w, h, transpose, tiles) {
  const W = transpose ? h : w,
    H = transpose ? w : h,
    stride = transpose ? 1 : w,
    step = transpose ? w : 1;
  const X = [],
    Y = [],
    V = [];
  for (let y = 2; y < H - 2; y++)
    for (let x = 2; x < W - 2; x++) {
      const j = y * stride + x * step;
      const p = Math.abs(g[j - step] - g[j + step]);
      if (p < 17 || p < Math.abs(g[j - stride] - g[j + stride]) * 1.1) continue;
      if (
        p < Math.abs(g[j] - g[j + 2 * step]) ||
        p <= Math.abs(g[j] - g[j - 2 * step])
      )
        continue;
      X.push(x);
      Y.push(y - H / 2);
      V.push(Math.min(1, p / 55));
    }
  if (X.length < 1.5 * H || X.length > 0.19 * w * h) return [];
  const bins = new Float32Array(W + 2),
    potential = [];
  const steps = Math.ceil((0.46 * H) / 1.6);
  for (let a = -steps; a <= steps; a++) {
    const slope = (a * 0.46) / steps;
    bins.fill(0);
    for (let i = 0; i < X.length; i++) {
      const k = Math.round(X[i] - Y[i] * slope);
      if (k > 0 && k < W) bins[k] += V[i];
    }
    for (let k = 2; k < W - 2; k++) {
      const v = bins[k] + 0.7 * (bins[k - 1] + bins[k + 1]);
      if (v >= H * 0.11 && bins[k] >= bins[k - 1] && bins[k] > bins[k + 1])
        potential.push({ p: k, s: slope, v });
    }
  }
  const best = [];
  potential.sort((a, b) => b.v - a.v);
  for (const line of potential) {
    if (best.some((f) => Math.abs(f.p - line.p) < Math.max(4, W / 95)))
      continue;
    if (best.length && line.v < best[0].v * 0.35) break;
    // Refine each line on dark ridges, or on edges for a chequered board.
    let A = 0,
      B = 0,
      C = 0,
      D = 0,
      E = 0;
    for (let y = 3; y < H - 3; y++) {
      const t = y - H / 2,
        x0 = Math.round(line.p + t * line.s);
      let weight = 0,
        xx = 0;
      for (let x = Math.max(3, x0 - 4); x <= Math.min(W - 4, x0 + 4); x++) {
        const j = y * stride + x * step;
        const q = tiles
          ? Math.abs(g[j - step] - g[j + step])
          : Math.min(g[j - 3 * step], g[j + 3 * step]) - g[j];
        if (q > 13) {
          weight += q;
          xx += x * q;
        }
      }
      if (weight) {
        A++;
        B += t;
        C += t * t;
        D += xx / weight;
        E += (t * xx) / weight;
      }
    }
    if (A > H * 0.14) {
      const s = (A * E - B * D) / (A * C - B * B),
        p = (D - B * s) / A;
      if (Math.abs(s - line.s) < 0.04) {
        line.s = s;
        line.p = p;
      }
    }
    if (best.some((f) => Math.abs(f.p - line.p) < Math.max(5, W / 80)))
      continue;
    best.push(line);
    if (best.length === 32) break;
  }
  return best.sort((a, b) => a.p - b.p);
}
function fit(lines, N, span) {
  if (lines.length < Math.ceil(N * 0.55)) return null;
  let best = null;
  const maxV = Math.max(...lines.map((l) => l.v));
  for (let i = 0; i < lines.length; i++)
    for (let j = i + Math.ceil(N * 0.55) - 1; j < lines.length; j++) {
      const a = lines[i],
        b = lines[j],
        L = b.p - a.p;
      if (L < span * 0.32 || Math.abs(a.s - b.s) > 0.43) continue;
      for (let left = 0; left <= 1; left++)
        for (let right = 0; right <= 1; right++) {
          const n = N - 1 - left - right,
            step = L / n;
          if (step < 6 || j - i < n * 0.65) continue;
          for (let curve = -10; curve <= 10; curve++) {
            const k = curve * 0.026;
            const expected = (r) => a.p + (L * r * (1 + k)) / (1 + k * r);
            const hits = [];
            let sum = 0,
              l = i;
            for (let m = 0; m <= n; m++) {
              const t = m / n,
                x = expected(t);
              while (
                l < j &&
                Math.abs(lines[l + 1].p - x) < Math.abs(lines[l].p - x)
              )
                l++;
              const f = lines[l],
                err = Math.abs(f.p - x) / step,
                ds = Math.abs(f.s - (a.s + ((b.s - a.s) * (x - a.p)) / L));
              if (err < 0.155 && ds < 0.055) {
                hits.push(f);
                sum += 0.69 + 0.31 * Math.sqrt(f.v / maxV) - err - ds * 2;
              }
            }
            if (hits.length < Math.ceil(N * 0.72) || sum <= 0) continue;
            const quality =
              (sum - 0.38 * (j - i + 1 - hits.length) - 0.15 * (left + right)) /
              N;
            if (best && best.quality >= quality) continue;
            // Slopes in one vanishing family change linearly with the centre intercept.
            let xx = 0,
              yy = 0,
              xy = 0,
              x2 = 0;
            for (const f of hits) {
              xx += f.p;
              yy += f.s;
              xy += f.p * f.s;
              x2 += f.p * f.p;
            }
            const m = hits.length,
              ds = (xy - (xx * yy) / m) / (x2 - (xx * xx) / m);
            function edge(r) {
              const p = expected(r);
              return { p, s: yy / m + (p - xx / m) * ds };
            }
            best = {
              quality,
              edges: [edge(-left / n), edge(1 + right / n)],
              hits: m,
            };
          }
        }
    }
  return best;
}
export function locate({ width: w, height: h, data }, kind, cols, rows) {
  const tiles = kind === "chess" || kind === "reversi";
  const g = new Uint8Array(w * h);
  let contrast = 0;
  for (let j = 0; j < g.length; j++) {
    const i = j * 4;
    g[j] = (3 * data[i] + 6 * data[i + 1] + data[i + 2]) / 10;
    if (j > w && Math.abs(g[j] - g[j - w]) > 24) contrast++;
  }
  if (contrast < 1.2 * w) return null;
  const v = peaks(g, w, h, false, tiles),
    u = peaks(g, w, h, true, tiles);
  const wanted = [cols + Number(tiles), rows + Number(tiles)];
  const options = [wanted, [9, 10], [9, 9], [13, 13], [15, 15], [19, 19]],
    xs = {},
    ys = {};
  let best = null;
  for (const [nx, ny] of options) {
    const x = (xs[nx] ??= fit(v, nx, w)),
      y = (ys[ny] ??= fit(u, ny, h));
    if (!x || !y || Math.min(x.quality, y.quality) < 0.52) continue;
    const intersect = (i, j) => {
      const a = x.edges[i],
        b = y.edges[j],
        p = a.p - (a.s * h) / 2,
        q = b.p - (b.s * w) / 2;
      return {
        x: (p + a.s * q) / (1 - a.s * b.s) + 0.5,
        y: (q + b.s * p) / (1 - a.s * b.s) + 0.5,
      };
    };
    const points = [
      intersect(0, 0),
      intersect(1, 0),
      intersect(1, 1),
      intersect(0, 1),
    ];
    if (points.some((p) => p.x < -1 || p.y < -1 || p.x > w + 1 || p.y > h + 1))
      continue;
    const len = points.map((p, i) =>
      Math.hypot(p.x - points[(i + 1) % 4].x, p.y - points[(i + 1) % 4].y),
    );
    const aspect =
      (((len[0] + len[2]) / (len[1] + len[3])) * (ny - 1)) / (nx - 1);
    if (
      aspect < 0.58 ||
      aspect > 1.65 ||
      Math.min(...len) < Math.max(...len) * 0.47
    )
      continue;
    const matches = nx === wanted[0] && ny === wanted[1];
    const score = (x.quality + y.quality) / 2,
      rank =
        score +
        (0.25 * (x.hits + y.hits)) / (v.length + u.length) +
        (matches ? 0.025 : 0);
    const label =
      nx !== ny
        ? "中国象棋"
        : nx === 9
          ? "9 路围棋或 8 × 8 方格棋"
          : nx === 15
            ? "五子棋或连珠"
            : `${nx} 路围棋`;
    if (!best || rank > best.rank)
      best = { points, matches, score, rank, label, nx, ny };
  }
  return best;
}

const cache = new Map();
const t = performance.now();
let acc = 13;
for (let i = 0; i < 180000; i++) acc = Math.imul(acc ^ i, 2654435761);
export const metrics = {
  probe: performance.now() - t,
  signature: acc,
  cores: navigator.hardwareConcurrency || 0,
  ram: navigator.deviceMemory || 0,
  elapsed: 0,
  source: "",
  cached: false,
  requested: 0,
  hits: 0,
};
export function capacity(pref) {
  if (["eco", "normal", "boost"].includes(pref)) return pref;
  const { cores, ram, probe } = metrics;
  return (cores && cores <= 3) ||
    (ram && ram <= 2) ||
    probe > 18 ||
    navigator.connection?.saveData
    ? "eco"
    : cores >= 8 && ram >= 8
      ? "boost"
      : "normal";
}
export function budget(settings) {
  const p = capacity(settings.power);
  return Math.min(+settings.ms, p === "eco" ? 450 : 8000);
}
export function cacheKey(kind, cols, s, ms, mode, history) {
  return JSON.stringify([
    kind,
    cols,
    s.b,
    s.t,
    s.castle,
    s.ep,
    s.ko,
    s.komi,
    s.passes,
    s.half,
    ms,
    mode,
    kind === "go" ? history.map((m) => m.to) : s.history?.slice(-8),
  ]);
}
export function cached(key) {
  const hit = cache.get(key);
  if (hit) {
    metrics.hits++;
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}
export function remember(key, source, lines) {
  if (!lines.length) return;
  cache.set(key, { source, lines });
  while (cache.size > 28) cache.delete(cache.keys().next().value);
}
export function performanceInfo(power) {
  const p = capacity(power);
  return `<div class="meter"><strong>${{ eco: "省电", normal: "均衡", boost: "性能" }[p]} · ${metrics.cores || "未知"} 逻辑核${metrics.ram ? " · 约 " + metrics.ram + " GB" : ""}</strong><span>启动运算 ${metrics.probe.toFixed(1)} ms · 复用局面 ${metrics.hits} 次</span><span>${metrics.requested ? `上次分析 ${metrics.elapsed} ms${metrics.cached ? "（缓存）" : ""} · 预算 ${metrics.requested} ms` : "完成一次分析后显示耗时"}</span></div>`;
}
export function selectAI(lines, pref, stats) {
  const strength =
    pref === "adaptive"
      ? stats.total < 3
        ? "standard"
        : stats.wins / stats.total > 0.65
          ? "hard"
          : stats.wins / stats.total < 0.35
            ? "easy"
            : "standard"
      : pref;
  const r = Math.random(),
    offset =
      strength === "easy"
        ? r < 0.42
          ? 2
          : r < 0.8
            ? 1
            : 0
        : strength === "standard" && r < 0.27
          ? 1
          : 0;
  return lines[Math.min(offset, lines.length - 1)];
}

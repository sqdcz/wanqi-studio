import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: 4937, hmr: false, watch: null },
  configFile: false,
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0] + "detect.js");
  const tests = await page.evaluate(async () => {
    const { recognize } = await import("/detect.js"),
      { chessGame } = await import("/chess.js"),
      { draw, piece } = await import("/board.js");
    const tests = [];
    for (const kind of ["chess", "xiangqi"]) {
      const xq = kind === "xiangqi",
        game = chessGame(kind),
        cols = xq ? 9 : 8,
        rows = xq ? 10 : 8,
        size = 72,
        canvas = document.createElement("canvas"),
        c = canvas.getContext("2d", { willReadFrequently: true }),
        raw = document.createElement("canvas");
      canvas.width = cols * size;
      canvas.height = rows * size;
      function run(label, state, expected, style) {
        c.clearRect(0, 0, canvas.width, canvas.height);
        const b = expected.b;
        if (!style) {
          draw(raw, { kind, cols, rows, b, editing: true });
          const margin = xq ? 0.89 : 0.86,
            unit = raw.width / (cols - 1 + margin * 2),
            start = (margin - 0.5) * unit;
          c.drawImage(
            raw,
            start,
            start,
            cols * unit,
            rows * unit,
            0,
            0,
            canvas.width,
            canvas.height,
          );
        } else if (style !== "blank") {
          for (let i = 0; i < b.length; i++) {
            const x = i % cols,
              y = (i / cols) | 0,
              v = b[i];
            c.save();
            c.translate(x * size + 36, y * size + 36);
            c.fillStyle = xq ? "#dba561" : (x + y) % 2 ? "#855936" : "#f2d7a1";
            c.fillRect(-36, -36, 72, 72);
            if (xq) {
              c.fillStyle = "#563813";
              c.fillRect(-1, -36, 2, 72);
              c.fillRect(-36, -1, 72, 2);
            }
            if (v) {
              c.fillStyle = xq ? "#ffe7ab" : v > 0 ? "white" : "#23201f";
              c.beginPath();
              c.arc(0, 0, xq ? 30 : 20, 0, 7);
              c.fill();
              c.lineWidth = 2;
              c.strokeStyle = xq ? "#7f4b1a" : "#583615";
              c.stroke();
              if (xq) {
                c.fillStyle = v > 0 ? "#b61004" : "#1c1517";
                c.font = "bold 36px Microsoft YaHei";
                c.textAlign = "center";
                c.textBaseline = "middle";
                if (v < 0) c.rotate(Math.PI);
                c.fillText(piece(kind, v), 0, 0);
              }
            }
            c.restore();
          }
        }
        const image = c.getImageData(0, 0, canvas.width, canvas.height);
        const start = performance.now(),
          out = recognize({ image, cols, rows, size, kind, state, game });
        const bad = b.flatMap((v, i) =>
          v !== out.b[i] ? [`${i}(${v}/${out.b[i]})`] : [],
        );
        tests.push({
          kind,
          label,
          bad: bad.join(","),
          desc: out.description,
          matched: out.matched,
          move: out.move,
          ms: Math.round(performance.now() - start),
          conf: out.confidence.every((n) => n >= 0 && n <= 1),
        });
      }
      const s = game.initial(),
        a = game.play(s, xq ? { from: 64, to: 67 } : { from: 52, to: 36 });
      for (const style of ["", "disc"]) {
        run("start" + style, s, s, style);
        run("move" + style, s, a, style);
        run(
          "reply" + style,
          a,
          game.play(a, xq ? { from: 1, to: 20 } : { from: 12, to: 28 }),
          style,
        );
      }
      if (xq) {
        let q = game.initial();
        q.b.fill(0);
        for (const i of [0, 1, 2, 3, 4, 19, 27, 54, 70, 85, 86, 87, 88, 89])
          q.b[i] = s.b[i];
        run("OCR", s, q, "disc");
        run("OCR-screen", s, q, "");
        run("capture", s, game.play(s, { from: 64, to: 1 }), "disc");
      } else {
        const q = game.play(a, { from: 11, to: 27 });
        run("capture", q, game.play(q, { from: 36, to: 27 }), "disc");
        const start = game.initial();
        let turn = start;
        for (const [from, to] of [
          [52, 36],
          [12, 28],
          [62, 45],
          [1, 18],
          [61, 34],
          [6, 21],
        ])
          turn = game.play(turn, { from, to });
        run("castle", turn, game.play(turn, { from: 60, to: 62 }), "disc");
        const multi = game.play(a, { from: 12, to: 28 });
        run("reject-multi", s, multi, "disc");
      }
      run("blank", s, s, "blank");
    }
    return tests;
  });
  console.table(tests.map((t) => ({ ...t, move: JSON.stringify(t.move) })));
  for (const t of tests) {
    assert.ok(t.conf);
    if (t.label === "blank" || t.label === "reject-multi") {
      assert.equal(t.matched, false);
      assert.equal(t.move, null);
    } else if (t.label.startsWith("OCR")) {
      assert.equal(t.bad, "");
    } else {
      assert.equal(t.bad, "");
      assert.equal(t.matched, true);
    }
  }
} finally {
  await browser.close();
  await server.close();
}

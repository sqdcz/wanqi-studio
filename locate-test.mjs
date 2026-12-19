import assert from "node:assert/strict";
import { locate } from "./locate.js";
const w = 460,
  h = 400;
function board(nx, ny, k) {
  const data = new Uint8ClampedArray(w * h * 4);
  data.fill(208);
  const xy = (x, y) => {
    const z = 1 + k * (0.1 * y + 0.03 * x);
    return [60 + (320 * x - 22 * k * y) / z, 25 + (315 * y + 17 * k * x) / z];
  };
  const line = (a, b) => {
    for (let i = 0; i <= 500; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / 500,
        y = a[1] + ((b[1] - a[1]) * i) / 500;
      for (let r = 0; r < 2; r++)
        for (let s = 0; s < 2; s++) {
          const j = (Math.floor(x) + r + (Math.floor(y) + s) * w) * 4;
          data.fill(57, j, j + 3);
        }
    }
  };
  for (let x = 0; x < nx; x++) line(xy(x / (nx - 1), 0), xy(x / (nx - 1), 1));
  for (let y = 0; y < ny; y++) line(xy(0, y / (ny - 1)), xy(1, y / (ny - 1)));
  return [
    { data, width: w, height: h },
    [xy(0, 0), xy(1, 0), xy(1, 1), xy(0, 1)],
  ];
}
for (let [x, y] of [
  [9, 9],
  [9, 10],
  [13, 13],
  [15, 15],
  [19, 19],
])
  for (let k of [0, 1, -1]) {
    const [im, real] = board(x, y, k),
      t = performance.now();
    const a = locate(im, "go", x, y);
    assert.ok(a?.matches, `${x} ${y} ${k} ${a?.label}`);
    const err = Math.max(
      ...a.points.map(({ x, y }, i) =>
        Math.hypot(x - real[i][0], y - real[i][1]),
      ),
    );
    console.log(
      x,
      y,
      k,
      "max err",
      err.toFixed(1),
      "ms",
      Math.round(performance.now() - t),
    );
    assert.ok(err < 6);
  }
assert.equal(locate(board(19, 19, 1)[0], "gomoku", 15, 15)?.label, "19 路围棋");
assert.equal(
  locate(
    { data: new Uint8Array(w * h * 4), width: w, height: h },
    "gomoku",
    15,
    15,
  ),
  null,
);

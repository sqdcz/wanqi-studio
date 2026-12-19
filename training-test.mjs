import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({
  server: { host: "127.0.0.1", port: 5693 },
  configFile: false,
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 760 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => console.log(e));
  await p.route("**/training-check", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<link rel="stylesheet" href="./style.css">',
    }),
  );
  await p.goto(server.resolvedUrls.local[0] + "training-check");
  console.log(
    await p.evaluate(async () => {
      const api = (window.train = await import("./training.js"));
      const kinds = ["gomoku", "go", "xiangqi", "chess", "reversi"];
      for (let i = 0; i < 140; i++)
        for (const k of kinds) {
          const p = api.puzzle(k, 20500 + i);
          if (!p.answers.length || p.g.end(p.s))
            throw Error(k + " bad on " + i);
        }
      api.openTraining({ mode: "daily" });
      return "700 puzzles validated";
    }),
  );
  for (let i = 0; i < 5; i++) {
    await p.locator(`[data-train="${i}"]`).click();
    await p.evaluate((i) => {
      const pr = window.train.puzzle(
        ["gomoku", "go", "xiangqi", "chess", "reversi"][i],
      );
      const m = pr.answers[0],
        cv = document.querySelector(".wqt canvas"),
        r = cv.getBoundingClientRect(),
        margin = i >= 3 ? 0.86 : 0.89;
      for (const j of [m.from, m.to])
        if (j != null)
          cv.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              clientX:
                r.x +
                (((j % pr.cols) + margin) * r.width) /
                  (pr.cols - 1 + margin * 2),
              clientY:
                r.y +
                ((Math.floor(j / pr.cols) + margin) * r.height) /
                  (pr.rows - 1 + margin * 2),
            }),
          );
    }, i);
    await p.locator(".wqt-correct").waitFor();
  }
  assert.equal(await p.evaluate(() => window.train.trainingStats().done), 5);
  await p.click("[data-train=close]");
  await p.evaluate(() =>
    window.train.openTraining({
      mode: "tournament",
      kind: "ttt",
      onSave: (d) => {
        window.saved = d;
      },
    }),
  );
  await p.click("[data-train=start]");
  await p.waitForTimeout(500);
  await p.click("[data-train=start]");
  await p.click("[data-train=start]");
  await p.locator("[data-train=save0]").waitFor();
  await p.click("[data-train=save0]");
  assert.ok((await p.evaluate(() => window.saved.moves.length)) >= 5);
  console.log("daily + pause/save/end passed");
} finally {
  await browser.close();
  await server.close();
}

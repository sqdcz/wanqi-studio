import { createServer } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const vite = await createServer({
  server: { host: "127.0.0.1", port: 0, hmr: false },
  appType: "custom",
  plugins: [
    {
      name: "review-shell",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url !== "/review-test") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div></div>',
          );
        });
      },
    },
  ],
});
await vite.listen();
const browser = await chromium.launch({ channel: "msedge" });
try {
  const p = await browser.newPage({
    viewport: { width: 350, height: 720 },
    isMobile: true,
  });
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await p.goto(vite.resolvedUrls.local[0] + "review-test");
  const show = async (mode = "review") =>
    p.evaluate(async (mode) => {
      const { openReview, mistakeStats } = await import("/review.js");
      const { game } = await import("/games.js");
      const g = game("gomoku", 15),
        s = g.initial();
      s.b[0] = s.b[1] = s.b[2] = s.b[3] = 1;
      s.b[40] = s.b[105] = s.b[175] = s.b[96] = -1;
      const m = { to: 200 },
        after = g.play(s, m);
      window.stats = mistakeStats;
      openReview({
        mode,
        kind: "gomoku",
        cols: 15,
        rows: 15,
        frames: [{ s }, { m, s: after }],
        onClose() {
          window.closedReview = true;
        },
        jump(i) {
          window.jumped = i;
        },
      });
    }, mode);
  const click = (s) => p.locator(`[data-rv=${s}]`).click();
  await show();
  await click("start");
  await p.getByText("分析完成").first().waitFor();
  assert.match(await p.locator(".rv-card").innerText(), /漏掉一步取胜/);
  await click("jump");
  assert.equal(await p.evaluate(() => window.jumped), 0);
  await show("mistakes");
  const cv = p.locator("canvas");
  let rect = await cv.boundingBox();
  await p.mouse.click(
    rect.x + (rect.width * 4.89) / 15.78,
    rect.y + (rect.height * 0.89) / 15.78,
  );
  assert.deepEqual(await p.evaluate(() => window.stats()), {
    total: 1,
    solved: 1,
  });
  await click("close");
  await show();
  await click("toggle");
  await click("start");
  await p.getByText("分析完成").first().waitFor();
  assert.match(await p.locator(".rv-card").innerText(), /漏掉一步取胜/);
  assert.equal(
    await p.locator("dialog").evaluate((el) => el.scrollWidth > el.clientWidth),
    false,
  );
  await click("close");
  console.log(
    "Review passed: light + Rapfi, jump to position, legal answer, persistent mastered count, narrow layout",
  );
} finally {
  await browser.close();
  await vite.close();
}

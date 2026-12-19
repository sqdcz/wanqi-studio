import { chromium } from "playwright-core";
import { startArena } from "./server/arena.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createServer } from "vite";
const dev = process.argv.includes("--dev")
  ? await createServer({
      server: { port: 4589, host: "127.0.0.1" },
      optimizeDeps: { noDiscovery: true },
    })
  : null;
if (dev) await dev.listen();
const dir = await mkdtemp(join(tmpdir(), "wanqi-test-")),
  arena = await startArena({
    port: 0,
    file: join(dir, "test.json"),
    origins: dev ? [new URL(dev.resolvedUrls.local[0]).origin] : [],
  }),
  b = await chromium.launch({ channel: "msedge" }),
  errors = [];
try {
  const make = async (n) => {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    p.setDefaultTimeout(9000);
    p.setDefaultNavigationTimeout(45000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => {
      let cloud = {};
      window.toy = {
        async setCloudStorage(d) {
          cloud = d;
        },
        async getCloudStorage() {
          return cloud;
        },
        async getRankList() {
          return [{ rank: 1, score: 1216, nickname: "测试昵称" }];
        },
        async submitScore(d) {
          window.submitted = d.score;
        },
      };
    });
    await p.goto(
      dev ? dev.resolvedUrls.local[0] : `http://127.0.0.1:${arena.port}/`,
    );
    if (await p.locator("[data-act=studio]:visible").count())
      await p.locator("[data-act=studio]:visible").first().click();
    await p.click("[data-act=arena]:visible");
    if (dev) await p.fill("#netUrl", `ws://127.0.0.1:${arena.port}/arena`);
    await p.fill("#netNick", n);
    return p;
  };
  let a = await make("一号"),
    c = await make("二号");
  const act = (p, s) => p.locator(`[data-net=${s}]`).click(),
    txt = (p, s) => p.getByText(s, { exact: false }).first().waitFor();
  await act(a, "quick");
  await txt(a, "正在匹配");
  await act(c, "quick");
  await txt(a, "轮到你了");
  await txt(c, "等待对方走棋");
  for (let i = 0; i < 9; i++) {
    let p = i % 2 ? c : a;
    await txt(p, "轮到你了");
    let r = await p.locator(".arena canvas").boundingBox();
    await p.mouse.click(
      r.x + (r.width * ((i >> 1) + 4.89)) / 15.78,
      r.y + (r.height * (7.89 + (i % 2))) / 15.78,
    );
    if (i === 3) {
      await txt(a, "轮到你了");
      if (!dev) await a.screenshot({ path: "match.png" });
    }
  }
  await txt(a, "保存并复盘");
  await txt(c, "保存并复盘");
  console.log("match end", await a.locator(".netstatus").innerText());
  await a.locator(".arena button").filter({ hasText: "提交" }).click();
  assert.equal(await a.evaluate(() => window.submitted), 1216);
  await act(a, "rank");
  await a.locator(".netstat").first().waitFor();
  assert.equal(await a.locator(".netstat").count(), 2);
  await act(a, "back");
  await act(a, "review");
  await txt(a, "第 9 手");
  await act(c, "leave");
  await a.click("[data-act=arena]:visible");
  await act(a, "create");
  await txt(a, "等待加入");
  let code = (await a.locator(".arena h2").innerText()).match(/\d{6}/)[0];
  await c.fill("#netCode", code);
  await act(c, "join");
  await txt(c, "等待对方走棋");
  const watchCode = (await c.locator("[data-net=share]").innerText())
    .split(" ")
    .at(-1);
  const observer = await make("观众");
  await observer.fill("#netCode", watchCode);
  await act(observer, "watch");
  await txt(observer, "观战席");
  assert.equal(await observer.locator("[data-net=resign]").count(), 0);
  await act(c, "resign");
  await act(c, "yesresign");
  await txt(a, "保存并复盘");
  await txt(observer, "保存并复盘");
  await act(c, "rematch");
  await txt(a, "对手邀你再战");
  await act(a, "rematch");
  await txt(c, "轮到你了");
  await txt(a, "等待对方走棋");
  await txt(observer, "第 2 局");
  await act(observer, "leave");
  await act(c, "resign");
  await act(c, "yesresign");
  await txt(a, "保存并复盘");
  await act(a, "leave");
  await act(a, "peaks");
  await txt(a, "测试昵称");
  await act(a, "back");
  await act(a, "exit");
  await a.click("[data-act=cloud]");
  await a.click("#cUpload");
  await txt(a, "已上传");
  await a.click("#cDownload");
  await txt(a, "已合并到本机");
  await a.click("#cClose");
  await a.click("[data-act=coach]");
  await a.locator("[data-coach]").first().waitFor();
  if (!dev) await a.screenshot({ path: "coach.png" });
  assert.deepEqual(errors, []);
  console.log(
    "browser pair, invite, board, Elo, review, mock cloud, rank, coach passed",
  );
} finally {
  await b.close();
  await arena.close();
  await dev?.close();
  if (dir.startsWith(join(tmpdir(), "wanqi-test-")))
    await rm(dir, { recursive: true, force: true });
}

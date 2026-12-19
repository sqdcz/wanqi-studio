import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({
    base: "/toy/wanqi-studio/",
    preview: { host: "127.0.0.1", port: 4393 },
  }),
  b = await chromium.launch({ channel: "msedge" });
const errors = [];
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    deviceScaleFactor: 1,
  });
  p.setDefaultTimeout(9000);
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(new URL(r.url()).pathname);
  });
  await p.addInitScript(() => {
    let data = {};
    window.toy = {
      async getCloudStorage() {
        return data;
      },
      async setCloudStorage(v) {
        data = v;
      },
    };
  });
  await p.goto(server.resolvedUrls.local[0] + "index.html");
  const hub = (a) => p.click(`[data-hub=${a}]`),
    act = (a) => p.locator(`[data-act="${a}"]:visible`).first().click(),
    esc = async () => {
      await p.keyboard.press("Escape");
      await p.waitForTimeout(200);
    };
  await p.waitForSelector(".scenery");
  await p.waitForTimeout(300);
  await p.screenshot({ path: "v3-home.png", fullPage: true });
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.screenshot({ path: "v3-wide.png", fullPage: true });
  await p.setViewportSize({ width: 360, height: 790 });
  for (const k of ["battle", "learn", "mine", "home"]) {
    await hub(k);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  for (const [a, s] of [
    ["daily", ".wqt"],
    ["tournament", ".wqt"],
    ["mistakes", ".wq-review"],
    ["review", ".wq-review"],
    ["quick", ".arena"],
  ]) {
    await hub(a);
    await p.waitForSelector(s);
    await esc();
    console.log("hub", a);
  }
  await hub("pick-ttt");
  await p.waitForSelector("#best:enabled");
  await act("best");
  await p.waitForSelector("#best:enabled");
  await act("home");
  await hub("mine");
  await hub("cloud");
  await p.check("#progressSync");
  await p.evaluate(() =>
    localStorage.setItem(
      "wanqi.training.v3",
      JSON.stringify({ days: { 20123: ["go"] }, count: 1 }),
    ),
  );
  await p.click("#cUpload");
  await p.getByText(/已上传/).waitFor();
  await p.evaluate(() => localStorage.removeItem("wanqi.training.v3"));
  await p.click("#cDownload");
  await p.getByText(/已合并到本机/).waitFor();
  assert.equal(
    await p.evaluate(
      () => JSON.parse(localStorage.getItem("wanqi.training.v3")).count,
    ),
    1,
  );
  await p.click("#cClose");
  await hub("learn");
  await hub("ask");
  await p.waitForSelector("[data-coach=reply]");
  await esc();
  await act("settings");
  await p.selectOption("#power", "eco");
  await act("set");
  await p.waitForSelector("#best:enabled");
  assert.equal(await p.innerText("#engine"), "轻量搜索");
  await act("home");
  await hub("scan");
  await p.waitForSelector(".wqv");
  await esc();
  await act("home");
  await hub("bot");
  await p.waitForSelector("#strength");
  await act("human:2");
  await p.waitForFunction(
    () => document.querySelector("#turn").innerText === "第 1 手",
  );
  console.log("adaptive + cloud + voice + camera OK");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  await server.close();
}

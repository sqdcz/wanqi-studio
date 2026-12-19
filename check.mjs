import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";
const external = process.argv[2],
  server = external
    ? null
    : await preview({
        base: "/toy/wanqi-studio/",
        preview: { host: "127.0.0.1", port: 4329 },
      });
const url = external || server.resolvedUrls.local[0] + "index.html";
const browser = await chromium.launch({
  channel: "msedge",
  headless: true,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERROR", e.message));
  page.on("console", (msg) => {
    if (["warning", "error"].includes(msg.type()))
      console.log(msg.type(), msg.text().slice(0, 180));
  });
  page.on("response", (r) => {
    if (r.status() >= 400)
      console.log("bad", r.status(), new URL(r.url()).pathname);
  });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  console.log("title", await page.title());
  let f = page;
  if (external) {
    await page.waitForTimeout(2000);
    console.log(
      "frames",
      page.frames().map((fr) => new URL(fr.url()).hostname),
    );
    for (const x of page.frames()) if (await x.locator("#board").count()) f = x;
  }
  const act = (a) =>
      f.locator(`[data-act="${a}"]`).first().click({ timeout: 3500 }),
    text = (a) => f.locator(a).innerText({ timeout: 2500 }),
    wait = async () => {
      await f.locator("#best:enabled").waitFor({ timeout: 50000 });
      console.log(
        await text("#engine"),
        (await text("#results")).slice(0, 125).replaceAll("\n", " "),
      );
    };
  if (await f.locator("#lobby").isVisible()) await act("studio");
  await wait();
  await page.screenshot({
    path: external ? "toy-view.png" : "phone.png",
    fullPage: true,
  });
  await act("best");
  await wait();
  await act("best");
  await wait();
  await act("line-0");
  await act("close");
  await act("back");
  await act("forward");
  await act("save");
  await act("keep");
  await act("library");
  await act("open-0");
  await wait();
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.evaluate(()=>window.scrollTo(0,0));
  const wideNav=await f.locator('#tabs').boundingBox(),wideTools=await f.locator('.quickbar').boundingBox();
  assert(wideNav.y+wideNav.height<=wideTools.y+1,"Studio navigation overlaps controls");
  await page.screenshot({ path: "wide.png",fullPage:true });
  await act("camera");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "camera.png" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await act("studio");
  await page.setViewportSize({ width: 360, height: 800 });
  await wait();
  for (const k of [
    "xiangqi",
    "chess",
    "go",
    "reversi",
    "renju",
    "connect4",
    "ttt",
  ]) {
    await act("game-" + k);
    await wait();
    await page.screenshot({ path: k + ".png", fullPage: true });
    await act("best");
    await wait();
    assert.equal(await text("#turn"), "第 1 手");
    console.log(
      "overflow",
      await f.locator("body").evaluate((b) => b.scrollWidth - innerWidth),
    );
  }
  await act("game-go");
  await act("new");
  await f.selectOption("#size", "9");
  await act("reset");
  await act("pass");
  await act("pass");
  console.log("two passes", await text("#side"));
  await act("edit");
  await act("cancel");
  await act("game-gomoku");
  await wait();
  if (!external) {
    await ctx.setOffline(true);
    await page.reload();
    await act("studio");
    await wait();
    console.log("offline", await text("#turn"));
    await ctx.setOffline(false);
  }
} finally {
  await browser.close();
  await server?.close();
}

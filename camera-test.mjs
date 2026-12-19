import { chromium } from "playwright-core";
import { preview, createServer } from "vite";
import assert from "node:assert/strict";
const isolated = process.argv.includes("--vision");
const server = isolated
  ? await createServer({
      server: { host: "127.0.0.1", port: 4388, hmr: false },
      plugins: [
        {
          name: "fixture",
          configureServer(server) {
            server.middlewares.use("/fixture", (_req, res) => {
              res.setHeader("Content-Type", "text/html; charset=UTF-8");
              res.end(
                '<meta name="viewport" content="width=device-width,initial-scale=1"><button data-act="camera">open</button><script type="module">import {openVision} from "/vision.js";import {game} from "/games.js";document.querySelector("button").onclick=()=>{const k=window.kind||"gomoku",cols=k==="gomoku"?15:k==="xiangqi"?9:8,rows=k==="xiangqi"?10:cols,g=game(k,cols);openVision({kind:k,cols,rows,state:g.initial(),game:g,onClose(){},onScan(b){window.board=b},suggest:async()=>({to:96,text:"推荐 G9"})})}</script>',
              );
            });
          },
        },
      ],
    })
  : await preview({
      base: "/toy/wanqi-studio/",
      preview: { host: "127.0.0.1", port: 4331 },
    });
if (isolated) await server.listen();
const browser = await chromium.launch({
  channel: "msedge",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
  });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => console.log("ERROR", e.message));
  await p.goto(server.resolvedUrls.local[0] + (isolated ? "fixture" : ""));
  if (!isolated) {
    if (await p.locator("#lobby").isVisible())
      await p.locator("[data-act=studio]").first().click();
    await p.locator("#best:enabled").waitFor();
  }
  const a = (k) => p.locator(`[data-act="${k}"]`).first().click(),
    v = (k) => p.locator(`[data-v="${k}"]`).click();
  await a("camera");
  await v("camera");
  await p.locator(".wqv canvas:visible").waitFor();
  await v("debug");
  await p.waitForFunction(() =>
    document.querySelector("[data-v=info]").innerText.match(/预览 [1-9]/),
  );
  console.log(await p.locator("[data-v=info]").innerText());
  await v("debug");
  await v("again");
  assert.ok(await p.locator(".wqv input[capture=environment]").count());
  const photo = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 800;
    const d = c.getContext("2d");
    d.fillStyle = "#edc78a";
    d.fillRect(0, 0, 800, 800);
    for (let i = 50; i <= 750; i += 50) {
      d.fillStyle = "#704720";
      d.fillRect(i, 50, 2, 700);
      d.fillRect(50, i, 700, 2);
    }
    for (const [x, y, c] of [
      [7, 7, "black"],
      [8, 8, "white"],
      [6, 7, "black"],
      [9, 9, "white"],
    ]) {
      d.fillStyle = c;
      d.beginPath();
      d.arc(50 + x * 50, 50 + y * 50, 21, 0, 7);
      d.fill();
    }
    return c.toDataURL().split(",")[1];
  });
  await p.locator(".wqv input[type=file]:not([capture])").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(photo, "base64"),
  });
  const canvas = p.locator(".wqv canvas:visible");
  await canvas.waitFor();
  assert.match(await p.locator(".wqv-msg").innerText(), /已定位 15 × 15/);
  await v("reset");
  const r = await canvas.boundingBox();
  for (const [x, y] of [
    [1, 1],
    [15, 1],
    [15, 15],
    [1, 15],
  ])
    await p.mouse.click(r.x + (r.width * x) / 16, r.y + (r.height * y) / 16);
  await v("read");
  await p.waitForFunction(() =>
    document.querySelector("[data-v=tip]").innerText.includes("推荐"),
  );
  const msg = await p.locator(".wqv-msg").innerText();
  console.log("camera/photo", msg, await p.locator("[data-v=tip]").innerText());
  if (!isolated) await p.screenshot({ path: "scan.png" });
  assert.match(msg, /黑 2 · 白 2/);
  await v("overlay");
  await v("overlay");
  await p.locator(".wqv-options summary").click();
  await p.locator("[data-layer=pv]").check();
  await p.locator("[data-layer=grid]").uncheck();
  await p.locator(".wqv-options summary").click();
  await v("corrected");
  await v("digital");
  await v("debug");
  assert.match(await p.locator("[data-v=info]").innerText(), /识别分值/);
  await v("debug");
  await v("raw");
  assert.match(await p.locator(".wqv-msg").innerText(), /黑 2 · 白 2/);
  await v("confirm");
  if (isolated) {
    assert.equal(
      await p.evaluate(() => window.board.filter(Boolean).length),
      4,
    );
    await p.evaluate(() => {
      const gum = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      window.toy = {
        async requestCamera(opts) {
          if (
            JSON.stringify(opts) !== '{"facingMode":"environment"}' ||
            !navigator.userActivation.isActive
          )
            throw new Error("invalid SDK request");
          return (window.sdkStream = await gum({ video: true }));
        },
        stopMedia(stream) {
          window.released = stream === window.sdkStream;
          stream.getTracks().forEach((t) => t.stop());
        },
      };
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: async () => {
          throw new DOMException("denied", "NotAllowedError");
        },
      });
    });
    await a("camera");
    await v("camera");
    await canvas.waitFor();
    await v("close");
    assert.ok(await p.evaluate(() => window.released));
    await p.evaluate(
      () =>
        (window.toy.requestCamera = async () => {
          throw new DOMException("denied", "BusinessDenied");
        }),
    );
    await a("camera");
    await v("camera");
    await v("debug");
    assert.match(
      await p.locator("[data-v=info]").innerText(),
      /BusinessDenied/,
    );
    await v("close");
    console.log("SDK and release OK");
    await p.evaluate(() => delete window.toy);
    await a("camera");
    await v("camera");
    await v("debug");
    assert.match(
      await p.locator("[data-v=info]").innerText(),
      /NotAllowedError/,
    );
    await v("close");
    console.log("permission fallback OK");
  } else {
    await a("apply");
    await p.locator("#best:enabled").waitFor();
    await a("bot");
    await a("human:2");
    await p.waitForFunction(() =>
      document.querySelector("#turn").innerText.includes("1"),
    );
    console.log("bot OK");
    await a("bot");
    await a("settings");
    await p.selectOption("#mode", "lite");
    await a("set");
    await p.locator("#best:enabled").waitFor();
    console.log("lite", await p.locator("#engine").innerText());
  }
} finally {
  await browser.close();
  await server.close();
}

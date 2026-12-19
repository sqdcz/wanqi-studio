import { createServer } from "vite";
import { chromium } from "playwright-core";
import { coachServer } from "./server/coach.mjs";
import { voiceCommand } from "./voice.js";
import assert from "node:assert/strict";
assert.equal(voiceCommand("回到上一步。"), "back");
assert.equal(voiceCommand("下一步如何？"), "");
assert.equal(voiceCommand("重新识别棋盘"), "camera");
assert.equal(voiceCommand("请重新分析"), "analyze");
const origin = "http://localhost:5173",
  calls = [];
const proxy = coachServer(
  {
    COACH_API_URL: "https://example.org/coach",
    COACH_API_KEY: "sample",
    COACH_MODEL: "test",
    TTS_API_URL: "https://example.org/speech",
    TTS_API_KEY: "sample",
    TTS_VOICE: "voice",
    TTS_MODEL: "test",
  },
  async (url, opt) => {
    calls.push(JSON.parse(opt.body));
    return url.pathname === "/speech"
      ? new Response(new Uint8Array([1, 2, 3]), {
          headers: { "Content-Type": "audio/mpeg" },
        })
      : Response.json({ choices: [{ message: { content: "模拟棋局反馈" } }] });
  },
);
await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
try {
  const send = (p, body) =>
    fetch(`http://127.0.0.1:${proxy.address().port}/${p}`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await send("speech", { text: "你好", rate: 8 })).status, 400);
  assert.equal((await send("speech", { text: "你好", rate: 1 })).status, 200);
  assert.equal(calls[0].input, "你好");
  const resp = await send("coach", {
    kind: "gomoku",
    question: "为什么？",
    steps: [{ label: "首选", move: "H8", detail: "中点" }],
  });
  assert.equal((await resp.json()).text, "模拟棋局反馈");
  assert.equal(JSON.parse(calls[1].messages[1].content).question, "为什么？");
} finally {
  proxy.close();
}
const srv = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
});
await srv.listen();
const b = await chromium.launch({ channel: "msedge" });
try {
  const p = await b.newPage({
    viewport: { width: 340, height: 695 },
    isMobile: true,
  });
  p.setDefaultTimeout(3500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/isolated", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<meta name=viewport content="width=device-width"><link rel=stylesheet href="/style.css">',
    }),
  );
  await p.goto(`${srv.resolvedUrls.local[0]}isolated`);
  await p.evaluate(async () => {
    const { openCoach } = await import("/coach.js"),
      { game } = await import("/games.js");
    const g = game("gomoku", 15),
      pos = g.initial();
    window.processed = [];
    window.said = [];
    window.SpeechRecognition = class {
      start() {
        setTimeout(
          () => this.onresult({ results: [[{ transcript: "为什么这样走" }]] }),
          0,
        );
      }
      abort() {}
    };
    window.speechSynthesis.speak = (m) => window.said.push(m.text);
    openCoach({
      kind: "gomoku",
      cols: 15,
      rows: 15,
      frames: [{ s: pos }],
      index: 0,
      pos,
      lines: [{ to: 112, pv: [{ to: 112 }, { to: 111 }] }],
      side: (t) => (t === 1 ? "黑" : "白"),
      coord: (i) => (i === 112 ? "H8" : "G8"),
      moveName: (m) => (m.to === 112 ? "H8" : "G8"),
      source: "本机",
      action: (a) => processed.push(a),
      initialTab: 4,
    });
  });
  const click = (a) => p.locator(`[data-coach=${a}]`).click();
  await click("listen");
  await p.locator(".cc-their").filter({ hasText: "正中心" }).waitFor();
  assert.equal((await p.evaluate(() => said)).length, 1);
  await click("cue1");
  assert.match(await p.locator(".cc-their").last().innerText(), /白方/);
  await click("tab3");
  await click("demo");
  assert.equal((await p.evaluate(() => said)).length, 2);
  await click("tab4");
  await p.fill(".cc-input", "打开相机");
  await click("reply");
  assert.deepEqual(await p.evaluate(() => processed), ["camera"]);
  const events = await p.evaluate(async () => {
    const { listenCommand } = await import("/coach.js"),
      events = [];
    const run = () =>
      listenCommand({
        onCommand: (a) => events.push(a),
        toast: (t) => events.push(t),
      });
    window.SpeechRecognition = class {
      start() {
        this.onerror({ error: "not-allowed" });
      }
    };
    run();
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: "切换播报" }]] });
      }
    };
    run();
    return events;
  });
  assert.ok(events.includes("麦克风权限未开启。"));
  assert.equal(events.at(-1), "voice");
  assert.deepEqual(errors, []);
  console.log("语音控制、中文问答、模拟浏览器朗读、代理输入与输出通过");
} finally {
  await b.close();
  await srv.close();
}

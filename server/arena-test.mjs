import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import WebSocket from "ws";
import { startArena } from "./arena.mjs";
const temp = await mkdtemp(join(tmpdir(), "wanqi-arena-"));
const file = join(temp, "test.json");
const launch = () =>
  startArena({ port: 0, file, grace: 550, origins: ["https://wanqi.example"] });
let server = await launch();
const url = () => `http://127.0.0.1:${server.port}`;
async function client(nick, token, origin = url()) {
  const ws = new WebSocket(url().replace("http", "ws") + "/arena", { origin });
  const sent = [];
  let wake;
  ws.on("message", (raw) => {
    sent.push(JSON.parse(raw.toString()));
    wake?.();
  });
  await once(ws, "open");
  const send = (type, args = {}) => ws.send(JSON.stringify({ type, ...args }));
  async function read(type) {
    if (!sent.length)
      await new Promise((ok, no) => {
        const timer = setTimeout(
          () => no(Error(nick + " 等待 " + type + " 超时")),
          3000,
        );
        wake = () => {
          clearTimeout(timer);
          wake = null;
          ok();
        };
      });
    const m = sent.shift();
    assert.equal(m.type, type, JSON.stringify(m).slice(0, 170));
    return m;
  }
  send("hello", { nick, token });
  const hello = await read("hello");
  return { send, read, hello, ws };
}
try {
  assert.equal((await fetch(url())).status, 200);
  assert.equal((await fetch(url() + "/server/arena.mjs")).status, 404);
  const a = await client("甲");
  let b = await client("乙", null, "https://wanqi.example");
  const token = b.hello.token;
  await a.read("idle");
  await b.read("idle");
  a.send("quick", { kind: "go", cols: 9 });
  await a.read("queue");
  b.send("quick", { kind: "go", cols: 13 });
  await b.read("queue");
  a.send("cancel");
  b.send("cancel");
  await a.read("idle");
  await b.read("idle");
  const both = async () => {
    const [r, t] = await Promise.all([a.read("room"), b.read("room")]);
    assert.equal(r.side, 1);
    assert.equal(t.side, -1);
    assert.equal(r.code, t.code);
    assert.deepEqual(r.state, t.state);
    return r;
  };
  const pair = async (kind, cols, afterGame=false) => {
    a.send("quick", { kind, cols });
    await a.read("queue");
    if(afterGame){const prev=await b.read("room");assert.equal(prev.status,"ended");assert.equal(prev.canRematch,false)}
    b.send("quick", { kind, cols });
    return both();
  };
  const move = async (p, to, from) => {
    p.send("move", { move: { to, from } });
    return both();
  };
  const first = await pair("gomoku");
  assert.equal(first.status, "playing");
  assert(!JSON.stringify(first).includes(token));
  b.send("move", { move: { to: 1 } });
  await b.read("error");
  a.send("result", { winner: 1 });
  await a.read("error");
  await move(a, 0);
  b.send("move", { move: { to: 0 } });
  await b.read("error");
  b.send("move", { move: { to: 1 }, ply: 0 });
  await b.read("error");
  b.ws.close();
  assert((await a.read("room")).deadline > Date.now());
  b = await client("乙", token);
  assert.equal((await both()).moves.length, 1);
  let result;
  for (let i = 1; i <= 4; i++) {
    await move(b, 14 + i);
    result = await move(a, i);
  }
  assert.equal(result.winner, 1);
  assert.equal(result.players[0].rating, 1216);
  a.send("resign");
  await a.read("error");
  a.send("rank");
  assert.equal((await a.read("rank")).rows[0].wins, 1);
  console.log("匹配、取消、走子、断线恢复、五子连线和单次积分 OK");
  a.send("create", { kind: "go", cols: 9 });
  const wait = await a.read("room");
  const previous=await b.read("room");assert.equal(previous.code,first.code);assert.equal(previous.canRematch,false);
  assert.equal(wait.status, "waiting");
  b.send("join", { code: wait.code });
  assert.equal((await both()).rated, false);
  await move(a, -1);
  assert.equal((await move(b, -1)).winner, -1);
  await pair("chess",undefined,true);
  await move(a, 45, 53);
  await move(b, 28, 12);
  await move(a, 38, 54);
  assert.equal((await move(b, 39, 3)).winner, -1);
  await pair("xiangqi",undefined,true);
  await move(a, 45, 54);
  b.send("resign");
  assert.equal((await both()).winner, 1);
  await pair("reversi",undefined,true);
  await move(a, 19);
  a.send("leave");
  assert.equal((await both()).winner, -1);
  await a.read("idle");
  assert.equal((await b.read("room")).canRematch,false);
  await pair("gomoku");
  b.ws.close();
  await a.read("room");
  assert.equal((await a.read("room")).winner, 1);
  console.log("房间码、围棋数子、国象将死、中象认输、黑白棋离开和断线超时 OK");
  await server.close();
  server = await launch();
  const reconnected = await client("乙", token);
  assert.equal(reconnected.hello.me.losses, 3);
  assert.equal(reconnected.hello.me.wins, 2);
  assert.equal(reconnected.hello.ratings.chess.wins, 1);
  assert.equal(reconnected.hello.ratings.go.wins, 0);
  await reconnected.read("idle");
  reconnected.send("rank");
  assert.equal((await reconnected.read("rank")).rows.length, 2);
  console.log("重启后访客积分和排行榜 OK");
  await server.close();
  server = await startArena({ port: 0, file, timeScale: 0.01 });
  const [p, q, v] = await Promise.all(
    ["丙", "丁", "观众"].map((n) => client(n)),
  );
  const all = () => Promise.all([p, q, v].map((x) => x.read("room")));
  for (const x of [p, q, v]) await x.read("idle");
  p.send("create", { kind: "gomoku", clock: "step" });
  const table = await p.read("room");
  q.send("join", { code: table.code });
  await p.read("room");
  await q.read("room");
  v.send("watch", { code: table.watchCode });
  const info = await all();
  assert.equal(info[2].side, 0);
  v.send("resign");
  await v.read("error");
  v.send("move", { move: { to: 22 } });
  await v.read("error");
  const ended = await all();
  assert(
    ended.every(
      (x) => x.winner === -1 && x.result.includes("耗尽") && !x.delta,
    ),
  );
  p.send("rematch");
  await all();
  q.send("rematch");
  const renewed = await all();
  assert(
    renewed[0].side === -1 &&
      renewed[0].round === 2 &&
      renewed[0].id !== table.id,
  );
  v.send("leave");
  await v.read("idle");
  assert((await p.read("room")).status === "playing");
  await q.read("room");
  q.send("resign");
  await p.read("room");
  await q.read("room");
  p.send("rank", { kind: "go" });
  assert.equal((await p.read("rank")).rows.length, 0);
  p.send("rank", { kind: "gomoku" });
  assert.equal((await p.read("rank")).rows.length, 2);
  console.log("独立段位与榜单、友谊局、读秒超时、观战权限、换边再战 OK");
} finally {
  await server.close();
  assert(temp.startsWith(join(tmpdir(), "wanqi-arena-")));
  await rm(temp, { recursive: true, force: true });
}

import {publicRoom} from './public-room.mjs';
import {createPrivateSite} from './private.mjs';
import { createServer } from "node:http";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { realpath, stat } from "node:fs/promises";
import {
  dirname,
  extname,
  join,
  relative,
  resolve,
  isAbsolute,
} from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { game, types } from "../games.js";

const base = dirname(fileURLToPath(import.meta.url));
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};
function inside(dir, path) {
  const p = relative(dir, path);
  return p && !isAbsolute(p) && !p.startsWith("..");
}
async function serve(req, res, dist, file, gate) {
  const fail = (status) =>
    res
      .writeHead(status, { "Content-Type": "text/plain; charset=utf-8" })
      .end(
        status === 404
          ? "未找到页面。请确认已运行 npm run build。"
          : "只支持 GET 和 HEAD",
      );
  if (!["GET", "HEAD"].includes(req.method)) return fail(405);
  try {
    const name =
      decodeURIComponent(new URL(req.url, "http://localhost").pathname).slice(
        1,
      ) || "index.html";
    if (
      /[\\:\0]/.test(name) ||
      name.split("/").some((p) => !p || p.startsWith("."))
    )
      return fail(404);
    const root = await realpath(dist);
    const path = await realpath(join(root, name));
    if (!inside(root, path) || path === file || path === file + ".tmp")
      return fail(404);
    const info = await stat(path);
    if (!info.isFile()) return fail(404);
    if(gate && name==='index.html'){
      const html=readFileSync(path,'utf8').replace('<head>','<head>'+gate.marker);
      res.writeHead(200,{'Content-Type':contentTypes['.html'],'Cache-Control':'private, no-store'});
      return res.end(req.method==='HEAD'?undefined:html)
    }
    res.writeHead(200, {
      "Content-Type": contentTypes[extname(path)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": info.size,
      "Cache-Control": gate ? (name.startsWith("pro/") && !name.endsWith("worker.js") ? "private, max-age=604800" : "private, no-store") : "no-cache",
      ...(gate?{"Vary":"Cookie"}:{}),
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(path)
      .on("error", () => res.destroy())
      .pipe(res);
  } catch {
    fail(404);
  }
}

const tokenKey = (token) => createHash("sha256").update(token).digest("hex");
const send = (ws, data) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
};
const reject = (ws, message) => send(ws, { type: "error", message });
const blank = () => ({ rating: 1200, wins: 0, losses: 0, draws: 0 });
const tier = (n) =>
  ["青铜", "白银", "黄金", "铂金", "钻石", "大师", "宗师", "棋圣"][
    [800, 1100, 1400, 1700, 2000, 2300, 2600].filter((t) => n >= t).length
  ];
const stats = (p, k) => p.ratings?.[k] || blank();
const profile = (p, k) => {
  const { rating, wins, losses, draws } = k ? stats(p, k) : p;
  return {
    id: p.id,
    nick: p.nick,
    rating,
    wins,
    losses,
    draws,
    tier: tier(rating),
  };
};
const record = (p) => ({
  ratings: Object.fromEntries(
    Object.keys(p.ratings || {}).map((k) => [
      k,
      { ...p.ratings[k], tier: tier(p.ratings[k].rating) },
    ]),
  ),
  history: p.history || [],
});
const clocks = {
  free: [0, 0, false],
  blitz: [180000, 2000, false],
  classic: [600000, 5000, false],
  step: [30000, 0, true],
};
const sideName = (kind, t) =>
  kind === "chess"
    ? t === 1
      ? "白方"
      : "黑方"
    : kind === "xiangqi"
      ? t === 1
        ? "红方"
        : "黑方"
      : t === 1
        ? "黑方"
        : "白方";
function outcome(kind, text) {
  if (text.startsWith("和棋")) return 0;
  // The shared rules return the winning colour first, including long-check losses.
  for (const side of [1, -1])
    if (text.startsWith(sideName(kind, side)[0])) return side;
  return 0;
}
function normalizedMove(kind, move) {
  if (!Number.isInteger(move?.to)) return null;
  const m = { to: move.to };
  if (kind === "chess" || kind === "xiangqi") {
    if (!Number.isInteger(move.from)) return null;
    m.from = move.from;
    if (move.promotion != null) {
      if (kind !== "chess" || !["q", "r", "b", "n"].includes(move.promotion))
        return null;
      m.promotion = move.promotion;
    }
  }
  return m;
}

export async function startArena({
  host = "127.0.0.1",
  port = 8790,
  origins = [],
  file = join(base, "arena-data", "players.json"),
  dist = join(base, "../dist"),
  grace = 90000,
  timeScale = 1,
  widenAfter = 6000,
  site = null,
  publicSite=null,
} = {}) {
  file = resolve(file);
  dist = resolve(dist);
  if (inside(dist, file)) throw Error("积分目录不得放在网页目录内");
  const accounts = new Map(),
    rooms = new Map(),
    queues = new Set(),
    sessions = new Map();
  const allowed = new Set(origins);
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file))
    for (const p of JSON.parse(readFileSync(file, "utf8")))
      accounts.set(p.key, p);
  let pendingSave;
  function persist() {
    const saved=[...accounts.values()].filter(p=>!openSite||p.history?.length);
    writeFileSync(file + ".tmp", JSON.stringify(saved), {
      mode: 0o600,
    });
    renameSync(file + ".tmp", file);
  }
  function save(){
    if(!openSite)return writeScores();
    if(!pendingSave){
      pendingSave=setTimeout(writeScores,200);
      pendingSave.unref();
    }
  }
  function writeScores() {
    clearTimeout(pendingSave);pendingSave=null;
    try {
      persist();
    } catch (err) {
      console.error("无法保存竞技记录", err.message);
      for (const ws of wss.clients)
        reject(ws, "积分存盘失败，本次变动暂存于内存");
    }
  }
  if(publicSite && site)throw Error('Public and private player stores must run separately');
  const openSite=publicSite?publicRoom({...publicSite,origins}):null;
  const gate = site ? createPrivateSite({...site, origins, store:join(dirname(file),'vaults')}) : null;
  const grants=new Map();
  const server = createServer(async (req, res) => {
    try{
      const service=gate||openSite;
      if(service && await service.handle(req,res)!==false)return;
      await serve(req,res,dist,file,service)
    } catch {
      if(!res.headersSent) res.writeHead(400,{'Content-Type':'application/json'});
      if(!res.writableEnded)res.end('{"error":"request"}')
    }
  });
  server.requestTimeout=30000;
  server.headersTimeout=15000;
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 4096,
    perMessageDeflate: false,
  });
  server.on("upgrade", (req, socket, head) => {
    const origin = req.headers.origin,
      host = req.headers.host;
    const same = origin === `http://${host}` || origin === `https://${host}`;
    const local=gate ? origin===site.origin : openSite?openSite.supported(req):same;
    if(openSite && (!openSite.supported(req) || !openSite.quota(req,"ws",26)))return socket.end("HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n");
    if (req.url !== "/arena" || !origin || (!local && !allowed.has(origin)) || wss.clients.size>=256)
      return socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    wss.handleUpgrade(req, socket, head, (ws) =>
      wss.emit("connection", ws, req),
    );
  });
  const online = (s) => s?.ws?.readyState === WebSocket.OPEN;
  const getSession = (p) => sessions.get(p.id);
  function tell(s) {
    if (!online(s)) return;
    const r = s.room;
    if (r) {
      const players = r.players.map((p) =>
        p
          ? {
              ...profile(p, r.kind),
              online: online(getSession(p)) && getSession(p).room === r,
            }
          : null,
      );
      const deadlines = r.players
        .map((p) => p && getSession(p)?.room===r && getSession(p)?.deadline)
        .filter(Boolean);
      send(s.ws, {
        type: "room",
        code: r.code,
        kind: r.kind,
        cols: r.cols,
        side:
          r.players[0] === s.player ? 1 : r.players[1] === s.player ? -1 : 0,
        rated: r.rated,
        round: r.round,
        id: r.id,
        watchCode: r.watchCode,
        spectators: r.viewers.size,
        requested: r.players.map((p) => r.rematch.has(p)),
        canRematch: r.players.every((p) => p && getSession(p)?.room === r),
        clock: r.clock,
        remaining: r.remaining,
        activeAt: r.activeAt,
        now: Date.now(),
        delta: r.delta,
        players,
        moves: r.moves,
        state: r.state,
        status: r.status,
        winner: r.winner,
        result: r.result,
        deadline:
          r.status === "playing" && deadlines.length
            ? Math.min(...deadlines)
            : null,
      });
    } else if (s.queue)
      send(s.ws, {
        type: "queue",
        kind: s.queue.kind,
        cols: s.queue.cols,
        clock: s.queue.clock,
      });
    else
      send(s.ws, {
        type: "idle",
        me: profile(s.player, s.kind),
        ...record(s.player),
      });
  }
  function broadcast(r) {
    for (const p of r.players) {
      const s = p && getSession(p);
      if (s?.room === r) tell(s);
    }
    for (const v of r.viewers) tell(v);
  }
  function rank(s, kind) {
    if (kind != null && !Object.hasOwn(types, kind))
      return reject(s.ws, "不支持此棋种");
    const rows = [...accounts.values()]
      .map((p) => profile(p, kind))
      .filter((p) => p.wins + p.losses + p.draws > 0)
      .sort(
        (a, b) =>
          b.rating - a.rating ||
          b.wins - a.wins ||
          a.losses - b.losses ||
          a.id.localeCompare(b.id),
      )
      .slice(0, 100);
    send(s.ws, { type: "rank", kind, rows, me: profile(s.player, kind) });
  }
  function dequeue(s) {
    if (!s.queue) return;
    clearTimeout(s.queue.widen);
    queues.delete(s);
    s.queue = null;
  }
  function match(s) {
    const q = s.queue;
    if (!q) return;
    const level = (x) => profile(x.player, q.kind);
    const first = queues.values();
    let best = null,
      score = Infinity;
    for (const candidate of first) {
      if (
        candidate === s ||
        !online(candidate) ||
        candidate.queue.key !== q.key
      )
        continue;
      const same = level(candidate).tier === level(s).tier;
      if (
        !same &&
        Math.min(candidate.queue.since, q.since) + widenAfter > Date.now()
      )
        continue;
      const diff =
        Math.abs(level(candidate).rating - level(s).rating) +
        (same ? 0 : 10000);
      if (diff < score) {
        score = diff;
        best = candidate;
      }
    }
    if (!best) return;
    const earlier = best.queue.since <= q.since ? best : s;
    dequeue(best);
    dequeue(s);
    open(earlier, q.kind, q.cols, earlier === s ? best : s, q.clock);
  }
  function nextClock(r) {
    clearTimeout(r.timer);
    if (r.status !== "playing" || r.clock === "free") return;
    r.activeAt = Date.now();
    nextClockRemaining(r);
  }
  function nextClockRemaining(r) {
    if (r.status !== "playing") return;
    const left =
      r.remaining[r.state.t === 1 ? 0 : 1] - (Date.now() - r.activeAt);
    r.timer = setTimeout(
      () => {
        if (!expire(r)) nextClockRemaining(r);
      },
      Math.max(1, left),
    );
    r.timer.unref();
  }
  function expire(r) {
    if (!r || r.status !== "playing" || r.clock === "free") return false;
    const i = r.state.t === 1 ? 0 : 1;
    if (Date.now() - r.activeAt < r.remaining[i]) return false;
    const winner = -r.state.t;
    finish(r, winner, `${sideName(r.kind, winner)}胜（对方用时耗尽）`);
    return true;
  }
  function reset(r) {
    r.id = randomUUID();
    r.round++;
    r.state = r.rules.initial();
    r.moves = [];
    r.rematch.clear();
    r.winner = null;
    r.result = "";
    r.delta = 0;
    r.activeAt = null;
    r.remaining = [
      clocks[r.clock][0] * timeScale,
      clocks[r.clock][0] * timeScale,
    ];
    r.status = r.players[1] ? "playing" : "waiting";
    nextClock(r);
  }
  function open(s, kind, cols, other, clock) {
    let code;
    do {
      code = String(randomInt(100000, 1000000));
    } while (rooms.has(code));
    const rules = game(kind, cols);
    const room = {
      code,
      kind,
      cols,
      rules,
      clock,
      round: 0,
      rated: !!other,
      viewers: new Set(),
      rematch: new Set(),
      watchCode: randomBytes(5).toString("hex").toUpperCase(),
      players: [s.player, other?.player || null],
    };
    reset(room);
    rooms.set(code, room);
    s.room = room;
    if (other) other.room = room;
    broadcast(room);
  }
  function finish(r, winner, result) {
    if (r.status !== "playing") return;
    clearTimeout(r.timer);
    if (r.activeAt) {
      const i = r.state.t === 1 ? 0 : 1;
      r.remaining[i] = Math.max(0, r.remaining[i] - (Date.now() - r.activeAt));
      r.activeAt = null;
    }
    r.status = "ended";
    r.winner = winner;
    r.result = result;
    const [a, b] = r.players.map((p) => {
      p.ratings ??= {};
      return (p.ratings[r.kind] ??= blank());
    });
    const delta = Math.round(
      32 * ((winner + 1) / 2 - 1 / (1 + 10 ** ((b.rating - a.rating) / 400))),
    );
    r.delta = r.rated ? delta : 0;
    a.rating += r.delta;
    b.rating -= r.delta;
    if (r.rated) {
      if (winner === 0) {
        a.draws++;
        b.draws++;
      } else {
        const win = winner === 1 ? a : b,
          lose = winner === 1 ? b : a;
        win.wins++;
        lose.losses++;
      }
    }
    r.players.forEach((p, i) => {
      const side = i ? -1 : 1;
      if (r.rated) {
        p.rating += side * r.delta;
        p[winner === 0 ? "draws" : winner === side ? "wins" : "losses"]++;
      }
      p.history = [
        {
          id: r.id,
          kind: r.kind,
          when: Date.now(),
          side,
          outcome: winner === 0 ? "和" : winner === side ? "胜" : "负",
          opponent: r.players[1 - i].nick,
          delta: r.delta * side,
          rating: stats(p, r.kind).rating,
          rated: r.rated,
        },
        ...(p.history || []),
      ].slice(0, 50);
    });
    save();
    broadcast(r);
  }
  function resign(s, reason) {
    const r = s.room;
    const winner = r.players[0] === s.player ? -1 : 1;
    finish(r, winner, `${sideName(r.kind, winner)}胜（对方${reason}）`);
  }
  function detach(s) {
    const r = s.room;
    if (!r) return;
    s.room = null;
    if (r.viewers.delete(s)) {
      broadcast(r);
      return;
    }
    r.rematch.clear();
    if (!r.players.some((p) => p && getSession(p)?.room === r)) {
      for (const v of r.viewers) {
        v.room = null;
        tell(v);
      }
      clearTimeout(r.timer);
      rooms.delete(r.code);
    } else if (r.status === "ended") broadcast(r);
  }
  function disconnect(s) {
    dequeue(s);
    s.ws = null;
    if (s.room?.viewers.has(s)) detach(s);
    if (!s.room) {
      if(openSite&&!s.player.history?.length)accounts.delete(s.player.key);
      sessions.delete(s.player.id);
      return;
    }
    s.deadline = Date.now() + grace;
    broadcast(s.room);
    s.timer = setTimeout(() => {
      if (s.ws) return;
      if (s.room?.status === "playing") resign(s, "断线超时");
      detach(s);
      if(openSite&&!s.player.history?.length)accounts.delete(s.player.key);
      sessions.delete(s.player.id);
    }, grace);
    s.timer.unref();
  }
  function hello(ws, m) {
    if (ws.session) return reject(ws, "已登录");
    const nick =
      !openSite && typeof m.nick === "string"
        ? [...m.nick.replace(/[<>\p{Cc}\p{Cf}]/gu, "").trim()]
            .slice(0, 16)
            .join("")
        : "";
    let token = m.token,
      p = typeof token === "string" && accounts.get(tokenKey(token));
    if (gate && !(p && grants.get(p.key)>Date.now()) && !gate.allowSocket(ws.access,m.access,m.ticket)){
      return ws.close(4401,'需要有效棋室访问码');
    }
    if (!p) {
      if(openSite && accounts.size>=12000)return ws.close(4429,"棋室已满");
      token = randomBytes(32).toString("hex");
      const key = tokenKey(token);
      p = {
        key,
        id: randomUUID(),
        nick: nick || "棋友" + randomInt(100000, 1000000),
        rating: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
      };
      accounts.set(key, p);
      if(!openSite)save();
    } else if (nick && nick !== p.nick) {
      p.nick = nick;
      save();
    }
    if(gate && !ws.access.ok && !m.ticket)grants.set(p.key,Date.now()+12*3600*1000);
    clearTimeout(ws.waitHello);
    const s = getSession(p) || { player: p };
    const old = s.ws;
    clearTimeout(s.timer);
    s.deadline = null;
    s.ws = ws;
    ws.session = s;
    sessions.set(p.id, s);
    if (old) old.close(4001, "另一窗口已连接");
    s.kind = Object.hasOwn(types, m.kind) ? m.kind : undefined;
    send(ws, { type: "hello", token, me: profile(p, s.kind), ...record(p) });
    if (s.room) broadcast(s.room);
    else tell(s);
  }
  function handle(ws, m) {
    if (m?.type === "hello") return hello(ws, m);
    const s = ws.session;
    if (!s || s.ws !== ws) return reject(ws, "请先建立访客会话");
    const r = s.room;
    if (r?.viewers.has(s) && !["leave", "rank"].includes(m?.type))
      return reject(ws, "观战席只能查看棋局");
    if (expire(r) && m?.type === "move") return;
    switch (m?.type) {
      case "rank":
        return rank(s, m.kind);
      case "watch": {
        if (r || s.queue) return reject(ws, "请先退出房间或队列");
        const target = [...rooms.values()].find(
          (x) => x.watchCode === String(m.code).trim().toUpperCase(),
        );
        if (!target || target.viewers.size >= 30)
          return reject(ws, "观战码无效或已满");
        target.viewers.add(s);
        s.room = target;
        broadcast(target);
        return;
      }
      case "rematch": {
        if (
          !r ||
          r.status !== "ended" ||
          !r.players.every(
            (p) => getSession(p)?.room === r && online(getSession(p)),
          )
        )
          return reject(ws, "双方均在房间内才能继续");
        if (r.rematch.has(s.player)) r.rematch.delete(s.player);
        else r.rematch.add(s.player);
        if (r.rematch.size === 2) {
          r.players.reverse();
          reset(r);
        }
        return broadcast(r);
      }
      case "cancel":
        if (r?.status === "waiting") detach(s);
        dequeue(s);
        return tell(s);
      case "leave":
        if (r?.status === "playing" && !r.viewers.has(s)) resign(s, "离开");
        dequeue(s);
        detach(s);
        return tell(s);
      case "resign":
        if (r?.status !== "playing") return reject(ws, "没有进行中的对局");
        return resign(s, "认输");
      case "move": {
        if (r?.status !== "playing") return reject(ws, "没有进行中的对局");
        if (r.players[r.state.t === 1 ? 0 : 1] !== s.player)
          return reject(ws, "还没轮到你");
        if (m.ply !== undefined && m.ply !== r.moves.length)
          return reject(ws, "棋谱已更新，请重试");
        const move = normalizedMove(r.kind, m.move);
        const next = move && r.rules.play(r.state, move);
        if (!next) return reject(ws, "不合法的走法");
        if (r.clock !== "free") {
          const i = r.state.t === 1 ? 0 : 1,
            [base, inc, step] = clocks[r.clock];
          r.remaining[i] = step
            ? base * timeScale
            : Math.max(0, r.remaining[i] - (Date.now() - r.activeAt)) +
              inc * timeScale;
          r.activeAt = null;
        }
        r.moves.push(move);
        r.state = next;
        const result = r.rules.end(next);
        if (!result && r.moves.length>=4000) return finish(r,0,"和棋（达到本局手数上限）");
        if (result) return finish(r, outcome(r.kind, result), result);
        nextClock(r);
        return broadcast(r);
      }
      case "join":
      case "quick":
      case "create": {
        if (r && r.status !== "ended") return reject(ws, "请先离开当前房间");
        if (s.queue) return reject(ws, "请先取消匹配");
        if (m.type === "join") {
          const target = rooms.get(String(m.code).trim());
          if (
            target?.status !== "waiting" ||
            !online(getSession(target.players[0]))
          )
            return reject(ws, "房间未找到、房主离线或房间已满");
          detach(s);
          target.players[1] = s.player;
          s.room = target;
          target.status = "playing";
          nextClock(target);
          return broadcast(target);
        }
        const { kind } = m;
        if (typeof kind !== "string" || !Object.hasOwn(types, kind))
          return reject(ws, "不支持此棋种");
        const cols = m.cols ?? types[kind][1];
        if (!(kind === "go" ? [9, 13, 19] : [types[kind][1]]).includes(cols))
          return reject(ws, "棋盘尺寸不支持");
        detach(s);
        const clock = m.clock ?? (m.type === "create" ? "free" : "blitz");
        if (
          typeof clock !== "string" ||
          !Object.hasOwn(clocks, clock) ||
          (clock === "free" && m.type === "quick")
        )
          return reject(ws, "请选择有效的时限");
        if (m.type === "create") return open(s, kind, cols, null, clock);
        const key = [kind, cols, clock].join(":");
        s.queue = {
          key,
          kind,
          cols,
          clock,
          since: Date.now(),
          widen: setTimeout(() => match(s), widenAfter + 5),
        };
        s.queue.widen.unref();
        queues.add(s);
        match(s);
        if (s.queue) tell(s);
        return;
      }
      default:
        return reject(ws, "未知操作");
    }
  }
  wss.on("connection", (ws,req) => {
    ws.access=gate?.socket(req);
    ws.waitHello=setTimeout(()=>{if(!ws.session)ws.close(4408,"等待登录超时")},10000);
    ws.waitHello.unref();
    let windowStart=Date.now(), requests=0;
    ws.alive = true;
    ws.on("pong", () => {
      ws.alive = true;
    });
    ws.on("error", () => ws.terminate());
    ws.on("close", () => {
      clearTimeout(ws.waitHello);
      const s = ws.session;
      if (s?.ws === ws) disconnect(s);
    });
    ws.on("message", (raw, binary) => {
      if(Date.now()-windowStart>2000){requests=0;windowStart=Date.now()}
      if(++requests>100)return ws.close(4429,'请求过多');
      if (binary) return reject(ws, "请发送 JSON 文本");
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return reject(ws, "无法解析消息");
      }
      if(!m || typeof m!=='object' || typeof m.type!=='string'|| ws.readyState!==WebSocket.OPEN)return;
      try{ handle(ws,m) }catch{ reject(ws,"操作未生效，请重新进入房间") }
    });
  });
  const ping = setInterval(() => {
    for(const [k,exp] of grants)if(exp<Date.now())grants.delete(k);
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN) {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 20000);
  ping.unref();
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(port, host, () => {
      server.off("error", fail);
      ok();
    });
  });
  return {
    port: server.address().port,
    async close() {
      clearInterval(ping);
      if(pendingSave)writeScores();
      gate?.close();
      openSite?.close();
      for (const r of rooms.values()) clearTimeout(r.timer);
      for (const s of queues) clearTimeout(s.queue.widen);
      for (const s of sessions.values()) {
        clearTimeout(s.timer);
        s.ws = null;
      }
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      await new Promise((ok) => server.close(ok));
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const host = process.env.ARENA_HOST || "127.0.0.1";
  const arena = await startArena({
    host,
    port: Number(process.env.ARENA_PORT || 8790),
    origins: (process.env.ARENA_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    file: process.env.ARENA_FILE || undefined,
    publicSite:process.env.WANQI_PUBLIC==='1'?{origin:process.env.WANQI_ORIGIN}:null,
    site: process.env.WANQI_ACCESS_FILE ? {
       accessFile:process.env.WANQI_ACCESS_FILE,
       basePath:process.env.WANQI_BASE || '/',
       origin:process.env.WANQI_ORIGIN,
    } : null,
  });
  console.log(`万棋联机已启动 http://${host}:${arena.port}/  WebSocket /arena`);
  for (const sig of ["SIGINT", "SIGTERM"])
    process.once(sig, () => arena.close());
}

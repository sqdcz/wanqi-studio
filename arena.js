import {privateSite,remoteArena,localArena,publicEdition,webRoom,isToy} from './hosting.js';
import { draw } from "./board.js";
import { sdkReady, request } from "./cloud.js";
let peakCache;
import { game, types } from "./games.js";
import "./extras.css";
import "./arena-v3.css";
const clocks = {
  blitz: "快棋 · 3 分钟，每步加 2 秒",
  classic: "慢棋 · 10 分钟，每步加 5 秒",
  step: "读秒 · 每步 30 秒",
  free: "不限时 · 仅友谊房",
};
const safe = (x) =>
  String(x ?? "").replace(/[&<>"']/g, (a) => "&#" + a.charCodeAt(0) + ";");
const button = (a, t, c = "outline") =>
  `<button type="button" data-net="${a}" class="${c}">${t}</button>`;
const read = (k, d = "") => {
    try {
      return localStorage.getItem("wq3-" + k) || d;
    } catch {
      return d;
    }
  },
  save = (k, v) => {
    try {
      localStorage.setItem("wq3-" + k, v);
    } catch {}
  };
export function arena({ kind, cols, finish, review, onResult, entry }) {
  const el = document.createElement("dialog");
  el.className = "arena";
  document.body.append(el);
  const same =
    /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
      location.hostname,
    ) ||
    (window === window.top &&
      !/(bilibili|hdslb|biligame)/i.test(location.hostname));
  const defaultUrl=privateSite||webRoom?localArena():remoteArena||(same?localArena():"");
  let url=privateSite||publicEdition?defaultUrl:read("arena",defaultUrl),
    nick = read("nick", "棋友" + Math.floor(1000 + Math.random() * 9000)),
    socket,
    me,
    room,
    queued = false,
    sel = null,
    mode = "home",
    pending = false,
    retry,
    timer,
    attempt = 0,
    code = entry==='join'||entry==='watch' ? (location.hash.match(/^#(?:join=([0-9]{6})|watch=([A-F0-9]{10}))$/)?.[0].split("=")[1]||"") : "",
    next,
    closing = false,
    ranking = [],
    warn = "",
    promotion,
    clock = "blitz",
    ticker,
    rankKind = kind,
    online = false;
  let local = {};
  function received(d) {
    if (!d.ratings) return;
    local = { nick: d.me.nick, ratings: d.ratings, history: d.history || [] };
    save("player-stats", JSON.stringify(local));
  }
  function settled(r) {
    if (
      !r.side ||
      r.status !== "ended" ||
      local.history?.some((x) => x.id === r.id)
    )
      return;
    const mine = r.players[r.side === 1 ? 0 : 1],
      opp = r.players[r.side === 1 ? 1 : 0];
    const match = {
      id: r.id,
      kind: r.kind,
      when: Date.now(),
      side: r.side,
      outcome: r.winner === 0 ? "和" : r.winner === r.side ? "胜" : "负",
      opponent: opp.nick,
      delta: r.delta * r.side,
      rating: mine.rating,
      rated: r.rated,
    };
    local.ratings ??= {};
    local.ratings[r.kind] = {
      rating: mine.rating,
      tier: mine.tier,
      wins: mine.wins,
      draws: mine.draws,
      losses: mine.losses,
    };
    local.history = [match, ...(local.history || [])].slice(0, 50);
    save("player-stats", JSON.stringify(local));
    try {
      onResult?.({
        ...match,
        cols: r.cols,
        players: r.players,
        winner: r.winner,
        result: r.result,
        moves: r.moves,
        code: r.code,
      });
    } catch (e) {
      console.warn(e);
    }
  }
  function params(type) {
    return { type, kind: type === "rank" ? rankKind : kind, cols, code, clock };
  }
  const $ = (s) => el.querySelector(s),
    set = (t) => {
      warn = t;
      const a = $(".notice");
      if (a) a.textContent = t;
    };
  const title = (txt) =>
    `<div class="head"><h2>${txt}</h2>${button("exit", "关闭", "")}</div><div class="notice" role="status">${safe(warn)}</div>`;
  const label = (k, t) =>
    k === "chess"
      ? t === 1
        ? "白"
        : "黑"
      : k === "xiangqi"
        ? t === 1
          ? "红"
          : "黑"
        : t === 1
          ? "黑"
          : "白";
  const send = (obj) => {
    if (socket?.readyState !== 1 || !online) {
      set("连接已断开，请重连");
      return false;
    }
    socket.send(JSON.stringify(obj));
    return true;
  };
  function home() {
    clearInterval(ticker);
    mode = "home";
    el.innerHTML =
      title("真人对弈") +
      `<section class="netintro"><small>${types[kind][0]} · ${cols} 路</small><strong>${online ? "已连接 · " + safe(me.nick) : "邀请好友，或寻找棋友"}</strong><p>${online ? `积分 ${me.rating}　${me.wins} 胜 ${me.losses} 负 ${me.draws} 和` : "使用同一个对战服务即可跨设备下棋。实战中不显示分析建议。"}</p></section><label>对战昵称<input id="netNick" maxlength="16" value="${safe(nick)}" ${online ? "disabled" : ""}></label><label>对战服务<input id="netUrl" placeholder="wss://你的域名/arena" value="${safe(url)}" ${online ? "disabled" : ""}></label><p class="muted">${online ? "积分以当前服务记录为准。" : "独立版可使用随包提供的对战服务。Toy 预览需填写已部署的 WSS 地址，双方都需能打开网页。"}</p><div class="netrow">${button("quick", "快速匹配", "green")}${button("create", "创建房间")}</div><div class="netrow"><input id="netCode" maxlength="12" placeholder="输入好友房间码" value="${safe(code)}">${button("join", "加入房间")}</div><div class="netrow">${button("rank", "服务积分榜", "")}${button("peaks", "Toy 总榜", "")}${online ? button("disconnect", "切换服务", "") : button("connect", "恢复连接", "")}</div>`;
    if(publicEdition||privateSite){
      $("#netUrl").parentNode.hidden=true;
      if(publicEdition){
        $("#netNick").parentNode.hidden=true;
        $("#netNick").value="";
        const disconnectButton=$('[data-net=disconnect]');
        if(disconnectButton)disconnectButton.textContent="断开";
        $(".netintro p").textContent=online?`积分 ${me.rating} · ${me.wins}胜 ${me.losses}负 ${me.draws}和`:"访客直接加入，系统自动分配昵称。排位对局关闭 AI 提示。";
        $(".muted").textContent=online?"按本设备的访客身份保存战绩。":"无需访问码。联机服务保存系统昵称、等级分及最近的对战摘要。";
        if(!isToy)$('[data-net=peaks]').hidden=true;
      }else $(".muted").textContent="独立的作者棋室，积分与公共大厅分开。";
    }
    const options = document.createElement("div");
    options.className = "arena-v3";
    options.innerHTML = `<label>排位与友谊房时限<select id="netTime">${Object.entries(
      clocks,
    )
      .map(
        ([id, name]) =>
          `<option value="${id}" ${id === clock ? "selected" : ""}>${name}</option>`,
      )
      .join(
        "",
      )}</select></label><small>快速匹配按同棋种、同用时排位，优先同段位。好友房不计分。</small>`;
    $("[data-net=quick]").parentNode.before(options);
    $("#netTime").onchange = () => {
      clock = $("#netTime").value;
      $("[data-net=quick]").disabled = clock === "free";
    };
    $("#netTime").onchange();
    if (online)
      $(".netintro strong").textContent = `${me.nick} · ${me.tier || "待定"}`;
    $("#netCode").placeholder = "房间码 / 观战码";
    $("[data-net=join]").textContent = "加入";
    $("[data-net=join]").insertAdjacentHTML(
      "afterend",
      button("watch", "观战"),
    );
    $("#netCode").setAttribute("autocapitalize","characters");
    $("#netCode").setAttribute("autocomplete","off");
    if (entry === "watch" || entry === "join") {
      if(code){
        set(entry==="watch"?"已填入观战码，请点击观战。":"已填入好友房间码，请点击加入。");
        history.replaceState(null,"",location.pathname+location.search);
      }
      $("#netCode").focus();
    }
    else if (["quick", "create", "rank"].includes(entry))
      $(`[data-net=${entry}]`).focus();
    entry = null;
  }
  async function peaks(refresh = false) {
    mode = "peak";
    el.innerHTML =
      title("Toy · 历史最高分") +
      '<p class="muted">汇总玩家自愿提交的对战积分峰值。对战服务可由玩家自建，此榜仅作交流。</p><div id="peakList"></div><div class="netrow">' +
      button("back", "返回") +
      button("reloadPeak", "刷新") +
      "</div>";
    const list = $("#peakList");
    try {
      const toy = window.toy || (await sdkReady);
      if (!toy?.getRankList)
        throw Error("请在已登录且已开通排行榜的 Toy 中查看");
      if (!peakCache || refresh) {
        list.textContent = "正在读取排行榜…";
        peakCache = await request(
          () => toy.getRankList({ board: 1, period: "all", limit: 50 }),
          set,
        );
      }
      list.innerHTML =
        peakCache
          .map(
            (p) =>
              `<div class="netstat"><b>${safe(p.rank)}</b><span>${safe(p.nickname)}</span><b>${safe(p.score)}</b></div>`,
          )
          .join("") || "尚无上榜玩家";
    } catch (e) {
      list.textContent = e.message || "暂时无法读取，请稍后重试";
    }
  }
  function showRanks() {
    mode = "rank";
    el.innerHTML =
      title("真人积分榜") +
      `<label>排位棋种<select id="netRank">${Object.entries(types)
        .map(
          ([id, v]) =>
            `<option value="${id}" ${id === rankKind ? "selected" : ""}>${v[0]}</option>`,
        )
        .join(
          "",
        )}</select></label><p class="muted">当前服务 · 每个棋种独立计算段位</p>` +
      ranking
        .map(
          (p, i) =>
            `<div class="netstat"><b>${i + 1}</b><span>${safe(p.nick)}${p.id === me.id ? " · 我" : ""}<small>${p.wins} 胜 ${p.losses} 负 ${p.draws} 和</small></span><b>${safe(p.tier)} ${p.rating}</b></div>`,
        )
        .join("") +
      (!ranking.length ? "<p>暂无已结算的对局</p>" : "") +
      button("back", "返回", "green");
    $("#netRank").onchange = () => {
      rankKind = $("#netRank").value;
      send(params("rank"));
    };
  }
  function render() {
    clearInterval(ticker);
    if (!room) {
      if (queued) {
        el.innerHTML =
          title("等待棋友") +
          `<p>正在匹配${types[kind][0]} · ${cols} 路。${clocks[clock]}。优先同段位，等待后自动扩大范围。</p>` +
          button("cancel", "取消匹配");
      } else home();
      return;
    }
    const {
      kind: k,
      cols: w,
      side,
      players,
      status,
      moves,
      state,
      deadline,
    } = room;
    const h = k === "go" ? w : types[k][2];
    const g = game(k, w);
    const playing = status === "playing",
      ended = status === "ended";
    mode = "match";
    const who = (p) =>
      p ? safe(p.nick) + (p.online ? "" : " · 离线") : "等待加入";
    el.innerHTML =
      title(types[k][0] + " · 房间 " + safe(room.code)) +
      `<div class="netplayers">${players.map((p, i) => `<span class="${(i ? -1 : 1) === state.t ? "thinking" : ""}">${label(k, i ? -1 : 1)} · ${who(p)}${side === (i ? -1 : 1) ? "（我）" : ""}</span>`).join("")}</div><p class="netstatus">${ended ? safe(room.result) || "本局结束" : playing ? `第 ${moves.length} 手　${deadline ? "棋友断线，等待重连" : state.t === side ? "轮到你了" : "等待对方走棋"}` : "将房间码发给好友，等待加入"}</p><canvas aria-label="真人对战棋盘"></canvas><div class="netrow">${ended ? button("review", "保存并复盘", "green") + button("rank", "积分榜") : playing ? button("resign", "认输") + (k === "go" ? button("pass", "停一手") : "") : button("copy", "复制房间码", "green")}${button("leave", playing ? "离开对局" : "回到大厅", "")}</div><div class="netconfirm"></div>`;
    if (!side) {
      $(".head h2").textContent = types[k][0] + " · 观战席";
      if (playing)
        $(".netstatus").textContent =
          `第 ${moves.length} 手 · ${label(k, state.t)}方走棋`;
      $(".netrow").innerHTML =
        (ended ? button("review", "保存并复盘", "green") : "") +
        button("leave", "退出观战");
    }
    if (ended && side && room.canRematch) {
      $(".netrow").insertAdjacentHTML(
        "beforebegin",
        `<div class="againV3">${button("rematch", room.requested[side === 1 ? 0 : 1] ? "取消再战" : room.requested[side === 1 ? 1 : 0] ? "对手邀你再战" : "再来一局", "green")}<small>${room.rated ? "本局积分 " + (room.delta * side > 0 ? "+" : "") + room.delta * side : "友谊局不计分"} · 再战换边</small></div>`,
      );
    }
    $(".netplayers").insertAdjacentHTML(
      "beforebegin",
      `<div class="netdetail"><small>${room.rated ? "排位" : "友谊"} · 第 ${room.round} 局 · ${room.spectators} 人观战</small>${button("share", "观战码 " + safe(room.watchCode), "")}</div>`,
    );
    if((privateSite||webRoom) && side && !ended){
      const invite=document.createElement("button");
      invite.dataset.net="invite";
      invite.className="share-private";
      invite.textContent=playing?"复制观战链接":"复制邀请链接 · 不含访问码";
      el.append(invite);
    }
    const slots = $(".netplayers").children;
    players.forEach((p, i) => {
      if (!p) return;
      slots[i].insertAdjacentHTML(
        "beforeend",
        `<small>${safe(p.tier)} · ${p.rating}</small><b></b>`,
      );
    });
    const current = room;
    const tick = () => {
      if (!el.open || current !== room) return;
      players.forEach((p, i) => {
        if (!p) return;
        const active = playing && state.t === (i ? -1 : 1);
        const secs = Math.max(
          0,
          Math.ceil(
            (room.remaining[i] -
              (active
                ? room.now - room.activeAt + performance.now() - room.localAt
                : 0)) /
              1000,
          ),
        );
        const timer = slots[i].querySelector("b");
        timer.textContent =
          room.clock === "free"
            ? "不限时"
            : `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
        timer.classList.toggle(
          "neturgent",
          active && room.clock !== "free" && secs <= 10,
        );
      });
    };
    tick();
    if (ended && side && room.rated && window.toy?.submitScore) {
      const p = players[side === 1 ? 0 : 1];
      if (p?.rating > Number(read("peak-score", "0"))) {
        const publish = document.createElement("button");
        publish.textContent = `提交 ${p.rating} 分至 Toy 榜（展示昵称）`;
        publish.onclick = async () => {
          publish.disabled = true;
          try {
            await request(
              () => window.toy.submitScore({ board: 1, score: p.rating }),
              set,
            );
            save("peak-score", p.rating);
            peakCache = null;
            set("已提交，平台保留历史最高分");
          } catch (e) {
            set("未提交成功，请检查平台权限。" + (e.message || ""));
            publish.disabled = false;
          }
        };
        el.append(publish);
      }
    }
    // Only the live room runs a local display clock. Score submission is user initiated after settlement.
    if (playing && room.clock !== "free") ticker = setInterval(tick, 250);
    const cv = $("canvas"),
      legal = sel === null ? [] : g.moves(state).filter((m) => m.from === sel),
      map = draw(cv, {
        kind: k,
        cols: w,
        rows: h,
        b: state.b,
        focus: sel,
        legal,
        last: moves.at(-1),
        lines: [],
        editing: false,
      });
    cv.onclick = (e) => {
      if (!playing || pending || !online || state.t !== side) return;
      const to = map(e);
      if (to < 0) return;
      if (["chess", "xiangqi"].includes(k)) {
        if (state.b[to] * side > 0) {
          sel = sel === to ? null : to;
          return render();
        }
        if (sel === null) return set("请先选择己方棋子");
        const opts = legal.filter((m) => m.to === to);
        if (!opts.length) return set("此处不能落子");
        if (opts.length > 1) {
          promotion = { from: sel, to };
          $(".netconfirm").innerHTML =
            "升变为 " +
            ["后", "车", "象", "马"]
              .map((n, i) => button("p" + "qrbn"[i], n))
              .join("");
          return;
        }
        move({ from: sel, to });
      } else move({ to });
    };
  }
  function move(m) {
    if (
      !room ||
      room.status !== "playing" ||
      room.state.t !== room.side ||
      pending
    )
      return;
    if (!game(room.kind, room.cols).play(room.state, m))
      return set("这里不能落子");
    pending = send({ type: "move", move: m, ply: room.moves.length });
  }
  function disconnect() {
    clearTimeout(retry);
    clearTimeout(timer);
    online = false;
    if (socket) {
      socket.onclose = socket.onmessage = socket.onerror = socket.onopen = null;
      socket.close();
      socket = null;
    }
  }
  function exit() {
    clearInterval(ticker);
    closing = true;
    disconnect();
    el.close();
    el.remove();
    finish();
  }
  function connect() {
    disconnect();
    let endpoint;
    try {
      endpoint = new URL(url);
      if (
        !["ws:", "wss:"].includes(endpoint.protocol) ||
        endpoint.username ||
        endpoint.password ||
        (location.protocol === "https:" && endpoint.protocol !== "wss:")
      )
        throw Error();
    } catch {
      return set("请填写有效的对战服务地址。HTTPS 页面需要 wss:// 地址。");
    }
    url = endpoint.href;
    if(!publicEdition){save("arena", url);save("nick", nick);}
    set("连接中…");
    const key = "arena-player-" + url;
    let ws;
    try {
      ws = socket = new WebSocket(url);
    } catch {
      return set("浏览器未允许此连接，请检查服务地址和页面权限");
    }
    timer = setTimeout(() => {
      if (!online) ws.close();
    }, 8500);
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          type: "hello",
          kind,
          nick,
          token: read(key) || undefined,

        }),
      );
    ws.onmessage = (e) => {
      let d;
      try {
        d = JSON.parse(e.data);
      } catch {
        return;
      }
      warn = "";
      switch (d.type) {
        case "hello":
          clearTimeout(timer);
          online = true;

          attempt = 0;
          me = d.me;
          received(d);
          save(key, d.token);
          break;
        case "idle": {
          received(d);
          me = d.me || me;
          queued = false;
          room = null;
          pending = false;
          const a = next;
          next = null;
          if (a === "exit") return exit();
          if (a === "review") {
            const r = saved;
            exit();
            return review(r);
          }
          if (a && a !== "connect") {
            send(params(a));
            set("等待服务响应…");
          } else home();
          break;
        }
        case "room":
          if (
            !Object.hasOwn(types, d.kind) ||
            !Array.isArray(d.moves) ||
            !d.state?.b
          )
            return;
          // A resignation broadcast to both peers may precede our leave acknowledgement.
          if (next === "exit" && d.status === "ended") return;
          next = null;
          room = d;
          room.localAt = performance.now();
          settled(room);
          queued = false;
          pending = false;
          sel = null;
          promotion = null;
          render();
          break;
        case "queue":
          queued = true;
          next = null;
          render();
          break;
        case "rank":
          if (d.kind === kind) me = d.me || me;
          ranking = d.rows;
          showRanks();
          break;
        case "error":
          pending = false;
          set(d.message);
          break;
      }
    };
    ws.onclose = (e) => {
      online = false;
      pending = false;
      if (closing) return;
      clearTimeout(timer);
      if(e.code===4401){
        next=null;queued=false;room=null;
        warn=privateSite?"访问已过期，请刷新后重新进入。":"联机配置已更新，请重新打开作品。";
        home();

        return;
      }
      if (e.code === 4001) {
        room = null;
        queued = false;
        warn = "该身份已在另一窗口打开。";
        home();
        return;
      }
      if ((room || queued) && attempt < 5) {
        if (room?.side === 0) {
          code = room.watchCode;
          next = "watch";
        } else if (queued) next = "quick";
        set("已断开，正在自动重连…");
        retry = setTimeout(connect, 1000 * 2 ** attempt++);
        return;
      }
      next = null;
      set("无法连接。请确认服务在线、地址正确，且允许当前网页来源。");
      if (room || queued) {
        $(".notice").appendChild(
          Object.assign(document.createElement("button"), {
            innerText: "重连",
            onclick: connect,
          }),
        );
        return;
      }
      home();
    };
  }
  let saved;
  function quit(a) {
    if (!online) {
      exit();
      return;
    }
    if (room?.status === "playing" && room.side) {
      const area = $(".netconfirm");
      area.innerHTML = `<p>对局进行中，${a === "resign" ? "认输" : "离开"}会判负。确定吗？</p>${button("yes" + a, "确定", "green")}${button("no", "取消")}`;
      return;
    }
    if (a === "exit" && !room && !queued) return exit();
    next = a === "exit" ? "exit" : null;
    send({ type: queued ? "cancel" : "leave" });
  }
  el.oncancel = (e) => {
    e.preventDefault();
    quit("exit");
  };
  el.onclick = (e) => {
    const a = e.target.closest("[data-net]")?.dataset.net;
    if (!a) return;
    if (a === "peaks" || a === "reloadPeak") return peaks(a === "reloadPeak");
    if (a === "no") return render();
    if (a === "back") return render();
    if (a === "pass") return move({ to: -1 });
    if (a === "rematch") return send({ type: "rematch" });
    if (a==="invite" && room && (privateSite||webRoom)){
      const url=new URL("./",location.href);
      url.hash=room.status==="waiting"?"join="+room.code:"watch="+room.watchCode;
      const text=url.href;
      return Promise.resolve().then(()=>navigator.clipboard.writeText(text)).then(()=>set("链接已复制。新设备需先输入棋室访问码。")).catch(()=>{
        $(".manual-copy")?.remove();
        const box=document.createElement("input");box.readOnly=true;box.className="manual-copy";box.value=text;el.append(box);box.select();
        set("请长按复制链接，链接里没有访问码。")
      });
    }
    if (a === "copy" || a === "share") {
      const value = a === "copy" ? room.code : room.watchCode;
      const name = a === "copy" ? "房间码" : "观战码";
      if (!navigator.clipboard?.writeText) return set(name + " " + value);
      return navigator.clipboard
        .writeText(value)
        .then(() => set(name + "已复制"))
        .catch(() => set(name + " " + value));
    }
    if (a === "review") {
      saved = room;
      if (!online) {
        exit();
        return review(saved);
      }
      next = "review";
      return send({ type: "leave" });
    }
    if (a === "disconnect") {
      disconnect();
      warn = "";
      return home();
    }
    if (["exit", "leave", "cancel", "resign"].includes(a)) return quit(a);
    if (a.startsWith("yes")) {
      next = a === "yesexit" ? "exit" : null;
      return send({ type: a === "yesresign" ? "resign" : "leave" });
    }
    if (/^p[qrbn]$/.test(a) && promotion)
      return move({ ...promotion, promotion: a[1] });
    if (["rank", "quick", "create", "join", "watch", "connect"].includes(a)) {
      if (a === "rank") rankKind = room?.kind || kind;
      code = $("#netCode")?.value.trim().toUpperCase() || "";
      if (a === "join" && !/^\d{6}$/.test(code)) return set("请输入 6 位数字房间码");
      if (a === "watch" && !/^[0-9A-F]{10}$/.test(code)) return set("请输入 10 位观战码");
      if (!online) {
        nick = publicEdition?"":($("#netNick").value.trim() || "棋友");
        url = $("#netUrl").value.trim();
        if(publicEdition)url=defaultUrl;
        next = a;
        connect();
      } else send(params(a));
    }
  };
  home();
  el.showModal();
}

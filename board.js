export const chessNames = ["", "♚", "♛", "♝", "♞", "♜", "♟"];
export const piece = (k, v) =>
  !v
    ? "空"
    : k === "xiangqi"
      ? (v > 0 ? " 帅仕相马车兵炮" : " 将士象马车卒炮")[Math.abs(v)]
      : k === "chess"
        ? chessNames[Math.abs(v)]
        : v === 1
          ? "黑"
          : "白";
export const letters = (k) =>
  k === "go" ? "ABCDEFGHJKLMNOPQRST" : "ABCDEFGHIJKLMNOPQRST";
export function draw(
  canvas,
  { kind: k, cols: w, rows: h, b, focus, legal, last, lines, editing },
) {
  const square = ["chess","reversi","connect4","ttt"].includes(k),
    xq = k === "xiangqi",
    margin = square ? 0.86 : 0.89,
    cssWidth=Math.max(200,Math.min(900,canvas.clientWidth||Math.min(globalThis.innerWidth||680,680))),
    pixels=Math.round(Math.max(600,Math.min(1500,cssWidth*Math.max(2,globalThis.devicePixelRatio||1)))),
    cell=cssWidth/(w - 1 + margin*2),
    stroke=Math.min(.065,Math.max(.018,.83/cell)),
    unit = pixels / (w - 1 + margin * 2),
    H = Math.round(unit * (h - 1 + margin * 2));
  canvas.width = pixels;
  canvas.height = H;
  const c = canvas.getContext("2d");
  c.scale(unit, unit);
  c.translate(margin, margin);
  const fill = (color, x, y, W, L) => {
      c.fillStyle = color;
      c.fillRect(x, y, W, L);
    },
    line = (x, y, u, v, col = "#5e381bd4", width = stroke) => {
      c.strokeStyle = col;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.stroke();
    },
    circle = (x, y, r, col, border, width = 0.02) => {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      if (col) {
        c.fillStyle = col;
        c.fill();
      }
      if (border) {
        c.lineWidth = width;
        c.strokeStyle = border;
        c.stroke();
      }
    },
    text = (str, x, y, size, col, weight = 500, font = "Arial") => {
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = col;
      c.font = `${weight} ${size}px ${font}`;
      c.fillText(str, x, y);
    };
  const wood = c.createLinearGradient(0, 0, w, h);
  wood.addColorStop(0, "#e7b974");
  wood.addColorStop(0.42, "#f2d296");
  wood.addColorStop(1, "#dbab6a");
  fill(wood, -1, -1, w + 1, h + 1);
  let seed = 7183;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1250; i++) {
    let y = rand() * (h + 1) - 1,
      x = rand() * w - 2;
    line(
      x,
      y,
      x + rand() * w,
      y + rand() * 0.12,
      rand() > 0.55 ? "#8445000b" : "#ffffff19",
      rand() * 0.022,
    );
  }
  if(k==='connect4'){
    fill('#2e686c',-.5,-.5,w,h);
    for(let i=0;i<w*h;i++)circle(i%w,i/w|0,.451,'#d9e7d8','#1a4c51',.036);
  } else if(k==='ttt'){
    fill('#eef3e9',-.5,-.5,w,h);
    for(let p of [.5,1.5]){line(-.4,p,2.4,p,'#72978a',.025);line(p,-.4,p,2.4,'#72978a',.025)}
  }else if (square) {
    for (let i = 0; i < w * h; i++) {
      const x = i % w,
        y = (i / w) | 0;
      fill(
        k === "chess" ? ((x + y) % 2 ? "#678674" : "#f3efd8") : "#327c5e",
        x - 0.5,
        y - 0.5,
        1.005,
        1.005,
      );
      if (k === "reversi") {
        c.strokeStyle = "#153f33";
        c.lineWidth = stroke;
        c.strokeRect(x - 0.5, y - 0.5, 1, 1);
      }
    }
  } else {
    for (let x = 0; x < w; x++) {
      if (xq && x && x < w - 1) {
        line(x, 0, x, 4);
        line(x, 5, x, 9);
      } else line(x, 0, x, h - 1);
    }
    for (let y = 0; y < h; y++) line(0, y, w - 1, y);
    c.strokeStyle = "#643917";
    c.lineWidth = Math.max(stroke*1.28,.025);
    c.strokeRect(0, 0, w - 1, h - 1);
    if (xq) {
      for (let y of [0, 7]) {
        line(3, y, 5, y + 2);
        line(3, y + 2, 5, y);
      }
      text("楚 河", 2, 4.53, 0.49, "#825226", 600, "serif");
      text("漢 界", 6, 4.53, 0.49, "#825226", 600, "serif");
      for (let y of [2, 3, 6, 7])
        for (let x of y === 2 || y === 7 ? [1, 7] : [0, 2, 4, 6, 8])
          for (let a of [-1, 1])
            for (let d of [-1, 1])
              if (x + a >= 0 && x + a < w) {
                line(x + a * 0.07, y + d * 0.07, x + a * 0.19, y + d * 0.07);
                line(x + a * 0.07, y + d * 0.07, x + a * 0.07, y + d * 0.19);
              }
    } else {
      const mid = (w - 1) / 2,
        delta = w === 9 ? 2 : w === 19 ? 6 : mid - 3;
      for (let x of [mid - delta, mid, mid + delta])
        for (let y of [mid - delta, mid, mid + delta])
          if (w === 19 || (x === mid) === (y === mid))
            circle(x, y, 0.084, "#56371f");
    }
  }
  const off = square ? 0.68 : 0.49;
  const coordSize=Math.min(square ? .31:.45,Math.max(.28,9/cell));
  for (let x = 0; x < w; x++)
    text(letters(k)[x], x, h - 1 + off, coordSize, "#55381c");
  for (let y = 0; y < h; y++) text(h - y, -off, y, coordSize, "#55381c");
  for (let i = 0; i < b.length; i++) {
    let x = i % w,
      y = (i / w) | 0,
      v = b[i];
    if (i === focus || (last?.from === i && square))
      fill("#ffda6090", x - 0.49, y - 0.49, 0.98, 0.98);
    if (!v) continue;
    const light = xq || (k === "chess" ? v > 0 : v < 0);
    c.save();
    c.shadowColor = "#30190766";
    c.shadowBlur = 0.055 * unit;
    c.shadowOffsetY = unit * 0.045;
    c.shadowOffsetX = unit * 0.02;
    if(k==='ttt'){
      c.restore();c.save();c.lineCap='round';
      if(v>0){line(x-.24,y-.24,x+.24,y+.24,'#1c4138',.09);line(x-.24,y+.24,x+.24,y-.24,'#1c4138',.09)}
      else circle(x,y,.31,'#fff','#7a9285',.06);
      c.restore();
    } else if (k === "chess") {
      const t = piece(k, v);
      c.font = '.82px "Segoe UI Symbol","DejaVu Sans",serif';
      c.lineWidth = 0.025;
      c.strokeStyle = v > 0 ? "#182d26" : "#d4e6d4";
      c.strokeText(t, x, y + 0.035);
      c.fillStyle = v > 0 ? "#fffff8" : "#162722";
      c.fillText(t, x, y + 0.035);
      c.restore();
    } else {
      const g = c.createRadialGradient(
        x - 0.15,
        y - 0.19,
        0.025,
        x - 0.04,
        y - 0.07,
        0.53,
      );
      [
        xq
          ? ["#fff0be", "#edc782", "#b67b37"]
          : light
            ? ["#fff", "#f8f7ef", "#c0bbb1"]
            : ["#555960", "#222529", "#090c0d"],
      ].forEach((a) => a.forEach((s, i) => g.addColorStop(i * 0.5, s)));
      circle(x, y, xq ? 0.433 : 0.448, g, "#3e2b162e", 0.012);
      c.restore();
      if (xq) {
        let col = v > 0 ? "#aa281a" : "#2c3229";
        circle(x, y, 0.36, null, col, 0.016);
        text(piece(k, v), x, y + 0.02, 0.54, col, 700, "KaiTi,serif");
      }
    }
    if (i === last?.to)
      circle(
        x + (xq || k === "chess" ? 0.31 : 0),
        y + (xq || k === "chess" ? 0.31 : 0),
        0.098,
        "#f26542",
        "#fff0cf",
        0.022,
      );
  }
  for (const m of legal || [])
    circle(m.to % w, (m.to / w) | 0, 0.145, "#007e5cbd", "#eaffdb");
  if (!editing && focus == null)
    for (const [j, m] of lines.slice(0, 3).entries()) {
      if (m.to < 0) continue;
      let x = m.to % w,
        y = (m.to / w) | 0;
      if (j === 0 && m.from >= 0) {
        let a = m.from % w,
          d = (m.from / w) | 0;
        line(a, d, x, y, "#008262ad", 0.12);
        circle(a, d, 0.455, null, "#188560", 0.04);
      }
      if ((square && !['ttt','connect4'].includes(k)) || b[m.to]) {
        x -= 0.24;
        y -= 0.24;
      }
      const r = square || xq ? 0.205 : 0.34;
      circle(
        x,
        y,
        r,
        j ? "#fff9e8" : "#007358",
        j ? "#917449" : "#eaffc8",
        0.025,
      );
      text(j + 1, x, y + 0.012, r * 1.22, j ? "#76522e" : "white", 700);
    }
  return (event) => {
    let rect = canvas.getBoundingClientRect(),
      x = Math.round(
        (((event.clientX - rect.left) / rect.width) * pixels) / unit - margin,
      ),
      y = Math.round(
        (((event.clientY - rect.top) / rect.height) * H) / unit - margin,
      );
    if(k==='connect4'&&!editing&&x>=0&&x<w&&y>=0&&y<h){
      for(let row=h-1;row>=0;row--)if(!b[row*w+x])return row*w+x;
    }
    return x >= 0 && y >= 0 && x < w && y < h ? y * w + x : -1;
  };
}

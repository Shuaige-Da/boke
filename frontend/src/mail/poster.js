// Draw the postcard itself, leaving site controls and private replies out of the PNG.
async function renderPost(m, caption) {
  const source = new Image();
  source.src = assets.post;
  await source.decode();
  const c = document.createElement("canvas"),
    g = c.getContext("2d");
  const w = 1680,
    bodyW = 725,
    script = 'KaiTi,STKaiti,"Microsoft Yahei",serif';
  const seg =
    typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh", { granularity: "grapheme" }) : null;
  const split = (s) => (seg ? Array.from(seg.segment(s), (x) => x.segment) : Array.from(s));
  const wrap = (sz) => {
    g.font = sz + "px " + script;
    const rows = [];
    for (const paragraph of m.text.trim().split("\n")) {
      let line = "";
      for (const token of split(paragraph)) {
        if (line && g.measureText(line + token).width > bodyW) {
          const units = split(line),
            tail = units.at(-1);
          if (units.length > 1 && (/[，。！、；：？…)）》」]/.test(token) || /[（「《]/.test(tail))) {
            rows.push(units.slice(0, -1).join(""));
            line = tail;
          } else {
            rows.push(line);
            line = "";
          }
        }
        line += token;
      }
      rows.push(line);
    }
    return rows;
  };
  let sz = 36,
    rows = wrap(sz);
  while (sz > 27 && rows.length * sz * 1.6 > 463) {
    sz -= 2;
    rows = wrap(sz);
  }
  const lineH = Math.ceil(sz * 1.6),
    height = Math.max(890, 410 + rows.length * lineH);
  c.width = w;
  c.height = height;
  const text = (v, x, y, f, color, align = "left", max = bodyW) => {
    g.font = f;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(v, x, y, max);
  };
  g.fillStyle = "#fff4dc";
  g.fillRect(0, 0, w, height);
  for (let x = -height - 100; x < w; x += 172) {
    for (const [dx, color] of [
      [0, "#b84b3e"],
      [86, "#386480"],
    ]) {
      g.beginPath();
      g.moveTo(x + dx + height, 0);
      g.lineTo(x + dx, height);
      g.strokeStyle = color;
      g.lineWidth = 34;
      g.stroke();
    }
  }
  const paper = g.createRadialGradient(1160, 235, 60, 1111, 370, 1270);
  paper.addColorStop(0, "#fffbed");
  paper.addColorStop(1, "#f3dfbb");
  g.fillStyle = paper;
  g.fillRect(14, 14, w - 28, height - 28);
  const cell = (image, pic, x, y, size) => {
    const a = image.width / 2,
      b = image.height / 2;
    g.drawImage(image, (pic % 2) * a + 2, Math.floor(pic / 2) * b + 2, a - 4, b - 4, x, y, size, size);
  };
  cell(source, m.pic, 46, 45, 763);
  text("RAINWAVE    /    POST", 47, 855, "24px Georgia", "#845a3e");
  text(caption + "   •   0" + (m.pic + 1), 804, 855, "26px " + script, "#845a3e", "right");
  const ox = 877;
  text(
    (m.date || mailDate()) + (m.demo ? "    ·   示例" : ""),
    ox,
    111,
    "26px Georgia, " + script,
    "#895f40",
  );
  text("致 湖 边 的 你", ox, 188, "bold 44px " + script, "#453428");
  g.save();
  g.translate(1539, 136);
  g.rotate(0.105);
  g.strokeStyle = "#b79768";
  g.lineWidth = 6;
  g.setLineDash([6, 5]);
  g.strokeRect(-64, -64, 128, 128);
  cell(source, m.pic, -55, -55, 110);
  g.restore();
  g.save();
  g.translate(1462, 167);
  g.rotate(-0.31);
  g.globalAlpha = 0.86;
  g.lineWidth = 2;
  g.strokeStyle = "#9f422c";
  for (const r of [45, 50]) {
    g.beginPath();
    g.arc(0, 0, r, 0, 2 * Math.PI);
    g.stroke();
  }
  for (const y of [-10, 0, 10]) {
    g.beginPath();
    g.moveTo(-125, y);
    g.bezierCurveTo(-104, y - 13, -88, y + 11, -60, y);
    g.stroke();
  }
  text("湖 畔", 0, -3, "bold 24px " + script, "#9f422c", "center");
  text("R  W", 0, 25, "19px Georgia", "#9f422c", "center");
  g.restore();
  rows.forEach((v, i) => {
    const y = 282 + i * lineH;
    text(v, ox, y, sz + "px " + script, "#443026");
    g.fillStyle = "#d9c5a2";
    g.fillRect(ox, y + 13, bodyW, 1.5);
  });
  text(
    "——  " + (m.name.trim() || "湖边旅人"),
    1602,
    Math.max(620, 342 + rows.length * lineH),
    "36px " + script,
    "#86452f",
    "right",
  );
  const blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "RainWave-" + caption + ".png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
}

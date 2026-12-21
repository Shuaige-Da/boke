// A small, independent canvas keeps interactive demos cheap while the main scene sleeps.
function sketch(canvas, mode, setting, t) {
  if (!canvas || mode === 2) return;
  const c = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height;
  let seed = 40;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  }
  function pixel(x, y, a, b, col) {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), a, b);
  }
  function ramp(y, height, top, bottom) {
    const g = c.createLinearGradient(0, y, 0, y + height);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    pixel(0, y, w, height, g);
  }
  const clock = mode === 1 ? setting / 60 : 14;
  const night = clock < 6 || clock >= 18;
  const phase = ((clock + 6) % 12) / 12;
  const level = sin(phase * PI);
  const light = night ? 0 : ease(level * 2.3);
  const blend = (a, b) => "rgb(" + a.map((k, i) => Math.round(k + (b[i] - k) * light)).join(",") + ")";
  const sky = night ? "#101638" : blend([100, 59, 134], [81, 156, 224]);
  const haze = night ? "#6a669e" : blend([255, 148, 83], [249, 231, 184]);
  ramp(0, h, sky, haze);
  if (night)
    for (let i = 0; i < 110; i++)
      pixel(random() * w, random() * h * 0.48, 1, 1, i % 4 ? "#d4dffa" : "#fff2b5");
  const x = 19 + (w - 38) * phase,
    y = h * (0.46 - 0.35 * level),
    r = 10;
  const disc = night ? "#ffedd4" : "#fff2af";
  const glow = c.createRadialGradient(x, y, 7, x, y, 30);
  glow.addColorStop(0, night ? "#9aacf774" : "#ffd15285");
  glow.addColorStop(1, "#ffc86600");
  pixel(x - 31, y - 31, 62, 62, glow);
  for (let i = -r; i <= r; i++) {
    let len = Math.round(Math.sqrt(r * r - i * i));
    pixel(x - len, y + i, 2 * len, 1, disc);
  }
  for (let j = 0; j < 3; j++) {
    const shade = (night ? ["#45446e", "#2f335f", "#1a2341"] : ["#7794ae", "#406f89", "#245663"])[j];
    for (let u = 0; u < w; u++) {
      const v = Math.round(
        69 +
          j * 14 +
          11 * sin(u * 0.029 + j * 3) +
          6 * sin(u * 0.047 - j * 4) +
          2 * sin(u * 0.28) +
          random() * 2,
      );
      pixel(u, v, 1, h - v, shade);
      if (!j && v < 63)
        pixel(u, v, 1, 1 + Math.floor((63 - v) * 0.47 + random() * 2), night ? "#8088b4" : "#ffedd2");
      if (j === 2 && u % 6 === 0)
        for (let i = 0; i < 10; i++) pixel(u - (i >> 2), v - 9 + i, 1 + (i >> 2) * 2, 1, shade);
    }
  }
  if (mode === 1) {
    ramp(106, h - 106, night ? "#474878" : "#5aaabf", night ? "#151934" : "#226a89");
    for (let j = 0; j < 155; j++) {
      const v = random(),
        u = x + (random() - 0.5) * (13 + v * 60);
      c.globalAlpha = 0.44 + 0.36 * sin(t * 2.5 + j);
      pixel(u, 107 + v * (h - 108), 2 + random() * 9, 1, disc);
    }
    c.globalAlpha = 1;
  } else {
    ramp(106, h - 106, "#a7bf49", "#305632");
    const power = setting / 100;
    for (let j = 0; j < 560; j++) {
      const u = random() * w,
        v = 111 + random() * (h - 104),
        f = (v - 106) / (h - 106),
        len = 4 + random() * 38 * f;
      const a = u * 0.052 + v * 0.032 - t * (1 + power * 2);
      const offset = len * (0.04 + power * (0.52 + 0.35 * sin(a) + 0.16 * sin(a * 1.73)));
      const color = ["#386436", "#678b2a", "#c5cf54", "#98b339"][j % 4];
      for (let i = 0; i < len; i++) pixel(u + offset * (i / len) ** 1.6, v - i, 1, 1, color);
      if (j % 5 === 0) {
        pixel(u + offset - 1, v - len, 3, 2, ["#ffda3c", "#fcf3d2", "#fda2b8"][j % 3]);
        pixel(u + offset, v - len, 1, 1, "#e78833");
      }
    }
  }
}

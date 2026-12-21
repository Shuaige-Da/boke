// A local-clock day, not an ephemeris. All keyframes join at midnight.
function localHour() {
  let d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}
function skyLayer(scene, land) {
  const canvas = document.createElement("canvas");
  canvas.width = 1672;
  canvas.height = 390;
  const ctx = canvas.getContext("2d"),
    tex = PIXI.Texture.from(canvas),
    sky = scene.addChild(new PIXI.Sprite(tex));
  const stops = [
    [0, "050c2d", "263d77", "334581", "5a6095"],
    [4.8, "101738", "564d8d", "405188", "756397"],
    [5.8, "5d5599", "ffac97", "ac818f", "ffb7a5"],
    [6.6, "6d8dd3", "ffdfa7", "ffcca6", "ffcbba"],
    [8.5, "74b5f4", "ffebc3", "fff2d6", "fff2da"],
    [11, "579ff7", "e7f4ff", "ffffff", "ffffff"],
    [15, "629ff4", "f9e4cf", "ffffff", "ffffff"],
    [16.8, "6496df", "ffe89b", "ffedc6", "ffecdb"],
    [17.8, "88579e", "ff994d", "f89a75", "ff9990"],
    [18.4, "443474", "ff8070", "ac6b85", "f08891"],
    [19.4, "151949", "765295", "515093", "86558f"],
    [21, "081138", "274885", "394c88", "5f6399"],
    [24, "050c2d", "263d77", "334581", "5a6095"],
  ].map(([h, ...colors]) => [h, ...colors.map((v) => v.match(/../g).map((x) => parseInt(x, 16)))]);
  const specks = Array.from({ length: 475 }, (_, i) => [
    Math.random() * 1672,
    Math.random() * 183,
    Math.random(),
    i * 67,
  ]);
  let last = "",
    night = 0,
    solarX = 0,
    solarY = 0;
  function key(h, k) {
    let i = 1;
    while (i < stops.length - 1 && stops[i][0] < h) i++;
    const a = stops[i - 1],
      b = stops[i],
      f = ease((h - a[0]) / (b[0] - a[0]));
    return a[k].reduce((v, c, j) => v * 256 + Math.round(c + (b[k][j] - c) * f), 0);
  }
  function paint(h, left, width, top, time, clouds, hut, people, fx) {
    const view = world.inside;
    const id = [view, Math.floor(h * 360), left, width, top].join("-");
    if (last === id) return;
    last = id;
    const color = (k) => "#" + key(h, k).toString(16).padStart(6, "0");
    const daylight = h >= 6 && h < 18;
    const phase = ((h + 18) % 12) / 12;
    night = 1 - ease((h - 4.8) / 2.2) * ease((19.7 - h) / 2.3);
    world.night = night;
    const warm = Math.max(0, 1 - Math.min(Math.abs(h - 6), Math.abs(h - 18)) / 2.1);
    const tint = key(h, 3);
    land.tint = tint;
    hut.tint = tint;
    people.tint = night > 0.72 ? 0x8a93c9 : tint;
    fx.tint = tint;
    clouds.forEach((s) => {
      s.tint = key(h, 4);
      s.alpha = 1 - night * 0.64;
    });
    ctx.clearRect(0, 0, 1672, 390);
    ctx.save();
    if (view) ctx.scale(1, 1.45);
    const skyColor = ctx.createLinearGradient(0, 0, 0, 204);
    skyColor.addColorStop(0, color(1));
    skyColor.addColorStop(1, color(2));
    ctx.fillStyle = skyColor;
    ctx.fillRect(0, 0, 1672, 248);
    for (const [x, y, r, p] of specks) {
      const b = night * clamp(1 - y / 290) * (0.35 + r * 0.68);
      ctx.globalAlpha = b;
      ctx.fillStyle = "#fffff3";
      ctx.fillRect(x, y, r > 0.84 ? 2 : 1, 2);
      if (r > 0.967) {
        ctx.fillRect(x - 3, y + 0.6, 8, 1);
        ctx.fillRect(x + 0.6, y - 3, 1, 8);
      }
    }
    ctx.globalAlpha = 1;
    const fade = 0.3 + 0.7 * ease(phase * 23) * ease((1 - phase) * 23);
    solarX = left + width * (view ? 0.1 + 0.8 * phase : 0.055 + 0.89 * phase);
    solarY = top + (157 - top) * (0.98 - 0.46 * sin(PI * phase));
    // Keep the disc clear of the main navigation at noon on a cropped display.
    const visible = 941 - 2 * top,
      rad = Math.min(29, width * 0.043);
    solarY = Math.max(solarY, top + Math.min(106, (visible * 63) / innerHeight + rad * 0.4));
    if (view) {
      solarY = 164 - 69 * sin(PI * phase);
      ctx.restore();
      ctx.save();
      solarY *= 1.45;
    }
    if (width < 800) solarY = Math.max(solarY, top + 105);
    const x = Math.round(solarX),
      y = Math.round(solarY);
    function glow(radius, col, alpha) {
      let grad = ctx.createRadialGradient(x, y, rad * 0.5, x, y, radius);
      grad.addColorStop(0, col);
      grad.addColorStop(1, "rgba(255,248,224,0)");
      ctx.globalAlpha = alpha * fade;
      ctx.fillStyle = grad;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    glow(rad * 5.1, daylight ? "#ffda6a" : "#779eff", daylight ? 0.59 : 0.25);
    glow(rad * 2.05, daylight ? "#fffbb5" : "#bee8ff", 0.63);
    ctx.globalAlpha = fade;
    ctx.fillStyle = daylight ? "#ffffd8" : "#fff9dc";
    for (let dy = -rad; dy <= rad; dy += 2) {
      const dx = 2 * Math.round(Math.sqrt(rad * rad - dy * dy) / 2);
      ctx.fillRect(x - dx, y + dy, dx * 2, 2);
    }
    world.orb = { x, y, daylight };
    if (!daylight) {
      ctx.fillStyle = "#d1d4ce";
      ctx.globalAlpha = 0.78 * fade;
      for (const [u, v, r] of [
        [-0.42, -0.3, 0.22],
        [-0.3, 0.36, 0.13],
        [0.42, 0.36, 0.25],
        [0.12, 0.14, 0.1],
        [0.44, -0.46, 0.1],
      ]) {
        ctx.beginPath();
        ctx.arc(x + u * rad, y + v * rad, r * rad, 0, 2 * PI);
        ctx.fill();
      }
    }
    // The light dissolves through atmospheric haze above the ridgeline.
    ctx.globalCompositeOperation = "destination-in";
    ctx.globalAlpha = 1;
    let grad = ctx.createLinearGradient(0, view ? 236 : 145, 0, view ? 286 : 199);
    grad.addColorStop(0, "#fff");
    grad.addColorStop(1, "#fff0");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1672, 390);
    ctx.restore();
    tex.update();
  }
  function lights(g, hut, t) {
    const x = hut.x,
      y = hut.y,
      s = hut.scale.x;
    function glow(x, y, r, c) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, c);
      gr.addColorStop(1, "#ff9d3200");
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.save();
    g.globalAlpha = night;
    g.globalCompositeOperation = "lighter";
    if (hut.visible)
      for (const d of [42, 81]) {
        const xx = x + d * s,
          yy = y + 91 * s;
        glow(xx, yy, 45 * s, "#ff9b37a6");
        g.fillStyle = "#fff1a8";
        for (let i of [-1, 1])
          for (let j of [-1, 1])
            g.fillRect(xx + (i * 4 - 2.5) * s, yy + (j * 5 - 3.5) * s, s * 5, s * 7);
      }
    if (world.season < 2)
      for (const [u, v, q, p] of specks.slice(0, 62)) {
        const flash = Math.max(0, sin(t * 1.7 + p));
        g.globalAlpha = night * flash * 0.8;
        const yy = (world.inside ? 735 + v * 0.72 : 605 + v * 1.65) + 9 * sin(t * 1.18 + p),
          xx = u + 19 * cos(t * 0.72 + p);
        glow(xx, yy, 10, "#f4ff6f9c");
        g.fillStyle = "#ffffb9";
        g.fillRect(xx, yy, 2.6, 2.6);
      }
    for (const [u, v, r, p] of specks.slice(0, 120)) {
      if (v > 138) continue;
      g.globalAlpha = night * clamp(sin(t * 2.3 + p)) * 0.94;
      g.fillStyle = "#fffcf1";
      g.fillRect(u, v, r > 0.75 ? 2.1 : 1.5, 2);
    }
    const cx = world.inside ? clamp(solarX, 160, 1490) : clamp(solarX, 762, 1150);
    for (let i = 0; i < 60; i++) {
      const j = i * 8.26,
        l = sin(j) * ((i % 8) * 5 + 12);
      g.globalAlpha = (0.27 + night * 0.35) * clamp(sin(t * 2 + j));
      g.fillStyle = "#fffcd6";
      g.fillRect(cx + l, world.inside ? 465 + i * 1.55 : 423 + (i % 29), 3 + (i % 8), 1.6);
    }
    g.restore();
  }
  return { paint, lights };
}

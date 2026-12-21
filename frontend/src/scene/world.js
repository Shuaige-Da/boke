const world = {
  inside: ["#home", "#loft", "#read", "#articles", "#links", "#messages"].includes(location.hash) || location.hash.startsWith("#post/"),
  wind: 1,
  paused: matchMedia("(prefers-reduced-motion: reduce)").matches,
  low: false,
  ready: false,
};
async function makeWorld() {
  const images = {},
    pictures = Object.create(null);
  await Promise.all(
    Object.entries(assets)
      .filter(
        ([name]) =>
          !["land", "window", "desk", "loft", "prints", "room", "post"].includes(name) &&
          !/(Land|Window)$/.test(name),
      )
      .map(async ([k, url]) => {
        let img = new Image();
        img.src = url;
        await img.decode();
        images[k] = img;
        pictures[k] = PIXI.Texture.from(img);
      }),
  );
  const layers = makeSeasonLayers(images, pictures),
    weather = weatherLayer();
  await layers.load(requestedSeason < 0 ? calendarSeason() : requestedSeason);
  const root = document.getElementById("world");
  const app = new PIXI.Application({
    autoStart: false,
    antialias: false,
    backgroundColor: 0x89baf2,
    powerPreference: "low-power",
    resolution: 1,
    hello: false,
  });
  root.replaceChildren(app.view);
  const scene = app.stage.addChild(new PIXI.Container()),
    W = 1672,
    H = 941;
  const { sin, cos, PI, round, max, min } = Math;
  let seed = 32815;
  function rand() {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  }
  function add(name, x = 0, y = 0, to = scene) {
    const sprite = to.addChild(new PIXI.Sprite(pictures[name]));
    sprite.position.set(x, y);
    return sprite;
  }
  const land = add(backgroundKey(world.season, world.inside)),
    sky = skyLayer(scene, land);
  let clouds = [add("clouds", -W), add("clouds")];
  const hut = add("hut"),
    actor = actors(scene, images),
    people = actor.sprite;
  const fg = document.createElement("canvas");
  // 花草和光晕是透明叠层，窄屏无需按桌面尺寸重复上传两张纹理。
  const fxScale = innerWidth <= 800 ? 0.5 : 0.75;
  fg.width = Math.ceil(W * fxScale);
  fg.height = Math.ceil(H * fxScale);
  const g = fg.getContext("2d");
  g.scale(fxScale, fxScale);
  const tex = PIXI.Texture.from(fg);
  const motion = scene.addChild(new PIXI.Sprite(tex));
  motion.width = W;
  motion.height = H;
  let left = 0,
    right = W,
    top = 0,
    bottom = H,
    width = W,
    person = 560,
    house = 1270,
    t = 0,
    windT = 0,
    breeze = 0,
    catT = 0,
    tailStep = 0;
  let mouseX = -500,
    mouseY = 0,
    pet = 0,
    zoom = 1;
  const lights = document.createElement("canvas");
  lights.width = fg.width;
  lights.height = fg.height;
  const beam = lights.getContext("2d");
  beam.scale(fxScale, fxScale);
  const shine = scene.addChild(new PIXI.Sprite(PIXI.Texture.from(lights)));
  shine.width = W;
  shine.height = H;
  let windowView;
  world.prepare = layers.prepare;
  let u = world.inside ? 1 : 0,
    ground = 653,
    zy = 1;
  const grass = [],
    butterflies = [],
    birds = [],
    glints = [],
    pollen = [];
  const green = [
    "#345b20",
    "#96bb27",
    "#c7cc32",
    "#ccde50",
    "#e3d04b",
    "#76a523",
    "#aece2c",
    "#4f8122",
    "#b3a820",
    "#579538",
  ];
  const petals = ["#fff9ed", "#ffc128", "#fff5ed", "#f47999", "#f2e7af", "#c397f1"];
  for (let i = 0; i < 1950; i++) {
    const x = rand() * W,
      k = rand(),
      y = 553 + 445 * k ** 0.7,
      len = (3 + 76 * k) * (rand() * 0.96 + 0.33);
    grass.push([
      x,
      y,
      len,
      rand() * 0.46 + 0.27,
      green[i % 10],
      rand() * PI * 2,
      rand() < 0.115 ? petals[i % 6] : 0,
      rand(),
    ]);
  }
  grass.sort((a, b) => a[1] - b[1]);
  for (let i = 0; i < 240; i++) glints.push([rand(), rand(), rand(), rand() * 15]);
  for (let i = 0; i < 125; i++) pollen.push([rand(), rand(), rand(), rand() * 25]);
  for (let i = 0; i < 10; i++) butterflies.push([rand(), rand(), rand(), i * 9]);
  for (let i = 0; i < 7; i++) birds.push([12 + i * 18, 10 * Math.abs(i - 3) + rand() * 6, rand() * 4]);
  function fit() {
    const w = innerWidth,
      h = innerHeight;
    let d = Math.min(1.6, devicePixelRatio, 2160 / w, 1500 / h);
    app.renderer.resize(round(w * d), round(h * d));
    zoom = Math.max(app.view.width / W, app.view.height / H);
    const inside = world.inside;
    land.texture = pictures[backgroundKey(world.season, inside)];
    land.width = W;
    land.height = H;
    hut.visible = !inside;
    if (inside) {
      zy = app.view.height / H;
      zoom = max(app.view.width / W, zy * 0.975);
      width = app.view.width / zoom;
      left = clamp(485 - width * 0.343, 0, W - width);
      top = 0;
      // With the portable frame, keep the old sill outside the cropped area.
      if (width < 1630) {
        const span = width;
        width = min(1190, span);
        zoom = app.view.width / width;
        zy = app.view.height / (width < 1010 ? 823 : 868);
        left = clamp(466 - width * 0.343, 114, 1310 - width);
      } else {
        width = W;
        zoom = app.view.width / W;
        left = 0;
      }
    } else {
      zy = min(zoom, app.view.height / 690);
      width = app.view.width / zoom;
      left = (W - width) / 2;
      top = min(55, (H - app.view.height / zy) / 2);
    }
    right = left + width;
    bottom = top + app.view.height / zy;
    let hs = min(1, width / 1090 + 0.075);
    house = min(1270, right - 218 * hs - width * 0.085);
    hut.scale.set(hs);
    hut.position.set(house, 548 - hs * 115);
    person = inside ? 466 : left + width * 0.335;
    ground = inside ? 606 : 653;
    people.position.set(person, ground);
    const size = inside ? 0.8 : min(1, width / 990 + 0.31);
    people.scale.set((size * zy) / zoom, size);
    const ux = innerWidth / width,
      uy = innerHeight / (bottom - top);
    const boxes = { hut: [house + 107 * hs, hut.y + 59 * hs, 215 * hs, 111 * hs] };
    for (const [id, [x, y, w, h]] of Object.entries(boxes)) {
      const box = document.documentElement.style;
      box.setProperty("--" + id + "X", (x - left) * ux + "px");
      box.setProperty("--" + id + "Y", (y - top) * uy + "px");
      box.setProperty("--" + id + "W", Math.max(38, w * ux) + "px");
      box.setProperty("--" + id + "H", Math.max(44, h * uy) + "px");
    }
    render();
  }
  function pointer(e) {
    mouseX = left + (e.clientX * width) / innerWidth;
    mouseY = top + (e.clientY * (bottom - top)) / innerHeight;
  }
  window.addEventListener("pointermove", pointer);
  function dot(x, y, w, h, c, a = 1) {
    g.fillStyle = c;
    g.globalAlpha = a;
    g.fillRect(round(x), round(y), w, h);
  }
  function stroke(x, y, u, v, c, w, a = 1) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.globalAlpha = a;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.stroke();
  }
  function drawWind() {
    const rate = world.wind;
    const gold = ["#bc6826", "#edad3d", "#ca6724", "#fed170", "#993918", "#f2b53b"];
    const lush = ["#135338", "#368132", "#849b22", "#e8c331", "#297336", "#649b25"];
    // A gust propagates across the hill. Every stem has a fixed base and a softer tip.
    for (let i = 0; i < grass.length; i++) {
      const [x, y, len, tilt, col, p, flower, q] = grass[i];
      if (x < left - 105 || x > right + 30 || y > bottom + len || (!flower && world.low && i % 2))
        continue;
      if (y < 664 && x > person - 43 && x < person + 86 && y < 646) continue;
      if (y < 637 && x > house - 50 && x < house + 210 && y < 573) continue;
      const depth = (y - 540) / 420;
      const phase = 0.013 * x + 0.016 * y - windT * 2.36;
      const bend =
        (sin(phase) + 0.47 * sin(phase * 1.9 + q * 2) + 0.23 * cos(p + windT * 3)) *
        (0.115 + rate * 0.135);
      const force = Math.max(0, 1 - (Math.abs(x - mouseX) + Math.abs(y - mouseY) * 0.6) / 115);
      const lean = tilt + bend + force * 0.42;
      const u = x + len * lean,
        v = y - len * (1 - 0.31 * lean * lean);
      g.lineWidth = (0.82 + depth * 1.5) * (flower ? 0.8 : 1);
      g.globalAlpha = 0.46 + q * 0.41;
      g.strokeStyle = world.season === 2 ? gold[i % 6] : world.season === 1 ? lush[i % 6] : col;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + len * lean * 0.27, y - len * 0.63, u, v);
      g.stroke();
      if (!flower && q < 0.27) stroke(u, v, u - len * lean * 0.21, v + len * 0.15, "#fff5a6", 1.5, 0.84);
      if (flower && world.season !== 2) {
        const r = 0.78 + 3.7 * depth * q;
        if (flower === "#c397f1") {
          for (let j = 0; j < 5; j++)
            dot(
              u + j * lean * r * 0.95 - r * (1 + (j % 2)),
              v - j * r * 1.8,
              r * 2,
              r * 1.7,
              j < 2 ? "#9455b7" : flower,
              0.9,
            );
        } else {
          for (let j = 0; j < 6; j++)
            dot(
              u + r * 1.85 * cos(j * 1.047 + p) - r * 0.7,
              v + r * 1.2 * sin(j * 1.047 + p) - r * 0.65,
              1.6 * r,
              1.35 * r,
              flower,
              0.95,
            );
          dot(
            u - r * 0.8,
            v - r * 0.65,
            r * 1.55,
            r * 1.3,
            flower === "#ffc128" ? "#ca7522" : "#ffb629",
          );
        }
      }
    }
  }
  // The lens eases in on a chosen point. The actor and the meadow use nearer depth planes.
  function camera() {
    const w = app.view.width,
      h = app.view.height;
    const a = world.inside ? 0 : ease(u / 0.64),
      k = world.inside ? ease((1 - u) / 0.64) : 0;
    const d = 1 + a * 1.3 + k * 0.09;
    const fx = clamp((925 - left) / width, 0.48, 0.56),
      fy = 0.47;
    scene.scale.set(zoom * d, zy * d);
    scene.position.set(
      -left * zoom * d + w * ((0.5 - fx * d) * a + (1 - d) * 0.5 * (1 - a)),
      -top * zy * d + h * ((0.5 - fy * d) * a + (1 - d) * 0.5 * (1 - a)),
    );
    people.x = person - a * 73;
    people.y = ground + a * 30;
    motion.y = a * 16;
    for (const s of clouds) s.y = a * 15 + (world.inside ? 67 : 0);
    if (world.inside && !windowView) windowView = interior(app.stage, images);
    windowView?.layout(w, h, u);
  }
  function render(delta = 0) {
    g.clearRect(0, 0, W + 1, H + 1);
    sky.paint(world.hour ?? localHour(), left, width, top, t, clouds, hut, people, motion);
    camera();
    beam.clearRect(0, 0, W + 1, H + 1);
    sky.lights(beam, hut, t);
    shine.texture.update();
    actor.step(delta, t, Math.floor(tailStep) % 24);
    clouds[0].x = ((windT * 3.8) % W) - W;
    clouds[1].x = clouds[0].x + W;
    if (world.inside) {
      water(g, t, windT, left, width);
      if (world.cast) {
        const a = world.cast,
          dx = people.scale.x,
          dy = people.scale.y;
        const tx = person + world.tip.x * dx,
          ty = ground + world.tip.y * dy;
        const x = person + 255 * dx,
          y = ground + 15 + sin(t * 4) * 3;
        g.save();
        g.globalAlpha = a;
        g.lineWidth = 1.4;
        g.strokeStyle = "#fffbdbde";
        g.beginPath();
        g.moveTo(tx, ty);
        g.quadraticCurveTo(tx + 65, ty + 14, x, y);
        g.stroke();
        dot(x - 2, y, 5, 6, "#ff643c", a);
        dot(x - 2, y + 6, 5, 3, "#fff4d5", a);
        g.globalAlpha = a * (1 - (t % 2) / 2);
        g.beginPath();
        g.ellipse(x, y + 9, 7 + (t % 2) * 14, 1 + (t % 2) * 2, 0, 0, 2 * PI);
        g.stroke();
        g.restore();
      }
    } else
      for (const [a, b, c, p] of glints) {
        const y = 416 + a * 43,
          x = 956 + (b - 0.5) * 640 * Math.sqrt(1 - (a * 2 - 1) ** 2) + 4 * sin(t + p);
        const intensity = max(0, sin(t * (2.2 + c * 2) + p * 7)) ** 4;
        dot(x, y, 3 + c * 13, 1.8, c > 0.22 ? "#fffdd9" : "#447d9c", intensity * 0.79);
        if (c > 0.87 && intensity > 0.65) dot(x + 5, y - 3, 2, 8, "#ffffec", intensity * 0.79);
      }
    if (!world.inside)
      for (let n = 0; n < 22; n++) {
        const a = (n / 22 + t * 0.112) % 1;
        let x = hut.x + 136 * hut.scale.x + a * a * 61 + sin(n * 7 + 5 * a) * a * 9,
          y = hut.y + 4 * hut.scale.x - a * 108;
        dot(x - 2, y, 6 + round(a * 15), 6 + round(6 * a), "#fff6e8", 0.16 * (1 - a));
      }
    if (world.night < 0.76)
      for (const [x, y, a] of birds) {
        let u = -210 + (width + 400) * ((0.49 + t * 0.029) % 1) + left + x,
          v = (world.inside ? 161 : 93) + y + 8 * sin(0.68 * t + a),
          wing = sin(5 * t + a) * 4;
        stroke(u - 5, v - wing, u, v, "#22375e", 1.65, 0.88);
        stroke(u, v, u + 6, v - wing - 1, "#22375e", 1.65, 0.88);
      }
    if (!world.inside && world.season !== 3) {
      drawWind();
      if (world.season !== 2 && world.night < 0.68)
        for (const [x, y, q, p] of butterflies) {
          let u = left + width * x + 34 * sin(t * 0.91 + p) + 12 * cos(t * 1.42 + p),
            v = 586 + y * 217 + 24 * cos(t * 1.33 + p) + 4 * sin(t * 5 + p);
          let w = 1 + Math.abs(sin(t * 11 + p)) * 6;
          let c = q > 0.55 ? "#fff0b2" : "#fff9ed";
          dot(u - w, v - 3, w, 4, c);
          dot(u + 2, v - 4, w, 5, c);
          dot(u, v, 2, 3, "#7c4323");
          dot(u - w / 2, v + 1, w * 0.65, 2, "#ffcb82");
        }
      for (const [a, b, c, p] of pollen) {
        const k = (a + t * (0.027 + 0.012 * c)) % 1;
        const x = left + width * k,
          y = 555 + b * 397 + 15 * sin(t * 0.9 + p) - k * 98;
        dot(x, y, 1 + round(c * 2), 2, "#fff7ca", 0.57 + 0.4 * sin(1.9 * t + p));
      }
    }
    g.globalAlpha = 1;
    if (world.season === 3 && !world.inside) snowyHut(g, hut);
    weather(g, t, windT, left, width);
    g.globalAlpha = 1;
    tex.update();
    app.render();
  }
  function step(dt) {
    t += dt;
    windT += dt * world.wind;
    tailStep += dt * (5.7 + 5.6 * sin(0.86 * t));
    render(dt);
  }
  let last = performance.now();
  function loop(now) {
    if (world.reading || world.attic || world.admin || document.hidden) {
      setTimeout(() => requestAnimationFrame(loop), 250);
      return;
    }
    let diff = now - last;
    if (world.paused && diff > 1000 && !document.hidden) {
      last = now;
      render();
    }
    if (
      !world.paused &&
      !world.test &&
      diff >= (world.low ? 63 : 31)
    ) {
      last = now;
      step(min(0.1, diff / 1000));
    }
    if (world.paused) setTimeout(() => requestAnimationFrame(loop), 200);
    else requestAnimationFrame(loop);
  }
  window.addEventListener("resize", fit);
  world.setSeason = async (value) => {
    if (!(await layers.load(value))) return false;
    const fade = !world.paused && !world.attic && !world.reading && !world.admin;
    let old;
    if (fade) {
      old = document.createElement("canvas");
      world.capture(old);
      old.className = "seasonFade";
      root.appendChild(old);
    }
    fit();
    layers.release();
    if (fade) {
      const anim = old.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 720,
        easing: "ease-in-out",
      });
      anim.finished.finally(() => old.remove());
    }
    return true;
  };
  world.paint = () => render();
  world.visit = async (inside) => {
    if (!pictures[backgroundKey(world.season, inside)]) await layers.prepare(inside);
    world.inside = inside;
    u = inside ? 1 : 0;
    document.body.dataset.place = inside ? "window" : "meadow";
    fit();
  };
  world.lens = (v) => {
    u = v;
    camera();
    app.render();
  };
  world.capture = (canvas) => {
    app.render();
    canvas.width = app.view.width;
    canvas.height = app.view.height;
    canvas.getContext("2d").drawImage(app.view, 0, 0);
  };
  fit();
  world.ready = true;
  world.step = step;
  world.mode = app.renderer.type === PIXI.RENDERER_TYPE.WEBGL ? "WebGL" : "Canvas";
  requestAnimationFrame(loop);
}
makeWorld().catch((e) => {
  console.error(e);
  document.getElementById("world").style.backgroundImage = "url(" + assets.land + ")";
});

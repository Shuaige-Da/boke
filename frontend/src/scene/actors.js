// Native-size articulated sprites, measured from the grass line at the boy's feet.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
const envelope = (p, a = 0.19, b = 0.78) => ease(p / a) * ease((1 - p) / (1 - b));
const { sin, cos, PI } = Math;
const moves = {
  boy: [
    ["wave", "挥挥手", 3.3],
    ["stretch", "伸个懒腰", 4.3],
    ["point", "指向远山", 4],
    ["sit", "坐看湖水", 9],
    ["fish", "钓鱼", 12],
    ["pet", "摸摸小猫", 5.4],
  ],
  cat: [
    ["hunt", "扑蝴蝶", 3.6],
    ["wash", "洗洗脸", 4.8],
    ["nap", "蜷起打盹", 8],
    ["pet", "蹭蹭手心", 5.4],
  ],
};
function actors(scene, images) {
  const surface = document.createElement("canvas");
  surface.width = 280;
  surface.height = 259;
  const c = surface.getContext("2d"),
    tx = PIXI.Texture.from(surface),
    sprite = scene.addChild(new PIXI.Sprite(tx));
  c.translate(115, 231);
  sprite.pivot.set(115, 231);
  c.imageSmoothingEnabled = false;
  const outfit = wardrobe(c);
  const all = Object.fromEntries(
    Object.values(moves)
      .flat()
      .map(([id, label, len]) => [id, len]),
  );
  const state = { boy: { next: 4.5 }, cat: { next: 2.5 } };
  const rounded = (x, y, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * PI);
    c.fill();
  };
  function link(x, y, i, j, w, color) {
    c.lineWidth = w;
    c.lineCap = "round";
    c.strokeStyle = color;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(i, j);
    c.stroke();
  }
  function place(name, x, y, pivotX = 0, pivotY = 0, rot = 0) {
    c.save();
    c.translate(Math.round(x), Math.round(y));
    c.rotate(rot);
    c.drawImage(images[name], -pivotX, -pivotY);
    c.restore();
  }
  // Pelvis is the parent of the jacket. Shoulder, elbow and wrist stay in jacket space.
  const mix = (a, b, f) => a + (b - a) * f;
  const coatShape = new Path2D(
    "M-21 -61L-19 -83L-19 -99L-18 -112L-22 -115L-15 -129H17L20 -117L17 -111L18 -92L17 -82L20 -62L19 -57H-20Z",
  );
  function fabric(side, x, y, u, v, upper) {
    const len = Math.hypot(u - x, v - y),
      r = upper ? 7.6 : 7.1,
      end = upper ? 7 : 5.45;
    const dark = side < 0;
    c.save();
    c.translate(x, y);
    c.rotate(Math.atan2(v - y, u - x) - PI / 2);
    // Fold shading follows the sleeve, with a narrow rim of light.
    const grad = c.createLinearGradient(-r * side, 0, r * side, 0);
    const colors = dark
      ? ["#3d1915", "#582418", "#652719", "#702d1b", "#532018"]
      : ["#431b16", "#652615", "#86351a", "#a3451c", "#b95b23"];
    [0, 0.22, 0.52, 0.84, 1].forEach((pos, i) => grad.addColorStop(pos, colors[i]));
    c.beginPath();
    c.moveTo(-r, 0);
    c.bezierCurveTo(-r, -r * 1.22, r, -r * 1.22, r, 0);
    c.lineTo(r - 0.25, len * 0.45);
    c.lineTo(r - 1.1, len * 0.6);
    c.lineTo(r - 0.2, len * 0.67);
    c.lineTo(end, len);
    c.bezierCurveTo(end, len + end * 1.18, -end, len + end * 1.18, -end, len);
    c.lineTo(-r + 0.8, len * 0.68);
    c.lineTo(-r, len * 0.52);
    c.closePath();
    // Fade the seam where the near sleeve joins the back, leaving the outer edge crisp.
    const near = upper && !dark;
    if (near) {
      const seam = c.createLinearGradient(0, -r, 0, r);
      seam.addColorStop(0, "#63271735");
      seam.addColorStop(0.57, "#63271783");
      seam.addColorStop(1, "#401a16");
      c.strokeStyle = seam;
    } else c.strokeStyle = "#401a16";
    c.lineWidth = 1.35;
    c.stroke();
    c.fillStyle = grad;
    c.fill();
    c.clip();
    if (near) {
      const join = c.createRadialGradient(-3, -4, 0, -3, -4, 10);
      join.addColorStop(0, "#84341cf5");
      join.addColorStop(1, "#84341c00");
      c.fillStyle = join;
      c.fillRect(-r, -r, 2 * r, 2 * r + 4);
      c.globalAlpha = 0.54;
      link(2, -4, 5, -1, 1.8, "#ca6b2c");
      link(5, -1, 6, 2, 1.2, "#bd6028");
    }
    c.globalAlpha = 0.38;
    for (const [k, shift] of [
      [0.36, -1],
      [0.66, 1],
      [0.84, 2],
    ]) {
      let yy = len * k;
      link(side * (r - 1), yy - shift, -side * 3, yy + 2, 1.5, dark ? "#39100b" : "#4d1d13");
      link(side * (r - 2), yy - 1 - shift, 0, yy + 1, 1, dark ? "#9d4722" : "#d57f38");
    }
    c.restore();
  }
  function sleeve(side, a, b, len, free, turn = 0, gesture = "") {
    const sx = side * 16,
      sy = -109,
      ex = sx + side * 22 * sin(a),
      ey = sy + 22 * cos(a);
    const wx = ex + side * len * sin(b),
      wy = ey + len * cos(b);
    const cloth = world.season ? outfit.arm : fabric;
    cloth(side, sx, sy, ex, ey, true);
    cloth(side, ex, ey, wx, wy, false);
    c.save();
    c.translate(wx, wy);
    c.rotate(-side * b);
    if (!world.season) {
      link(-4, -2, 4, -2, 4.3, "#491e15");
      link(-3, -2, 3, -2, 2, "#6c2c19");
    }
    c.rotate(turn);
    if (free > 0) {
      c.globalAlpha = ease(free / 0.32);
      const reach = free * (gesture === "wave" ? 9 : 6);
      link(0, 0, 0, reach, 7.8, "#55291b");
      link(0, 0, 0, reach, 5.9, "#d69564");
      link(-2, 1, -3.6, reach * 0.66, 2.9, "#d49362");
      if (gesture === "point") link(-1, reach, -1, reach + free * 6, 2.6, "#e2a572");
      if (gesture === "wave") link(1, reach * 0.55, 1, reach + 1, 1.6, "#efb87b");
    }
    c.restore();
    return [wx, wy];
  }
  // Project the original shorts and calves along the bent leg, keeping the feet planted.
  function legs(hx, hy, sit, pet) {
    if (world.inside || world.season === 3) {
      c.fillStyle = world.inside ? "#38223066" : "#3d5f9144";
      c.beginPath();
      c.ellipse(22, 1, 62, 5.5, 0, 0, 2 * PI);
      c.fill();
    }
    c.save();
    c.fillStyle = "#151f34";
    c.beginPath();
    c.roundRect(hx - 17, hy - 1, 34, 13 - 2 * sit, 6);
    c.fill();
    c.restore();
    for (const side of [-1, 1]) {
      const sideR = side === 1;
      const hipX = hx + side * 9.8,
        hipY = hy + 2;
      const kx = side * (11 + sit * 10 + pet * 5) + pet * 3,
        ky = -22 + pet * 12 + sit * 9;
      const fx = side * (11 + sit * 2.8),
        fy = -2 - sit * 6;
      if (world.inside && world.season < 2) {
        link(fx, fy, fx + side * 3, fy + 3, 10, "#34212a");
        link(fx - side * 3, fy + 6, fx + side * 6, fy + 6, 2.4, "#c5a78e");
      }
      // Calf sits behind the rolled cuff even at the deepest point of the crouch.
      c.save();
      c.translate(kx, ky);
      c.rotate(-Math.atan2(fx - kx, fy - ky));
      const dist = Math.hypot(fx - kx, fy - ky);
      if (world.season >= 2) {
        link(0, -2, 0, Math.max(0, dist - 7), 16, "#121832");
        link(1, -1, 1, Math.max(0, dist - 8), 12, "#252d45");
        link(6, 0, 6, Math.max(0, dist - 9), 2, "#454962");
      } else c.drawImage(images.legs, sideR ? 31 : 10, 45, 9, 20, -5.5, -3, 11, dist + 5);
      c.restore();
      c.save();
      c.translate(hipX, hipY);
      c.rotate(-Math.atan2(kx - hipX, ky - hipY));
      const d = Math.hypot(kx - hipX, ky - hipY);
      c.beginPath();
      c.roundRect(-10.4, -3, 20.8, d + 5, [5, 5, 4, 4]);
      c.clip();
      c.fillStyle = "#17213a";
      c.fillRect(-11, -3, 22, d + 6);
      c.drawImage(images.legs, sideR ? 25 : 7, 9, 16, 35, -10.3, -2, 20.6, d + 4);
      c.restore();
      if (world.season >= 2) outfit.boot(side, fx, fy);
    }
  }
  function boy(id, p, t) {
    const move =
      id === "sit"
        ? envelope(p, 0.145, 0.87)
        : id === "fish"
          ? envelope(p, 0.115, 0.9)
          : envelope(p, 0.23, 0.77);
    const use = (key) => (id === key ? move : 0);
    const wave = use("wave"),
      stretch = use("stretch"),
      point = use("point");
    const sit = use("sit"),
      pet = use("pet"),
      fish = use("fish");
    const beat = sin(7 * PI * p - 1.8),
      reach = sin(p * 26),
      breath = sin(t * 1.98);
    const hx = wave * 1.6 + point * 2.5 + pet * 4 + fish * 1.4 + stretch * 1.2 * sin(p * PI * 2);
    const hy = -62 + sit * 51 + pet * 37;
    const tilt =
      0.011 * sin(t * 1.05) -
      wave * (0.048 + 0.021 * beat) +
      point * 0.063 +
      pet * (0.23 + 0.017 * reach) +
      stretch * 0.074 * sin(2 * PI * p) +
      fish * 0.035;
    const lift =
      wave * (1.55 + 0.4 * beat) + breath * 0.64 + stretch * 3.7 - pet * 3.4 + point * 0.7 - sit * 1.8;
    legs(hx, hy, sit, pet);
    c.save();
    c.translate(hx, hy);
    c.rotate(tilt);
    c.scale(1, 1 + lift / 68);
    c.translate(0, 62);
    // All actions share the exact same resting sleeve. Elbow leads the wrist slightly.
    const delayed = envelope(p, 0.26, 0.73),
      swing = stretch ? delayed : 0;
    const leftA = 0.24 + stretch * 2.34 + pet * 0.13 + sit * 0.26 + wave * 0.035;
    const leftB = -0.34 + swing * 3.24 + sit * 0.18 + pet * 0.27;
    sleeve(-1, leftA, leftB, 15 + stretch * 5 + sit, stretch + sit * 0.14);
    let a =
      0.24 + wave * (1.06 + 0.052 * beat) + stretch * 2.34 + point * 1.51 + fish * 0.49 + sit * 0.26;
    let b =
      -0.34 +
      swing * 3.24 +
      (wave ? envelope(p, 0.2, 0.8) * (3.18 + 0.39 * beat) : 0) +
      point * 2.35 +
      fish * (2.22 + 0.032 * sin(t * 2.1)) +
      sit * 0.18;
    let len = 15 + (wave + point + stretch + fish) * 5 + sit,
      turn = 0.15 * wave * beat + 0.1 * fish;
    if (pet) {
      // Solve for the wrist relative to the shoulder after the hip and torso have moved.
      const inv = c.getTransform().inverse();
      const target = inv.transformPoint({ x: 115 + 50 + 3.1 * reach, y: 231 - 54 + sin(p * 28) });
      const x = target.x - 16,
        y = target.y + 109,
        k = clamp(Math.hypot(x, y), 5, 41.9);
      const angle = Math.atan2(x, y);
      a = mix(a, angle - Math.acos(clamp((k * k + 84) / (44 * k), -1, 1)), pet);
      b = mix(b, angle + Math.acos(clamp((k * k - 84) / (40 * k), -1, 1)), pet);
      len = mix(len, 20, pet);
      turn = pet * (b - PI / 2 - tilt + 0.08 * reach);
    }
    const headTilt =
      wave * 0.094 +
      point * 0.09 +
      pet * 0.26 -
      stretch * 0.084 +
      sit * 0.054 +
      fish * 0.08 +
      0.024 * sin(t * 1.41);
    place("head", 0, -124 + pet * 2, 20, 40, headTilt);
    if (world.season === 3) outfit.cap(headTilt, -124 + pet * 2);
    if (world.season) outfit.torso(t);
    else {
      c.save();
      c.clip(coatShape);
      place("coat", -30, -128);
      // Remove the vertical crease and pocket left by the baked-in resting arm.
      c.drawImage(images.coat, 36, 17, 6, 38, 11, -111, 8, 38);
      c.restore();
    }
    // The right shoulder is nearest the viewer and sits in front of the jacket.
    const wrist = sleeve(1, a, b, len, wave + point + stretch + pet + fish + sit * 0.14, turn, id);
    if (fish) {
      const grip = c
        .getTransform()
        .transformPoint({ x: wrist[0] + 4 * sin(b), y: wrist[1] + 4 * cos(b) });
      const gx = grip.x - 115,
        gy = grip.y - 231;
      const tx = gx + 96 + 2 * sin(t),
        ty = gy - 48 + 4 * sin(2.1 * t) - 24 * (1 - fish);
      world.tip = { x: tx, y: ty };
      c.restore();
      c.save();
      c.globalAlpha = fish;
      const dx = tx - gx,
        dy = ty - gy;
      c.lineWidth = 2.55;
      c.lineCap = "round";
      c.strokeStyle = "#542d1c";
      c.beginPath();
      c.moveTo(gx, gy);
      c.quadraticCurveTo(gx + dx * 0.54, ty - 6, tx, ty);
      c.stroke();
      link(gx - 5, gy + 5, gx + 13, gy + (dy - 6) * 0.22, 3.6, "#89552b");
      link(gx - 1, gy - 2, gx + 2, gy + 1, 4.7, "#d69564");
    }
    c.restore();
  }
  function cat(id, p, t, tailFrame) {
    const jump = id === "hunt" ? clamp((p - 0.26) / 0.36) : 0;
    const h = jump * (1 - jump) * 249,
      bat = sin(PI * jump),
      load = id === "hunt" ? envelope((p - 0.1) / 0.2) + envelope((p - 0.59) / 0.18) : 0;
    c.save();
    c.translate(58 + bat * 38, -h);
    const sleep = id === "nap" ? envelope(p, 0.12, 0.88) : 0;
    const wash = id === "wash" ? envelope(p) : 0,
      pet = id === "pet" ? envelope(p) : 0;
    if (sleep > 0.04) {
      for (const [x, y, w, r, color] of [
        [1, -9, 20, 12, "#914921"],
        [2, -10, 19, 12, "#e48b2f"],
        [5, -11, 14, 10, "#ffaa43"],
        [8, -7, 11, 6, "#fff4db"],
      ]) {
        c.fillStyle = color;
        c.beginPath();
        c.ellipse(x, y, w * sleep, r * sleep, 0, 0, 2 * PI);
        c.fill();
      }
    }
    c.save();
    c.translate(7, 2);
    c.rotate(bat * 0.65 - sleep * 0.32);
    c.drawImage(images.tail, tailFrame * 44, 0, 44, 42, 0, -36, 44, 42);
    c.restore();
    if (h > 1) {
      for (let s of [-1, 1]) {
        link(s * 7, -7, s * 11, 9 * bat, 7, "#f6d5ac");
        rounded(s * 11, 9 * bat, 3.5, "#fff1dd");
        link(s * 6, -22, s * 13, -26 - 30 * bat, 9, "#a55017");
        link(s * 6, -22, s * 13, -26 - 30 * bat, 7, "#f49f40");
        rounded(s * 13, -26 - 30 * bat, 4.5, "#fff0cd");
      }
    }
    if (sleep < 0.95) place("cat", -18, -30 + 3 * load + 0.6 * sin(3 * t) + sleep * 11);
    const paw = wash * (0.62 + 0.36 * sin(p * 30));
    if (wash > 0) link(-10, -18, -16, -17 - 21 * paw, 8, "#d67c22");
    place(
      "face",
      -1 - 12 * sleep - 4 * pet,
      -27 + 8 * load + cos(2.8 * t) + 26 * sleep + 5 * wash - 2 * pet,
      17,
      27,
      0.14 * sin(t * 1.7) + bat * 0.25 - 0.85 * sleep - 0.44 * paw - 0.32 * pet,
    );
    if (wash > 0) rounded(-15, -19 - 21 * paw, 5, "#fff7df");
    if (sleep > 0.95) {
      c.fillStyle = "#fffbee";
      c.font = "bold 14px monospace";
      c.fillText("z", 4, -33 + 3 * sin(t * 2));
      c.fillText("Z", 14, -42 + 3 * sin(t * 2 - 1));
    }
    if (pet > 0.8) {
      c.fillStyle = "#ff6c7a";
      c.globalAlpha = pet;
      ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"].forEach((row, y) =>
        [...row].forEach((a, x) => {
          if (a === "1") c.fillRect(13 + x * 2, -75 + y * 2 + 4 * sin(4 * t), 2, 2);
        }),
      );
    }
    c.restore();
    if (id === "hunt") {
      c.save();
      c.globalAlpha = envelope(p);
      let x = 106 + sin(11 * p) * 11,
        y = -77 - 52 * sin(p * PI) + cos(21 * p) * 8;
      for (let s of [-1, 1]) {
        let q = 1 + 5 * Math.abs(sin(p * 40));
        link(x, y, x + s * q, y - 5, 5, "#ffb12e");
        rounded(x + s * q, y - 6, 2, "#fffda6");
      }
      link(x, y, x, y + 3, 2, "#502235");
      c.restore();
    }
  }
  let clock = 0;
  function start(who, id) {
    if (id === "pet" || state[who].id === "pet") {
      const other = who === "boy" ? "cat" : "boy";
      state[other] = {
        id: id === "pet" ? id : null,
        start: clock,
        next: clock + all[id] + 5 + Math.random() * 7,
      };
    }
    state[who] = { id, start: clock, next: clock + all[id] + 4 + Math.random() * 7 };
  }
  function step(dt, t, tailFrame) {
    clock += dt;
    c.clearRect(-115, -231, 280, 259);
    for (const who of ["cat", "boy"]) {
      let q = state[who];
      if (q.id && clock - q.start >= all[q.id]) {
        q.last = q.id;
        q.id = null;
      }
      if (clock >= q.next && world.auto && !world.menu) {
        let list = moves[who].filter(
          (m) =>
            (world.season < 2 || m[0] !== "hunt") &&
            (world.inside || m[0] !== "fish") &&
            m[0] !== q.last &&
            (m[0] !== "pet" || !state[who === "boy" ? "cat" : "boy"].id),
        );
        if (!list.length) list = moves[who];
        start(who, list[Math.floor(Math.random() * list.length)][0]);
        q = state[who];
      }
      if (q.id === "fish" && !world.inside) {
        q.id = null;
        q.next = clock + 3;
      }
      world[who + "Pose"] = q.id;
      const p = q.id ? clamp((clock - q.start) / all[q.id]) : 0;
      if (who === "boy") world.cast = q.id === "fish" ? envelope(p, 0.115, 0.9) : 0;
      (who === "boy" ? boy : cat)(q.id, p, t, tailFrame);
    }
    tx.update();
  }
  world.state = state;
  world.doMove = start;
  world.auto = true;
  return { sprite, step };
}

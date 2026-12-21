// Work in joint-local coordinates. Torso, elbow, head and shin each own their fabric.
function wardrobe(c) {
  const colors = [
    null,
    ["#494658", "#948a80", "#dfcfab", "#fff0cd", "#fffce4"],
    ["#371925", "#62272a", "#8c3830", "#ac4a2c", "#da7a3a"],
    ["#101d38", "#15304a", "#225269", "#33718a", "#78a39b"],
  ];
  const line = (x, y, u, v, w, color) => {
    c.lineWidth = w;
    c.strokeStyle = color;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  };
  const shape = (path, fill, stroke) => {
    const p = new Path2D(path);
    c.fillStyle = fill;
    c.fill(p);
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 1.1;
      c.stroke(p);
    }
  };
  const fabric = (w, side = 1) => {
    const gradient = c.createLinearGradient(-w * side, 0, w * side, 0);
    colors[world.season].forEach((v, i) => gradient.addColorStop([0, 0.12, 0.5, 0.85, 1][i], v));
    return gradient;
  };
  function torso(t) {
    const s = world.season,
      p = colors[s];
    c.save();
    c.translate(0, -122);
    if (s === 1) {
      shape("M-9 0Q0 5 9 0L21 9L16 39L19 61L2 63L-18 61L-16 38L-20 9Z", fabric(19), p[0]);
      shape("M-11 1Q0 12 11 1L9 -1Q0 4 -9 -1Z", "#285159");
      for (const y of [42, 49]) {
        shape("M-17 " + y + " q18 3 34 0v3 q-14 3 -34 0Z", "#24616c");
      }
      shape("M-9 28L-1 16L4 23L7 19L13 28Z", "#397887");
      shape("M-5 22L-1 16L2 21L-1 20Z", "#fffbe7");
      line(-12, 35, -17, 40, 1.5, "#9c927e");
    } else {
      shape("M-14 2L-23 10L-18 25L-21 56L-19 67Q0 70 20 67L21 56L18 33L23 11L14 2Z", fabric(22), p[0]);
      for (const y of s === 3 ? [25, 37, 49, 60] : [22, 61]) {
        c.lineWidth = 1.6;
        c.strokeStyle = p[1];
        c.beginPath();
        c.moveTo(-18, y);
        c.quadraticCurveTo(-3, y + 4, 18, y);
        c.stroke();
        line(8, y + 2, 17, y + 1, 1, p[3]);
      }
      if (s === 3) shape("M-22 9Q-13 28 0 29Q17 26 22 10L14 1H-12Z", "#28637b", "#122f45");
      else {
        line(-12, 28, -14, 54, 1.4, p[1]);
        line(9, 49, 15, 56, 2, p[1]);
      }
      // Two scarf ends follow the moving shoulder and react gently to ambient wind.
      const [shade, mid, lite] =
        s === 3 ? ["#923123", "#e14b24", "#ff9144"] : ["#543121", "#d88a2f", "#ffcf68"];
      const dx = 6 + world.wind * (5 + 3 * sin(t * 3));
      c.save();
      c.translate(-10, 5);
      c.rotate(0.06 * sin(3 * t));
      shape("M-5 0 Q-11 10 " + (-dx - 7) + " 15 l5 10 Q-5 20 5 6Z", mid, shade);
      line(-dx - 3, 16, -dx + 1, 22, 2, lite);
      c.restore();
      shape("M-16 -3Q-5 2 16 -4L19 6Q6 17 -18 9Z", mid, shade);
      line(6, 8, 16, 4, 2, lite);
      line(-15, 5, 0, 9, 1.5, shade);
      line(-10, 1, 7, 2, 1.6, lite);
    }
    c.restore();
  }
  function arm(side, x, y, u, v, upper) {
    const s = world.season,
      p = colors[s],
      l = Math.hypot(u - x, v - y);
    c.save();
    c.translate(x, y);
    c.rotate(Math.atan2(v - y, u - x) - PI / 2);
    if (s === 1) {
      line(0, upper ? 10 : 0, 0, l, 10, "#894632");
      line(0, upper ? 10 : 0, 0, l, 8, side === 1 ? "#df955b" : "#b36b42");
      line(2, upper ? 11 : 1, 2, l - 1, 2, "#f9c37e");
      if (upper) {
        shape("M-7 0Q-6 -10 2 -7Q7 -6 8 3L9 15L-7 16Z", fabric(8, side), p[1]);
        line(-6, 13, 8, 12, 2, "#316573");
      }
    } else {
      const wide = s === 3 ? 9 : 7.6;
      const grad = fabric(wide, side);
      line(0, 0, 0, l, 2 * wide + 1.2, p[0]);
      line(0, 0, 0, l, 2 * wide, grad);
      line(side * 3, l * 0.46, -side * 5, l * 0.3, 1.5, p[1]);
      line(1, l * 0.5, side * 6, l * 0.49, 1, p[3]);
      if (s === 3) line(-7, l * 0.73, 7, l * 0.73, 1.8, p[1]);
      if (!upper) line(-6, l - 1, 6, l - 1, 4, p[0]);
    }
    c.restore();
  }
  function boot(side, fx, fy) {
    c.save();
    c.translate(fx, fy);
    c.scale(side, 1);
    shape("M-8 -9H8V-2L11 2L10 6H-8Z", "#603824", "#221924");
    line(-7, 6, 10, 6, 2.4, "#241d28");
    line(-5, -8, 5, -8, 2, "#c98652");
    line(5, -2, 8, 1, 2, "#a1613b");
    c.restore();
  }
  function cap(tilt, y) {
    c.save();
    c.translate(0, y);
    c.rotate(tilt);
    c.translate(0, -22);
    shape("M-17 1Q-19 -19 -4 -22Q17 -24 17 2Z", fabric(17), "#182f40");
    for (let x = -12; x < 16; x += 5) line(x, -2, x * 0.8, -14, 1.25, "#16374b");
    shape("M-19 -4Q0 -10 19 -5L19 2Q-3 -1 -19 4Z", "#df5a2f", "#572829");
    line(-5, -21, -5, -22, 9, "#e7c489");
    line(-2, -23, -3, -24, 4, "#fff6d0");
    c.restore();
  }
  return { arm, torso, boot, cap };
}

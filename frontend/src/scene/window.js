// Window is rendered in screen space, separately from the distant landscape.
function interior(stage, images) {
  const w = 1672,
    h = 941;
  const front = document.createElement("canvas");
  front.width = w;
  front.height = h;
  const g = front.getContext("2d");
  g.drawImage(images.window, 0, 0, w, h);
  const opening = new Path2D(
    "M128 46H1546L1553 99L1569 171L1599 290L1600 528L1584 695L1584 782L1530 790L1525 755L1533 750L1498 692L1496 674L1486 662L1471 661L1457 673L1455 693L1423 715L1403 728L1398 714L1382 707L1370 719L1350 725L1347 738L1328 746L1316 762L1316 793L1333 811L1333 865H408L402 848L346 839L313 832L254 843L234 834L175 839L169 811L148 807L140 795L88 792L69 603V291L92 220L113 152Z",
  );
  g.save();
  g.clip(opening);
  g.clearRect(0, 0, w, h);
  g.restore();
  const sliced = document.createElement("canvas");
  const frame = stage.addChild(new PIXI.Sprite(PIXI.Texture.from(sliced)));
  let aspect = 0;
  function reframe(ratio) {
    if (aspect === ratio) return;
    aspect = ratio;
    // Keep the sill props in proportion while stretching the plain wood between them.
    const width = clamp(Math.round(h * ratio), 510, 1672);
    sliced.width = width;
    sliced.height = h;
    const c = sliced.getContext("2d");
    const s = Math.min(1, width / 1010),
      edge = Math.round(422 * s),
      base = Math.round(314 * s);
    for (const [src, len, x, span] of [
      [0, 422, 0, edge],
      [422, 828, edge, width - 2 * edge],
      [1250, 422, width - edge, edge],
    ]) {
      c.drawImage(front, src, 0, len, h - 314, x, 0, span, h - base);
      c.drawImage(front, src, h - 314, len, 314, x, h - base, span, base);
    }
    frame.texture.baseTexture.setSize(width, h);
    frame.texture.update();
  }
  function layout(width, height, u) {
    const inside = world.inside;
    frame.visible = inside;
    if (!inside) return;
    reframe(width / height);
    const q = 1 + 0.09 * ease((1 - u) / 0.64);
    frame.width = width * q;
    frame.height = height * q;
    frame.x = (width - frame.width) / 2;
    frame.y = (height - frame.height) / 2;
    const n = world.night || 0;
    frame.tint = 0xffffff - Math.round(n * 32) * 65536 - Math.round(n * 48) * 256 - Math.round(n * 46);
  }
  return { layout };
}

function water(g, t, wind, left, width) {
  g.save();
  for (let i = 0; i < 390; i++) {
    let x = 92 + ((i * 793.37) % 1480) + sin(wind * 0.86 + i) * 9,
      y = 469 + ((i * 49.53) % 243);
    if (
      (x > 445 && x < 581 && y < 615) ||
      x < left - 30 ||
      x > left + width ||
      (x < 673 && y > 560) ||
      (x > 1430 && y > 650)
    )
      continue;
    g.globalAlpha = clamp(sin(i * 3.12 + wind * (1.6 + (i % 7) / 5))) ** 4 * 0.73;
    g.fillStyle = i % 3 ? "#fffbd1" : "#70ebe7";
    g.fillRect(x, y, 4 + (i % 18), 1.8);
    if (i % 12 === 0) g.fillRect(x + 4, y - 3, 2, 7);
  }
  for (const [x, y] of [
    [632, 664],
    [531, 708],
    [1080, 612],
    [841, 559],
  ]) {
    const q = (t * 0.39 + x * 0.56) % 1;
    g.beginPath();
    g.ellipse(x, y, 12 + q * 53, 2 + q * 8, 0, 0, PI * 2);
    g.strokeStyle = "#edffff";
    g.globalAlpha = 0.5 * (1 - q);
    g.lineWidth = 1.4;
    g.stroke();
  }
  g.restore();
}

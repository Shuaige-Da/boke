const $ = (id) => document.getElementById(id);
const colors = {
  w: "#fff9e9",
  p: "#ffb2c3",
  r: "#fa797b",
  y: "#ffd169",
  o: "#e69950",
  b: "#8fcbff",
  a: "#74ecdf",
  g: "#97db80",
  l: "#c2b2fc",
  v: "#8b7cda",
  d: "#514361",
  s: "#afa4b6",
  m: "#a26550",
  c: "#d6f7ff",
};
function sprite(rows, cls = "") {
  let width = Math.max(...rows.map((x) => x.length)),
    map = {};
  rows.forEach((row, y) =>
    [...row].forEach((p, x) => {
      if (p !== ".") map[p] = (map[p] || "") + "M" + x + " " + y + "h1v1h-1z";
    }),
  );
  return (
    '<svg class="' +
    cls +
    '" aria-hidden="true" shape-rendering="crispEdges" viewBox="0 0 ' +
    width +
    " " +
    rows.length +
    '">' +
    Object.entries(map)
      .map(([p, d]) => '<path fill="' + (colors[p] || "currentColor") + '" d="' + d + '"/>')
      .join("") +
    "</svg>"
  );
}
const art = {
  book: ".............../.wwww.....wwww./wcbbcww.wwcbbcw/wcbbbcwwwcbbbcw/wcbbbbw.wbbbbcw/wcbbbcbwbcbbb cw/wcbbbbbwbbbbbcw/wcbbbc bwbcbbbcw/wcbbbbbwbbbbbcw/wcwwwcbwbcwwwcw/ww...wwwww...ww/..bbbb.w.bbbb../......bbb....../...............",
  tech: ".............../..wwwwwwwwwww../.wbbbbbbbbbbbw./.wddddddddddbw./.wdacddddcddbw./.wddacddcdddbw./.wdacddddcddbw./.wddddddddddbw./.wbbbbbbbbbbbw./wwwwwwwwwwwwwww/ssssswwwwwsssss/.sssssssssssss./...............",
  life: "....w..w....../...w..w......./....w..w....../............../.wwwwwwwwwww../.woooooooowww./.wwppppppww.ww/.wwppppppww.ww/.wwppppppwwww./..wwppppww..../...wwwwww...../yyyyyyyyyyyyy./.ooooooooooo..",
  pen: "..........aaaa/........aawwba/......aaawwbaa/.....aaaww.aa./....aaawwbbb../...aaawwbbb.../..aaaww.b...../..aawwbbb...../..awwbb......./..ww........../.ww.........../w............./..wwwwwwwwwwww",
  fiction:
    "..llllllllll./.lwwwwwwwwwlv/lwvvvvvvvvvlv/lwvvvwwvvvvlv/lwvvwwwwvvvlv/lwvvvwwvvvvlv/lwvvvvvvvvvlv/lwvvvvvvvvvlv/llllllllllllv/lwwwwwwwrrwwv/lsssssssrrssv/.vvvvvvvr.vvv/........r....",
  box: ".............../..yyyyy......../.yoooooyyyyyyy./.yoooooooooooy./.yyyyyyyyyyyyy./ywyyyyyyyyyyyo./ywyyyyyyyyyyyo./ywyywwwwwyyyyo./ywyyyoooyyyyyo./ywyyyyyyyyyyyo./yoyyyyyyyyyyoo./.oooooooooooo../...............",
  search:
    "...wwwww...../..ww...ww..../.ww.....ww.../ww..cc...ww../ww.c.....ww../ww.......ww../ww.......ww../.ww.....ww.../..ww...www.../...wwwwwwww../.........www./..........www/...........ww",
  music:
    "..........www/.......wwwwww/....wwww..www/...www....www/...ww......ww/...ww......ww/...ww......ww/...ww....wwww/...ww...wwwww/.wwww...wwww./wwwww......../wwww........./.ww..........",
  sound:
    "............../......w...w.../.....ww....w../....www.w..w../.wwwwww..w..w./wwwwwww..w..w./wwwwwww..w..w./wwwwwww..w..w./.wwwwww..w..w./....www.w..w../.....ww....w../......w...w.../..............",
  mute: "............./......w....../.....ww....../....www.w...w/.wwwwww.ww.ww/wwwwwww..www./wwwwwww...w../wwwwwww..www./.wwwwww.ww.ww/....www.w...w/.....ww....../......w......",
  view: "wwwww...wwwww/wwwww...wwwww/ww.........ww/ww.........ww/ww.........ww/............./............./............./ww.........ww/ww.........ww/ww.........ww/wwwww...wwwww/wwwww...wwwww",
  restore:
    "...ww...ww.../...ww...ww.../...ww...ww.../wwwww...wwwww/wwwww...wwwww/............./............./............./wwwww...wwwww/wwwww...wwwww/...ww...ww.../...ww...ww.../...ww...ww...",
  scenery:
    ".............../..wwwwwwwwwww../.w...........w./.w.yy........w./.w.yy....ww..w./.w......wwww.w./.w..ww.ww..www./.w.wwwww....ww./.www..wwww...w./.ww.....www..w./.w...........w./..wwwwwwwwwww../...............",
  time: "......y...... /..y...y...y../...y.....y.../.....yyy...../....yyyyy..../...yyyyyyy.../yy.yyyyyyy.yy/...yyyyyyy.../....yyyyy..../.....yyy...../...y.....y.../..y...y...y../......y......",
  flower:
    ".....pp......./....pwwp....../....pwwp....../.ppppwwpppp.../pwwwpyypwwwp../pwwpyyyypwwp../.ppppyypppp.../...pwwpwwp..../...pwwpwwp..../....ppgpp..gg./......g..gggg./..gg..g.ggg.../...ggggg....../......g.......",
  menu: "wwwwwwwwwwwww/wwwwwwwwwwwww/............./............./............./wwwwwwwwwwwww/wwwwwwwwwwwww/............./............./............./wwwwwwwwwwwww/wwwwwwwwwwwww",
  swap: ".........y.../.........yy../.wwwwwwwwyyy./.wwwwwwwwyyy./.........yy../.........y.../............./...y........./..yy........./.yyywwwwwwww./.yyywwwwwwww./..yy........./...y.........",
  moon: "....wwww...../..wwww......./.wwww........ /.www........./wwww.....y.../wwww....yyy../wwww.....y.../wwwww.......w/.wwwwww...www/.wwwwwwwwwww./..wwwwwwwww../....wwwww....",
};
const icon = (k) => sprite(art[k].replaceAll(" ", "").split("/"), "ico");
function fillIcons(root = document) {
  root.querySelectorAll("[data-art]").forEach((el) => (el.innerHTML = icon(el.dataset.art)));
}
const letters = {
  R: "111110/110011/110011/111110/111100/110110/110011",
  a: "00000/00000/01110/00011/01111/11011/01111",
  i: "11/00/11/11/11/11/11",
  n: "00000/00000/11110/11011/11011/11011/11011",
  W: "1100011/1100011/1100011/1101011/1101011/1111111/0110110",
  v: "000000/000000/110011/110011/110011/011110/001100",
  e: "00000/00000/01110/11011/11111/11000/01111",
};
const word = sprite(
  Array.from({ length: 7 }, (_, i) =>
    [..."RainWave"].map((c) => letters[c].split("/")[i].replaceAll("0", ".")).join("."),
  ),
  "word",
);

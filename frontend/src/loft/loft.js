// Public attic. Coordinates are percentages of the uncropped 1672 × 941 plate.
const rooms = [
  { id: "about", name: "关于我", icon: "flower", x: 17.2, y: 34.6, w: 14, h: 22 },
  { id: "life", name: "生活记录", icon: "life", x: 21, y: 64, w: 14, h: 11 },
  { id: "album", name: "摄影相册", icon: "camera", x: 44.6, y: 57.3, w: 7, h: 9 },
  { id: "work", name: "项目展示", icon: "tech", x: 77, y: 60.5, w: 11, h: 13 },
  { id: "shelf", name: "小说连载", icon: "fiction", x: 90.4, y: 26, w: 5, h: 10 },
];
art.camera =
  "....wwwww..../...wwwwwww.../.wwwwwwwwwww./wwwwwwwwwwwww/wwww.....wwyw/wbw..bbb..wbw/wbw.bwwbb.wbw/wbw.bwbbb.wbw/wbw..bbb..wbw/wwww.....wwww/.wwwwwwwwwww.";
art.attic =
  "......y....../.....yyy...../....yy.yy..../...yy...yy.../..yy..w..yy../.yy..www..yy./yy...www...yy/..w.......w../..w..yyy..w../..w..yyy..w../..w..yyy..w../..wwwwwwwww..";
const attic = {
  data: () => ({
    rooms,
    loft: false,
    corner: "",
    showNames: false,
    viewShot: -1,
    loftMsg: "",
    touchOrigin: 0,
    petReact: false,
    closing: false,
    project: 0,
    demos: projects,
    tuning: [55, 825],
    mark: null,
  }),
  computed: {
    photos() {
      return this.resources("album").filter((x) => !this.photoGroup || x.folder === this.photoGroup);
    },
    enlarged() {
      return this.photos[this.viewShot];
    },
    entries() {
      return this.items
        .flatMap((row, i) => ([2, 3].includes(row[1]) ? [[i, labels[row[1]], row[4] % 4]] : []))
        .reverse();
    },
    series() {
      return this.items.flatMap((row, i) => (row[1] === 4 ? [i] : []));
    },
    projectPost() {
      return this.items.find((row) => row[4] === this.demo[4] + 1);
    },
    demo() {
      return this.demos[this.project];
    },
    demoLabel() {
      const m = this.tuning[1];
      return this.project === 0
        ? this.tuning[0] + "%"
        : [Math.floor(m / 60), m % 60].map((v) => String(v).padStart(2, "0")).join(":");
    },
    viewerList() {
      if (this.story?.[1] === 4) return this.series;
      if (this.loft && this.corner === "life") return this.entries.map((x) => x[0]);
      if (this.loft && this.corner === "work")
        return this.demos
          .map((x) => this.items.findIndex((a) => a[4] === x[4] + 1))
          .filter((i) => i >= 0);
      return this.items.map((_, i) => i).filter((i) => !this.series.includes(i));
    },
    prevRead() {
      return this.viewerList[this.viewerList.indexOf(this.rid) - 1] ?? -1;
    },
    nextRead() {
      return this.viewerList[this.viewerList.indexOf(this.rid) + 1] ?? -1;
    },
    space() {
      return rooms.find((s) => s.id === this.corner);
    },
  },
  watch: {
    items: {
      deep: true,
      handler() {
        if (this.mark) this.restoreMark(this.mark);
      },
    },
    corner() {
      this.launchSketch();
    },
    project() {
      this.launchSketch();
    },
    rid() {
      this.launchSketch();
    },
    tuning: {
      deep: true,
      handler() {
        if (this.corner === "work") this.drawSketch();
      },
    },
  },
  methods: {
    drawSketch() {
      sketch($("tinyWorld"), this.project, this.tuning[this.project], performance.now() / 1000);
    },
    launchSketch() {
      clearInterval(this._sketch);
      if (!this.flags.examples) return;
      if (this.corner !== "work" || this.rid >= 0 || this.project === 2) return;
      nextTick(() => this.drawSketch());
      if (!world.test && !world.paused && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        this._sketch = setInterval(() => {
          if (!document.hidden) this.drawSketch();
        }, 66);
      }
    },
    chapterNum(id) {
      const n = this.series.indexOf(id);
      return ["序章", "第一章", "第二章"][n] ?? "第" + n + "章";
    },
    restoreMark(m) {
      const id = this.items.findIndex((x) => x[4] === m.postId);
      this.mark = this.series.includes(id) ? { ...m, id } : null;
    },
    rememberSeries() {
      if (!this.series.includes(this.rid) || this.phase === "in" || !$("viewport")) return;
      const v = $("viewport"),
        bounds = v.getBoundingClientRect();
      const block = [...v.querySelectorAll("[data-block]")].findIndex((n) =>
        [...n.getClientRects()].some(
          (r) =>
            r.right > bounds.left + 3 &&
            r.left < bounds.right - 3 &&
            r.bottom > bounds.top + 2 &&
            r.top < bounds.bottom,
        ),
      );
      const pos =
        this.duo && this.now === 0 && this.mark?.id === this.rid && this.mark.block === block
          ? this.mark.pos
          : this.now;
      const mark = {
        postId: this.story[4],
        id: this.rid,
        pos,
        block,
        duo: this.duo,
        width: v.clientWidth,
        height: v.clientHeight,
        scroll: v.scrollTop,
        spread: this.spread,
        font: this.pt,
        leading: this.leading,
        face: this.face,
      };
      this.mark = mark;
      try {
        localStorage.setItem("rw:chapter", JSON.stringify(mark));
      } catch {}
    },
    resumeSeries() {
      const m = this.mark;
      this.read(this.items[m?.id ?? this.series[0]]);
      if (!m) return;
      nextTick(() => {
        const v = $("viewport");
        if (!v) return;
        if (
          this.duo === m.duo &&
          v.clientWidth === m.width &&
          v.clientHeight === m.height &&
          m.font === this.pt &&
          m.leading === this.leading &&
          m.face === this.face
        ) {
          if (this.duo) this.turn(m.spread, false);
          else v.scrollTop = m.scroll;
        } else {
          const node = v.querySelectorAll("[data-block]")[m.block],
            r = node?.getClientRects()[0];
          if (!r) return;
          const box = $("leaf").getBoundingClientRect();
          if (this.duo) this.turn(Math.floor((r.left - box.left + 1) / (2 * this._stride)), false);
          else v.scrollTop = r.top - box.top;
        }
        this.updateRead();
      });
    },
    enterLoft(corner = "") {
      if (!this.flags[corner || "loft"]) return;
      if (this.journey || this.closing) return;
      this._outside = document.activeElement;
      this.clear();
      this.loft = true;
      world.attic = true;
      this.showNames = false;
      this.pick(corner);
      nextTick(() => this.centerRoom());
    },
    centerRoom() {
      const v = $("panorama");
      if (v) v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2;
    },
    pick(id) {
      if (!id && !this.flags.loft) return this.closeLoft();
      if (id && !this.flags[id]) return;
      this.viewShot = -1;
      this.photoGroup = "";
      this.viewShot = -1;

      this.corner = id;
      this.loftMsg = "";
      if (id) nextTick(() => $("spaceClose")?.focus({ preventScroll: true }));
      else nextTick(() => $("loftBack")?.focus({ preventScroll: true }));
    },
    closeLoft() {
      if (this.closing) return;
      this.viewShot = -1;
      this.corner = "";
      this.closing = true;
      world.attic = false;
      world.paint?.();
      setTimeout(
        () => {
          this.loft = false;
          this.closing = false;
          if (this._outside?.getClientRects().length) this._outside.focus({ preventScroll: true });
          else $("nav")?.querySelector("button")?.focus({ preventScroll: true });
        },
        world.paused || matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 340,
      );
    },
    atticBack() {
      if (this.corner) {
        this.pick("");
        return;
      }
      this.closeLoft();
    },
    loftKey(e) {
      if (this.enlarged) {
        if (e.key === "Escape") this.viewShot = -1;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight")
          this.cyclePhoto(e.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        this.atticBack();
      }
    },
    cyclePhoto(d) {
      this.viewShot = (this.viewShot + d + this.photos.length) % this.photos.length;
    },
    loftNotice(s) {
      this.loftMsg = s;
      clearTimeout(this._loftTimer);
      this._loftTimer = setTimeout(() => (this.loftMsg = ""), 2200);
    },
    petCat() {
      this.petReact = true;
      clearTimeout(this._purr);
      this._purr = setTimeout(() => (this.petReact = false), 2400);
    },
    swipePhoto(e) {
      const d = this.touchOrigin - e.changedTouches[0].clientX;
      if (Math.abs(d) > 42) this.cyclePhoto(Math.sign(d));
    },
  },
  mounted() {
    try {
      const m = JSON.parse(localStorage.getItem("rw:chapter"));
      if (m && Number.isFinite(m.pos)) this.restoreMark(m);
    } catch {}
    window.addEventListener("pagehide", () => this.rememberSeries());
    for (const key of ["loft", "prints"])
      document.documentElement.style.setProperty("--" + key, "url(" + assets[key] + ")");
    window.addEventListener("resize", () => {
      if (this.loft) requestAnimationFrame(() => this.centerRoom());
    });
  },
};

const reader = {
  data: () => ({
    startX: 0,
    renderedArticle: "",
    deskTools: [
      ["台灯 · 换纸色", "lamp"],
      ["咖啡杯 · 切换风声", "cup"],
      ["钢笔 · 评论", "pen"],
      ["怀表 · 阅读时长", "time"],
      ["窗户 · 返回文章列表", "back"],
    ],
    rid: -1,
    phase: "",
    flip: 0,
    spread: 0,
    shift: 0,
    total: 1,
    now: 0,
    book: false,
    narrow: false,
    pane: "",
    clean: false,
    paper: 1,
    face: 0,
    leading: 1.95,
    pt: 18,
    ink: "",
    notes: [],
    commentBusy: false,
    hint: "",
    full: false,
    papers: ["晨雾白", "羊皮纸", "护眼绿", "深夜黑"],
    faces: ["宋体", "黑体", "楷体"],
    spent: 0,
  }),
  computed: {
    story() {
      return articles[this.rid];
    },
    typeName() {
      return labels[this.story[1]];
    },
    formatted() {
      return !!this.story && !/^::(js|image)/m.test(this.story[3]);
    },
    blocks() {
      if (this.formatted)
        return [...this.story[3].matchAll(/^#{1,6} (.+)$/gm)].map((m) => ({ head: m[1] }));
      return parseStory(this.story[3]);
    },
    sizeText() {
      return this.story[3].replace(/\s|##|::\w+/g, "").length;
    },
    duo() {
      return this.book && !this.narrow && !this.clean;
    },
    elapsed() {
      return Math.floor(this.spent / 60) + " 分 " + (this.spent % 60) + " 秒";
    },
    pageNo() {
      return (
        this.spread * 2 +
        1 +
        (this.total > this.spread * 2 + 1 ? "–" + (this.spread * 2 + 2) : "") +
        " / " +
        this.total
      );
    },
    atEnd() {
      return this.spread >= Math.ceil(this.total / 2) - 1;
    },
    palette() {
      return {
        "--pt": this.pt + "px",
        "--lines": this.leading,
        "--tone": this.paper,
        "--face": [
          "'Noto Serif SC','Songti SC','SimSun',serif",
          "'Microsoft Yahei','PingFang SC',sans-serif",
          "'KaiTi','STKaiti',serif",
        ][this.face],
      };
    },
  },
  methods: {
    deskClick(action) {
      this.pane = "";
      if (action === "back") this.leave();
      if (action === "pen") this.pane = "评论";
      if (action === "lamp") {
        const n = (this.paper + 1) % 4;
        this.reflow("paper", n);
        this.toast(this.papers[n]);
      }
      if (action === "time") this.toast("已阅读 " + this.elapsed);
      if (action === "cup") this.windToggle();
    },
    async windToggle() {
      try {
        await toggleWind(!this.audio);
        this.audio = !this.audio;
        this.toast(this.audio ? "风声已开启" : "风声已关闭");
      } catch {
        this.toast("当前浏览器无法播放风声");
      }
    },
    async fullToggle() {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
        this.pane = "";
      } catch {
        this.toast("当前浏览器未允许全屏");
      }
    },
    async comment() {
      const text = this.ink.trim(),
        id = this.story[4];
      if (!text || this.commentBusy) return;
      this.commentBusy = true;
      try {
        await api("/posts/" + id + "/comments", "POST", { text });
        if (this.story?.[4] === id) {
          this.ink = "";
          this.toast("已提交，审核后公开");
        }
      } catch (e) {
        this.toast(e.message);
      } finally {
        this.commentBusy = false;
      }
    },
    async loadNotes(id) {
      if (!this.flags.comments) return;
      const token = (this._notesToken = Symbol());
      try {
        const rows = await api("/posts/" + id + "/comments");
        if (this._notesToken === token && this.story?.[4] === id) this.notes = rows.map((r) => r.text);
      } catch {
        this.toast("暂时无法读取评论");
      }
    },
    picture(name) {
      return assets[name];
    },
    read(item) {
      if (this.phase || this.journey) return;
      this._origin = document.activeElement;
      this.rid = articles.findIndex((a) => a[4] === item[4]);
      this.loadStory();
      this.transitionBook(false);
    },
    async loadStory() {
      this.flip = 0;
      this.pane = "";
      this.ink = "";
      this.spent = 0;
      this.spread = this.shift = this.now = 0;
      this.total = 1;
      this.notes = [];
      this.book = [3, 4].includes(this.story[1]);
      try {
        const choice = localStorage.getItem("rw:layout:" + this.story[1]);
        if (choice) this.book = choice === "book";
      } catch {}
      const story = this.story;
      this.loadNotes(story[4]);
      if (this.formatted) {
        this.renderedArticle = "正在排版…";
        try {
          const article = await api("/posts/" + story[4] + "/rendered");
          if (this.story !== story) return;
          this.renderedArticle = article.version === story[5].version
            ? article.html : "文章刚刚更新，请刷新后阅读。";
        } catch {
          if (this.story !== story) return;
          this.renderedArticle = "文章暂不可用，请刷新后重试。";
        }
      }
      nextTick(() =>
        document.querySelectorAll("#leaf .markdown :is(h1,h2,h3,h4,h5,h6)").forEach((n, i) => {
          n.id = "block" + i;
          n.dataset.block = "";
        }),
      );
      nextTick(() => {
        if (!$("viewport")) return;
        $("viewport").scrollTop = 0;
        this.measure();
        this.updateRead();
      });
    },
    adjacent(d) {
      const target = d === 1 ? this.nextRead : this.prevRead;
      if (target < 0) return;
      this.rememberSeries();
      this.rid = target;
      this.loadStory();
      this.pane = "";
    },
    transitionBook(leaving) {
      const fast = world.paused || matchMedia("(prefers-reduced-motion: reduce)").matches;
      nextTick(() => {
        if (this.phase && !this.loft && world.ready) world.capture($("readingSky"));
      });
      this.phase = leaving ? "out" : "in";
      this.pane = "";
      document.body.classList.toggle("at-desk", !leaving);
      if (leaving) world.reading = false;
      clearTimeout(this._arrival);
      if (!world.test)
        this._arrival = setTimeout(() => this.skipBook(), fast ? 0 : leaving ? 1300 : 1800);
    },
    skipBook(instant = false) {
      if (!this.phase) return;
      clearTimeout(this._arrival);
      if (instant) {
        $("home")
          .getAnimations()
          .forEach((a) => a.finish());
      }
      const back = this.phase === "out";
      this.phase = "";
      if (back) {
        this.rid = -1;
        this.renderedArticle = "";
        this.clean = false;
        nextTick(() => this._origin?.focus({ preventScroll: true }));
      } else {
        world.reading = true;
        nextTick(() => {
          this.measure();
          $("viewport")?.focus({ preventScroll: true });
        });
      }
    },
    leave() {
      if (this.phase) {
        this.skipBook(true);
        return;
      }
      if (this.full && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      this.rememberSeries();
      this.clean = false;
      this.transitionBook(true);
    },
    measure() {
      const vp = $("viewport"),
        el = $("leaf");
      if (!vp || !el) return;
      if (this.duo) {
        const gap = parseFloat(getComputedStyle(el).columnGap);
        this._stride = (vp.clientWidth + gap) / 2;
        this.total = Math.max(1, Math.ceil((el.scrollWidth + gap - 2) / this._stride));
        this.spread = Math.min(this.spread, Math.ceil(this.total / 2) - 1);
        this.shift = Math.round(this.spread * 2 * this._stride);
        vp.scrollTop = vp.scrollLeft = 0;
      } else this.shift = 0;
      this.updateRead();
    },
    updateRead() {
      const v = $("viewport");
      if (!v) return;
      this.now = Math.round(
        100 *
          (this.duo
            ? this.total <= 2
              ? 1
              : this.spread / (Math.ceil(this.total / 2) - 1)
            : v.scrollHeight <= v.clientHeight + 1
              ? 1
              : v.scrollTop / (v.scrollHeight - v.clientHeight)),
      );
      this.now = clamp(this.now, 0, 100);
      clearTimeout(this._markTimer);
      if (this.series.includes(this.rid)) this._markTimer = setTimeout(() => this.rememberSeries(), 350);
    },
    turn(d, animated = true) {
      if (!this.duo || this.flip) return;
      const n = clamp(this.spread + d, 0, Math.ceil(this.total / 2) - 1);
      if (
        animated &&
        n !== this.spread &&
        !world.paused &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        this.flip = Math.sign(d);
        clearTimeout(this._flip);
        if (!world.test) this._flip = setTimeout(() => (this.flip = 0), 440);
      }
      this.spread = n;
      this.measure();
    },
    pageWheel(e) {
      if (!this.duo || Math.abs(e.deltaY) < 4 || e.target.closest("pre")) return;
      e.preventDefault();
      this.turn(Math.sign(e.deltaY));
    },
    jump(i) {
      this.pane = "";
      const v = $("viewport");
      if (i < 0) {
        if (this.duo) this.turn(-this.spread);
        else v.scrollTop = 0;
        return;
      }
      const h = $("block" + i);
      if (!h) return;
      if (this.duo) {
        const col = Math.round(
          (h.getBoundingClientRect().left - $("leaf").getBoundingClientRect().left) / this._stride,
        );
        this.turn(Math.floor(col / 2) - this.spread);
      } else v.scrollTop += h.getBoundingClientRect().top - v.getBoundingClientRect().top - 4;
    },
    reflow(key, val) {
      const v = $("viewport"),
        bounds = v?.getBoundingClientRect();
      const anchor =
        v &&
        [...v.querySelectorAll("[data-block]")].find((n) =>
          [...n.getClientRects()].some(
            (r) =>
              r.right > bounds.left + 2 &&
              r.left < bounds.right - 2 &&
              r.bottom > bounds.top + 1 &&
              r.top < bounds.bottom,
          ),
        );
      const first = this.now === 0 || (this.duo && this.spread === 0);
      this[key] = val;
      if (key === "book")
        try {
          localStorage.setItem("rw:layout:" + this.story[1], val ? "book" : "scroll");
        } catch {}
      if (["face", "leading", "pt", "paper"].includes(key))
        try {
          localStorage.setItem(
            "rw:book",
            JSON.stringify([this.face, this.leading, this.pt, this.paper]),
          );
        } catch {}
      nextTick(() => {
        this.measure();
        if (!v) return;
        if (first) {
          v.scrollTop = 0;
          this.turn(-this.spread, false);
        } else if (anchor) {
          const p = anchor.getClientRects()[0],
            origin = $("leaf").getBoundingClientRect();
          if (this.duo)
            this.turn(Math.floor((p.left - origin.left + 1) / (2 * this._stride)) - this.spread, false);
          else v.scrollTop = p.top - origin.top;
        }
      });
    },
    readerKey(e) {
      if (this.phase) {
        if (["Escape", "Enter", " "].includes(e.key)) {
          e.preventDefault();
          this.skipBook(true);
        }
        return;
      }
      if (e.key === "Escape") {
        if (this.pane) this.pane = "";
        else if (this.clean) this.reflow("clean", false);
        else this.leave();
        return;
      }
      if (e.target.closest("input,textarea,select")) return;
      if (this.duo && ["ArrowRight", "PageDown", "ArrowLeft", "PageUp"].includes(e.key)) {
        e.preventDefault();
        this.turn(["ArrowRight", "PageDown"].includes(e.key) ? 1 : -1);
      }
      if (e.key === "Home") this.jump(-1);
    },
    togglePane(n) {
      this.pane = this.pane === n ? "" : n;
    },
    toast(s) {
      this.hint = s;
      clearTimeout(this._hint);
      this._hint = setTimeout(() => (this.hint = ""), 2100);
    },
    paintCode(s) {
      const escape = (v) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      return s
        .split(/(\/\/.*|\b(?:return|function|const|let|Math|ctx|window)\b|\b\d+(?:\.\d+)?\b)/g)
        .map((v, i) =>
          i % 2
            ? '<span class="' +
              (v.startsWith("//") ? "remark" : /^\d/.test(v) ? "num" : "key") +
              '">' +
              escape(v) +
              "</span>"
            : escape(v),
        )
        .join("");
    },
    async copySnippet(s) {
      try {
        await navigator.clipboard.writeText(s);
        this.toast("代码已复制");
      } catch {
        const area = document.createElement("textarea");
        area.value = s;
        $("reader").append(area);
        area.select();
        let ok = false;
        try {
          ok = document.execCommand("copy");
        } catch {}
        area.remove();
        this.toast(ok ? "代码已复制" : "请选中代码后复制");
      }
    },
  },
  mounted() {
    document.addEventListener("fullscreenchange", () => (this.full = !!document.fullscreenElement));
    this.narrow = innerWidth < 870 || innerHeight < 520;
    try {
      const prefs = JSON.parse(localStorage.getItem("rw:book"));
      if (prefs?.length === 4) [this.face, this.leading, this.pt, this.paper] = prefs;
    } catch {}
    document.documentElement.style.setProperty("--table-art", "url(" + assets.desk + ")");
    setInterval(() => {
      if (this.rid >= 0 && !document.hidden && !this.phase) this.spent++;
    }, 1000);
    window.addEventListener("resize", () => {
      const sm = innerWidth < 870 || innerHeight < 520;
      if (sm !== this.narrow) this.reflow("narrow", sm);
      else if (this.rid >= 0) this.reflow("narrow", this.narrow);
    });
  },
};

let ac, gain, windNoise;
async function toggleWind(enable) {
  if (!ac) {
    ac = new AudioContext();
    gain = ac.createGain();
    gain.gain.value = 0;
    gain.connect(ac.destination);
    const buf = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate),
      d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      b = b * 0.976 + (Math.random() - 0.5) * 0.13;
      d[i] = b;
    }
    windNoise = ac.createBufferSource();
    windNoise.buffer = buf;
    windNoise.loop = true;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 680;
    const lfo = ac.createOscillator(),
      amp = ac.createGain();
    lfo.frequency.value = 0.105;
    amp.gain.value = 290;
    lfo.connect(amp).connect(lp.frequency);
    lfo.start();
    windNoise.connect(lp).connect(gain);
    windNoise.start();
  }
  if (enable) await ac.resume();
  gain.gain.setTargetAtTime(enable ? 0.16 : 0, ac.currentTime, 0.25);
}
const { createApp, nextTick } = Vue;
let blog;
async function mountBlog() {
  await refreshSite();
  blog = createApp({
    components: { FieldChoice },
    mixins: [cinematic, reader, attic, postOffice, study, seasonControl, portal, lakeAssistant],
    data: () => ({
      stage: "welcome",
      section: 0,
      category: -1,
      clock: "",
      menu: false,
      popup: false,
      wind: 1,
      quality: world.paused ? 2 : 0,
      audio: false,
      post: null,
      query: "",
      panel: "",
      symbol: "book",
      pageText: "",
      path: "",
      dots: [],
      word,
      cats: [
        ["book", "全部文章"],
        ["tech", "技术分享"],
        ["attic", "阁楼"],
        ["link", "网站分享"],
        ["letter", "留言"],
        ["bot", "润万物小助手"],
        ["flower", "关于"],
      ],
      tools: [
        ["search", "搜索文章"],
        ["mute", "背景音乐"],
        ["scenery", "场景设置"],
        ["view", "沉浸模式"],
        ["swap", "切换背景"],
      ],
    }),
    computed: {
      search() {
        return this.panel === "搜索文章";
      },
      results() {
        let f = this.query.trim().toLowerCase();
        const list = articles.slice().sort((a, b) => a[5].position - b[5].position || b[4] - a[4]);
        if (this.showArchive) list.sort((a, b) => b[2].localeCompare(a[2]));
        return list.filter(
          (a) =>
            ([0, 5, -1].includes(this.category) || (this.category === 6 ? 7 : this.category) === a[1]) &&
            (!this.search || [a[0], a[3], a[5].tags, a[5].summary].join(" ").toLowerCase().includes(f)),
        );
      },
    },
    watch: {
      panel(n) {
        document.body.classList.toggle("reading", !!n);
        this.$nextTick(() => {
          this.observe();
          this.connect();
        });
      },
    },
    methods: {
      icon,
      clear() {
        this.musicPanel = false;
        this.showArchive = false;
        this.chooser = false;
        this.section = 0;
        this.menu = false;
        this.popup = false;
        this.panel = "";
        this.category = -1;
        this.query = "";
        this.post = null;
        this.pageText = "";
        this.path = "";
        this.dots = [];
      },
      go(s) {
        this.clear();
        this.stage = s;
        document.body.className = s + (this.journey ? " moving" : "");
        document.getElementById("world").style.cursor = s === "quiet" ? "zoom-out" : "";
      },
      openCat(i) {
        if (!this.flags[this.sideKeys[i]]) return;
        if (i === 2) return this.enterLoft();
        if (i === 3) return this.website();
        if (i === 4) return this.openMail();
        if (i === 6) return this.enterLoft("about");
        const same = this.category === i;
        this.clear();
        if (same) return;
        this.category = i;
        this.section = 1;
        [this.symbol, this.panel] = this.cats[i];
        if (i === 5) {
          this.$nextTick(() => this.$refs.lakeInput?.focus({ preventScroll: true }));
          this.section = -1;
        }
      },
      openNav(i) {
        if (i === 0) return this.clear();
        if (i === 1) return this.openCat(0);
        if (i === 2) return this.website();
        if (i === 3) return this.enterLoft("work");
        if (i === 4) return this.openMail();
        if (i === 5) return this.enterLoft("about");
        if (i === 6) return this.travel("admin");
      },
      tool(i) {
        if (!this.flags[this.toolKeys[i]]) return;
        if (i === 1) {
          const open = this.musicPanel;
          this.clear();
          this.musicPanel = !open;
          return;
        }
        const close = (i === 4 && this.chooser) || (i === 0 && this.search) || (i === 2 && this.popup);
        this.clear();
        if (close) return;
        if (i === 0) {
          this.symbol = "search";
          this.panel = "搜索文章";
          nextTick(() => $("query")?.focus());
        }
        if (i === 2) {
          this.manual = Math.floor(this.hour * 60);
          this.popup = true;
        }
        if (i === 3) this.go("quiet");
        if (i === 4) this.chooser = true;
      },
      changeQuality(i) {
        this.quality = i;
        world.paused = i === 2;
        world.low = i === 1;
      },
      changeWind(i) {
        this.wind = i;
        world.wind = [0.48, 1, 1.65][i];
      },
      observe() {
        observer.disconnect();
        observer.observe($("rail"));
        if ($("sheet")) observer.observe($("sheet"));
      },
      connect() {
        if (this.category < 0 || !$("sheet") || !document.querySelectorAll(".cat")[this.category])
          return;
        const a = document.querySelectorAll(".cat")[this.category].getBoundingClientRect(),
          b = $("rail").getBoundingClientRect(),
          p = $("sheet");
        const w = p.offsetWidth,
          h = p.offsetHeight;
        const mobile = b.width > b.height;
        const x = mobile ? a.left + a.width / 2 : b.right - 1,
          y = mobile ? b.top + 1 : (a.top + a.bottom) / 2;
        const u = mobile ? innerWidth / 2 : innerWidth / 2 - w / 2 + 1,
          v = mobile
            ? innerHeight * 0.46 + h / 2 - 1
            : innerHeight / 2 + Math.max(-h * 0.25, Math.min(h * 0.25, (y - innerHeight / 2) * 0.29));
        const m = mobile ? (v + y) / 2 : (u + x) / 2;
        this.path =
          "M" + x + " " + y + (mobile ? " V" + m + " H" + u + " V" + v : " H" + m + " V" + v + " H" + u);
        this.dots = [
          [x, y],
          [u, v],
        ];
      },
    },
    mounted() {
      const tick = () => (this.clock = new Date().toLocaleTimeString("zh-CN", { hour12: false }));
      tick();
      setInterval(tick, 1000);

      this.go(
        location.hash.startsWith("#post/") || ["#home", "#read", "#loft"].includes(location.hash)
          ? "home"
          : location.hash === "#scene"
            ? "quiet"
            : "welcome",
      );
      if (articles.length && location.hash === "#read") {
        const idx = 0;
        this.openCat(0);
        this.rid = idx;
        this.loadStory();
        world.reading = true;
        document.body.classList.add("at-desk");
      }
      if (location.hash === "#loft" && this.flags.loft) this.enterLoft();
      observer = new ResizeObserver(() => this.connect());
      this.observe();
      window.addEventListener("resize", () => this.connect());
      window.addEventListener("keydown", (e) => {
        if ($("postOffice").open) {
          this.mailKey(e);
          return;
        }
        if (this.rid >= 0) {
          this.readerKey(e);
          return;
        }
        if (this.loft) {
          this.loftKey(e);
          return;
        }
        if (this.journey) return;
        if (e.key === "Escape") {
          if (this.stage === "admin") {
            if (this.expandedPane) {
              this.zoomPane(this.expandedPane);
              return;
            }
            this.studyBack(!this.desk);
            return;
          }
          if (this.stage === "quiet") this.go("home");
          else if (this.post) this.post = null;
          else this.clear();
        }
        if (e.key === "Enter" && this.stage === "welcome" && !e.target.closest("button,input"))
          this.startVisit();
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && this.stage === "home") {
          e.preventDefault();
          this.tool(0);
        }
      });
      document.addEventListener("click", (e) => {
        if (this.loft || this.rid >= 0 || this.journey || !e.target.closest("#world")) return;
        if (this.stage === "quiet") this.go("home");
        else if (this.stage === "home") this.clear();
      });
    },
  }).mount("#app");
  var observer;
}
mountBlog().catch((err) => {
  console.error(err);
  document.getElementById("app").removeAttribute("v-cloak");
  document.getElementById("app").textContent = "无法连接博客，请检查本地服务后重新加载。";
});

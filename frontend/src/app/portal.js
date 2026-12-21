const site = Vue.reactive({ features: {}, resources: [] });
const names = {
  articles: "全部文章",
  tech: "技术分享",
  loft: "阁楼",
  life: "生活记录",
  album: "摄影相册",
  download: "照片下载",
  work: "项目展示",
  examples: "示例项目",
  links: "网站分享",
  mail: "留言",
  writeMail: "投递留言",
  comments: "文章评论",
  writeComments: "发表评论",
  about: "关于",
  music: "背景音乐",
  skip: "游客切歌",
  playlist: "查看歌单",
  season: "季节切换",
  time: "时刻调节",
  effects: "动画设置",
  wind: "风力和风声",
  background: "背景切换",
  fullscreen: "沉浸模式",
  search: "搜索",
  archive: "文章归档",
  postcard: "保存明信片",
  shareArticle: "分享文章链接",
  assistant: "润万物小助手",
  docs: "接口文档",
};
art.link =
  "..wwww....../.waaaaw...../wa....aw..../wa....aw..../.wa..awwww../..wwwyaaaaw./....wa....aw/....wa....aw/.....waaaaw./......wwww..";
art.bot =
  ".....y...../....yyy..../.....w...../..wwwwwww../.wbbbbbbbw./wbw.www.wbw/wbwywbwywbw/wbwwbbbwwbw/.wbbbbbbbw./..wwwwwww../...a...a...";
art.letter =
  "wwwwwwwwwwww/wyyyyyyyyyyw/wwyyyyyyyyww/wywwyyyywwyw/wyyywwwwyyyw/wyyyyyyyyyyw/wyyyyyyyyyyw/wwwwwwwwwwww";
async function refreshSite() {
  const [settings] = await Promise.all([api("/site"), loadLibrary()]);
  Object.assign(site, { email: "", github: "", intro: "" }, settings);
}
const portal = {
  data: () => ({
    site,
    topNav: ["首页", "文章", "网站", "项目", "留言", "关于", "房主"],
    navKeys: ["", "articles", "links", "work", "mail", "about", ""],
    sideKeys: ["articles", "tech", "loft", "links", "mail", "assistant", "about"],
    toolKeys: ["search", "music", "settings", "fullscreen", "background"],
    musicPanel: false,
    playing: false,
    track: 0,
    volume: site.volume,
    musicError: "",
    filterGroup: "",
    filterWord: "",
    showArchive: false,
    photoGroup: "",
    guest: new URLSearchParams(location.search).has("guest"),
  }),
  computed: {
    flags() {
      return {
        ...site.features,
        settings: ["time", "season", "wind", "effects"].some((k) => site.features[k]),
      };
    },
    musicList() {
      return this.resources("music").filter(
        (x) =>
          (!x.season || x.season === seasonNames[this.season]) &&
          (!x.period || x.period === (this.solar ? "日间" : "夜间")),
      );
    },
    song() {
      return this.musicList[this.track] || this.musicList[0];
    },
    publicLinks() {
      return this.resources("links").filter(
        (x) =>
          (!this.filterGroup || x.folder === this.filterGroup) &&
          (x.title + x.description + x.folder).toLowerCase().includes(this.filterWord.toLowerCase()),
      );
    },
    displayTime() {
      const raw = this.sync ? this.clock : this.dial;
      return this.site.clock === "12"
        ? (Number(raw.slice(0, 2)) % 12 || 12) + raw.slice(2) + (this.hour >= 12 ? " PM" : " AM")
        : this.site.clock === "日期"
          ? new Date().toLocaleDateString() + " " + raw.slice(0, 5)
          : raw;
    },
  },
  watch: {
    volume(n) {
      if (this._player) this._player.volume = n / 100;
    },
    song(s) {
      if (this.playing && this._player?.dataset.id !== String(s?.id)) this.playSong();
    },
    stage(s) {
      if (s === "admin") {
        this._player?.pause();
        this.musicPanel = false;
      }
    },
  },
  methods: {
    returnOwner() {
      // 从书房新开的预览标签页直接关闭，让原窗口保留当前编辑位置。
      if (new URLSearchParams(location.search).get("from") === "study") window.close();
      setTimeout(() => location.replace("/#admin"), 100);
    },
    resources(kind) {
      return site.resources
        .filter((x) => x.kind === kind)
        .sort((a, b) => a.position - b.position || b.id - a.id);
    },
    startVisit() {
      if (this.site.autoplay && this.song && !localStorage.getItem("rw:silent")) this.playSong();
      this.travel(this.site.background);
    },
    async playSong(index) {
      const p = this._player;
      if (!p) return;
      if (index !== undefined) this.track = index;
      if (!this.song) {
        p.pause();
        return;
      }
      if (index === undefined && this.playing && p.dataset.id === String(this.song.id)) {
        p.pause();
        localStorage.setItem("rw:silent", "1");
        return;
      }
      this.musicError = "";
      if (p.dataset.id !== String(this.song.id)) {
        p.src = "/api/files/" + this.song.id;
        p.dataset.id = this.song.id;
      }
      try {
        await p.play();
        localStorage.removeItem("rw:silent");
      } catch {
        this.musicError = "无法播放，请检查格式或重新点击播放";
      }
    },
    moveSong(step, auto = false) {
      const n = this.musicList.length;
      if (!n) return;
      let index = (this.track + step + n) % n;
      if (auto && this.site.mode === "单曲") index = this.track;
      if (auto && this.site.mode === "随机") index = Math.floor(Math.random() * n);
      this.playSong(index);
    },
    website() {
      if (this.panel === "网站分享") {
        this.clear();
        return;
      }
      this.clear();
      this.filterWord = this.filterGroup = "";
      this.panel = "网站分享";
      this.symbol = "link";
      this.category = 3;
      this.section = 2;
    },
    async shareArticle() {
      const u = new URL(location.href);
      u.search = "";
      u.hash = "post/" + encodeURIComponent(this.story[5].slug || "id:" + this.story[4]);
      try {
        await navigator.clipboard.writeText(u.href);
        this.toast("已复制文章链接");
      } catch {
        prompt("文章链接", u.href);
      }
    },
  },
  mounted() {
    const p = (this._player = new Audio());
    p.volume = this.volume / 100;
    p.onpause = () => (this.playing = false);
    p.onplaying = () => (this.playing = true);
    p.onended = () => this.moveSong(1, true);
    const init = async () => {
      if (!world.ready) {
        setTimeout(init, 120);
        return;
      }
      if (!this.flags.season || savedSeason() < 0)
        await this.chooseSeason(seasonCodes.indexOf(site.theme), false);
      if (location.hash === "#home" && site.background === "meadow") {
        await world.prepare(false);
        this.inside = false;
        world.visit(false);
      }
      if (location.hash === "#admin" && !this.guest) this.travel("admin");
      const legacy = { "#articles": 0, "#links": 3, "#messages": 4 };
      if (Object.hasOwn(legacy, location.hash)) {
        this.go("home");
        this.openCat(legacy[location.hash]);
      }
      if (location.hash.startsWith("#post/")) {
        let slug;
        try {
          slug = decodeURIComponent(location.hash.slice(6));
        } catch {
          slug = null;
        }
        const item = articles.find((a) => "id:" + a[4] === slug || (!!slug && a[5].slug === slug));
        if (item) {
          this.openCat(0);
          this.read(item);
        } else {
          this.panel = "文章不可用";
          this.pageText = "文章未开放或已移除。";
        }
      }
    };
    Vue.nextTick(init);
  },
};

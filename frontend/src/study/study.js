const newArticle = (category = 1) => ({
  title: "",
  body: "",
  category,
  published: false,
  version: 1,
  folder: "",
  access: category === 1 ? "public" : "owner",
  summary: "",
  tags: "",
  slug: "",
  cover: 0,
  position: 0,
});
const adminTabs = {
  posts: "文章",
  study: "学习资料",
  files: "文件管理",
  album: "摄影相册",
  music: "背景音乐",
  links: "网站分享",
  work: "项目",
  review: "审核",
  ai: "AI 助手",
  site: "站点设置",
  trash: "回收站",
  backup: "备份恢复",
  logs: "操作记录",
};
// 工具栏沿用首页的调色板和像素图标绘制方法。
art.folder =
  ".wwwww......./wyyyyywwwwww./wyyyyyyyyyyyw/wwwwwwwwwwwww/wyyyyyyyyyyyw/wyoooooooooyw/wyoooooooooyw/wyoooooooooyw/wwwwwwwwwwwww";
art.preview =
  "....wwwww..../..wwbbbbbbw../.wbbwwwwwbbw./wbbw.ddd.wbbw/wbbw.ddw.wbbw/wbbw.ddd.wbbw/.wbbwwwwwbbw./..wwbbbbbbw../....wwwww....";
art.gear =
  ".....ww...../..ww.ww.ww../.wwwwwwwwww./..wwwyywww../..wwy..yww../wwwy....ywww/wwwy....ywww/..wwy..yww../..wwwyywww../.wwwwwwwwww./..ww.ww.ww../.....ww.....";
art.bin =
  "....www...../...w...w..../.wwwwwwwwww./..wrrrrrrw../..wrwrwrww../..wrwrwrww../..wrwrwrww../..wrwrwrww../..wrrrrrrw../...wwwwww...";
art.disk =
  "wwwwwwwwww../wbbwwwwbwbw./wbbwwwwbwbbw/wbbwwwwbwbbw/wbbbbbbbbbbw/wbbbbbbbbbbw/wbwwwwwwwwbw/wbwwwwwwwwbw/wbwwwwwwwwbw/wbwwwwwwwwbw/wwwwwwwwwwww";
art.clock =
  "....wwww..../..wwbbbbww../.wbbbwbbbbw./.wbbbwbbbbw./wbbbbwbbbbbw/wbbbbwbbbbbw/wbbbbwwwbbbw/wbbbbbbbbbbw/.wbbbbbbbbw./.wbbbbbbbbw./..wwbbbbww../....wwww....";
const ownerIcons = {
  posts: "book",
  study: "pen",
  files: "folder",
  album: "camera",
  music: "music",
  links: "link",
  work: "tech",
  review: "letter",
  ai: "bot",
  site: "gear",
  trash: "bin",
  backup: "disk",
  logs: "clock",
};
const ruleSets = {
  posts: ["articles", "tech", "life", "archive", "search", "shareArticle"],
  album: ["album", "download"],
  music: ["music", "skip", "playlist"],
  links: ["links"],
  work: ["work", "examples"],
  review: ["mail", "writeMail", "postcard", "comments", "writeComments"],
  ai: ["assistant"],
  site: ["loft", "about", "season", "time", "effects", "wind", "background", "fullscreen", "docs"],
};
const ownerState = () => ({
  ...fileState(),
  archive: [],
  reviewNotes: [],
  ownerMail: [],
  inventory: [],
  autoList: [],
  revisions: [],
  prefs: null,
  edit: newArticle(),
  asset: null,
  previewHTML: "",
  drift: "",
  dirty: false,
  locker: "posts",
  deskVisible: true,
  wireDesk: { path: "", dots: [] },
  showRules: false,
  reviewFilter: "all",
  ownerSearch: "",
  ownerGroup: "",
  uploadGroup: "",
  bot: { chats: [] },
  chatId: 0,
  askText: "",
  pendingQuestion: "",
  snapshots: [],
  activity: [],
  pendingOnly: false,
  aiResult: "",
  editKey: "",
});
const study = {
  mixins: [writingDesk, mediaDesk, splitWriting, permissionDesk, fileDesk],
  components: {
    AccessChoice,
    GroupField: {
      components: { FieldChoice },
      template: "#group-field",
      props: ["modelValue", "placeholder", "choices", "label"],
      emits: ["update:modelValue"],
      computed: {
        text: {
          get() {
            return this.modelValue;
          },
          set(value) {
            this.$emit("update:modelValue", value);
          },
        },
      },
    },
  },
  data: () => ({
    ...ownerState(),
    signed: false,
    needsCode: false,
    configured: null,
    password: "",
    repeatPass: "",
    otp: "",
    busy: false,
    studyAlert: "",
    labels,
    adminTabs,
    ownerIcons,
    leftTools: ["posts", "study", "files", "album", "music", "links", "work", "review"],
    rightTools: ["ai", "site", "trash", "backup", "logs"],
    names,
    seasonCodes,
  }),
  watch: {
    signed(value) {
      this._wireObserver?.disconnect();
      if (value)
        this.$nextTick(() => {
          const { deskRail, deskPanel } = this.$refs;
          if (!deskRail || !deskPanel) return;
          this._wireObserver = new ResizeObserver(this.measureWire);
          for (const el of [deskRail, deskPanel, ...deskRail.children]) this._wireObserver.observe(el);
          this.measureWire();
        });
    },
    locker() {
      this.$nextTick(this.measureWire);
    },
    deskVisible() {
      this.$nextTick(this.measureWire);
    },
    stage(value, old) {
      if (value === "admin") this.checkSession();
      if (old === "admin") this.resetStudy();
    },
  },
  computed: {
    visibleResourceIds() {
      return new Set(this.site.resources.map((x) => x.id));
    },
    deskRules() {
      return ruleSets[this.locker] || [];
    },
    deskGroups() {
      return this.grouping.filter((k) => this.deskRules.includes(k.split(":")[0]));
    },
    reviewRows() {
      return [
        ...this.ownerMail.map((x) => ({ kind: "mail", entry: x })),
        ...this.reviewNotes.map((x) => ({ kind: "comments", entry: x })),
      ];
    },
    inbox() {
      return this.reviewRows
        .filter(
          (x) =>
            (this.reviewFilter === "all" || x.kind === this.reviewFilter) &&
            (!this.pendingOnly || !x.entry.approved),
        )
        .sort((a, b) => a.entry.approved - b.entry.approved || b.entry.id - a.entry.id);
    },
    pendingCount() {
      return this.reviewRows.filter((x) => !x.entry.approved).length;
    },
    grouping() {
      return [
        ...new Set(
          [...this.inventory, ...this.archive]
            .filter(
              (x) =>
                !x.deleted && x.folder && x.kind !== "study" && x.category !== 8 && x.category !== 4,
            )
            .map((x) => (x.kind || postSection[x.category]) + ":" + x.folder)
            .concat(Object.keys(this.prefs?.groups || {})),
        ),
      ].sort();
    },
    currentTalk() {
      return this.bot.chats.find((x) => x.id === this.chatId)?.messages || [];
    },
  },
  methods: {
    measureWire() {
      const { deskRail: rail, deskPanel: panel } = this.$refs;
      if (
        !rail ||
        !panel ||
        !this.deskVisible ||
        !this.leftTools.includes(this.locker)
      ) {
        if (this.wireDesk.path) this.wireDesk = { path: "", dots: [] };
        return;
      }
      const button = rail.querySelector(".current");
      if (!button) return;
      const a = button.getBoundingClientRect(),
        b = panel.getBoundingClientRect();
      if (rail.offsetWidth > rail.offsetHeight) {
        const x = (a.left + a.right) / 2;
        const y = rail.getBoundingClientRect().top + 1;
        this.wireDesk = {
          path: `M${x} ${y} V${b.bottom - 1}`,
          dots: [[x, y], [x, b.bottom - 1]],
        };
        return;
      }
      const x = rail.getBoundingClientRect().right - 1,
        y = (a.top + a.bottom) / 2;
      const end = b.left + 1,
        h = Math.max(
          b.top + 22,
          Math.min(b.bottom - 22, b.top + b.height / 2 + (y - innerHeight / 2) * 0.38),
        );
      const mid = (x + end) / 2;
      this.wireDesk = {
        path: "M" + x + " " + y + " H" + mid + " V" + h + " H" + end,
        dots: [
          [x, y],
          [end, h],
        ],
      };
    },
    resetStudy() {
      this.pauseFile();
      this._listRequest = null;
      clearTimeout(this._auto);
      this.signed = false;
      this.studyAlert = this.password = this.repeatPass = this.otp = "";
      Object.assign(this, ownerState());
      this.desk = false;
    },
    async runTask(fn) {
      if (this.busy) return;
      this.busy = true;
      this.studyAlert = "";
      try {
        await fn();
      } catch (e) {
        this.studyError(e);
      } finally {
        this.busy = false;
      }
    },
    studyError(e) {
      if (e.status === 401) this.resetStudy();
      this.studyAlert = e.message;
    },
    async checkSession() {
      this.configured = null;
      try {
        const s = await api("/auth/me");
        if (this.stage !== "admin") return;
        this.needsCode = s.totp;
        this.signed = s.authenticated;
        this.configured = s.configured;
        if (this.signed) await this.loadStudy();
      } catch (e) {
        this.studyError(e);
      }
    },
    async loadStudy() {
      const [posts, letters, notes, inventory, autoList, prefs, bot] = await Promise.all(
        ["posts", "mail", "comments", "resources", "autosaves", "site", "ai"].map((k) =>
          api("/admin/" + k),
        ),
      );
      if (this.stage !== "admin" || !this.signed) return;
      // 兼容尚未重启的本地服务，旧值在下次保存时统一写为公开。
      for (const row of [...posts, ...inventory]) {
        if (row.access === "inherit") row.access = "public";
      }
      Object.assign(this, {
        archive: posts,
        ownerMail: letters,
        reviewNotes: notes,
        inventory,
        autoList,
        prefs,
        bot,
      });
      for (const k of this.grouping) this.prefs.groups[k] ??= "public";
    },
    loginStudy() {
      return this.runTask(async () => {
        if (!this.configured && this.repeatPass !== this.password) throw Error("两次输入的密码不一致");
        await api("/auth/login", "POST", { password: this.password, code: this.otp });
        this.signed = this.configured = true;
        this.password = this.repeatPass = this.otp = "";
        await this.loadStudy();
      });
    },
    canLeave() {
      return !this.busy && (!this.dirty || confirm("有尚未保存的修改，确认离开吗？"));
    },
    logoutStudy() {
      if (this.canLeave())
        this.runTask(async () => {
          await api("/auth/logout", "POST");
          this.resetStudy();
        });
    },
    studyBack(exit = false) {
      if (!exit && this.desk) return this.switchDesk(this.locker);
      if (this.canLeave()) this.travel("exit");
    },
    chooseDesk(k) {
      if (!this.busy && this.locker === k && this.deskVisible && !this.desk && !this.dirty) {
        this.deskVisible = false;
        return;
      }
      this.switchDesk(k);
    },
    async switchDesk(k) {
      if (!this.canLeave()) return;
      clearTimeout(this._auto);
      this.desk = false;
      this.dirty = false;
      this.locker = k;

      this.deskVisible = true;
      this.showRules = false;
      this.reviewFilter = "all";
      this.asset = null;
      this.pendingOnly = false;
      this.studyAlert =
        this.previewHTML =
        this.ownerGroup =
        this.ownerSearch =
        this.uploadGroup =
        this.aiResult =
          "";
      this.$nextTick(() => {
        if (this.$refs.workspace) this.$refs.workspace.scrollTop = 0;
      });
      await this.runTask(async () => {
        await this.loadStudy();
        if (k === "files") await this.loadFiles();
        if (k === "backup") this.snapshots = await api("/admin/backups");
        if (k === "logs") this.activity = await api("/admin/logs");
      });
    },
    savePrefs() {
      this.runTask(async () => {
        await api("/admin/site", "PUT", this.prefs);
        this.dirty = false;
        await this.syncPublic();
        this.studyAlert = "设置已生效，可打开游客预览查看";
      });
    },
    accessStatus(item) {
      if (!item.kind && !item.published) return "草稿";
      if (item.access === "owner") return "仅房主";
      if (item.kind === "music" && !item.active) return "未入歌单";
      const visible = item.kind
        ? this.visibleResourceIds.has(item.id)
        : this.items.some((post) => post[4] === item.id);
      return visible ? "游客可见" : "上级限制";
    },
    quickAccess(item, access) {
      if (this.itemLock(item) || access === item.access) return;
      this.runTask(async () => {
        const path = item.kind ? "/admin/resources/" : "/admin/posts/";
        const change = item.kind ? { access } : { access, version: item.version };
        Object.assign(item, await api(path + item.id + "/access", "PATCH", change));
        await refreshSite();
        const status = this.accessStatus(item);
        const hints = {
          草稿: "已更新权限，草稿仍未发布",
          上级限制: "已保存，栏目或分组尚未开放",
          未入歌单: "已保存，加入播放列表后才会播放",
        };
        this.studyAlert = hints[status] || "已保存 · " + status;
      });
    },
    saveRule(scope, key, value) {
      this.runTask(async () => {
        const result = await api("/admin/site/rule", "PATCH", { scope, key, value });
        this.prefs.features = result.features;
        this.prefs.groups = result.groups;
        for (const k of this.grouping) this.prefs.groups[k] ??= "public";
        await this.syncPublic();
        this.studyAlert =
          "权限已保存 · " + (scope === "features" ? names[key] : key.slice(key.indexOf(":") + 1));
      });
    },
    async syncPublic() {
      await refreshSite();
      if (!this.flags.wind && this.audio) await this.windToggle();
      if (!this.flags.time) this.setHour(null);
      if (!this.flags.season || savedSeason() < 0)
        await this.chooseSeason(seasonCodes.indexOf(site.theme), false);
      this.volume = site.volume;
    },
    reviewStatus(x) {
      return !x.approved ? "pending" : x.hidden ? "hide" : "show";
    },
    moderateEntry(kind, x, operation) {
      if (operation === "delete" && !confirm("永久删除这条内容？")) return;
      this.runTask(async () => {
        const url = "/admin/" + kind + "/" + x.id;
        if (operation === "delete") {
          await api(url, "DELETE");
          const list = kind === "mail" ? this.ownerMail : this.reviewNotes;
          const index = list.findIndex((entry) => entry.id === x.id);
          if (index >= 0) list.splice(index, 1);
        } else if (kind === "mail") {
          // 只保存回信时保留原审核状态，避免误公开待审核的来信。
          const data = { reply: x.reply };
          if (operation !== "reply") Object.assign(data, { approved: true, hidden: operation === "hide" });
          Object.assign(x, await api(url, "PATCH", data));
        } else {
          const result = await api(url + "?hidden=" + (operation === "hide"), "PUT");
          Object.assign(x, result, { approved: true });
        }
        this.letters = [];
        this.studyAlert = operation === "reply" ? "回信已保存" : operation === "delete" ? "已删除" : "已更新审核状态";
      });
    },
    backupAction(file) {
      if (
        file &&
        !confirm("将用所选备份替换当前文章、资料、留言与设置。恢复前会自动备份当前状态，继续吗？")
      )
        return;
      this.runTask(async () => {
        await api("/admin/backups" + (file ? "/" + file + "/restore" : ""), "POST");
        this.snapshots = await api("/admin/backups");
        if (file) {
          await this.loadStudy();
          await refreshSite();
          this.letters = [];
        }
        this.studyAlert = file ? "已恢复，原有内容已生成安全备份" : "已创建备份";
      });
    },
    askBot(action) {
      this.runTask(async () => {
        const writing = !!action;
        const text = writing ? action + "，只返回结果。\n" + this.edit.body : this.askText.trim();
        if (!text || !this.bot.ready) return;
        if (!writing) {
          this.pendingQuestion = text;
          this.scrollTalk("ownerFeed");
        }
        let data;
        try {
          data = await api("/admin/ai", "POST", { text, chat: writing ? 0 : this.chatId });
        } finally {
          this.pendingQuestion = "";
        }
        if (writing) this.aiResult = data.reply;
        else {
          this.chatId = data.id;
          this.askText = "";
        }
        this.bot = await api("/admin/ai");
        this.scrollTalk("ownerFeed");
      });
    },
    removeTalk() {
      if (confirm("删除当前对话？"))
        this.runTask(async () => {
          await api("/admin/ai/" + this.chatId, "DELETE");
          this.chatId = 0;
          this.bot = await api("/admin/ai");
        });
    },
  },
  beforeUnmount() {
    this._wireObserver?.disconnect();
    window.removeEventListener("resize", this.measureWire);
  },
  mounted() {
    window.addEventListener("resize", this.measureWire);
    window.addEventListener("beforeunload", (e) => {
      if (this.dirty || this.fileJob?.running) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  },
};

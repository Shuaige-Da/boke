const lakeAssistant = {
  data: () => ({ lakeChat: [], lakeText: "", lakeBusy: false, lakeError: "" }),
  computed: {
    lakePrompts() {
      const hints = [];
      if (this.flags.search && this.items.length) hints.push("推荐一篇文章");
      if (this.flags.writeMail) hints.push("怎么给房主留言？");
      if (this.flags.background) hints.push("怎么切换背景？");
      if (this.flags.about) hints.push("如何联系房主？");
      return hints.slice(0, 3);
    },
  },
  watch: {
    stage(s) {
      if (s === "admin") this.clearLake();
    },
    category(n) {
      if (n === 5) this.scrollTalk("lakeFeed");
    },
    chatId() {
      this.scrollTalk("ownerFeed");
    },
    locker(k) {
      if (k === "ai") this.scrollTalk("ownerFeed");
    },
  },
  methods: {
    async copyAnswer(content) {
      try {
        await navigator.clipboard.writeText(content);
        this.studyAlert = "回复已复制";
      } catch {
        this.studyAlert = "无法访问剪贴板，请选中文字复制";
      }
    },
    scrollTalk(key) {
      this.$nextTick(() => {
        const el = this.$refs[key];
        if (el) el.scrollTop = el.scrollHeight;
      });
    },
    clearLake() {
      this._lakeToken = null;
      this.lakeChat = [];
      this.lakeError = this.lakeText = "";
      this.lakeBusy = false;
    },
    async askLake(hint) {
      const text = (hint || this.lakeText).trim();
      if (!text || this.lakeBusy || !this.flags.assistant) return;
      const token = (this._lakeToken = Symbol());
      const history = this.lakeChat
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
      this.lakeChat.push({ role: "user", content: text });
      this.lakeText = this.lakeError = "";
      this.lakeBusy = true;
      this.scrollTalk("lakeFeed");
      try {
        const result = await api("/assistant", "POST", { text, history });
        if (this._lakeToken === token)
          this.lakeChat.push({
            role: "assistant",
            content: result.reply,
            html: result.html,
            sources: result.sources,
          });
      } catch (e) {
        if (this._lakeToken === token) {
          this.lakeChat.pop();
          this.lakeText = text;
          this.lakeError = e.message;
        }
      } finally {
        if (this._lakeToken === token) {
          this.lakeBusy = false;
          this.scrollTalk("lakeFeed");
          this.$nextTick(() => this.$refs.lakeInput?.focus({ preventScroll: true }));
        }
      }
    },
    async readSource(source) {
      try {
        await loadLibrary();
        const item = this.items.find((x) => x[4] === source.id);
        if (!item) throw Error("这篇文章暂未开放");
        this.read(item);
      } catch (e) {
        this.lakeError = e.message;
      }
    },
  },
};

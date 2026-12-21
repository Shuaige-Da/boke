// 编辑区独立管理预览。异步渲染不会锁住输入框，过期响应也不能覆盖新正文。
const splitWriting = {
  data: () => ({ expandedPane: "", splitRatio: 50, renderedBody: "", previewError: "", stacked: false }),
  computed: {
    legacyBlocks() {
      return this.desk === "draft" && /^::(js|image)/m.test(this.edit.body)
        ? parseStory(this.edit.body)
        : null;
    },
  },
  watch: {
    "edit.body"() {
      this.schedulePreview();
    },
    desk(value) {
      this.expandedPane = "";
      this.renderedBody = this.previewError = "";
      this.schedulePreview();
    },
  },
  methods: {
    followSource() {
      const source = this.$refs.source,
        preview = this.$refs.livePreview;
      if (!source || !preview || this.expandedPane) return;
      const range = source.scrollHeight - source.clientHeight;
      preview.scrollTop =
        range > 0 ? (source.scrollTop / range) * (preview.scrollHeight - preview.clientHeight) : 0;
    },
    schedulePreview() {
      clearTimeout(this._previewTimer);
      const token = (this._previewToken = Symbol());
      this.previewError = "";
      const body = this.edit.body;
      if (this.desk !== "draft" || !body || this.legacyBlocks) {
        this.renderedBody = "";
        return;
      }
      this._previewTimer = setTimeout(async () => {
        try {
          const result = await api("/admin/preview", "POST", { body });
          if (token === this._previewToken) {
            this.renderedBody = result.html;
            this.$nextTick(this.followSource);
          }
        } catch (e) {
          if (token === this._previewToken) {
            this.renderedBody = "";
            this.previewError = "预览暂不可用，请检查书房登录状态或重试";
          }
        }
      }, 160);
    },
    zoomPane(k) {
      const workspace = this.$refs.workspace;
      if (!this.expandedPane) this._workspaceTop = workspace.scrollTop;
      this.expandedPane = this.expandedPane === k ? "" : k;
      this.$nextTick(() => (workspace.scrollTop = this.expandedPane ? 0 : this._workspaceTop || 0));
      this.$nextTick(() => {
        if (k === "edit") this.$refs.source?.focus({ preventScroll: true });
      });
    },
    adjustSplit(n) {
      this.splitRatio = Math.round(Math.min(80, Math.max(20, n)));
    },
    dragSplit(e) {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const box = this.$refs.split.getBoundingClientRect();
      this.adjustSplit(
        100 * (this.stacked ? (e.clientY - box.top) / box.height : (e.clientX - box.left) / box.width),
      );
    },
    startSplit(e) {
      if (e.button === 0) {
        e.currentTarget.setPointerCapture(e.pointerId);
        this.dragSplit(e);
      }
    },
    splitKeys(e) {
      const steps = { ArrowUp: -3, ArrowLeft: -3, ArrowDown: 3, ArrowRight: 3, Home: -100, End: 100 };
      if (!(e.key in steps)) return;
      e.preventDefault();
      this.adjustSplit(this.splitRatio + steps[e.key]);
    },
    splitLayout() {
      this.stacked = window.matchMedia("(max-width: 760px)").matches;
    },
  },
  mounted() {
    this.splitLayout();
    window.addEventListener("resize", this.splitLayout);
  },
  beforeUnmount() {
    clearTimeout(this._previewTimer);
    window.removeEventListener("resize", this.splitLayout);
  },
};

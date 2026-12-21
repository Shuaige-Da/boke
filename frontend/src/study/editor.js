// 手动保存才会改动正式版本。输入过程保存在独立的恢复区。
const writingDesk = {
  computed: {
    deskPosts() {
      return this.archive
        .filter(
          (x) =>
            !x.deleted &&
            (this.locker === "study" ? x.category === 8 : ![4, 8].includes(x.category)) &&
            this.matchesOwner(x),
        )
        .sort((a, b) => a.position - b.position);
    },
    recoverable() {
      return this.autoList.filter((x) =>
        this.locker === "study" ? x.data.category === 8 : x.data.category !== 8,
      );
    },
  },
  methods: {
    matchesOwner(x) {
      return (
        (!this.ownerGroup || this.ownerGroup === x.folder) &&
        (!this.ownerSearch ||
          [x.title, x.tags, x.folder, x.description, x.body]
            .join(" ")
            .toLowerCase()
            .includes(this.ownerSearch.toLowerCase()))
      );
    },
    async editPost(p, draft = null) {
      if (!this.canLeave()) return;
      this.edit = { ...(p || newArticle(this.locker === "study" ? 8 : 1)) };
      if (!p) this.edit.folder = this.ownerGroup;
      this.editKey = draft?.key || (p?.id ? "post-" + p.id : crypto.randomUUID());
      this.desk = "draft";
      this.revisions = [];
      this.previewHTML = this.aiResult = this.studyAlert = this.drift = "";
      this.dirty = !!draft;
      this.$nextTick(() => (this.$refs.workspace.scrollTop = 0));
      if (p?.id)
        this.runTask(async () => {
          this.revisions = await api("/admin/posts/" + p.id + "/history");
        });
    },
    queueSave() {
      this.dirty = true;
      this.drift = "正在记录…";
      this.previewHTML = "";
      clearTimeout(this._auto);
      this._auto = setTimeout(() => {
        const key = this.editKey;
        this._saving = api("/admin/autosaves/" + key, "PUT", this.edit)
          .then(() => {
            if (this.editKey === key) this.drift = "已自动保存";
          })
          .catch(() => (this.drift = "自动保存失败，请手动保存"));
      }, 750);
    },
    duplicateDraft() {
      this.edit = {
        ...this.edit,
        id: undefined,
        version: 1,
        published: false,
        slug: "",
        title: this.edit.title + "（副本）",
        access: "owner",
      };
      this.editKey = crypto.randomUUID();
      this.revisions = [];
      this.queueSave();
    },
    restoreVersion(p) {
      this.edit = { ...p, version: this.edit.version };
      this.queueSave();
      this.studyAlert = "已载入旧版，手动保存后生效";
    },
    dropAuto(k) {
      if (confirm("丢弃这份自动保存？"))
        this.runTask(async () => {
          await api("/admin/autosaves/" + k, "PUT", {});
          this.autoList = await api("/admin/autosaves");
        });
    },
    articleStatus(p) {
      if (!p.published) return "草稿";
      if (this.items.some((x) => x[4] === p.id)) return "游客可见";
      return p.access === "owner" ? "仅房主" : "上级限制";
    },
    quickAccess(p, event) {
      const access = event.target.value;
      event.target.value = p.access;
      this.runTask(async () => {
        const result = await api("/admin/posts/" + p.id + "/access", "PATCH", {
          version: p.version,
          access,
        });
        Object.assign(p, result);

        await refreshSite();
        this.studyAlert = !p.published
          ? "已更新权限，草稿仍未发布"
          : this.articleStatus(p) === "上级限制"
            ? "已保存，栏目或分组尚未开放"
            : "已保存 · " + this.articleStatus(p);
      });
    },
    savePost(published) {
      if (!this.edit.title.trim()) {
        this.studyAlert = "请先填写标题，正文会继续自动保存";
        this.$refs.workspace.querySelector(".entryTitle")?.focus();
        return;
      }
      if (published && !this.edit.body.trim()) {
        this.studyAlert = "发布前请填写正文";
        return;
      }
      this.runTask(async () => {
        clearTimeout(this._auto);
        await this._saving;
        const { id, day, deleted, ...values } = this.edit;
        if ([4, 8].includes(values.category)) {
          published = false;
          values.access = "owner";
        }
        const saved = await api("/admin/posts" + (id ? "/" + id : ""), id ? "PUT" : "POST", {
          ...values,
          published,
        });
        Object.assign(this.edit, saved, { published });
        this.dirty = false;
        this.drift = "";
        await api("/admin/autosaves/" + this.editKey, "PUT", {});
        this.editKey = "post-" + saved.id;
        await Promise.all([refreshSite(), this.loadStudy()]);
        this.revisions = await api("/admin/posts/" + saved.id + "/history");
        this.studyAlert = !published
          ? "已保存至书房"
          : this.items.some((i) => i[4] === saved.id)
            ? "文章已发布"
            : "已保存，当前权限仅房主可见";
      });
    },
    recyclePost(x) {
      if (!x.deleted && !confirm("将《" + x.title + "》移入回收站？")) return;
      this.runTask(async () => {
        await api(
          "/admin/posts/" + x.id + (x.deleted ? "/recover" : "?version=" + x.version),
          x.deleted ? "POST" : "DELETE",
        );
        await Promise.all([refreshSite(), this.loadStudy()]);
        this.studyAlert = x.deleted ? "已恢复为草稿" : "已移入回收站";
      });
    },
    insertPhoto(id) {
      if (!id) return;
      this.edit.body += "\n\n![插图](/api/files/" + id + ")\n";
      this.queueSave();
    },
  },
};

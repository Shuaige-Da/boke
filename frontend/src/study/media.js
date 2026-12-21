async function transfer(file, path) {
  const form = new FormData();
  form.append("file", file);
  const r = await fetch("/api/admin/" + path, { method: "POST", body: form });
  const data = await r.json();
  if (!r.ok) throw Error(file.name + " · " + data.detail);
  return data;
}
const mediaDesk = {
  computed: {
    assetList() {
      return this.inventory
        .filter((x) => !x.deleted && x.kind === this.locker && this.matchesOwner(x))
        .sort((a, b) => a.position - b.position);
    },
    groupChoices() {
      // 不依赖正在筛选的列表。学习笔记和上传的学习文档共用课程名。
      const groups = new Set();
      for (const item of this.inventory) {
        if (item.kind === this.locker && !item.deleted && item.folder) groups.add(item.folder);
      }
      if (this.locker === "posts" || this.locker === "study") {
        for (const post of this.archive) {
          if (post.deleted || !post.folder || post.category === 4) continue;
          if ((this.locker === "study") === (post.category === 8)) groups.add(post.folder);
        }
      }
      return [...groups].sort((a, b) => a.localeCompare(b, "zh-CN"));
    },
    isUpload() {
      return ["album", "music", "study"].includes(this.locker);
    },
    accepted() {
      return {
        album: "image/*",
        music: ".mp3,.wav,.ogg,.flac,.m4a",
        study: ".pdf,.md,.html,.docx,.pptx,.xlsx,.txt",
      }[this.locker];
    },
  },
  methods: {
    selectAsset(x) {
      this.desk = "asset";
      this.asset = x
        ? { ...x }
        : {
            kind: this.locker,
            title: "",
            url: "",
            description: "",
            folder: this.ownerGroup,
            stack: "",
            demo: "",
            access: "owner",
            position: 0,
          };
      this.dirty = false;
      this.studyAlert = this.previewHTML = "";
      if (x?.kind === "study" && [".md", ".txt", ".html"].includes(x.stack))
        this.runTask(
          async () => (this.previewHTML = (await api("/admin/study/" + x.id + "/read")).html),
        );
      this.$nextTick(() => (this.$refs.workspace.scrollTop = 0));
    },
    saveAsset() {
      this.runTask(async () => {
        const x = this.asset;
        await api("/admin/resources" + (x.id ? "/" + x.id : ""), x.id ? "PUT" : "POST", x);
        this.desk = false;
        this.dirty = false;
        this.asset = null;
        await Promise.all([refreshSite(), this.loadStudy()]);
        this.studyAlert = "资源已保存";
      });
    },
    recycleAsset(x) {
      if (!x.deleted && !confirm("将《" + x.title + "》移入回收站？")) return;
      this.runTask(async () => {
        await api("/admin/resources/" + x.id + "/trash?deleted=" + !x.deleted, "PUT");
        await Promise.all([refreshSite(), this.loadStudy()]);
        this.studyAlert = x.deleted ? "已恢复，仅房主可见" : "已移入回收站";
      });
    },
    uploadAssets(input) {
      const files = Array.from(input.files);
      input.value = "";
      if (!files.length) return;
      this.runTask(async () => {
        let done = 0;
        const failures = [];
        for (const file of files) {
          this.studyAlert = "正在上传 " + file.name;
          try {
            await transfer(
              file,
              "upload/" +
                this.locker +
                "?folder=" +
                encodeURIComponent(this.uploadGroup),
            );
            done++;
          } catch (e) {
            failures.push(e.message);
          }
        }
        this.ownerSearch = this.ownerGroup = "";
        await this.loadStudy();
        this.studyAlert = "已上传 " + done + " 项，默认仅房主可见。" + failures.join(" / ");
      });
    },
    async importPost(input) {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      let result;
      await this.runTask(async () => {
        result = await transfer(file, "import");
      });
      if (result) {
        this.editPost();
        Object.assign(this.edit, result);
        this.queueSave();
      }
    },
  },
};

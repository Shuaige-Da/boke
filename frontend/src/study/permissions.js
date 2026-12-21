const AccessChoice = {
  mixins: [choiceButton],
  props: {
    value: String,
  },
  emits: ["choose"],
  computed: {
    current() {
      if (this.locked) return "owner";
      if (this.review) return this.value;
      return ["public", "inherit"].includes(this.value) ? "public" : "owner";
    },
    options() {
      return this.review
        ? [
            ["show", "通过并公开"],
            ["hide", "隐藏"],
          ]
        : [
            ["public", "公开"],
            ["owner", "仅房主"],
          ];
    },
    caption() {
      return {
        public: "公开",
        owner: "仅房主",
        pending: "待审核",
        show: "审核通过",
        hide: "已隐藏",
      }[this.current];
    },
    tone() {
      return ["public", "show"].includes(this.current)
        ? "live"
        : this.current === "pending"
          ? "pending"
          : "private";
    },
  },
  methods: {
    pick(key) {
      if (key !== this.current && !this.locked) this.$emit("choose", key);
    },
  },
};

// 栏目本身仍可修改，只有受上级约束的分组和内容才显示为锁定状态。
const postSection = { 1: "tech", 2: "life", 3: "life", 6: "work", 7: "album", 9: "articles" };
const permissionDesk = {
  methods: {
    ruleLock(key) {
      const parents = {
        tech: "articles",
        archive: "articles",
        search: "articles",
        shareArticle: "articles",
        life: "loft",
        album: "loft",
        download: "album",
        playlist: "music",
        skip: "music",
        examples: "work",
        comments: "articles",
        writeComments: "comments",
        postcard: "mail",
        writeMail: "mail",
      };
      const parent = key === "life" && !this.flags.articles ? "articles" : parents[key];
      return parent && !this.flags[parent] ? "请先开放「" + names[parent] + "」" : "";
    },
    groupLock(key) {
      const section = key.split(":")[0];
      return this.flags[section] ? "" : "请先开放「" + names[section] + "」";
    },
    itemLock(item) {
      const section = item.kind || postSection[item.category];
      if (!section || section === "study") return "学习资料仅房主可见";
      if (!item.kind && !this.flags.articles) return "请先开放「全部文章」";
      if (!this.flags[section]) return "请先开放「" + names[section] + "」";
      const group = this.prefs.groups[section + ":" + item.folder];
      return group && group !== "public" ? "分组「" + item.folder + "」仅房主可见" : "";
    },
  },
};

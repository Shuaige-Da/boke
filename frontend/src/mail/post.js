const draftKey = "rw:stationery-v1";
const postcards = [
  ["04.06", "小橘", "今天，风把一片樱花吹进了信箱。\n\n路过的朋友，愿意留下一句今天发生的小事吗？"],
  [
    "07.19",
    "阿渡",
    "今天钓上来的第一样东西，是我上周掉进湖里的帽子。\n\n小橘坐在旁边，看起来比我还失望。",
  ],
  ["10.22", "南枝", "从湖对岸回来的路上，捡到了两片一模一样的枫叶。\n一片留给自己，一片夹在这封信里。"],
  ["12.09", "守灯人", "我看见了今年冬天的第一颗流星。\n\n许愿来不及了，就把这一小段星光寄给你吧。"],
].map(([date, name, text], pic) => ({ id: "demo" + pic, pic, name, text, date, demo: true }));
const blankPost = () => ({ pic: 0, name: "", text: "" });
function mailDate() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join(".");
}
const validPost = (m) =>
  m && typeof m.name === "string" && typeof m.text === "string" && [0, 1, 2, 3].includes(m.pic);
const postOffice = {
  data: () => ({
    letters: [],
    draftMail: blankPost(),
    sending: false,
    writing: false,
    mailIndex: 0,
    mailInfo: "",
    swipeX: 0,
    mailSent: false,
    savingImage: false,
    postNames: ["樱花来信", "栈桥垂钓", "秋日归途", "冬夜星愿"],
  }),
  computed: {
    visibleMail() {
      return this.letters.length ? this.letters : postcards;
    },
    card() {
      return this.writing ? this.draftMail : this.visibleMail[this.mailIndex] || postcards[0];
    },
  },
  watch: {
    draftMail: {
      deep: true,
      handler(m) {
        try {
          if (!m.text && !m.name && !m.pic) localStorage.removeItem(draftKey);
          else localStorage.setItem(draftKey, JSON.stringify(m));
        } catch {
          if (this.writing) this.mailInfo = "浏览器无法保存草稿，请先复制文字。";
        }
      },
    },
  },
  methods: {
    async openMail() {
      this.clear();
      this.writing = false;
      this.mailInfo = "";
      this.mailIndex = 0;
      this.section = 4;
      this.mailSent = false;
      $("postOffice").showModal();
      try {
        const items = await api("/mail");
        if (this.stage === "home") this.letters = items;
      } catch {
        this.mailInfo = "读取信箱失败，请重试";
      }
    },
    mailKey(e) {
      if (this.writing || e.altKey || e.metaKey || e.ctrlKey) return;
      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        this.stepMail(e.key === "ArrowLeft" ? -1 : 1);
      }
    },
    cancelPost(e) {
      if (this.writing) {
        e.preventDefault();
        this.returnToMail();
      }
    },
    stepMail(n) {
      this.mailInfo = "";
      this.mailSent = false;
      this.mailIndex = (this.mailIndex + n + this.visibleMail.length) % this.visibleMail.length;
    },
    swipeMail(e) {
      const dx = this.swipeX - e.changedTouches[0].clientX;
      if (Math.abs(dx) < 45) return;
      if (!this.writing) this.stepMail(Math.sign(dx));
      else this.draftMail.pic = (this.draftMail.pic + 4 + Math.sign(dx)) % 4;
    },
    writeMail() {
      if (!this.draftMail.text && !this.draftMail.name && !this.draftMail.pic)
        this.draftMail.pic = this.card.pic;
      this.mailInfo = "";
      this.writing = true;
      this.mailSent = false;
      nextTick(() => $("messageText").focus({ preventScroll: true }));
    },
    returnToMail() {
      this.writing = false;
      this.mailInfo = "";
    },
    async sendMail() {
      if (this.sending) return;
      const { pic, text, name } = this.draftMail;
      if (!text.trim()) {
        this.mailInfo = "写下一句话再投递吧。";
        $("messageText").focus();
        return;
      }
      this.sending = true;
      try {
        await api("/mail", "POST", { pic, text, name });

        this.writing = false;
        this.mailIndex = 0;
        this.draftMail = blankPost();
        this.mailInfo = "已投递 · 房主审核后可见";
        this.mailSent = true;
      } catch (e) {
        this.mailInfo = e.message;
      } finally {
        this.sending = false;
      }
    },
    async savePostcard() {
      if (this.savingImage) return;
      if (!this.card.text.trim()) {
        this.mailInfo = "请先写下想保存的文字。";
        return;
      }
      this.savingImage = true;
      try {
        await renderPost({ ...this.card }, this.postNames[this.card.pic]);
        this.mailInfo = "已生成 PNG 明信片 · 不含回信";
      } catch {
        this.mailInfo = "图片生成失败，请检查浏览器的下载设置。";
      } finally {
        this.savingImage = false;
      }
    },
  },
  mounted() {
    document.documentElement.style.setProperty("--mailArt", "url(" + assets.post + ")");
    try {
      const m = JSON.parse(localStorage.getItem(draftKey));

      if (validPost(m)) this.draftMail = m;
    } catch {}
  },
};

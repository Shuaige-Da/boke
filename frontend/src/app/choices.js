// 弹层挂到 body，共用权限按钮的展开动画，避开书房和阁楼的滚动裁剪。
const ChoiceMenu = {
  template: "#choice-menu",
  props: {
    anchor: HTMLElement,
    options: Array,
    current: [String, Number],
    caption: String,
    label: String,
    tone: String,
    review: Boolean,
    field: Boolean,
  },
  emits: ["pick", "close"],
  data: () => ({ above: false, visitor: false, position: {} }),
  mounted() {
    const el = this.anchor.closest(".groupField") || this.anchor;
    const rect = el.getBoundingClientRect();
    const compact = innerWidth <= 800 && el.closest(".rulePair");
    const minWidth = this.field ? rect.width : this.review ? 130 : compact ? 92 : 112;
    const width = Math.min(innerWidth - 12, Math.max(rect.width, minWidth));
    const left = Math.max(6, Math.min(innerWidth - width - 6, rect.x + (rect.width - width) / 2));
    const below = innerHeight - rect.bottom;
    // 优先原位向下展开。长菜单在框内滚动，仅底部连两行都放不下时向上。
    this.above = below < Math.min(100, this.options.length * 42 + 16) && rect.top > below;
    this.position = {
      left: left + "px",
      width: width + "px",
      [this.above ? "bottom" : "top"]: (this.above ? innerHeight - rect.bottom : rect.top) + "px",
      "--cap": rect.height + "px",
      "--initial-width": rect.width + "px",
      "--initial-offset": rect.left - left + "px",
      "--room": Math.min(300, (this.above ? rect.top : below) - 6) + "px",
    };
    if (this.field) {
      const style = getComputedStyle(el.querySelector("input") || el);
      this.position["--radius"] = style.borderTopLeftRadius;
      this.position["--pad"] = parseFloat(style.paddingLeft) + 1 + "px";
      this.position.font = style.font;
      this.position.letterSpacing = style.letterSpacing;
      this.visitor = !el.closest(".owner");
    }
    this._listeners = new AbortController();
    const opts = { capture: true, signal: this._listeners.signal };
    document.addEventListener("pointerdown", this.outside, opts);
    document.addEventListener("focusin", this.outside, opts);
    // 聚焦前的滚动事件可能在弹层打开后才到达，只在锚点真正移位时收起。
    window.addEventListener(
      "scroll",
      (event) => {
        if (event.composedPath().includes(this.$refs.menu)) return;
        const now = el.getBoundingClientRect();
        if (Math.abs(now.top - rect.top) > 1 || Math.abs(now.left - rect.left) > 1) this.close();
      },
      opts,
    );
    window.addEventListener("resize", this.outside, opts);
    this.$nextTick(() => {
      const menu = this.$refs.menu;
      if (!menu) return;
      // 先测量列表实际高度，让边框、阴影与选项一起从按钮高度展开。
      const list = menu.querySelector(".permissionOptions");
      menu.style.setProperty("--end", rect.height + list.offsetHeight + "px");
      menu.classList.add("ready");
      this.focusRow(
        menu.querySelector('[aria-checked="true"]:enabled') ||
          menu.querySelector("[data-value]:enabled"),
      );
    });
  },
  beforeUnmount() {
    this._listeners.abort();
  },
  methods: {
    outside(event) {
      if (!event.composedPath().includes(this.$refs.menu)) this.close();
    },
    focusRow(row) {
      if (!row) return;
      row.focus({ preventScroll: true });
      const list = row.parentElement;
      const y = row.offsetTop - list.offsetTop;
      if (y < list.scrollTop) list.scrollTop = y;
      else if (y + row.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = y + row.offsetHeight - list.clientHeight;
    },
    move(direction) {
      const rows = [...this.$refs.menu.querySelectorAll("[data-value]:enabled")];
      const index = rows.indexOf(document.activeElement);
      this.focusRow(rows[(index + direction + rows.length) % rows.length]);
    },
    close(restore = false) {
      this._listeners.abort();
      if (restore) this.anchor.focus({ preventScroll: true });
      this.$emit("close");
    },
    choose(key) {
      this.$emit("pick", key);
      this.close(true);
    },
  },
};

// 权限和普通字段使用相同的触发按钮、展开逻辑与键盘操作。
const choiceButton = {
  template: "#choice-button",
  components: { ChoiceMenu },
  inheritAttrs: false,
  props: { label: String, locked: String, review: Boolean },
  data: () => ({ open: false, field: false }),
  watch: {
    locked() {
      this.open = false;
    },
  },
  methods: {
    expand() {
      if (!this.locked) this.open = true;
    },
  },
};

const FieldChoice = {
  mixins: [choiceButton],
  props: { modelValue: [String, Number], choices: Array, placeholder: String },
  emits: ["update:modelValue", "change"],
  data: () => ({ field: true, tone: "" }),
  computed: {
    options() {
      return this.choices.map((item) => (Array.isArray(item) ? item : [item, item]));
    },
    current() {
      return this.modelValue;
    },
    caption() {
      if (this.placeholder) return this.modelValue || this.placeholder;
      return this.options.find(([key]) => key === this.current)?.[1] ?? "";
    },
  },
  methods: {
    pick(value) {
      if (value === this.current || this.$refs.anchor.matches(":disabled")) return;
      this.$emit("update:modelValue", value);
      this.$emit("change", value);
      // 保留编辑区原有的自动保存和未保存提示。
      this.$refs.anchor.dispatchEvent(new Event("input", { bubbles: true }));
    },
  },
};

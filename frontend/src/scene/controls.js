const cinematic = {
  data() {
    return {
      journey: false,
      hour: localHour(),
      sync: true,
      manual: 0,
      inside: world.inside,
      chooser: false,
      prior: "welcome",
      desk: false,
      items: articles,
    };
  },
  computed: {
    period() {
      let h = this.hour;
      return h < 5
        ? "深夜"
        : h < 7
          ? "黎明"
          : h < 11
            ? "清晨"
            : h < 16.5
              ? "晴昼"
              : h < 19
                ? "黄昏"
                : "夜晚";
    },
    dial() {
      return [Math.floor(this.hour), Math.floor(this.hour * 60 + 1e-6) % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
    },
    solar() {
      return this.hour >= 6 && this.hour < 18;
    },
  },
  methods: {
    setHour(m) {
      this.sync = m === null;
      if (this.sync) {
        this.hour = localHour();
        world.hour = null;
      } else {
        this.manual = Number(m);
        this.hour = this.manual / 60;
        world.hour = this.hour;
      }
      world.paint?.();
    },
    async travel(name) {
      if (this.journey || this.swapping || !world.ready) return;
      this.clear();
      const admin = name === "admin",
        leaving = name === "exit";
      if (admin) {
        this.prior = this.stage;
        this._priorInside = this.inside;
      }
      const target = admin ? "admin" : leaving ? this.prior : name === "back" ? "welcome" : "home";
      const dest = leaving ? this._priorInside : name === "window";
      if (target === this.stage && dest === this.inside) return;
      if (admin) $("study").style.backgroundImage = "url(" + assets.room + ")";
      if (dest !== this.inside) {
        this.journey = true;
        try {
          await world.prepare(dest);
        } catch {
          this.toast("场景加载失败，请重试");
          return;
        } finally {
          this.journey = false;
        }
      }
      const change = () => {
        world.admin = admin;
        this.desk = false;
        if (this.inside !== dest) {
          this.inside = dest;
          world.visit(dest);
        }
        this.go(target);
      };
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || world.paused) {
        change();
        $("study").style.opacity = admin ? 1 : 0;
        $("study").style.transform = "none";
        return;
      }
      this.journey = true;
      const wrap = $("world"),
        old = $("passage"),
        start = performance.now(),
        ms = admin ? 1480 : leaving ? 1020 : name === "back" ? 1190 : 1580;
      const room = $("study");
      if (!leaving) world.capture(old);
      const reverse = this.inside;
      const zoom = admin ? 2.8 : 1.58;
      const styles = document.documentElement.style;
      old.style.transformOrigin = admin
        ? Math.min(innerWidth, parseFloat(styles.getPropertyValue("--hutX")) * 1.22) +
          "px " +
          styles.getPropertyValue("--hutY")
        : "53% 47%";
      document.body.classList.add("moving");
      let crossed = false;
      const draw = (p) => {
        const fade = ease((p - 0.345) / 0.315);
        if (!crossed && p >= 0.315) {
          crossed = true;
          change();
        }
        // Two depth planes pass each other while the window frame settles.
        if (!leaving) {
          old.style.opacity = 1 - fade;
          old.style.transform = "scale(" + (1 + (zoom - 1) * ease(p / 0.88)) + ")";
          old.style.filter = "blur(" + fade * 5 + "px)";
        }
        if (admin || leaving) {
          const amount = admin ? fade : 1 - fade;
          room.style.opacity = amount;
          room.style.transform = "scale(" + (1 + 0.13 * (1 - amount)) + ")";
        } else if (crossed) {
          const near = 1 - ease((p - 0.25) / 0.75);
          world.lens(dest ? 1 - 0.42 * near : reverse ? 0.35 * near : 0.14 * near);
        }
      };
      const finish = () => {
        old.style.opacity = 0;
        old.style.filter = "none";
        old.width = old.height = 1;
        room.style.opacity = admin ? 1 : 0;
        world.lens(dest ? 1 : 0);
        this.journey = false;
        document.body.classList.remove("moving");
        world.travelFrame = null;
      };
      world.travelFrame = (p) => {
        draw(p);
        if (p >= 1) finish();
      };
      const tick = (now) => {
        const p = clamp((now - start) / ms);
        world.travelFrame(p);
        if (p < 1) requestAnimationFrame(tick);
      };
      draw(0);
      if (!world.test) requestAnimationFrame(tick);
    },
  },
  mounted() {
    setInterval(() => {
      if (this.sync) this.hour = localHour();
    }, 1000);
  },
};

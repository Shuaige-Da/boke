const seasonNames = ["春", "夏", "秋", "冬"];
const seasonCodes = ["spring", "summer", "autumn", "winter"];
const seasonViews = ["春日花坡", "盛夏原野", "金秋山谷", "冬日雪原"];
const calendarSeason = (date = new Date()) => Math.floor(((date.getMonth() + 10) % 12) / 3);
function savedSeason() {
  try {
    const value = localStorage.getItem("rw:season");
    if (seasonCodes.includes(value)) return seasonCodes.indexOf(value);
  } catch {}
  return -1;
}
const requestedSeason = savedSeason();
function backgroundKey(i, inside) {
  const key = i ? seasonCodes[i] + (inside ? "Window" : "Land") : inside ? "window" : "land";
  return assets[key] ? key : inside ? "window" : "land";
}
// 按当前视角解码风景。基础窗景还用于裁出窗框，首次进屋时才需要。
function makeSeasonLayers(images, pictures) {
  async function prepare(inside, season = world.season) {
    const key = backgroundKey(season, inside);
    const needed = inside && key !== "window" ? [key, "window"] : [key];
    await Promise.all(needed.map(async (name) => {
      if (images[name]) return;
      const img = new Image();
      img.src = assets[name];
      await img.decode();
      images[name] = img;
    }));
    if (!pictures[key]) pictures[key] = new PIXI.Texture(PIXI.BaseTexture.from(images[key]));
  }
  async function load(i) {
    const keys = [backgroundKey(i, false), backgroundKey(i, true)];
    await prepare(world.inside, i);
    world.season = i;
    const style = document.documentElement.style;
    style.setProperty("--field", "url(" + assets[keys[0]] + ")");
    style.setProperty("--win", "url(" + assets[keys[1]] + ")");
    document.body.dataset.season = seasonCodes[i];
    return true;
  }
  function release() {
    for (const key of Object.keys(images)) {
      if (!/(Land|Window)$/.test(key) || key.startsWith(seasonCodes[world.season])) continue;
      pictures[key].destroy(true);
      delete pictures[key];
      delete images[key];
    }
  }
  return { load, release, prepare };
}
function weatherLayer() {
  const flakes = Array.from({ length: 365 }, (_, i) => [
    (i * 0.61803399) % 1,
    (i * 0.73324983) % 1,
    (i * 0.294947) % 1,
    i * 1.37,
  ]);
  const mod = (v) => v - Math.floor(v);
  return function weather(g, t, wind, left, width) {
    const season = world.season;
    if (season === 1) return;
    if (season !== 3) {
      const autumn = season === 2;
      const palette = autumn
        ? ["#e39528", "#ce4d18", "#f8be40", "#973b22"]
        : ["#fff5fa", "#ffc9cf", "#ffaebb", "#ffede3"];
      g.save();
      const count = world.low ? 12 : autumn ? 43 : 25;
      for (let i = 0; i < count; i++) {
        const [a, b, d, p] = flakes[i];
        const x = left + mod(a + wind * (0.021 + 0.023 * d) + 0.024 * sin(t * 1.4 + p)) * width;
        const y = mod(b + t * (0.038 + 0.046 * d)) * 980 - 20 + sin(t * 1.5 + p) * 13;
        g.save();
        g.translate(x, y);
        g.rotate(t * 0.95 + p + sin(t * 1.9 + p));
        const size = (0.52 + d * 0.78) * (autumn ? 1 : 0.74);
        g.scale(size, size * (0.68 + 0.3 * cos(t * 2.8 + p)));
        g.globalAlpha = 0.74 + 0.24 * d;
        g.fillStyle = palette[i % 4];
        g.fillRect(-5, -2, 10, 4);
        g.fillRect(-3, -3, 6, 6);
        if (autumn) {
          g.fillRect(-1, -5, 3, 10);
          g.fillRect(4, -1, 4, 1);
        }
        g.fillStyle = autumn ? "#ffca52" : "#fff6ee";
        g.fillRect(-4, 0, 7, 1);
        g.restore();
      }
      g.restore();
      return;
    }
    g.save();
    for (let i = 0; i < flakes.length; i++) {
      const [a, b, d, p] = flakes[i];
      if (world.low && i % 2) continue;
      const x = left + mod(a + wind * (0.012 + d * 0.016) + Math.sin(t * 0.9 + p) * 0.016) * width;
      const y = mod(b + t * (0.051 + d * 0.091)) * 975 - 18;
      const r = 1 + 3 * d * d;
      g.globalAlpha = 0.36 + 0.6 * d;
      g.fillStyle = "#fffefa";
      g.fillRect(Math.floor(x), Math.floor(y), r, r);
      if (d > 0.91) {
        g.globalAlpha = 0.37;
        g.fillRect(x - r / 2, y + r / 3, r * 2, 1.5);
        g.fillRect(x + r / 3, y - r / 2, 1.5, 2 * r);
      }
    }
    g.restore();
  };
}
function snowyHut(g, hut) {
  g.save();
  g.translate(hut.x, hut.y);
  g.scale(hut.scale.x, hut.scale.y);
  g.fillStyle = "#acc0db";
  g.fill(new Path2D("M1 70L59 18H123V23H147V18H158L214 70L208 73L156 29L106 76Z"));
  g.fillStyle = "#fff4df";
  g.fill(
    new Path2D("M0 67L57 17H124V24H146V17H158L216 69H209L156 25L104 69L80 68L74 71H45L37 68L18 71Z"),
  );
  g.fillRect(125, 1, 24, 5);
  g.fillStyle = "#e4eaf9";
  g.fill(
    new Path2D(
      "M-7 117L23 108L41 113L79 110L98 106L112 108L158 98L184 100L208 95L224 103L198 101L141 111L72 115L26 114Z",
    ),
  );
  g.restore();
}

const seasonControl = {
  data: () => ({
    seasonNames,
    seasonViews,
    choice: requestedSeason,
    season: requestedSeason < 0 ? calendarSeason() : requestedSeason,
    swapping: false,
    seasonError: "",
  }),
  methods: {
    async chooseSeason(value, remember = true) {
      if (this.swapping || !world.ready || this.journey) return;
      this.swapping = true;
      this.seasonError = "";
      const target = value < 0 ? calendarSeason() : value;
      try {
        if (target !== this.season && (await world.setSeason(target))) this.season = target;
        this.choice = value;
        try {
          if (!remember) return;
          if (value < 0) localStorage.removeItem("rw:season");
          else localStorage.setItem("rw:season", seasonCodes[value]);
        } catch {
          this.seasonError = "只在本次访问生效";
        }
      } catch {
        this.seasonError = "场景加载失败，请重试";
      } finally {
        this.swapping = false;
      }
    },
  },
  mounted() {
    const refresh = () => {
      if (this.choice < 0 && this.season !== calendarSeason() && !document.hidden) this.chooseSeason(-1);
    };
    setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
  },
};

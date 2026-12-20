/* 《云上花巫》前端常量 — 镜像 API_SPEC.md 附录 A（D 块与后端 constants.py 共用同一套 id/名称/素材路径） */
(function () {
  "use strict";

  var WX_NAMES = ["晨晴", "长风", "暖霞", "阵雨", "飘雪", "星夜", "极光"];
  var WX_KEYS = ["sun", "wind", "glow", "rain", "snow", "star", "aurora"];

  var ISLANDS = [
    { id: 0, key: "sun",    name: "晓雾岛", emotion: "希望/期待", spell: "唤晴术", spirit: "露晞", collectible: "dew",   collectibleName: "露水", bg: "img/island1.webp", spiritImg: "img/spirits/spirit1.webp", colorVar: "var(--isl-1)", deepVar: "var(--isl-1-deep)", softVar: "var(--isl-1-soft)" },
    { id: 1, key: "wind",   name: "风吟岛", emotion: "自由/勇气", spell: "御风术", spirit: "扶摇", collectible: "cloud", collectibleName: "云絮", bg: "img/island2.webp", spiritImg: "img/spirits/spirit2.webp", colorVar: "var(--isl-2)", deepVar: "var(--isl-2-deep)", softVar: "var(--isl-2-soft)" },
    { id: 2, key: "glow",   name: "栖霞岛", emotion: "温柔/依恋", spell: "暖霞术", spirit: "晚晴", collectible: "cloud", collectibleName: "云絮", bg: "img/island3.webp", spiritImg: "img/spirits/spirit3.webp", colorVar: "var(--isl-3)", deepVar: "var(--isl-3-deep)", softVar: "var(--isl-3-soft)" },
    { id: 3, key: "rain",   name: "新雨岛", emotion: "释怀/治愈", spell: "唤雨术", spirit: "霁月", collectible: "dew",   collectibleName: "露水", bg: "img/island4.webp", spiritImg: "img/spirits/spirit4.webp", colorVar: "var(--isl-4)", deepVar: "var(--isl-4-deep)", softVar: "var(--isl-4-soft)" },
    { id: 4, key: "snow",   name: "映雪岛", emotion: "坚韧/沉静", spell: "护寒术", spirit: "听雪", collectible: "snow",  collectibleName: "雪晶", bg: "img/island5.webp", spiritImg: "img/spirits/spirit5.webp", colorVar: "var(--isl-5)", deepVar: "var(--isl-5-deep)", softVar: "var(--isl-5-soft)" },
    { id: 5, key: "star",   name: "星垂岛", emotion: "宁静/思念", spell: "唤月术", spirit: "望舒", collectible: "star",  collectibleName: "星屑", bg: "img/island6.webp", spiritImg: "img/spirits/spirit6.webp", colorVar: "var(--isl-6)", deepVar: "var(--isl-6-deep)", softVar: "var(--isl-6-soft)" },
    { id: 6, key: "aurora", name: "极光岛", emotion: "惊奇/憧憬", spell: "极光术", spirit: "惊鸿", collectible: "star",  collectibleName: "星屑", bg: "img/island7.webp", spiritImg: "img/spirits/spirit7.webp", colorVar: "var(--isl-7)", deepVar: "var(--isl-7-deep)", softVar: "var(--isl-7-soft)" }
  ];

  var COLLECTIBLES = { dew: "露水", cloud: "云絮", star: "星屑", snow: "雪晶" };
  var COLLECTIBLE_ORDER = ["dew", "cloud", "star", "snow"];
  /* 采集物回收价（镜像 constants.py COLLECTIBLE_PRICES）：点顶栏小彩点可手动售出 */
  var COLLECTIBLE_PRICES = { dew: 2, cloud: 2, star: 4, snow: 3 };
  /* 顶栏小彩点悬浮提示：这是什么 + 掉落天气 + 用途 + 回收价 */
  var COLLECTIBLE_TIPS = {
    dew: "露水 · 晨晴 / 阵雨天的清晨掉落 · 熬花露用 · 点一点可售出（每个 2 金）",
    cloud: "云絮 · 长风 / 暖霞天的清晨掉落 · 熬花露用 · 点一点可售出（每个 2 金）",
    star: "星屑 · 星夜 / 极光天的清晨掉落 · 熬花露用 · 点一点可售出（每个 4 金）",
    snow: "雪晶 · 飘雪天的清晨掉落 · 熬花露用 · 点一点可售出（每个 3 金）"
  };

  var FLOWER_NAMES = [
    "向日葵", "雏菊", "金盏花",
    "蒲公英", "风铃草", "矢车菊",
    "虞美人", "花菱草", "郁金香",
    "绣球", "鸢尾", "荷花",
    "腊梅", "红山茶", "雪滴花",
    "昙花", "月见草", "夜来香",
    "绿绒蒿", "蓝花楹", "蓝铃花"
  ];
  var FLOWER_FILES = [
    "sunflower", "daisy", "marigold",
    "dandelion", "bellflower", "cornflower",
    "poppy", "california_poppy", "tulip",
    "hydrangea", "iris", "lotus",
    "wintersweet", "camellia", "snowdrop",
    "epiphyllum", "evening_primrose", "night_jasmine",
    "blue_poppy", "jacaranda", "bluebell"
  ];
  var HYDRANGEA_COLORS = ["blue", "purple", "pink"]; // tstate 0 / 1 / 2

  /** 花图路径（相对站点根，直接可用作 img src）；绣球按 tstate 给蓝/紫/粉 */
  function flowerImg(flowerId, tstate, isHydrangea) {
    if (isHydrangea) {
      var t = Math.max(0, Math.min(2, tstate | 0));
      return "/static/img/flowers/hydrangea_" + HYDRANGEA_COLORS[t] + ".webp";
    }
    return "/static/img/flowers/" + FLOWER_FILES[flowerId] + ".webp";
  }

  /** 统一把 static 相对路径（如 "img/flowers/daisy.webp"）转成可用的 URL */
  function asset(rel) {
    return rel ? "/static/" + String(rel).replace(/^\/+/, "") : "";
  }

  /* ---------- 天气挂件内联 SVG（24×24，描边 currentColor 2px 圆头；晴/风/霞/雨/雪/月星/极光波） ---------- */
  function svg(inner) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + "</svg>";
  }
  var WX_ICON = [
    // 0 晨晴：太阳
    svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>'),
    // 1 长风：三道风线
    svg('<path d="M3 8h9.5a2.4 2.4 0 1 0-2.3-3.1"/><path d="M3 12.5h15a2.4 2.4 0 1 1-2.3 3.1"/><path d="M3 17h8a2 2 0 1 1-1.9 2.6"/>'),
    // 2 暖霞：霞云遮日
    svg('<circle cx="16.8" cy="7.6" r="2.4"/><path d="M6.2 18.2h10.6a3 3 0 0 0 .4-5.97A4.5 4.5 0 0 0 8.9 10.9a3.6 3.6 0 0 0-2.7 7.3z"/>'),
    // 3 阵雨：云 + 雨滴
    svg('<path d="M7 13.8a4 4 0 0 1 .6-7.96A5 5 0 0 1 17 7.4a3.5 3.5 0 0 1 0 6.4z"/><path d="M8.3 16.6l-1 3M12.5 16.6l-1 3M16.7 16.6l-1 3"/>'),
    // 4 飘雪：雪花
    svg('<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/><path d="M10 4.6L12 6.2l2-1.6M10 19.4L12 17.8l2 1.6"/>'),
    // 5 星夜：月牙 + 星
    svg('<path d="M18.6 14.6A7 7 0 0 1 9.4 5.4a7 7 0 1 0 9.2 9.2z"/><path d="M17 3.6l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z"/>'),
    // 6 极光：三道极光波
    svg('<path d="M3 8.5c3-3 6-3 9 0s6 3 9 0"/><path d="M3 13.5c3-3 6-3 9 0s6 3 9 0"/><path d="M3 18.5c3-3 6-3 9 0s6 3 9 0"/>')
  ];

  /* ---------- 花圃槽位：舞台宽高百分比坐标（土块椭圆中心；D2-1 已对照 7 张岛背景图微调）----------
   * 后三块为远排（y≈74–78%），前三块为近排（y≈85–87%，土块底边在底栏撕纸边之上）；
   * 各岛都避开左下/右下的原画花丛与右侧云灵卡（右上）区域。 */
  var SLOTS = [
    [{ x: 30, y: 78 }, { x: 46, y: 76 }, { x: 62, y: 78 }, { x: 26, y: 87 }, { x: 43, y: 87 }, { x: 60, y: 87 }], // 晓雾岛
    [{ x: 34, y: 76 }, { x: 48, y: 74 }, { x: 62, y: 76 }, { x: 31, y: 86 }, { x: 47, y: 86 }, { x: 63, y: 86 }], // 风吟岛
    [{ x: 36, y: 76 }, { x: 50, y: 74 }, { x: 64, y: 76 }, { x: 33, y: 86 }, { x: 50, y: 86 }, { x: 67, y: 86 }], // 栖霞岛
    [{ x: 37, y: 76 }, { x: 51, y: 74 }, { x: 65, y: 76 }, { x: 34, y: 86 }, { x: 50, y: 86 }, { x: 66, y: 86 }], // 新雨岛
    [{ x: 32, y: 76 }, { x: 48, y: 74 }, { x: 64, y: 76 }, { x: 29, y: 86 }, { x: 46, y: 86 }, { x: 63, y: 86 }], // 映雪岛
    [{ x: 26, y: 75 }, { x: 40, y: 74 }, { x: 54, y: 75 }, { x: 23, y: 85 }, { x: 39, y: 85 }, { x: 55, y: 85 }], // 星垂岛
    [{ x: 31, y: 76 }, { x: 47, y: 74 }, { x: 63, y: 76 }, { x: 28, y: 86 }, { x: 45, y: 86 }, { x: 62, y: 86 }]  // 极光岛
  ];

  window.CBW = {
    STAGE_W: 1344,
    STAGE_H: 768,
    WX_NAMES: WX_NAMES,
    WX_KEYS: WX_KEYS,
    WX_ICON: WX_ICON,
    ISLANDS: ISLANDS,
    COLLECTIBLES: COLLECTIBLES,
    COLLECTIBLE_ORDER: COLLECTIBLE_ORDER,
    COLLECTIBLE_PRICES: COLLECTIBLE_PRICES,
    COLLECTIBLE_TIPS: COLLECTIBLE_TIPS,
    FLOWER_NAMES: FLOWER_NAMES,
    FLOWER_FILES: FLOWER_FILES,
    HYDRANGEA_COLORS: HYDRANGEA_COLORS,
    flowerImg: flowerImg,
    asset: asset,
    SLOTS: SLOTS
  };
})();

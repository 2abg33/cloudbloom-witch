/* 《云上花巫》文案完整性检查（零依赖，Node 运行）：node tools/test_copy.js
 * 在沙箱里执行 static/js/copy.js 取出 CBWCopy，检查定稿文案是否齐全，并扫描显示层是否残留旧名。 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
let checks = 0, fails = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("  FAIL: " + msg); } }

const code = fs.readFileSync(path.join(root, "static/js/copy.js"), "utf8");
const sandbox = { window: {} };
const lsData = {};
sandbox.window.localStorage = {
  getItem: k => (k in lsData ? lsData[k] : null),
  setItem: (k, v) => { lsData[k] = String(v); },
  removeItem: k => { delete lsData[k]; }
};
new Function("window", code)(sandbox.window);
const C = sandbox.window.CBWCopy;

ok(!!C, "CBWCopy exported");
ok(C.CHAPTERS.length === 7, "7 chapters");
const titles = ["朝露待晞", "长风万里", "人间晚晴", "虹销雨霁", "雪落无声", "星河欲转", "极光如绸"];
ok(C.CHAPTERS.every((c, i) => c.title === titles[i] && !!c.label), "chapter titles match");
ok(C.FLOWER_LANG.length === 21 && C.FLOWER_LANG.every(s => typeof s === "string" && s.length >= 3 && s.length <= 6), "21 flower languages, 3-6 chars");
ok(new Set(C.FLOWER_LANG).size === 21, "flower languages unique");
ok(C.ISLANDS.length === 7, "7 island copy entries");
C.ISLANDS.forEach((it, i) => {
  ok(it.incantation && it.incantation.length > 8, `island ${i} incantation`);
  ok(Array.isArray(it.poem) && it.poem.length >= 4 && it.poem.every(s => s.length > 0), `island ${i} poem`);
  ok(Array.isArray(it.story) && it.story.length >= 2 && it.story.every(s => s.length >= 12), `island ${i} story`);
  ["first", "wake", "gift", "daily"].forEach(k => ok(it.lines && it.lines[k] && it.lines[k].length >= 6, `island ${i} line ${k}`));
  ok(it.grandma && it.grandma.title && it.grandma.title.indexOf("奶奶的手记") >= 0 && it.grandma.text.indexOf("奶奶") >= 0, `island ${i} grandma note`);
});
ok(C.FINAL_NOTE && C.FINAL_NOTE.title && C.FINAL_NOTE.text.indexOf("《花事簿》") >= 0, "final note names 《花事簿》");
ok(C.PROLOGUE.length === 7 && C.PROLOGUE.every(st => st.length >= 4), "prologue 7 stanzas");
ok(C.CAT.early.length === 4 && C.CAT.mid.length === 4 && C.CAT.late.length === 3 && C.CAT.ending.length === 3, "cat line counts");
ok(Array.isArray(C.WITCH_NOTES) && C.WITCH_NOTES.length === 7 && C.WITCH_NOTES.every(t => t.indexOf("今天我学会了") === 0), "7 witch notes (今天我学会了…)");

// 玩家昵称：开局输入的昵称替换显示层里的「小女巫」
ok(typeof C.playerName === "function" && typeof C.storedName === "function" && typeof C.setPlayerName === "function" && typeof C.withName === "function", "player name helpers exported");
ok(C.playerName() === "小女巫" && C.storedName() === "" && C.withName("小女巫来了。") === "小女巫来了。", "default player name is 小女巫");
ok(C.setPlayerName("  阿团  ") === "阿团" && C.playerName() === "阿团", "setPlayerName trims and saves");
ok(C.withName("小女巫来了。") === "阿团来了。" && C.withName(C.ENDING.paras[0]).indexOf("阿团摘下尖帽子") >= 0, "withName replaces 小女巫 with nickname in copy");
ok(C.withName(C.PROLOGUE[2].join("")).indexOf("阿团来了。") >= 0, "prologue stanza 3 uses nickname");
ok(C.setPlayerName("一二三四五六七八九十") === "一二三四五六七八", "nickname capped at 8 chars");
ok(C.setPlayerName("$&A") === "$&A" && C.withName("小女巫来了") === "$&A来了", "withName is dollar-replacement safe");
ok(C.setPlayerName("   ") === "小女巫" && C.playerName() === "小女巫", "blank nickname falls back to 小女巫");
delete lsData["cbw_pname_v1"]; lsData["cbw_wname_v1"] = "旧题名";
ok(C.storedName() === "旧题名" && C.playerName() === "旧题名", "legacy 题名 (cbw_wname_v1) reused as nickname");
delete lsData["cbw_wname_v1"];
ok(C.playerName() === "小女巫", "reset to default");
// 昵称相关硬编码不再残留在显示代码里
["static/js/game.js", "static/js/overlays.js", "static/js/main.js"].forEach(f => {
  const txt = fs.readFileSync(path.join(root, f), "utf8");
  ["小女巫的手账", "小女巫的手记", "小女巫念", "小女巫都学会了", "小女巫已学会", "小女巫才会", "小女巫的第一天", "点一点小女巫"].forEach(n => ok(txt.indexOf(n) < 0, `${f} has no hardcoded "${n}"`));
});
const ovTxt = fs.readFileSync(path.join(root, "static/js/overlays.js"), "utf8");
ok(ovTxt.indexOf("askName") >= 0 && ovTxt.indexOf("askName: askName") >= 0, "overlays.js exposes askName");
const mainTxt = fs.readFileSync(path.join(root, "static/js/main.js"), "utf8");
ok(mainTxt.indexOf("askName") >= 0 && mainTxt.indexOf("withName") >= 0, "main.js asks nickname on new game and renders prologue with name");
ok(ovTxt.indexOf("withName") >= 0 && fs.readFileSync(path.join(root, "static/css/base.css"), "utf8").indexOf("#name-mask") >= 0, "name modal styled and copy templated");
// 2026-12-20 续改：花事簿卡片买种/售出库存、顶栏采集物小圆点售出
const gameTxt2 = fs.readFileSync(path.join(root, "static/js/game.js"), "utf8");
ok(ovTxt.indexOf("data-buyseed") >= 0 && ovTxt.indexOf("data-sell-flower") >= 0 && ovTxt.indexOf('"/api/sell"') >= 0 && ovTxt.indexOf("refreshHome: refreshHome") >= 0, "overlays.js: buy seed & sell stock on almanac cards + refreshHome");
ok(gameTxt2.indexOf('"/api/sell"') >= 0 && gameTxt2.indexOf("coll-btn") >= 0 && gameTxt2.indexOf("openCollPop") >= 0 && gameTxt2.indexOf("COLLECTIBLE_PRICES") >= 0, "game.js: collectible dots sellable via /api/sell");
ok(fs.readFileSync(path.join(root, "static/js/islands.js"), "utf8").indexOf("COLLECTIBLE_PRICES") >= 0, "islands.js mirrors COLLECTIBLE_PRICES");
ok(fs.readFileSync(path.join(root, "static/css/overlays.css"), "utf8").indexOf(".fc-trade") >= 0 && fs.readFileSync(path.join(root, "static/css/game.css"), "utf8").indexOf(".coll-pop") >= 0, "trade + collectible popover styles present");
// 2026-12-20 续调：学会甘霖咒后水壶与甘霖咒融合成一个按钮（不再有独立的 #hb-water-all）
const htmlSrc2 = fs.readFileSync(path.join(root, "static/index.html"), "utf8");
ok(htmlSrc2.indexOf('id="hb-water-all"') < 0 && htmlSrc2.indexOf('id="hb-water"') >= 0, "index.html: no separate 甘霖咒 button (merged into #hb-water)");
ok(gameTxt2.indexOf("rain-all") >= 0 && gameTxt2.indexOf("toggleWater") >= 0 && gameTxt2.indexOf("waterAll()") >= 0, "game.js: merged water button switches to 甘霖咒 (rain-all)");
ok(fs.readFileSync(path.join(root, "static/css/game.css"), "utf8").indexOf(".hb-water.rain-all") >= 0 && fs.readFileSync(path.join(root, "static/css/game.css"), "utf8").indexOf(".hb-water-all") < 0, "game.css: rain-all merged style, old hb-water-all removed");
ok(Array.isArray(C.WITCH_SAY) && C.WITCH_SAY.length >= 8 && C.WITCH_SAY.every(t => t.length >= 4), "witch click lines");
ok(Array.isArray(C.WITCH_HOME_SAY) && C.WITCH_HOME_SAY.length >= 8 && C.WITCH_HOME_SAY.every(t => t.length >= 4), "witch home click lines");
ok(Array.isArray(C.CAT_HOME) && C.CAT_HOME.length >= 8 && C.CAT_HOME.every(t => t.length >= 4), "cat home click lines");
ok(Array.isArray(C.CAT_SPIRIT) && C.CAT_SPIRIT.length === 7, "cat × spirit: 7 islands");
C.CAT_SPIRIT.forEach((cs, i) => ["fog", "awake", "gifted"].forEach(k => {
  ok(cs[k] && cs[k].cat && cs[k].cat.length >= 6 && cs[k].spirit && cs[k].spirit.length >= 4, `cat × spirit island ${i} ${k}`);
}));
ok(C.MORNING.spirit.length === 7 && C.MORNING.grandma.length === 5 && C.MORNING.seed.length === 3, "morning note counts");
ok(C.MORNING.spirit.every(t => /——(露晞|扶摇|晚晴|霁月|听雪|望舒|惊鸿)$/.test(t)), "spirit notes signed with new names");
ok(C.MORNING.grandma.every(t => /——奶奶$/.test(t)), "grandma notes signed");
ok(C.ENDING.title === "七色花" && C.ENDING.paras.length === 8 && !("colors" in C.ENDING), "ending 七色花 (no literal 赤橙黄绿青蓝紫 labels)");
ok(C.ENDING.paras.join("").indexOf("七座岛的颜色") >= 0, "ending says petals are the seven islands' colours");
// 七色花不写死“赤橙黄绿青蓝紫”字面（花瓣直接取七岛主色）
["static/js/copy.js", "static/js/overlays.js", "static/index.html"].forEach(f => {
  const txt = fs.readFileSync(path.join(root, f), "utf8");
  ok(txt.indexOf("赤橙黄绿青蓝紫") < 0 && txt.indexOf("赤、橙") < 0, `${f} has no 赤橙黄绿青蓝紫 wording`);
});
ok(C.ENDING.paras.join("").indexOf("月光为引，七色为墨——开我自己的花") >= 0, "ending incantation");
ok(C.ENDING.paras.join("").indexOf("奶奶的") >= 0 && C.ENDING.paras.join("").indexOf("最后一页，给你自己") >= 0, "ending last-page pencil line");

// 旧名残留检查（显示文案层）
const oldNames = ["晨露岛", "风铃岛", "晚霞岛", "雨后岛", "雪霁岛", "星夜岛", "露希", "铃风", "晚晚", "小虹", "雪宁", "星眠", "小极", "煤球", "云上花祭"];
const files = ["static/js/copy.js", "static/js/islands.js", "static/js/game.js", "static/js/overlays.js", "static/js/audio.js", "static/js/main.js", "static/index.html", "constants.py"];
files.forEach(f => {
  const txt = fs.readFileSync(path.join(root, f), "utf8");
  oldNames.forEach(n => ok(txt.indexOf(n) < 0, `${f} has no old name "${n}"`));
});
// 2026-12-20 晚：书名统一为《花事簿》：不得残留旧名“花谱/画谱”；并要求显示层确实使用《花事簿》
const nameFiles = ["static/js/copy.js", "static/js/islands.js", "static/js/game.js", "static/js/overlays.js", "static/js/audio.js", "static/js/main.js", "static/index.html", "constants.py", "game.py", "app.py"];
nameFiles.forEach(f => {
  const txt = fs.readFileSync(path.join(root, f), "utf8");
  ok(txt.indexOf("花谱") < 0 && txt.indexOf("画谱") < 0, `${f} has no legacy book name (花谱/画谱)`);
});
["static/js/copy.js", "static/js/overlays.js", "static/index.html"].forEach(f => {
  ok(fs.readFileSync(path.join(root, f), "utf8").indexOf("花事簿") >= 0, `${f} uses book name 花事簿`);
});
const htmlTxt = fs.readFileSync(path.join(root, "static/index.html"), "utf8");
// 2026-12-20 续改：图鉴 + 手账 融合成一本《花事簿》（底栏只剩一个入口，书内用「图鉴 / 手账」切换）
ok(htmlTxt.indexOf('id="hb-diary"') < 0 && htmlTxt.indexOf('id="hb-almanac"') >= 0 && htmlTxt.indexOf(">花事簿<") >= 0, "index.html: single 花事簿 entry (no separate 手账 button)");
ok(htmlTxt.indexOf("继续花事簿") >= 0, "index.html labels 继续花事簿");
ok(ovTxt.indexOf("book-modes") >= 0 && ovTxt.indexOf("data-book-view") >= 0 && ovTxt.indexOf(">花事簿<") >= 0 && ovTxt.indexOf(">图鉴</button>") >= 0 && ovTxt.indexOf("renderDiaryPage") >= 0 && ovTxt.indexOf("DIARY") < 0, "overlays.js: one book 花事簿 with 图鉴/手账 views (old DIARY overlay removed)");
ok(ovTxt.indexOf("data-sell-qty") >= 0 && ovTxt.indexOf("stock_top") >= 0 && ovTxt.indexOf("book-shop") >= 0, "overlays.js: sell-one button, stock_top price, coin pill opens shop");
ok(fs.readFileSync(path.join(root, "static/css/overlays.css"), "utf8").indexOf(".book-mode") >= 0, "book-mode toggle styled");
// 云灵卡不再挂“看故事”票签
["static/js/game.js", "static/js/overlays.js", "static/index.html"].forEach(f => {
  ok(fs.readFileSync(path.join(root, f), "utf8").indexOf("看故事") < 0, `${f} has no 看故事 tag`);
});
ok(fs.readFileSync(path.join(root, "static/js/game.js"), "utf8").indexOf("spirit-more") < 0, "game.js has no spirit-more tag");

if (fails) { console.log(`FAILED ${fails}/${checks} COPY CHECKS`); process.exit(1); }
console.log(`ALL ${checks} COPY CHECKS PASSED`);

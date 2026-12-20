/* 《云上花巫》岛屿主界面（D2-1）：花圃槽位 / 种子袋 / 浇水 / 施法 / 云灵立绘卡 / 信息卡 / 墨团提示 */
(function () {
  "use strict";

  var CBW = window.CBW;
  var api = CBW.api;
  function $(id) { return document.getElementById(id); }
  function A(name) { if (window.CBWAudio) window.CBWAudio.sfx(name); }
  function hasPerk(k) { return !!(S.state && S.state.perks && S.state.perks[k]); }
  /* 玩家昵称（开局在扉页写下；未填则叫「小女巫」） */
  function pname() { return (window.CBWCopy && window.CBWCopy.playerName) ? window.CBWCopy.playerName() : "小女巫"; }
  function escP(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  /* 岛屿主界面的小女巫：动作（浇水/施法/采摘/说话）+ 点她说短句 */
  var witchActTimer = null, witchSayTimer = null;
  function witchAct(name, ms) {
    var w = $("field-witch");
    if (!w) return;
    w.classList.remove("act-hop", "act-water", "act-cast", "act-talk");
    void w.offsetWidth;
    w.classList.add("act-" + name);
    if (witchActTimer) clearTimeout(witchActTimer);
    witchActTimer = setTimeout(function () { if (w) w.classList.remove("act-" + name); }, ms || 680);
  }
  function onWitchClick() {
    if (!S.state) return;
    var lines = window.CBWCopy && window.CBWCopy.WITCH_SAY ? window.CBWCopy.WITCH_SAY : ["……"];
    var t = $("witch-say");
    if (t) {
      t.textContent = lines[Math.floor(Math.random() * lines.length)];
      t.classList.remove("hidden");
      if (witchSayTimer) clearTimeout(witchSayTimer);
      witchSayTimer = setTimeout(function () { t.classList.add("hidden"); }, 2600);
    }
    witchAct("talk", 620);
    A("pop");
  }
  function audioScene() {
    if (!window.CBWAudio || !S.state) return;
    var isl = S.state.islands[S.island];
    if (!isl) return;
    window.CBWAudio.bgm("island", S.island, isl.gifted ? 2 : (isl.spirit_awake ? 1 : 0));
  }

  var BED_W = 132, BED_H = 96, SOIL_CX = 66, SOIL_CY = 67; // 槽位坐标 = 土块椭圆中心
  var DARK_ISLANDS = { 5: true, 6: true };                 // 夜岛花图不用正片叠底，改用柔光纸边
  var STAGE_NAMES = ["种子", "发芽", "花苞", "盛开"];
  var COLOR_NAMES = ["蓝", "紫", "粉"];
  var F_EPI = 16, F_HYDRA = 4;
  /* 施法咒语（诗意文案 copy.js：每座岛一句，带云灵名字） */
  function castLine(spell) {
    var c = window.CBWCopy && window.CBWCopy.ISLANDS[spell];
    return c ? ("「" + c.incantation + "」") : "";
  }

  var ICON = {
    leaf: '<svg class="seed-leaf" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19c3-4 6-7 10-9"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11 2l2.2 6.1 6.1 2.2-6.1 2.2L11 18.6l-2.2-6.1L2.7 10.3l6.1-2.2z"/><path d="M19.6 15.4l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/></svg>',
    drop: '<svg viewBox="0 0 24 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3.5 3.5" aria-hidden="true"><path d="M12 3c4 6 7 9.6 7 14a7 7 0 0 1-14 0c0-4.4 3-8 7-14z"/></svg>',
    seed: '<svg viewBox="0 0 36 20" aria-hidden="true"><ellipse cx="10" cy="12" rx="7" ry="5" fill="#8A6A52" stroke="#46375A" stroke-width="1.6" transform="rotate(-18 10 12)"/><ellipse cx="25" cy="10" rx="6.5" ry="4.6" fill="#A98566" stroke="#46375A" stroke-width="1.6" transform="rotate(14 25 10)"/><path d="M7 10c1.5-1.2 3-1.6 4.6-1.4" stroke="#FCF6EA" stroke-width="1.4" stroke-linecap="round" fill="none"/></svg>',
    sprout: '<svg viewBox="0 0 50 46" aria-hidden="true"><path d="M25 44V22" stroke="#5E8F3A" stroke-width="3.4" stroke-linecap="round"/><path d="M25 26c-9 0-15-5-16-13 9 .4 15 5 16 13z" fill="#9CCB5B" stroke="#46375A" stroke-width="1.8" stroke-linejoin="round"/><path d="M25 22c8-1 13-5.6 14-13-7.6.6-13 5-14 13z" fill="#B7E37A" stroke="#46375A" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    bud: function (color) {
      return '<svg viewBox="0 0 56 70" aria-hidden="true"><path d="M28 68V34" stroke="#5E8F3A" stroke-width="3.6" stroke-linecap="round"/><path d="M28 50c-7 .3-11-2-13-6 6-.6 11 1.5 13 6z" fill="#9CCB5B" stroke="#46375A" stroke-width="1.8" stroke-linejoin="round"/><path d="M28 42c-9-2-13-8-12-16 4 1 7 3 9 6 0-6 1.5-10 3-13 1.5 3 3 7 3 13 2-3 5-5 9-6 1 8-3 14-12 16z" fill="' + color + '" stroke="#46375A" stroke-width="2" stroke-linejoin="round"/><path d="M22 36c2-4 4-6 6-9" stroke="#FCF6EA" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".7"/></svg>';
    }
  };

  // 界面状态（state 来自后端；其余为本地 UI 状态）
  var S = {
    state: null,
    flowers: {},        // 花种静态资料（来自 /api/almanac）
    island: 0,          // 当前岛
    seed: null,         // 选中的种子（flower id）
    waterMode: false,   // 浇水模式
    selSlot: null,      // 选中的槽位
    popSlot: null,      // 打开信息卡的槽位
    busy: false,
    catTimer: null,
    lastError: null     // 最近一次请求失败的原因（墨团/小屋提示解释用）
  };

  function cur() { return S.state.islands[S.island]; }
  function slotPx(isl, s) {
    var p = CBW.SLOTS[isl][s];
    return { x: p.x / 100 * CBW.STAGE_W, y: p.y / 100 * CBW.STAGE_H };
  }
  function flowerInfo(f) {
    return S.flowers[f] || { id: f, name: CBW.FLOWER_NAMES[f], water_need: 0, grow_days: 0, price: 0, flags: 0, traits: [] };
  }
  function pipsHtml(n, max, cls) {
    var out = '<span class="pips" aria-hidden="true">';
    for (var i = 0; i < max; i++) out += '<span class="pip ' + cls + (i < n ? " on" : "") + '"></span>';
    return out + "</span>";
  }

  // ---------- 墨团提示 ----------
  function setCatImg(mood) {
    var src = mood === "happy" ? "/static/img/cat_happy.webp" : "/static/img/cat_sit.webp";
    var img = $("cat-img");
    if (img.getAttribute("src") !== src) img.src = src;
  }
  function defaultHint() {
    var isl = cur();
    var beds = isl.beds.filter(Boolean);
    var thirsty = beds.some(function (b) { return b.moisture < flowerInfo(b.flower).water_need - 1e-9; });
    var bloom = beds.some(function (b) { return b.stage === 3; });
    if (thirsty) return "土都干裂了，你是打算让她喝西北风？";
    if (S.waterMode) return "点一块花圃浇水。";
    if (S.seed != null) return "点一块空花圃，把" + CBW.FLOWER_NAMES[S.seed] + "种下去。";
    if (!beds.length) return "还没种东西呢。先在种子袋里挑颗种子——没有了就去花事簿花卡上买种。";
    if (bloom) return hasPerk("dbl_harvest") ? "开得正好，拈花咒一拈（双击）就落。" : "开得正好，别忘了摘下来。";
    return "慢慢来，花会开的。";
  }
  function baseCat() {
    if (S.catTimer) return;
    $("cat-text").textContent = defaultHint();
    setCatImg("sit");
  }
  function sayCat(text, happy, ms) {
    if (S.catTimer) clearTimeout(S.catTimer);
    $("cat-text").textContent = text;
    setCatImg(happy ? "happy" : "sit");
    var b = document.querySelector("#cat-box .cat-bubble");
    b.classList.remove("pop");
    void b.offsetWidth;
    b.classList.add("pop");
    S.catTimer = setTimeout(function () { S.catTimer = null; baseCat(); }, ms || 3200);
  }

  // ---------- 纸片对话：S1 云灵台词 / S3 奶奶手记 / S7 终章（队列逐个弹出，挂在 #stage 最上层） ----------
  var DLG = { queue: [], active: null, after: null };
  function dialogOpen() { return !!DLG.active; }
  function moodKeyOf(kind) { return kind === "first" ? "fog" : (kind === "wake" ? "awake" : "gifted"); }
  function catQuipHtml(i, moodKey) {
    var cs = window.CBWCopy && window.CBWCopy.CAT_SPIRIT ? window.CBWCopy.CAT_SPIRIT[i][moodKey] : null;
    if (!cs) return "";
    return '<div class="dlg-cat-quip"><img src="/static/img/cat_sit.webp" alt=""><span>墨团在旁边：“' + cs.cat + '”</span></div>';
  }
  function spiritDialog(i, kind, extraHtml) {
    var c = window.CBWCopy.ISLANDS[i], meta = CBW.ISLANDS[i];
    return {
      cls: "dlg-spirit", island: i,
      title: meta.spirit, sub: meta.emotion + " · " + meta.spell,
      lines: ["“" + c.lines[kind] + "”"],
      extra: (extraHtml || "") + catQuipHtml(i, moodKeyOf(kind)),
      btn: kind === "gift" ? "收下花露" : "好"
    };
  }
  /* 点墨团：让它和当前岛的云灵来一段小剧场（按雾中 / 已醒 / 花露已送到 三种状态） */
  function onCatClick() {
    if (!S.state || dialogOpen() || !window.CBWCopy) return;
    var i = S.island, isl = cur(), meta = CBW.ISLANDS[i];
    var moodKey = isl.gifted ? "gifted" : (isl.spirit_awake ? "awake" : "fog");
    var cs = window.CBWCopy.CAT_SPIRIT[i][moodKey];
    if (!cs) return;
    A("pop");
    var stamp = document.querySelector("#cat-box .cat-stamp");
    if (stamp) { stamp.classList.remove("hop"); void stamp.offsetWidth; stamp.classList.add("hop"); }
    queueDialogs([{
      cls: "dlg-cat-spirit", island: i, title: "墨团 × " + meta.spirit,
      sub: meta.emotion + " · " + (moodKey === "gifted" ? "花露已送到" : (moodKey === "awake" ? "已醒来" : "雾里")),
      lines: [
        '<span class="dlg-who dlg-who-cat">墨团</span>“' + cs.cat + "”",
        '<span class="dlg-who dlg-who-spirit">' + meta.spirit + "</span>“" + cs.spirit + "”"
      ],
      btn: "好"
    }]);
  }
  function advanceDialog() {
    var d = DLG.queue.shift();
    if (!d) {
      DLG.active = null;
      var m = $("cbw-dlg");
      if (m) m.remove();
      if (window.CBWAudio) window.CBWAudio.duck(false);
      var cb = DLG.after; DLG.after = null;
      if (cb) cb();
      return;
    }
    DLG.active = d;
    if (window.CBWAudio) window.CBWAudio.duck(true);
    var mask = $("cbw-dlg");
    if (!mask) { mask = document.createElement("div"); mask.id = "cbw-dlg"; mask.className = "cbw-dlg-mask"; $("stage").appendChild(mask); }
    var portrait = "";
    if (d.island != null) {
      var meta = CBW.ISLANDS[d.island];
      portrait = '<div class="cbw-dlg-portrait" style="--dlg-color:' + meta.colorVar + '"><img src="' + CBW.asset(meta.spiritImg) + '" alt="云灵 ' + meta.spirit + '"></div>';
    }
    var sub = d.sub ? '<div class="cbw-dlg-sub">' + d.sub + "</div>" : "";
    var body = (d.lines || []).map(function (t) { return (t && typeof t === "object" && t.html != null) ? t.html : ("<p>" + t + "</p>"); }).join("") + (d.extra || "");
    mask.innerHTML =
      '<div class="cbw-dlg-card paper-cut' + (d.cls ? " " + d.cls : "") + '" role="dialog" aria-modal="true" aria-label="' + d.title + '">' +
        '<div class="tape"></div>' +
        '<div class="cbw-dlg-head">' + portrait +
          '<div class="cbw-dlg-titlewrap"><h3 class="cbw-dlg-title">' + d.title + "</h3>" + sub + "</div>" +
        "</div>" +
        '<div class="cbw-dlg-body">' + body + "</div>" +
        '<div class="cbw-dlg-actions"><button type="button" class="btn btn-primary" id="cbw-dlg-ok">' + (d.btn || "好") + "</button></div>" +
      "</div>";
    $("cbw-dlg-ok").addEventListener("click", advanceDialog);
    A("dialog");
    // 焦点放到按钮上（读屏/键盘更顺；Enter/Space 由 overlays 的 keydown 统一处理，不会双触发）
    try { $("cbw-dlg-ok").focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  /* 新档第一天的指尖小引导（只在空园第 1 天弹一次） */
  function isFreshGame(st) {
    if (!st || st.day !== 1) return false;
    var i0 = st.islands[0];
    if (!i0 || i0.harvests !== 0 || i0.gifted) return false;
    for (var i = 0; i < st.islands.length; i++) {
      for (var s = 0; s < st.islands[i].beds.length; s++) if (st.islands[i].beds[s]) return false;
    }
    return true;
  }
  function guideDialog() {
    return {
      cls: "dlg-guide",
      title: pname() + "的第一天",
      lines: [
        "① 点底栏种子袋里的种子，再点一块空花圃——种下它。",
        "② 点「浇水」（或选中后按 W）让土喝饱；口渴的花不长个。",
        "③ 按 N 或点「翻到明天」翻日历，睡一觉花就长大。",
        "④ 花开了就摘下来，花先进「花事簿」库存——在花卡上点「售出」换金币，也能「买种」补种子；攒够 3 朵花香，云灵会醒来。",
        "⑤ 回小屋，用★岛花和采集物熬成花露送给云灵——雾就散了。",
        "⑥ 点一点左下角的墨团，听它和云灵拌嘴；点云灵卡片，可以和她说话、看她的故事。"
      ],
      btn: "开始种花"
    };
  }
  function queueDialogs(list, onDone) {
    DLG.queue = DLG.queue.concat(list);
    if (onDone) DLG.after = onDone;
    if (!DLG.active) advanceDialog();
  }
  function giftCeremony(i, r, onDone) {
    if (!window.CBWCopy) { if (onDone) onDone(); return; }
    A("gift");
    var c = window.CBWCopy.ISLANDS[i], meta = CBW.ISLANDS[i];
    var extra = '<div class="dlg-unlock" style="--dlg-color:' + meta.deepVar + '">' +
      '<div class="dlg-unlock-title">学会了新法术 · ' + meta.spell + "</div>" +
      '<div class="dlg-incant">「' + c.incantation + "」</div></div>";
    if (r.unlocked_new && r.unlocked_new.length) {
      extra += '<div class="dlg-next">雾散了。' + CBW.ISLANDS[r.unlocked_new[0]].name + "的路亮起来了。</div>";
    }
    var list = [spiritDialog(i, "gift", extra), { cls: "dlg-note", title: c.grandma.title, lines: [c.grandma.text], btn: "合上手记" }];
    if (r.story_complete) {
      list.push({ cls: "dlg-note dlg-final", title: window.CBWCopy.FINAL_NOTE.title, lines: [window.CBWCopy.FINAL_NOTE.text], btn: "……" });
    }
    queueDialogs(list, onDone);
  }
  /* 云灵被唤醒后点卡片：显示她的故事（小故事 + 诗笺 + 她现在的一句话 + 墨团插话） */
  function spiritStoryDialog(i) {
    var c = window.CBWCopy.ISLANDS[i], meta = CBW.ISLANDS[i], isl = cur();
    var moodKey = isl.gifted ? "gifted" : "awake";
    var poemHtml = '<div class="dlg-poem">' + c.poem.map(function (l) { return "<span>" + l + "</span>"; }).join("") + "</div>";
    var closing = isl.gifted ? c.lines.daily : c.lines.wake;
    return {
      cls: "dlg-story", island: i,
      title: meta.spirit + "的故事",
      sub: meta.emotion + " · " + meta.spell,
      lines: c.story.concat([{ html: poemHtml }, "“" + closing + "”"]),
      extra: catQuipHtml(i, moodKey),
      btn: "合上故事"
    };
  }
  function onSpiritClick() {
    if (!S.state || dialogOpen() || !window.CBWCopy) return;
    var i = S.island, isl = cur();
    if (isl.spirit_awake) { queueDialogs([spiritStoryDialog(i)]); return; }
    queueDialogs([spiritDialog(i, "first")]);
  }
  function showDiaryToast(text) {
    var old = $("diary-toast");
    if (old) old.remove();
    var d = document.createElement("div");
    d.id = "diary-toast";
    d.className = "diary-toast paper-cut";
    d.innerHTML = '<span class="dt-label">' + escP(pname()) + "的手账</span>" + text;
    $("stage").appendChild(d);
    setTimeout(function () { if (d.parentNode) d.remove(); }, 4800);
  }
  /* 她的手记：云灵醒来时，她也第一次学会了那种心情 */
  function showWitchNoteToast(text) {
    var old = $("witch-note-toast");
    if (old) old.remove();
    var d = document.createElement("div");
    d.id = "witch-note-toast";
    d.className = "diary-toast witch-note-toast paper-cut";
    d.innerHTML = '<span class="dt-label">' + escP(pname()) + "的手记</span>" + text;
    $("stage").appendChild(d);
    setTimeout(function () { if (d.parentNode) d.remove(); }, 5600);
  }

  // ---------- 渲染：顶栏 ----------
  function renderHud() {
    var st = S.state, isl = cur(), meta = CBW.ISLANDS[S.island];
    // 顶栏重绘会替换被悬停的元素（mouseout 不触发），先把悬浮提示纸片收起来，避免残留
    var tipPop = $("hud-tip-pop");
    if (tipPop) tipPop.classList.add("hidden");
    $("game-bg").src = CBW.asset(meta.bg);
    $("hud-day").textContent = "第 " + st.day + " 天";
    var badge = $("hud-wx-badge");
    badge.className = "wx-badge wx-w" + isl.weather;
    badge.innerHTML = CBW.WX_ICON[isl.weather] || "";
    $("hud-wx-name").textContent = CBW.WX_NAMES[isl.weather];
    var nameEl = $("hud-island");
    nameEl.textContent = "";
    var ch = window.CBWCopy && window.CBWCopy.CHAPTERS[S.island];
    if (ch) {
      var chEl = document.createElement("small");
      chEl.className = "hud-chapter";
      chEl.textContent = ch.label + " · " + ch.title;
      nameEl.appendChild(chEl);
    }
    nameEl.appendChild(document.createTextNode(meta.name));
    nameEl.style.color = meta.deepVar;
    // fx-back 天气粒子：天气或岛屿变化时换一套粒子
    if (window.CBWFx) {
      var fxKey = S.island + ":" + isl.weather;
      if (S._fxKey !== fxKey) {
        S._fxKey = fxKey;
        window.CBWFx.setWeather(isl.weather);
      }
    }

    var inv = st.inventory, html = "";
    html += '<span class="hud-stat hud-tip" data-tip="金币：去花事簿售出收获的花、点顶栏采集物小圆点售出采集物，或买菜种 / 升级水壶 / 小魔法" aria-label="金币 ' + st.coins + '"><span class="coin-dot" aria-hidden="true"></span>' + st.coins + "</span>";
    html += '<span class="hud-stat hud-tip" data-tip="魔力点 ' + st.magic + "/" + st.magic_max + '：施法一次耗 1 点，每天回满" aria-label="魔力点 ' + st.magic + "/" + st.magic_max + '">' + pipsHtml(st.magic, st.magic_max, "diamond") + "</span>";
    html += '<span class="hud-stat hud-water hud-tip' + (S.waterMode ? " water-active" : "") + '" data-tip="水壶 ' + st.water_left + "/" + st.water_max + ' 格：浇一块花圃耗 1 格，翻到明天补满" aria-label="水壶 ' + st.water_left + "/" + st.water_max + '">' + pipsHtml(st.water_left, st.water_max, "drop") + "</span>";
    CBW.COLLECTIBLE_ORDER.forEach(function (k) {
      // 2026-12-20 续改：顶栏采集物小圆点可点 → 弹出售出小卡（卖 1 个 / 全部售出）
      html += '<button type="button" class="coll coll-btn hud-tip" data-coll="' + k + '" data-tip="' + CBW.COLLECTIBLE_TIPS[k] + '" aria-label="' + CBW.COLLECTIBLES[k] + " " + inv.collectibles[k] + '，点一点可售出"><span class="coll-dot ' + k + '" aria-hidden="true"></span>' + inv.collectibles[k] + "</button>";
    });
    html += '<span class="hud-audio-toggles">' +
      '<button type="button" class="audio-toggle" data-audio-toggle="music" aria-pressed="true" title="音乐开关">♪</button>' +
      '<button type="button" class="audio-toggle" data-audio-toggle="sfx" aria-pressed="true" title="音效开关">✦</button>' +
      '<button type="button" class="audio-toggle" data-audio-panel="1" title="音量调节">音量</button></span>';
    $("hud-right").innerHTML = html;
    if (window.CBWAudio) window.CBWAudio.syncToggles();
  }

  // ---------- 渲染：花圃 ----------
  function bedHtml(bed, thirsty, meta) {
    var h = '<span class="bed-soil"></span>';
    if (!bed) return h + '<span class="bed-plus" aria-hidden="true">＋</span>';
    if (bed.stage === 3) {
      h += '<span class="plant-bloom"><img class="plant-img" src="' + CBW.asset(bed.asset) + '" alt="" draggable="false"></span>';
      h += '<span class="pick-star" aria-hidden="true">' + ICON.star + "</span>";
    } else if (bed.stage === 0) {
      h += '<span class="plant plant-seed">' + ICON.seed + "</span>";
    } else if (bed.stage === 1) {
      h += '<span class="plant plant-sprout">' + ICON.sprout + "</span>";
    } else {
      h += '<span class="plant plant-bud">' + ICON.bud(meta.colorVar) + "</span>";
    }
    if (thirsty) h += '<span class="thirst-drop" aria-hidden="true">' + ICON.drop + "</span>";
    return h;
  }

  function ensureBed(s) {
    var node = $("bed-" + s);
    if (!node) {
      node = document.createElement("button");
      node.type = "button";
      node.id = "bed-" + s;
      node.className = "bed";
      var p = slotPx(S.island, s);
      node.style.left = (p.x - SOIL_CX) + "px";
      node.style.top = (p.y - SOIL_CY) + "px";
      node.addEventListener("click", function (e) { e.stopPropagation(); onBedClick(s); });
      node.addEventListener("dblclick", function (e) { e.stopPropagation(); onBedDblClick(s); });
      $("beds-layer").appendChild(node);
    }
    return node;
  }

  function renderBeds() {
    var isl = cur(), meta = CBW.ISLANDS[S.island];
    for (var s = 0; s < 6; s++) {
      var node = ensureBed(s);
      var bed = isl.beds[s];
      var info = bed ? flowerInfo(bed.flower) : null;
      var thirsty = !!(bed && bed.moisture < info.water_need - 1e-9);
      var sig = bed
        ? [S.island, bed.flower, bed.stage, bed.tstate, bed.asset, thirsty ? 1 : 0].join("|")
        : "empty|" + S.island;
      if (node.dataset.sig !== sig) {
        node.dataset.sig = sig;
        node.innerHTML = bedHtml(bed, thirsty, meta);
      }
      node.classList.toggle("empty", !bed);
      node.classList.toggle("thirsty", thirsty);
      node.classList.toggle("watered", !!(bed && bed.watered));
      node.classList.toggle("selected", S.selSlot === s);
      node.classList.toggle("water-target", S.waterMode && !!bed);
      node.classList.toggle("epi", !!(bed && bed.stage === 3 && (info.flags & F_EPI)));
      var blooming = !!(bed && bed.stage === 3);
      node.classList.toggle("bloom-light", blooming && !DARK_ISLANDS[S.island]);
      node.classList.toggle("bloom-dark", blooming && !!DARK_ISLANDS[S.island]);
      node.setAttribute("aria-label", bed
        ? (info.name + " · " + STAGE_NAMES[bed.stage] + (thirsty ? " · 缺水" : "") + (blooming && hasPerk("dbl_harvest") ? " · 拈花咒（双击采摘）" : ""))
        : ("空花圃 " + (s + 1)));
      node.title = bed ? ((blooming && hasPerk("dbl_harvest")) ? "拈花咒 · 双击采摘" : "") : (S.seed != null ? ("种下 " + CBW.FLOWER_NAMES[S.seed]) : "");
    }
  }

  // ---------- 渲染：底栏（种子袋 / 浇水 / 施法） ----------
  function renderSeeds() {
    var bag = $("hb-seedbag");
    var keep = bag.scrollLeft; // 种子多时横向滚动：重绘后保留滚动位置（不然每次操作种子袋都弹回最左）
    var seeds = S.state.inventory.seeds, html = "";
    for (var f = 0; f < seeds.length; f++) {
      if (seeds[f] <= 0) continue;
      var sel = S.seed === f;
      html += '<button type="button" class="seed-chip' + (sel ? " selected" : "") + '" data-flower="' + f + '" aria-pressed="' + sel + '" title="' + CBW.FLOWER_NAMES[f] + ' ×' + seeds[f] + '">'
        + ICON.leaf + "<span>" + CBW.FLOWER_NAMES[f] + '</span><span class="seed-count">×' + seeds[f] + "</span></button>";
    }
    if (!html) html = '<span class="seed-empty">种子袋空空的</span>';
    bag.innerHTML = html;
    bag.scrollLeft = keep;
    // 选中的种子若在可视区外，把它轻轻滚进来
    var selChip = bag.querySelector(".seed-chip.selected");
    if (selChip) {
      var br = bag.getBoundingClientRect(), cr = selChip.getBoundingClientRect();
      if (cr.left < br.left) bag.scrollLeft -= (br.left - cr.left) + 6;
      else if (cr.right > br.right) bag.scrollLeft += (cr.right - br.right) + 6;
    }
  }

  function renderWater() {
    var st = S.state;
    var btn = $("hb-water"), rain = hasPerk("water_all");
    if (rain && S.waterMode) S.waterMode = false; // 学会甘霖咒后不再有「浇灌模式」：同一个按钮直接一键浇完
    btn.classList.toggle("rain-all", rain);
    btn.classList.toggle("active", !rain && S.waterMode);
    btn.setAttribute("aria-pressed", String(!rain && S.waterMode));
    var lbl = btn.querySelector(".hb-label");
    if (lbl) lbl.textContent = rain ? "甘霖咒" : "浇水";
    btn.title = rain
      ? "甘霖咒 · 一键浇水：点一下，把本岛口渴的花一株接一株浇饱（每块耗 1 格；今天还剩 " + st.water_left + "/" + st.water_max + " 格）。想只浇某一块：点那块花圃，在信息卡里点「浇水」，或选中后按 W"
      : "浇水（W）：" + (S.waterMode ? "正在浇灌——点花圃浇水" : "点一下进入浇灌模式，再点花圃浇水") + "（今天还剩 " + st.water_left + "/" + st.water_max + " 格）";
  }

  function renderSpells() {
    var st = S.state, isl = cur(), html = "";
    st.unlocked_islands.forEach(function (i) {
      var same = isl.weather === i;
      var dis = st.magic < 1 || same;
      var label = CBW.ISLANDS[i].spell + (same ? " · 已是此天气" : (st.magic < 1 ? " · 魔力不足" : " · 耗 1 魔力"));
      html += '<button type="button" class="spell-chip" data-spell="' + i + '" data-name="' + label + '" aria-label="' + CBW.ISLANDS[i].spell + '"'
        + (dis ? " disabled" : "") + ">" + CBW.WX_ICON[i] + "</button>";
    });
    if (!html) html = '<span class="spell-empty">还没有学会法术</span>';
    $("hb-spells").innerHTML = html;
  }

  // ---------- 渲染：云灵立绘卡 ----------
  function ensureSpiritCard() {
    var layer = $("spirit-layer");
    if (!$("spirit-card")) {
      layer.innerHTML =
        '<aside class="spirit-card paper-cut" id="spirit-card">' +
          '<div class="tape"></div>' +
          '<div class="spirit-q" id="spirit-q" aria-hidden="true">？</div>' +
          '<div class="spirit-frame"><img id="spirit-img" src="" alt=""><div class="spirit-fog"></div></div>' +
          '<div class="spirit-plate"><span class="spirit-name" id="spirit-name"></span><span class="spirit-status" id="spirit-status"></span></div>' +
          '<span class="spirit-emotion" id="spirit-emotion"></span>' +
        "</aside>";
      var card = $("spirit-card");
      card.addEventListener("click", onSpiritClick);
      card.setAttribute("role", "button");
      card.tabIndex = 0;
      card.title = "点一点，和云灵说说话";
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onSpiritClick(); }
      });
    }
    return $("spirit-card");
  }

  function renderSpirit() {
    var card = ensureSpiritCard(), isl = cur(), meta = CBW.ISLANDS[S.island];
    card.style.setProperty("--tape-color", meta.colorVar);
    var img = $("spirit-img");
    var src = CBW.asset(meta.spiritImg);
    if (img.getAttribute("src") !== src) img.src = src;
    img.alt = "云灵 " + meta.spirit;
    var nameEl = $("spirit-name");
    nameEl.textContent = meta.spirit;
    nameEl.style.color = meta.deepVar;
    $("spirit-emotion").textContent = meta.emotion + " · " + meta.spell;
    card.classList.toggle("awake", !!isl.spirit_awake);
    card.classList.toggle("gifted", !!isl.gifted);
    $("spirit-status").textContent = isl.gifted ? "花露已送到"
      : (isl.spirit_awake ? "醒来了" : ("雾里 " + isl.harvests + "/" + isl.goal));
    // 可点性提示（仅 title/aria，不挂可见票签）：已唤醒 → 看她的故事；雾中 → 说说话
    var tipTxt = isl.spirit_awake ? ("点一点，看" + meta.spirit + "的故事") : ("点一点，和" + meta.spirit + "说说话");
    card.title = tipTxt;
    card.setAttribute("aria-label", "云灵 " + meta.spirit + " · " + tipTxt);
  }

  // ---------- 渲染：花圃信息卡 ----------
  function renderPop() {
    var old = $("bed-pop");
    if (S.popSlot == null) { if (old) old.remove(); return; }
    var isl = cur(), bed = isl.beds[S.popSlot];
    if (!bed) { S.popSlot = null; if (old) old.remove(); return; }
    var info = flowerInfo(bed.flower), st = S.state;
    var p = slotPx(S.island, S.popSlot);
    var left = Math.round(Math.max(8, Math.min(CBW.STAGE_W - 212, p.x - 102)));
    var top = Math.round(p.y - SOIL_CY - 196);
    if (top < 72) top = Math.round(p.y + 36);
    var thirsty = bed.moisture < info.water_need - 1e-9;
    var traits = (info.traits || []).map(function (t) { return "<span>" + t + "</span>"; }).join("");
    var growTxt = Math.min(bed.growth, info.grow_days || bed.growth).toFixed(1) + " / " + info.grow_days;
    var hydra = (info.flags & F_HYDRA)
      ? '<div class="bp-row"><span>花色</span><b>' + COLOR_NAMES[Math.max(0, Math.min(2, bed.tstate))] + '色</b></div>' : "";
    var waiting = (bed.stage === 2 && (info.flags & F_EPI) && bed.growth >= info.grow_days)
      ? '<div class="bp-row warn"><span>昙花</span><b>等一个星夜</b></div>' : "";
    var html =
      '<div class="tape"></div>' +
      "<h4><span>" + info.name + '</span><span class="bp-stage">' + STAGE_NAMES[bed.stage] + "</span></h4>" +
      (traits ? '<div class="bp-tag">' + traits + "</div>" : "") +
      '<div class="bp-row"><span>生长</span><b>' + growTxt + "</b></div>" +
      '<div class="bp-row' + (thirsty ? " warn" : "") + '"><span>湿度</span><b>' + Math.round(bed.moisture) + "（需 ≥ " + info.water_need + "）</b></div>" +
      hydra + waiting +
      '<div class="bp-actions">' +
        (bed.stage === 3 ? '<button type="button" class="btn btn-primary" data-act="harvest">采摘</button>' : "") +
        '<button type="button" class="btn btn-secondary" data-act="water"' + (st.water_left < 1 ? " disabled" : "") + ">浇水</button>" +
      "</div>";
    var pop = old || document.createElement("div");
    if (!old) {
      pop.id = "bed-pop";
      pop.className = "bed-pop paper-cut tilt-c";
      $("overlay-layer").appendChild(pop);
    }
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    pop.innerHTML = html;
    pop.querySelectorAll("[data-act]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var slot = S.popSlot;
        if (slot == null) return;
        if (btn.dataset.act === "harvest") harvest(slot);
        else if (btn.dataset.act === "water") water(slot);
      });
    });
  }

  function render() {
    if (!S.state) return;
    var fw = $("field-witch");
    if (fw) { fw.alt = pname(); fw.title = "点一点" + pname(); }
    renderHud();
    renderBeds();
    renderSeeds();
    renderWater();
    renderSpells();
    renderSpirit();
    renderPop();
    audioScene();
    baseCat();
  }

  // ---------- 动作 ----------
  function post(path, body) {
    if (S.busy) return Promise.resolve(null);
    S.busy = true;
    return api(path, body).then(function (j) {
      S.busy = false;
      if (!j || !j.ok) {
        S.lastError = (j && j.error) || { code: "UNKNOWN", message: "出了点小差错，再试一次。" };
        sayCat(S.lastError.message || "出了点小差错，再试一次。", false);
        return null;
      }
      S.lastError = null;
      applyState(j.state);
      return j;
    });
  }

  function applyState(state) {
    S.state = state;
    if (!state.islands[S.island] || !state.islands[S.island].unlocked) {
      S.island = state.unlocked_islands[0] || 0;
    }
    if (S.seed != null && state.inventory.seeds[S.seed] <= 0) S.seed = null;
    if (S.popSlot != null && !state.islands[S.island].beds[S.popSlot]) S.popSlot = null;
    render();
  }

  function selectSeed(f) {
    A("click");
    S.seed = (S.seed === f) ? null : f;
    S.waterMode = false;
    S.popSlot = null;
    render();
    if (S.seed != null) sayCat("点一块空花圃，把" + CBW.FLOWER_NAMES[S.seed] + "种下去。", false);
  }

  // ---------- 采集物小圆点售出（顶栏 / 小屋顶栏的露水·云絮·星屑·雪晶 → 小纸片：卖 1 个 / 全部售出） ----------
  var CS = { open: false, key: null, msg: "" };

  function ensureCollPop() {
    var el = $("coll-pop");
    if (!el) {
      el = document.createElement("div");
      el.id = "coll-pop";
      el.className = "coll-pop paper-cut hidden";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-label", "售出采集物");
      $("stage").appendChild(el);
      el.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("[data-cs-qty]") : null;
        if (!b || b.disabled) return;
        sellCollectible(b.dataset.csQty);
      });
    }
    return el;
  }

  function renderCollPop() {
    var pop = $("coll-pop");
    if (!pop || !CS.open || !S.state) return;
    var k = CS.key, have = S.state.inventory.collectibles[k] || 0;
    var price = CBW.COLLECTIBLE_PRICES[k] || 1, name = CBW.COLLECTIBLES[k];
    var total = have * price;
    pop.innerHTML =
      '<div class="cp-head"><span class="coll-dot ' + k + '" aria-hidden="true"></span><b class="cp-name">' + name + '</b><span class="cp-owned">×' + have + '</span></div>' +
      '<div class="cp-price">每个 <b>' + price + '</b> 金 · 熬花露要用，多余的可以卖</div>' +
      '<div class="cp-btns">' +
        '<button type="button" class="cp-btn" data-cs-qty="1"' + (have < 1 ? " disabled" : "") + ">卖 1 个 <b>+" + price + "</b></button>" +
        '<button type="button" class="cp-btn primary" data-cs-qty="all"' + (have < 1 ? " disabled" : "") + ">全部售出 <b>+" + total + "</b></button>" +
      "</div>" +
      '<div class="cp-msg" role="status" aria-live="polite">' + escP(CS.msg || (have < 1 ? "卖完了。" : "")) + "</div>";
  }

  function openCollPop(key, anchor) {
    if (CS.open && CS.key === key) { closeCollPop(); return; }
    CS.open = true; CS.key = key; CS.msg = "";
    var tp = $("hud-tip-pop"); if (tp) tp.classList.add("hidden"); // 收起悬浮提示，别盖住售出小卡
    var pop = ensureCollPop();
    renderCollPop();
    pop.classList.remove("hidden");
    var stage = $("stage").getBoundingClientRect();
    var scale = stage.width / CBW.STAGE_W || 1;
    var r = anchor.getBoundingClientRect();
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    var ax = (r.left - stage.left) / scale, aw = r.width / scale;
    var left = Math.max(8, Math.min(CBW.STAGE_W - pw - 8, ax + aw / 2 - pw / 2));
    var top = (r.bottom - stage.top) / scale + 8;
    if (top + ph > CBW.STAGE_H - 8) top = Math.max(8, (r.top - stage.top) / scale - ph - 8);
    pop.style.left = Math.round(left) + "px";
    pop.style.top = Math.round(top) + "px";
    A("page");
  }

  function closeCollPop(silent) {
    if (!CS.open) return;
    CS.open = false; CS.key = null; CS.msg = "";
    var pop = $("coll-pop");
    if (pop) pop.classList.add("hidden");
    if (!silent) A("page");
  }

  function sellCollectible(qty) {
    if (!CS.open || S.busy) return;
    var k = CS.key, name = CBW.COLLECTIBLES[k];
    post("/api/sell", { item: "collectible", key: k, qty: qty === "all" ? "all" : Number(qty) }).then(function (j) {
      if (!j) { CS.msg = (S.lastError && S.lastError.message) || "没卖成，再试一次。"; renderCollPop(); return; }
      var r = j.result;
      A("coin");
      CS.msg = "卖掉了 " + r.qty + " 个" + name + "，+" + r.gained + " 金。";
      if (window.CBWOverlays && window.CBWOverlays.refreshHome) window.CBWOverlays.refreshHome();
      renderCollPop();
    });
  }

  function toggleWater() {
    A("click");
    S.waterMode = !S.waterMode;
    if (S.waterMode) {
      S.seed = null;
      S.popSlot = null;
      sayCat(S.state.water_left > 0 ? "点一块花圃浇水。" : "今天的水壶空了，明天再来。", false);
    }
    render();
  }

  function onBedClick(s) {
    var isl = cur(), bed = isl.beds[s];
    if (!bed) {
      if (S.seed == null) {
        S.selSlot = s;
        render();
        sayCat("先在种子袋里挑一颗种子——没有的话，打开花事簿，在花卡上「买种」。", false);
        return;
      }
      S.selSlot = s;
      plant(s, S.seed);
      return;
    }
    if (S.waterMode) { water(s); return; }
    S.selSlot = s;
    S.popSlot = (S.popSlot === s) ? null : s;
    render();
  }

  /* 拈花咒（2026-12-20 续调：默认本领，不用买）：对着盛开的花轻点两下，花落掌心——跳过信息卡直接采摘 */
  function onBedDblClick(s) {
    if (S.busy) return;
    var bed = cur().beds[s];
    if (!bed || bed.stage !== 3 || S.waterMode) return;
    S.popSlot = null;
    harvest(s);
  }

  /* 甘霖咒（水壶升到 Lv.2 自动学会）：念一声，本岛口渴的花依次喝饱（照常耗水壶格数） */
  function waterAll() {
    if (!hasPerk("water_all") || S.busy) return;
    S.waterMode = false;
    function findThirsty() {
      var isl = cur();
      for (var s = 0; s < 6; s++) {
        var b = isl.beds[s];
        if (!b) continue;
        var info = flowerInfo(b.flower);
        if (b.moisture < info.water_need - 1e-9) return s;
      }
      return -1;
    }
    if (findThirsty() < 0) { sayCat("今天没有口渴的花。", false, 2400); return; }
    if (S.state.water_left < 1) { sayCat("今天的水壶空了，明天再来。", false, 2600); return; }
    A("spell3");
    var guard = 0;
    function step() {
      var slot = findThirsty();
      if (slot < 0) { sayCat("甘霖咒——都喝饱了。", true, 2800); return; }
      if (S.state.water_left < 1) { sayCat("水壶空了，甘霖咒只得收住，剩下的明天再浇。", false, 3000); return; }
      if (++guard > 12) return;
      S.busy = true;
      api("/api/water", { island: S.island, slot: slot }).then(function (j) {
        S.busy = false;
        if (!j || !j.ok) {
          sayCat((j && j.error && j.error.message) || "没浇成，再试一次。", false);
          return;
        }
        applyState(j.state);
        A("water");
        playWaterFx(slot);
        setTimeout(step, 120);
      });
    }
    step();
  }

  function plant(s, f) {
    post("/api/plant", { island: S.island, slot: s, flower: f }).then(function (j) {
      if (!j) return;
      A("plant");
      witchAct("water", 600);
      S.popSlot = null;
      if (S.state.inventory.seeds[f] <= 0) S.seed = null;
      else sayCat("种下了。记得浇水。", false);
      render();
    });
  }

  function water(s) {
    if (!cur().beds[s]) return;
    post("/api/water", { island: S.island, slot: s }).then(function (j) {
      if (!j) return;
      A("water");
      witchAct("water", 620);
      playWaterFx(s);
      sayCat(j.state.water_left === 0 ? "喝饱了。今天的水壶也空了。" : "喝饱了。", true);
    });
  }

  function harvest(s) {
    var island = S.island, wasAwake = cur().spirit_awake;
    post("/api/harvest", { island: island, slot: s }).then(function (j) {
      if (!j) return;
      S.popSlot = null;
      render();
      var r = j.result;
      A("harvest");
      witchAct("hop", 680);
      var q = r.quality === 2 ? "（完美！）" : (r.quality === 1 ? "（优良）" : "");
      sayCat("摘下一朵" + r.flower_name + q + "，收进花事簿库存（每朵可售 " + r.price + " 金）——去花事簿里售出才有金币哦。", true, 4200);
      // S4 手账：首次收获某花，自动记一行
      if (window.CBWCopy) {
        var entry = window.CBWCopy.recordDiary(S.state.slot, S.state.day, island, r.flower);
        if (entry) { A("diary"); showDiaryToast(entry.text); }
      }
      // S1 醒来时：花香攒够、云灵第一次醒来 → 弹“醒来时”台词；小女巫也第一次学会这种心情
      if (!wasAwake && j.state.islands[island].spirit_awake && window.CBWCopy) {
        A("wake");
        if (window.CBWCopy.WITCH_NOTES && window.CBWCopy.WITCH_NOTES[island]) showWitchNoteToast(window.CBWCopy.WITCH_NOTES[island]);
        queueDialogs([spiritDialog(island, "wake")]);
      }
    });
  }

  function cast(spell) {
    post("/api/cast", { island: S.island, spell: spell }).then(function (j) {
      if (!j) return;
      var pill = $("hud-wx-pill");
      pill.classList.remove("wx-flip");
      void pill.offsetWidth;
      pill.classList.add("wx-flip");
      setTimeout(function () { pill.classList.remove("wx-flip"); }, 700);
      if (window.CBWFx) window.CBWFx.boost();
      A("spell" + spell);
      witchAct("cast", 760);
      sayCat(pname() + "念：" + castLine(spell), true, 3600);
    });
  }

  function playWaterFx(s) {
    var p = slotPx(S.island, s), layer = $("beds-layer");
    for (var i = 0; i < 5; i++) {
      var d = document.createElement("span");
      d.className = "drop-fx";
      d.style.left = (p.x - 24 + i * 11 + (Math.random() * 6 - 3)) + "px";
      d.style.top = (p.y - 58 - (i % 2) * 8) + "px";
      d.style.setProperty("--dx", (Math.random() * 18 - 9) + "px");
      d.style.animationDelay = (i * 36) + "ms";
      layer.appendChild(d);
      (function (el, ms) { setTimeout(function () { el.remove(); }, ms); })(d, 760 + i * 40);
    }
    var r = document.createElement("span");
    r.className = "ripple-fx";
    r.style.left = p.x + "px";
    r.style.top = p.y + "px";
    layer.appendChild(r);
    setTimeout(function () { r.remove(); }, 700);
  }

  // 底栏右侧按钮：浮层由 overlays.js 提供（D2-2 翻日历 / D2-3 小屋 / D2-4 花事簿（花事簿+手账） / D2-5 地图）
  function ov(name) {
    closeCollPop(true); // 打开任何浮层前先收起采集物售出小卡
    if (window.CBWOverlays && window.CBWOverlays[name]) window.CBWOverlays[name]();
  }
  var NAV = {
    home: function () { ov("home"); },
    almanac: function () { ov("almanac"); },
    map: function () { ov("map"); }
  };

  // ---------- 岛屿切换（D2-5 岛屿地图会调用） ----------
  function setIsland(i) {
    if (!S.state || !S.state.islands[i] || !S.state.islands[i].unlocked) return;
    S.island = i;
    S.seed = null; S.waterMode = false; S.selSlot = null; S.popSlot = null;
    $("beds-layer").innerHTML = "";
    $("spirit-layer").innerHTML = "";
    render();
  }

  // ---------- 进入游戏 ----------
  function pickIsland(state) {
    if (state.islands[S.island] && state.islands[S.island].unlocked) return S.island;
    return state.unlocked_islands[0] || 0;
  }

  function enter(state) {
    closeCollPop(true);
    S.state = state;
    S.flowers = {};
    S.seed = null; S.waterMode = false; S.selSlot = null; S.popSlot = null; S.busy = false; S.lastError = null;
    S._fxKey = "";
    if (S.catTimer) { clearTimeout(S.catTimer); S.catTimer = null; }
    S.island = pickIsland(state);
    if (window.CBWFx) window.CBWFx.start();
    $("beds-layer").innerHTML = "";
    $("spirit-layer").innerHTML = "";
    $("overlay-layer").innerHTML = "";
    api("/api/almanac").then(function (j) {
      if (j && j.ok) {
        j.almanac.islands.forEach(function (isl) {
          isl.flowers.forEach(function (f) { S.flowers[f.id] = f; });
        });
      }
      render();
      var isl = cur(), meta = CBW.ISLANDS[S.island];
      if (isl.spirit_awake) sayCat("欢迎回到" + meta.name + "。", true, 4000);
      else sayCat("这里是" + meta.name + "。云灵" + meta.spirit + "还在雾里，种几朵花，花香会唤醒这位云灵。", false, 4600);
      if (isFreshGame(S.state)) queueDialogs([guideDialog()]);
    });
  }

  // ---------- 顶栏小彩点悬浮提示（浮动纸片挂在 #stage 上，避免被 .hud-top 的撕纸 clip-path 裁掉） ----------
  function initHudTips() {
    if ($("hud-tip-pop")) return;
    var pop = document.createElement("div");
    pop.id = "hud-tip-pop";
    pop.className = "hud-tip-pop paper-cut hidden";
    pop.setAttribute("role", "tooltip");
    $("stage").appendChild(pop);
    document.addEventListener("mouseover", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("[data-tip]") : null;
      if (!t) return;
      if (CS.open && t.closest(".coll-btn")) return; // 采集物售出小卡开着时不再叠悬浮提示
      pop.textContent = t.getAttribute("data-tip");
      pop.classList.remove("hidden");
      var stage = $("stage").getBoundingClientRect();
      var scale = stage.width / CBW.STAGE_W || 1;
      var r = t.getBoundingClientRect();
      var pw = pop.offsetWidth;
      var right = (r.right - stage.left) / scale + 6;
      var bottom = (r.bottom - stage.top) / scale;
      var left = Math.max(10, Math.min(CBW.STAGE_W - pw - 10, right - pw));
      pop.style.left = Math.round(left) + "px";
      pop.style.top = Math.round(bottom + 8) + "px";
    });
    document.addEventListener("mouseout", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("[data-tip]") : null;
      if (!t) return;
      if (e.relatedTarget && t.contains(e.relatedTarget)) return;
      pop.classList.add("hidden");
    });
  }

  // ---------- 事件绑定（只绑一次） ----------
  function bind() {
    initHudTips();
    var fw = $("field-witch");
    if (fw) {
      fw.addEventListener("click", onWitchClick);
      fw.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onWitchClick(); }
      });
    }
    var catBox = $("cat-box");
    if (catBox) {
      catBox.addEventListener("click", onCatClick);
      catBox.setAttribute("role", "button");
      catBox.tabIndex = 0;
      catBox.title = "点一点墨团：让它和云灵说说话";
      catBox.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onCatClick(); }
      });
    }
    // 种子袋：点选种子；种子多时支持 滚轮横滚 + 按住左右拖（拖动松手不算点选）
    var bag = $("hb-seedbag");
    bag.addEventListener("click", function (e) {
      if (bag.dataset.dragged) { e.preventDefault(); return; }
      var chip = e.target.closest(".seed-chip");
      if (chip) selectSeed(Number(chip.dataset.flower));
    });
    bag.addEventListener("wheel", function (e) {
      if (bag.scrollWidth > bag.clientWidth && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        bag.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
    var bagDrag = { down: false, moved: false, x0: 0, sl: 0 };
    bag.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (bag.scrollWidth <= bag.clientWidth) return;
      bagDrag.down = true; bagDrag.moved = false; bagDrag.x0 = e.clientX; bagDrag.sl = bag.scrollLeft;
    });
    bag.addEventListener("pointermove", function (e) {
      if (!bagDrag.down) return;
      var dx = e.clientX - bagDrag.x0;
      if (!bagDrag.moved && Math.abs(dx) > 5) {
        bagDrag.moved = true;
        bag.classList.add("dragging");
        try { bag.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      if (bagDrag.moved) { bag.scrollLeft = bagDrag.sl - dx; e.preventDefault(); }
    });
    function endBagDrag() {
      if (!bagDrag.down) return;
      var moved = bagDrag.moved;
      bagDrag.down = false; bagDrag.moved = false;
      bag.classList.remove("dragging");
      if (moved) {
        bag.dataset.dragged = "1"; // 这次松手后的 click 是拖动的尾巴，不选中种子
        setTimeout(function () { delete bag.dataset.dragged; }, 0);
      }
    }
    bag.addEventListener("pointerup", endBagDrag);
    bag.addEventListener("pointercancel", endBagDrag);
    // 顶栏（岛屿 / 小屋）采集物小圆点：点一下弹出售出小卡；点别处收起
    document.addEventListener("click", function (e) {
      var chip = e.target && e.target.closest ? e.target.closest(".coll-btn") : null;
      if (chip) { openCollPop(chip.dataset.coll, chip); return; }
      if (CS.open && !(e.target && e.target.closest && e.target.closest("#coll-pop"))) closeCollPop(true);
    });
    // 水壶按钮：没学甘霖咒时切换「浇水」模式；水壶升到 Lv.2 学会甘霖咒后，同一个按钮融合成「甘霖咒」一键浇完
    $("hb-water").addEventListener("click", function () {
      if (hasPerk("water_all")) waterAll();
      else toggleWater();
    });
    $("hb-spells").addEventListener("click", function (e) {
      var chip = e.target.closest(".spell-chip");
      if (chip && !chip.disabled) cast(Number(chip.dataset.spell));
    });
    $("hb-home").addEventListener("click", function () { NAV.home(); });
    $("hb-almanac").addEventListener("click", function () { NAV.almanac(); });
    $("hb-map").addEventListener("click", function () { NAV.map(); });
    $("hb-nextday").addEventListener("click", function () { ov("calendar"); });

    document.addEventListener("click", function (e) {
      if (S.popSlot == null) return;
      var t = e.target;
      if (t.closest && (t.closest(".bed") || t.closest(".bed-pop"))) return;
      S.popSlot = null;
      renderPop();
    });

    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented) return; // 浮层已处理（如 Space/Esc 关闭浮层）
      if (!S.state || $("screen-game").classList.contains("hidden")) return;
      if (!$("about-mask").classList.contains("hidden")) return;
      if (window.CBWOverlays && window.CBWOverlays.isOpen()) return; // 浮层自己处理按键
      var k = e.key;
      if (CS.open && k === "Escape") { closeCollPop(); return; }
      if (k >= "1" && k <= "6") {
        S.selSlot = Number(k) - 1;
        render();
      } else if (k === "w" || k === "W") {
        if (S.selSlot != null && cur().beds[S.selSlot]) water(S.selSlot);
        else sayCat("先选一块花圃（1–6），再按 W 浇水。", false);
      } else if (k === "e" || k === "E") {
        if (S.selSlot != null) {
          var selBed = cur().beds[S.selSlot];
          if (selBed && selBed.stage === 3) harvest(S.selSlot);
        }
      } else if (k === "n" || k === "N") {
        if (!e.repeat) ov("calendar");
      } else if (k === " ") {
        var ae = document.activeElement;
        if (ae && ae.tagName === "BUTTON") return; // 让聚焦的按钮自己响应空格
        if (!e.repeat) { e.preventDefault(); ov("calendar"); }
      } else if (k === "Escape") {
        S.popSlot = null; S.selSlot = null; S.waterMode = false;
        render();
      }
    });
  }

  var bound = false;
  function ensureBound() { if (!bound) { bound = true; bind(); } }

  window.CBWGame = {
    enter: function (state) { ensureBound(); enter(state); },
    setIsland: setIsland,
    refresh: function () { if (S.state) render(); },
    state: function () { return S; },
    ui: function () { return S; },
    post: post,
    applyState: applyState,
    render: render,
    sayCat: sayCat,
    giftCeremony: giftCeremony,
    dialogOpen: dialogOpen,
    closeDialog: advanceDialog
  };
})();

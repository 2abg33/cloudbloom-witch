/* 《云上花巫》浮层：D2-2 翻日历结算 / D2-3 小屋坩埚 / D2-4 花事簿图鉴 / 手账 / D2-5 岛屿地图 + 云上小铺 */
(function () {
  "use strict";

  var CBW = window.CBW;
  var G = window.CBWGame;
  function $(id) { return document.getElementById(id); }
  function layer() { return $("overlay-layer"); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function reduced() { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function pname() { return (window.CBWCopy && window.CBWCopy.playerName) ? window.CBWCopy.playerName() : "小女巫"; }
  function isOpen() { var l = layer(); return !!(l && l.firstElementChild); }
  function clearLayer() { layer().innerHTML = ""; }
  function A(name) { if (window.CBWAudio) window.CBWAudio.sfx(name); }
  function BGM(scene, a, b) { if (window.CBWAudio) window.CBWAudio.bgm(scene, a, b); }

  var N_ICONS = {
    grew: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21V11"/><path d="M12 13c-4 0-6.5-2-7.5-6 4 .2 6.8 2.4 7.5 6z"/><path d="M12 10c3.6-.4 5.8-2.4 6.5-6-3.6.3-5.8 2.3-6.5 6z"/></svg>',
    bloom: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.4 6.1 6.1 2.4-6.1 2.4L12 19.5l-2.4-6.1L3.5 11l6.1-2.4z"/><circle cx="12" cy="11.6" r="1.8" fill="#FCF6EA"/></svg>',
    thirsty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3.6 5.4 6.2 8.6 6.2 12.4a6.2 6.2 0 0 1-12.4 0c0-3.8 2.6-7 6.2-12.4z"/></svg>',
    closed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5z"/></svg>',
    waiting: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.5 14.5A7 7 0 0 1 9.5 5.5a7 7 0 1 0 9 9z"/><path d="M17 4l.7 1.6 1.6.7-1.6.7L17 8.6l-.7-1.6-1.6-.7 1.6-.7z"/></svg>'
  };
  var CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';

  /* ======================================================================
   * D2-2 翻日历（回合结算）
   * ==================================================================== */
  var CAL = { open: false, phase: "", timer: null, pending: null };

  function calendar() {
    if (isOpen() || G.ui().busy) return;
    var S = G.ui(), oldState = S.state, islId = S.island, isl = oldState.islands[islId];
    var meta = CBW.ISLANDS[islId];
    S.busy = true;
    A("page");
    layer().innerHTML =
      '<div class="ov-mask" id="cal-mask" role="dialog" aria-modal="true" aria-label="翻日历结算">' +
        '<div class="cal-stage">' +
          '<div class="cal-sheet paper-cut" id="cal-sheet">' +
            '<div class="tape"></div>' +
            '<div class="cal-sheet-top">' + esc(meta.name) + "</div>" +
            '<div class="cal-sheet-day">第 ' + oldState.day + " 天</div>" +
            '<div class="cal-sheet-wx"><span class="wx-badge wx-w' + isl.weather + '">' + CBW.WX_ICON[isl.weather] + "</span>" + CBW.WX_NAMES[isl.weather] + "</div>" +
            '<div class="cal-sheet-hint">翻开新的一页…</div>' +
          "</div>" +
          '<div class="cal-result paper-cut hidden" id="cal-result"></div>' +
        "</div>" +
      "</div>";
    CAL.open = true; CAL.phase = "sheet";
    var t0 = Date.now();
    CBW.api("/api/next_day", {}).then(function (j) {
      S.busy = false;
      if (!j || !j.ok) {
        CAL.open = false; CAL.phase = "";
        clearLayer();
        G.sayCat((j && j.error && j.error.message) || "日历翻不动，再试一次。", false);
        return;
      }
      CAL.pending = { result: j.result, state: j.state, islId: islId };
      var wait = reduced() ? 0 : Math.max(380, 420 - (Date.now() - t0));
      CAL.timer = setTimeout(flipCalendar, wait);
    });
  }

  function flipCalendar() {
    CAL.timer = null;
    var sheet = $("cal-sheet");
    if (!sheet || !CAL.pending) return;
    if (reduced()) { finishFlip(); return; }
    sheet.classList.add("flipping");
    CAL.timer = setTimeout(finishFlip, 540);
  }

  function finishFlip() {
    CAL.timer = null;
    if (!CAL.pending) return;
    var p = CAL.pending; CAL.pending = null;
    CAL.phase = "result";
    var sheet = $("cal-sheet");
    if (sheet) sheet.remove();
    G.applyState(p.state); // 遮罩后的花园换成新的一天
    showCalendarResult(p.result, p.islId);
  }

  function showCalendarResult(res, islId) {
    var S = G.ui(), st = S.state;
    var wxNew = res.new_weathers[islId];
    var notesHtml = "", idx = 0;
    res.islands.forEach(function (ir) {
      if (!ir.beds.length) return;
      var m = CBW.ISLANDS[ir.island];
      notesHtml += '<div class="note-island" style="--note-color:' + m.deepVar + '">' + esc(m.name) + "</div>";
      ir.beds.forEach(function (b) {
        var fname = esc(CBW.FLOWER_NAMES[b.flower]);
        var keys = b.event_keys, kind, text;
        var info = S.flowers[b.flower];
        var gd = info ? info.grow_days : "?";
        if (keys.indexOf("bloom") >= 0) { kind = "bloom"; text = fname + " 开花了！"; }
        else if (keys.indexOf("closed") >= 0) { kind = "closed"; text = fname + " 合上了，等下一个星夜。"; }
        else if (keys.indexOf("waiting") >= 0) { kind = "waiting"; text = fname + " 含苞等着星夜。"; }
        else if (keys.indexOf("thirsty") >= 0) { kind = "thirsty"; text = fname + " 口渴了，今天没长大。"; }
        else if (keys.indexOf("grew") >= 0) { kind = "grew"; text = fname + " 长大了一点（" + b.growth + " / " + gd + "）"; }
        else return;
        notesHtml += '<div class="note-row ' + kind + ' stagger" style="animation-delay:' + (idx * 80) + 'ms">' + N_ICONS[kind] + "<span>" + text + "</span></div>";
        idx++;
      });
    });
    if (!notesHtml) {
      notesHtml = '<div class="cal-empty-note">花圃里还很安静——今天没有哪朵花醒来。先去种几颗种子吧。</div>';
    }
    var collHtml = res.collect.map(function (c) {
      return '<span class="coll-chip">' + esc(CBW.ISLANDS[c.island].name) + " <small>" + CBW.WX_NAMES[c.weather] + "</small> → " + esc(c.type_name) + " ×" + c.qty + "</span>";
    }).join("");
    var wxLine = st.unlocked_islands.map(function (i) {
      return esc(CBW.ISLANDS[i].name) + " " + CBW.WX_NAMES[res.new_weathers[i]];
    }).join(" · ");

    var resEl = $("cal-result");
    if (!resEl) return;
    // S6 晨间便签：过天时低概率在结算面板末尾多一张小纸条
    var bonusHtml = "";
    if (window.CBWCopy) {
      var note = window.CBWCopy.morningNote();
      if (note) {
        bonusHtml = '<div class="cal-bonus paper-cut tilt-b"><div class="tape"></div><div class="cal-bonus-head">今日便签</div><p>' + esc(note.text) + "</p></div>";
      }
    }
    resEl.innerHTML =
      '<div class="tape"></div>' +
      '<header class="cal-res-head">' +
        '<div class="cal-res-day"><span>第 ' + res.new_day + " 天</span>" +
          '<span class="cal-res-wx"><span class="wx-badge wx-w' + wxNew + '">' + CBW.WX_ICON[wxNew] + "</span>" + CBW.WX_NAMES[wxNew] + "</span></div>" +
        '<div class="cal-res-chips"><span class="cal-chip">魔力 ' + res.magic + '</span><span class="cal-chip">水壶 ' + res.water_left + ' 格</span><span class="cal-chip">金币 ' + st.coins + "</span></div>" +
      "</header>" +
      '<div class="cal-notes">' + notesHtml + "</div>" +
      '<div class="cal-sub-title">清晨采到</div>' +
      '<div class="cal-collect">' + collHtml + "</div>" +
      bonusHtml +
      '<div class="cal-foot">' +
        '<div class="cal-wxline">' + wxLine + "</div>" +
        '<button type="button" class="btn btn-primary cal-go" id="cal-go">新的一天</button>' +
      "</div>";
    resEl.classList.remove("hidden");
    $("cal-go").addEventListener("click", closeCalendar);
  }

  function closeCalendar() {
    if (CAL.timer) { clearTimeout(CAL.timer); CAL.timer = null; }
    CAL.pending = null; CAL.open = false; CAL.phase = "";
    clearLayer();
    G.refresh();
    // S5 墨团弧线：按进度换语气（前期毒舌 / 中期偶尔认真 / 后期暖话）
    var st = G.ui().state;
    var catLine = window.CBWCopy ? window.CBWCopy.catRandom(st) : "新的一天，先看看哪块土干了。";
    // 新经济提示：第二天墨团提一句「花事簿里能卖花、买种」
    if (st.day === 2) {
      catLine = "对了，摘下的花收在花事簿里——去花卡上「售出」换金币，种子也能在花卡上买。";
    }
    G.sayCat(catLine, false, 3400);
  }

  /* ======================================================================
   * D2-3 小屋 + 坩埚（熬花露 / 送给云灵）
   * ==================================================================== */
  var HOME = { open: false, island: 0, brewing: false, msg: "", msgHappy: false, msgTimer: null, brewTimer: null, ending: false };
  var BOTTLE_FILTER = ["none", "hue-rotate(28deg) saturate(1.15)", "hue-rotate(-34deg) saturate(1.12)", "hue-rotate(58deg)",
    "hue-rotate(132deg) saturate(.95)", "hue-rotate(176deg) saturate(1.05)", "hue-rotate(214deg) saturate(1.12)"];

  function brewState(st, i) {
    var isl = st.islands[i], inv = st.inventory, star = i * 3, ckey = CBW.ISLANDS[i].collectible;
    var bs = { star: star, ckey: ckey, haveStar: inv.flowers[star], haveC: inv.collectibles[ckey], canBrew: false, key: "lack" };
    if (isl.gifted) bs.key = "done";
    else if (inv.essences[i] >= 1) bs.key = "brewed";
    else if (bs.haveStar >= 1 && bs.haveC >= 2) { bs.key = "ready"; bs.canBrew = true; }
    return bs;
  }

  function buildBubbles() {
    var box = $("brew-bubbles");
    if (!box) return;
    var html = "";
    for (var i = 0; i < 9; i++) {
      var size = 8 + (i * 7) % 14;
      html += '<span style="left:' + (16 + (i * 29) % 64) + "%;width:" + size + "px;height:" + size + "px;animation-delay:" + ((i * 0.33) % 2.8).toFixed(2) + 's"></span>';
    }
    box.innerHTML = html;
  }

  function home() {
    if (isOpen()) return;
    A("wipe");
    if (window.CBWFx) window.CBWFx.cloudWipe(function () { if (!isOpen()) buildHome(); });
    else buildHome();
  }

  function buildHome() {
    var S = G.ui(), st = S.state;
    HOME.open = true; HOME.brewing = false; HOME.msg = ""; HOME.msgHappy = false; HOME.ending = false;
    BGM("home");
    var pick = S.island;
    if (st.islands[pick].gifted) {
      var alt = st.unlocked_islands.filter(function (u) { return !st.islands[u].gifted; })[0];
      if (alt != null) pick = alt;
    }
    HOME.island = pick;
    layer().innerHTML =
      '<div class="ov-home" id="ov-home" role="dialog" aria-modal="true" aria-label="云上小屋">' +
        '<img class="home-bg" src="/static/img/home.webp" alt="">' +
        '<img class="home-witch" id="home-witch" src="/static/img/witch.webp" alt="' + esc(pname()) + '" role="button" tabindex="0" title="点一点' + esc(pname()) + '" draggable="false">' +
        '<div class="home-witch-say hidden" id="home-witch-say" role="status" aria-live="polite"></div>' +
        '<div class="home-top">' +
          '<div class="home-title paper-cut tilt-a"><div class="tape"></div>云上小屋</div>' +
          '<div class="home-top-right">' +
            '<div class="home-res paper-cut" id="home-res"></div>' +
            '<button type="button" class="btn btn-secondary home-back audio-toggle" data-audio-toggle="music" aria-pressed="true" title="音乐开关">♪</button>' +
            '<button type="button" class="btn btn-secondary home-back" data-audio-panel="1" title="音量调节">音量</button>' +
            '<button type="button" class="btn btn-secondary home-back" id="home-save">存档</button>' +
            '<button type="button" class="btn btn-secondary home-back" id="home-back">回花圃</button>' +
          "</div>" +
        "</div>" +
        '<div class="home-cauldron" id="home-cauldron">' +
          '<div class="brew-glow" aria-hidden="true"></div>' +
          '<img class="cauldron-img" src="/static/img/cauldron.webp" alt="坩埚" draggable="false">' +
          '<div class="brew-bubbles" id="brew-bubbles" aria-hidden="true"></div>' +
        "</div>" +
        '<aside class="home-card paper-cut" id="home-card">' +
          '<div class="tape"></div>' +
          "<h3>坩埚 · 熬情绪花露</h3>" +
          '<div class="brew-tabs" id="brew-tabs" role="tablist" aria-label="选择岛屿"></div>' +
          '<div class="brew-body" id="brew-body"></div>' +
          '<div class="brew-cat"><button type="button" class="brew-cat-stamp" id="home-cat" title="点一点墨团" aria-label="点一点墨团"><img id="home-cat-img" src="/static/img/cat_sit.webp" alt="黑猫墨团" draggable="false"></button><span class="brew-cat-tip" id="brew-cat-tip"></span></div>' +
        "</aside>" +
      "</div>";
    buildBubbles();
    if (window.CBWAudio) window.CBWAudio.syncToggles();
    var caulEl = $("home-cauldron");
    if (caulEl) {
      caulEl.addEventListener("click", onCauldronClick);
      caulEl.setAttribute("role", "button");
      caulEl.tabIndex = 0;
      caulEl.title = "点一点坩埚：咕嘟咕嘟";
      caulEl.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onCauldronClick(); }
      });
    }
    var hwEl = $("home-witch");
    if (hwEl) {
      hwEl.addEventListener("click", onHomeWitchClick);
      hwEl.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onHomeWitchClick(); }
      });
    }
    var catBtn = $("home-cat");
    if (catBtn) catBtn.addEventListener("click", onHomeCatClick);
    $("home-back").addEventListener("click", closeHome);
    $("home-save").addEventListener("click", function () { saves({ fromGame: true }); });
    // 岛页签单行横向滚动：鼠标滚轮也能横向滚
    $("brew-tabs").addEventListener("wheel", function (e) {
      if (e.deltaY && !e.shiftKey && this.scrollWidth > this.clientWidth) {
        this.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
    $("brew-tabs").addEventListener("click", function (e) {
      var tab = e.target.closest(".brew-tab");
      if (!tab || tab.disabled) return;
      HOME.island = Number(tab.dataset.island);
      clearHomeMsg();
      updateHome(false);
    });
    $("brew-body").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-brew-act]");
      if (!btn || btn.disabled) return;
      if (btn.dataset.brewAct === "brew") doBrew(HOME.island);
      else if (btn.dataset.brewAct === "gift") doGift(HOME.island);
    });
    updateHome(true);
  }

  function clearHomeMsg() {
    if (HOME.msgTimer) { clearTimeout(HOME.msgTimer); HOME.msgTimer = null; }
    HOME.msg = "";
  }

  /* 点坩埚：冒泡音效 + 锅轻轻一晃 + 墨团一句俏皮话 */
  var CAULDRON_LINES = [
    "咕嘟咕嘟——别戳啦，汤要洒了。",
    "咕嘟……咕嘟……听，它在冒泡。",
    "别戳啦，锅会痒的。",
    "嗯……火候还差一点点。"
  ];
  function onCauldronClick() {
    A("bubble");
    var caul = $("home-cauldron");
    if (caul) {
      caul.classList.remove("boil");
      void caul.offsetWidth;
      caul.classList.add("boil");
      setTimeout(function () { if (caul) caul.classList.remove("boil"); }, 700);
    }
    if (!HOME.brewing) {
      setHomeMsg(CAULDRON_LINES[Math.floor(Math.random() * CAULDRON_LINES.length)], true, 2400);
    }
  }

  /* 点小女巫：小跳一下 + 冒泡音 + 头顶纸片短句（不连着重复同一句） */
  var homeWitchSayTimer = null, homeWitchLast = -1;
  function homeWitchHop(ms) {
    var w = $("home-witch");
    if (!w) return;
    w.classList.remove("hop");
    void w.offsetWidth;
    w.classList.add("hop");
    setTimeout(function () { if (w) w.classList.remove("hop"); }, ms || 720);
  }
  function onHomeWitchClick() {
    if (!HOME.open) return;
    var w = $("home-witch"), t = $("home-witch-say");
    if (!w || !t) return;
    var lines = (window.CBWCopy && window.CBWCopy.WITCH_HOME_SAY) || ["……"];
    var i = Math.floor(Math.random() * lines.length);
    if (lines.length > 1 && i === homeWitchLast) i = (i + 1) % lines.length;
    homeWitchLast = i;
    t.textContent = lines[i];
    t.classList.remove("hidden");
    if (homeWitchSayTimer) clearTimeout(homeWitchSayTimer);
    homeWitchSayTimer = setTimeout(function () { if (t) t.classList.add("hidden"); }, 2800);
    homeWitchHop(720);
    A("pop");
  }

  /* 在屋子里卖掉采集物后刷新小屋顶栏（由 game.js 的采集物售出小卡调用） */
  function refreshHome() { if (HOME.open) updateHome(); }

  /* 点小屋里的墨团：印章一跳 + 开心表情 + 墨团咕哝一句（不连着重复） */
  var homeCatLast = -1;
  function onHomeCatClick() {
    if (!HOME.open) return;
    var b = $("home-cat");
    if (!b) return;
    var lines = (window.CBWCopy && window.CBWCopy.CAT_HOME) || ["……"];
    var i = Math.floor(Math.random() * lines.length);
    if (lines.length > 1 && i === homeCatLast) i = (i + 1) % lines.length;
    homeCatLast = i;
    b.classList.remove("hop");
    void b.offsetWidth;
    b.classList.add("hop");
    setTimeout(function () { if (b) b.classList.remove("hop"); }, 540);
    A("pop");
    setHomeMsg((window.CBWCopy && window.CBWCopy.withName) ? window.CBWCopy.withName(lines[i]) : lines[i], true, 3200);
  }

  function defaultHomeTip(st, i, bs) {
    var meta = CBW.ISLANDS[i];
    if (bs.key === "brewed") return "瓶子都热乎着，快送去给" + meta.spirit + "。";
    if (bs.key === "done") return "这岛的事办妥了。去别的岛看看？";
    if (bs.key === "ready") return "材料齐了，点「熬花露」开锅。";
    if (bs.haveStar < 1) return "还缺一朵★" + CBW.FLOWER_NAMES[i * 3] + "，回花圃种一颗吧。";
    return "采集物不够，翻几天日历就采到了。";
  }

  function updateHome(resetMsg) {
    if (!HOME.open || !$("ov-home")) return;
    if (resetMsg) clearHomeMsg();
    var S = G.ui(), st = S.state, i = HOME.island, meta = CBW.ISLANDS[i];
    if (!st.islands[i].unlocked) i = HOME.island = st.unlocked_islands[0];

    var inv = st.inventory;
    var res = '<span class="hud-stat hud-tip" data-tip="金币：去花事簿售出收获的花、点顶栏采集物小圆点售出采集物，或买菜种 / 升级水壶 / 小魔法" aria-label="金币 ' + st.coins + '"><span class="coin-dot" aria-hidden="true"></span>' + st.coins + "</span>";
    CBW.COLLECTIBLE_ORDER.forEach(function (k) {
      res += '<button type="button" class="coll coll-btn hud-tip" data-coll="' + k + '" data-tip="' + CBW.COLLECTIBLE_TIPS[k] + '" aria-label="' + CBW.COLLECTIBLES[k] + " " + inv.collectibles[k] + '，点一点可售出"><span class="coll-dot ' + k + '" aria-hidden="true"></span>' + inv.collectibles[k] + "</button>";
    });
    $("home-res").innerHTML = res;

    var caul = $("home-cauldron");
    caul.style.setProperty("--brew-color", meta.colorVar);

    var bs = brewState(st, i);
    var tabs = "";
    st.unlocked_islands.forEach(function (u) {
      var um = CBW.ISLANDS[u], ub = brewState(st, u);
      tabs += '<button type="button" class="brew-tab' + (u === i ? " selected" : "") + '" data-island="' + u + '" data-state="' + ub.key + '" role="tab" aria-selected="' + (u === i) + '"' +
        ' style="--tab-color:' + um.colorVar + ";--tab-soft:" + um.softVar + '"' + (HOME.brewing ? " disabled" : "") + ">" +
        '<span class="tab-dot" aria-hidden="true"></span>' + esc(um.name) + "</button>";
    });
    $("brew-tabs").innerHTML = tabs;

    var starName = CBW.FLOWER_NAMES[i * 3];
    var status, actHtml = "";
    if (HOME.brewing) {
      status = "咕嘟咕嘟……" + esc(meta.name) + "的花露正在锅里打转。";
      actHtml = '<button type="button" class="btn btn-primary" disabled>熬制中…</button>';
    } else if (bs.key === "done") {
      status = "这瓶花露已经送给" + esc(meta.spirit) + "了。雾散开了，她正盼着你常来。";
      actHtml = '<button type="button" class="btn btn-secondary" disabled>已送给云灵</button>';
    } else if (bs.key === "brewed") {
      status = "花露熬好了！趁热送给" + esc(meta.spirit) + "吧。";
      actHtml = '<button type="button" class="btn btn-primary" data-brew-act="gift">送给云灵</button>';
    } else if (bs.key === "ready") {
      status = "材料齐了，可以开锅。";
      actHtml = '<button type="button" class="btn btn-primary" data-brew-act="brew">熬花露</button>';
    } else {
      var miss = [];
      if (bs.haveStar < 1) miss.push("一朵★" + starName);
      if (bs.haveC < 2) miss.push((2 - bs.haveC) + " 个" + meta.collectibleName);
      status = "还差 " + esc(miss.join("、")) + "。";
      actHtml = '<button type="button" class="btn btn-secondary" disabled>熬花露</button>';
    }
    var hasBottle = bs.key === "brewed" || bs.key === "done";
    $("brew-body").innerHTML =
      '<div class="brew-recipe">' +
        '<div class="mat' + (bs.haveStar >= 1 ? " ok" : "") + '"><span class="mat-ic" aria-hidden="true">★</span><div><b>' + esc(starName) + "</b><small>岛花 · 持有 " + bs.haveStar + " / 1</small></div></div>" +
        '<span class="brew-op">＋</span>' +
        '<div class="mat' + (bs.haveC >= 2 ? " ok" : "") + '"><span class="coll-dot ' + bs.ckey + '" aria-hidden="true"></span><div><b>' + esc(meta.collectibleName) + "</b><small>采集物 · 持有 " + bs.haveC + " / 2</small></div></div>" +
        '<span class="brew-op">→</span>' +
        '<div class="brew-out"><div class="bottle' + (hasBottle ? "" : " empty") + '"><img src="/static/img/essence_bottle.webp" alt="" draggable="false" style="filter:' + BOTTLE_FILTER[i] + '"></div><small>' + esc(meta.name) + " · 花露</small></div>" +
      "</div>" +
      '<div class="brew-status">' + status + "</div>" +
      '<div class="brew-actions">' + actHtml + "</div>";

    var tip = HOME.msg || defaultHomeTip(st, i, bs);
    $("brew-cat-tip").textContent = tip;
    $("home-cat-img").src = (HOME.msg ? HOME.msgHappy : bs.key === "brewed") ? "/static/img/cat_happy.webp" : "/static/img/cat_sit.webp";
    caul.classList.toggle("brewing", HOME.brewing);
    var hw = $("home-witch");
    if (hw) hw.classList.toggle("stirring", HOME.brewing);
    $("home-back").disabled = HOME.brewing;
  }

  function setHomeMsg(text, happy, ms) {
    HOME.msg = text; HOME.msgHappy = !!happy;
    if (HOME.msgTimer) clearTimeout(HOME.msgTimer);
    updateHome(false);
    HOME.msgTimer = setTimeout(function () {
      HOME.msgTimer = null; HOME.msg = "";
      if (HOME.open) updateHome(false);
    }, ms || 3600);
  }

  function doBrew(i) {
    if (HOME.brewing) return;
    HOME.brewing = true;
    clearHomeMsg();
    updateHome(false);
    A("brew");
    var meta = CBW.ISLANDS[i];
    var wait = reduced() ? 60 : 3000;
    HOME.brewTimer = setTimeout(function () {
      HOME.brewTimer = null;
      G.post("/api/brew", { island: i }).then(function (j) {
        HOME.brewing = false;
        if (!HOME.open) return;
        if (!j) {
          var be = G.ui().lastError;
          setHomeMsg("……没熬成：" + ((be && be.message) || "再检查一下材料。"), false, 4600);
          return;
        }
        A("ding");
        homeWitchHop(720);
        setHomeMsg("叮——" + meta.name + "的情绪花露熬好了！", true, 4200);
      });
    }, wait);
  }

  function doGift(i) {
    if (HOME.brewing) return;
    G.post("/api/gift", { island: i }).then(function (j) {
      if (!HOME.open) return;
      if (!j) {
        var ge = G.ui().lastError;
        setHomeMsg("送礼没成：" + ((ge && ge.message) || "再试一次。"), false, 4800);
        return;
      }
      var r = j.result, meta = CBW.ISLANDS[i];
      homeWitchHop(720);
      if (r.story_complete) {
        setHomeMsg(meta.spirit + "收下了花露。七座岛，全都亮起来了！", true, 6000);
      } else if (r.unlocked_new && r.unlocked_new.length) {
        var nm = CBW.ISLANDS[r.unlocked_new[0]];
        setHomeMsg("雾散了！" + meta.spirit + "醒过来了，还学会了" + meta.spell + "。" + nm.name + "的路亮起来了！", true, 6000);
      } else {
        setHomeMsg(meta.spirit + "收下了花露，笑起来了。", true, 4200);
      }
      // S1 收到花露台词 + 解锁法术与咒语首现 → S3 奶奶手记；终章时接结局《七色花》
      if (G.giftCeremony) {
        G.giftCeremony(i, r, r.story_complete ? showEnding : function () { if (HOME.open) updateHome(true); });
      } else if (r.story_complete) {
        showEnding();
      }
    });
  }

  function showEnding() {
    HOME.ending = true;
    BGM("ending");
    if (window.CBWAudio && window.CBWAudio.duck) window.CBWAudio.duck(true);
    var ov = $("ov-home");
    if (!ov || $("ending-mask")) return;
    var E = window.CBWCopy ? window.CBWCopy.ENDING : { title: "七色花", paras: [] };
    var cat = window.CBWCopy ? window.CBWCopy.CAT.ending : [];
    // 七色花：七片花瓣用七岛主色变量（--isl-1..7）水彩晕染，不新增美术（不写死具体七色字面）
    var petals = "";
    for (var p = 1; p <= 7; p++) {
      petals += '<span class="sf-petal sf-p' + p + '" style="--pc:var(--isl-' + p + ')"></span>';
    }
    var d = document.createElement("div");
    d.className = "ending-mask";
    d.id = "ending-mask";
    d.innerHTML =
      '<div class="ending-card paper-cut"><div class="tape"></div>' +
        '<img class="ending-witch" src="/static/img/witch.webp" alt="" draggable="false">' +
        "<h2>" + esc(E.title) + "</h2>" +
        '<div class="seven-flower" aria-hidden="true">' + petals + '<span class="sf-core"></span></div>' +
        E.paras.map(function (t) { return "<p>" + esc((window.CBWCopy && window.CBWCopy.withName) ? window.CBWCopy.withName(t) : t) + "</p>"; }).join("") +
        '<div class="ending-cat"><div class="ending-cat-title">墨团跳上窗台，尾巴一甩：</div>' +
          cat.map(function (t) { return "<p>“" + esc(t) + "”</p>"; }).join("") + "</div>" +
        '<button type="button" class="btn btn-primary" id="ending-close">回到花圃</button>' +
      "</div>";
    ov.appendChild(d);
    $("ending-close").addEventListener("click", function () {
      HOME.ending = false;
      var e = $("ending-mask");
      if (e) e.remove();
      if (window.CBWAudio && window.CBWAudio.duck) window.CBWAudio.duck(false);
      BGM("home");
      if (HOME.open) updateHome(true);
    });
    try { $("ending-close").focus({ preventScroll: true }); } catch (e2) { /* ignore */ }
  }

  function closeHome() {
    if (HOME.brewing || HOME.ending) return;
    if (window.CBWFx) window.CBWFx.cloudWipe(finishCloseHome);
    else finishCloseHome();
  }

  function finishCloseHome() {
    if (!HOME.open) return;
    if (HOME.brewTimer) { clearTimeout(HOME.brewTimer); HOME.brewTimer = null; }
    clearHomeMsg();
    HOME.open = false;
    clearLayer();
    G.refresh();
    G.sayCat("回到花圃啦。", false, 2000);
  }

  /* ======================================================================
   * 昵称输入（开局 / 新档覆盖）：在扉页写下名字；留空 = 小女巫
   * ==================================================================== */
  var NAME = { open: false, cb: null, onCancel: null, lastFocus: null };

  function askName(cb, opts) {
    opts = opts || {};
    if (NAME.open) return;
    NAME.open = true; NAME.cb = cb || null; NAME.onCancel = opts.onCancel || null;
    NAME.lastFocus = document.activeElement;
    var el = $("name-mask");
    if (!el) {
      el = document.createElement("div");
      el.id = "name-mask";
      el.className = "modal-mask";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-labelledby", "name-title");
      $("stage").appendChild(el);
      el.addEventListener("keydown", function (e) {
        if (!NAME.open) return;
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelName(); }
        else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); okName(); }
        else e.stopPropagation(); // 打字时不惊动底下的游戏/浮层快捷键
      });
      el.addEventListener("click", function (e) {
        if (e.target === el) { cancelName(); return; }
        var t = e.target.closest ? e.target.closest("#pname-ok, #pname-cancel") : null;
        if (!t) return;
        if (t.id === "pname-ok") okName(); else cancelName();
      });
      // 焦点不在卡片里时，Esc 也能取消，并拦下底下浮层的按键处理
      document.addEventListener("keydown", function (e) {
        if (!NAME.open) return;
        if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); cancelName(); }
      }, true);
    }
    var cur = (window.CBWCopy && window.CBWCopy.storedName) ? window.CBWCopy.storedName() : "";
    el.innerHTML =
      '<div class="modal-card paper-cut name-card">' +
        '<div class="tape"></div>' +
        '<img class="name-witch" src="/static/img/witch.webp" alt="" draggable="false">' +
        '<h2 id="name-title">女巫的名字</h2>' +
        '<p class="name-lead">花事簿的扉页上，还空着你的名字。</p>' +
        '<input id="pname-input" type="text" maxlength="8" placeholder="小女巫" autocomplete="off" spellcheck="false" aria-label="你的昵称" value="' + esc(cur) + '">' +
        '<p class="name-hint">最多 8 个字 · 留空就叫「小女巫」</p>' +
        '<div class="modal-actions">' +
          '<button id="pname-ok" class="btn btn-primary" type="button">写下这个名字</button>' +
          '<button id="pname-cancel" class="btn btn-secondary" type="button">再想想</button>' +
        "</div>" +
      "</div>";
    el.classList.remove("hidden");
    A("page");
    var inp = $("pname-input");
    setTimeout(function () { if (inp && NAME.open) { inp.focus(); inp.select(); } }, 30);
  }

  function closeName() {
    NAME.open = false;
    var el = $("name-mask");
    if (el) el.classList.add("hidden");
    if (NAME.lastFocus && NAME.lastFocus.focus) { try { NAME.lastFocus.focus(); } catch (e) { /* ignore */ } }
  }

  function okName() {
    if (!NAME.open) return;
    var inp = $("pname-input");
    var name = (window.CBWCopy && window.CBWCopy.setPlayerName) ? window.CBWCopy.setPlayerName(inp ? inp.value : "") : "小女巫";
    var cb = NAME.cb;
    NAME.cb = null; NAME.onCancel = null;
    closeName();
    A("click");
    if (cb) cb(name);
  }

  function cancelName() {
    if (!NAME.open) return;
    var oc = NAME.onCancel;
    NAME.cb = null; NAME.onCancel = null;
    closeName();
    A("page");
    if (oc) oc();
  }

  /* ======================================================================
   * D2-4 花事簿（图鉴）
   * ==================================================================== */
  var ALM = { open: false, island: 0, data: null, view: "book" };

  function almanac() {
    if (isOpen()) return;
    A("page");
    CBW.api("/api/almanac").then(function (j) {
      if (!j || !j.ok) { G.sayCat("花事簿打不开，再试一次。", false); return; }
      ALM.open = true; ALM.data = j.almanac; ALM.island = G.ui().island; ALM.view = "book";
      layer().innerHTML =
        '<div class="ov-mask" id="ov-almanac" role="dialog" aria-modal="true" aria-label="花事簿">' +
          '<div class="book paper-cut" id="book">' +
            '<div class="book-spine" aria-hidden="true"></div>' +
            '<button type="button" class="btn btn-secondary book-close" id="book-close">合上花事簿</button>' +
            '<div class="book-left">' +
              '<div class="book-title-row">' +
                '<h3 class="book-title">花事簿</h3>' +
                '<button type="button" class="book-coins" id="book-shop" title="金币 · 点一下打开云上小铺（升级水壶、幸运铃、护根草垫）"><span class="coin-dot" aria-hidden="true"></span><b id="book-coins">0</b><span class="book-coins-go">小铺</span></button>' +
              "</div>" +
              '<div class="book-progress" id="book-progress"></div>' +
              '<div class="book-msg" id="book-msg" role="status" aria-live="polite"></div>' +
              '<div class="book-modes" id="book-modes" role="tablist" aria-label="花事簿页类">' +
                '<button type="button" class="book-mode" data-book-view="book" role="tab" aria-selected="true">图鉴</button>' +
                '<button type="button" class="book-mode" data-book-view="diary" role="tab" aria-selected="false">手账</button>' +
              "</div>" +
              '<div class="book-tabs" id="book-tabs" role="tablist" aria-label="岛屿页签"></div>' +
              '<div class="book-island-info" id="book-island-info"></div>' +
            "</div>" +
            '<div class="book-right" id="book-right"></div>' +
            (ALM.data.complete ? '<div class="wax-seal" id="wax-seal" aria-label="花事圆满"><span>花事圆满</span></div>' : "") +
          "</div>" +
        "</div>";
      $("book-close").addEventListener("click", closeAlmanac);
      $("book-shop").addEventListener("click", function () { closeAlmanac(); shop(); });
      $("book-right").addEventListener("click", onBookRightClick);
      $("book-modes").addEventListener("click", function (e) {
        var b = e.target.closest(".book-mode");
        if (!b || ALM.view === b.dataset.bookView) return;
        ALM.view = b.dataset.bookView;
        if (ALM.view === "diary" && ALM.island === "my") ALM.island = G.ui().island;
        A("page");
        renderBook();
      });
      $("book-tabs").addEventListener("click", function (e) {
        var tab = e.target.closest(".book-tab");
        if (!tab) return;
        ALM.island = tab.dataset.island === "my" ? "my" : Number(tab.dataset.island);
        renderBook();
      });
      renderBook();
    });
  }

  /* 花事簿 · 花事簿卡片上的交易（2026-12-20 续改）：买种（POST /api/shop item=seed）/ 售出库存（POST /api/sell item=flower；qty 省略=全部，1=卖 1 朵） */
  var BOOK_MSG_TIMER = null;
  function bookMsg(text) {
    var el = $("book-msg");
    if (el) el.textContent = text || "";
    if (BOOK_MSG_TIMER) { clearTimeout(BOOK_MSG_TIMER); BOOK_MSG_TIMER = null; }
    if (text) BOOK_MSG_TIMER = setTimeout(function () {
      BOOK_MSG_TIMER = null;
      var m = $("book-msg");
      if (m) m.textContent = "";
    }, 3200);
  }
  function refreshAlmanac() {
    return CBW.api("/api/almanac").then(function (j) {
      if (j && j.ok) { ALM.data = j.almanac; if (ALM.open) renderBook(); }
    });
  }
  function onBookRightClick(e) {
    if (!ALM.open || !e.target.closest) return;
    var buy = e.target.closest("[data-buyseed]");
    if (buy) {
      if (buy.disabled || G.ui().busy) return;
      var f1 = Number(buy.dataset.buyseed);
      G.post("/api/shop", { item: "seed", flower: f1 }).then(function (j) {
        if (!j) { bookMsg((G.ui().lastError && G.ui().lastError.message) || "没买成，再试一次。"); return; }
        A("coin");
        return refreshAlmanac().then(function () { bookMsg("买好了：" + CBW.FLOWER_NAMES[f1] + "种子 ×1，放进种子袋了。"); });
      });
      return;
    }
    var sell = e.target.closest("[data-sell-flower]");
    if (sell) {
      if (sell.disabled || G.ui().busy) return;
      var f2 = Number(sell.dataset.sellFlower);
      var body = { item: "flower", flower: f2 };
      if (sell.dataset.sellQty) body.qty = Number(sell.dataset.sellQty);
      G.post("/api/sell", body).then(function (j) {
        if (!j) { bookMsg((G.ui().lastError && G.ui().lastError.message) || "没卖成，再试一次。"); return; }
        var r = j.result;
        A("coin");
        return refreshAlmanac().then(function () { bookMsg("售出 " + r.qty + " 朵" + CBW.FLOWER_NAMES[f2] + "，+" + r.gained + " 金。"); });
      });
    }
  }

  /* 花事簿 · 我的那一页（通关后出现）：七色花 + 题名（= 玩家昵称，可在这里改；七条手记在这本花事簿的「手账」页里） */
  function renderMyPage() {
    var st = G.ui().state;
    var nm = pname(), en = esc(nm);
    $("book-island-info").innerHTML =
      "七种心情，" + en + "都学会了。<br>花事簿的最后一页，为她自己开花。" +
      '<div class="mypage-hint">' + en + '的七条手记，记在这本《花事簿》的「手账」页里。</div>';
    var petals = "";
    for (var p = 1; p <= 7; p++) petals += '<span class="sf-petal sf-p' + p + '" style="--pc:var(--isl-' + p + ')"></span>';
    $("book-right").innerHTML =
      '<h4 class="page-island">我的那一页<small>最后一页 · 给' + en + "自己</small></h4>" +
      '<div class="mypage-wrap">' +
        '<div class="seven-flower mypage-flower" aria-hidden="true">' + petals + '<span class="sf-core"></span></div>' +
        '<p class="mypage-poem">“月光为引，七色为墨——开我自己的花。”</p>' +
        '<p class="mypage-sub">七片花瓣，瓣瓣是七座岛的颜色——不在 21 种里，只开在最后一页的七色花。</p>' +
        '<div class="mypage-name">题名：<input id="my-witch-name" type="text" maxlength="8" value="' + en + '" aria-label="花事簿题名（你的名字）"><span class="mypage-sign">手抄 · ' + en + "</span></div>" +
        '<div class="mypage-foot">' + en + "已学会的心情：<b>" + st.islands.filter(function (x) { return x.spirit_awake; }).length + "</b> / 7</div>" +
      "</div>";
    var inp = $("my-witch-name");
    if (inp) inp.addEventListener("input", function () {
      var v = (window.CBWCopy && window.CBWCopy.setPlayerName) ? window.CBWCopy.setPlayerName(inp.value) : (inp.value.trim() || "小女巫");
      var sp = inp.parentNode.querySelector(".mypage-sign");
      if (sp) sp.textContent = "手抄 · " + v;
    });
  }

  /* 花事簿 · 手账页：她的手记（每唤醒一位云灵记一条）+ 花事簿日记（首次收获自动记一行） */
  function renderDiaryPage() {
    var st = G.ui().state, i = ALM.island;
    var cp = window.CBWCopy, mm = CBW.ISLANDS[i];
    var slot = st.slot;
    var isl = st.islands[i];
    var notes = (cp && cp.WITCH_NOTES) || [];
    var en = esc(pname());
    var noteHtml = isl.spirit_awake
      ? '<div class="diary-note" style="--note-color:' + mm.deepVar + ';--note-soft:' + mm.softVar + '">' +
          '<div class="dn-head">' + esc(mm.spirit) + " · " + esc(mm.emotion) + '</div>' +
          '<p class="dn-text">“' + esc(notes[i] || "") + '”</p>' +
          '<div class="dn-sign">——' + en + '</div>' +
        "</div>"
      : '<div class="diary-note empty"><p>这一页还空着——等' + esc(mm.spirit) + "醒来，" + en + "才会在这里写下手记。</p></div>";

    var diary = (cp && cp.diaryForIsland) ? cp.diaryForIsland(slot, i) : [];
    var diaryHtml = diary.length
      ? '<ul class="diary-lines">' + diary.map(function (e) { return "<li>" + esc(e.text) + "</li>"; }).join("") + "</ul>"
      : '<div class="diary-empty">还没有写下第一笔。去种一朵花，等它开给你看。</div>';

    $("book-right").innerHTML =
      '<h4 class="page-island">' + esc(mm.name) + "<small>" + esc(cp ? cp.chapterLabel(i) : "") + " ｜ " + esc(mm.emotion) + " · 云灵" + esc(mm.spirit) + "</small></h4>" +
      '<section class="diary-sec">' +
        '<div class="ds-title">' + en + '的手记<small>每唤醒一位云灵，学会一种心情</small></div>' +
        noteHtml +
      "</section>" +
      '<section class="diary-sec">' +
        '<div class="ds-title">花事簿日记<small>第一次收获一种花，自动记下一行</small></div>' +
        diaryHtml +
      "</section>";
  }

  function renderBook() {
    var d = ALM.data, i = ALM.island, view = ALM.view || "book";
    var st = G.ui().state, slot = st.slot, cpAll = window.CBWCopy;
    var learned = d.islands.filter(function (x) { return x.spirit_awake; }).length;
    var counts = st.islands.map(function (x, k) { return (cpAll && cpAll.diaryForIsland) ? cpAll.diaryForIsland(slot, k).length : 0; });
    var totalDiary = counts.reduce(function (a, b) { return a + b; }, 0);
    $("book-coins").textContent = d.coins;
    Array.prototype.forEach.call(document.querySelectorAll("#book-modes .book-mode"), function (b) {
      var on = b.dataset.bookView === view;
      b.classList.toggle("selected", on);
      b.setAttribute("aria-selected", String(on));
    });
    if (view === "diary") {
      $("book-progress").innerHTML =
        '<span class="bp-seg">已学会心情 <b>' + learned + "</b>/7</span>" +
        '<span class="bp-seg">花事簿日记 <b>' + totalDiary + "</b> 笔</span>";
    } else {
      $("book-progress").innerHTML =
        '<span class="bp-seg">已识 <b>' + d.seen_count + "</b>/" + d.total + " 种花</span>" +
        '<span class="bp-seg">已学会心情 <b>' + learned + "</b>/7</span>";
    }
    var infoEl = $("book-island-info");
    if (infoEl) {
      infoEl.classList.toggle("is-mypage", i === "my");
      infoEl.classList.toggle("is-hidden", view === "diary");
    }
    var rightEl = $("book-right");
    if (rightEl) rightEl.classList.toggle("diary-right", view === "diary");
    var myTab = (view === "book" && st.story_complete)
      ? '<button type="button" class="book-tab mypage-tab' + (i === "my" ? " selected" : "") + '" data-island="my" role="tab" aria-selected="' + (i === "my") + '" style="--tab-color: var(--magic); --tab-soft: var(--magic-soft)">' +
        '<span class="tab-name">我的那一页</span><span class="tab-emotion">最后一页 · 七色花</span><span class="tab-prog">✿</span></button>'
      : "";
    $("book-tabs").innerHTML = myTab + d.islands.map(function (x) {
      var mm = CBW.ISLANDS[x.id];
      var seen = x.flowers.filter(function (f) { return f.seen; }).length;
      var prog = view === "diary" ? (counts[x.id] + " 笔") : (seen + "/3");
      return '<button type="button" class="book-tab' + (x.id === i ? " selected" : "") + '" data-island="' + x.id + '" role="tab" aria-selected="' + (x.id === i) + '"' +
        ' style="--tab-color:' + mm.colorVar + ";--tab-soft:" + mm.softVar + '">' +
        '<span class="tab-name">' + esc(x.name) + '</span><span class="tab-emotion">' + esc(x.emotion) + '</span><span class="tab-prog">' + prog + "</span></button>";
    }).join("");
    if (view === "diary") { renderDiaryPage(); return; }
    if (i === "my") { renderMyPage(); return; }
    var m = CBW.ISLANDS[i], isl = d.islands[i];
    var cp = window.CBWCopy ? window.CBWCopy.ISLANDS[i] : null;
    var infoHtml =
      "云灵：<b>" + esc(isl.spirit) + "</b>（" + (isl.gifted ? "花露已送到" : (isl.spirit_awake ? "已醒来" : "还在雾里")) + "）<br>" +
      "花香：<b>" + isl.harvests + "</b> / " + isl.goal + " · 法术：<b>" + esc(m.spell) + "</b><br>" +
      "花语：<b>" + esc(isl.emotion) + "</b>";
    if (cp) {
      infoHtml += "<br>咒语：<b>「" + esc(cp.incantation) + "」</b>";
      // S2 七岛诗笺（云灵的封存理由）；日记与手记在「手账」页
      infoHtml += '<div class="book-poem">' + cp.poem.map(function (l) { return "<span>" + esc(l) + "</span>"; }).join("") + "</div>";
    }
    $("book-island-info").innerHTML = infoHtml;

    var hydra = (i === 3);
    var cards = isl.flowers.map(function (f) {
      var img = CBW.flowerImg(f.id, 0, !!(f.flags & 4));
      var stamp = "";
      if (f.seen) stamp = '<div class="fc-stamp q' + f.best_quality + '">' + ["普通", "优良", "完美"][f.best_quality] + "</div>";
      var traits = f.seen && f.traits && f.traits.length
        ? '<div class="fc-traits">' + f.traits.map(function (t) { return "<span>" + esc(t) + "</span>"; }).join("") + "</div>" : "";
      var emotion = f.seen ? esc(isl.emotion) + " · " + CBW.WX_NAMES[f.like_wx] + "天最开心" : "？？？";
      var langLine = (f.seen && window.CBWCopy) ? '<div class="fc-lang">「' + esc(window.CBWCopy.flowerLang(f.id)) + '」</div>' : "";
      var metaLine = f.seen
        ? "基础价 " + f.price + " 金币 · " + f.grow_days + " 天开花 · 需水 " + f.water_need
        : "这一页还藏在雾里";
      // 2026-12-20 续改：卡片上直接买种 + 看库存 + 手动售出（库存 > 1 时可「卖 1 朵」或「全部售出」）
      var trade = "";
      if (isl.unlocked) {
        var afford = d.coins >= f.seed_price;
        var fname = f.seen ? esc(f.name) : "";
        var sellBtns;
        if (f.stock > 1) {
          sellBtns =
            '<button type="button" class="fc-btn fc-sell" data-sell-flower="' + f.id + '" data-sell-qty="1" title="卖一朵' + (fname ? " " + fname : "") + '（最新入库那朵），+' + f.stock_top + ' 金">卖 1 朵 +' + f.stock_top + "</button>" +
            '<button type="button" class="fc-btn fc-sell-all" data-sell-flower="' + f.id + '" title="全部售出' + (fname ? " " + fname : "库存") + '，+' + f.stock_value + ' 金">全部售出 +' + f.stock_value + "</button>";
        } else {
          sellBtns = '<button type="button" class="fc-btn fc-sell-all" data-sell-flower="' + f.id + '"' + (f.stock > 0 ? "" : " disabled") +
            ' title="' + (f.stock > 0 ? "售出" + (fname ? " " + fname : "库存") + "，+" + f.stock_value + " 金" : "还没有库存") + '">' + (f.stock > 0 ? "售出 +" + f.stock_value : "售出") + "</button>";
        }
        trade = '<div class="fc-trade">' +
          '<div class="fc-row fc-stockrow">' +
            '<span class="fc-stock">库存 <b>×' + f.stock + "</b></span>" +
            (f.stock > 0 ? '<span class="fc-val">可售 ' + f.stock_value + " 金</span>" : "") +
          "</div>" +
          '<div class="fc-row fc-sellrow">' + sellBtns + "</div>" +
          '<div class="fc-row fc-buyrow">' +
            '<span class="fc-seedowned">种子 <b>×' + f.seed_owned + "</b></span>" +
            '<button type="button" class="fc-btn fc-buyseed" data-buyseed="' + f.id + '"' + (afford ? "" : " disabled") +
              ' title="' + (afford ? "买一颗" + (fname ? " " + fname : "") + "种子 · " + f.seed_price + " 金" : "金币不够（要 " + f.seed_price + " 金）") + '">买种 · ' + f.seed_price + " 金</button>" +
          "</div>" +
        "</div>";
      }
      return '<div class="flower-card' + (f.seen ? "" : " unseen") + (hydra ? " compact" : "") + '">' +
        stamp +
        '<div class="fc-art"><img src="' + img + '" alt="" draggable="false">' + (f.seen ? "" : '<span class="fc-qmark" aria-hidden="true">？</span>') + "</div>" +
        '<div class="fc-name">' + (f.is_star && f.seen ? '<span class="fc-star" title="★ 岛花">★</span>' : "") + esc(f.seen ? f.name : "？？？") + "</div>" +
        langLine +
        '<div class="fc-emotion">' + emotion + "</div>" + traits +
        '<div class="fc-meta">' + metaLine + "</div>" + trade +
      "</div>";
    }).join("");

    var hydraHtml = "";
    if (hydra) {
      hydraHtml = '<div class="hydra-bar"><div class="hb-title">绣球变色栏<small>每淋一场雨，颜色深一档</small></div>' +
        CBW.HYDRANGEA_COLORS.map(function (c, ci) {
          var seenC = !!d.hydrangea_colors[c];
          return '<span class="hydra-mini' + (seenC ? "" : " unseen") + '"><img src="/static/img/flowers/hydrangea_' + c + '.webp" alt="" draggable="false"><span>' + ["蓝", "紫", "粉"][ci] + "</span></span>";
        }).join("") + "</div>";
    }
    $("book-right").innerHTML =
      '<h4 class="page-island">' + esc(isl.name) + "<small>" + esc(window.CBWCopy ? window.CBWCopy.chapterLabel(i) : "") + " ｜ " + esc(isl.emotion) + " · 云灵" + esc(isl.spirit) + "</small></h4>" +
      '<div class="flower-cards">' + cards + "</div>" + hydraHtml;
  }

  function closeAlmanac() {
    ALM.open = false;
    if (BOOK_MSG_TIMER) { clearTimeout(BOOK_MSG_TIMER); BOOK_MSG_TIMER = null; }
    clearLayer();
    A("page");
  }

  /* ======================================================================
   * D2-5 岛屿地图
   * ==================================================================== */
  var MAP = { open: false };
  var NODE_POS = [
    { x: 12, y: 68 }, { x: 25, y: 30 }, { x: 38, y: 64 }, { x: 51, y: 28 },
    { x: 64, y: 62 }, { x: 77, y: 28 }, { x: 89, y: 62 }
  ];

  function map() {
    if (isOpen()) return;
    var S = G.ui(), st = S.state;
    MAP.open = true;
    A("click");
    var pts = NODE_POS.map(function (p) { return Math.round(p.x / 100 * 954) + "," + Math.round(p.y / 100 * 468); }).join(" ");
    var nodes = st.islands.map(function (isl) {
      var mm = CBW.ISLANDS[isl.id], pos = NODE_POS[isl.id];
      var cur = isl.id === S.island;
      var cls = !isl.unlocked ? " locked" : (cur ? " current" : "");
      var badge = "";
      if (isl.unlocked) {
        if (isl.gifted) badge = '<span class="node-badge gifted" title="花露已送到">' + CHECK_ICON + "</span>";
        else if (isl.spirit_awake) badge = '<span class="node-badge" title="云灵已醒">' + CHECK_ICON + "</span>";
      }
      var inner = isl.unlocked ? CBW.WX_ICON[isl.id] + badge : "？";
      var sub = !isl.unlocked ? "还在雾里" : (cur ? "现在在这里" : ("花香 " + isl.harvests + "/" + isl.goal + (isl.spirit_awake ? " · 醒了" : "")));
      return '<button type="button" class="map-node' + cls + '" data-island="' + isl.id + '"' + (isl.unlocked ? "" : " disabled") +
        ' style="left:' + pos.x + "%;top:" + pos.y + "%;--ncolor:" + mm.colorVar + ";--nsoft:" + mm.softVar + ";--ndeep:" + mm.deepVar + ";--tilt:" + (isl.id % 2 ? 1 : -1) + 'deg"' +
        ' aria-label="' + esc(isl.name) + " · " + esc(sub) + '">' +
        '<span class="node-wrap"><span class="node-circle">' + inner + "</span></span>" +
        '<span class="node-name">' + esc(isl.name) + "</span>" +
        '<span class="node-sub">' + esc(sub) + "</span></button>";
    }).join("");
    layer().innerHTML =
      '<div class="ov-mask" id="ov-map" role="dialog" aria-modal="true" aria-label="云上地图">' +
        '<div class="map-panel paper-cut" id="map-panel">' +
          '<div class="tape"></div>' +
          '<header class="map-head">' +
            "<h3>云上地图</h3>" +
            '<div class="map-head-right">' +
              '<span class="map-coins"><span class="coin-dot" aria-hidden="true"></span><b>' + st.coins + "</b></span>" +
              '<button type="button" class="btn btn-secondary map-shop" id="map-shop">云上小铺</button>' +
              '<button type="button" class="btn btn-secondary map-close" id="map-close">收起地图</button>' +
            "</div>" +
          "</header>" +
          '<div class="map-board" id="map-board">' +
            '<svg class="map-path" viewBox="0 0 954 468" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="rgba(70,55,90,.34)" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 12"/></svg>' +
            nodes +
          "</div>" +
          '<footer class="map-legend">从' + CBW.ISLANDS[0].name + "出发，一路走到" + CBW.ISLANDS[6].name + "。解锁下一座岛：唤醒本岛云灵（在岛上收获达标）＋ 送上一瓶该岛的情绪花露。</footer>" +
        "</div>" +
      "</div>";
    $("map-close").addEventListener("click", function () { closeMap(); });
    $("map-shop").addEventListener("click", function () { closeMap(true); shop(); });
    $("map-board").addEventListener("click", function (e) {
      var node = e.target.closest(".map-node");
      if (!node || node.disabled) return;
      var i = Number(node.dataset.island);
      if (i === G.ui().island) { closeMap(); return; }
      var nm = CBW.ISLANDS[i].name;
      var go = function () { closeMap(true); G.setIsland(i); G.sayCat("来到" + nm + "。", false, 2400); };
      A("wipe");
      if (window.CBWFx) window.CBWFx.cloudWipe(go); else go();
    });
  }

  function closeMap(silent) {
    MAP.open = false;
    clearLayer();
    if (!silent) G.refresh();
  }

  /* ======================================================================
   * D2-5 云上小铺（商店）
   * ==================================================================== */
  var SHOP = { open: false, data: null, msg: "", msgTimer: null, mulchIsland: 0 };

  function shop() {
    if (isOpen()) return;
    A("pop");
    CBW.api("/api/shop").then(function (j) {
      if (!j || !j.ok) { G.sayCat("小铺没开门，再试一次。", false); return; }
      SHOP.open = true; SHOP.data = j.shop; SHOP.msg = "";
      var unlocked = G.ui().state.unlocked_islands;
      var cur = G.ui().island;
      SHOP.mulchIsland = unlocked.indexOf(cur) >= 0 ? cur : unlocked[0];
      layer().innerHTML =
        '<div class="ov-mask" id="ov-shop" role="dialog" aria-modal="true" aria-label="云上小铺">' +
          '<div class="shop-panel paper-cut" id="shop-panel">' +
            '<div class="tape"></div>' +
            '<header class="shop-head">' +
              "<h3>云上小铺</h3>" +
              '<span class="shop-coins"><span class="coin-dot" aria-hidden="true"></span><b id="shop-coins"></b></span>' +
              '<button type="button" class="btn btn-secondary" id="shop-close">回花圃</button>' +
            "</header>" +
            '<div class="shop-cols">' +
              '<section class="shop-seeds"><h4>花种</h4><div class="seed-grid" id="shop-seed-grid"></div></section>' +
              '<aside class="shop-side" id="shop-side"></aside>' +
            "</div>" +
          "</div>" +
        "</div>";
      $("shop-close").addEventListener("click", closeShop);
      $("shop-panel").addEventListener("click", onShopClick);
      $("shop-panel").addEventListener("change", function (e) {
        if (e.target && e.target.id === "shop-mulch-island") {
          SHOP.mulchIsland = Number(e.target.value);
          renderShop();
        }
      });
      renderShop();
    });
  }

  var SHOP_DEFAULT_TIP = "墨团：种子在花事簿花卡上也能买、花也能在那儿卖；水壶升到 Lv.2，还能学会一键浇水的甘霖咒。";

  function renderShop() {
    var d = SHOP.data;
    if (!d || !$("shop-panel")) return;
    $("shop-coins").textContent = d.coins;
    $("shop-seed-grid").innerHTML = d.seeds.map(function (s) {
      var f = s.flower, afford = d.coins >= s.price;
      return '<button type="button" class="buy-seed" data-flower="' + f + '"' + (afford ? "" : " disabled") +
        ' title="' + esc(s.name) + (afford ? " · 点一下买一颗种子" : " · 金币不够") + '">' +
        '<img src="' + CBW.flowerImg(f, 0, f === 9) + '" alt="" draggable="false">' +
        '<span class="bs-text"><span class="bs-name">' + esc(s.name) + '</span><span class="bs-price"><span class="coin-dot" aria-hidden="true"></span>' + s.price + "</span></span>" +
        '<span class="bs-owned">×' + s.owned + "</span></button>";
    }).join("");

    var up = d.upgrades.can, canBtn, canText;
    if (!up) {
      canText = "已经是最好的水壶啦（" + G.ui().state.water_max + " 格），甘霖咒也学会啦。";
      canBtn = '<button type="button" class="btn btn-secondary" disabled>已满级</button>';
    } else {
      canText = "现在 Lv." + up.level + "（" + up.capacity + " 格）→ Lv." + up.next_level + "（" + up.next_capacity + " 格" + (up.next_level === 2 ? " · 学会甘霖咒" : "") + "）";
      canBtn = '<button type="button" class="btn btn-primary" data-act="can"' + (d.coins >= up.price ? "" : " disabled") + ">升级 · " + up.price + " 金</button>";
    }
    var bellBtn = d.bell.owned
      ? '<button type="button" class="btn btn-secondary" disabled>已拥有</button>'
      : '<button type="button" class="btn btn-primary" data-act="bell"' + (d.coins >= d.bell.price ? "" : " disabled") + ">买下 · " + d.bell.price + " 金</button>";
    var mi = SHOP.mulchIsland;
    var optHtml = d.mulch.islands.map(function (m) {
      return '<option value="' + m.island + '"' + (m.island === mi ? " selected" : "") + ">" + CBW.ISLANDS[m.island].name + "</option>";
    }).join("");
    var curActive = d.mulch.islands.some(function (m) { return m.island === mi && m.active; });
    var mulchBtn = curActive
      ? '<button type="button" class="btn btn-secondary" disabled>今天已铺</button>'
      : '<button type="button" class="btn btn-primary" data-act="mulch"' + (d.coins >= d.mulch.price ? "" : " disabled") + ">铺一天 · " + d.mulch.price + " 金</button>";

    $("shop-side").innerHTML =
      '<div class="shop-item"><div class="si-text"><h4>水壶升级</h4><p>' + canText + "</p></div>" + canBtn + "</div>" +
      '<div class="shop-item"><div class="si-text"><h4>幸运铃</h4><p>挂在扫帚上，收获价 +15%（永久）。</p></div>' + bellBtn + "</div>" +
      '<div class="shop-item"><div class="si-text"><h4>护根草垫</h4><p>当天少蒸发 20%，给哪座岛铺？</p></div><div class="shop-btns"><select id="shop-mulch-island" aria-label="选择铺草垫的岛">' + optHtml + "</select>" + mulchBtn + "</div></div>" +
      '<div class="shop-tip" id="shop-tip"' + (SHOP.msg ? ' style="color:var(--ink)"' : "") + ">" + esc(SHOP.msg || SHOP_DEFAULT_TIP) + "</div>";
  }

  function refreshShop() {
    return CBW.api("/api/shop").then(function (j) {
      if (j && j.ok) SHOP.data = j.shop;
    });
  }

  function onShopClick(e) {
    var seedBtn = e.target.closest(".buy-seed");
    var actBtn = e.target.closest("[data-act]");
    if (!seedBtn && !actBtn) return;
    if ((seedBtn && seedBtn.disabled) || (actBtn && actBtn.disabled)) return;
    var body;
    if (seedBtn) body = { item: "seed", flower: Number(seedBtn.dataset.flower) };
    else if (actBtn.dataset.act === "can") body = { item: "can" };
    else if (actBtn.dataset.act === "bell") body = { item: "bell" };
    else if (actBtn.dataset.act === "mulch") body = { item: "mulch", island: SHOP.mulchIsland };
    else return;
    G.post("/api/shop", body).then(function (j) {
      if (!j) {
        if (SHOP.open) { SHOP.msg = "没买成，再试一次。"; renderShop(); }
        return;
      }
      return refreshShop().then(function () {
        if (!SHOP.open) return;
        A("coin");
        SHOP.msg = body.item === "can" ? "买好了——水壶升级啦。" : "买好了。";
        if (SHOP.msgTimer) clearTimeout(SHOP.msgTimer);
        renderShop();
        SHOP.msgTimer = setTimeout(function () {
          SHOP.msgTimer = null; SHOP.msg = "";
          if (SHOP.open) renderShop();
        }, 2600);
      });
    });
  }

  function closeShop() {
    if (SHOP.msgTimer) { clearTimeout(SHOP.msgTimer); SHOP.msgTimer = null; }
    SHOP.open = false;
    clearLayer();
    G.refresh();
    G.sayCat("回花圃啦。", false, 1800);
  }

  /* ======================================================================
   * D2-6 花事簿存档（7 槽位 + 覆盖前自动备份/恢复旧档 + 导出/导入；标题页与游戏内通用，挂在 #stage 上）
   * ==================================================================== */
  var SAVES = { open: false, fromGame: false, data: null, msg: "", ioMode: "", msgTimer: null, bkOpen: null };
  var SLOT_TIP_DEFAULT = "每一笔改动都会自动写回当前存档位；可读取、另存、导出 / 导入存档。覆盖旧档前自动备份（每槽最多 3 份），可「恢复旧档」；昵称、手账与题名存在本机浏览器里。";

  function fmtTime(t) { return String(t || "").replace("T", " ").slice(0, 16); }
  function fmtShort(t) { return String(t || "").replace("T", " ").slice(5, 16); }

  function saves(opts) {
    opts = opts || {};
    if (SAVES.open) return;
    A("pop");
    SAVES.open = true; SAVES.fromGame = !!opts.fromGame; SAVES.msg = opts.msg || ""; SAVES.ioMode = ""; SAVES.data = null; SAVES.bkOpen = null;
    if (SAVES.msgTimer) { clearTimeout(SAVES.msgTimer); SAVES.msgTimer = null; }
    var el = $("slot-ov");
    if (!el) {
      el = document.createElement("div");
      el.id = "slot-ov";
      el.className = "ov-mask";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "花事簿存档");
      $("stage").appendChild(el);
    }
    el.innerHTML =
      '<div class="slot-panel paper-cut" id="slot-panel">' +
        '<div class="tape"></div>' +
        '<header class="slot-head">' +
          "<h3>花事簿存档</h3>" +
          '<span class="slot-active" id="slot-active">正在读取存档列表…</span>' +
          '<button type="button" class="btn btn-secondary slot-close" id="slot-close">合上</button>' +
        "</header>" +
        '<div class="slot-list" id="slot-list"></div>' +
        '<div class="slot-io-wrap hidden" id="slot-io-wrap">' +
          '<div class="slot-io-head"><span id="slot-io-title"></span>' +
            '<select id="slot-io-slot" aria-label="选择导入到哪个存档位"></select>' +
            '<button type="button" class="btn btn-primary slot-io-btn" id="slot-io-go">导入到这个存档位</button>' +
          "</div>" +
          '<textarea id="slot-io-text" spellcheck="false" aria-label="存档 JSON"></textarea>' +
        "</div>" +
        '<footer class="slot-foot">' +
          '<span class="slot-tip" id="slot-tip">' + esc(SLOT_TIP_DEFAULT) + "</span>" +
          '<div class="slot-foot-btns">' +
            '<button type="button" class="btn btn-secondary slot-mini" id="slot-export">导出当前存档</button>' +
            '<button type="button" class="btn btn-secondary slot-mini" id="slot-import-toggle">导入存档</button>' +
            '<button type="button" class="btn btn-secondary slot-mini" id="slot-back-title">回到标题页</button>' +
          "</div>" +
        "</footer>" +
      "</div>";
    el.addEventListener("click", onSlotClick);
    el.onclick = function (e) { if (e.target === el) closeSaves(); };
    refreshSaves();
  }

  function refreshSaves() {
    return CBW.api("/api/save").then(function (j) {
      if (!j || !j.ok) { if (SAVES.open) slotTip("存档列表读不出来，再试一次。"); return; }
      SAVES.data = j;
      if (SAVES.open) renderSaves();
    });
  }

  function slotTip(text) {
    SAVES.msg = text;
    var t = $("slot-tip");
    if (t) t.textContent = text;
  }

  function renderSaves() {
    var d = SAVES.data;
    if (!d || !$("slot-list")) return;
    var active = d.active_slot;
    $("slot-list").innerHTML = d.slots.map(function (s) {
      var isActive = s.exists && s.slot === active;
      var canSnap = active != null;
      var btns = "";
      if (s.exists) {
        var bks = s.backups || [];
        var bkLine = "";
        if (bks.length) {
          var bk = bks[0];
          var bkOpen = SAVES.bkOpen === s.slot;
          bkLine = '<small class="slot-bk">旧档备份 ' + bks.length + " 份 · 最近 第 " + bk.day + " 天 " + esc(fmtShort(bk.backed_up_at)) +
            ' <button type="button" class="slot-bk-btn" data-slot-act="restore" data-slot="' + s.slot + '" data-bid="' + bk.id + '">恢复旧档</button>' +
            (bks.length > 1 ? ' <button type="button" class="slot-bk-toggle" data-slot-act="bk-toggle" data-slot="' + s.slot + '" aria-expanded="' + bkOpen + '">' + (bkOpen ? "收起 ▴" : "更早 " + (bks.length - 1) + " 份 ▾") + "</button>" : "") +
            "</small>";
          if (bkOpen && bks.length > 1) {
            bkLine += '<div class="slot-bk-more">' + bks.slice(1).map(function (b) {
              return '<div class="slot-bk-row"><span>第 ' + b.day + " 天 · 金币 " + b.coins + " · 存于 " + esc(fmtShort(b.backed_up_at)) + "</span>" +
                '<button type="button" class="slot-bk-btn" data-slot-act="restore" data-slot="' + s.slot + '" data-bid="' + b.id + '">恢复这份</button></div>';
            }).join("") + "</div>";
          }
        }
        btns += '<button type="button" class="btn btn-primary" data-slot-act="load" data-slot="' + s.slot + '">读取</button>';
        if (canSnap && !isActive) btns += '<button type="button" class="btn btn-secondary" data-slot-act="save" data-slot="' + s.slot + '">存到此处</button>';
        btns += '<button type="button" class="btn btn-secondary" data-slot-act="new" data-slot="' + s.slot + '">新档覆盖</button>';
        return '<div class="slot-card' + (isActive ? " is-active" : "") + '">' +
          '<div class="slot-no-wrap"><div class="slot-no">存档位 ' + s.slot + (isActive ? ' <span class="slot-badge">进行中</span>' : "") + "</div></div>" +
          '<div class="slot-meta">第 ' + s.day + " 天 · 金币 " + s.coins + " · 已解锁 " + s.islands_unlocked + "/7 岛 · " + (s.story_complete ? "故事已完成" : "故事进行中") +
            "<small>上次更新：" + esc(fmtTime(s.updated_at)) + "</small>" + bkLine + "</div>" +
          '<div class="slot-btns">' + btns + "</div></div>";
      }
      btns += '<button type="button" class="btn btn-primary" data-slot-act="new" data-slot="' + s.slot + '">在此新建</button>';
      if (canSnap) btns += '<button type="button" class="btn btn-secondary" data-slot-act="save" data-slot="' + s.slot + '">存到此处</button>';
      return '<div class="slot-card is-empty">' +
        '<div class="slot-no-wrap"><div class="slot-no">存档位 ' + s.slot + "</div></div>" +
        '<div class="slot-meta">这一页还是空白的，等你来写第一笔。</div>' +
        '<div class="slot-btns">' + btns + "</div></div>";
    }).join("");
    var sel = $("slot-io-slot");
    if (sel) {
      var cur = sel.value ? Number(sel.value) : (active || 1);
      sel.innerHTML = d.slots.map(function (x) { return x.slot; }).map(function (n) {
        return '<option value="' + n + '"' + (n === cur ? " selected" : "") + ">存档位 " + n + "</option>";
      }).join("");
    }
    var listEl = $("slot-list");
    var headText = (active != null ? ("当前进行中的存档位：" + active) : "还没有进行中的存档") + " · 共 " + d.slots.length + " 页";
    if (listEl && listEl.scrollHeight > listEl.clientHeight + 2) headText += "（列表可上下滚动）";
    $("slot-active").textContent = headText;
    $("slot-tip").textContent = SAVES.msg || SLOT_TIP_DEFAULT;
  }

  function closeAllOverlaysForLoad() {
    if (CAL.timer) { clearTimeout(CAL.timer); CAL.timer = null; }
    CAL.pending = null; CAL.open = false; CAL.phase = "";
    if (HOME.brewTimer) { clearTimeout(HOME.brewTimer); HOME.brewTimer = null; }
    clearHomeMsg(); HOME.brewing = false; HOME.ending = false; HOME.open = false;
    if (SHOP.msgTimer) { clearTimeout(SHOP.msgTimer); SHOP.msgTimer = null; }
    SHOP.open = false;
    ALM.open = false; MAP.open = false;
    layer().innerHTML = "";
    var em = $("ending-mask");
    if (em) em.remove();
  }

  function closeSavesInternal() {
    SAVES.open = false; SAVES.ioMode = ""; SAVES.msg = ""; SAVES.bkOpen = null;
    if (SAVES.msgTimer) { clearTimeout(SAVES.msgTimer); SAVES.msgTimer = null; }
    var el = $("slot-ov");
    if (el) el.remove();
  }

  function finishLoad(state) {
    closeAllOverlaysForLoad();
    closeSavesInternal();
    CBW.showScreen("game");
    G.enter(state);
  }

  function backToTitle() {
    closeSavesInternal();
    closeAllOverlaysForLoad();
    if (window.CBWAudio) { if (window.CBWAudio.duck) window.CBWAudio.duck(false); window.CBWAudio.bgm("title"); }
    CBW.showScreen("title");
    if (CBW.refreshTitle) CBW.refreshTitle();
  }

  function closeSaves() {
    var fromGame = SAVES.fromGame;
    closeSavesInternal();
    if (!fromGame) {
      if (CBW.refreshTitle) CBW.refreshTitle();
    } else {
      G.refresh();
    }
  }

  function onSlotClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest("#slot-close")) { closeSaves(); return; }
    if (t.closest("#slot-back-title")) { backToTitle(); return; }
    var act = t.closest("[data-slot-act]");
    if (act && !act.disabled) {
      var slot = Number(act.dataset.slot), kind = act.dataset.slotAct;
      if (kind === "load") {
        CBW.api("/api/save", { action: "load", slot: slot }).then(function (j) {
          if (!j || !j.ok) { slotTip((j && j.error && j.error.message) || "读取失败。"); return; }
          finishLoad(j.state);
        });
      } else if (kind === "new") {
        var cur = SAVES.data && SAVES.data.slots.filter(function (s) { return s.slot === slot; })[0];
        if (cur && cur.exists && !window.confirm("存档位 " + slot + " 已有花事簿（第 " + cur.day + " 天），要重新开始吗？\n覆盖前会自动把旧档留一份备份，之后可以在这一页点「恢复旧档」。")) return;
        askName(function () { // 新开局先写下名字（取消则什么都不动）
          CBW.api("/api/save", { action: "new", slot: slot }).then(function (j) {
            if (!j || !j.ok) { slotTip((j && j.error && j.error.message) || "开不了新档。"); return; }
            if (window.CBWCopy && window.CBWCopy.clearDiary) window.CBWCopy.clearDiary(slot);
            finishLoad(j.state);
          });
        });
      } else if (kind === "bk-toggle") {
        SAVES.bkOpen = (SAVES.bkOpen === slot) ? null : slot;
        renderSaves();
      } else if (kind === "restore") {
        var bid = Number(act.dataset.bid);
        var sinfo = SAVES.data && SAVES.data.slots.filter(function (s) { return s.slot === slot; })[0];
        var bk = sinfo && (sinfo.backups || []).filter(function (b) { return b.id === bid; })[0];
        var bkDay = bk ? bk.day : "?";
        if (!window.confirm("把存档位 " + slot + " 恢复到旧档（第 " + bkDay + " 天 · " + fmtTime(bk ? bk.backed_up_at : "") + "）？\n现在这个位置的内容会先自动另存为一份备份。")) return;
        CBW.api("/api/save", { action: "restore_backup", slot: slot, backup_id: bid }).then(function (j) {
          if (!j || !j.ok) { slotTip((j && j.error && j.error.message) || "恢复失败。"); return; }
          SAVES.bkOpen = null;
          if (!SAVES.fromGame) { finishLoad(j.state); return; }
          closeAllOverlaysForLoad();
          G.applyState(j.state);
          SAVES.msg = "已把存档位 " + slot + " 恢复到旧档（第 " + bkDay + " 天）。";
          refreshSaves().then(function () { slotTip(SAVES.msg); });
        });
      } else if (kind === "save") {
        var dst = SAVES.data && SAVES.data.slots.filter(function (s) { return s.slot === slot; })[0];
        if (dst && dst.exists && !window.confirm("存档位 " + slot + " 已有花事簿（第 " + dst.day + " 天），要用手头这份覆盖它吗？\n覆盖前会自动把旧档留一份备份。")) return;
        CBW.api("/api/save", { action: "save", slot: slot }).then(function (j) {
          if (!j || !j.ok) { slotTip((j && j.error && j.error.message) || "没存成。"); return; }
          SAVES.msg = "已把当前花事簿另存到存档位 " + slot + "。";
          refreshSaves().then(function () { slotTip(SAVES.msg); });
        });
      }
      return;
    }
    if (t.closest("#slot-export")) { doExport(); return; }
    if (t.closest("#slot-import-toggle")) { openImport(); return; }
    if (t.closest("#slot-io-go")) { doImport(); }
  }

  function doExport() {
    CBW.api("/api/save", { action: "export" }).then(function (j) {
      if (!j || !j.ok) { slotTip((j && j.error && j.error.message) || "没有进行中的花事簿可以导出。"); return; }
      SAVES.ioMode = "export";
      $("slot-io-wrap").classList.remove("hidden");
      $("slot-io-title").textContent = "导出存档：复制下面这段文字收好";
      $("slot-io-slot").classList.add("hidden");
      $("slot-io-go").classList.add("hidden");
      var ta = $("slot-io-text");
      ta.readOnly = true;
      ta.value = JSON.stringify(j.result.data);
      ta.focus();
      ta.select();
      slotTip("导出成功：文字已选中，按 Ctrl+C 复制；要恢复时点「导入存档」粘贴回来。");
    });
  }

  function openImport() {
    SAVES.ioMode = "import";
    $("slot-io-wrap").classList.remove("hidden");
    $("slot-io-title").textContent = "导入存档：把导出的存档文字粘贴到下面";
    $("slot-io-slot").classList.remove("hidden");
    $("slot-io-go").classList.remove("hidden");
    var ta = $("slot-io-text");
    ta.readOnly = false;
    ta.value = "";
    ta.focus();
    slotTip("粘贴存档文字后选一个存档位，再点「导入到这个存档位」。");
  }

  function doImport() {
    var text = $("slot-io-text").value.trim();
    if (!text) { slotTip("先把存档文字粘贴进来。"); return; }
    var data;
    try { data = JSON.parse(text); } catch (err) { slotTip("这段文字不是合法的存档 JSON。"); return; }
    var slot = Number($("slot-io-slot").value || 1);
    var dst = SAVES.data && SAVES.data.slots.filter(function (s) { return s.slot === slot; })[0];
    if (dst && dst.exists && !window.confirm("存档位 " + slot + " 已有花事簿（第 " + dst.day + " 天），导入会覆盖它。\n覆盖前会自动把旧档留一份备份。继续吗？")) return;
    CBW.api("/api/save", { action: "import", slot: slot, data: data }).then(function (j) {
      if (!j || !j.ok) { slotTip((j && j.error && j.error.message) || "导入失败。"); return; }
      $("slot-io-wrap").classList.add("hidden");
      SAVES.ioMode = "";
      if (!SAVES.fromGame) {
        SAVES.msg = "已导入到存档位 " + slot + "，并设为当前进行中的花事簿。点它的「读取」就能开始。";
        refreshSaves().then(function () { slotTip(SAVES.msg); });
      } else {
        var st = j.state;
        closeAllOverlaysForLoad();
        G.applyState(st);
        SAVES.msg = "已导入到存档位 " + slot + "，当前花园已换成这份花事簿。";
        refreshSaves().then(function () { slotTip(SAVES.msg); });
      }
    });
  }

  /* ======================================================================
   * 键盘（浮层打开时由这里处理；game.js 会跳过自己的快捷键）
   * ==================================================================== */
  document.addEventListener("keydown", function (e) {
    if (window.CBWGame && window.CBWGame.dialogOpen && window.CBWGame.dialogOpen()) {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (window.CBWGame.closeDialog) window.CBWGame.closeDialog();
      }
      return;
    }
    if (SAVES.open) {
      if (e.key === "Escape") { e.preventDefault(); closeSaves(); }
      return;
    }
    if (CAL.open) {
      if (CAL.phase === "result" && (e.key === " " || e.key === "Enter" || e.key === "Escape")) {
        e.preventDefault();
        closeCalendar();
      }
      return;
    }
    if (HOME.open) {
      if (e.key === "Escape" && !HOME.ending) { e.preventDefault(); closeHome(); }
      return;
    }
    if (ALM.open) {
      if (e.key === "Escape") { e.preventDefault(); closeAlmanac(); }
      return;
    }
    if (MAP.open) {
      if (e.key === "Escape") { e.preventDefault(); closeMap(); }
      return;
    }
    if (SHOP.open) {
      if (e.key === "Escape") { e.preventDefault(); closeShop(); }
    }
  });

  window.CBWOverlays = {
    calendar: calendar,
    home: home,
    almanac: almanac,
    refreshHome: refreshHome,
    askName: askName,
    map: map,
    shop: shop,
    saves: saves,
    ending: showEnding,
    isOpen: isOpen
  };
})();

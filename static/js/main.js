/* 《云上花巫》前端入口：舞台缩放 / API 封装 / 标题页 / 关于弹窗（游戏界面在 game.js） */
(function () {
  "use strict";

  var CBW = window.CBW;
  function $(id) { return document.getElementById(id); }

  // ---------- 舞台等比缩放：scale(min(vw/1344, vh/768)) 居中 ----------
  function fitStage() {
    var s = Math.min(window.innerWidth / CBW.STAGE_W, window.innerHeight / CBW.STAGE_H);
    $("stage").style.transform = "translate(-50%, -50%) scale(" + s + ")";
  }

  // ---------- API 封装：返回 JSON；网络/解析失败也返回 {ok:false, error} ----------
  function api(path, body) {
    var opt = {};
    if (body !== undefined) {
      opt = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
    }
    return fetch(path, opt).then(function (r) {
      return r.json().catch(function () {
        return { ok: false, error: { code: "BAD_RESPONSE", message: "服务器返回了看不懂的内容。" } };
      });
    }).catch(function () {
      return { ok: false, error: { code: "NETWORK", message: "连不上后端，确认 python app.py 正在运行。" } };
    });
  }
  CBW.api = api;

  // ---------- 屏幕切换 ----------
  function showScreen(name) {
    $("screen-title").classList.toggle("hidden", name !== "title");
    $("screen-game").classList.toggle("hidden", name !== "game");
  }
  CBW.showScreen = showScreen;

  // ---------- 标题页 ----------
  var saveList = { active_slot: null, slots: [] };

  function refreshTitle() {
    return api("/api/save").then(function (j) {
      if (!j.ok) return;
      saveList = j;
      var existing = j.slots.filter(function (s) { return s.exists; });
      var btn = $("btn-continue");
      btn.disabled = existing.length === 0;
      if (existing.length) {
        var latest = existing.slice().sort(function (a, b) {
          return String(b.updated_at).localeCompare(String(a.updated_at));
        })[0];
        btn.title = "回到第 " + latest.day + " 天的花事簿";
        btn.dataset.slot = latest.slot;
      } else {
        btn.title = "还没有翻开的花事簿";
        delete btn.dataset.slot;
      }
    });
  }

  CBW.refreshTitle = refreshTitle;

  function enterGame(state) {
    showScreen("game");
    if (window.CBWGame) window.CBWGame.enter(state);
  }

  function startNew() {
    var existing = saveList.slots.filter(function (s) { return s.exists; });
    var empty = saveList.slots.filter(function (s) { return !s.exists; })[0];
    if (!empty) {
      // 存档位全满：绝不悄悄覆盖任何一页，打开存档面板让玩家自己选要覆盖哪一页
      if (window.CBWOverlays && window.CBWOverlays.saves) {
        window.CBWOverlays.saves({ fromGame: false, msg: "存档位都写满了——想重开的话，在某一页点「新档覆盖」（旧档会自动留一份备份），或先点「导出当前存档」把旧档收好。" });
      }
      return;
    }
    // 开局先在扉页写下名字（昵称），再继续
    var firstTime = !existing.length && !seenPrologue();
    var go = function () {
      fillPrologue(); // 序诗里的小女巫换成刚写下的名字
      if (firstTime) { openPrologue({ afterNew: true }); return; } // 第一次玩：再翻开扉页读序诗
      var slot = (saveList.slots.filter(function (s) { return !s.exists; })[0] || empty).slot;
      beginNewGame(slot);
    };
    if (window.CBWOverlays && window.CBWOverlays.askName) window.CBWOverlays.askName(go);
    else go();
  }

  function beginNewGame(slot) {
    api("/api/save", { action: "new", slot: slot }).then(function (j) {
      if (!j.ok) { window.alert((j.error && j.error.message) || "开不了新档。"); return; }
      if (window.CBWCopy && window.CBWCopy.clearDiary) window.CBWCopy.clearDiary(slot);
      enterGame(j.state);
    });
  }

  // ---------- 序诗扉页弹窗 ----------
  var PRO = { open: false, afterNew: false, lastFocus: null };
  var PROLOGUE_SEEN_KEY = "cbw_prologue_seen";
  function seenPrologue() {
    try { return window.localStorage.getItem(PROLOGUE_SEEN_KEY) === "1"; } catch (e) { return false; }
  }
  function markPrologueSeen() {
    try { window.localStorage.setItem(PROLOGUE_SEEN_KEY, "1"); } catch (e) { /* ignore */ }
  }
  function openPrologue(opts) {
    opts = opts || {};
    if (PRO.open) return;
    PRO.open = true; PRO.afterNew = !!opts.afterNew;
    PRO.lastFocus = document.activeElement;
    var mask = $("prologue-mask");
    if (!mask) return;
    mask.classList.remove("hidden");
    $("btn-prologue-go").classList.toggle("hidden", !PRO.afterNew);
    $("btn-prologue-close").textContent = PRO.afterNew ? "再等等" : "合上扉页";
    var body = $("prologue-body");
    if (body) body.scrollTop = 0;
    if (window.CBWAudio) window.CBWAudio.sfx("page");
    (PRO.afterNew ? $("btn-prologue-go") : $("btn-prologue-close")).focus();
  }
  function closePrologue(proceed) {
    if (!PRO.open) return;
    var go = proceed && PRO.afterNew;
    PRO.open = false; PRO.afterNew = false;
    var mask = $("prologue-mask");
    if (mask) mask.classList.add("hidden");
    markPrologueSeen();
    if (window.CBWAudio) window.CBWAudio.sfx(go ? "click" : "page");
    if (go) {
      var empty = saveList.slots.filter(function (s) { return !s.exists; })[0];
      if (empty) { beginNewGame(empty.slot); return; }
      refreshTitle();
    }
    if (PRO.lastFocus && PRO.lastFocus.focus) { try { PRO.lastFocus.focus(); } catch (e) { /* ignore */ } }
  }

  function continueGame() {
    // 「继续花事簿（读档）」打开存档面板（D2-6），由玩家选择读取哪一页
    if (window.CBWOverlays && window.CBWOverlays.saves) {
      window.CBWOverlays.saves({ fromGame: false });
      return;
    }
    var slot = Number($("btn-continue").dataset.slot || 1);
    api("/api/save", { action: "load", slot: slot }).then(function (j) {
      if (!j.ok) { refreshTitle(); return; }
      enterGame(j.state);
    });
  }

  // ---------- 关于弹窗 ----------
  var lastFocus = null;
  function openAbout() {
    lastFocus = document.activeElement;
    $("about-mask").classList.remove("hidden");
    $("btn-about-close").focus();
  }
  function closeAbout() {
    $("about-mask").classList.add("hidden");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // ---------- 关于弹窗 · 扉页序诗（诗引七节） ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function fillPrologue() {
    if (!window.CBWCopy) return;
    var html = window.CBWCopy.PROLOGUE.map(function (st) {
      return '<div class="pro-stanza"><span class="pro-no">' + esc(st[0]) + "</span>" +
        st.slice(1).map(function (l) { return l ? '<p class="pro-line">' + esc(window.CBWCopy.withName(l)) + "</p>" : ""; }).join("") + "</div>";
    }).join("");
    ["about-prologue", "prologue-body"].forEach(function (id) {
      var box = $(id);
      if (box) box.innerHTML = html;
    });
  }

  // ---------- 封面北斗七星：七颗星各对应一座岛，点击才显示岛名（不点无事发生） ----------
  // 坐标 = title.png（1344×768）上七颗四角菱星的中心（打开大图逐一量得）
  var TITLE_STARS = [
    { island: 3, x: 755,  y: 117 }, // 青绿 → 新雨岛（第四章）
    { island: 6, x: 818,  y: 99  }, // 蓝紫 → 极光岛（第七章）
    { island: 0, x: 898,  y: 124 }, // 金   → 晓雾岛（第一章）
    { island: 2, x: 980,  y: 121 }, // 粉   → 栖霞岛（第三章）
    { island: 1, x: 1084, y: 95  }, // 金黄 → 风吟岛（第二章）
    { island: 5, x: 949,  y: 178 }, // 淡紫白 → 星垂岛（第六章）
    { island: 4, x: 1061, y: 163 }  // 天蓝 → 映雪岛（第五章）
  ];
  function buildTitleStars() {
    var host = $("screen-title");
    if (!host || $("title-stars")) return;
    var wrap = document.createElement("div");
    wrap.id = "title-stars";
    wrap.className = "title-stars";
    TITLE_STARS.forEach(function (st) {
      var meta = CBW.ISLANDS[st.island];
      var b = document.createElement("button");
      b.type = "button";
      b.className = "star-hit";
      b.style.left = st.x + "px";
      b.style.top = st.y + "px";
      b.style.setProperty("--sc", meta.colorVar);
      b.dataset.island = st.island;
      b.setAttribute("aria-label", "星星（点击看看是哪座岛）");
      b.title = "点一点";
      wrap.appendChild(b);
    });
    host.appendChild(wrap);
    var lab = document.createElement("div");
    lab.id = "star-label";
    lab.className = "star-label paper-cut hidden";
    lab.setAttribute("role", "status");
    host.appendChild(lab);
    host.addEventListener("click", function (e) {
      var hit = e.target && e.target.closest ? e.target.closest(".star-hit") : null;
      if (!hit) { hideStarLabel(); return; }
      var i = Number(hit.dataset.island);
      if (lab.dataset.island === String(i) && !lab.classList.contains("hidden")) { hideStarLabel(); return; }
      showStarLabel(i, hit);
    });
  }
  function hideStarLabel() {
    var lab = $("star-label");
    if (lab) { lab.classList.add("hidden"); delete lab.dataset.island; }
    document.querySelectorAll(".star-hit.on").forEach(function (b) { b.classList.remove("on"); });
  }
  function showStarLabel(i, hit) {
    var lab = $("star-label");
    if (!lab || !window.CBW) return;
    var meta = CBW.ISLANDS[i];
    var ch = window.CBWCopy ? window.CBWCopy.chapterLabel(i) : "";
    lab.innerHTML = '<b style="color:' + meta.deepVar + '">' + meta.name + "</b><small>" + ch + " · " + meta.emotion + "</small>";
    lab.style.setProperty("--sc", meta.colorVar);
    lab.style.setProperty("--sc-soft", meta.softVar);
    lab.classList.remove("hidden");
    lab.dataset.island = String(i);
    document.querySelectorAll(".star-hit.on").forEach(function (b) { b.classList.remove("on"); });
    if (hit) hit.classList.add("on");
    // 定位：星星中心（舞台坐标）下方，横向居中并夹在舞台内
    var st = TITLE_STARS.filter(function (s) { return s.island === i; })[0];
    var lw = lab.offsetWidth, lh = lab.offsetHeight;
    var left = Math.max(10, Math.min(CBW.STAGE_W - lw - 10, st.x - lw / 2));
    var top = st.y + 34;
    if (top + lh > CBW.STAGE_H - 8) top = st.y - lh - 34;
    lab.style.left = Math.round(left) + "px";
    lab.style.top = Math.round(top) + "px";
    if (window.CBWAudio) window.CBWAudio.sfx("click");
  }

  // ---------- 启动 ----------
  function init() {
    fitStage();
    window.addEventListener("resize", fitStage);
    fillPrologue();
    buildTitleStars();
    if (window.CBWAudio) { window.CBWAudio.syncToggles(); window.CBWAudio.bgm("title"); }

    $("btn-new").addEventListener("click", startNew);
    $("btn-continue").addEventListener("click", continueGame);
    $("btn-about").addEventListener("click", openAbout);
    $("btn-about-close").addEventListener("click", closeAbout);
    $("about-mask").addEventListener("click", function (e) { if (e.target === $("about-mask")) closeAbout(); });
    $("btn-prologue-close").addEventListener("click", function () { closePrologue(false); });
    $("btn-prologue-go").addEventListener("click", function () { closePrologue(true); });
    $("prologue-mask").addEventListener("click", function (e) { if (e.target === $("prologue-mask")) closePrologue(false); });
    document.addEventListener("keydown", function (e) {
      if (PRO.open) {
        if (e.key === "Escape") { e.preventDefault(); closePrologue(false); }
        return;
      }
      if (e.key === "Escape" && !$("about-mask").classList.contains("hidden")) {
        e.preventDefault();
        closeAbout();
        return;
      }
      if (e.key === "Escape") hideStarLabel();
    });

    refreshTitle();
    showScreen("title");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

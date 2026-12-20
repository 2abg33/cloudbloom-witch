/* 《云上花巫》fx-back 天气粒子（Canvas rAF，≤40 个/屏，低对比）+ 云层擦屏转场（640ms）*/
(function () {
  "use strict";

  var CBW = window.CBW;
  var W = CBW.STAGE_W, H = CBW.STAGE_H, MAX = 40;
  var canvas = null, ctx = null, raf = null, wx = -1, parts = [], boostUntil = 0, lastT = 0;

  function reduced() { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  function ensure() {
    if (canvas && ctx) return true;
    canvas = document.getElementById("fx-canvas");
    if (!canvas) return false;
    ctx = canvas.getContext("2d");
    return !!ctx;
  }

  /* ---------- 粒子工厂：每种天气返回一个对象，update(p, dt, t) 在 draw 里完成 ---------- */
  var COUNTS = [16, 18, 20, 40, 30, 28, 19]; // 0晴 1风 2霞 3雨 4雪 5星 6极光

  function makeParticle(w) {
    var p;
    switch (w) {
      case 0: // 晨晴：暖光斑 + 露珠亮点
        if (Math.random() < 0.38) p = { kind: "dot", x: rand(0, W), y: rand(0, H), r: rand(1.4, 2.8), vy: rand(-14, -6), vx: rand(-3, 3), ph: rand(0, 6.28), tw: rand(1.2, 2.6), col: "255,255,255", a: 0.5 };
        else p = { kind: "blob", x: rand(0, W), y: rand(0, H), r: rand(10, 26), vy: rand(-9, -3), vx: rand(-3, 3), ph: rand(0, 6.28), tw: rand(0.8, 1.6), col: "255,236,176", a: 0.16 };
        break;
      case 1: // 长风：流线 + 飘絮
        if (Math.random() < 0.55) p = { kind: "line", x: rand(-200, W), y: rand(70, H - 90), len: rand(70, 190), vx: rand(120, 230), amp: rand(4, 14), ph: rand(0, 6.28), a: rand(0.12, 0.24) };
        else p = { kind: "fluff", x: rand(0, W), y: rand(70, H - 90), r: rand(1.8, 4), vx: rand(50, 110), vy: rand(-8, 8), ph: rand(0, 6.28), a: rand(0.35, 0.6) };
        break;
      case 2: // 暖霞：浮尘 + 花瓣
        if (Math.random() < 0.5) p = { kind: "blob", x: rand(0, W), y: rand(60, H - 80), r: rand(1.6, 3.6), vy: rand(-8, 2), vx: rand(-14, 4), ph: rand(0, 6.28), tw: rand(1, 2), col: "255,214,150", a: 0.45 };
        else p = { kind: "petal", x: rand(0, W), y: rand(0, H), w: rand(6, 11), h: rand(3, 5.5), vx: rand(-22, -6), vy: rand(14, 30), rot: rand(0, 6.28), vr: rand(-1.6, 1.6), ph: rand(0, 6.28), col: pick(["238,127,109", "243,168,207", "255,190,150"]), a: rand(0.3, 0.45) };
        break;
      case 3: // 阵雨：雨丝 + 水花
        if (Math.random() < 0.8) p = { kind: "rain", x: rand(-60, W + 60), y: rand(-40, H), len: rand(13, 26), vx: -70, vy: rand(620, 860), a: rand(0.22, 0.42) };
        else p = { kind: "splash", x: rand(40, W - 40), y: rand(H * 0.42, H * 0.9), r: rand(5, 11), t: 0, life: rand(0.35, 0.6), a: rand(0.3, 0.5) };
        break;
      case 4: // 飘雪：雪花
        p = { kind: "snow", x: rand(0, W), y: rand(0, H), r: rand(1.8, 5.2), vy: rand(22, 52), vx: rand(-10, 10), sway: rand(10, 34), ph: rand(0, 6.28), sw: rand(0.6, 1.4), a: rand(0.45, 0.8) };
        break;
      case 5: // 星夜：萤火 + 星点
        if (Math.random() < 0.45) p = { kind: "firefly", x: rand(40, W - 40), y: rand(110, H - 120), r: rand(2.2, 3.6), ph: rand(0, 6.28), tw: rand(0.9, 1.8), vx: rand(-16, 16), vy: rand(-12, 12), col: "243,215,122", a: 0.85 };
        else p = { kind: "dot", x: rand(0, W), y: rand(70, H - 140), r: rand(1.2, 2.6), vy: rand(-4, 4), vx: rand(-4, 4), ph: rand(0, 6.28), tw: rand(1.4, 3), col: "255,255,255", a: 0.65 };
        break;
      default: // 6 极光：微光星屑（飘带单独画）
        p = { kind: "dot", x: rand(0, W), y: rand(60, H * 0.72), r: rand(1.3, 2.8), vy: rand(-6, 4), vx: rand(-6, 6), ph: rand(0, 6.28), tw: rand(1.1, 2.4), col: pick(["255,255,255", "143,227,192", "243,168,207", "183,156,240"]), a: 0.7 };
    }
    // 初始随机寿命，避免同屏步调一致
    p.phase0 = rand(0, 6.28);
    return p;
  }

  function setWeather(w) {
    wx = w | 0;
    if (wx < 0 || wx > 6) wx = 0;
    var n = Math.min(MAX, COUNTS[wx]);
    parts = [];
    for (var i = 0; i < n; i++) parts.push(makeParticle(wx));
  }

  function boost() { boostUntil = performance.now() + 1000; }

  function drawAurora(t) {
    var cols = ["143,227,192", "243,168,207", "183,156,240"];
    for (var b = 0; b < 3; b++) {
      var baseY = 64 + b * 52;
      var k = t / 2600 + b * 1.3;
      var g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, "rgba(" + cols[b] + ",0)");
      g.addColorStop(0.28, "rgba(" + cols[b] + ",.10)");
      g.addColorStop(0.62, "rgba(" + cols[(b + 1) % 3] + ",.10)");
      g.addColorStop(1, "rgba(" + cols[b] + ",0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      var amp = 24 + b * 7;
      ctx.moveTo(0, baseY);
      for (var x = 0; x <= W; x += 56) ctx.lineTo(x, baseY + Math.sin(x / 190 + k) * amp);
      for (var x2 = W; x2 >= 0; x2 -= 56) ctx.lineTo(x2, baseY + 62 + Math.sin(x2 / 210 - k * 1.2) * amp * 0.8);
      ctx.closePath();
      ctx.fill();
    }
  }

  function step(dt, sp, t) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      switch (p.kind) {
        case "rain":
          p.x += p.vx * dt * sp; p.y += p.vy * dt * sp;
          if (p.y > H + 30) { p.y = -40; p.x = rand(-20, W + 120); }
          break;
        case "splash":
          p.t += dt * sp;
          if (p.t >= p.life) { p.t = 0; p.life = rand(0.35, 0.6); p.x = rand(40, W - 40); p.y = rand(H * 0.42, H * 0.9); }
          break;
        case "snow":
          p.ph += dt * p.sw * sp;
          p.y += p.vy * dt * sp; p.x += (p.vx + Math.sin(p.ph) * p.sway) * dt * sp;
          if (p.y > H + 12) { p.y = -12; p.x = rand(0, W); }
          if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
          break;
        case "line":
          p.x += p.vx * dt * sp;
          if (p.x > W + 60) { p.x = -p.len - 60; p.y = rand(70, H - 90); }
          break;
        case "fluff":
          p.ph += dt * 1.4 * sp;
          p.x += p.vx * dt * sp; p.y += (p.vy + Math.sin(p.ph) * 14) * dt * sp;
          if (p.x > W + 20) { p.x = -20; p.y = rand(70, H - 90); }
          break;
        case "petal":
          p.rot += p.vr * dt * sp;
          p.x += (p.vx + Math.sin(t / 1400 + p.ph) * 12) * dt * sp; p.y += p.vy * dt * sp;
          if (p.y > H + 12) { p.y = -12; p.x = rand(0, W + 80); }
          if (p.x < -20) p.x = W + 20;
          break;
        case "firefly":
          p.ph += dt * sp;
          p.x += (p.vx + Math.sin(t / 900 + p.phase0) * 14) * dt * sp;
          p.y += (p.vy + Math.cos(t / 1100 + p.phase0 * 1.7) * 12) * dt * sp;
          if (p.x < 20 || p.x > W - 20) p.vx = -p.vx;
          if (p.y < 100 || p.y > H - 100) p.vy = -p.vy;
          break;
        default: // blob / dot
          p.y += p.vy * dt * sp; p.x += p.vx * dt * sp;
          if (p.y < 50) { p.y = H - 80; p.x = rand(0, W); }
          if (p.y > H - 60) { p.y = 56; p.x = rand(0, W); }
          if (p.x < -30) p.x = W + 30; else if (p.x > W + 30) p.x = -30;
      }
    }
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    if (wx === 6) drawAurora(t);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      switch (p.kind) {
        case "blob":
          var a1 = p.a * (0.7 + 0.3 * Math.sin(t / 1000 * p.tw + p.ph));
          var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
          g.addColorStop(0, "rgba(" + p.col + "," + a1.toFixed(3) + ")");
          g.addColorStop(1, "rgba(" + p.col + ",0)");
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
          break;
        case "dot":
          var a2 = p.a * (0.35 + 0.65 * Math.abs(Math.sin(t / 1000 * p.tw + p.ph)));
          ctx.fillStyle = "rgba(" + p.col + "," + a2.toFixed(3) + ")";
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
          break;
        case "line":
          ctx.strokeStyle = "rgba(252,246,234," + p.a + ")";
          ctx.lineWidth = 2; ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.quadraticCurveTo(p.x + p.len * 0.5, p.y - p.amp, p.x + p.len, p.y + p.amp * 0.6);
          ctx.stroke();
          break;
        case "fluff":
          ctx.fillStyle = "rgba(252,246,234," + p.a + ")";
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
          break;
        case "petal":
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillStyle = "rgba(" + p.col + "," + p.a + ")";
          ctx.beginPath(); ctx.ellipse(0, 0, p.w, p.h, 0, 0, 6.2832); ctx.fill();
          ctx.restore();
          break;
        case "rain":
          ctx.strokeStyle = "rgba(214,234,252," + p.a + ")";
          ctx.lineWidth = 1.6; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.vx * 0.03, p.y + p.len); ctx.stroke();
          break;
        case "splash":
          var k = p.t / p.life;
          ctx.strokeStyle = "rgba(214,234,252," + (p.a * (1 - k)).toFixed(3) + ")";
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * (0.4 + k), p.r * 0.35 * (0.4 + k), 0, 0, 6.2832); ctx.stroke();
          break;
        case "snow":
          ctx.fillStyle = "rgba(255,255,255," + p.a + ")";
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
          break;
        case "firefly":
          var a3 = 0.25 + 0.75 * Math.abs(Math.sin(t / 1000 * p.tw + p.ph));
          ctx.save();
          ctx.shadowColor = "rgba(243,215,122,.9)"; ctx.shadowBlur = 10;
          ctx.fillStyle = "rgba(" + p.col + "," + a3.toFixed(3) + ")";
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
          ctx.restore();
          break;
      }
    }
  }

  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (!ctx || reduced()) return;
    var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    var game = document.getElementById("screen-game");
    if (!game || game.classList.contains("hidden")) return;
    var sp = 1;
    if (t < boostUntil) sp = 1 + 2 * ((boostUntil - t) / 1000); // 施法后 1s 内 3→1 倍速
    step(dt, sp, t);
    draw(t);
  }

  function start() {
    if (!ensure()) return;
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
    if (reduced()) { ctx.clearRect(0, 0, W, H); }
  }

  /* ---------- 云层擦屏转场（两团纸色云雾从两侧合拢 → 执行 cb → 再向两侧散开） ---------- */
  function cloudWipe(cb) {
    if (reduced()) { cb(); return; }
    var stage = document.getElementById("stage");
    if (!stage) { cb(); return; }
    if (stage.querySelector(".cloud-wipe")) { cb(); return; }
    var el = document.createElement("div");
    el.className = "cloud-wipe";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="cw cw-left"></div><div class="cw cw-right"></div>';
    stage.appendChild(el);
    var fired = false;
    var fire = function () { if (!fired) { fired = true; cb(); } };
    setTimeout(fire, 300);
    setTimeout(function () { fire(); el.remove(); }, 660);
  }

  window.CBWFx = {
    start: start,
    setWeather: setWeather,
    boost: boost,
    cloudWipe: cloudWipe,
    current: function () { return wx; }
  };
})();

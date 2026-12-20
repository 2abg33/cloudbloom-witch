/* 《云上花巫》声音（Web Audio 实时合成，2026-12-20）
 * —— 不加载任何音频文件：八音盒 / 木琴 / 暖垫音 / 风·雨·雪·星·极光 氛围层全部用振荡器与噪声合成。
 * 对外：CBWAudio = { bgm(scene, a, b), sfx(name), toggle(kind), syncToggles(), init(), state() }
 *   bgm("title") / bgm("island", islandId, mood 0雾|1醒|2已送花露) / bgm("home") / bgm("ending") / bgm("off")
 * 浏览器自动播放策略：首次 pointerdown / keydown 时创建并 resume AudioContext。 */
(function () {
  "use strict";

  var STORE_KEY = "cbw_audio_v1";
  var AC = window.AudioContext || window.webkitAudioContext;

  var ctx = null, master = null, musicBus = null, musicFilter = null, musicGain = null, sfxBus = null;
  var reverb = null, reverbGain = null, noiseBuf = null;
  var settings = { music: true, sfx: true, musicVol: 0.8, sfxVol: 0.85 };
  var want = { scene: "off" };
  var S = { def: null, step: 0, nextTime: 0, timer: null, amb: null, ambNodes: [] };
  var ducked = false; // 对话 / 结局卡打开时，音乐自动压低
  var DUCK = 0.55;
  var STEP = 1; // 由 def.stepDur 决定
  var MOODS = [
    { cut: 560, lvl: 0.50, skip: 0.34, name: "雾" },
    { cut: 2600, lvl: 0.70, skip: 0.06, name: "醒" },
    { cut: 5400, lvl: 0.86, skip: 0.0, name: "晴" }
  ];

  /* ---------- 工具 ---------- */
  function now() { return ctx ? ctx.currentTime : 0; }
  function harm(base, semi) { return base * Math.pow(2, semi / 12); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { v = Number(v); if (!isFinite(v)) return 0; return Math.max(0, Math.min(1, v)); }
  function loadSettings() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === "object") {
          settings.music = o.music !== false;
          settings.sfx = o.sfx !== false;
          if (o.musicVol != null) settings.musicVol = clamp01(o.musicVol);
          if (o.sfxVol != null) settings.sfxVol = clamp01(o.sfxVol);
        }
      }
    } catch (e) { /* ignore */ }
  }
  function saveSettings() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }

  /* ---------- 创建音频图 ---------- */
  function makeImpulse(sec, decay) {
    var len = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }
  function makeNoise(sec) {
    var len = Math.floor(ctx.sampleRate * sec);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function ensureCtx() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);

      musicFilter = ctx.createBiquadFilter();
      musicFilter.type = "lowpass"; musicFilter.frequency.value = 2600; musicFilter.Q.value = 0.4;
      musicGain = ctx.createGain(); musicGain.gain.value = 0;
      musicBus = ctx.createGain(); musicBus.gain.value = 1;
      musicBus.connect(musicFilter); musicFilter.connect(musicGain); musicGain.connect(master);

      reverb = ctx.createConvolver(); reverb.buffer = makeImpulse(2.4, 2.8);
      reverbGain = ctx.createGain(); reverbGain.gain.value = 0.5;
      reverb.connect(reverbGain); reverbGain.connect(musicFilter);

      sfxBus = ctx.createGain(); sfxBus.gain.value = settings.sfx ? 0.85 : 0;
      sfxBus.connect(master);

      noiseBuf = makeNoise(2.5);
      applyVolumes(true);
    } catch (e) { ctx = null; }
    return ctx;
  }

  function applyVolumes(immediate) {
    if (!ctx) return;
    var t = ctx.currentTime;
    var mLvl = 0;
    if (settings.music && S.def) mLvl = MOODS[S.def.mood != null ? S.def.mood : 1].lvl * settings.musicVol * (ducked ? DUCK : 1);
    if (immediate) musicGain.gain.setValueAtTime(mLvl, t);
    else musicGain.gain.setTargetAtTime(mLvl, t, 0.35);
    var sLvl = settings.sfx ? 0.85 * settings.sfxVol : 0;
    if (immediate) sfxBus.gain.setValueAtTime(sLvl, t);
    else sfxBus.gain.setTargetAtTime(sLvl, t, 0.05);
  }

  function applyMood() {
    if (!ctx || !S.def) return;
    var m = MOODS[S.def.mood != null ? S.def.mood : 1];
    var t = ctx.currentTime;
    musicFilter.frequency.setTargetAtTime(m.cut, t, 0.5);
    musicGain.gain.setTargetAtTime(settings.music ? m.lvl * settings.musicVol * (ducked ? DUCK : 1) : 0, t, 0.45);
  }

  function duck(on) {
    ducked = !!on;
    if (ctx) applyVolumes(false);
  }

  /* ---------- 乐音音色 ---------- */
  function tone(freq, t, dur, vel, opts) {
    opts = opts || {};
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = opts.type || "sine";
    o.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur * (opts.slideFrac || 0.8));
    if (opts.detune) o.detune.value = opts.detune;
    var atk = opts.attack != null ? opts.attack : 0.006;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vel), t + atk);
    if (opts.hold) g.gain.setValueAtTime(Math.max(0.0002, vel), t + atk + opts.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(opts.dest || sfxBus);
    if (opts.wet) g.connect(reverb);
    o.start(t); o.stop(t + dur + 0.04);
    return o;
  }

  /* 八音盒拨弦（音乐主音色） */
  function pluck(freq, t, dur, vel) {
    var d = musicBus;
    tone(freq, t, dur, vel, { type: "sine", dest: d, wet: true });
    tone(freq * 2, t, dur * 0.55, vel * 0.22, { type: "sine", dest: d });
    tone(freq * 3.01, t, dur * 0.3, vel * 0.08, { type: "triangle", dest: d });
  }
  /* 铃（高音点缀） */
  function bell(freq, t, dur, vel) {
    tone(freq, t, dur, vel, { type: "sine", dest: musicBus, wet: true });
    tone(freq * 2.76, t, dur * 0.6, vel * 0.32, { type: "sine", dest: musicBus });
    tone(freq * 5.4, t, dur * 0.35, vel * 0.14, { type: "sine", dest: musicBus });
  }
  /* 暖垫音 */
  function pad(freq, t, dur, vel) {
    tone(freq, t, dur, vel, { type: "triangle", attack: dur * 0.35, dest: musicBus, wet: true });
    tone(freq * 1.5, t, dur, vel * 0.55, { type: "sine", attack: dur * 0.4, dest: musicBus });
    tone(freq * 2, t, dur, vel * 0.25, { type: "sine", attack: dur * 0.45, dest: musicBus, detune: 6 });
  }

  /* ---------- 场景（五声音阶 + 16 步循环） ---------- */
  var PMAJ = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  var PMIN = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];

  var ISLANDS = [
    { name: "晓雾",  root: 523.25, scale: PMAJ, bpm: 80, amb: "mist",   pad: true,
      mel: [5,-1,4,3, 2,-1,3,-1, 4,-1,3,2, 1,-1,0,-1], bass: [0,-1,-1,-1, 3,-1,-1,-1, 4,-1,-1,-1, 3,-1,-1,-1] },
    { name: "风吟",  root: 587.33, scale: PMAJ, bpm: 94, amb: "wind",   pad: false,
      mel: [5,4,3,4, 5,-1,6,5, 4,3,2,3, 4,-1,5,-1],   bass: [0,-1,3,-1, 0,-1,3,-1, 4,-1,3,-1, 0,-1,3,-1] },
    { name: "栖霞",  root: 698.46, scale: PMAJ, bpm: 68, amb: "warm",   pad: true,
      mel: [4,-1,-1,3, 2,-1,1,-1, 2,3,4,-1, 3,-1,-1,-1], bass: [0,-1,-1,-1,-1,-1,3,-1, 4,-1,-1,-1, 3,-1,-1,-1] },
    { name: "新雨",  root: 440.00, scale: PMIN, bpm: 74, amb: "rain",   pad: true,
      mel: [5,-1,4,3, -1,2,3,-1, 4,-1,3,2, 1,-1,0,-1],  bass: [0,-1,-1,-1, 3,-1,-1,-1, 4,-1,-1,-1, 3,-1,-1,-1] },
    { name: "映雪",  root: 659.25, scale: PMAJ, bpm: 66, amb: "snow",   pad: true,
      mel: [5,-1,-1,4, -1,-1,3,-1, 2,-1,-1,3, -1,-1,-1,-1], bass: [0,-1,-1,-1,-1,-1,-1,-1, 4,-1,-1,-1,-1,-1,-1,-1] },
    { name: "星垂",  root: 392.00, scale: PMIN, bpm: 60, amb: "star",   pad: true,
      mel: [5,-1,-1,-1, 4,-1,-1,-1, 3,-1,4,-1, 2,-1,-1,-1], bass: [0,-1,-1,-1,-1,-1,-1,-1, 3,-1,-1,-1,-1,-1,-1,-1] },
    { name: "极光",  root: 739.99, scale: PMAJ, bpm: 88, amb: "aurora", pad: true,
      mel: [5,6,7,6, 5,-1,4,5, 6,7,8,7, 6,-1,5,-1],   bass: [0,-1,3,-1, 4,-1,3,-1, 0,-1,3,-1, 4,-1,3,-1] }
  ];

  function sceneDef(kind, a, b) {
    if (kind === "title") {
      return { key: "title", kind: "title", mood: 1, root: 523.25, scale: PMAJ, bpm: 72, amb: null, pad: true,
        mel: [5,3,4,-1, 3,2,-1,3, 4,2,3,-1, 2,1,0,-1], bass: [0,-1,-1,-1, 3,-1,-1,-1, 4,-1,-1,-1, 3,-1,-1,-1], stepDur: 30 / 72 };
    }
    if (kind === "home") {
      return { key: "home", kind: "home", mood: 1, root: 523.25, scale: PMAJ, bpm: 64, amb: "warm", pad: true,
        mel: [4,-1,3,2, -1,1,2,-1, 3,-1,4,3, 2,-1,0,-1], bass: [0,-1,-1,-1,-1,-1,3,-1, 4,-1,-1,-1, 3,-1,-1,-1], stepDur: 30 / 64 };
    }
    if (kind === "ending") {
      return { key: "ending", kind: "ending", mood: 2, root: 523.25, scale: PMAJ, bpm: 76, amb: "aurora", pad: true,
        mel: [5,4,3,4, 5,6,5,-1, 7,6,5,4, 3,4,5,-1], bass: [0,-1,3,-1, 4,-1,3,-1, 0,-1,3,-1, 4,-1,3,-1], stepDur: 30 / 76, sparkle: true };
    }
    if (kind === "island") {
      var i = Math.max(0, Math.min(6, a | 0));
      var src = ISLANDS[i];
      var mood = Math.max(0, Math.min(2, b == null ? 1 : b | 0));
      var def = { key: "island" + i, kind: "island", id: i, mood: mood, root: src.root, scale: src.scale, bpm: src.bpm, amb: src.amb, pad: src.pad, mel: src.mel, bass: src.bass, stepDur: 30 / src.bpm };
      return def;
    }
    return null;
  }

  /* ---------- 氛围层（噪声 + 滤波 + 慢呼吸） ---------- */
  function stopAmb() {
    (S.ambNodes || []).forEach(function (n) { try { n.stop && n.stop(); n.disconnect && n.disconnect(); } catch (e) { /* ignore */ } });
    S.ambNodes = [];
  }
  function startAmb(def) {
    stopAmb();
    if (!def || !def.amb || !noiseBuf) return;
    var t = ctx.currentTime;
    var cfg = {
      mist:   { type: "lowpass",  f: 520,  q: 0.7, g: 0.05,  lfo: 0.09, depth: 0.025 },
      wind:   { type: "bandpass", f: 680,  q: 0.9, g: 0.075, lfo: 0.16, depth: 0.04 },
      warm:   { type: "lowpass",  f: 320,  q: 0.6, g: 0.04,  lfo: 0.07, depth: 0.015 },
      rain:   { type: "highpass", f: 1700, q: 0.5, g: 0.055, lfo: 0.11, depth: 0.012 },
      snow:   { type: "highpass", f: 3200, q: 0.4, g: 0.022, lfo: 0.06, depth: 0.008 },
      star:   { type: "lowpass",  f: 1100, q: 0.5, g: 0.018, lfo: 0.05, depth: 0.006 },
      aurora: { type: "bandpass", f: 4200, q: 0.7, g: 0.03,  lfo: 0.08, depth: 0.014 }
    }[def.amb];
    if (!cfg) return;
    try {
      var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var flt = ctx.createBiquadFilter(); flt.type = cfg.type; flt.frequency.value = cfg.f; flt.Q.value = cfg.q;
      var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(cfg.g, t + 1.6);
      src.connect(flt); flt.connect(g); g.connect(musicBus);
      // 慢呼吸 LFO：mod 增益在 ±depth 间摆动
      var lfo = ctx.createOscillator(); lfo.frequency.value = cfg.lfo;
      var lfoG = ctx.createGain(); lfoG.gain.value = Math.min(cfg.g * 0.9, cfg.depth);
      lfo.connect(lfoG); lfoG.connect(g.gain);
      src.start(t); lfo.start(t);
      S.ambNodes.push(src, lfo, flt, g, lfoG);
    } catch (e) { /* ignore */ }
  }

  /* ---------- 调度 ---------- */
  function scaleFreq(def, deg) {
    var sc = def.scale;
    var d = Math.max(0, Math.min(sc.length - 1, deg));
    return harm(def.root, sc[d]);
  }
  function scheduleStep(step, t, def) {
    var m = MOODS[def.mood != null ? def.mood : 1];
    var ctxDef = def;
    var deg = ctxDef.mel[step % ctxDef.mel.length];
    var vel = 0.17;
    if (def.kind === "ending") vel = 0.2;
    if (deg >= 0) {
      if (Math.random() >= m.skip) {
        var f = scaleFreq(def, deg);
        pluck(f, t, rnd(0.9, 1.3), vel * rnd(0.85, 1.1));
        // 八音盒小装饰音（偶尔，上一级音）
        if (deg + 1 < def.scale.length && Math.random() < 0.1) {
          pluck(scaleFreq(def, deg + 1), t + def.stepDur * 0.5, 0.5, vel * 0.45);
        }
        // 晴（已送花露）或结局：三度和声
        if ((def.mood === 2 || def.kind === "ending") && deg + 2 < def.scale.length && step % 4 === 2) {
          pluck(scaleFreq(def, deg + 2), t + 0.02, 0.8, vel * 0.45);
        }
      }
    }
    // 低音（每步）
    var b = ctxDef.bass[step % ctxDef.bass.length];
    if (b >= 0 && Math.random() >= m.skip * 0.4) {
      var bf = harm(def.root * 0.5, def.scale[Math.max(0, Math.min(def.scale.length - 1, b))]);
      tone(bf, t, rnd(1.4, 1.9), 0.11, { type: "triangle", dest: musicBus, wet: true, attack: 0.01 });
    }
    // 垫音（每 16 步 / 小节）
    if (def.pad && step % 16 === 0) {
      var dur = def.stepDur * 16 * 1.05;
      pad(def.root * 0.5, t, dur, 0.045);
      pad(def.root * 0.75, t, dur, 0.03);
    }
    // 星屑 / 晴之铃
    if ((def.mood === 2 || def.sparkle) && step % 2 === 0 && Math.random() < 0.2) {
      bell(scaleFreq(def, 5 + Math.floor(Math.random() * 4)), t + rnd(0, def.stepDur), 1.4, 0.05);
    }
    // 氛围点缀
    var amb = def.amb;
    if (amb === "rain" && Math.random() < 0.14) {
      tone(rnd(1500, 2400), t + rnd(0, def.stepDur), 0.09, 0.035, { type: "sine", dest: musicBus, slideTo: rnd(900, 1300) });
    } else if ((amb === "star" || amb === "snow") && Math.random() < 0.06) {
      bell(rnd(1400, 2400), t + rnd(0, def.stepDur), 1.8, 0.03);
    } else if (amb === "aurora" && Math.random() < 0.08) {
      tone(rnd(900, 1500), t, 1.2, 0.03, { type: "sine", dest: musicBus, wet: true, slideTo: rnd(1500, 2200), attack: 0.2 });
    }
  }

  function tick() {
    if (!ctx || ctx.state !== "running") return;
    if (!S.def || !settings.music) return;
    var t = ctx.currentTime;
    if (S.nextTime < t - 0.4) S.nextTime = t + 0.06;
    var guard = 0;
    while (S.nextTime < t + 0.3 && guard < 12) {
      scheduleStep(S.step, S.nextTime, S.def);
      S.step = (S.step + 1) % S.def.mel.length;
      S.nextTime += S.def.stepDur;
      guard++;
    }
  }

  function startLoop() {
    if (S.timer) return;
    S.timer = setInterval(tick, 55);
  }

  function applyWant() {
    if (!ctx) return;
    if (want.scene === "off") {
      S.def = null; stopAmb();
      musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      return;
    }
    var def = sceneDef(want.scene, want.a, want.b);
    if (!def) return;
    if (S.def && S.def.key === def.key) {
      if (S.def.mood !== def.mood) { S.def.mood = def.mood; applyMood(); }
      return;
    }
    S.def = def;
    S.step = 0;
    S.nextTime = ctx.currentTime + 0.12;
    startAmb(def);
    applyMood();
  }

  /* ---------- 对外：BGM 场景 ---------- */
  function bgm(scene, a, b) {
    if (!scene) scene = "off";
    want = { scene: scene, a: a, b: b };
    want.key = scene + ":" + (a == null ? "" : a) + ":" + (b == null ? "" : b);
    if (ctx && ctx.state === "running") applyWant();
  }

  /* ---------- 音效（SFX） ---------- */
  function sfxTone(freq, delay, dur, vel, opts) {
    opts = opts || {};
    opts.dest = sfxBus;
    return tone(freq, now() + (delay || 0), dur, vel, opts);
  }
  function sfxNoise(delay, dur, vel, ftype, f1, f2, q) {
    if (!noiseBuf) return;
    try {
      var t = now() + (delay || 0);
      var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var flt = ctx.createBiquadFilter(); flt.type = ftype || "bandpass"; flt.Q.value = q || 0.8;
      flt.frequency.setValueAtTime(f1 || 1200, t);
      if (f2) flt.frequency.exponentialRampToValueAtTime(f2, t + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vel), t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt); flt.connect(g); g.connect(sfxBus);
      src.start(t, Math.random()); src.stop(t + dur + 0.05);
    } catch (e) { /* ignore */ }
  }
  function sfx(name) {
    if (!ctx || !settings.sfx || ctx.state !== "running") return;
    try {
      switch (name) {
        case "click":
          sfxTone(880, 0, 0.07, 0.16, { type: "sine", slideTo: 660 }); break;
        case "pop":
        case "dialog":
          sfxTone(520, 0, 0.09, 0.18, { type: "sine", slideTo: 820 }); break;
        case "page":
          sfxNoise(0, 0.2, 0.16, "bandpass", 1400, 3200, 0.7); break;
        case "plant":
          sfxTone(140, 0, 0.14, 0.3, { type: "sine", slideTo: 70 });
          sfxNoise(0, 0.08, 0.12, "lowpass", 500, null, 0.5); break;
        case "water":
          for (var i = 0; i < 4; i++) sfxTone(rnd(1100, 1700), i * 0.07, 0.12, 0.12, { type: "sine", slideTo: rnd(600, 800) });
          sfxNoise(0, 0.35, 0.07, "bandpass", 2500, 1800, 0.8); break;
        case "harvest":
          sfxTone(784, 0, 0.5, 0.14, { type: "sine", wet: false });
          sfxTone(988, 0.07, 0.5, 0.14, { type: "sine" });
          sfxTone(1175, 0.14, 0.7, 0.16, { type: "sine" });
          sfxTone(1568, 0.22, 0.6, 0.12, { type: "triangle" });
          sfxTone(1319, 0.34, 0.12, 0.1, { type: "square" });
          sfxTone(1760, 0.42, 0.18, 0.1, { type: "square" }); break;
        case "diary":
          sfxNoise(0, 0.14, 0.08, "bandpass", 3200, 2200, 0.6);
          sfxTone(1047, 0.12, 0.4, 0.1, { type: "sine" }); break;
        case "spell0": // 唤晴：上行亮铃
          [523, 659, 784, 1047].forEach(function (f, i) { sfxTone(f, i * 0.08, 0.9, 0.15, { type: "sine" }); });
          sfxTone(1568, 0.32, 0.8, 0.08, { type: "triangle" }); break;
        case "spell1": // 御风：掠过
          sfxNoise(0, 0.55, 0.2, "bandpass", 500, 1800, 1.2);
          sfxTone(392, 0.05, 0.5, 0.07, { type: "sine", slideTo: 587 }); break;
        case "spell2": // 暖霞：柔滑
          sfxTone(392, 0, 0.6, 0.14, { type: "sine", slideTo: 523, attack: 0.08 });
          sfxTone(494, 0.12, 0.7, 0.1, { type: "sine", attack: 0.1 });
          sfxTone(659, 0.24, 0.8, 0.08, { type: "triangle", attack: 0.12 }); break;
        case "spell3": // 唤雨
          sfxNoise(0, 0.7, 0.16, "highpass", 1600, null, 0.5);
          for (var j = 0; j < 5; j++) sfxTone(rnd(1300, 2200), 0.08 + j * 0.09, 0.1, 0.07, { type: "sine", slideTo: 900 }); break;
        case "spell4": // 护寒：冰晶
          [1760, 2217, 2637, 2093].forEach(function (f, i) { sfxTone(f, i * 0.05, 0.5, 0.1, { type: "sine" }); });
          sfxNoise(0, 0.3, 0.06, "highpass", 5000, null, 0.5); break;
        case "spell5": // 唤月：钟磬
          sfxTone(440, 0, 1.5, 0.16, { type: "sine" });
          sfxTone(440 * 2.76, 0, 0.9, 0.05, { type: "sine" });
          sfxTone(220, 0.02, 1.6, 0.08, { type: "triangle" }); break;
        case "spell6": // 极光：闪烁琶音
          for (var k = 0; k < 8; k++) sfxTone(660 * Math.pow(2, [0, 4, 7, 12, 16, 19, 24, 28][k] / 12), k * 0.055, 0.5, 0.09, { type: "sine", detune: (k % 2 ? 8 : -8) }); break;
        case "brew":
          for (var b = 0; b < 14; b++) {
            var tt = 0.12 + b * 0.19 + rnd(-0.03, 0.03);
            sfxTone(rnd(150, 300), tt, 0.13, rnd(0.05, 0.11), { type: "sine", slideTo: rnd(320, 520) });
          }
          sfxNoise(0, 2.8, 0.025, "lowpass", 380, null, 0.6); break;
        case "bubble": // 点坩埚：一小串咕嘟咕嘟
          for (var bb = 0; bb < 7; bb++) {
            sfxTone(rnd(220, 430), bb * 0.11 + rnd(-0.02, 0.02), 0.13, rnd(0.06, 0.12), { type: "sine", slideTo: rnd(460, 720) });
          }
          sfxNoise(0, 0.85, 0.03, "lowpass", 420, null, 0.6); break;
        case "ding":
          sfxTone(1319, 0, 1.0, 0.15, { type: "sine" });
          sfxTone(1976, 0.02, 0.8, 0.07, { type: "sine" }); break;
        case "gift":
          [523, 659, 784, 1047, 1319].forEach(function (f, i) { sfxTone(f, i * 0.07, 1.1, 0.13, { type: "sine" }); });
          sfxTone(262, 0, 1.4, 0.07, { type: "triangle", attack: 0.15 }); break;
        case "wake":
          sfxTone(587, 0, 0.7, 0.12, { type: "sine" });
          sfxTone(880, 0.1, 0.9, 0.12, { type: "sine" }); break;
        case "wipe":
          sfxNoise(0, 0.6, 0.14, "bandpass", 380, 900, 0.8); break;
        case "coin":
          sfxTone(1319, 0, 0.1, 0.12, { type: "square" });
          sfxTone(1760, 0.07, 0.18, 0.1, { type: "square" }); break;
        default: break;
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------- 开关 / 音量 UI ---------- */
  function syncToggles() {
    var nodes = document.querySelectorAll("[data-audio-toggle]");
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute("data-audio-toggle");
      var on = k === "music" ? settings.music : settings.sfx;
      nodes[i].classList.toggle("off", !on);
      nodes[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    var m = document.querySelector('[data-audio-vol="music"]'), s = document.querySelector('[data-audio-vol="sfx"]');
    if (m) { m.value = Math.round(settings.musicVol * 100); var mv = document.getElementById("ap-val-music"); if (mv) mv.textContent = m.value; }
    if (s) { s.value = Math.round(settings.sfxVol * 100); var sv = document.getElementById("ap-val-sfx"); if (sv) sv.textContent = s.value; }
  }
  function toggle(kind) {
    if (kind !== "music" && kind !== "sfx") return;
    settings[kind] = !settings[kind];
    saveSettings();
    if (ctx) applyVolumes(false);
    syncToggles();
  }
  function setVolume(kind, v) {
    if (kind !== "music" && kind !== "sfx") return;
    var val = clamp01(v);
    if (kind === "music") settings.musicVol = val; else settings.sfxVol = val;
    saveSettings();
    if (ctx) applyVolumes(false);
    syncToggles();
  }
  function ensurePanel() {
    var p = document.getElementById("audio-panel");
    if (p) return p;
    var host = document.getElementById("stage") || document.body;
    p = document.createElement("div");
    p.id = "audio-panel";
    p.className = "audio-panel paper-cut hidden";
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", "音量调节");
    p.innerHTML =
      '<div class="tape"></div>' +
      '<div class="ap-title">声音</div>' +
      '<div class="ap-row"><label for="ap-vol-music">音乐</label><input id="ap-vol-music" type="range" min="0" max="100" step="1" value="' + Math.round(settings.musicVol * 100) + '" data-audio-vol="music" aria-label="音乐音量"><span class="ap-val" id="ap-val-music">' + Math.round(settings.musicVol * 100) + "</span></div>" +
      '<div class="ap-row"><label for="ap-vol-sfx">音效</label><input id="ap-vol-sfx" type="range" min="0" max="100" step="1" value="' + Math.round(settings.sfxVol * 100) + '" data-audio-vol="sfx" aria-label="音效音量"><span class="ap-val" id="ap-val-sfx">' + Math.round(settings.sfxVol * 100) + "</span></div>" +
      '<div class="ap-tip">♪ 音乐 / ✦ 音效 可静音；点击别处收起</div>';
    host.appendChild(p);
    return p;
  }
  function togglePanel(force) {
    var p = ensurePanel();
    var show = force != null ? force : p.classList.contains("hidden");
    p.classList.toggle("hidden", !show);
    if (show) syncToggles();
  }

  /* ---------- 解锁 / 事件 ---------- */
  function unlock() {
    if (!ensureCtx()) return;
    if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) { /* ignore */ } }
    startLoop();
    if (ctx.state === "running") applyWant();
    else setTimeout(function () { if (ctx && ctx.state === "running") applyWant(); }, 120);
    syncToggles();
  }
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("keydown", unlock, true);
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var b = t.closest("[data-audio-toggle]");
    if (b) { toggle(b.getAttribute("data-audio-toggle")); return; }
    var pb = t.closest("[data-audio-panel]");
    if (pb) { togglePanel(); return; }
    var panel = document.getElementById("audio-panel");
    if (panel && !panel.classList.contains("hidden") && !t.closest("#audio-panel")) togglePanel(false);
  });
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var k = t.getAttribute("data-audio-vol");
    if (k) {
      setVolume(k, Number(t.value) / 100);
      var lab = document.getElementById("ap-val-" + k);
      if (lab) lab.textContent = t.value;
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      var panel = document.getElementById("audio-panel");
      if (panel && !panel.classList.contains("hidden")) togglePanel(false);
    }
  });
  document.addEventListener("visibilitychange", function () {
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(document.hidden ? 0.3 : 0.9, ctx.currentTime, 0.2);
  });

  loadSettings();

  window.CBWAudio = {
    bgm: bgm,
    sfx: sfx,
    toggle: toggle,
    duck: duck,
    setVolume: setVolume,
    togglePanel: togglePanel,
    syncToggles: syncToggles,
    init: unlock,
    state: function () { return { ready: !!ctx, running: !!(ctx && ctx.state === "running"), scene: S.def ? S.def.key : null, mood: S.def ? S.def.mood : null, want: want.scene, settings: { music: settings.music, sfx: settings.sfx, musicVol: settings.musicVol, sfxVol: settings.sfxVol } }; }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncToggles);
  else syncToggles();
})();

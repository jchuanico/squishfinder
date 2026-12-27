/* Squish Pickleball: doubles pickleball where you team up with your favourite squish against two random squishes.
   Canvas 2D with its own behind-the-baseline 3D projection. The ball has gravity, air drag, spin (Magnus lift/dip),
   spin-aware bounces and a real net (net cords too). Real doubles rules: diagonal serve past the kitchen line,
   two-bounce rule, no volleys from the kitchen, side-out scoring with server 1/2 (game starts 0-0-2), win by 2.
   9 themed courts, WebAudio music, sound effects and ambience (no files).
   Uses window.SQUISHES (data.js) and window.squishSVG (squish-art.js). World units are feet: x across (-10..10),
   y along the court (0 = your baseline, 22 = net, 44 = far baseline), z up. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const W = 600, H = 800;
  const G = 32.2, DRAG = 0.0125, MAG = 0.0055, BR = 0.12, E_B = 0.63;
  const NETY = 22, KITCH = 7;
  // court view: a ground-plane projection tuned so the far half stays readable (NEAR_Y = your baseline, FAR side compressed by K)
  const CX = 300, NEAR_Y = 652, S0 = 25, KP = 1.5, BP = 1040;
  // scenery backdrop: a low camera painted behind the court (its own horizon), like a stage set
  const CAM_Y = -25, CAM_H = 8, FOC = 650, HOR = 140;
  const STEP = 1 / 240, PDT = 1 / 120, SWING = 0.3;
  function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v), -3, 3); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function netH(x) { const a = Math.min(1, Math.abs(x) / 11); return 2.833 + 0.167 * a * a; }
  function projCourt(x, y, z) { const u = y / 44, den = Math.max(0.2, 1 + KP * u), s = S0 / den; return { x: CX + x * s, y: NEAR_Y - (BP * u) / den - z * s, s: s, d: u }; }
  function projBack(x, y, z) { const d = Math.max(0.6, y - CAM_Y), s = FOC / d; return { x: CX + x * s, y: HOR + (CAM_H - z) * s, s: s, d: 2 }; }
  let proj = projCourt;
  function boost(u) { return 1 + 0.3 * clamp(u, 0, 1.2); }
  function unproj(sx, sy) { const a = (NEAR_Y - sy) / BP, den = 1 - KP * a; if (den < 0.25) return null; const u = a / den, s = S0 / (1 + KP * u); return { x: (sx - CX) / s, y: u * 44 }; }
  // team frame: rx = to the team's right, dep = distance from the team's own baseline toward the net
  function toWorld(team, rx, dep) { return team === 0 ? { x: rx, y: dep } : { x: -rx, y: 44 - dep }; }
  function depOf(team, y) { return team === 0 ? y : 44 - y; }
  function onSide(team, y) { return team === 0 ? y < NETY : y > NETY; }
  function inBounds(p) { return Math.abs(p.x) <= 10 + BR && p.y >= -BR && p.y <= 44 + BR; }

  /* =========================== difficulty =========================== */
  // react: seconds before moving; speed: ft/s; err: shot wobble; aim: target scatter (ft); smart: picks the right shot;
  // out: lets balls that are going out fly past; volley: likes to volley at the net; fwd: how far up it plays (13.8 = kitchen line)
  const DIFF = {
    easy: { time: 0.66, reach: 3.5, opp: { react: 0.42, speed: 8.2, err: 1.05, aim: 3.0, smart: 0.25, out: 0.4, volley: 0.25, fwd: 10.5 },
      pal: { react: 0.16, speed: 11.5, err: 0.42, aim: 1.4, smart: 0.8, out: 0.92, volley: 0.65, fwd: 13.6 } },
    medium: { time: 0.78, reach: 3.2, opp: { react: 0.27, speed: 10.2, err: 0.62, aim: 2.0, smart: 0.6, out: 0.8, volley: 0.55, fwd: 12.8 },
      pal: { react: 0.18, speed: 11.2, err: 0.48, aim: 1.6, smart: 0.75, out: 0.9, volley: 0.6, fwd: 13.5 } },
    hard: { time: 0.9, reach: 3.0, opp: { react: 0.15, speed: 12.2, err: 0.44, aim: 1.15, smart: 0.88, out: 0.96, volley: 0.8, fwd: 13.8 },
      pal: { react: 0.18, speed: 11.4, err: 0.46, aim: 1.5, smart: 0.78, out: 0.9, volley: 0.62, fwd: 13.6 } }
  };
  const REACH_AI = 3.0;

  /* =========================== courts =========================== */
  const COURTS = [
    { id: "beach", name: "Maui's Beach Club", emoji: "🏝️", natives: ["maui", "gordon", "glady", "archie"], card: "linear-gradient(160deg,#ff7eb3,#ffc388 55%,#2a9d8f)",
      court: { apron: "#21667a", inn: "#2a9d8f", kit: "#3fbfa7", line: "#ffffff" }, amb: "waves", music: { bpm: 100, key: 2, prog: 0, lead: "triangle", seed: 11 } },
    { id: "forest", name: "Mushroom Hollow", emoji: "🍄", natives: ["malcolm", "fifi", "hans", "winston"], card: "linear-gradient(160deg,#2b2350,#5b3f8c 50%,#6a994e)",
      court: { apron: "#2f5a37", inn: "#5f8f45", kit: "#86b35a", line: "#fff9e6" }, amb: "crickets", night: 0.35, music: { bpm: 92, key: -3, prog: 1, lead: "sine", seed: 23 } },
    { id: "neon", name: "Neon City Rooftop", emoji: "🌃", natives: ["cam", "reginald", "olma", "danny"], card: "linear-gradient(160deg,#0b0a24,#6b2a7a 55%,#4361ee)",
      court: { apron: "#2b1a6e", inn: "#4361ee", kit: "#3aa6e0", line: "#ffffff" }, pools: [[-9, 10, 22, "rgba(140,170,255,.2)"], [9, 34, 22, "rgba(255,140,220,.18)"]], amb: "city", night: 0.5, music: { bpm: 118, key: 0, prog: 2, lead: "square", seed: 37 } },
    { id: "peaks", name: "Bigfoot Peaks", emoji: "🏔️", natives: ["benny", "hans", "winston", "avery"], card: "linear-gradient(160deg,#7ec8ff,#eaf6ff 55%,#3d7ab8)",
      court: { apron: "#a9c4dc", inn: "#3d7ab8", kit: "#5d9bd3", line: "#ffffff" }, amb: "wind", music: { bpm: 96, key: 5, prog: 0, lead: "sine", seed: 41 } },
    { id: "safari", name: "Sunset Safari", emoji: "🦁", natives: ["leonard", "simon", "danny", "sunny"], card: "linear-gradient(160deg,#f9844a,#f9c74f 55%,#c8553d)",
      court: { apron: "#8a5a44", inn: "#c8553d", kit: "#de7558", line: "#fff4e0" }, amb: "savanna", music: { bpm: 104, key: -5, prog: 1, lead: "triangle", seed: 53 } },
    { id: "sprinkle", name: "Rainbow Sprinkle Park", emoji: "🌈", natives: ["lola", "glady", "olma", "sunny"], card: "linear-gradient(160deg,#ffd6ec,#d9c7ff 55%,#b388eb)",
      court: { apron: "#8093f1", inn: "#b388eb", kit: "#e9a6f2", line: "#ffffff" }, amb: "chimes", music: { bpm: 112, key: 7, prog: 2, lead: "square", seed: 67 } },
    { id: "reef", name: "Coral Reef Dome", emoji: "🐙", natives: ["stacy", "marcella", "archie", "noelani", "gordon"], card: "linear-gradient(160deg,#03396c,#005b96 55%,#00a6a6)",
      court: { apron: "#1a535c", inn: "#00a0a0", kit: "#3cc6bd", line: "#f2fffd" }, amb: "bubbles", night: 0.2, music: { bpm: 88, key: 3, prog: 1, lead: "sine", seed: 71 } },
    { id: "farm", name: "Moo Meadow Farm", emoji: "🐄", natives: ["connor", "claudia", "sunny", "avery", "wendy"], card: "linear-gradient(160deg,#8ecae6,#bde0fe 50%,#95d36b)",
      court: { apron: "#2d6a4f", inn: "#3a86ff", kit: "#6aa8ff", line: "#ffffff" }, amb: "birds", music: { bpm: 108, key: 0, prog: 0, lead: "triangle", seed: 83 } },
    { id: "market", name: "Lantern Night Market", emoji: "🏮", natives: ["danny", "cam", "reginald", "fifi"], card: "linear-gradient(160deg,#140c2b,#7a2e4d 55%,#d1495b)",
      court: { apron: "#00687a", inn: "#d1495b", kit: "#e9864f", line: "#fff6e0" }, pools: [[-8, 12, 22, "rgba(255,170,90,.22)"], [8, 32, 22, "rgba(255,120,120,.18)"]], amb: "market", night: 0.45, music: { bpm: 110, key: -2, prog: 2, lead: "square", seed: 97 } }
  ];

  /* =========================== sound =========================== */
  const Snd = (function () {
    let ac, master, sfxG, musicG, ambG, noiseBuf, timer, step = 0, nextT = 0, playing = false, amb = null, ambTimer = 0, last = {}, song = null;
    let musicOn = load("sf_pickle_music", true), sfxOn = load("sf_pickle_sfx", true);
    function init() {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      if (!ac) {
        ac = new AC();
        master = ac.createGain(); master.gain.value = 0.85; master.connect(ac.destination);
        musicG = ac.createGain(); musicG.gain.value = musicOn ? 0.22 : 0; musicG.connect(master);
        sfxG = ac.createGain(); sfxG.gain.value = sfxOn ? 0.9 : 0; sfxG.connect(master);
        ambG = ac.createGain(); ambG.gain.value = sfxOn ? 1 : 0; ambG.connect(master);
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === "suspended") ac.resume();
      return true;
    }
    const T = () => ac.currentTime;
    function tone(f, t, dur, type, vol, dest, slide) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || sfxG); o.start(t); o.stop(t + dur + 0.02);
    }
    function noise(t, dur, vol, ft, freq, q, dest, attack) {
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noiseBuf; f.type = ft || "bandpass"; f.frequency.value = freq || 1000; f.Q.value = q || 1;
      if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); } else g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest || sfxG); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    }
    const mid = (n) => 440 * Math.pow(2, (n - 69) / 12);
    function gate(k, gap) { const t = T(); if (last[k] && t - last[k] < gap) return false; last[k] = t; return true; }
    /* music: an original loop built per court from a seed (chords + a generated melody) */
    const PROGS = [[[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]], [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]]];
    const SCALE = [0, 2, 4, 5, 7, 9, 11];
    function makeSong(m) {
      const r = rng(m.seed), prog = PROGS[m.prog], mel = [];
      const rhythm = [[1, 0, 1, 1, 0, 1, 1, 0], [1, 1, 0, 1, 1, 0, 1, 0], [1, 0, 1, 0, 1, 1, 1, 0], [1, 0, 0, 1, 1, 0, 1, 1]];
      let deg = 7 + Math.floor(r() * 3);
      for (let bar = 0; bar < 8; bar++) {
        const ch = prog[bar % 4], rh = rhythm[Math.floor(r() * 4)];
        for (let s = 0; s < 8; s++) {
          if (!rh[s] || (bar % 4 === 3 && s > 5)) { mel.push(0); continue; }
          if (s % 4 === 0) { // strong beat: snap to a chord tone near the current note
            const tones = ch.map((c) => c + 12), cur = Math.floor(deg / 7) * 12 + SCALE[deg % 7];
            let bestN = tones[0]; tones.forEach((tn) => { if (Math.abs(tn - cur) < Math.abs(bestN - cur)) bestN = tn; });
            mel.push(60 + bestN); deg = Math.max(4, Math.min(13, SCALE.indexOf(bestN % 12) + Math.floor(bestN / 12) * 7));
          } else { deg = Math.max(4, Math.min(13, deg + pick([-1, -1, 1, 1, 2, -2]) * (r() < 0.8 ? 1 : 0))); mel.push(60 + Math.floor(deg / 7) * 12 + SCALE[deg % 7]); }
        }
      }
      return { m: m, prog: prog, mel: mel };
    }
    function schedule() {
      if (!playing || !song) return;
      const m = song.m, spb = 60 / m.bpm / 2;
      while (nextT < T() + 0.25) {
        const s = step % 64, ch = song.prog[Math.floor(s / 8) % 4], t = nextT, k = m.key;
        if (s % 4 === 0) tone(mid(36 + k + ch[0]), t, spb * 1.8, "triangle", 0.28, musicG);
        if (s % 4 === 3) tone(mid(36 + k + ch[0] + 7), t, spb * 0.8, "triangle", 0.16, musicG);
        if (s % 8 === 0) tone(120, t, 0.12, "sine", 0.22, musicG, 45);
        if (s % 8 === 4) noise(t, 0.09, 0.07, "bandpass", 1800, 0.8, musicG);
        if (s % 2 === 1) noise(t, 0.03, 0.035, "highpass", 7000, 1, musicG);
        if (s % 4 === 2) ch.forEach((c) => tone(mid(60 + k + c), t, spb * 0.9, m.lead === "square" ? "square" : "triangle", m.lead === "square" ? 0.012 : 0.03, musicG));
        const n = song.mel[s]; if (n) tone(mid(n + k + 12), t, spb * 1.5, m.lead, m.lead === "square" ? 0.035 : 0.07, musicG);
        step++; nextT += spb;
      }
    }
    function start(m) { if (!ac) return; song = makeSong(m); step = 0; playing = true; nextT = T() + 0.1; clearInterval(timer); timer = setInterval(schedule, 60); }
    function stop() { playing = false; clearInterval(timer); }
    function duck(sec) { if (!ac || !musicOn) return; const t = T(); musicG.gain.cancelScheduledValues(t); musicG.gain.setValueAtTime(0.06, t); musicG.gain.linearRampToValueAtTime(0.22, t + sec); }
    /* ambience: a looping filtered-noise bed plus little scheduled sounds (birds, crickets, bubbles...) */
    function startAmb(kind) {
      stopAmb(); if (!ac) return;
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      src.buffer = noiseBuf; src.loop = true;
      const cfg = { waves: ["lowpass", 520, 0.7, 0.07, 0.11, 0.05], crickets: ["lowpass", 300, 0.5, 0.02, 0.2, 0.01], city: ["lowpass", 260, 0.5, 0.06, 0.07, 0.015],
        wind: ["bandpass", 420, 0.6, 0.05, 0.09, 0.035], savanna: ["lowpass", 350, 0.5, 0.025, 0.15, 0.01], chimes: ["lowpass", 400, 0.5, 0.012, 0.2, 0.005],
        bubbles: ["lowpass", 240, 0.6, 0.08, 0.13, 0.03], birds: ["lowpass", 380, 0.5, 0.02, 0.17, 0.008], market: ["bandpass", 700, 0.5, 0.045, 0.33, 0.015] }[kind] || ["lowpass", 300, 0.5, 0.02, 0.2, 0.01];
      f.type = cfg[0]; f.frequency.value = cfg[1]; f.Q.value = cfg[2]; g.gain.value = cfg[3];
      lfo.frequency.value = cfg[4]; lg.gain.value = cfg[5]; lfo.connect(lg); lg.connect(g.gain);
      if (kind === "wind") { const lg2 = ac.createGain(); lg2.gain.value = 180; lfo.connect(lg2); lg2.connect(f.frequency); }
      src.connect(f); f.connect(g); g.connect(ambG); src.start(); lfo.start();
      amb = { src: src, lfo: lfo, g: g, kind: kind };
      ambTimer = setInterval(() => ambBits(kind), 400);
    }
    function ambBits(kind) {
      if (!ac || !sfxOn || document.hidden) return;
      const t = T() + Math.random() * 0.3, r = Math.random();
      if (kind === "crickets" && r < 0.55) for (let i = 0; i < 3; i++) tone(4600 + Math.random() * 300, t + i * 0.06, 0.035, "sine", 0.012, ambG);
      if ((kind === "birds" || kind === "forest") && r < 0.2) { const f0 = rnd(2200, 3600); tone(f0, t, 0.09, "sine", 0.02, ambG, f0 * 1.4); tone(f0 * 1.2, t + 0.12, 0.08, "sine", 0.016, ambG, f0 * 0.9); }
      if (kind === "savanna" && r < 0.18) { const f0 = rnd(1500, 2400); for (let i = 0; i < 4; i++) tone(f0 + i * 90, t + i * 0.09, 0.06, "sine", 0.014, ambG); }
      if (kind === "savanna" && r > 0.9) for (let i = 0; i < 5; i++) tone(5200, t + i * 0.05, 0.03, "sine", 0.006, ambG);
      if (kind === "chimes" && r < 0.3) tone(mid(pick([84, 86, 88, 91, 93, 96])), t, 1.2, "sine", 0.018, ambG);
      if (kind === "bubbles" && r < 0.5) { const f0 = rnd(300, 700); tone(f0, t, 0.08, "sine", 0.03, ambG, f0 * 2.4); }
      if (kind === "city" && r < 0.08) noise(t, 2.2, 0.05, "lowpass", 600, 0.7, ambG, 0.9);
      if (kind === "city" && r > 0.97) { tone(523, t, 0.25, "square", 0.008, ambG); tone(415, t + 0.28, 0.3, "square", 0.008, ambG); }
      if (kind === "waves" && r < 0.12) noise(t, 2.6, 0.06, "lowpass", 900, 0.5, ambG, 1.1);
      if (kind === "waves" && r > 0.95) { tone(1900, t, 0.12, "sine", 0.012, ambG, 1500); tone(1800, t + 0.15, 0.14, "sine", 0.01, ambG, 1400); }
      if (kind === "market" && r < 0.15) tone(mid(pick([72, 74, 76, 79, 81])), t, 0.4, "triangle", 0.01, ambG);
      if (kind === "wind" && r < 0.05) tone(mid(pick([88, 91, 95])), t, 1.5, "sine", 0.008, ambG);
    }
    function stopAmb() { clearInterval(ambTimer); if (amb) { try { amb.src.stop(); amb.lfo.stop(); } catch (e) {} amb = null; } }
    const fx = {
      // the "pock" of a paddle on a hollow plastic ball
      pock: function (a) {
        const p = clamp(a.power, 0.2, 1), t = T();
        noise(t, 0.035, 0.45 * p + 0.1, "bandpass", 1500 + p * 700, 2.4);
        tone(1050 + p * 250, t, 0.045, "triangle", 0.22 * p + 0.06, sfxG, 640);
        tone(260, t, 0.05, "sine", 0.12 * p, sfxG, 140);
        if (a.perfect) { [88, 92, 95, 100].forEach((n, k) => tone(mid(n), t + 0.03 + k * 0.04, 0.18, "sine", 0.05)); }
        if (a.smash) { noise(t, 0.18, 0.25, "lowpass", 900, 0.7); tone(90, t, 0.2, "sine", 0.3, sfxG, 40); }
      },
      bounce: function (v) { if (!gate("b", 0.04)) return; const t = T(), a = clamp(v / 30, 0.15, 1); noise(t, 0.03, 0.3 * a, "bandpass", 900, 2); tone(420, t, 0.035, "triangle", 0.12 * a, sfxG, 260); },
      net: function () { const t = T(); noise(t, 0.22, 0.35, "lowpass", 700, 0.8); noise(t, 0.12, 0.15, "bandpass", 2500, 1); },
      cord: function () { const t = T(); tone(880, t, 0.08, "square", 0.06, sfxG, 600); noise(t, 0.1, 0.2, "bandpass", 2000, 2); },
      whoosh: function () { if (!gate("w", 0.08)) return; const t = T(); noise(t, 0.16, 0.12, "bandpass", 1200, 0.9, sfxG, 0.05); },
      squeak: function () { if (!gate("sq", 0.35)) return; const t = T(), f0 = rnd(2300, 3100); tone(f0, t, 0.07, "sine", 0.025, sfxG, f0 * 1.15); },
      hop: function () { const t = T(); tone(300, t, 0.12, "sine", 0.08, sfxG, 700); },
      win: function () { const t = T(); duck(1.6); [72, 76, 79, 84].forEach((n, k) => tone(mid(n), t + k * 0.07, 0.25, "square", 0.06)); tone(mid(88), t + 0.3, 0.4, "triangle", 0.1); },
      lose: function () { const t = T(); duck(1.4); tone(mid(67), t, 0.18, "triangle", 0.14, sfxG, mid(64)); tone(mid(62), t + 0.18, 0.35, "triangle", 0.14, sfxG, mid(57)); },
      fault: function () { const t = T(); tone(330, t, 0.12, "square", 0.05); tone(262, t + 0.13, 0.2, "square", 0.05); },
      cheer: function (n) {
        const t = T(), a = clamp(n, 0.25, 1);
        noise(t, 1.6 + a, 0.16 * a, "bandpass", 1300, 0.45, sfxG, 0.12);
        noise(t + 0.05, 1.2 + a, 0.08 * a, "bandpass", 2600, 0.6, sfxG, 0.2);
        for (let i = 0; i < 6 + 14 * a; i++) noise(t + Math.random() * (1 + a), 0.025, 0.12 * a, "highpass", 2500, 1);
        if (a > 0.6) for (let i = 0; i < 3; i++) tone(rnd(1600, 2400), t + 0.2 + i * 0.25, 0.25, "sine", 0.02, sfxG, rnd(2400, 3200));
      },
      serve: function () { const t = T(); tone(660, t, 0.06, "sine", 0.05); },
      select: function () { const t = T(); tone(880, t, 0.06, "triangle", 0.08); tone(1320, t + 0.05, 0.08, "triangle", 0.06); },
      start: function () { const t = T(); [60, 64, 67, 72, 76, 79].forEach((n, k) => tone(mid(n + 12), t + k * 0.06, 0.2, "square", 0.05)); },
      fanfare: function (won) {
        const t = T(); duck(4);
        const seq = won ? [60, 64, 67, 72, 67, 72, 76, 79] : [67, 64, 60, 62, 59, 55];
        seq.forEach((n, k) => { tone(mid(n + 12), t + k * 0.12, 0.3, "square", 0.06); tone(mid(n), t + k * 0.12, 0.3, "triangle", 0.1); });
        if (won) noise(t + 0.9, 0.8, 0.12, "highpass", 5000);
      },
      tip: function () { tone(1180, T(), 0.08, "sine", 0.05); }
    };
    return {
      init: init, fx: (k, a) => { if (ac && sfxOn && fx[k]) fx[k](a); },
      start: start, stop: stop, startAmb: startAmb, stopAmb: stopAmb,
      setMusic: (on) => { musicOn = on; save("sf_pickle_music", on); if (musicG) musicG.gain.value = on ? 0.22 : 0; },
      setSfx: (on) => { sfxOn = on; save("sf_pickle_sfx", on); if (sfxG) { sfxG.gain.value = on ? 0.9 : 0; ambG.gain.value = on ? 1 : 0; } },
      musicOn: () => musicOn, sfxOn: () => sfxOn,
      suspend: () => { if (ac) ac.suspend(); }, resume: () => { if (ac) ac.resume(); }
    };
  })();

  /* =========================== art =========================== */
  const SQ = (window.SQUISHES || []).slice();
  const byId = {}; SQ.forEach((s) => { byId[s.id] = s; });
  const art = {};
  function artFor(s, mood) {
    const key = s.id + mood; if (art[key]) return art[key];
    const c = document.createElement("canvas"); c.width = c.height = 160; art[key] = c;
    let svg = window.squishSVG ? window.squishSVG(s, mood) : "";
    svg = svg.replace(/<ellipse cx="100" cy="186"[^>]*\/>/, "").replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" ');
    const img = new Image();
    img.onload = () => { c.getContext("2d").drawImage(img, 0, 0, 160, 160); c.ready = true; };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    return c;
  }
  const svgOf = (s, mood) => (window.squishSVG ? window.squishSVG(s, mood || "open") : "");
  function firstName(s) { return s.name.split(" ")[0]; }

  /* =========================== scenery (drawn once per court) =========================== */
  const gy = (Y) => HOR + (CAM_H * FOC) / (Y - CAM_Y);
  function vgrad(ctx, y0, y1, cols) { const g = ctx.createLinearGradient(0, y0, 0, y1); cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c)); return g; }
  function blob(ctx, x, y, rx, ry, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.2832); ctx.fill(); }
  function cloud(ctx, x, y, s, col) { ctx.fillStyle = col; ctx.beginPath(); [[0, 0, 1], [0.9, 0.15, 0.75], [-0.9, 0.2, 0.7], [0.45, -0.45, 0.7], [-0.4, -0.35, 0.6]].forEach((c) => { ctx.moveTo(x + c[0] * s + c[2] * s, y + c[1] * s); ctx.arc(x + c[0] * s, y + c[1] * s, c[2] * s, 0, 6.2832); }); ctx.fill(); }
  function ridge(ctx, base, amp, col, r, n, jag, snow) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-10, base);
    const pts = [];
    for (let i = 0; i <= n; i++) { const x = -10 + (i / n) * (W + 20), y = base - amp * (jag ? (i % 2 ? r() * 0.45 + 0.1 : r() * 0.5 + 0.5) : 0.4 + 0.6 * r()); pts.push([x, y]); }
    if (jag) pts.forEach((p) => ctx.lineTo(p[0], p[1]));
    else { ctx.lineTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; ctx.quadraticCurveTo(a[0] + (b[0] - a[0]) * 0.5, Math.min(a[1], b[1]) - amp * 0.15, b[0], b[1]); } }
    ctx.lineTo(W + 10, base); ctx.closePath(); ctx.fill();
    if (snow && jag) { ctx.fillStyle = snow; pts.forEach((p, i) => { if (i % 2 === 0 && p[1] < base - amp * 0.55) { const h = (base - p[1]) * 0.28; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] - h * 0.9, p[1] + h); ctx.lineTo(p[0] - h * 0.3, p[1] + h * 0.8); ctx.lineTo(p[0], p[1] + h * 1.1); ctx.lineTo(p[0] + h * 0.35, p[1] + h * 0.8); ctx.lineTo(p[0] + h * 0.9, p[1] + h); ctx.closePath(); ctx.fill(); } }); }
  }
  function palm(ctx, X, Y, h, lean, trunk, leaf) {
    const b = proj(X, Y, 0), s = b.s, tx = b.x + lean * h * s * 0.35, ty = b.y - h * s;
    ctx.strokeStyle = trunk; ctx.lineWidth = Math.max(2, 0.9 * s); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.quadraticCurveTo(b.x + lean * h * s * 0.05, b.y - h * s * 0.6, tx, ty); ctx.stroke();
    ctx.fillStyle = leaf;
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i - 3.5) * 0.42 + (i > 3 ? 0.15 : -0.15), L = h * s * (0.42 + (i % 2) * 0.08);
      const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * 0.55 + L * 0.35 * Math.abs(Math.cos(a));
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + Math.cos(a - 0.25) * L * 0.6, ty + Math.sin(a - 0.25) * L * 0.6 - L * 0.12, ex, ey);
      ctx.quadraticCurveTo(tx + Math.cos(a + 0.25) * L * 0.55, ty + Math.sin(a + 0.25) * L * 0.4, tx, ty); ctx.fill();
    }
    blob(ctx, tx, ty + 2, s * 0.5, s * 0.4, trunk);
  }
  function pine(ctx, X, Y, h, col, snow) {
    const b = proj(X, Y, 0), s = b.s, w = h * s * 0.42;
    ctx.fillStyle = "#5a3f2e"; ctx.fillRect(b.x - s * 0.25, b.y - h * s * 0.15, s * 0.5, h * s * 0.15);
    for (let k = 0; k < 3; k++) {
      const yb = b.y - h * s * (0.1 + k * 0.27), yt = yb - h * s * 0.42, ww = w * (1 - k * 0.24);
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(b.x - ww, yb); ctx.lineTo(b.x, yt); ctx.lineTo(b.x + ww, yb); ctx.closePath(); ctx.fill();
      if (snow) { ctx.fillStyle = snow; ctx.beginPath(); ctx.moveTo(b.x - ww * 0.45, yt + (yb - yt) * 0.45); ctx.lineTo(b.x, yt); ctx.lineTo(b.x + ww * 0.45, yt + (yb - yt) * 0.45); ctx.quadraticCurveTo(b.x, yt + (yb - yt) * 0.6, b.x - ww * 0.45, yt + (yb - yt) * 0.45); ctx.fill(); }
    }
  }
  function roundTree(ctx, X, Y, h, col, col2) {
    const b = proj(X, Y, 0), s = b.s;
    ctx.fillStyle = "#4a3326"; ctx.fillRect(b.x - s * 0.3, b.y - h * s * 0.45, s * 0.6, h * s * 0.45);
    [[0, -0.7, 0.36], [-0.25, -0.55, 0.28], [0.27, -0.56, 0.3], [0, -0.92, 0.26]].forEach((c, i) => blob(ctx, b.x + c[0] * h * s, b.y + c[1] * h * s, c[2] * h * s, c[2] * h * s * 0.92, i === 3 ? col2 : col));
  }
  function mushroom(ctx, X, Y, h, cap, glow) {
    const b = proj(X, Y, 0), s = b.s, hs = h * s;
    if (glow) { const g = ctx.createRadialGradient(b.x, b.y - hs * 0.8, 1, b.x, b.y - hs * 0.8, hs * 1.1); g.addColorStop(0, glow); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(b.x - hs * 1.2, b.y - hs * 2, hs * 2.4, hs * 2.2); }
    ctx.fillStyle = "#f6ead2"; ctx.beginPath(); ctx.moveTo(b.x - hs * 0.13, b.y); ctx.quadraticCurveTo(b.x - hs * 0.2, b.y - hs * 0.5, b.x - hs * 0.11, b.y - hs * 0.78); ctx.lineTo(b.x + hs * 0.11, b.y - hs * 0.78); ctx.quadraticCurveTo(b.x + hs * 0.2, b.y - hs * 0.5, b.x + hs * 0.13, b.y); ctx.fill();
    ctx.fillStyle = cap; ctx.beginPath(); ctx.ellipse(b.x, b.y - hs * 0.75, hs * 0.5, hs * 0.36, 0, Math.PI, 0); ctx.quadraticCurveTo(b.x, b.y - hs * 0.66, b.x - hs * 0.5, b.y - hs * 0.75); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.9)"; [[-0.25, -0.88, 0.07], [0.05, -0.98, 0.08], [0.28, -0.85, 0.06], [-0.05, -0.82, 0.05]].forEach((c) => blob(ctx, b.x + c[0] * hs, b.y + c[1] * hs, c[2] * hs, c[2] * hs * 0.8, ctx.fillStyle));
  }
  function acacia(ctx, X, Y, h, col) {
    const b = proj(X, Y, 0), s = b.s, hs = h * s;
    ctx.strokeStyle = col; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1.5, s * 0.5);
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y - hs * 0.5); ctx.lineTo(b.x - hs * 0.3, b.y - hs * 0.85); ctx.moveTo(b.x, b.y - hs * 0.5); ctx.lineTo(b.x + hs * 0.32, b.y - hs * 0.86); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(b.x, b.y - hs * 0.9, hs * 0.75, hs * 0.13, 0, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.ellipse(b.x + hs * 0.15, b.y - hs * 1.0, hs * 0.5, hs * 0.1, 0, 0, 6.2832); ctx.fill();
  }
  function building(ctx, x, base, w, h, col, win, r, lit) {
    ctx.fillStyle = col; ctx.fillRect(x, base - h, w, h);
    const cw = 7, chh = 9;
    for (let yy = base - h + 6; yy < base - 8; yy += chh + 4) for (let xx = x + 4; xx < x + w - cw - 2; xx += cw + 4) {
      if (r() < lit) { ctx.fillStyle = win[Math.floor(r() * win.length)]; ctx.fillRect(xx, yy, cw, chh); }
    }
  }
  function fence(ctx, Y, x0, x1, hFt, col, post) {
    const a = proj(x0, Y, 0), b = proj(x1, Y, 0), top = proj(0, Y, hFt).y, bot = a.y;
    ctx.strokeStyle = col; ctx.lineWidth = 0.7; ctx.beginPath();
    const step = (b.x - a.x) / 70;
    for (let x = a.x - (bot - top); x < b.x; x += step) { ctx.moveTo(Math.max(a.x, x), top + Math.max(0, a.x - x)); ctx.lineTo(Math.min(b.x, x + (bot - top)), bot - Math.max(0, x + (bot - top) - b.x)); }
    for (let x = a.x; x < b.x + (bot - top); x += step) { ctx.moveTo(Math.min(b.x, x), top + Math.max(0, x - b.x)); ctx.lineTo(Math.max(a.x, x - (bot - top)), bot - Math.max(0, a.x - (x - (bot - top)))); }
    ctx.stroke();
    ctx.fillStyle = post; for (let i = 0; i <= 6; i++) { const x = a.x + ((b.x - a.x) * i) / 6; ctx.fillRect(x - 1.2, top - 2, 2.4, bot - top + 2); }
    ctx.fillRect(a.x, top - 2, b.x - a.x, 2.4);
  }
  function lanternRow(ctx, x0, y0, x1, y1, sag, n, cols, t, swing) {
    ctx.strokeStyle = "rgba(40,20,30,.8)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag * 2, x1, y1); ctx.stroke();
    for (let i = 1; i < n; i++) {
      const u = i / n, x = (1 - u) * (1 - u) * x0 + 2 * u * (1 - u) * ((x0 + x1) / 2) + u * u * x1, y = (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * ((y0 + y1) / 2 + sag * 2) + u * u * y1;
      const r = 6 + (i % 3), sw = swing ? Math.sin(t * 1.6 + i * 1.3) * 2.5 : 0, col = cols[i % cols.length];
      const g = ctx.createRadialGradient(x + sw, y + r + 4, 1, x + sw, y + r + 4, r * 3.5); g.addColorStop(0, col.replace(")", ",.45)").replace("rgb", "rgba")); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(x + sw - r * 4, y - r * 3, r * 8, r * 8);
      ctx.strokeStyle = "rgba(40,20,30,.7)"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sw, y + 4); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x + sw, y + 4 + r, r * 0.8, r, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = "rgba(255,240,200,.55)"; ctx.beginPath(); ctx.ellipse(x + sw - r * 0.2, y + 4 + r * 0.8, r * 0.25, r * 0.5, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = "#3a2030"; ctx.fillRect(x + sw - r * 0.4, y + 3, r * 0.8, 2); ctx.fillRect(x + sw - r * 0.4, y + 4 + r * 2 - 1, r * 0.8, 2);
    }
  }
  function stringLights(ctx, x0, y0, x1, y1, sag, n, t) {
    ctx.strokeStyle = "rgba(20,10,30,.7)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag * 2, x1, y1); ctx.stroke();
    for (let i = 1; i < n; i++) {
      const u = i / n, x = (1 - u) * (1 - u) * x0 + 2 * u * (1 - u) * ((x0 + x1) / 2) + u * u * x1, y = (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * ((y0 + y1) / 2 + sag * 2) + u * u * y1;
      const on = 0.6 + 0.4 * Math.sin(t * 3 + i * 2.1);
      ctx.fillStyle = "rgba(255,220,140," + (0.25 * on) + ")"; ctx.beginPath(); ctx.arc(x, y + 3, 7, 0, 6.2832); ctx.fill();
      ctx.fillStyle = "rgba(255,236,170," + (0.6 + 0.4 * on) + ")"; ctx.beginPath(); ctx.arc(x, y + 3, 2.2, 0, 6.2832); ctx.fill();
    }
  }
  function quad(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => { const q = proj(p[0], p[1], p[2] || 0); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); }
  function courtLine(ctx, x0, y0, x1, y1, w) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = (-dy / L) * w / 2, ny = (dx / L) * w / 2;
    quad(ctx, [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]); ctx.fill();
  }
  function drawCourtSurface(ctx, C, r) {
    const c = C.court;
    ctx.fillStyle = "rgba(0,0,0,.22)"; quad(ctx, [[-15.6, -9], [15.6, -9], [15.6, 53.6], [-15.6, 53.6]]); ctx.fill();
    ctx.fillStyle = c.apron; quad(ctx, [[-15, -9], [15, -9], [15, 53], [-15, 53]]); ctx.fill();
    ctx.fillStyle = c.inn; quad(ctx, [[-10, 0], [10, 0], [10, 44], [-10, 44]]); ctx.fill();
    ctx.fillStyle = c.kit; quad(ctx, [[-10, 15], [10, 15], [10, 29], [-10, 29]]); ctx.fill();
    // fine texture so the court doesn't look like flat plastic
    for (let i = 0; i < 1600; i++) { const x = rnd(-15, 15), y = rnd(-6, 53), q = proj(x, y, 0); ctx.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.06)"; ctx.fillRect(q.x, q.y, Math.max(0.6, q.s * 0.07), Math.max(0.6, q.s * 0.05)); }
    ctx.fillStyle = c.line; const lw = 0.2;
    [[-10, 0, -10, 44], [10, 0, 10, 44], [-10, 0, 10, 0], [-10, 44, 10, 44], [-10, 15, 10, 15], [-10, 29, 10, 29], [0, 0, 0, 15], [0, 29, 0, 44]].forEach((l) => courtLine(ctx, l[0], l[1], l[2], l[3], lw));
    // depth haze on the far half
    const hz = ctx.createLinearGradient(0, proj(0, 53, 0).y, 0, proj(0, 22, 0).y); hz.addColorStop(0, "rgba(255,255,255,.12)"); hz.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hz; quad(ctx, [[-15, 22], [15, 22], [15, 53], [-15, 53]]); ctx.fill();
  }
  function lightPool(ctx, X, Y, rad, col) { const q = proj(X, Y, 0), g = ctx.createRadialGradient(q.x, q.y, 2, q.x, q.y, rad * q.s); g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = g; ctx.fillRect(q.x - rad * q.s, q.y - rad * q.s, rad * q.s * 2, rad * q.s * 2); }

  const SCENES = {
    beach: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#4b3f8f", "#c2589a", "#ff8f8f", "#ffc68a"]); ctx.fillRect(0, 0, W, HOR + 4);
      const sg = ctx.createRadialGradient(300, HOR - 4, 6, 300, HOR - 4, 120); sg.addColorStop(0, "rgba(255,240,180,.95)"); sg.addColorStop(0.25, "rgba(255,200,120,.6)"); sg.addColorStop(1, "rgba(255,160,120,0)");
      ctx.fillStyle = sg; ctx.fillRect(160, HOR - 130, 280, 140); blob(ctx, 300, HOR - 2, 34, 34, "#fff1b8");
      for (let i = 0; i < 6; i++) cloud(ctx, r() * W, 20 + r() * 60, 10 + r() * 12, "rgba(255,190,200,.35)");
      ctx.fillStyle = vgrad(ctx, HOR - 2, HOR + 34, ["#5b6fb8", "#3d7fa8", "#2f8aa0"]); ctx.fillRect(0, HOR - 2, W, 36);
      ctx.fillStyle = "rgba(255,230,170,.5)"; for (let i = 0; i < 26; i++) { const y = HOR + 2 + r() * 28, w = 6 + r() * 30 * (1 - Math.abs(r() - 0.5)); ctx.fillRect(300 - w * (2 + r() * 2) + r() * 40, y, w, 1.2); }
      ctx.fillStyle = vgrad(ctx, HOR + 32, H, ["#f6dcaa", "#efc88c", "#e2b06e"]); ctx.fillRect(0, HOR + 32, W, H - HOR - 32);
      ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.fillRect(0, HOR + 32, W, 2);
      [[-34, 66, 18, -0.4], [-48, 92, 22, 0.3], [36, 70, 17, 0.5], [52, 100, 24, -0.3], [-24, 58, 13, 0.2], [26, 60, 14, -0.5], [-60, 75, 20, 0.4], [64, 82, 21, 0.2]].forEach((p) => palm(ctx, p[0], p[1], p[2], p[3], "#6b4a3a", "#2f7d5b"));
      // beach umbrellas
      [[-24, 40, "#ff6b8b"], [24, 47, "#ffd166"]].forEach((u) => { const b = proj(u[0], u[1], 0), t = proj(u[0], u[1], 7); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.fillStyle = u[2]; ctx.beginPath(); ctx.ellipse(t.x, t.y, 4 * t.s, 1.6 * t.s, 0, Math.PI, 0); ctx.fill(); });
    },
    forest: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#1f1840", "#45327a", "#9a5fa8", "#f2a3b8"]); ctx.fillRect(0, 0, W, HOR + 4);
      for (let i = 0; i < 40; i++) blob(ctx, r() * W, r() * 70, 0.8, 0.8, "rgba(255,255,255," + (0.3 + r() * 0.5) + ")");
      blob(ctx, 470, 46, 18, 18, "#fff3d6"); blob(ctx, 478, 42, 16, 16, "#45327a");
      ridge(ctx, HOR + 6, 40, "#3c2f63", r, 9, false);
      ctx.fillStyle = vgrad(ctx, HOR, H, ["#36543f", "#2f5038", "#28452f"]); ctx.fillRect(0, HOR, W, H - HOR);
      for (let i = 0; i < 26; i++) roundTree(ctx, rnd(-70, 70), rnd(64, 110), rnd(18, 28), "#26402f", "#2d4d37");
      for (let i = 0; i < 16; i++) { const X = (r() < 0.5 ? -1 : 1) * rnd(17, 40), Y = rnd(46, 62); roundTree(ctx, X, Y, rnd(14, 20), "#2f5a3b", "#3a6b46"); }
      [[-22, 46, 9, "#e63946"], [23, 50, 11, "#f08a24"], [-30, 58, 13, "#c9184a"], [31, 60, 8, "#e63946"], [-17, 52, 5, "#ff8fab"], [18, 44, 5, "#ffb703"]].forEach((m) => mushroom(ctx, m[0], m[1], m[2], m[3], "rgba(255,170,200,.35)"));
    },
    neon: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#07061c", "#1d1048", "#4b1f6b", "#8a3a7c"]); ctx.fillRect(0, 0, W, HOR + 4);
      for (let i = 0; i < 50; i++) blob(ctx, r() * W, r() * 80, 0.7, 0.7, "rgba(255,255,255," + (0.2 + r() * 0.5) + ")");
      let x = -10; while (x < W + 10) { const w = 24 + r() * 40, h = 30 + r() * 90; building(ctx, x, HOR + 26, w, h, "#1a1338", ["#ffd98a", "#8af0ff", "#ff9ad5"], r, 0.35); x += w + 2; }
      x = -20; while (x < W + 10) { const w = 30 + r() * 50, h = 20 + r() * 60; building(ctx, x, HOR + 40, w, h, "#130e2b", ["#ffe6a8", "#a8f6ff"], r, 0.25); x += w + 3; }
      ctx.fillStyle = vgrad(ctx, HOR + 38, H, ["#2b2742", "#221f36", "#1a1829"]); ctx.fillRect(0, HOR + 38, W, H - HOR - 38);
      ctx.fillStyle = "#3a3556"; ctx.fillRect(0, HOR + 38, W, 4);
      fence(ctx, 54, -15, 15, 10, "rgba(180,190,230,.35)", "rgba(120,120,160,.9)");
      // water towers
      [[-40, 70], [44, 76]].forEach((t) => { const b = proj(t[0], t[1], 0), s = b.s; ctx.fillStyle = "#2a2147"; ctx.fillRect(b.x - 3 * s, b.y - 14 * s, 6 * s, 7 * s); ctx.beginPath(); ctx.moveTo(b.x - 3.4 * s, b.y - 14 * s); ctx.lineTo(b.x, b.y - 17 * s); ctx.lineTo(b.x + 3.4 * s, b.y - 14 * s); ctx.fill(); ctx.strokeStyle = "#2a2147"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(b.x - 2.5 * s, b.y); ctx.lineTo(b.x - 2 * s, b.y - 7 * s); ctx.moveTo(b.x + 2.5 * s, b.y); ctx.lineTo(b.x + 2 * s, b.y - 7 * s); ctx.stroke(); });
    },
    peaks: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#5fb2f0", "#9fd5ff", "#dff1ff"]); ctx.fillRect(0, 0, W, HOR + 4);
      for (let i = 0; i < 5; i++) cloud(ctx, r() * W, 20 + r() * 40, 12 + r() * 10, "rgba(255,255,255,.7)");
      ridge(ctx, HOR + 8, 95, "#8fa9c9", r, 9, true, "#f4fbff");
      ridge(ctx, HOR + 14, 55, "#6f8db3", r, 13, true, "#eaf4fc");
      ctx.fillStyle = vgrad(ctx, HOR + 10, H, ["#eef6fc", "#e1ecf5", "#d3e1ee"]); ctx.fillRect(0, HOR + 10, W, H - HOR - 10);
      for (let i = 0; i < 40; i++) pine(ctx, rnd(-80, 80), rnd(70, 120), rnd(14, 22), "#2f5d50", "#f4fbff");
      for (let i = 0; i < 14; i++) pine(ctx, (r() < 0.5 ? -1 : 1) * rnd(17, 38), rnd(44, 64), rnd(12, 18), "#2f6b57", "#ffffff");
      // cabin
      const b = proj(-30, 66, 0), s = b.s; ctx.fillStyle = "#7a4b32"; ctx.fillRect(b.x - 5 * s, b.y - 5 * s, 10 * s, 5 * s);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(b.x - 6.5 * s, b.y - 4.6 * s); ctx.lineTo(b.x, b.y - 9 * s); ctx.lineTo(b.x + 6.5 * s, b.y - 4.6 * s); ctx.fill();
      ctx.fillStyle = "#ffd56b"; ctx.fillRect(b.x - 3 * s, b.y - 3.4 * s, 2 * s, 1.6 * s); ctx.fillRect(b.x + 1.2 * s, b.y - 3.4 * s, 2 * s, 1.6 * s);
    },
    safari: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#e2604a", "#f68e4c", "#f9c25a", "#ffe6a1"]); ctx.fillRect(0, 0, W, HOR + 4);
      const sg = ctx.createRadialGradient(380, HOR - 26, 6, 380, HOR - 26, 110); sg.addColorStop(0, "rgba(255,245,200,.95)"); sg.addColorStop(0.3, "rgba(255,210,120,.5)"); sg.addColorStop(1, "rgba(255,180,100,0)"); ctx.fillStyle = sg; ctx.fillRect(250, HOR - 140, 260, 150);
      blob(ctx, 380, HOR - 26, 42, 42, "#fff0b8");
      ridge(ctx, HOR + 8, 26, "#b45f4b", r, 5, false);
      ctx.fillStyle = vgrad(ctx, HOR + 4, H, ["#dfa86e", "#d39a5f", "#c58a52"]); ctx.fillRect(0, HOR + 4, W, H - HOR - 4);
      for (let i = 0; i < 9; i++) acacia(ctx, rnd(-90, 90), rnd(80, 140), rnd(18, 26), "#5b3424");
      [[-28, 58, 14], [30, 64, 16], [-44, 76, 18], [46, 52, 12]].forEach((a) => acacia(ctx, a[0], a[1], a[2], "#4a2b1e"));
      // giraffe silhouette
      const g = proj(52, 96, 0), s = g.s; ctx.fillStyle = "#5b3424"; ctx.fillRect(g.x - 3 * s, g.y - 9 * s, 6 * s, 3 * s); ctx.fillRect(g.x - 2.8 * s, g.y - 6 * s, 0.7 * s, 6 * s); ctx.fillRect(g.x + 2.1 * s, g.y - 6 * s, 0.7 * s, 6 * s);
      ctx.save(); ctx.translate(g.x + 2.5 * s, g.y - 8.5 * s); ctx.rotate(-0.5); ctx.fillRect(0, -7 * s, 1.2 * s, 7.5 * s); ctx.fillRect(-0.5 * s, -8 * s, 2.6 * s, 1.4 * s); ctx.restore();
      ctx.strokeStyle = "rgba(120,80,30,.4)"; ctx.lineWidth = 1; for (let i = 0; i < 140; i++) { const q = proj(rnd(-60, 60), rnd(-6, 60), 0); if (Math.abs(q.x - 300) < 20 * q.s * 0.75) continue; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.s * 0.3, q.y - q.s * 0.8); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + q.s * 0.3, q.y - q.s * 0.7); ctx.stroke(); }
    },
    sprinkle: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#bfe3ff", "#d9c7ff", "#ffd6ec"]); ctx.fillRect(0, 0, W, HOR + 4);
      ["#ff8fab", "#ffb86b", "#ffe66d", "#8ef0b2", "#7cc8ff", "#b49cff"].forEach((c, i) => { ctx.strokeStyle = c; ctx.globalAlpha = 0.55; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(300, HOR + 40, 200 - i * 7, Math.PI, 0); ctx.stroke(); });
      ctx.globalAlpha = 1;
      for (let i = 0; i < 7; i++) cloud(ctx, r() * W, 30 + r() * 70, 12 + r() * 12, r() < 0.5 ? "rgba(255,214,236,.95)" : "rgba(255,255,255,.95)");
      ridge(ctx, HOR + 10, 30, "#f7b2d9", r, 7, false);
      ctx.fillStyle = vgrad(ctx, HOR + 6, H, ["#ffe3f1", "#ffd2ea", "#ffc2e2"]); ctx.fillRect(0, HOR + 6, W, H - HOR - 6);
      // lollipop trees and candy canes
      for (let i = 0; i < 22; i++) { const X = rnd(-70, 70), Y = rnd(64, 110), b = proj(X, Y, 0), s = b.s, h = rnd(9, 15); ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 0.25 * s, b.y - h * s, 0.5 * s, h * s); const col = pick(["#ff8fab", "#7cc8ff", "#ffe66d", "#8ef0b2", "#b49cff"]); blob(ctx, b.x, b.y - h * s, 2.6 * s, 2.6 * s, col); ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 0.4 * s; ctx.beginPath(); ctx.arc(b.x, b.y - h * s, 1.4 * s, 0, 4.5); ctx.stroke(); }
      [[-20, 44], [20, 44], [-20, 52], [20, 52]].forEach((c) => { const b = proj(c[0], c[1], 0), s = b.s; ctx.strokeStyle = "#fff"; ctx.lineWidth = s * 0.8; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y - 6 * s); ctx.arc(b.x + 1.2 * s, b.y - 6 * s, 1.2 * s, Math.PI, 0); ctx.stroke(); ctx.strokeStyle = "#ff5c8a"; ctx.setLineDash([s * 0.8, s * 0.8]); ctx.stroke(); ctx.setLineDash([]); });
      for (let i = 0; i < 18; i++) { const X = (r() < 0.5 ? -1 : 1) * rnd(17, 40), Y = rnd(40, 64), b = proj(X, Y, 0), s = b.s, col = pick(["#ff8fab", "#7cc8ff", "#ffe66d", "#b49cff"]); ctx.fillStyle = "#f3c89a"; ctx.beginPath(); ctx.moveTo(b.x - 1.4 * s, b.y - 4 * s); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x + 1.4 * s, b.y - 4 * s); ctx.fill(); blob(ctx, b.x, b.y - 4.6 * s, 1.7 * s, 1.5 * s, col); }
    },
    reef: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 10, ["#022a52", "#044f87", "#1680b3", "#4fa8c9"]); ctx.fillRect(0, 0, W, HOR + 10);
      ctx.fillStyle = "rgba(255,255,255,.07)"; for (let i = 0; i < 9; i++) { const x = r() * W; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x + 90 + r() * 60, HOR + 30); ctx.lineTo(x + 30 + r() * 30, HOR + 30); ctx.fill(); }
      ridge(ctx, HOR + 12, 34, "#2f6f8f", r, 8, false);
      ctx.fillStyle = vgrad(ctx, HOR + 8, H, ["#9fc4b8", "#c8c99c", "#d9cd9c"]); ctx.fillRect(0, HOR + 8, W, H - HOR - 8);
      for (let i = 0; i < 30; i++) { const X = rnd(-80, 80), Y = rnd(64, 120), b = proj(X, Y, 0), s = b.s, col = pick(["#ff7aa2", "#ffb347", "#c77dff", "#ff6b6b", "#ffd166", "#5ee6c0"]); coralTuft(ctx, b.x, b.y, s * rnd(3, 6), col, r); }
      for (let i = 0; i < 16; i++) { const X = (r() < 0.5 ? -1 : 1) * rnd(17, 36), Y = rnd(40, 62), b = proj(X, Y, 0); coralTuft(ctx, b.x, b.y, b.s * rnd(4, 7), pick(["#ff7aa2", "#ffb347", "#c77dff", "#ff6b6b", "#ffd166"]), r); }
      // the dome
      ctx.strokeStyle = "rgba(200,240,255,.25)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(300, gy(70), 330, 300, 0, Math.PI, 0); ctx.stroke();
      ctx.strokeStyle = "rgba(200,240,255,.1)"; for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.ellipse(300, gy(70), 330 * Math.cos(i * 0.26), 300, 0, Math.PI, 0); ctx.stroke(); }
    },
    farm: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#6fb8e6", "#a8d8f5", "#e0f4ff"]); ctx.fillRect(0, 0, W, HOR + 4);
      ridge(ctx, HOR + 10, 40, "#86c96a", r, 6, false); ridge(ctx, HOR + 16, 26, "#76bb5a", r, 8, false);
      ctx.fillStyle = vgrad(ctx, HOR + 12, H, ["#8fd06a", "#7cc256", "#6db34a"]); ctx.fillRect(0, HOR + 12, W, H - HOR - 12);
      // barn
      const b = proj(-34, 78, 0), s = b.s; ctx.fillStyle = "#c8323c"; ctx.fillRect(b.x - 7 * s, b.y - 8 * s, 14 * s, 8 * s);
      ctx.beginPath(); ctx.moveTo(b.x - 8 * s, b.y - 8 * s); ctx.lineTo(b.x - 4 * s, b.y - 12.5 * s); ctx.lineTo(b.x + 4 * s, b.y - 12.5 * s); ctx.lineTo(b.x + 8 * s, b.y - 8 * s); ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(1, s * 0.4); ctx.strokeRect(b.x - 2.5 * s, b.y - 5 * s, 5 * s, 5 * s); ctx.beginPath(); ctx.moveTo(b.x - 2.5 * s, b.y - 5 * s); ctx.lineTo(b.x + 2.5 * s, b.y); ctx.moveTo(b.x + 2.5 * s, b.y - 5 * s); ctx.lineTo(b.x - 2.5 * s, b.y); ctx.stroke();
      for (let i = 0; i < 12; i++) roundTree(ctx, rnd(-90, 90), rnd(90, 130), rnd(14, 20), "#4f9a3e", "#5fae4a");
      // wooden fence and sunflowers
      ctx.strokeStyle = "#9b6b43"; ctx.lineWidth = 2; ctx.beginPath(); const f0 = proj(-40, 58, 2.5), f1 = proj(40, 58, 2.5), f2 = proj(-40, 58, 1.2), f3 = proj(40, 58, 1.2); ctx.moveTo(f0.x, f0.y); ctx.lineTo(f1.x, f1.y); ctx.moveTo(f2.x, f2.y); ctx.lineTo(f3.x, f3.y); ctx.stroke();
      for (let X = -40; X <= 40; X += 5) { const a = proj(X, 58, 0), c = proj(X, 58, 3); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke(); }
      for (let i = 0; i < 16; i++) { const X = (r() < 0.5 ? -1 : 1) * rnd(17, 34), Y = rnd(40, 56), q = proj(X, Y, 0), s2 = q.s; ctx.strokeStyle = "#3f8a2e"; ctx.lineWidth = s2 * 0.3; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x, q.y - 4 * s2); ctx.stroke(); blob(ctx, q.x, q.y - 4 * s2, 1.2 * s2, 1.2 * s2, "#ffc93c"); blob(ctx, q.x, q.y - 4 * s2, 0.5 * s2, 0.5 * s2, "#7a4a1e"); }
    },
    market: function (ctx, r) {
      ctx.fillStyle = vgrad(ctx, 0, HOR + 4, ["#100a24", "#2c1745", "#5e2547", "#8a3a4f"]); ctx.fillRect(0, 0, W, HOR + 4);
      for (let i = 0; i < 30; i++) blob(ctx, r() * W, r() * 60, 0.7, 0.7, "rgba(255,255,255," + (0.2 + r() * 0.4) + ")");
      let x = -10; while (x < W + 10) { const w = 40 + r() * 50, h = 40 + r() * 50; ctx.fillStyle = "#24152f"; ctx.fillRect(x, HOR + 30 - h, w, h);
        ctx.fillStyle = pick(["#d1495b", "#edae49", "#00798c", "#7b5ea7"]); ctx.beginPath(); ctx.moveTo(x - 3, HOR + 30 - h * 0.45); ctx.lineTo(x + w + 3, HOR + 30 - h * 0.45); ctx.lineTo(x + w - 4, HOR + 30 - h * 0.3); ctx.lineTo(x + 4, HOR + 30 - h * 0.3); ctx.fill();
        ctx.fillStyle = "rgba(255,200,120,.6)"; ctx.fillRect(x + 6, HOR + 30 - h * 0.28, w - 12, h * 0.22); x += w + 4; }
      ctx.fillStyle = vgrad(ctx, HOR + 28, H, ["#3a2c40", "#2e2334", "#241b29"]); ctx.fillRect(0, HOR + 28, W, H - HOR - 28);
      for (let i = 0; i < 10; i++) { const X = (i % 2 ? -1 : 1) * rnd(18, 30), Y = 42 + i * 2.5, b = proj(X, Y, 0), s = b.s; ctx.fillStyle = "#3b2a3f"; ctx.fillRect(b.x - 3 * s, b.y - 3 * s, 6 * s, 3 * s); ctx.fillStyle = pick(["#d1495b", "#edae49", "#00798c"]); ctx.fillRect(b.x - 3.4 * s, b.y - 6 * s, 6.8 * s, 1.2 * s); ctx.fillStyle = "rgba(255,210,140,.5)"; ctx.fillRect(b.x - 2.6 * s, b.y - 2.6 * s, 5.2 * s, 1 * s); }
    }
  };
  function coralTuft(ctx, x, y, s, col, r) {
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = "round"; ctx.lineWidth = Math.max(1, s * 0.12);
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.35 + (r() - 0.5) * 0.3, L = s * (0.6 + r() * 0.5); ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * L * 0.3, y + Math.sin(a) * L * 0.6, x + Math.cos(a) * L, y + Math.sin(a) * L); ctx.stroke(); blob(ctx, x + Math.cos(a) * L, y + Math.sin(a) * L, s * 0.1, s * 0.1, col); }
  }
  // animated scenery, drawn every frame over the static background
  const ANIM = {
    beach: function (ctx, t) {
      ctx.fillStyle = "rgba(255,255,255,.35)"; for (let i = 0; i < 5; i++) { const x = ((t * 14 + i * 140) % (W + 100)) - 50; ctx.fillRect(x, HOR + 6 + i * 5, 30 + i * 6, 1); }
      ctx.strokeStyle = "rgba(60,40,70,.7)"; ctx.lineWidth = 1.4; for (let i = 0; i < 3; i++) { const x = ((t * (12 + i * 4) + i * 230) % (W + 80)) - 40, y = 40 + i * 18 + Math.sin(t * 2 + i) * 4, f = Math.sin(t * 8 + i) * 3; ctx.beginPath(); ctx.moveTo(x - 6, y - f); ctx.quadraticCurveTo(x - 3, y - 3, x, y); ctx.quadraticCurveTo(x + 3, y - 3, x + 6, y - f); ctx.stroke(); }
    },
    neon: function (ctx, t) {
      const signs = [[90, 58, "SQUISH", "#ff5cc8"], [470, 66, "♥ PICKLE", "#5cf2ff"], [300, 40, "DINK", "#ffe066"]];
      signs.forEach((s, i) => { const on = Math.sin(t * 7 + i * 3) > -0.85 || Math.sin(t * 23) > 0.6; ctx.font = "800 15px 'Baloo 2', sans-serif"; ctx.textAlign = "center"; ctx.shadowColor = s[3]; ctx.shadowBlur = on ? 14 : 0; ctx.fillStyle = on ? s[3] : "rgba(120,120,140,.5)"; ctx.fillText(s[2], s[0], s[1]); ctx.shadowBlur = 0; });
      stringLights(ctx, -10, gy(54) - 70, 610, gy(54) - 64, 16, 22, t);
      for (let i = 0; i < 3; i++) { const x = ((t * 60 + i * 260) % (W + 60)) - 30; blob(ctx, x, HOR + 30, 2, 1, "rgba(255,240,180,.8)"); blob(ctx, W - x, HOR + 33, 2, 1, "rgba(255,90,90,.8)"); }
    },
    forest: function () {},
    peaks: function (ctx, t) { const b = proj(-30, 66, 9); for (let i = 0; i < 5; i++) { const k = (t * 0.4 + i / 5) % 1; blob(ctx, b.x + 2 + k * 14 + Math.sin(k * 6 + t) * 3, b.y - 4 - k * 40, 3 + k * 6, 3 + k * 6, "rgba(255,255,255," + (0.5 * (1 - k)) + ")"); } },
    safari: function (ctx, t) { ctx.strokeStyle = "rgba(70,30,20,.7)"; ctx.lineWidth = 1.2; for (let i = 0; i < 7; i++) { const x = ((t * 18 + i * 22) % (W + 200)) - 100, y = 50 + Math.sin(i * 1.7) * 14 + Math.sin(t + i) * 3, f = Math.sin(t * 9 + i) * 2.5; ctx.beginPath(); ctx.moveTo(x - 5, y - f); ctx.quadraticCurveTo(x - 2, y - 2, x, y); ctx.quadraticCurveTo(x + 2, y - 2, x + 5, y - f); ctx.stroke(); } },
    sprinkle: function (ctx, t) { for (let i = 0; i < 5; i++) { const x = (i * 131 + 40) % W, y = HOR + 20 - ((t * 10 + i * 40) % 170), col = ["#ff8fab", "#7cc8ff", "#ffe66d", "#8ef0b2", "#b49cff"][i]; ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, y + 9); ctx.lineTo(x + Math.sin(t + i) * 3, y + 24); ctx.stroke(); blob(ctx, x, y, 6, 7.5, col); } },
    reef: function (ctx, t) {
      for (let i = 0; i < 12; i++) { const X = -26 + (i % 6) * -3 + (i >= 6 ? 52 + (i % 6) * 6 : 0), b = proj(X, 46 + (i % 4) * 4, 0), s = b.s; ctx.strokeStyle = "#3d9a5b"; ctx.lineWidth = Math.max(1.5, s * 0.35); ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(b.x, b.y); for (let k = 1; k <= 6; k++) ctx.lineTo(b.x + Math.sin(t * 1.3 + k * 0.7 + i) * s * 0.5 * k / 3, b.y - k * s * 1.6); ctx.stroke(); }
      for (let i = 0; i < 5; i++) { const dir = i % 2 ? 1 : -1, x = dir > 0 ? ((t * (14 + i * 3) + i * 150) % (W + 80)) - 40 : W + 40 - ((t * (12 + i * 3) + i * 170) % (W + 80)), y = 40 + i * 17 + Math.sin(t * 1.5 + i) * 5, col = ["#ffb347", "#ff7aa2", "#ffe066", "#7cc8ff", "#c77dff"][i]; blob(ctx, x, y, 7, 4, col); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - dir * 6, y); ctx.lineTo(x - dir * 12, y - 4); ctx.lineTo(x - dir * 12, y + 4); ctx.fill(); blob(ctx, x + dir * 3.5, y - 1, 1, 1, "#222"); }
    },
    farm: function (ctx, t) {
      for (let i = 0; i < 4; i++) cloud(ctx, ((t * (5 + i) + i * 180) % (W + 160)) - 80, 22 + i * 16, 12 + i * 3, "rgba(255,255,255,.92)");
      const b = proj(34, 80, 0), top = proj(34, 80, 14), s = b.s; ctx.fillStyle = "#e9e2d0"; ctx.beginPath(); ctx.moveTo(b.x - 1.6 * s, b.y); ctx.lineTo(top.x - 0.6 * s, top.y); ctx.lineTo(top.x + 0.6 * s, top.y); ctx.lineTo(b.x + 1.6 * s, b.y); ctx.fill();
      ctx.save(); ctx.translate(top.x, top.y); ctx.rotate(t * 1.4); ctx.fillStyle = "#fff"; for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.fillRect(-0.4 * s, 0, 0.8 * s, 6 * s); ctx.fillStyle = "#c8323c"; ctx.fillRect(-0.4 * s, 4.5 * s, 0.8 * s, 1.5 * s); ctx.fillStyle = "#fff"; } ctx.restore(); blob(ctx, top.x, top.y, 0.7 * s, 0.7 * s, "#7a5a3a");
      for (let i = 0; i < 3; i++) { const x = 120 + i * 170 + Math.sin(t * 0.9 + i * 2) * 40, y = HOR + 60 + Math.sin(t * 1.7 + i) * 14, f = Math.abs(Math.sin(t * 14 + i)); ctx.fillStyle = ["#ffd166", "#ff8fab", "#ffffff"][i]; ctx.beginPath(); ctx.ellipse(x - 2.5, y, 3 * f + 0.5, 2.4, 0, 0, 6.2832); ctx.ellipse(x + 2.5, y, 3 * f + 0.5, 2.4, 0, 0, 6.2832); ctx.fill(); }
    },
    market: function (ctx, t) {
      lanternRow(ctx, -10, 60, 610, 54, 14, 11, ["rgb(255,90,80)", "rgb(255,180,70)", "rgb(255,120,160)"], t, true);
      lanternRow(ctx, -10, gy(54) - 64, 610, gy(54) - 60, 10, 14, ["rgb(255,200,90)", "rgb(255,100,90)"], t * 1.2, true);
    }
  };
  // floating particles in front of everything (snow, fireflies, bubbles, sprinkles...)
  const FRONT = { forest: "fireflies", peaks: "snow", reef: "bubbles", sprinkle: "sprinkles", farm: "petals", safari: "dust", beach: "sparkle", neon: "", market: "embers" };
  let fparts = [];
  function initFront(kind) {
    fparts = []; if (!kind) return;
    const n = { fireflies: 28, snow: 70, bubbles: 30, sprinkles: 46, petals: 18, dust: 22, sparkle: 14, embers: 20 }[kind] || 0;
    for (let i = 0; i < n; i++) fparts.push({ x: Math.random() * W, y: Math.random() * H, v: rnd(0.4, 1), p: Math.random() * 6.28, c: pick(["#ff8fab", "#7cc8ff", "#ffe66d", "#8ef0b2", "#b49cff", "#ffffff"]) });
  }
  function drawFront(ctx, kind, t, dt) {
    if (!kind) return;
    fparts.forEach((f) => {
      if (kind === "snow") { f.y += (18 + f.v * 30) * dt; f.x += Math.sin(t + f.p) * 12 * dt; blob(ctx, f.x, f.y, 1 + f.v * 1.8, 1 + f.v * 1.8, "rgba(255,255,255,.85)"); }
      else if (kind === "fireflies") { f.x += Math.sin(t * 0.7 + f.p) * 14 * dt; f.y += Math.cos(t * 0.5 + f.p * 2) * 10 * dt; const a = 0.5 + 0.5 * Math.sin(t * 3 + f.p * 4); const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 8); g.addColorStop(0, "rgba(255,250,170," + (0.8 * a) + ")"); g.addColorStop(1, "rgba(255,250,170,0)"); ctx.fillStyle = g; ctx.fillRect(f.x - 8, f.y - 8, 16, 16); }
      else if (kind === "bubbles") { f.y -= (20 + f.v * 30) * dt; f.x += Math.sin(t * 2 + f.p) * 10 * dt; ctx.strokeStyle = "rgba(220,250,255,.6)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(f.x, f.y, 2 + f.v * 3, 0, 6.2832); ctx.stroke(); }
      else if (kind === "sprinkles") { f.y += (30 + f.v * 40) * dt; f.p += dt * 3; ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.p); ctx.fillStyle = f.c; ctx.fillRect(-3, -1, 6, 2); ctx.restore(); }
      else if (kind === "petals") { f.y += (14 + f.v * 16) * dt; f.x += (16 + Math.sin(t + f.p) * 20) * dt; ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.beginPath(); ctx.ellipse(f.x, f.y, 3, 1.6, t + f.p, 0, 6.2832); ctx.fill(); }
      else if (kind === "dust") { f.x += (8 + f.v * 10) * dt; f.y += Math.sin(t + f.p) * 4 * dt; blob(ctx, f.x, f.y, 1.2, 1.2, "rgba(255,230,180,.45)"); }
      else if (kind === "sparkle") { const a = Math.max(0, Math.sin(t * 2 + f.p * 3)); if (f.y > HOR + 28) f.y = HOR + Math.random() * 28; ctx.fillStyle = "rgba(255,250,220," + a + ")"; ctx.fillRect(f.x - 2, f.y, 4, 0.8); ctx.fillRect(f.x - 0.4, f.y - 1.6, 0.8, 4); }
      else if (kind === "embers") { f.y -= (10 + f.v * 12) * dt; f.x += Math.sin(t + f.p) * 8 * dt; blob(ctx, f.x, f.y, 1.4, 1.4, "rgba(255,190,100," + (0.4 + 0.4 * Math.sin(t * 4 + f.p)) + ")"); }
      if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; } if (f.y < -12) { f.y = H + 8; f.x = Math.random() * W; }
      if (f.x > W + 10) f.x = -10; if (f.x < -12) f.x = W + 8;
    });
  }

  /* =========================== game state =========================== */
  const cv = $("court"), ctx = cv.getContext("2d");
  const bg = document.createElement("canvas"), bgx = bg.getContext("2d");
  let dpr = 1;
  const settings = load("sf_pickle_set", { you: null, pal: null, diff: "easy", court: "beach", len: 7, assist: null });
  const stats = load("sf_pickle_stats", { games: 0, wins: 0, winsBy: { easy: 0, medium: 0, hard: 0 }, rally: 0, perfect: 0 });
  let C = COURTS[0], D = DIFF.easy, assist = true;
  let players = [], human = null, pal = null, opps = [];
  const ball = { x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, spin: 0, live: false, shown: false, held: true, hits: 0, bounces: 0, lastHitTeam: -1, netDone: false, path: null, land: null, pathT0: 0, trail: [] };
  const S = { state: "setup", score: [0, 0], serving: 0, serverNum: 2, server: null, receiver: null, target: 11, t: 0, timer: 0, now: 0, rally: 0, rallyEnd: null,
    longest: 0, perfects: 0, winners: 0, aces: 0, faults: 0, autoHuman: false, firstServe: true };
  let banner = null, popups = [], parts = [], shake = 0, netWob = 0, tipT = 0, tipsShown = {}, spectators = [];
  const keys = {}; let touchTarget = null;

  function makePlayer(sq, team, isHuman, skill) {
    return { sq: sq, team: team, human: isHuman, skill: skill, x: 0, y: 0, vx: 0, vy: 0, lane: 1, setup: null, plan: null, forward: false,
      swingT: -1, cool: 0, swingAnim: 0, hop: 0, hopV: 0, run: 0, squash: 0, say: null, sayT: 0, face: "open", celebrate: 0, lastHd: 99, outRoll: 0, paddleSide: 1 };
  }
  const membersOf = (team) => players.filter((p) => p.team === team);
  const partnerOf = (p) => players.find((q) => q.team === p.team && q !== p);
  const laneMember = (team, lane) => players.find((q) => q.team === team && q.lane === lane);
  function say(p, text, dur) { p.say = text; p.sayT = dur || 1.4; }

  function newGame() {
    const you = byId[settings.you] || SQ[0], pl = byId[settings.pal] || SQ[1];
    D = DIFF[settings.diff] || DIFF.easy; C = COURTS.find((c) => c.id === settings.court) || COURTS[0];
    if (settings.court === "random") C = pick(COURTS);
    assist = settings.assist === null ? settings.diff === "easy" : !!settings.assist;
    const pool = SQ.filter((s) => s.id !== you.id && s.id !== pl.id);
    const o1 = pool.splice(Math.floor(Math.random() * pool.length), 1)[0], o2 = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    human = makePlayer(you, 0, true, D.pal); pal = makePlayer(pl, 0, false, D.pal);
    opps = [makePlayer(o1, 1, false, D.opp), makePlayer(o2, 1, false, D.opp)];
    players = [human, pal].concat(opps);
    human.lane = 1; pal.lane = -1; opps[0].lane = 1; opps[1].lane = -1;
    players.forEach((p) => { ["open", "back", "happy"].forEach((m) => artFor(p.sq, m)); });
    S.score = [0, 0]; S.target = settings.len || 11; S.serverNum = 2; S.firstServe = true;
    S.serving = Math.random() < 0.55 ? 0 : 1; S.server = laneMember(S.serving, 1);
    S.longest = 0; S.perfects = 0; S.winners = 0; S.aces = 0; S.faults = 0; S.rally = 0;
    // spectators: squishes from this court's home turf first, then anyone left over
    const home = C.natives.map((id) => byId[id]).filter((s) => s && ![you.id, pl.id, o1.id, o2.id].includes(s.id));
    const rest = SQ.filter((s) => ![you.id, pl.id, o1.id, o2.id].includes(s.id) && !home.includes(s)).sort(() => Math.random() - 0.5);
    spectators = home.concat(rest).slice(0, 9).map((s, i) => { artFor(s, "happy"); artFor(s, "open"); return { sq: s, x: -14 + i * 3.5 + rnd(-0.6, 0.6), y: 50 + (i % 2) * 1.6, hop: 0, hopV: 0, ph: Math.random() * 6 }; });
    renderBg(); initFront(FRONT[C.id]);
    players.forEach((p) => { const w = toWorld(p.team, p.lane * 5, -4); p.x = w.x; p.y = w.y; });
    setupPoint(true);
    S.state = "intro"; S.timer = 2.6;
    updHud();
    Snd.init(); Snd.fx("start"); Snd.start(C.music); Snd.startAmb(C.amb);
    track({ ev: "pickle_play" });
    S.sent = false; S.pts = 0; if (!S.autoHuman) getTicket();
  }
  function setupPoint(first) {
    const srv = S.server, rteam = 1 - S.serving;
    S.receiver = laneMember(rteam, srv.lane);
    players.forEach((p) => {
      let rx = p.lane * 5, dep;
      if (p.team === S.serving) { dep = -1.2; if (p === srv) rx = p.lane * 3.2; p.forward = false; }
      else if (p === S.receiver) { dep = -1.4; rx = p.lane * 5; p.forward = false; }
      else { dep = 13.4; p.forward = true; }
      p.setup = toWorld(p.team, rx, dep); p.plan = null; p.swingT = -1; p.cool = 0;
    });
    ball.live = false; ball.held = true; ball.shown = true; ball.hits = 0; ball.bounces = 0; ball.lastHitTeam = -1; ball.path = null; ball.land = null; ball.trail = []; ball.netDone = false;
    S.rally = 0; S.state = "between"; S.timer = first ? 0.01 : 1.0; S.serveAt = 0;
  }
  function updHud() {
    $("scUs").textContent = S.score[0]; $("scThem").textContent = S.score[1];
    $("teamUs").classList.toggle("serve", S.serving === 0); $("teamThem").classList.toggle("serve", S.serving === 1);
    $("call").textContent = S.score[S.serving] + "-" + S.score[1 - S.serving] + "-" + S.serverNum;
    $("srv").textContent = S.server ? (S.server === human ? "You serve" : firstName(S.server.sq) + " serves") + " · server " + S.serverNum : "";
  }

  /* =========================== physics =========================== */
  function integrate(b, dt) {
    const vh = Math.hypot(b.vx, b.vy), v = Math.hypot(vh, b.vz), k = DRAG * v;
    b.vx -= k * b.vx * dt; b.vy -= k * b.vy * dt;
    b.vz += (-G - k * b.vz - MAG * b.spin * vh) * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.spin *= 1 - 0.3 * dt;
  }
  // net and court contact; returns "", "net", "cord" or "bounce"
  function collide(b, py, sim, dt) {
    let ev = "";
    if (!b.netDone && py !== b.y && (py - NETY) * (b.y - NETY) <= 0 && Math.abs(b.x) <= 11) {
      const h = netH(b.x);
      if (b.z - BR < h) {
        b.netDone = true;
        if (b.z > h - 0.11 && (sim || Math.random() < 0.6)) { b.vz = Math.abs(b.vz) * 0.25 + 4.5; b.vy *= 0.32; b.vx *= 0.6; ev = "cord"; }
        else { b.y = py; b.vy *= -0.12; b.vx *= 0.4; if (b.vz > 0) b.vz *= 0.3; ev = "net"; }
      }
    }
    if (b.z < BR) {
      b.z = BR;
      if (b.vz < -1.6) {
        const sp = clamp(b.spin / 30, -1, 1), vin = -b.vz;
        b.vz = vin * E_B * (sp < 0 ? 1 + 0.12 * sp : 1);
        const f = 0.8 + 0.08 * sp; b.vx *= f; b.vy *= f; b.spin *= 0.4;
        b.bv = vin; ev = ev || "bounce";
      } else { b.vz = 0; const f = Math.max(0, 1 - 2.2 * dt); b.vx *= f; b.vy *= f; }
    }
    return ev;
  }
  function flight(x, y, z, vx, vy, vz, spin) { // until the first bounce, no net
    const b = { x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, spin: spin }; let t = 0, netZ = null, netX = 0;
    while (t < 6) {
      const py = b.y; integrate(b, PDT); t += PDT;
      if (netZ === null && (py - NETY) * (b.y - NETY) <= 0 && py !== b.y) { netZ = b.z; netX = b.x; }
      if (b.z <= BR && b.vz < 0) break;
    }
    return { lx: b.x, ly: b.y, t: t, netZ: netZ, netX: netX };
  }
  // launch velocity that lands at (tx, ty) after about T seconds and clears the net by `margin`
  function solve(from, tx, ty, T, spin, margin) {
    let v = null;
    for (let tries = 0; tries < 40; tries++) {
      let sx = 1;
      const dx = tx - from.x, dy = ty - from.y, want = Math.hypot(dx, dy);
      for (let it = 0; it < 6; it++) {
        v = { vx: (dx / T) * sx, vy: (dy / T) * sx, vz: (BR - from.z + 0.5 * G * T * T) / T };
        const f = flight(from.x, from.y, from.z, v.vx, v.vy, v.vz, spin), got = Math.hypot(f.lx - from.x, f.ly - from.y);
        if (got < 0.05) break;
        const ratio = want / got; if (Math.abs(ratio - 1) < 0.01) break;
        sx *= clamp(ratio, 0.6, 1.8);
      }
      v = { vx: (dx / T) * sx, vy: (dy / T) * sx, vz: (BR - from.z + 0.5 * G * T * T) / T };
      const crosses = (from.y - NETY) * (ty - NETY) < 0;
      if (!crosses) return v;
      const f = flight(from.x, from.y, from.z, v.vx, v.vy, v.vz, spin);
      if (f.netZ === null || f.netZ - BR > netH(f.netX) + margin) return v;
      T += 0.05;
    }
    return v;
  }
  function predict() {
    const b = { x: ball.x, y: ball.y, z: ball.z, vx: ball.vx, vy: ball.vy, vz: ball.vz, spin: ball.spin, netDone: ball.netDone };
    const path = []; let t = 0, bn = ball.bounces, land = null;
    for (let i = 0; i < 520; i++) {
      const py = b.y; integrate(b, PDT); t += PDT;
      const ev = collide(b, py, true, PDT);
      if (ev === "bounce") { bn++; if (!land) land = { x: b.x, y: b.y, t: t }; }
      path.push({ t: t, x: b.x, y: b.y, z: b.z, vz: b.vz, b: bn });
      if (bn >= 2) break;
    }
    ball.path = path; ball.land = land; ball.pathT0 = S.now;
  }

  /* =========================== rules =========================== */
  function legal(p) {
    if (!ball.live || ball.held || ball.lastHitTeam === p.team || !onSide(p.team, ball.y) || ball.bounces > 1) return false;
    if (ball.hits === 1 && p !== S.receiver) return false; // only the right receiver returns the serve
    if (ball.bounces === 0) { if (ball.hits < 3) return false; if (depOf(p.team, p.y) > 14.6) return false; } // two-bounce rule, kitchen
    return true;
  }
  function reachOf(p) { return p.human && !S.autoHuman ? D.reach : REACH_AI; }
  function hdist(p) { return Math.hypot(ball.x - p.x, ball.y - p.y); }
  function inReach(p) { return ball.z >= 0.25 && ball.z <= 6.8 && hdist(p) <= reachOf(p); }
  function serviceBoxOk(x, y) { // serve landing: diagonal box, past the kitchen line (touching the kitchen line is a fault)
    const s = S.serving, cs = s === 0 ? S.server.lane : -S.server.lane; // world-x side of the server
    const xok = cs > 0 ? x >= -10 - BR && x <= BR : x >= -BR && x <= 10 + BR;
    const yok = s === 0 ? y >= 29 + BR && y <= 44 + BR : y <= 15 - BR && y >= -BR;
    return xok && yok;
  }
  function inKitchenZone(y) { return y > 15 - BR && y < 29 + BR; }
  function onBounce() {
    Snd.fx("bounce", ball.bv || 10);
    if (!ball.live) { ball.bounces++; return; }
    const side = ball.y < NETY ? 0 : 1;
    if (ball.hits === 1 && ball.bounces === 0) {
      if (side === S.serving) return endRally(1 - S.serving, "INTO THE NET", "fault");
      if (!serviceBoxOk(ball.x, ball.y)) return endRally(1 - S.serving, inKitchenZone(ball.y) && Math.abs(ball.x) <= 10 ? "KITCHEN FAULT" : "OUT!", "fault");
    } else if (ball.bounces === 0) {
      if (side === ball.lastHitTeam) return endRally(1 - ball.lastHitTeam, "INTO THE NET", "fault");
      if (!inBounds(ball)) return endRally(1 - ball.lastHitTeam, "OUT!", "fault");
    }
    ball.bounces++;
    if (ball.bounces >= 2) endRally(ball.lastHitTeam, ball.hits === 1 ? "ACE!" : "WINNER!", ball.hits === 1 ? "ace" : "winner");
  }
  function endRally(winner, reason, kind) {
    if (!ball.live) return;
    ball.live = false; S.state = "dead"; S.timer = 1.7;
    S.rallyEnd = { winner: winner, reason: reason, kind: kind };
    const usWon = winner === 0, n = S.rally;
    if (n > S.longest) S.longest = n;
    if (usWon && kind === "winner" && ball.lastHitter === human) S.winners++;
    if (usWon && kind === "ace" && S.server === human) S.aces++;
    let sub = "";
    if (kind === "fault") sub = (winner === 0 ? "Their" : "Our") + " fault";
    else if (n >= 8) sub = "What a rally! " + n + " shots";
    showBanner(reason, sub, usWon ? "#7dffb0" : "#ff9fb5");
    Snd.fx(usWon ? "win" : "lose");
    if (n >= 6 || kind === "winner" || kind === "ace") Snd.fx("cheer", clamp(n / 14, 0.3, 1) * (usWon ? 1 : 0.6));
    players.forEach((p) => { p.plan = null; if (p.team === winner) { p.celebrate = 1.2; p.hopV = 9; } });
    spectators.forEach((s, i) => { if (Math.random() < (usWon ? 0.85 : 0.5)) s.hopV = rnd(5, 9) * (1 + i * 0); });
    const w = membersOf(winner).find((p) => !p.human), l = membersOf(1 - winner).find((p) => !p.human);
    if (w) say(w, pick(winner === 0 ? ["Yay!", "Nice one!", "Go team!", "Woohoo!", "Squish power!"] : ["Got it!", "Hehe!", "Point!", "Yesss!"]), 1.3);
    if (l && Math.random() < 0.5) say(l, pick(["Aww!", "Oops!", "So close!", "Next one!"]), 1.2);
    if (winner === 0 && kind === "winner" && ball.lastHitter === human && pal) say(pal, pick(["Great shot!", "Wow!", "You're amazing!", "Unstoppable!"]), 1.4);
  }
  function applyRally() {
    const r = S.rallyEnd, sv = S.serving; let note = "";
    if (r.winner === sv) {
      S.score[sv]++;
      membersOf(sv).forEach((p) => { p.lane = -p.lane; });
    } else if (S.serverNum === 1) { S.serverNum = 2; S.server = partnerOf(S.server); note = "Second server"; }
    else { S.serving = 1 - sv; S.serverNum = 1; S.server = laneMember(S.serving, 1); note = "Side out!"; }
    S.firstServe = false;
    updHud();
    const a = S.score[0], b = S.score[1];
    if ((a >= S.target || b >= S.target) && Math.abs(a - b) >= 2) return gameOver(a > b);
    const call = S.score[S.serving] + "-" + S.score[1 - S.serving] + "-" + S.serverNum;
    const gp = (Math.max(a, b) >= S.target - 1 && Math.abs(a - b) >= 1 && S.score[S.serving] > S.score[1 - S.serving]) ? (S.serving === 0 ? "Game point!" : "Their game point!") : "";
    showBanner(call, note || gp || (S.server === human ? "Your serve" : firstName(S.server.sq) + " serves"), "#ffffff", 1.2, true);
    setupPoint(false);
  }

  /* =========================== shots =========================== */
  // shot recipes: dep = target depth from the hitter's baseline; T = flight time; margin = net clearance (ft)
  function recipe(type, from, q, team) {
    const fromDep = depOf(team, from.y);
    switch (type) {
      case "drive": return { dep: rnd(36, 40.5), speed: 44 + q * 16, spin: 26, margin: 0.35 };
      case "smash": return { dep: rnd(31, 39), speed: 60 + q * 12, spin: 14, margin: 0.15 };
      case "dink": return { dep: rnd(24, 27.2), T: clamp(0.72 + (25 - fromDep) * 0.012, 0.72, 1.3), spin: -8, margin: 0.32 };
      case "drop": return { dep: rnd(24.5, 28), T: clamp(1.05 + (25 - fromDep) * 0.012, 1, 1.5), spin: -6, margin: 0.5 };
      case "lob": return { dep: rnd(38.5, 42), T: rnd(1.95, 2.25), spin: 12, margin: 3 };
      case "return": return { dep: rnd(35, 40), speed: 34 + q * 6, spin: 10, margin: 0.9 };
      case "serve": return { dep: rnd(35, 40), speed: 38 + q * 6, spin: 14, margin: 0.8 };
      case "lobserve": return { dep: rnd(39, 42.5), T: rnd(1.75, 1.95), spin: 8, margin: 3 };
      case "softserve": return { dep: rnd(31, 33.5), T: 1.15, spin: -4, margin: 0.6 };
    }
    return { dep: 37, speed: 40, spin: 10, margin: 0.5 };
  }
  // pick a left/right target (hitter frame) away from the opponents
  function smartX(team, dep, spread) {
    const foes = membersOf(1 - team), cands = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5];
    let best = 0, bs = -1e9;
    cands.forEach((rx) => { const w = toWorld(team, rx, dep); let m = 99; foes.forEach((f) => { m = Math.min(m, Math.hypot(f.x - w.x, (f.y - w.y) * 0.6)); }); const sc = m + gauss() * (spread || 1.2) - Math.abs(rx) * 0.12; if (sc > bs) { bs = sc; best = rx; } });
    return best;
  }
  function doHit(p, type, q, aimX, aimY) {
    const team = p.team, from = { x: ball.x, y: ball.y, z: Math.max(ball.z, 0.3) }, inSpeed = Math.hypot(ball.vx, ball.vy, ball.vz);
    const rec = recipe(type, from, q, team);
    let rx, dep = rec.dep + (aimY || 0) * 2.2;
    const serve = type === "serve" || type === "lobserve" || type === "softserve";
    if (serve) { const cs = p.lane; rx = -cs * (aimX ? (aimX === -cs ? 7.3 : 2.7) : rnd(3.5, 6.5)); if (p.human) rx = -cs * (aimX === -cs ? 7 : aimX === cs ? 2.8 : 5); else rx = -cs * rnd(p.skill.smart > 0.7 ? 5 : 3.3, p.skill.smart > 0.7 ? 8 : 6.8); }
    else if (aimX) rx = aimX * rnd(5.5, 7.5);
    else rx = smartX(team, dep, p.human ? 1 : 2.4 - p.skill.smart * 1.6);
    // scatter
    const sc = p.human && !S.autoHuman ? 0.4 + (1 - q) * 2.0 : p.skill.aim * (serve ? 0.45 : 1);
    rx += gauss() * sc; dep += gauss() * sc * 0.75;
    if (!serve) rx = clamp(rx, -9.6, 9.6);
    const tgt = toWorld(team, rx, dep);
    let T = rec.T;
    if (!T) T = Math.max(0.32, Math.hypot(tgt.x - from.x, tgt.y - from.y, from.z) / rec.speed);
    const v = solve(from, tgt.x, tgt.y, T, rec.spin, rec.margin);
    // shot wobble: a weak swing or a hard low ball sprays
    let e = p.human && !S.autoHuman ? 0.18 + (1 - q) * 0.8 : p.skill.err * rnd(0.55, 1.15);
    if (serve) e *= 0.45;
    if (type === "drive" && from.z < 1.4) e *= 1.35;
    if (type === "dink" || type === "drop") e *= 0.75;
    // pressure: the longer the rally, the shakier everyone gets (keeps rallies exciting instead of endless)
    if (!serve) e *= 1 + Math.min(S.rally, 40) * 0.1;
    if (!serve && inSpeed > 40) e *= 1 + (inSpeed - 40) / 40; // a hard-hit ball is harder to control
    v.vx += gauss() * e * 1.6; v.vy *= 1 + gauss() * e * 0.04; v.vz += gauss() * e * 1.0;
    // soft shots sometimes pop up: an attackable ball for the other side
    if ((type === "dink" || type === "drop") && Math.random() < e * 0.16) { v.vz += rnd(3, 6.5); v.vy *= 0.92; }
    ball.vx = v.vx; ball.vy = v.vy; ball.vz = v.vz; ball.spin = rec.spin; ball.z = from.z;
    ball.lastHitTeam = team; ball.lastHitter = p; ball.hits++; ball.bounces = 0; ball.netDone = false; ball.held = false; ball.live = true;
    S.rally++;
    p.swingT = -1; p.cool = 0.12; p.swingAnim = 1; p.squash = 1; p.paddleSide = ball.x >= p.x ? 1 : -1;
    const power = clamp(Math.hypot(v.vx, v.vy, v.vz) / 60, 0.2, 1), perfect = p.human && !S.autoHuman && q > 0.84 && !serve;
    Snd.fx("pock", { power: power, perfect: perfect, smash: type === "smash" });
    const sp = proj(ball.x, ball.y, ball.z);
    burst(sp.x, sp.y, perfect ? 22 : 9, perfect ? ["#ffd166", "#ffffff", "#ff8fab"] : ["#ffffff", "#fff3b0"], perfect ? 1.6 : 1);
    if (p.human && !S.autoHuman) {
      if (perfect) { S.perfects++; popup(sp.x, sp.y - 24, "PERFECT!", "#ffd166", 26); }
      const label = { smash: "SMASH!", dink: "dink", drop: "drop shot", lob: "lob", drive: "drive" }[type];
      if (label && !serve) popup(sp.x, sp.y - (perfect ? 50 : 26), label, type === "smash" ? "#ff8fab" : "#ffffff", type === "smash" ? 24 : 17);
    } else if (type === "smash") popup(sp.x, sp.y - 20, "SMASH!", "#ff8fab", 20);
    if (type === "smash") shake = 7;
    predict(); assign();
    if (p.forwardOnHit) { p.forward = true; p.forwardOnHit = false; }
    // after the return of serve, the returner charges the kitchen line; after a soft third shot the serving team moves up
    if (ball.hits === 2) p.forward = true;
    if (ball.hits === 3 && (type === "drop" || type === "dink" || Math.random() < 0.35)) membersOf(team).forEach((m) => { m.forward = true; });
    if (ball.hits >= 6) membersOf(team).forEach((m) => { if (Math.random() < 0.3) m.forward = true; });
  }

  /* =========================== AI =========================== */
  function bestIntercept(p) {
    const path = ball.path; if (!path) return null;
    const sk = p.skill, needB = ball.hits < 3 ? 1 : 0, nowRel = S.now - ball.pathT0;
    const goingOut = ball.land && ball.bounces === 0 && !(ball.hits === 1 ? serviceBoxOk(ball.land.x, ball.land.y) : inBounds(ball.land)) && onSide(p.team, ball.land.y);
    const letGo = goingOut && p.outRoll < sk.out;
    let best = null, bs = -1e9, fb = null, fbs = 1e9;
    for (let i = 0; i < path.length; i += 2) {
      const s = path[i]; if (s.t < nowRel) continue;
      if (!onSide(p.team, s.y) || s.b < needB || s.b > 1) continue;
      if (s.b === 0 && letGo) continue;
      if (s.z < 0.35 || s.z > (s.b === 0 ? 6.3 : 5.2)) continue;
      const sd = depOf(p.team, s.y); if (s.b === 0 && sd > 14.5) continue; if (sd < -10 || Math.abs(s.x) > 16) continue;
      const ta = s.t - nowRel - sk.react, dist = Math.max(0, Math.hypot(s.x - p.x, s.y - p.y) - REACH_AI * 0.7), short = dist - sk.speed * Math.max(0, ta);
      if (short <= 0) { const sc = -Math.abs(s.z - 2.2) * 0.8 - s.t * 0.5 + (s.b === 0 ? sk.volley * 1.8 : 0) - dist * 0.04; if (sc > bs) { bs = sc; best = s; } }
      else if (short < fbs) { fbs = short; fb = s; }
    }
    if (letGo && !best) return { s: null, out: true };
    return best ? { s: best, ok: true } : fb ? { s: fb, ok: false } : null;
  }
  function assign() {
    players.forEach((p) => { p.plan = null; p.outRoll = Math.random(); });
    if (!ball.live) return;
    const r = 1 - ball.lastHitTeam, mem = membersOf(r);
    const ais = mem.filter((m) => !m.human || S.autoHuman);
    const plans = ais.map((m) => ({ m: m, pl: bestIntercept(m) }));
    let chosen = null;
    if (ball.hits === 1) chosen = plans.find((o) => o.m === S.receiver) || null;
    else {
      const ok = plans.filter((o) => o.pl && o.pl.s);
      ok.sort((a, b) => (b.pl.ok - a.pl.ok) || (Math.hypot(a.pl.s.x - a.m.x, a.pl.s.y - a.m.y) - Math.hypot(b.pl.s.x - b.m.x, b.pl.s.y - b.m.y)));
      chosen = ok[0] || null;
      // the AI partner leaves balls on your side to you
      if (chosen && r === 0 && !S.autoHuman && chosen.m === pal) {
        const s = chosen.pl.s, dH = Math.hypot(s.x - human.x, s.y - human.y), dP = Math.hypot(s.x - pal.x, s.y - pal.y);
        if (Math.abs(s.x - human.x) < Math.abs(s.x - pal.x) && dH < 11) { chosen = null; if (Math.abs(s.x - (human.x + pal.x) / 2) < 2.2 && Math.random() < 0.6) say(pal, "Yours!", 0.9); }
        else if (dP < dH && Math.abs(s.x - (human.x + pal.x) / 2) < 2.5 && Math.random() < 0.5) say(pal, "Mine!", 0.9);
      }
    }
    if (chosen && chosen.pl) {
      if (chosen.pl.out) { if (Math.random() < 0.7) setTimeout(() => { if (ball.live) say(chosen.m, "Out!", 0.9); }, 200); }
      else if (chosen.pl.s) chosen.m.plan = { x: chosen.pl.s.x, y: chosen.pl.s.y, t: ball.pathT0 + chosen.pl.s.t, b: chosen.pl.s.b, react: S.now + chosen.m.skill.react * rnd(0.8, 1.25) };
    }
  }
  function homeOf(p) {
    const sk = p.skill, fwd = p.forward ? sk.fwd : -0.8;
    let rx = p.lane * 4.6;
    if (ball.live) { const bx = p.team === 0 ? ball.x : -ball.x; rx += clamp(bx, -10, 10) * 0.28; }
    return toWorld(p.team, rx, fwd);
  }
  function aiShot(p) {
    const sk = p.skill, z = ball.z, dep = depOf(p.team, p.y), foes = membersOf(1 - p.team);
    const foesUp = foes.every((f) => depOf(f.team, f.y) > 9);
    if (ball.hits === 1) return "return";
    if (z > 4.2 && Math.random() < 0.35 + 0.55 * sk.smart) return "smash";
    if (ball.hits === 2) return Math.random() < sk.smart * 0.9 ? "drop" : "drive";
    if (dep > 10.5) {
      if (z > 2.9) return Math.random() < 0.55 + 0.4 * sk.smart ? (z > 3.8 ? "smash" : "drive") : "dink"; // attack a high ball
      if (z < 2.3) return Math.random() < 0.7 + 0.15 * sk.smart - Math.min(S.rally, 20) * 0.01 ? "dink" : (Math.random() < 0.15 ? "lob" : "drive");
      return Math.random() < 0.6 ? "drive" : "dink";
    }
    if (foesUp) { const r = Math.random(); if (r < sk.smart * 0.7) return "drop"; if (r < sk.smart * 0.7 + 0.13) return "lob"; return "drive"; }
    return Math.random() < 0.8 ? "drive" : "lob";
  }
  function aiServe(p) {
    const r = Math.random(), sk = p.skill;
    const type = r < 0.12 ? "lobserve" : r < 0.18 && sk.smart > 0.5 ? "softserve" : "serve";
    ball.x = p.x + (p.team === 0 ? 1 : -1) * 0.8 * p.lane * -0.4; ball.y = p.y + (p.team === 0 ? 0.6 : -0.6); ball.z = 1.4;
    Snd.fx("serve"); doHit(p, type, 0.75, 0, 0);
  }

  /* =========================== update =========================== */
  function movePlayer(p, tx, ty, maxV, dt, accel) {
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    let wx = 0, wy = 0;
    if (d > 0.08) { const sp = Math.min(maxV, d * 7); wx = (dx / d) * sp; wy = (dy / d) * sp; }
    stepVel(p, wx, wy, dt, accel || 70);
  }
  function stepVel(p, wx, wy, dt, accel) {
    const ax = wx - p.vx, ay = wy - p.vy, a = Math.hypot(ax, ay), m = accel * dt;
    if (a > m) { p.vx += (ax / a) * m; p.vy += (ay / a) * m; } else { p.vx = wx; p.vy = wy; }
    const turn = (p.vx * wx + p.vy * wy) < -20; if (turn && Math.hypot(p.vx, p.vy) > 6) Snd.fx("squeak");
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.team === 0) p.y = clamp(p.y, -4.5, NETY - 0.9); else p.y = clamp(p.y, NETY + 0.9, 52);
    p.x = clamp(p.x, -14.5, 14.5);
    const sp = Math.hypot(p.vx, p.vy); p.run += sp * dt * 1.3;
  }
  function humanInput() {
    let ix = 0, iy = 0;
    if (keys.ArrowLeft || keys.KeyA) ix -= 1; if (keys.ArrowRight || keys.KeyD) ix += 1;
    if (keys.ArrowUp || keys.KeyW) iy += 1; if (keys.ArrowDown || keys.KeyS) iy -= 1;
    return { ix: ix, iy: iy };
  }
  function tick(dt) {
    S.now += dt;
    const st = S.state;
    if (st === "intro") { S.timer -= dt; if (S.timer <= 0) { S.state = "between"; S.timer = 0.6; showBanner(S.score[S.serving] + "-" + S.score[1 - S.serving] + "-" + S.serverNum, S.server === human ? "Your serve! Pick a shot to serve" : firstName(S.server.sq) + " serves first", "#ffffff", 1.6, true); } }
    // players
    players.forEach((p) => {
      p.cool = Math.max(0, p.cool - dt); p.swingAnim = Math.max(0, p.swingAnim - dt * 4); p.squash = Math.max(0, p.squash - dt * 5);
      p.celebrate = Math.max(0, p.celebrate - dt); if (p.sayT > 0) { p.sayT -= dt; if (p.sayT <= 0) p.say = null; }
      p.hopV -= 40 * dt; p.hop = Math.max(0, p.hop + p.hopV * dt); if (p.hop === 0 && p.hopV < 0) { p.hopV = p.celebrate > 0.3 ? 9 : 0; }
      if (p.swingT >= 0) { p.swingT += dt; if (p.swingT > SWING) { p.swingT = -1; p.cool = 0.12; } }
      const ai = !p.human || S.autoHuman;
      if (st === "between" || st === "intro") { movePlayer(p, p.setup.x, p.setup.y, 16, dt, 90); return; }
      if (st === "serve") {
        if (p === S.server && p.human && !S.autoHuman) {
          const inp = humanInput(); let tx = p.x + inp.ix * 3; if (touchTarget) tx = touchTarget.x;
          const lim = p.team === 0 ? (p.lane > 0 ? [0.6, 9.4] : [-9.4, -0.6]) : [-9.4, 9.4];
          movePlayer(p, clamp(tx, lim[0], lim[1]), p.setup.y, 9, dt);
        } else if (ai || !p.human) movePlayer(p, p.setup.x, p.setup.y, 9, dt);
        else humanMove(p, dt);
        return;
      }
      if (ai) {
        let tgt;
        if (st === "rally" && p.plan && S.now >= p.plan.react && ball.live) tgt = p.plan; else tgt = homeOf(p);
        movePlayer(p, tgt.x, tgt.y, p.skill.speed, dt, 65);
      } else humanMove(p, dt);
    });
    // ball
    if (ball.held && S.server) {
      const s = S.server, sd = s.team === 0 ? 1 : -1;
      ball.x = s.x + sd * 0.9; ball.y = s.y + sd * 0.5; ball.z = 1.3 + Math.abs(Math.sin(S.now * 3)) * 0.5; ball.vx = ball.vy = ball.vz = 0;
    } else if (ball.shown) {
      const py = ball.y; integrate(ball, dt); const ev = collide(ball, py, false, dt);
      if (ev === "net") { Snd.fx("net"); netWob = 1; if (ball.live) predict(); }
      else if (ev === "cord") { Snd.fx("cord"); netWob = 0.6; if (ball.live) { const q = proj(ball.x, ball.y, ball.z); popup(q.x, q.y - 20, "net cord!", "#ffe066", 16); predict(); assign(); } }
      else if (ev === "bounce") onBounce();
    }
    // hits
    if (S.state === "rally" && ball.live) {
      for (const p of players) {
        if (!legal(p)) { p.lastHd = 99; continue; }
        const hd = hdist(p), within = inReach(p), passing = hd > p.lastHd + 0.002; p.lastHd = hd;
        if (!within) {
          if (p.human && !S.autoHuman && hd < reachOf(p) + 1 && ball.z < 6.8) {} // nearly
          continue;
        }
        if (p.human && !S.autoHuman) {
          if (p.swingT >= 0) { const q = clamp(1 - Math.abs(p.swingT - 0.08) / 0.2, 0.12, 1), inp = humanInput(); doHit(p, humanType(p, p.swingType), q, inp.ix, inp.iy); break; }
          if (assist && (passing || hd < 1.0 || (ball.bounces === 1 && ball.vz < 0 && ball.z < 0.9))) { const inp = humanInput(); doHit(p, humanType(p, autoType(p)), 0.62, inp.ix, inp.iy); break; }
        } else {
          const pl = p.plan, rel = S.now;
          const time = !pl || rel >= pl.t - 0.05 || passing || (ball.bounces === 1 && ball.vz < 0 && ball.z < 0.8) || (pl && ball.bounces > pl.b);
          if (pl || passing) { if (time) { if (Math.random() < (p.skill.err > 0.9 ? 0.04 : 0.01)) { p.swingAnim = 1; p.plan = null; Snd.fx("whoosh"); continue; } doHit(p, aiShot(p), 0.7, 0, 0); break; } }
        }
      }
      // tips: you're in the kitchen or the two-bounce rule stopped your hit
      const hp = human;
      if (!S.autoHuman && ball.live && ball.lastHitTeam === 1 && onSide(0, ball.y) && ball.bounces === 0 && hdist(hp) < D.reach && ball.z < 6.8 && S.now > tipT) {
        if (ball.hits < 3 && (ball.hits !== 1 || hp === S.receiver)) { tip("Let it bounce first! (two-bounce rule)"); }
        else if (ball.hits >= 3 && depOf(0, hp.y) > 14.6) { tip("No volleys in the kitchen! Step back or let it bounce"); }
      }
    }
    if (S.state === "serve" && S.server && (!S.server.human || S.autoHuman) && S.now >= S.serveAt) { S.state = "rally"; aiServe(S.server); }
    if (S.state === "between") { S.timer -= dt; if (S.timer <= 0) { S.state = "serve"; S.serveAt = S.now + (S.server.team === 0 ? 1.0 : 1.3) + rnd(0, 0.5); } }
    if (S.state === "dead") { S.timer -= dt; if (S.timer <= 0) applyRally(); }
    // spectators
    spectators.forEach((s) => { s.hopV -= 30 * dt; s.hop = Math.max(0, s.hop + s.hopV * dt); if (s.hop === 0 && s.hopV < 0) s.hopV = 0; });
    if (Math.hypot(ball.x, ball.y - 22) > 120) ball.shown = false;
  }
  function humanMove(p, dt) {
    const inp = humanInput(), sp = 13.2;
    if (inp.ix || inp.iy) { touchTarget = null; const L = Math.hypot(inp.ix, inp.iy); stepVel(p, (inp.ix / L) * sp, (inp.iy / L) * sp, dt, 95); }
    else if (touchTarget) { movePlayer(p, touchTarget.x, touchTarget.y, sp, dt, 95); if (Math.hypot(touchTarget.x - p.x, touchTarget.y - p.y) < 0.15) touchTarget = null; }
    else stepVel(p, 0, 0, dt, 95);
  }
  function humanType(p, t) {
    if (t === "drive" && ball.z > 4.0) return "smash";
    if (t === "dink" && depOf(p.team, p.y) < 10.5) return "drop";
    return t;
  }
  function autoType(p) {
    const dep = depOf(p.team, p.y);
    if (ball.z > 4.4) return "drive";
    if (dep > 11 && ball.z < 2.6) return "dink";
    if (ball.hits === 2) return Math.random() < 0.5 ? "dink" : "drive";
    return "drive";
  }
  function tip(text) { if (tipsShown[text] > 2) return; tipsShown[text] = (tipsShown[text] || 0) + 1; tipT = S.now + 3; const q = proj(human.x, human.y, 6); popup(q.x, q.y - 30, text, "#ffe066", 15, 2.2); Snd.fx("tip"); }

  /* =========================== input =========================== */
  function shot(type) {
    if (S.state === "setup" || S.state === "over") return;
    Snd.init();
    if (S.state === "intro") { S.timer = 0; return; }
    if (S.state === "serve" && S.server === human && !S.autoHuman) {
      const inp = humanInput();
      S.state = "rally"; ball.x = human.x + 0.9 * (human.lane > 0 ? -0.3 : 0.3); ball.y = human.y + 0.6; ball.z = 1.4;
      Snd.fx("serve"); doHit(human, type === "lob" ? "lobserve" : type === "dink" ? "softserve" : "serve", 0.8, inp.ix, inp.iy); return;
    }
    if (S.state === "rally" && human.swingT < 0 && human.cool <= 0) { human.swingT = 0; human.swingType = type; human.swingAnim = 0.01; Snd.fx("whoosh"); }
  }
  const KEYSHOT = { KeyZ: "dink", KeyJ: "dink", KeyX: "drive", KeyK: "drive", Space: "drive", KeyC: "lob", KeyL: "lob" };
  document.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    const code = e.code || ({ " ": "Space", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown" })[e.key] || "";
    const playing = S.state !== "setup" && S.state !== "over";
    if (playing && (code.indexOf("Arrow") === 0 || code === "Space")) e.preventDefault();
    if (KEYSHOT[code] && playing) { if (!e.repeat) { shot(KEYSHOT[code]); flashBtn(KEYSHOT[code]); } return; }
    keys[code] = true;
  });
  document.addEventListener("keyup", (e) => { const code = e.code || e.key; keys[code] = false; });
  window.addEventListener("blur", () => { Object.keys(keys).forEach((k) => { keys[k] = false; }); });
  function flashBtn(type) { const b = $(type + "Btn"); if (!b) return; b.classList.add("on"); setTimeout(() => b.classList.remove("on"), 120); }
  ["dink", "drive", "lob"].forEach((t) => {
    const b = $(t + "Btn");
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.classList.add("on"); shot(t); });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => b.addEventListener(ev, () => b.classList.remove("on")));
    b.addEventListener("contextmenu", (e) => e.preventDefault());
  });
  function canvasPoint(e) { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; }
  let dragging = false;
  function setTouch(e) {
    const p = canvasPoint(e), g = unproj(p.x, p.y + 10); // aim a touch slightly above the finger's centre: feet go where you point
    if (!g) return;
    touchTarget = { x: clamp(g.x, -14, 14), y: clamp(g.y, -4.5, NETY - 0.9) };
  }
  cv.addEventListener("pointerdown", (e) => { if (S.state === "setup" || S.state === "over") return; e.preventDefault(); Snd.init(); if (S.state === "intro") { S.timer = 0; return; } dragging = true; try { cv.setPointerCapture(e.pointerId); } catch (x) {} setTouch(e); });
  cv.addEventListener("pointermove", (e) => { if (dragging) setTouch(e); });
  ["pointerup", "pointercancel"].forEach((ev) => cv.addEventListener(ev, () => { dragging = false; }));

  /* =========================== effects =========================== */
  function showBanner(text, sub, col, dur, small) { banner = { text: text, sub: sub || "", col: col || "#fff", t: 0, dur: dur || 1.5, small: !!small }; }
  function popup(x, y, text, col, size, dur) { popups.push({ x: x, y: y, text: text, col: col, size: size || 18, t: 0, dur: dur || 1.1 }); }
  function burst(x, y, n, cols, k) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = rnd(40, 160) * k; parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rnd(0.35, 0.7), t: 0, c: pick(cols), r: rnd(1.5, 3.2), star: Math.random() < 0.35 }); } }
  function confetti() { for (let i = 0; i < 140; i++) parts.push({ x: rnd(0, W), y: rnd(-80, 0), vx: rnd(-40, 40), vy: rnd(60, 200), life: rnd(2, 3.5), t: 0, c: pick(["#ff8fab", "#ffd166", "#7dffb0", "#7cc8ff", "#b49cff"]), r: rnd(2, 4), conf: true, rot: Math.random() * 6 }); }

  /* =========================== rendering =========================== */
  let R3 = null; // the 3D renderer (pickleball3d.js); without it the flat drawing below is used
  function drop3d() { if (R3) { try { R3.dispose(); } catch (e) {} R3 = null; cv.parentElement.classList.remove("on3d"); renderBg(); } }
  function renderBg() {
    if (R3) return;
    bg.width = W * dpr; bg.height = H * dpr; bgx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = rng(C.music.seed * 7 + 1);
    proj = projBack; SCENES[C.id](bgx, r); proj = projCourt;
    // soft blend where the painted backdrop meets the court's surroundings
    const fy = proj(0, 53, 0).y, fg = bgx.createLinearGradient(0, fy - 30, 0, fy + 6); fg.addColorStop(0, "rgba(0,0,0,0)"); fg.addColorStop(1, "rgba(0,0,0,.12)"); bgx.fillStyle = fg; bgx.fillRect(0, fy - 30, W, 36);
    // spectator bench
    const b0 = proj(-15.5, 49.6, 0), b1 = proj(15.5, 49.6, 0), s = b0.s;
    bgx.fillStyle = "rgba(0,0,0,.18)"; bgx.fillRect(b0.x, b0.y - 0.5 * s, b1.x - b0.x, 1.2 * s);
    bgx.fillStyle = C.night ? "#5a4a6e" : "#b98a5e"; bgx.fillRect(b0.x, b0.y - 1.6 * s, b1.x - b0.x, 0.6 * s);
    drawCourtSurface(bgx, C, r);
    (C.pools || []).forEach((pl) => lightPool(bgx, pl[0], pl[1], pl[2], pl[3]));
    if (C.night) { bgx.fillStyle = "rgba(10,5,30," + C.night * 0.35 + ")"; bgx.fillRect(0, HOR, W, H - HOR); lightPool(bgx, 0, 10, 26, "rgba(255,250,230,.16)"); lightPool(bgx, 0, 34, 26, "rgba(255,250,230,.14)"); }
    const vg = bgx.createRadialGradient(W / 2, H * 0.55, H * 0.35, W / 2, H * 0.55, H * 0.85); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.28)"); bgx.fillStyle = vg; bgx.fillRect(0, 0, W, H);
  }
  function drawNet(t) {
    const top = [], bot = [], wob = netWob;
    for (let x = -11; x <= 11.001; x += 1) { const z = netH(x) + Math.sin(x * 0.9 + t * 40) * wob * 0.12 * (1 - Math.abs(x) / 11); top.push(proj(x, NETY, z)); bot.push(proj(x, NETY, 0.15)); }
    ctx.fillStyle = "rgba(20,20,35,.32)"; ctx.beginPath(); top.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i].x, bot[i].y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(15,15,30,.45)"; ctx.lineWidth = 0.7; ctx.beginPath();
    for (let i = 0; i < top.length; i++) { ctx.moveTo(top[i].x, top[i].y); ctx.lineTo(bot[i].x, bot[i].y); if (i < top.length - 1) { const mx = (top[i].x + top[i + 1].x) / 2; ctx.moveTo(mx, (top[i].y + top[i + 1].y) / 2); ctx.lineTo(mx, (bot[i].y + bot[i + 1].y) / 2); } }
    for (let k = 1; k < 6; k++) { const f = k / 6; top.forEach((p, i) => { const y = lerp(p.y, bot[i].y, f); if (i) ctx.lineTo(p.x, y); else ctx.moveTo(p.x, y); }); }
    ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(2, 0.17 * top[11].s); ctx.beginPath(); top.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    [-11, 11].forEach((x) => { const a = proj(x, NETY, 0), b = proj(x, NETY, 3.05); ctx.fillStyle = "#2b2b3a"; ctx.fillRect(a.x - 2.5, b.y, 5, a.y - b.y); ctx.fillStyle = "#e9e9f2"; ctx.fillRect(a.x - 2.5, b.y, 5, 3); });
  }
  function drawShadow(x, y, z, w) { const q = proj(x, y, 0), b = boost(q.d), a = clamp(0.4 - z * 0.025, 0.08, 0.4); ctx.fillStyle = "rgba(0,0,0," + a + ")"; ctx.beginPath(); ctx.ellipse(q.x, q.y, w * q.s * b * 0.5, w * q.s * b * 0.17, 0, 0, 6.2832); ctx.fill(); }
  function drawPlayer(p, t) {
    const q = proj(p.x, p.y, 0), b = boost(q.d), size = 3.9 * q.s * b, hopPx = (p.hop * 0.12 + Math.abs(Math.sin(p.run)) * 0.28 * Math.min(1, Math.hypot(p.vx, p.vy) / 4)) * q.s * b;
    // ring under you / your partner
    if (p.human) { ctx.strokeStyle = "rgba(255,127,174,.95)"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(q.x, q.y, size * 0.48, size * 0.15, 0, 0, 6.2832); ctx.stroke(); }
    drawShadow(p.x, p.y, p.hop * 0.12, 3.2);
    const back = p.team === 0, mood = p.celebrate > 0 && !back ? "happy" : back ? "back" : "open";
    const img = artFor(p.sq, mood);
    const sq = p.squash * 0.12, sw = size * (1 + sq), sh = size * (1 - sq);
    if (img.ready) ctx.drawImage(img, q.x - sw / 2, q.y - sh * 0.92 - hopPx, sw, sh);
    // paddle
    const side = p.swingAnim > 0 ? p.paddleSide * (back ? 1 : 1) : (back ? 1 : -1), sa = p.swingAnim, ph = Math.sin((1 - sa) * Math.PI);
    const px = q.x + side * size * (0.44 + 0.12 * ph), py = q.y - size * (0.42 + 0.18 * ph) - hopPx;
    ctx.save(); ctx.translate(px, py); ctx.rotate(side * (0.5 - ph * 1.3) + (back ? 0 : 0));
    const pw = size * 0.2, plen = size * 0.3;
    ctx.fillStyle = "#3a2b45"; ctx.fillRect(-pw * 0.13, 0, pw * 0.26, plen * 0.45);
    ctx.fillStyle = p.team === 0 ? "#ff5c97" : "#21b8a6"; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-pw / 2, -plen * 0.75, pw, plen * 0.8, pw * 0.35) : ctx.rect(-pw / 2, -plen * 0.75, pw, plen * 0.8); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.fillRect(-pw * 0.3, -plen * 0.65, pw * 0.15, plen * 0.55);
    ctx.restore();
    if (p.say) drawBubble(q.x, q.y - size * 1.0 - hopPx, p.say, p.team === 0 ? "#ffffff" : "#e6fff9");
  }
  function drawBubble(x, y, text, col) {
    ctx.font = "800 15px 'Baloo 2', system-ui, sans-serif"; const w = ctx.measureText(text).width + 16, h = 22;
    x = clamp(x, w / 2 + 4, W - w / 2 - 4);
    ctx.fillStyle = col; ctx.strokeStyle = "rgba(60,40,80,.55)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h, w, h, 10); else ctx.rect(x - w / 2, y - h, w, h); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 5, y - 1); ctx.lineTo(x, y + 6); ctx.lineTo(x + 5, y - 1); ctx.fill();
    ctx.fillStyle = "#4a3b5c"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, x, y - h / 2 + 1); ctx.textBaseline = "alphabetic";
  }
  function drawBall() {
    if (!ball.shown) return;
    const q = proj(ball.x, ball.y, ball.z), b = boost(q.d), r = Math.max(4, BR * q.s * b * 2.7);
    const sp = Math.hypot(ball.vx, ball.vy, ball.vz);
    if (!ball.held && sp > 25) { ball.trail.push({ x: q.x, y: q.y, r: r }); if (ball.trail.length > 7) ball.trail.shift(); } else if (ball.trail.length) ball.trail.shift();
    ball.trail.forEach((tp, i) => { ctx.fillStyle = "rgba(230,255,120," + (0.07 * (i + 1)) + ")"; ctx.beginPath(); ctx.arc(tp.x, tp.y, tp.r * (0.5 + i * 0.07), 0, 6.2832); ctx.fill(); });
    const g = ctx.createRadialGradient(q.x - r * 0.35, q.y - r * 0.35, r * 0.1, q.x, q.y, r); g.addColorStop(0, "#f8ff9e"); g.addColorStop(0.7, "#d7f04a"); g.addColorStop(1, "#a9c22c");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.2; ctx.stroke();
    if (r > 3.5) { const a = S.now * 14 * (ball.spin >= 0 ? 1 : -1); ctx.fillStyle = "rgba(110,130,20,.55)"; for (let k = 0; k < 4; k++) { const aa = a + k * 1.57; blob(ctx, q.x + Math.cos(aa) * r * 0.5, q.y + Math.sin(aa) * r * 0.35, r * 0.15, r * 0.15, ctx.fillStyle); } }
  }
  function drawSpectators(t) {
    spectators.forEach((s) => {
      const q = proj(s.x, s.y, 0), b = boost(q.d), size = 3.1 * q.s * b, bob = Math.sin(t * 2 + s.ph) * 0.6 + s.hop * 0.16;
      const img = artFor(s.sq, s.hop > 0.2 ? "happy" : "open");
      if (img.ready) ctx.drawImage(img, q.x - size / 2, q.y - size * 0.98 - bob * q.s * b - 1.4 * q.s, size, size);
    });
  }
  // what the 3D version needs to know about the landing spot and your hit ring (same rules as drawMarkers)
  function markers() {
    const m = {}; if (!ball.live || S.autoHuman || !human) return m;
    if (ball.land && ball.bounces === 0 && ball.lastHitTeam === 1 && D !== DIFF.hard) { const L = ball.land; m.land = { x: L.x, y: L.y, out: ball.hits === 1 ? !serviceBoxOk(L.x, L.y) : !inBounds(L) }; }
    if (ball.lastHitTeam === 1 && onSide(0, ball.y) && ball.bounces <= 1) m.reach = { x: human.x, y: human.y, r: D.reach, ok: legal(human) && inReach(human) };
    return m;
  }
  function drawMarkers(t) {
    if (!ball.live || S.autoHuman) return;
    // where the ball will land, while it's coming to your side
    if (ball.land && ball.bounces === 0 && ball.lastHitTeam === 1 && D !== DIFF.hard) {
      const L = ball.land, out = ball.hits === 1 ? !serviceBoxOk(L.x, L.y) : !inBounds(L), q = proj(L.x, L.y, 0), b = boost(q.d), pulse = 1 + 0.15 * Math.sin(t * 12);
      ctx.strokeStyle = out ? "rgba(255,107,107,.9)" : "rgba(125,255,176,.85)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, 0.9 * q.s * b * pulse, 0.3 * q.s * b * pulse, 0, 0, 6.2832); ctx.stroke();
      if (out && D === DIFF.easy) { ctx.font = "800 12px 'Baloo 2', sans-serif"; ctx.fillStyle = "rgba(255,107,107,.95)"; ctx.textAlign = "center"; ctx.fillText("OUT", q.x, q.y - 0.5 * q.s * b - 4); }
    }
    // your hit ring: glows when the ball is in reach and you're allowed to hit it
    if (ball.lastHitTeam === 1 && onSide(0, ball.y) && ball.bounces <= 1) {
      const q = proj(human.x, human.y, 0), b = boost(q.d), rr = D.reach, ok = legal(human) && inReach(human);
      ctx.fillStyle = ok ? "rgba(255,209,102,.28)" : "rgba(255,255,255,.07)"; ctx.strokeStyle = ok ? "rgba(255,209,102,.95)" : "rgba(255,255,255,.25)"; ctx.lineWidth = ok ? 2.5 : 1.2;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, rr * q.s * b, rr * q.s * b * 0.33, 0, 0, 6.2832); ctx.fill(); ctx.stroke();
    }
  }
  function drawText(text, x, y, size, col, outline) {
    ctx.font = "800 " + size + "px 'Baloo 2', system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.lineJoin = "round"; ctx.lineWidth = Math.max(4, size / 3.6); ctx.strokeStyle = outline || "rgba(34,10,72,.95)"; ctx.strokeText(text, x, y + size * 0.05);
    const g = ctx.createLinearGradient(0, y - size * 0.8, 0, y + size * 0.1); g.addColorStop(0, "#ffffff"); g.addColorStop(0.55, col); g.addColorStop(1, col); ctx.fillStyle = g; ctx.fillText(text, x, y);
  }
  function drawIntro(t) {
    const k = clamp((2.6 - S.timer) / 0.6, 0, 1), e = 1 - Math.pow(1 - k, 3);
    ctx.fillStyle = "rgba(29,20,51," + (0.55 * Math.min(1, S.timer / 0.4)) + ")"; ctx.fillRect(0, 0, W, H);
    const size = 120;
    [human, pal].forEach((p, i) => { const img = artFor(p.sq, "happy"); if (img.ready) ctx.drawImage(img, lerp(-160, 40 + i * 95, e), 300 - Math.abs(Math.sin(t * 5 + i)) * 10, size, size); });
    opps.forEach((p, i) => { const img = artFor(p.sq, "happy"); if (img.ready) ctx.drawImage(img, lerp(W + 40, W - 160 - i * 95, e), 300 - Math.abs(Math.sin(t * 5 + i + 2)) * 10, size, size); });
    drawText("VS", 300, 380, 54 * (0.6 + 0.4 * e), "#ffd166");
    drawText(firstName(human.sq) + " & " + firstName(pal.sq), 150, 460, 22, "#ffe3ef");
    drawText(firstName(opps[0].sq) + " & " + firstName(opps[1].sq), 450, 460, 22, "#c9fff4");
    drawText(C.emoji + " " + C.name, 300, 250, 28, "#ffffff");
    drawText({ easy: "😊 Easy", medium: "😎 Medium", hard: "🔥 Hard" }[settings.diff] + " · first to " + S.target, 300, 520, 18, "#ffd166");
  }
  let lastFrame = 0, acc = 0, paused = false, rafT = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastFrame) lastFrame = ts;
    let dt = Math.min(0.05, (ts - lastFrame) / 1000); lastFrame = ts; rafT += dt;
    if (paused) return;
    if (S.state !== "setup" && S.state !== "over") {
      acc += dt * D.time;
      let n = 0; while (acc >= STEP && n < 40) { tick(STEP); acc -= STEP; n++; }
    }
    netWob = Math.max(0, netWob - dt * 1.8); shake = Math.max(0, shake - dt * 25);
    draw(dt);
  }
  function draw(dt) {
    const t = rafT;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (R3) {
      try { R3.draw(t); } catch (e) { console.error(e); drop3d(); return; }
      ctx.clearRect(0, 0, W, H);
      if (players.length) {
        const mk = markers(); if (mk.land && mk.land.out && D === DIFF.easy) { const q = proj(mk.land.x, mk.land.y, 0); drawText("OUT", q.x, q.y - 0.7 * q.s * boost(q.d), 17, "#ff8a94"); }
        players.forEach((p) => { if (!p.say) return; const q = proj(p.x, p.y, 0), b = boost(q.d); drawBubble(q.x, q.y - 3.9 * q.s * b * 1.04 - p.hop * 0.12 * q.s * b, p.say, p.team === 0 ? "#ffffff" : "#e6fff9"); });
      }
      drawFront(ctx, FRONT[C.id], t, dt); if (players.length) drawWords(t, dt); return;
    }
    if (shake > 0) ctx.translate(rnd(-shake, shake), rnd(-shake, shake));
    ctx.drawImage(bg, 0, 0, W, H);
    proj = projBack; (ANIM[C.id] || (() => {}))(ctx, t); proj = projCourt;
    if (!players.length) { drawFront(ctx, FRONT[C.id], t, dt); return; }
    drawSpectators(t);
    // depth-sorted: far players, ball if far, net, near players, ball if near
    const far = players.filter((p) => p.y > NETY).sort((a, b) => b.y - a.y), near = players.filter((p) => p.y <= NETY).sort((a, b) => b.y - a.y);
    if (ball.shown && !ball.held) drawShadow(ball.x, ball.y, ball.z, 0.5);
    drawMarkers(t);
    const ballFar = ball.y > NETY;
    far.forEach((p) => { if (ballFar && ball.y > p.y) {} drawPlayer(p, t); });
    if (ballFar) drawBall();
    drawNet(t);
    let ballDrawn = ballFar;
    near.forEach((p) => { if (!ballDrawn && ball.y > p.y) { drawBall(); ballDrawn = true; } drawPlayer(p, t); });
    if (!ballDrawn) drawBall();
    drawFront(ctx, FRONT[C.id], t, dt);
    drawWords(t, dt);
  }
  // particles, popups, banners and the intro card, drawn over either version
  function drawWords(t, dt) {
    parts = parts.filter((p) => { p.t += dt; if (p.t > p.life) return false; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.conf ? 30 : 260) * dt; const a = 1 - p.t / p.life;
      ctx.globalAlpha = a; ctx.fillStyle = p.c;
      if (p.conf) { p.rot += dt * 6; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore(); }
      else if (p.star) { ctx.font = (p.r * 5) + "px sans-serif"; ctx.textAlign = "center"; ctx.fillText("✦", p.x, p.y); } else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
      ctx.globalAlpha = 1; return true; });
    popups = popups.filter((p) => { p.t += dt; if (p.t > p.dur) return false; const k = p.t / p.dur; ctx.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25; drawText(p.text, clamp(p.x, 90, W - 90), p.y - k * 30, p.size * (k < 0.12 ? 0.6 + k * 3.3 : 1), p.col); ctx.globalAlpha = 1; return true; });
    if (banner) {
      banner.t += dt; const k = banner.t / banner.dur;
      if (k >= 1) banner = null;
      else {
        const pop = k < 0.12 ? 0.5 + (k / 0.12) * 0.6 : k < 0.2 ? 1.1 - ((k - 0.12) / 0.08) * 0.1 : 1, a = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
        ctx.globalAlpha = a; drawText(banner.text, 300, banner.small ? 120 : 128, (banner.small ? 44 : 58) * pop, banner.col);
        if (banner.sub) drawText(banner.sub, 300, banner.small ? 156 : 166, 20, "#ffffff"); ctx.globalAlpha = 1;
      }
    }
    if (S.state === "serve" && S.server === human && !S.autoHuman) { const a = 0.6 + 0.4 * Math.sin(t * 5); ctx.globalAlpha = a; if (R3) { ctx.fillStyle = "rgba(24,8,58,.78)"; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(140, H - 56, 320, 38, 19); else ctx.rect(140, H - 56, 320, 38); ctx.fill(); } drawText("Serve: tap Dink, Drive or Lob", 300, H - 30, 20, "#ffd166"); ctx.globalAlpha = 1; }
    if (S.state === "intro") drawIntro(t);
  }
  function resize() {
    const w = cv.clientWidth || W; dpr = Math.min(2, Math.max(1, (window.devicePixelRatio || 1) * (w / W)));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    if (R3) R3.resize();
    if (players.length || S.state === "setup") renderBg();
  }
  window.addEventListener("resize", () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 150); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { paused = true; Snd.suspend(); Object.keys(keys).forEach((k) => { keys[k] = false; }); }
    else { paused = false; lastFrame = 0; Snd.resume(); }
  });

  /* =========================== game over =========================== */
  function gameOver(won) {
    S.state = "over";
    Snd.fx("fanfare", won); if (won) confetti();
    if (!S.autoHuman) stats.games++; if (won && !S.autoHuman) { stats.wins++; stats.winsBy[settings.diff] = (stats.winsBy[settings.diff] || 0) + 1; }
    if (!S.autoHuman) { if (S.longest > stats.rally) stats.rally = S.longest; stats.perfect += S.perfects; save("sf_pickle_stats", stats); updStats(); }
    S.pts = S.autoHuman ? 0 : picklePoints(won);
    players.forEach((p) => { p.celebrate = p.team === (won ? 0 : 1) ? 99 : 0; p.hopV = p.celebrate ? 9 : 0; });
    setTimeout(() => {
      $("overTitle").innerHTML = won ? 'You win! <i class="emo">🏆</i>' : "So close!";
      $("overTeams").innerHTML = svgOf(human.sq, won ? "happy" : "open") + svgOf(pal.sq, won ? "happy" : "open") + "<em>" + S.score[0] + " – " + S.score[1] + "</em>" + svgOf(opps[0].sq, won ? "open" : "happy") + svgOf(opps[1].sq, won ? "open" : "happy");
      $("overText").textContent = won ? "You and " + firstName(pal.sq) + " beat " + firstName(opps[0].sq) + " & " + firstName(opps[1].sq) + " at " + C.name + "!" + (settings.diff !== "hard" ? " Ready to try " + (settings.diff === "easy" ? "Medium" : "Hard") + "?" : " You're a Hard mode champion!")
        : firstName(opps[0].sq) + " & " + firstName(opps[1].sq) + " won this one. " + firstName(pal.sq) + " says: let's get them in the rematch!";
      $("overStats").innerHTML = "<span>Longest rally <b>" + S.longest + "</b></span><span>Perfect hits <b>" + S.perfects + "</b></span><span>Your winners <b>" + S.winners + "</b></span><span>Your aces <b>" + S.aces + "</b></span>";
      $("overPts").textContent = S.pts > 0 ? "🥒 " + S.pts.toLocaleString("en-US") + " pickle points" : "";
      $("nameForm").hidden = !(S.pts > 0); $("nameMsg").textContent = ""; $("nameIn").value = load("sf_pickle_name", "");
      if (window.showMeet) showMeet(human.sq, "pickleball");
      $("over").hidden = false; Snd.stop(); Snd.stopAmb();
      setTimeout(() => { try { (S.pts > 0 ? $("nameIn") : $("againBtn")).focus({ preventScroll: true }); } catch (e) {} }, 50);
    }, 1800);
    track({ ev: "pickle_over" });
  }
  /* =========================== leaderboard ===========================
     Pickle points: 100 per point your team wins and 1,000 for winning, both × difficulty (Easy 1, Medium 2, Hard 3),
     plus perfect hits 25, winners 50, aces 75 and 10 per shot of your longest rally. The server re-checks the total
     against the final score and difficulty, and only takes one save per game (a one-time ticket from game start).
     Nickname rules match the other games: letters/numbers/spaces, max 10, no bad words (server checks again). */
  const DMULT = { easy: 1, medium: 2, hard: 3 };
  function picklePoints(won) {
    const m = DMULT[settings.diff] || 1;
    return S.score[0] * 100 * m + (won ? 1000 * m : 0) + Math.min(S.perfects, 200) * 25 + Math.min(S.winners, 60) * 50 + Math.min(S.aces, 30) * 75 + Math.min(S.longest, 100) * 10;
  }
  const BAD_SUB = ["fuck","fuk","fck","fvck","phuck","shit","cunt","bitch","whore","slut","pusy","penis","vagina","porn","nazi",
    "hitler","retard","twat","wank","bastard","boob","tits","dildo","jiz","horny","sexy","niga","niger","nigr","fagot","molest",
    "suicide","orgasm","nude","naked","milf","cocaine","kkk","killyou","killurself","killyourself","stfu","wtf","omfg","bulshit",
    "ashole","dumbas","jackas","motherf","bdsm","hentai","xxx","boner","sperm","testicle","scrotum","clit"];
  const BAD_WORD = ["ass","as","arse","cum","fag","sex","tit","rape","kys","damn","hel","crap","pis","poo","but","hoe","die","kil",
    "hate","stupid","idiot","dumb","loser","ugly","fat","dick","dik","cock","cok","pedo","anal","anus","semen","weed","fart","mf"];
  const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", 9: "g" };
  const cleanName = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 10);
  function badName(name) {
    const n = name.toLowerCase().replace(/[0-9]/g, (d) => LEET[d] || d), joined = n.replace(/ /g, ""), sq = joined.replace(/(.)\1+/g, "$1");
    if (BAD_SUB.some((w) => joined.includes(w) || sq.includes(w))) return true;
    return n.split(" ").concat([joined]).map((w) => w.replace(/(.)\1+/g, "$1")).some((w) => BAD_WORD.includes(w) || BAD_WORD.includes(w.replace(/s$/, "")));
  }
  const DLABEL = { e: "Easy", m: "Medium", h: "Hard" };
  function renderBoard(top, mine) {
    const el = $("board"); el.textContent = "";
    if (!top || !top.length) { const e = document.createElement("li"); e.className = "empty"; e.textContent = "No scores yet. Be the first!"; el.appendChild(e); return; }
    top.slice(0, 10).forEach((r, i) => {
      const li = document.createElement("li"), nm = document.createElement("span"), pt = document.createElement("b"), ex = document.createElement("small");
      nm.textContent = (i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : (i + 1) + ". ") + r.n; // textContent: names are never HTML
      pt.textContent = Number(r.p).toLocaleString("en-US");
      ex.textContent = (r.w || "") + (DLABEL[r.k] ? " " + DLABEL[r.k] : "");
      pt.appendChild(ex);
      if (mine && r.n === mine.n && r.p === mine.p) li.className = "me";
      li.appendChild(nm); li.appendChild(pt); el.appendChild(li);
    });
  }
  function loadBoard(mine) {
    const url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return;
    sfJSON(url + "?kboard=1&t=" + Date.now()).then((d) => renderBoard(d.top, mine))
      .catch(() => { $("boardSub").textContent = "Couldn't load the leaderboard right now."; });
  }
  function getTicket() {
    S.ticket = null; const want = S.games = (S.games || 0) + 1;
    const url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return Promise.resolve(null);
    return sfJSON(url + "?game=1&t=" + Date.now()).then((d) => { if (S.games === want && d && d.t) S.ticket = d.t; return S.ticket; }).catch(() => null);
  }
  $("nameIn").addEventListener("input", function () {
    const c = this.value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").replace(/ {2,}/g, " ").slice(0, 10);
    if (c !== this.value) this.value = c; $("nameMsg").textContent = "";
  });
  $("nameForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (S.sent || !(S.pts > 0)) return;
    const name = cleanName($("nameIn").value); $("nameIn").value = name;
    if (!name) { $("nameMsg").textContent = "Type a nickname first (letters and numbers)."; return; }
    if (badName(name)) { $("nameMsg").textContent = "Please pick a different nickname."; return; }
    if (!S.ticket) {
      $("nameMsg").textContent = "Connecting to the leaderboard…";
      getTicket().then((t) => { $("nameMsg").textContent = t ? "Ready! Press Save again." : "Couldn't reach the leaderboard. Check your internet and try again."; });
      return;
    }
    S.sent = true; save("sf_pickle_name", name);
    const t = S.ticket; S.ticket = null;
    track({ kboard: { name: name, pts: S.pts, us: S.score[0], them: S.score[1], diff: settings.diff, t: t } });
    track({ ev: "pickle_board" });
    $("nameForm").hidden = true; $("nameMsg").textContent = "Saved! Check the leaderboard below the game.";
    const mine = { n: name, p: S.pts };
    setTimeout(() => loadBoard(mine), 2500);
    setTimeout(() => { try { $("againBtn").focus({ preventScroll: true }); } catch (x) {} }, 50);
  });
  function updStats() { $("stWins").textContent = stats.wins; $("stGames").textContent = stats.games; $("stRally").textContent = stats.rally; $("stPerfect").textContent = stats.perfect; }
  function track(ev) {
    const url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return;
    try { fetch(url, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify(ev) }).catch(() => {}); } catch (e) {}
  }

  /* =========================== setup screen =========================== */
  let slot = "you";
  function initSetup() {
    const fav = load("lm_myfav", null), favId = typeof fav === "string" ? fav : fav && fav.id;
    if (!byId[settings.pal]) settings.pal = byId[favId] ? favId : pick(SQ).id;
    if (!byId[settings.you] || settings.you === settings.pal) settings.you = pick(SQ.filter((s) => s.id !== settings.pal)).id;
    const grid = $("grid");
    SQ.forEach((s) => {
      const b = document.createElement("button"); b.type = "button"; b.dataset.id = s.id; b.title = s.name; b.setAttribute("aria-label", s.name);
      b.innerHTML = svgOf(s, "open");
      b.addEventListener("click", () => {
        Snd.init(); Snd.fx("select");
        const other = slot === "you" ? "pal" : "you";
        if (settings[other] === s.id) settings[other] = settings[slot];
        settings[slot] = s.id;
        if (slot === "you") setSlot("pal");
        refreshSetup();
      });
      grid.appendChild(b);
    });
    $("slotYou").addEventListener("click", () => setSlot("you")); $("slotPal").addEventListener("click", () => setSlot("pal"));
    const list = $("courtList");
    COURTS.concat([{ id: "random", name: "Surprise me", emoji: "🎲", card: "linear-gradient(160deg,#ff8fab,#ffd166 50%,#7cc8ff)" }]).forEach((c) => {
      const b = document.createElement("button"); b.type = "button"; b.dataset.id = c.id; b.style.background = c.card; b.innerHTML = "<i>" + c.emoji + "</i>" + c.name;
      b.addEventListener("click", () => { Snd.init(); Snd.fx("select"); settings.court = c.id; refreshSetup(); previewCourt(); });
      list.appendChild(b);
    });
    $("diffSeg").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { Snd.init(); Snd.fx("select"); settings.diff = b.dataset.v; if (settings.assistTouched !== true) settings.assist = null; refreshSetup(); }));
    $("lenSeg").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { Snd.init(); Snd.fx("select"); settings.len = +b.dataset.v; refreshSetup(); }));
    $("assistChk").addEventListener("change", (e) => { settings.assist = e.target.checked; settings.assistTouched = true; save("sf_pickle_set", settings); });
    $("playBtn").addEventListener("click", startGame); $("againBtn").addEventListener("click", startGame);
    $("changeBtn").addEventListener("click", () => { $("over").hidden = true; $("setup").hidden = false; S.state = "setup"; players = []; previewCourt(); });
    refreshSetup(); previewCourt();
  }
  function setSlot(s) { slot = s; refreshSetup(); }
  function refreshSetup() {
    const you = byId[settings.you], pl = byId[settings.pal];
    $("slotYou").classList.toggle("on", slot === "you"); $("slotPal").classList.toggle("on", slot === "pal");
    $("slotYou").querySelector(".sv").innerHTML = svgOf(you, "back"); $("slotYou").querySelector("b").textContent = you.name;
    $("slotPal").querySelector(".sv").innerHTML = svgOf(pl, "happy"); $("slotPal").querySelector("b").textContent = pl.name;
    $("grid").querySelectorAll("button").forEach((b) => { b.classList.toggle("you", b.dataset.id === settings.you); b.classList.toggle("pal", b.dataset.id === settings.pal); });
    $("diffSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === settings.diff));
    $("lenSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", +b.dataset.v === +settings.len));
    $("courtList").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.id === settings.court));
    const c = COURTS.find((x) => x.id === settings.court);
    $("courtNote").textContent = c ? "Home court of " + c.natives.slice(0, 3).map((id) => byId[id] ? firstName(byId[id]) : "").filter(Boolean).join(", ") : "A random court every game!";
    $("assistChk").checked = settings.assist === null ? settings.diff === "easy" : !!settings.assist;
    save("sf_pickle_set", settings);
  }
  function previewCourt() { C = COURTS.find((x) => x.id === settings.court) || COURTS[(Math.floor(Date.now() / 4000)) % COURTS.length]; renderBg(); initFront(FRONT[C.id]); }
  function startGame() {
    Snd.init(); $("setup").hidden = true; $("over").hidden = true; parts = []; popups = []; banner = null; touchTarget = null;
    newGame();
    try { cv.focus && document.activeElement && document.activeElement.blur(); } catch (e) {}
  }
  function chip(id, get, set) { const b = $(id); b.setAttribute("aria-pressed", get()); b.addEventListener("click", () => { const v = !get(); set(v); b.setAttribute("aria-pressed", v); if (v && id === "musicBtn" && players.length && S.state !== "over") Snd.start(C.music); }); }
  chip("musicBtn", Snd.musicOn, (v) => { Snd.init(); Snd.setMusic(v); });
  chip("sfxBtn", Snd.sfxOn, (v) => { Snd.init(); Snd.setSfx(v); });

  // debug / test handle (used by the automated playtests)
  window.__pk = {
    // read by pickleball3d.js
    get court() { return C; }, get view() { return { spectators: spectators, netWob: netWob, human: human, shake: shake, markers: markers() }; }, get r3() { return R3; },
    use3d: (r) => { R3 = r; cv.parentElement.classList.add("on3d"); resize(); r.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); drop3d(); }); }, drop3d: drop3d, COURTS: COURTS, previewCourt: previewCourt,
    S: S, ball: ball, get players() { return players; }, tick: tick, settings: settings, newGame: newGame, startGame: startGame, DIFF: DIFF, solve: solve, flight: flight, predict: predict, draw: (dt) => { rafT += dt; draw(dt); } };
  updStats(); initSetup(); resize(); loadBoard(); requestAnimationFrame(frame);
})();

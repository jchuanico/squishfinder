/* Squish Pinball: an original pinball table where every ball is a Squishmallow-style plush.
   Canvas 2D with its own physics (fixed 720 Hz steps, swept flippers that hand their speed to the ball),
   WebAudio music and sound effects (no files). Uses window.SQUISHES (data.js) and window.squishSVG (squish-art.js).
   Table space is 600 x 1000; the canvas is scaled to fit. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var W = 600, H = 1000, R = 13, G = 1750, STEP = 1 / 720, VMAX = 3400;
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function fmt(n) { return Math.round(n).toLocaleString("en-US"); }

  /* =========================== sound =========================== */
  var Snd = (function () {
    var ac, master, sfxG, musicG, noiseBuf, timer, step = 0, nextT = 0, last = {};
    var musicOn = load("sf_pin_music", true), sfxOn = load("sf_pin_sfx", true), fast = false, playing = false;
    function init() {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      if (!ac) {
        ac = new AC();
        master = ac.createGain(); master.gain.value = 0.8; master.connect(ac.destination);
        musicG = ac.createGain(); musicG.gain.value = musicOn ? 0.26 : 0; musicG.connect(master);
        sfxG = ac.createGain(); sfxG.gain.value = sfxOn ? 0.9 : 0; sfxG.connect(master);
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === "suspended") ac.resume();
      return true;
    }
    function T() { return ac.currentTime; }
    function tone(f, t, dur, type, vol, dest, slide) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || sfxG); o.start(t); o.stop(t + dur + 0.02);
    }
    function noise(t, dur, vol, ft, freq, q, dest) {
      var s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noiseBuf; f.type = ft || "bandpass"; f.frequency.value = freq || 1000; f.Q.value = q || 1;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest || sfxG); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
    }
    function mid(n) { return 440 * Math.pow(2, (n - 69) / 12); }
    function gate(k, gap) { var t = T(); if (last[k] && t - last[k] < gap) return false; last[k] = t; return true; }
    // music: an original bouncy loop, C - Am - F - G, 8 eighth-notes per chord; speeds up in multiball
    var CH = [[48, 60, 64, 67], [45, 57, 60, 64], [41, 57, 60, 65], [43, 55, 59, 62]];
    var MEL = [72, 0, 76, 79, 77, 76, 74, 0, 72, 0, 69, 72, 76, 74, 72, 0, 69, 72, 77, 0, 76, 74, 72, 74, 71, 0, 74, 79, 77, 76, 74, 0,
               79, 0, 81, 79, 76, 0, 72, 0, 76, 77, 76, 72, 69, 0, 72, 0, 77, 76, 74, 72, 74, 0, 77, 0, 79, 0, 74, 0, 76, 74, 71, 0];
    function schedule() {
      if (!playing) return;
      var spb = 60 / (fast ? 150 : 128) / 2;
      while (nextT < T() + 0.2) {
        var s = step % 64, ch = CH[Math.floor(s / 8) % 4], t = nextT;
        if (s % 2 === 0) tone(mid(ch[0]), t, spb * 1.6, "triangle", 0.22, musicG);
        if (s % 4 === 2) noise(t, 0.05, 0.05, "highpass", 6000, 1, musicG);
        if (s % 4 === 0) { tone(110, t, 0.09, "sine", 0.18, musicG, 45); }
        tone(mid(ch[1 + (s % 3)] + 12), t, spb * 0.8, "square", 0.025, musicG);
        var m = MEL[s]; if (m) tone(mid(m), t, spb * 1.7, "square", 0.045, musicG);
        step++; nextT += spb;
      }
    }
    function start() { if (!ac || playing) return; playing = true; nextT = T() + 0.08; clearInterval(timer); timer = setInterval(schedule, 50); }
    function stop() { playing = false; clearInterval(timer); }
    function duck(sec) { if (!ac || !musicOn) return; var t = T(); musicG.gain.cancelScheduledValues(t); musicG.gain.setValueAtTime(0.07, t); musicG.gain.linearRampToValueAtTime(0.26, t + sec); }
    var fx = {
      flip: function () { var t = T(); noise(t, 0.035, 0.32, "bandpass", 2200, 2); tone(170, t, 0.08, "sine", 0.32, sfxG, 70); },
      flipDown: function () { var t = T(); noise(t, 0.03, 0.12, "bandpass", 1500, 2); },
      bumper: function (k) { var t = T(), f = [392, 494, 587][k % 3]; tone(f, t, 0.09, "square", 0.12, sfxG, f * 2.2); tone(f * 2, t + 0.02, 0.18, "triangle", 0.12); noise(t, 0.04, 0.2, "bandpass", 3000, 2); },
      sling: function () { var t = T(); noise(t, 0.06, 0.35, "bandpass", 1300, 1.5); tone(240, t, 0.12, "square", 0.08, sfxG, 90); },
      rubber: function (v) { if (!gate("rub", 0.05)) return; var t = T(); tone(120 + Math.random() * 40, t, 0.07, "sine", clamp(v / 4000, 0.03, 0.22), sfxG, 60); },
      lane: function (i) { var t = T(), f = [1047, 1319, 1568][i]; tone(f, t, 0.25, "triangle", 0.16); tone(f * 2, t + 0.03, 0.18, "sine", 0.06); },
      unlit: function () { tone(880, T(), 0.08, "triangle", 0.09); },
      spin: function (n) { var t = T(); for (var k = 0; k < Math.min(n, 24); k++) tone(1600 - k * 18, t + k * (0.035 + k * 0.004), 0.02, "square", 0.05); },
      drop: function () { var t = T(); tone(200, t, 0.12, "square", 0.12, sfxG, 60); noise(t, 0.08, 0.22, "lowpass", 900); },
      bank: function () { var t = T(); [67, 71, 74, 79].forEach(function (n, k) { tone(mid(n + 12), t + k * 0.07, 0.2, "square", 0.08); }); },
      saucer: function () { var t = T(); tone(500, t, 0.35, "triangle", 0.18, sfxG, 110); noise(t, 0.3, 0.08, "lowpass", 700); },
      kick: function () { var t = T(); tone(130, t, 0.15, "sine", 0.35, sfxG, 50); noise(t, 0.06, 0.25, "lowpass", 1200); },
      pull: function (p) { if (!gate("pull", 0.07)) return; tone(300 + p * 500, T(), 0.03, "square", 0.04); },
      launch: function (p) { var t = T(); noise(t, 0.12, 0.3, "bandpass", 900 + p * 1500, 1); tone(160, t, 0.25, "triangle", 0.2, sfxG, 500 + p * 700); },
      drain: function () { var t = T(); duck(1.5); tone(392, t, 0.25, "triangle", 0.18, sfxG, 330); tone(330, t + 0.22, 0.3, "triangle", 0.18, sfxG, 262); tone(262, t + 0.48, 0.6, "triangle", 0.2, sfxG, 130); },
      save: function () { var t = T(); tone(400, t, 0.4, "triangle", 0.2, sfxG, 1200); tone(800, t + 0.15, 0.3, "sine", 0.1, sfxG, 1600); },
      skill: function () { var t = T(); for (var k = 0; k < 7; k++) tone(mid(84 + [0, 4, 7, 12, 16, 19, 24][k]), t + k * 0.05, 0.22, "triangle", 0.1); },
      fanfare: function (big) {
        var t = T(); duck(2.5);
        [60, 64, 67, 72, 67, 72, 76].forEach(function (n, k) { tone(mid(n + 12), t + k * 0.09, 0.25, "square", 0.08); tone(mid(n), t + k * 0.09, 0.25, "triangle", 0.1); });
        if (big) [72, 76, 79, 84].forEach(function (n) { tone(mid(n), t + 0.7, 0.8, "square", 0.05); });
        noise(t + 0.7, 0.6, 0.12, "highpass", 5000);
      },
      hug: function () { var t = T(); tone(mid(76), t, 0.3, "triangle", 0.18, sfxG, mid(79)); tone(mid(84), t + 0.25, 0.5, "triangle", 0.16, sfxG, mid(81)); for (var k = 0; k < 5; k++) tone(mid(91 + k), t + 0.5 + k * 0.05, 0.12, "sine", 0.05); },
      combo: function (n) { var t = T(), b = 72 + Math.min(n, 8) * 2; tone(mid(b), t, 0.12, "square", 0.09); tone(mid(b + 7), t + 0.08, 0.2, "square", 0.09); },
      award: function () { var t = T(); tone(mid(81), t, 0.1, "square", 0.08); tone(mid(86), t + 0.1, 0.25, "square", 0.08); },
      tilt: function () { var t = T(); duck(3); tone(98, t, 0.9, "sawtooth", 0.2, sfxG, 92); tone(104, t, 0.9, "sawtooth", 0.15); },
      warn: function () { var t = T(); tone(220, t, 0.15, "square", 0.12); tone(220, t + 0.2, 0.15, "square", 0.12); },
      nudge: function () { var t = T(); tone(70, t, 0.18, "sine", 0.4, sfxG, 40); noise(t, 0.1, 0.2, "lowpass", 300); },
      tick: function () { tone(1320, T(), 0.035, "square", 0.05); },
      over: function () { var t = T(); duck(3); [67, 64, 60, 55].forEach(function (n, k) { tone(mid(n), t + k * 0.22, 0.32, "square", 0.08); }); tone(mid(48), t + 0.9, 0.8, "triangle", 0.22); },
      start: function () { var t = T(); [60, 67, 72, 76, 79, 84].forEach(function (n, k) { tone(mid(n), t + k * 0.06, 0.2, "square", 0.07); }); }
    };
    return {
      init: init, fx: function (k, a) { if (ac && sfxOn && fx[k]) fx[k](a); },
      start: start, stop: stop, setFast: function (f) { fast = f; },
      setMusic: function (on) { musicOn = on; save("sf_pin_music", on); if (musicG) musicG.gain.value = on ? 0.26 : 0; },
      setSfx: function (on) { sfxOn = on; save("sf_pin_sfx", on); if (sfxG) sfxG.gain.value = on ? 0.9 : 0; },
      musicOn: function () { return musicOn; }, sfxOn: function () { return sfxOn; },
      suspend: function () { if (ac) { stop(); ac.suspend(); } }, resume: function () { if (ac) ac.resume(); }
    };
  })();

  /* =========================== table =========================== */
  var segs = [], circles = [], sensors = [], rails = [];
  function seg(ax, ay, bx, by, o) { var s = { ax: ax, ay: ay, bx: bx, by: by, r: 4, e: 0.42, kind: "wall", on: true }; for (var k in o) s[k] = o[k]; segs.push(s); return s; }
  function path(p, o) { if (o && o.rail) rails.push({ p: p, o: o }); for (var i = 0; i < p.length - 1; i++) if (Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) > 0.5) seg(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], o); }
  function arcPts(cx, cy, r, a0, a1, n) { var p = []; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; }
  var TOP = arcPts(301, 300, 289, 0, -Math.PI, 56);
  // cabinet: right wall (plunger lane outside), top dome, left wall
  path([[590, 1010], [590, 300]].concat(TOP).concat([[12, 1010]]), { r: 4, e: 0.35, rail: 1 });
  path([[548, 1010], [548, 318]], { rail: 1 });                                   // plunger lane / right outlane wall
  seg(590, 282, 548, 318, { pass: [0, -1], kind: "gate" });                         // one-way gate at the lane top
  path([[62, 568], [62, 335]], { r: 5, rail: 1 });                                 // left orbit inner wall
  path([[500, 568], [500, 405]], { r: 5, rail: 1 });                               // right orbit inner wall
  seg(12, 600, 66, 640, { pass: [0, -1], kind: "deflect" });                       // orbit exits: balls coming DOWN an orbit
  seg(548, 600, 494, 640, { pass: [0, -1], kind: "deflect" });                     //   roll out onto the inlane, not the outlane
  path([[52, 700], [52, 800], [163, 884]], { rail: 1 });                           // left inlane guide
  path([[508, 700], [508, 800], [397, 884]], { rail: 1 });                         // right inlane guide
  // slingshots: back walls + a kicking face
  var SL = [[100, 712], [100, 785], [155, 826]], SR = [[460, 712], [460, 785], [405, 826]];
  path([SL[0], SL[1], SL[2]], { r: 5 }); path([SR[0], SR[1], SR[2]], { r: 5 });
  var slingL = seg(SL[0][0], SL[0][1], SL[2][0], SL[2][1], { r: 6, kind: "sling", e: 0.5, side: 0, flash: 0 });
  var slingR = seg(SR[0][0], SR[0][1], SR[2][0], SR[2][1], { r: 6, kind: "sling", e: 0.5, side: 1, flash: 0 });
  // top lane posts
  var POSTS = [215, 280, 345, 410];
  POSTS.forEach(function (x) { seg(x, 108, x, 160, { r: 6, e: 0.5, kind: "post" }); });
  // drop targets ("stars") on the face of the right orbit wall
  var drops = [445, 490, 535].map(function (y, i) { return seg(492, y - 18, 492, y + 18, { r: 5, e: 0.3, kind: "drop", i: i, on: true, t: 0 }); });
  // bumpers, heart target
  var bumpers = [[232, 262], [348, 262], [290, 352]].map(function (p, i) { var c = { x: p[0], y: p[1], r: 28, kind: "bumper", i: i, flash: 0 }; circles.push(c); return c; });
  var heart = { x: 290, y: 572, r: 15, kind: "heart", flash: 0, e: 0.45 }; circles.push(heart);
  // sensors
  function sensor(x, y, r, kind, o) { var s = { x: x, y: y, r: r, kind: kind }; for (var k in o) s[k] = o[k]; sensors.push(s); return s; }
  var LANES = [247.5, 312.5, 377.5];
  LANES.forEach(function (x, i) { sensor(x, 136, 17, "lane", { i: i }); });
  var saucer = sensor(125, 440, 16, "saucer");
  sensor(37, 380, 22, "orbitL"); var spinner = sensor(37, 485, 24, "spinner", { ang: 0, av: 0 });
  sensor(524, 425, 22, "orbitR");
  sensor(32, 905, 20, "outL"); sensor(528, 905, 20, "outR");
  sensor(72, 765, 16, "inlane", { i: 0 }); sensor(488, 765, 16, "inlane", { i: 1 });
  // ramp mouths are added after RAMPS below
  // flippers: angle 0 = flat, positive = down. Left flipper points right (dir 1), right flipper points left (dir -1)
  function flipper(px, py, dir) { return { px: px, py: py, dir: dir, len: 86, rp: 13, rt: 7, rest: 0.5, up: -0.45, ang: 0.5, av: 0, pressed: false }; }
  var flips = [flipper(175, 905, 1), flipper(385, 905, -1)];
  var PLX = 569, PLY = 978; // plunger tip at rest (x is the lane centre)
  /* Ramps (added 2026-12-12): raised wire ramps the ball rides on a fixed path, above everything on the playfield.
     A shot that enters a ramp mouth moving up fast enough (RAMP_MIN) is carried along the path and dropped into the
     opposite inlane, so each ramp feeds the other flipper. Too slow and the ball rolls back out of the mouth.
     The mouths sit either side of the heart, where centre shots from the flippers cross (found by sweeping shots).
     Rainbow Ramp: up the left, over the bumpers, down the right side. Cloud Loop: up the right, around the top,
     through a loop-the-loop, down the left side. The two cross over each other. */
  var RAMP_MIN = 850;
  function spline(cp, per) {
    var out = [];
    for (var i = 0; i < cp.length - 1; i++) {
      var p0 = cp[Math.max(0, i - 1)], p1 = cp[i], p2 = cp[i + 1], p3 = cp[Math.min(cp.length - 1, i + 2)];
      for (var k = 0; k < per; k++) {
        var t = k / per, t2 = t * t, t3 = t2 * t;
        out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                  0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
      }
    }
    out.push(cp[cp.length - 1]); return out;
  }
  function makeRamp(name, cp, cols, o) {
    var pts = spline(cp, 14), L = [0];
    for (var i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    // rails: the path offset to each side
    var railA = [], railB = [];
    for (var j = 0; j < pts.length; j++) {
      var a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      railA.push([pts[j][0] - dy / d * 13, pts[j][1] + dx / d * 13]); railB.push([pts[j][0] + dy / d * 13, pts[j][1] - dx / d * 13]);
    }
    var r = { name: name, pts: pts, L: L, len: L[L.length - 1], railA: railA, railB: railB, cols: cols, flash: 0 };
    for (var k in o) r[k] = o[k]; return r;
  }
  var RAMPS = [
    makeRamp("RAINBOW RAMP", [[238, 515], [226, 440], [205, 360], [186, 290], [194, 226], [250, 212], [330, 212], [400, 222], [446, 262], [462, 340],
      [464, 440], [465, 540], [470, 620], [484, 690]], ["#ff7fae", "#ffd166"], { i: 0 }),
    makeRamp("CLOUD LOOP", [[322, 515], [338, 440], [372, 360], [410, 280], [446, 195], [446, 115], [400, 72], [320, 58], [240, 64], [178, 92],
      [136, 132], [104, 172], [110, 214], [146, 222], [160, 190], [140, 160], [106, 168], [90, 210], [86, 290], [86, 390], [86, 490], [84, 590], [76, 690]],
      ["#c9b6ff", "#7dffe0"], { i: 1 })
  ];
  RAMPS.forEach(function (r) { sensor(r.pts[0][0], r.pts[0][1], 22, "ramp", { ramp: r }); });

  /* =========================== state =========================== */
  var cv = $("game"), cx = cv.getContext("2d"), staticC = document.createElement("canvas"), scale = 1, dpr = 1;
  var balls = [], pending = [], parts = [], popups = [], msgs = [];
  var game = null, running = false, paused = false, shake = 0, time = 0;
  var plunger = { pull: 0, held: false };
  var best = load("sf_pin_best", { score: 0, hugs: 0 });
  var SQ = (window.SQUISHES || []).slice();
  var art = {};
  function artFor(s, mood) {
    var key = s.id + mood; if (art[key]) return art[key];
    var c = document.createElement("canvas"); c.width = c.height = 128; art[key] = c;
    var svg = window.squishSVG ? window.squishSVG(s, mood) : "";
    svg = svg.replace(/<ellipse cx="100" cy="186"[^>]*\/>/, "").replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" ');
    var img = new Image();
    img.onload = function () { c.getContext("2d").drawImage(img, 0, 0, 128, 128); c.ready = true; };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    return c;
  }
  function pickSquish() {
    var used = game ? game.seen : {}, pool = SQ.filter(function (s) { return !used[s.id]; });
    if (!pool.length) pool = SQ;
    var s = pool[Math.floor(Math.random() * pool.length)]; if (game) game.seen[s.id] = 1;
    artFor(s, "open"); artFor(s, "happy"); return s;
  }
  function newBall(x, y, vx, vy, sq) {
    var b = { x: x, y: y, vx: vx || 0, vy: vy || 0, rot: 0, spin: 0, sq: sq || pickSquish(), squash: 0, sqa: 0, happy: 0, held: 0, cool: 0, inside: {}, lane: false, born: time };
    balls.push(b); return b;
  }
  function newGame() {
    game = {
      score: 0, ball: 1, maxBall: 3, extra: 0, mult: 1, lanes: [false, false, false], inlanes: [false, false],
      locks: 0, lockLit: false, multiball: false, jackpot: 25000, jackpots: 0, hugs: 0, hugged: [], seen: {},
      ebLit: false, kickback: true, saveT: 0, saveArmed: false, tilt: 0, tilted: false, frenzyT: 0, frenzyHits: 0, frenzyNeed: 25,
      ramps: 0, rampChain: 0, rampLast: -1, rampT: 0, spins: 0, superSpinT: 0, combo: 0, comboT: 0, skillLane: 0, skillLive: false, skills: 0, bonus: 0, sq: null, ending: 0
    };
    balls = []; pending = []; parts = []; popups = []; msgs = [];
    drops.forEach(function (d) { d.on = true; });
    serve();
    updHud();
  }
  function serve() {
    var b = newBall(PLX, PLY - R - 2, 0, 0, game.sq || null); b.lane = true; game.sq = b.sq; game.meet = b.sq;
    game.skillLive = true; game.saveArmed = true; plunger.pull = 0;
  }

  /* =========================== scoring + events =========================== */
  function add(n, x, y, quiet) {
    if (!game || game.tilted) return;
    if (game.frenzyT > 0) n *= 2;
    game.score += n;
    if (!quiet && x != null) popups.push({ x: x, y: y, t: 0, txt: "+" + fmt(n) });
    updHud();
  }
  function msg(txt, sub, col, dur) { msgs = msgs.filter(function (m) { return m.t > 0.25; }); msgs.push({ txt: txt, sub: sub || "", col: col || "#ffe3ef", t: 0, dur: dur || 1.8 }); }
  function flashMarquee() { var m = $("machine"); m.classList.add("flash"); clearTimeout(flashMarquee.t); flashMarquee.t = setTimeout(function () { m.classList.remove("flash"); }, 1200); }
  function burst(x, y, n, cols, kind) {
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, s = rnd(80, 420); parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, t: 0, life: rnd(0.5, 1.1), c: cols[i % cols.length], k: kind || "spark", rot: Math.random() * 6 }); }
  }
  function killSkill() { if (game) game.skillLive = false; }
  function combo(x, y) {
    if (game.comboT > 0) { game.combo++; add(2500 * game.combo, x, y); msg("COMBO ×" + (game.combo + 1), "", "#7dffe0", 1.2); Snd.fx("combo", game.combo); }
    game.comboT = 3.5;
  }
  function onSensor(b, s) {
    if (!game || game.tilted) return;
    switch (s.kind) {
      case "lane":
        if (game.skillLive && b.vy > -50 && time - b.launchT < 5) {
          game.skillLive = false;
          if (s.i === game.skillLane) { game.skills++; add(10000 + 5000 * (game.skills - 1), s.x, s.y); msg("SKILL SHOT!", fmt(10000 + 5000 * (game.skills - 1)), "#ffd166"); Snd.fx("skill"); burst(s.x, s.y, 26, ["#ffd166", "#fff", "#ff9cc2"]); flashMarquee(); }
        }
        if (!game.lanes[s.i]) { game.lanes[s.i] = true; add(1000, s.x, s.y); Snd.fx("lane", s.i); } else { add(250, s.x, s.y, true); Snd.fx("unlit"); }
        if (game.lanes.every(Boolean)) {
          game.lanes = [false, false, false]; game.bonus += 3000;
          if (game.mult < 6) { game.mult++; msg("H-U-G!", "BONUS " + game.mult + "×", "#ff9cc2"); } else { add(15000, 312, 150); msg("H-U-G!", "+15,000", "#ff9cc2"); }
          add(5000, 312, 170); Snd.fx("bank"); burst(312, 140, 30, ["#ff7fae", "#ffd166", "#fff"], "heart"); updHud();
        }
        break;
      case "orbitL": case "orbitR":
        if (b.vy < -150) { killSkill(); add(2000, s.x, s.y); game.bonus += 500; combo(s.x, s.y); Snd.fx("lane", s.kind === "orbitL" ? 0 : 2); }
        break;
      case "spinner":
        var n = Math.max(1, Math.round(Math.hypot(b.vx, b.vy) / 110));
        spinner.av = (b.vy < 0 ? -1 : 1) * n * 6; game.spins += n; game.bonus += 10 * n;
        add(n * (game.superSpinT > 0 ? 600 : 120), s.x + 18, s.y); Snd.fx("spin", n);
        if (game.spins >= 40 && game.superSpinT <= 0) { game.spins = 0; game.superSpinT = 15; msg("SUPER SPINNER!", "600 a spin", "#7dffe0"); Snd.fx("award"); }
        break;
      case "inlane":
        game.inlanes[s.i] = true; add(1000, s.x, s.y); Snd.fx("lane", 1);
        if (game.inlanes[0] && game.inlanes[1]) { game.inlanes = [false, false]; if (!game.kickback) { game.kickback = true; msg("KICKBACK LIT", "", "#7dffe0", 1.3); Snd.fx("award"); } else add(5000, 280, 760); }
        break;
      case "outL":
        if (game.kickback && !game.tilted && b.vy > 0) {
          game.kickback = false; b.vx = rnd(-20, 20); b.vy = -2300; b.x = 32; Snd.fx("kick"); shake = 6;
          msg("KICKBACK!", "", "#7dffe0", 1.2); burst(32, 900, 18, ["#7dffe0", "#fff"]);
        }
        break;
      case "ramp":
        if (b.vy < -RAMP_MIN) enterRamp(b, s.ramp);
        else if (b.vy < 0) { b.vy = Math.abs(b.vy) * 0.35; b.vx *= 0.5; Snd.fx("rubber", 600); } // too weak: rolls back out
        break;
      case "saucer": break; // handled by capture()
    }
  }
  function capture(b) {
    killSkill(); b.held = 1.1; b.x = saucer.x; b.y = saucer.y; b.vx = b.vy = 0; Snd.fx("saucer");
    if (game.tilted) return;
    game.bonus += 1000; combo(saucer.x, saucer.y);
    if (game.ebLit) { game.ebLit = false; game.extra++; msg("EXTRA BALL!", "Shoot again", "#ffd166", 2.2); Snd.fx("fanfare", true); flashMarquee(); updHud(); }
    if (game.multiball && game.jackpots >= 3) { var sj = game.jackpot * 2; add(sj, saucer.x, saucer.y); msg("SUPER JACKPOT!", fmt(sj), "#ffd166", 2.4); Snd.fx("fanfare", true); burst(saucer.x, saucer.y, 50, ["#ffd166", "#fff", "#ff7fae", "#7dffe0"]); game.jackpots = 0; shake = 10; flashMarquee(); return; }
    if (game.lockLit && !game.multiball) {
      game.lockLit = false; game.locks++; add(5000, saucer.x, saucer.y);
      if (game.locks < 3) { msg("BALL " + game.locks + " LOCKED", "Sweet dreams 💤", "#c9b6ff"); Snd.fx("award"); b.lock = true; b.held = 1.0; }
      else { startMultiball(b); }
      return;
    }
    add(3000, saucer.x, saucer.y); mystery();
  }
  function mystery() {
    var opts = ["save", "points", "kickback", "mult", "frenzy", "lock"];
    var o = opts[Math.floor(Math.random() * opts.length)];
    if (o === "save") { game.saveT = 12; msg("MYSTERY:", "Ball save 12 s", "#7dffe0"); }
    else if (o === "points") { add(15000, saucer.x, saucer.y); msg("MYSTERY:", "15,000 points", "#7dffe0"); }
    else if (o === "kickback") { game.kickback = true; msg("MYSTERY:", "Kickback lit", "#7dffe0"); }
    else if (o === "mult") { if (game.mult < 6) game.mult++; msg("MYSTERY:", "Bonus " + game.mult + "×", "#7dffe0"); updHud(); }
    else if (o === "frenzy") { startFrenzy(10); }
    else { if (!game.multiball) { game.lockLit = true; msg("MYSTERY:", "Lock is lit", "#7dffe0"); } else add(10000, saucer.x, saucer.y); }
    Snd.fx("award");
  }
  function startMultiball(b) {
    game.multiball = true; game.locks = 0; game.jackpots = 0; game.saveT = 12; Snd.setFast(true);
    msg("SLEEPOVER", "MULTIBALL!", "#ffd166", 2.6); Snd.fx("fanfare", true); flashMarquee(); shake = 12;
    burst(saucer.x, saucer.y, 60, ["#ffd166", "#ff7fae", "#c9b6ff", "#7dffe0", "#fff"], "star");
    b.held = 1.6; pending.push({ t: 2.2 }, { t: 3.0 });
  }
  function startFrenzy(sec) { game.frenzyT = sec; msg("HUG FRENZY!", "Double points", "#ff7fae", 2); Snd.fx("fanfare"); flashMarquee(); }
  function hitBumper(c, b) {
    c.flash = 0.18; killSkill(); add(100, c.x, c.y - 34, game.frenzyT <= 0); Snd.fx("bumper", c.i);
    burst(b.x, b.y, 6, ["#fff", "#ffd166", "#ff9cc2"]);
    if (!game.tilted && game.frenzyT <= 0 && ++game.frenzyHits >= game.frenzyNeed) { game.frenzyHits = 0; game.frenzyNeed += 10; startFrenzy(20); }
  }
  function hitSling(s, b) { s.flash = 0.15; add(30, b.x, b.y, true); Snd.fx("sling"); killSkill(); }
  function hitDrop(d, b) {
    d.on = false; d.t = 0; killSkill(); add(1000, d.ax - 10, (d.ay + d.by) / 2); game.bonus += 250; Snd.fx("drop");
    burst(d.ax, (d.ay + d.by) / 2, 10, ["#ffd166", "#fff"], "star");
    if (drops.every(function (x) { return !x.on; })) {
      Snd.fx("bank"); add(7500, 440, 490);
      if (game.multiball) { add(10000, 440, 520); }
      else if (!game.lockLit) { game.lockLit = true; msg("LOCK IS LIT", "Shoot the Sleepy Cloud", "#c9b6ff"); }
      else add(15000, 440, 520);
      setTimeout(function () { drops.forEach(function (x) { x.on = true; x.t = 0; }); Snd.fx("drop"); }, 1600);
    }
  }
  function hitHeart(b) {
    heart.flash = 0.3; killSkill(); burst(heart.x, heart.y, 12, ["#ff7fae", "#ffb3d1", "#fff"], "heart"); b.happy = 1.2;
    if (game.multiball) {
      add(game.jackpot, heart.x, heart.y - 30); msg("JACKPOT!", fmt(game.jackpot), "#ffd166", 2); Snd.fx("fanfare");
      game.jackpot += 5000; game.jackpots++; shake = 8; flashMarquee();
      if (game.jackpots === 3) msg("SUPER JACKPOT LIT", "Shoot the Sleepy Cloud", "#ffd166", 2);
      return;
    }
    game.hugs++; add(1500, heart.x, heart.y - 30); Snd.fx("combo", game.hugs);
    if (game.hugs >= 3) {
      game.hugs = 0; game.hugged.push(b.sq); game.bonus += 3000; add(15000, heart.x, heart.y - 50);
      msg("HUGGED " + b.sq.name.replace(/ the .*/, "").toUpperCase() + "!", "Here comes a new squish", "#ff9cc2", 2.2); Snd.fx("hug");
      burst(b.x, b.y, 36, ["#ff7fae", "#ffd166", "#fff", "#c9b6ff"], "heart");
      b.sq = pickSquish(); game.sq = b.sq; game.meet = b.sq; b.happy = 2;
      if (game.hugged.length % 3 === 0) { game.ebLit = true; msg("EXTRA BALL LIT", "Shoot the Sleepy Cloud", "#ffd166", 2.2); }
    }
  }

  /* =========================== ramps =========================== */
  function enterRamp(b, r) {
    killSkill();
    var v = clamp(Math.hypot(b.vx, b.vy) * 0.75, 900, 1500);
    b.ramp = { r: r, s: 0, v: v }; b.x = r.pts[0][0]; b.y = r.pts[0][1]; r.flash = 0.25; Snd.fx("launch", 0.6);
  }
  function rideRamp(b) {
    var q = b.ramp, r = q.r, L = r.L, i = 0;
    while (i < L.length - 2 && L[i + 1] < q.s) i++;
    var a = r.pts[i], c = r.pts[i + 1], seg = (L[i + 1] - L[i]) || 1, t = clamp((q.s - L[i]) / seg, 0, 1);
    var dx = (c[0] - a[0]) / seg, dy = (c[1] - a[1]) / seg;
    q.v = clamp(q.v + 1100 * dy * STEP, 600, 1700); // downhill (dy > 0 on screen) speeds up, uphill slows down
    q.s += q.v * STEP;
    b.x = a[0] + (c[0] - a[0]) * t; b.y = a[1] + (c[1] - a[1]) * t; b.vx = dx * q.v; b.vy = dy * q.v; b.spin = q.v / R * 0.5;
    if (q.s >= r.len) {
      var e = r.pts[r.pts.length - 1], p = r.pts[r.pts.length - 3], ed = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1, out = Math.min(q.v, 650);
      b.ramp = null; b.x = e[0]; b.y = e[1]; b.vx = (e[0] - p[0]) / ed * out; b.vy = (e[1] - p[1]) / ed * out; b.inside = {}; b.cool = 0.2;
      rampMade(b, r);
    }
  }
  function rampMade(b, r) {
    if (!game || game.tilted) return;
    // alternate the two ramps (each one feeds the other flipper) within 6 s to build a chain
    if (game.rampT > 0 && game.rampLast !== r.i) game.rampChain = Math.min(game.rampChain + 1, 5); else game.rampChain = 0;
    game.rampLast = r.i; game.rampT = 6; game.ramps++; game.bonus += 1000;
    var pts = 5000 + 2500 * game.rampChain + (game.multiball ? 10000 : 0);
    add(pts, b.x + (r.i ? 40 : -40), b.y - 40);
    msg(r.name + "!", game.rampChain ? "CHAIN ×" + (game.rampChain + 1) + "  +" + fmt(pts) : "+" + fmt(pts), r.cols[1], 1.4);
    Snd.fx("combo", game.rampChain + 1); burst(b.x, b.y - 10, 16, r.cols.concat("#fff"), "star"); r.flash = 0.6;
    if (game.ramps % 4 === 0) {
      if (game.mult < 6) { game.mult++; msg("RAMP MASTER!", "Bonus " + game.mult + "×", "#ffd166", 2); } else { add(15000, 290, 300); msg("RAMP MASTER!", "+15,000", "#ffd166", 2); }
      Snd.fx("award"); flashMarquee(); updHud();
    }
  }

  /* =========================== physics =========================== */
  function resolve(b, nx, ny, pen, e, vcx, vcy, kind, obj) {
    b.x += nx * pen; b.y += ny * pen;
    var rvx = b.vx - (vcx || 0), rvy = b.vy - (vcy || 0), vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;
    var tx = -ny, ty = nx, vt = rvx * tx + rvy * ty, ee = -vn < 40 ? 0 : e, out = -vn * ee;
    if (kind === "bumper" && !game.tilted) { out = 980 + -vn * 0.25; hitBumper(obj, b); }
    else if (kind === "sling" && -vn > 90 && !game.tilted) { out = Math.max(out, 1100); hitSling(obj, b); }
    else if (kind === "drop") { hitDrop(obj, b); }
    else if (kind === "heart") { hitHeart(b); }
    else if (-vn > 220) Snd.fx("rubber", -vn);
    vt *= 0.985;
    b.vx = (vcx || 0) + nx * out + tx * vt; b.vy = (vcy || 0) + ny * out + ty * vt;
    b.spin += vt / R * 0.25;
    if (-vn > 120) { b.squash = Math.min(1, b.squash + -vn / 1600); b.sqa = Math.atan2(ny, nx); }
  }
  function segHit(b, s) {
    if (!s.on) return;
    var dx = s.bx - s.ax, dy = s.by - s.ay, L2 = dx * dx + dy * dy;
    var t = clamp(((b.x - s.ax) * dx + (b.y - s.ay) * dy) / L2, 0, 1), qx = s.ax + t * dx, qy = s.ay + t * dy;
    var ex = b.x - qx, ey = b.y - qy, rr = R + s.r, d2 = ex * ex + ey * ey;
    if (d2 >= rr * rr) return;
    if (s.pass && b.vx * s.pass[0] + b.vy * s.pass[1] > 0) return;
    var d = Math.sqrt(d2), nx, ny;
    if (d < 1e-6) { var L = Math.sqrt(L2); nx = -dy / L; ny = dx / L; } else { nx = ex / d; ny = ey / d; }
    resolve(b, nx, ny, rr - d, s.e, 0, 0, s.kind, s);
  }
  function circHit(b, c) {
    var ex = b.x - c.x, ey = b.y - c.y, rr = R + c.r, d2 = ex * ex + ey * ey;
    if (d2 >= rr * rr) return;
    var d = Math.sqrt(d2) || 1e-6;
    resolve(b, ex / d, ey / d, rr - d, c.e || 0.5, 0, 0, c.kind, c);
  }
  function flipHit(b, f) {
    var ca = Math.cos(f.ang), sa = Math.sin(f.ang), tx = f.px + f.dir * f.len * ca, ty = f.py + f.len * sa;
    var dx = tx - f.px, dy = ty - f.py, L2 = dx * dx + dy * dy;
    var t = clamp(((b.x - f.px) * dx + (b.y - f.py) * dy) / L2, 0, 1), qx = f.px + t * dx, qy = f.py + t * dy;
    var ex = b.x - qx, ey = b.y - qy, rr = R + f.rp + (f.rt - f.rp) * t, d2 = ex * ex + ey * ey;
    if (d2 >= rr * rr) return;
    var d = Math.sqrt(d2) || 1e-6, L = t * f.len;
    // speed of the flipper surface at the contact point (it rotates about the pivot)
    var vcx = -f.dir * L * sa * f.av, vcy = L * ca * f.av;
    resolve(b, ex / d, ey / d, rr - d, 0.32, vcx, vcy, "flip", f);
  }
  function ballHit(a, b) {
    var ex = b.x - a.x, ey = b.y - a.y, d2 = ex * ex + ey * ey, rr = 2 * R;
    if (d2 >= rr * rr || a.held || b.held || a.ramp || b.ramp) return;
    var d = Math.sqrt(d2) || 1e-6, nx = ex / d, ny = ey / d, pen = (rr - d) / 2;
    a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen;
    var vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (vn >= 0) return;
    var j = -vn * 0.95; a.vx -= nx * j; a.vy -= ny * j; b.vx += nx * j; b.vy += ny * j;
    if (-vn > 200) Snd.fx("rubber", -vn * 2);
  }
  function stepFlippers() {
    flips.forEach(function (f) {
      var on = f.pressed && game && !game.tilted, tgt = on ? f.up : f.rest, sp = on ? 30 : 17, na = f.ang;
      if (f.ang > tgt) na = Math.max(tgt, f.ang - sp * STEP); else if (f.ang < tgt) na = Math.min(tgt, f.ang + sp * STEP);
      f.av = (na - f.ang) / STEP; f.ang = na;
    });
  }
  function stepBall(b) {
    if (b.held > 0) return;
    if (b.ramp) { rideRamp(b); return; }
    b.vy += G * STEP;
    var sp = b.vx * b.vx + b.vy * b.vy; if (sp > VMAX * VMAX) { var k = VMAX / Math.sqrt(sp); b.vx *= k; b.vy *= k; }
    b.x += b.vx * STEP; b.y += b.vy * STEP;
    // plunger tip
    if (b.x > 548 && b.y > PLY - 30) { var tip = PLY + plunger.pull * 34; if (b.y + R > tip) { b.y = tip - R; if (b.vy > 0) b.vy = -b.vy * 0.15; b.vx = 0; } }
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if ((s.ax < s.bx ? s.ax : s.bx) - 24 > b.x || (s.ax > s.bx ? s.ax : s.bx) + 24 < b.x || (s.ay < s.by ? s.ay : s.by) - 24 > b.y || (s.ay > s.by ? s.ay : s.by) + 24 < b.y) continue;
      segHit(b, s);
    }
    for (var j = 0; j < circles.length; j++) circHit(b, circles[j]);
    if (b.y > 820) { flipHit(b, flips[0]); flipHit(b, flips[1]); }
    // sensors
    for (var k2 = 0; k2 < sensors.length; k2++) {
      var s2 = sensors[k2], dx = b.x - s2.x, dy = b.y - s2.y, inn = dx * dx + dy * dy < s2.r * s2.r;
      if (s2.kind === "saucer") { if (dx * dx + dy * dy < 13 * 13 && b.cool <= 0 && game) capture(b); continue; }
      if (inn && !b.inside[k2]) { b.inside[k2] = 1; onSensor(b, s2); } else if (!inn && b.inside[k2]) b.inside[k2] = 0;
    }
  }
  /* Table slope. Lowering a real table's angle scales gravity by k; with every kick scaled by sqrt(k) the ball follows
     exactly the same paths, only slower. That is the same as running the ball's world at PACE = sqrt(k) speed, so the
     whole table plays slower while the lanes, ramps and skill shot stay where they are. 1 = the original (steep) table;
     0.72 is like gravity at about half (flatter again on 2026-12-12; was 0.78). Timers (ball save, saucer hold) stay in real time. */
  var PACE = 0.72, physAcc = 0;
  function physics(dt) {
    physAcc += dt * PACE;
    var n = Math.floor(physAcc / STEP); physAcc -= n * STEP;
    for (var s = 0; s < n; s++) {
      stepFlippers();
      for (var i = 0; i < balls.length; i++) stepBall(balls[i]);
      for (var a = 0; a < balls.length; a++) for (var c = a + 1; c < balls.length; c++) ballHit(balls[a], balls[c]);
    }
  }

  /* =========================== game flow =========================== */
  function tick(dt) {
    time += dt;
    if (!game) return;
    // plunger
    var inLane = balls.some(function (b) { return b.lane && b.x > 548 && b.y > PLY - 60; });
    if (plunger.held && inLane) { var p0 = plunger.pull; plunger.pull = Math.min(1, plunger.pull + dt / 0.9); if (Math.floor(p0 * 10) !== Math.floor(plunger.pull * 10)) Snd.fx("pull", plunger.pull); }
    else if (!plunger.held && plunger.pull > 0) {
      var p = plunger.pull; plunger.pull = 0;
      balls.forEach(function (b) { if (b.lane && b.x > 548 && b.y > PLY - 70) { b.vy = -launchSpeed(p); b.launchT = time; b.lane = false; game.skillLive = true; } });
      Snd.fx("launch", p);
    }
    if (inLane && !plunger.held && game.skillLive) game.skillLane = Math.floor(time / 0.45) % 3;
    // ball save starts once the ball is on the table
    balls.forEach(function (b) { if (game.saveArmed && b.y < 600 && b.x < 548) { game.saveArmed = false; if (!game.multiball) game.saveT = Math.max(game.saveT, 8); } });
    // physics
    physics(dt);
    // held balls (saucer)
    for (var i = balls.length - 1; i >= 0; i--) {
      var b = balls[i];
      b.cool -= dt; b.happy -= dt; b.squash *= Math.pow(0.0015, dt); b.spin *= Math.pow(0.35, dt);
      b.rot += b.spin * dt; if (Math.abs(b.spin) < 1) { b.rot = Math.atan2(Math.sin(b.rot), Math.cos(b.rot)); b.rot *= Math.pow(0.12, dt); }
      if (b.held > 0) {
        b.held -= dt;
        if (b.held <= 0) {
          if (b.lock) { balls.splice(i, 1); game.sq = null; serve(); continue; }
          b.vx = rnd(300, 360); b.vy = rnd(380, 440); b.cool = 0.6; Snd.fx("kick"); shake = 3;
        }
      }
      if (!isFinite(b.x) || !isFinite(b.y) || !isFinite(b.vx) || !isFinite(b.vy)) { b.x = 300; b.y = 450; b.vx = 0; b.vy = 0; b.held = 0; }
      if (b.y > H + 40) { balls.splice(i, 1); drained(); }
    }
    for (var q = pending.length - 1; q >= 0; q--) {
      pending[q].t -= dt;
      if (pending[q].t <= 0) { pending.splice(q, 1); var nb = newBall(saucer.x, saucer.y, 0, 0); nb.held = 0.5; Snd.fx("saucer"); }
    }
    // timers
    if (game.saveT > 0) game.saveT -= dt;
    if (game.comboT > 0) { game.comboT -= dt; if (game.comboT <= 0) game.combo = 0; }
    if (game.rampT > 0) { game.rampT -= dt; if (game.rampT <= 0) game.rampChain = 0; }
    RAMPS.forEach(function (r) { if (r.flash > 0) r.flash -= dt; });
    if (game.frenzyT > 0) game.frenzyT -= dt;
    if (game.superSpinT > 0) game.superSpinT -= dt;
    game.tilt = Math.max(0, game.tilt - dt * 0.45);
    if (game.multiball && balls.length + pending.length <= 1) { game.multiball = false; Snd.setFast(false); msg("MULTIBALL OVER", "", "#c9b6ff", 1.4); }
    spinner.ang += spinner.av * dt; spinner.av *= Math.pow(0.25, dt);
    bumpers.forEach(function (c) { c.flash = Math.max(0, c.flash - dt); });
    heart.flash = Math.max(0, heart.flash - dt); slingL.flash = Math.max(0, slingL.flash - dt); slingR.flash = Math.max(0, slingR.flash - dt);
    drops.forEach(function (d) { d.t += dt; });
    if (game.ending > 0) { game.ending -= dt; if (game.ending <= 0) afterBonus(); }
  }
  // plunger power -> launch speed: weak pulls fall back, a medium pull (about 25-70%) drops into the top lanes, a full pull orbits
  var LV = [1500, 1830, 1975, 2750];
  function launchSpeed(p) { return p < 0.25 ? LV[0] + (LV[1] - LV[0]) * p / 0.25 : p < 0.7 ? LV[1] + (LV[2] - LV[1]) * (p - 0.25) / 0.45 : LV[2] + (LV[3] - LV[2]) * (p - 0.7) / 0.3; }
  function drained() {
    if (game.multiball && game.saveT > 0 && !game.tilted) { var mb = newBall(PLX, PLY - 120, 0, -2400); mb.launchT = time; msg("BALL SAVED!", "", "#7dffe0", 1); Snd.fx("save"); return; }
    if (balls.length + pending.length > 0) { Snd.fx("rubber", 900); return; }
    if (game.saveT > 0 && !game.tilted) {
      game.saveT = 0; msg("BALL SAVED!", "", "#7dffe0", 1.6); Snd.fx("save");
      var b = newBall(PLX, PLY - 120, 0, 0, game.sq); b.lane = false; b.launchT = time; b.vy = -2400; game.skillLive = false;
      return;
    }
    Snd.fx("drain"); game.multiball = false; Snd.setFast(false); game.frenzyT = 0; game.superSpinT = 0;
    var bonus = game.tilted ? 0 : game.bonus * game.mult;
    game.pendingBonus = bonus;
    msg(game.tilted ? "TILT" : "BONUS " + fmt(game.bonus), game.tilted ? "No bonus" : "× " + game.mult + " = " + fmt(bonus), game.tilted ? "#ff6b6b" : "#ffd166", 2.4);
    if (bonus) { var k = 0, iv = setInterval(function () { Snd.fx("tick"); if (++k > 8) clearInterval(iv); }, 120); }
    game.ending = 2.4;
  }
  function afterBonus() {
    add(game.pendingBonus || 0, null, null, true); game.pendingBonus = 0;
    game.bonus = 0; game.mult = 1; game.tilted = false; game.tilt = 0; game.combo = 0;
    if (game.extra > 0) { game.extra--; msg("SHOOT AGAIN!", "", "#ffd166", 1.6); game.sq = null; serve(); updHud(); return; }
    if (game.ball >= game.maxBall) { gameOver(); return; }
    game.ball++; game.sq = null; game.kickback = true; game.saveT = 0; serve(); updHud();
  }
  function gameOver() {
    running = false; Snd.fx("over"); Snd.stop();
    var s = game.score, hugs = game.hugged.length, newBest = s > best.score;
    if (newBest) best.score = s; if (hugs > best.hugs) best.hugs = hugs; save("sf_pin_best", best);
    $("overText").innerHTML = "Score: <b style='color:#ffd166'>" + fmt(s) + "</b>" + (newBest && s > 0 ? "<br>🎉 New high score!" : "<br>Best: " + fmt(best.score)) +
      (hugs ? "<br>You hugged " + hugs + " squish" + (hugs > 1 ? "es" : "") + ":" : "<br>Hit the heart 3 times to hug a squish!");
    $("overGot").innerHTML = game.hugged.map(function (q) { return window.squishSVG ? window.squishSVG(q, "happy") : ""; }).join("");
    $("nameForm").hidden = !(s > 0); $("nameMsg").textContent = ""; $("nameIn").value = load("sf_pin_name", "");
    if (window.showMeet) showMeet(game.hugged[game.hugged.length - 1] || game.meet, "pinball");
    $("over").hidden = false; updBest(); track({ ev: "pin_over" });
    setTimeout(function () { try { (s > 0 ? $("nameIn") : $("againBtn")).focus({ preventScroll: true }); } catch (e) {} }, 50);
  }

  /* =========================== leaderboard ===========================
     Same rules as the Dream Catcher board: nickname letters/numbers/spaces, max 10, no bad words (the server checks again
     and has the final say), and one save per game via a one-time ticket fetched when the game starts. */
  var BAD_SUB = ["fuck","fuk","fck","fvck","phuck","shit","cunt","bitch","whore","slut","pusy","penis","vagina","porn","nazi",
    "hitler","retard","twat","wank","bastard","boob","tits","dildo","jiz","horny","sexy","niga","niger","nigr","fagot","molest",
    "suicide","orgasm","nude","naked","milf","cocaine","kkk","killyou","killurself","killyourself","stfu","wtf","omfg","bulshit",
    "ashole","dumbas","jackas","motherf","bdsm","hentai","xxx","boner","sperm","testicle","scrotum","clit"];
  var BAD_WORD = ["ass","as","arse","cum","fag","sex","tit","rape","kys","damn","hel","crap","pis","poo","but","hoe","die","kil",
    "hate","stupid","idiot","dumb","loser","ugly","fat","dick","dik","cock","cok","pedo","anal","anus","semen","weed","fart","mf"];
  var LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", 9: "g" };
  function cleanName(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 10); }
  function badName(name) {
    var n = name.toLowerCase().replace(/[0-9]/g, function (d) { return LEET[d] || d; }), joined = n.replace(/ /g, ""), sq = joined.replace(/(.)\1+/g, "$1");
    if (BAD_SUB.some(function (w) { return joined.indexOf(w) > -1 || sq.indexOf(w) > -1; })) return true;
    return n.split(" ").concat([joined]).map(function (w) { return w.replace(/(.)\1+/g, "$1"); }).some(function (w) { return BAD_WORD.indexOf(w) > -1 || BAD_WORD.indexOf(w.replace(/s$/, "")) > -1; });
  }
  function renderBoard(top, mine) {
    var el = $("board"); el.textContent = "";
    if (!top || !top.length) { var e = document.createElement("li"); e.className = "empty"; e.textContent = "No scores yet. Be the first!"; el.appendChild(e); return; }
    top.slice(0, 10).forEach(function (r, i) {
      var li = document.createElement("li"), nm = document.createElement("span"), pt = document.createElement("b");
      nm.textContent = (i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : (i + 1) + ". ") + r.n; // textContent: names are never HTML
      pt.textContent = fmt(r.p) + (r.h ? " · " + r.h + " 💗" : "");
      if (mine && r.n === mine.n && r.p === mine.p) li.className = "me";
      li.appendChild(nm); li.appendChild(pt); el.appendChild(li);
    });
  }
  function loadBoard(mine) {
    var url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return;
    sfJSON(url + "?pboard=1&t=" + Date.now()).then(function (d) { renderBoard(d.top, mine); })
      .catch(function () { $("boardSub").textContent = "Couldn't load the leaderboard right now."; });
  }
  function getTicket() {
    var g = game; if (g) g.ticket = null;
    var url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url || !g) return Promise.resolve(null);
    return sfJSON(url + "?game=1&t=" + Date.now()).then(function (d) { if (d && d.t && game === g) g.ticket = d.t; return g.ticket; }).catch(function () { return null; });
  }
  $("nameIn").addEventListener("input", function () {
    var v = this.value, c = v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").replace(/ {2,}/g, " ").slice(0, 10);
    if (c !== v) this.value = c; $("nameMsg").textContent = "";
  });
  $("nameForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!game || game.sent || !(game.score > 0)) return;
    var name = cleanName($("nameIn").value); $("nameIn").value = name;
    if (!name) { $("nameMsg").textContent = "Type a nickname first (letters and numbers)."; return; }
    if (badName(name)) { $("nameMsg").textContent = "Please pick a different nickname."; return; }
    if (!game.ticket) {
      $("nameMsg").textContent = "Connecting to the leaderboard…";
      getTicket().then(function (t) { $("nameMsg").textContent = t ? "Ready! Press Save again." : "Couldn't reach the leaderboard. Check your internet and try again."; });
      return;
    }
    game.sent = true; save("sf_pin_name", name);
    var t = game.ticket; game.ticket = null;
    track({ pboard: { name: name, pts: Math.round(game.score), hugs: game.hugged.length, t: t } });
    track({ ev: "pin_board" });
    $("nameForm").hidden = true; $("nameMsg").textContent = "Saved! Check the leaderboard below the game.";
    var mine = { n: name, p: Math.round(game.score) };
    setTimeout(function () { loadBoard(mine); }, 2500);
    setTimeout(function () { try { $("againBtn").focus({ preventScroll: true }); } catch (x) {} }, 50);
  });
  function nudge() {
    if (!game || !running || game.tilted) return;
    var dir = Math.random() < 0.5 ? -1 : 1;
    balls.forEach(function (b) { if (!b.held && !b.lane) { b.vx += dir * rnd(90, 150); b.vy -= rnd(150, 230); } });
    shake = 7; Snd.fx("nudge"); game.tilt += 1;
    if (game.tilt > 3.1) { game.tilted = true; msg("TILT", "", "#ff6b6b", 3); Snd.fx("tilt"); game.saveT = 0; }
    else if (game.tilt > 2.05) { msg("DANGER", "", "#ff9a5c", 1); Snd.fx("warn"); }
  }
  function track(ev) {
    var url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return;
    try { fetch(url, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify(ev) }).catch(function () {}); } catch (e) {}
  }

  /* =========================== drawing ===========================
     This flat 2D table is the fallback. When pinball3d.js loads it draws the table in 3D and only drawOverlay() is used here. */
  var R3 = null;
  var PINK = "#ff7fae", GOLD = "#ffd166", MINT = "#7dffe0", LILAC = "#c9b6ff";
  function rrect(x, c, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function heartPath(c, x, y, s) {
    c.beginPath(); c.moveTo(x, y + s * 0.35);
    c.bezierCurveTo(x - s * 1.1, y - s * 0.35, x - s * 0.55, y - s * 1.05, x, y - s * 0.45);
    c.bezierCurveTo(x + s * 0.55, y - s * 1.05, x + s * 1.1, y - s * 0.35, x, y + s * 0.35); c.closePath();
  }
  function star(c, x, y, r1, r2, n) { c.beginPath(); for (var i = 0; i < n * 2; i++) { var a = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? r2 : r1; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); }
  function txt(c, s, x, y, size, col, align, wt) { c.font = (wt || 800) + " " + size + 'px "Baloo 2", system-ui, sans-serif'; c.textAlign = align || "center"; c.textBaseline = "middle"; c.fillStyle = col; c.fillText(s, x, y); }
  // inserts: positions of the lamps on the playfield
  var INS = {
    hug: LANES.map(function (x, i) { return { x: x, y: 190, t: "HUG"[i] }; }),
    mult: [2, 3, 4, 5, 6].map(function (m, i) { return { x: 216 + i * 32, y: 790, t: m + "×" }; }),
    lock: [0, 1, 2].map(function (i) { return { x: 118 + i * 21, y: 482 }; }),
    eb: { x: 168, y: 440 }, kick: { x: 32, y: 850 }, again: { x: 280, y: 862 }, jack: { x: 290, y: 615 },
    orbL: { x: 37, y: 560 }, orbR: { x: 524, y: 560 }, drop: { x: 425, y: 490 }, hugDots: [-22, 0, 22]
  };
  function lamp(c, x, y, r, col, on, label, lsize) {
    c.save();
    if (on) { c.shadowColor = col; c.shadowBlur = 16; }
    var g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    if (on) { g.addColorStop(0, "#fff"); g.addColorStop(0.45, col); g.addColorStop(1, col); } else { g.addColorStop(0, "rgba(255,255,255,.18)"); g.addColorStop(1, "rgba(255,255,255,.06)"); }
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill(); c.restore();
    c.strokeStyle = on ? "rgba(255,255,255,.8)" : "rgba(255,255,255,.22)"; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.stroke();
    if (label) txt(c, label, x, y + 1, lsize || r * 1.05, on ? "#3a1d52" : "rgba(255,255,255,.45)");
  }
  function arrow(c, x, y, ang, col, on) {
    c.save(); c.translate(x, y); c.rotate(ang);
    if (on) { c.shadowColor = col; c.shadowBlur = 14; }
    c.fillStyle = on ? col : "rgba(255,255,255,.1)"; c.strokeStyle = on ? "#fff" : "rgba(255,255,255,.25)"; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(0, -16); c.lineTo(12, 4); c.lineTo(4, 2); c.lineTo(4, 14); c.lineTo(-4, 14); c.lineTo(-4, 2); c.lineTo(-12, 4); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
  function buildStatic() {
    staticC.width = cv.width; staticC.height = cv.height;
    var c = staticC.getContext("2d"); c.setTransform(scale, 0, 0, scale, 0, 0);
    // playfield
    var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#3d2b70"); g.addColorStop(0.45, "#5a3a8e"); g.addColorStop(0.8, "#4a3180"); g.addColorStop(1, "#2a1d52");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    [[150, 300, 260, "rgba(255,127,174,.22)"], [460, 640, 240, "rgba(125,255,224,.12)"], [290, 780, 300, "rgba(255,209,102,.10)"], [300, 120, 220, "rgba(201,182,255,.2)"]].forEach(function (b) {
      var rg = c.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]); rg.addColorStop(0, b[3]); rg.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = rg; c.fillRect(0, 0, W, H);
    });
    // stars sprinkled (fixed seed)
    var sd = 7; function sr() { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }
    for (var i = 0; i < 70; i++) { var x = 20 + sr() * 520, y = 30 + sr() * 900, r = 1 + sr() * 2.2; c.fillStyle = "rgba(255,255,255," + (0.25 + sr() * 0.4) + ")"; star(c, x, y, r * 1.8, r * 0.7, 4); c.fill(); }
    // clouds
    function cloud(x, y, s, a) { c.fillStyle = "rgba(255,255,255," + a + ")"; [[0, 0, 1], [-0.9, 0.2, 0.7], [0.9, 0.2, 0.72], [0.4, -0.45, 0.65], [-0.4, -0.35, 0.6]].forEach(function (p) { c.beginPath(); c.arc(x + p[0] * s, y + p[1] * s, p[2] * s, 0, 6.283); c.fill(); }); }
    cloud(150, 690, 34, 0.06); cloud(420, 680, 30, 0.06); cloud(290, 470, 40, 0.05);
    // plunger lane + orbit channels darker
    c.fillStyle = "rgba(20,12,40,.45)"; c.fillRect(548, 300, 42, 710);
    c.fillStyle = "rgba(20,12,40,.25)"; c.fillRect(12, 335, 50, 235); c.fillRect(500, 405, 48, 165);
    // logo
    c.save(); c.translate(280, 690); c.rotate(-0.06);
    txt(c, "SQUISH", 0, -18, 52, "rgba(178,61,109,.55)"); txt(c, "SQUISH", -2, -21, 52, "rgba(255,227,239,.5)");
    txt(c, "PINBALL", 0, 26, 40, "rgba(178,61,109,.5)"); txt(c, "PINBALL", -2, 23, 40, "rgba(255,209,102,.45)"); c.restore();
    // labels
    c.save(); c.translate(32, 790); c.rotate(-Math.PI / 2); txt(c, "KICKBACK", 0, 0, 12, "rgba(255,255,255,.4)"); c.restore(); txt(c, "SLEEPY CLOUD", 125, 405, 12, "rgba(201,182,255,.7)");
    txt(c, "SHOOT AGAIN", 280, 883, 11, "rgba(255,255,255,.35)"); txt(c, "JACKPOT", 290, 640, 11, "rgba(255,209,102,.5)");
    c.save(); c.translate(37, 420); c.rotate(-Math.PI / 2); txt(c, "SPINNER", 0, 0, 12, "rgba(255,255,255,.35)"); c.restore();
    c.save(); c.translate(569, 700); c.rotate(-Math.PI / 2); txt(c, "LAUNCH ✦ LAUNCH", 0, 0, 13, "rgba(255,255,255,.25)"); c.restore();
    // inlane / outlane floor stripes
    c.strokeStyle = "rgba(255,255,255,.07)"; c.lineWidth = 2;
    for (var k = 0; k < 6; k++) { c.beginPath(); c.moveTo(14, 930 + k * 12); c.lineTo(50, 930 + k * 12); c.moveTo(510, 930 + k * 12); c.lineTo(546, 930 + k * 12); c.stroke(); }
    // rails and walls
    c.lineCap = "round"; c.lineJoin = "round";
    segs.forEach(function (s) {
      if (s.kind === "drop" || s.kind === "sling") return;
      c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = s.r * 2 + 2; c.beginPath(); c.moveTo(s.ax + 2, s.ay + 3); c.lineTo(s.bx + 2, s.by + 3); c.stroke();
    });
    segs.forEach(function (s) {
      if (s.kind === "drop" || s.kind === "sling") return;
      var col = s.kind === "gate" || s.kind === "deflect" ? "#ffd166" : s.kind === "post" ? "#ffb3d1" : "#e9dcff";
      c.strokeStyle = col; c.lineWidth = s.r * 2; c.beginPath(); c.moveTo(s.ax, s.ay); c.lineTo(s.bx, s.by); c.stroke();
      c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = Math.max(1, s.r * 0.6); c.beginPath(); c.moveTo(s.ax - 0.7, s.ay - 0.7); c.lineTo(s.bx - 0.7, s.by - 0.7); c.stroke();
    });
    // sling bodies
    [SL, SR].forEach(function (t) {
      c.fillStyle = "rgba(255,179,209,.35)"; c.beginPath(); c.moveTo(t[0][0], t[0][1]); c.lineTo(t[1][0], t[1][1]); c.lineTo(t[2][0], t[2][1]); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.5)"; star(c, (t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3 + 4, 9, 4, 5); c.fill();
    });
    // saucer hole
    var sg = c.createRadialGradient(saucer.x, saucer.y, 2, saucer.x, saucer.y, 22); sg.addColorStop(0, "#0d0820"); sg.addColorStop(0.7, "#2a1d52"); sg.addColorStop(1, "rgba(201,182,255,.6)");
    c.fillStyle = sg; c.beginPath(); c.arc(saucer.x, saucer.y, 21, 0, 6.283); c.fill();
    cloud(saucer.x - 4, saucer.y - 22, 9, 0.85);
    // drop target slots
    drops.forEach(function (d) { c.fillStyle = "rgba(10,6,25,.6)"; rrect(d.ax - 7, c, d.ay - 2, 12, d.by - d.ay + 4, 4); c.fill(); });
  }
  function drawFlipper(c, f) {
    var ca = Math.cos(f.ang), sa = Math.sin(f.ang), tx = f.px + f.dir * f.len * ca, ty = f.py + f.len * sa;
    var nx = -(ty - f.py) / f.len, ny = (tx - f.px) / f.len;
    function shape(ox, oy) {
      c.beginPath();
      c.moveTo(f.px + nx * f.rp + ox, f.py + ny * f.rp + oy); c.lineTo(tx + nx * f.rt + ox, ty + ny * f.rt + oy);
      c.arc(tx + ox, ty + oy, f.rt, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
      c.lineTo(f.px - nx * f.rp + ox, f.py - ny * f.rp + oy);
      c.arc(f.px + ox, f.py + oy, f.rp, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true); c.closePath();
    }
    c.fillStyle = "rgba(0,0,0,.35)"; shape(3, 5); c.fill();
    var g = c.createLinearGradient(f.px, f.py - 14, f.px, f.py + 14); g.addColorStop(0, "#fff"); g.addColorStop(1, "#ffc2da");
    c.fillStyle = g; shape(0, 0); c.fill(); c.strokeStyle = "#ff5c97"; c.lineWidth = 3; c.stroke();
    c.fillStyle = "#ff5c97"; c.beginPath(); c.arc(f.px, f.py, 5, 0, 6.283); c.fill();
  }
  function drawRamp(c, r, gm, blink) {
    function line(p, col, w) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]); c.stroke(); }
    c.save(); c.lineCap = "round"; c.lineJoin = "round";
    // shadow on the playfield, then posts every ~110 px, then the two wire rails
    c.translate(6, 10); line(r.railA, "rgba(10,5,25,.22)", 5); line(r.railB, "rgba(10,5,25,.22)", 5); c.translate(-6, -10);
    for (var d = 60; d < r.len - 40; d += 110) {
      var k = 0; while (k < r.L.length - 1 && r.L[k] < d) k++;
      var a = r.railA[k], b = r.railB[k];
      c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 2; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
    var glow = r.flash > 0;
    if (glow) { c.shadowColor = r.cols[1]; c.shadowBlur = 18; }
    line(r.railA, glow ? "#fff" : r.cols[0], 4); line(r.railB, glow ? "#fff" : r.cols[1], 4);
    c.shadowBlur = 0; line(r.railA, "rgba(255,255,255,.55)", 1.2); line(r.railB, "rgba(255,255,255,.55)", 1.2);
    // mouth: a lit arrow that blinks mint when this ramp continues a chain
    var m = r.pts[0], n = r.pts[3], ang = Math.atan2(n[1] - m[1], n[0] - m[0]) + Math.PI / 2;
    var next = gm.rampT > 0 && gm.rampLast !== r.i;
    arrow(c, m[0], m[1] + 26, ang, next ? MINT : r.cols[0], next ? blink : !!game);
    c.fillStyle = "rgba(29,20,51,.75)"; rrect(m[0] - 14, c, m[1] - 6, 28, 8, 4); c.fill(); c.strokeStyle = r.cols[0]; c.lineWidth = 2; c.stroke();
    c.restore();
  }
  function drawBall(c, b) {
    var s = R * 3.0, up = b.ramp ? 1.18 : 1;
    c.fillStyle = b.ramp ? "rgba(10,5,25,.25)" : "rgba(10,5,25,.35)"; c.beginPath(); c.ellipse(b.x + (b.ramp ? 7 : 4), b.y + (b.ramp ? 12 : 7), R * 1.05, R * 0.8, 0, 0, 6.283); c.fill();
    c.save(); c.translate(b.x, b.y); if (up !== 1) c.scale(up, up);
    if (b.squash > 0.02) { var q = Math.min(0.38, b.squash * 0.38); c.rotate(b.sqa); c.scale(1 - q, 1 + q * 0.6); c.rotate(-b.sqa); }
    c.rotate(b.rot);
    var im = artFor(b.sq, b.happy > 0 ? "happy" : "open");
    if (im.ready) c.drawImage(im, -s / 2, -s / 2 - 1, s, s);
    else { c.fillStyle = b.sq.body || PINK; c.beginPath(); c.arc(0, 0, R, 0, 6.283); c.fill(); }
    c.restore();
  }
  function draw() {
    var c = cx, gm = game || {};
    if (R3) {
      try { R3.draw(); } catch (e) { console.error(e); drop3d(); return; }
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.setTransform(scale, 0, 0, scale, 0, 0);
      drawOverlay(c, gm, Math.floor(time * 6) % 2 === 0, R3.project); return;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    var sx = shake > 0.3 ? rnd(-shake, shake) * scale : 0, sy = shake > 0.3 ? rnd(-shake, shake) * scale : 0;
    c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(staticC, sx, sy);
    c.setTransform(scale, 0, 0, scale, sx, sy);
    var blink = Math.floor(time * 6) % 2 === 0, slow = Math.floor(time * 2.5) % 2 === 0;
    // lamps
    INS.hug.forEach(function (l, i) {
      var skill = gm.skillLive && gm.skillLane === i && balls.some(function (b) { return b.lane; });
      lamp(c, l.x, l.y, 13, skill ? GOLD : PINK, gm.lanes && gm.lanes[i] || skill && blink, l.t, 15);
    });
    INS.mult.forEach(function (l, i) { lamp(c, l.x, l.y, 12, GOLD, gm.mult >= i + 2, l.t, 11); });
    INS.lock.forEach(function (l, i) { lamp(c, l.x, l.y, 7, LILAC, gm.locks > i || gm.lockLit && gm.locks === i && blink); });
    lamp(c, INS.eb.x, INS.eb.y, 11, GOLD, gm.ebLit && blink, "EB", 10);
    lamp(c, INS.kick.x, INS.kick.y, 10, MINT, gm.kickback);
    lamp(c, INS.again.x, INS.again.y, 9, MINT, gm.saveT > 0 && (gm.saveT > 2 || blink) || gm.extra > 0);
    arrow(c, INS.jack.x, INS.jack.y, 0, GOLD, gm.multiball && blink);
    arrow(c, INS.orbL.x, INS.orbL.y, 0, gm.comboT > 0 ? MINT : PINK, gm.comboT > 0 ? blink : slow && !!game);
    arrow(c, INS.orbR.x, INS.orbR.y, 0, gm.comboT > 0 ? MINT : PINK, gm.comboT > 0 ? blink : !slow && !!game);
    arrow(c, INS.drop.x, INS.drop.y, Math.PI / 2, LILAC, gm.lockLit !== true && blink && !!game && !gm.multiball);
    INS.hugDots.forEach(function (dx, i) { c.save(); c.translate(heart.x + dx, heart.y + 26); heartPath(c, 0, 0, 6); c.fillStyle = gm.hugs > i ? PINK : "rgba(255,255,255,.15)"; c.fill(); c.restore(); });
    // saucer glow when something is waiting there
    if (gm.lockLit || gm.ebLit || gm.multiball && gm.jackpots >= 3) { c.save(); c.globalAlpha = 0.35 + 0.3 * Math.sin(time * 8); c.strokeStyle = gm.ebLit ? GOLD : LILAC; c.lineWidth = 4; c.beginPath(); c.arc(saucer.x, saucer.y, 24, 0, 6.283); c.stroke(); c.restore(); }
    // spinner
    var sw = Math.abs(Math.cos(spinner.ang)) * 22 + 2;
    c.fillStyle = "#e9dcff"; c.fillRect(spinner.x - sw, spinner.y - 3, sw * 2, 6); c.fillStyle = gm.superSpinT > 0 ? MINT : PINK; c.fillRect(spinner.x - sw, spinner.y - 1, sw * 2, 2);
    c.fillStyle = "#fff"; c.beginPath(); c.arc(12 + 3, spinner.y, 3, 0, 6.283); c.arc(62 - 3, spinner.y, 3, 0, 6.283); c.fill();
    // slings
    [slingL, slingR].forEach(function (s) {
      var f = s.flash > 0, mx = (s.ax + s.bx) / 2, my = (s.ay + s.by) / 2, off = f ? 5 : 0, nx = s.side ? -0.9 : 0.9, ny = -0.43;
      c.strokeStyle = f ? "#fff" : "#ff7fae"; c.lineWidth = 9; c.lineCap = "round";
      c.beginPath(); c.moveTo(s.ax, s.ay); c.quadraticCurveTo(mx + nx * off, my + ny * off, s.bx, s.by); c.stroke();
      if (f) { c.save(); c.shadowColor = PINK; c.shadowBlur = 20; c.stroke(); c.restore(); }
    });
    // drop targets
    drops.forEach(function (d) {
      if (!d.on) return;
      var pop = Math.min(1, d.t / 0.15), y0 = d.ay, h = d.by - d.ay;
      c.save(); c.translate(d.ax, y0 + h / 2); c.scale(pop, 1);
      c.fillStyle = "#ffd166"; rrect(-6, c, -h / 2, 12, h, 4); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = "#fff"; star(c, 0, 0, 6, 2.6, 5); c.fill(); c.restore();
    });
    // bumpers
    bumpers.forEach(function (bp, i) {
      var f = bp.flash > 0, sc = f ? 1.1 : 1, cols = [["#ffb3d1", "#ff5c97"], ["#c9b6ff", "#8f73e6"], ["#a8f5e0", "#3fc9a8"]][i];
      c.save(); c.translate(bp.x, bp.y); c.scale(sc, sc);
      c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.arc(3, 6, bp.r + 2, 0, 6.283); c.fill();
      if (f || gm.frenzyT > 0) { c.shadowColor = cols[1]; c.shadowBlur = f ? 30 : 12; }
      c.fillStyle = cols[1]; c.beginPath(); c.arc(0, 0, bp.r + 2, 0, 6.283); c.fill(); c.shadowBlur = 0;
      var g = c.createRadialGradient(-8, -10, 2, 0, 0, bp.r); g.addColorStop(0, "#fff"); g.addColorStop(0.5, f ? "#fff" : cols[0]); g.addColorStop(1, cols[0]);
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, bp.r - 4, 0, 6.283); c.fill();
      // marshmallow face
      c.fillStyle = "#3a2e45"; c.beginPath(); c.arc(-7, -2, 2.6, 0, 6.283); c.arc(7, -2, 2.6, 0, 6.283); c.fill();
      c.strokeStyle = "#3a2e45"; c.lineWidth = 2; c.beginPath(); if (f) c.arc(0, 4, 5, 0, Math.PI); else c.arc(0, 3, 3.5, 0.2, Math.PI - 0.2); c.stroke();
      c.fillStyle = "rgba(255,127,174,.6)"; c.beginPath(); c.arc(-12, 5, 3, 0, 6.283); c.arc(12, 5, 3, 0, 6.283); c.fill();
      c.restore();
    });
    // heart target
    c.save(); var hb = heart.flash > 0 ? 1.18 : 1 + 0.04 * Math.sin(time * 4);
    if (gm.multiball || heart.flash > 0) { c.shadowColor = gm.multiball ? GOLD : PINK; c.shadowBlur = 22; }
    c.translate(heart.x, heart.y + 4); c.scale(hb, hb); heartPath(c, 0, 0, 20);
    var hg = c.createLinearGradient(0, -20, 0, 10); hg.addColorStop(0, "#ffd1e3"); hg.addColorStop(1, gm.multiball ? "#ffb02e" : "#ff4f8f");
    c.fillStyle = hg; c.fill(); c.shadowBlur = 0; c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke(); c.restore();
    // plunger
    var py = PLY + plunger.pull * 34;
    c.strokeStyle = "#cbbde6"; c.lineWidth = 2; c.beginPath();
    for (var k = 0; k <= 10; k++) { var yy = py + 6 + k * (1000 - py - 6) / 10; c.lineTo(k % 2 ? 560 : 578, yy); } c.stroke();
    c.fillStyle = "#ff5c97"; rrect(554, c, py, 30, 9, 4); c.fill();
    if (plunger.pull > 0) { c.fillStyle = "rgba(255,255,255,.15)"; c.fillRect(551, 760, 6, 200); c.fillStyle = plunger.pull > 0.9 ? GOLD : MINT; c.fillRect(551, 960 - plunger.pull * 200, 6, plunger.pull * 200); }
    // flippers + balls
    flips.forEach(function (f) { drawFlipper(c, f); });
    balls.forEach(function (b) { if (!b.ramp) drawBall(c, b); });
    // ramps sit above the playfield; the Cloud Loop crosses over the Rainbow Ramp
    drawRamp(c, RAMPS[0], gm, blink); balls.forEach(function (b) { if (b.ramp && b.ramp.r === RAMPS[0]) drawBall(c, b); });
    drawRamp(c, RAMPS[1], gm, blink); balls.forEach(function (b) { if (b.ramp && b.ramp.r === RAMPS[1]) drawBall(c, b); });
    // particles
    parts.forEach(function (p) {
      var a = 1 - p.t / p.life; if (a <= 0) return; c.globalAlpha = a; c.fillStyle = p.c;
      if (p.k === "heart") { c.save(); c.translate(p.x, p.y); c.rotate(p.rot * 0.2); heartPath(c, 0, 0, 6); c.fill(); c.restore(); }
      else if (p.k === "star") { star(c, p.x, p.y, 6, 2.5, 5); c.fill(); }
      else { c.beginPath(); c.arc(p.x, p.y, 2.6, 0, 6.283); c.fill(); }
    });
    c.globalAlpha = 1;
    drawOverlay(c, gm, blink, null);
  }
  // words over the table: score popups, status line, big messages. pj maps a table point to the screen in 3D
  function inked(c, s, x, y, size, top, bot, wt) {
    c.font = (wt || 800) + " " + size + 'px "Baloo 2", system-ui, sans-serif'; c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    c.strokeStyle = "rgba(30,8,66,.92)"; c.lineWidth = size * 0.3; c.strokeText(s, x, y + size * 0.05);
    var g = c.createLinearGradient(0, y - size * 0.45, 0, y + size * 0.4); g.addColorStop(0, "#ffffff"); g.addColorStop(0.45, top); g.addColorStop(1, bot || top); c.fillStyle = g; c.fillText(s, x, y);
  }
  function drawOverlay(c, gm, blink, pj) {
    popups.forEach(function (p) {
      var k = p.t / 0.9, q = pj ? pj(p.x, p.y, 0.45 + k * 0.5) : { x: p.x, y: p.y - p.t * 50 }, big = parseInt(p.txt.replace(/[^0-9]/g, ""), 10) >= 5000;
      c.globalAlpha = Math.max(0, Math.min(1, (1 - k) * 2.2)); inked(c, p.txt, clamp(q.x, 50, 550), q.y, (big ? 27 : 19) * (k < 0.12 ? 0.6 + k * 3.6 : 1), big ? "#ffe08a" : "#ffe3ef", big ? "#ff9d2e" : "#ff9cc2");
    }); c.globalAlpha = 1;
    var py = 984;
    if (gm.frenzyT > 0) { c.strokeStyle = blink ? PINK : GOLD; c.lineWidth = 6; c.globalAlpha = 0.7; c.strokeRect(3, 3, W - 6, H - 6); c.globalAlpha = 1; inked(c, "HUG FRENZY " + Math.ceil(gm.frenzyT), 280, py, 22, "#ffc2dc", PINK); }
    else if (gm.multiball) inked(c, "MULTIBALL · JACKPOT " + fmt(gm.jackpot), 280, py, 20, "#ffe9a8", GOLD);
    else if (balls.some(function (b) { return b.lane; }) && running) inked(c, "HOLD LAUNCH, THEN LET GO", 280, py, 19, "#ffffff", "#e3d3ff");
    if (gm.tilted) { c.fillStyle = "rgba(60,0,20,.25)"; c.fillRect(0, 0, W, H); }
    msgs.forEach(function (m) {
      var a = m.t < 0.12 ? m.t / 0.12 : m.t > m.dur - 0.25 ? (m.dur - m.t) / 0.25 : 1, k = Math.min(1, m.t / 0.3), sc = m.t < 0.3 ? 1 + 0.9 * Math.pow(1 - k, 3) * Math.cos(k * 9) : 1;
      c.save(); c.globalAlpha = clamp(a, 0, 1); c.translate(pj ? 285 : 300, pj ? 712 : 560);
      var bg = c.createLinearGradient(-300, 0, 300, 0); bg.addColorStop(0, "rgba(20,6,50,0)"); bg.addColorStop(0.25, "rgba(20,6,50,.7)"); bg.addColorStop(0.75, "rgba(20,6,50,.7)"); bg.addColorStop(1, "rgba(20,6,50,0)");
      var hh = (m.sub ? 62 : 44) * Math.min(1, m.t / 0.12); c.fillStyle = bg; c.fillRect(-300, -hh, 600, hh * 2);
      var ln = c.createLinearGradient(-300, 0, 300, 0); ln.addColorStop(0, "rgba(255,255,255,0)"); ln.addColorStop(0.5, m.col); ln.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = ln; c.fillRect(-300, -hh, 600, 2.5); c.fillRect(-300, hh - 2.5, 600, 2.5);
      c.scale(sc, sc); c.rotate(-0.025);
      var fs = m.txt.length > 16 ? 40 : m.txt.length > 11 ? 50 : 62; inked(c, m.txt, 0, m.sub ? -14 : 3, fs, m.col, m.col); if (m.sub) inked(c, m.sub, 0, 34, 27, "#ffffff", "#e3d3ff", 700);
      c.restore();
    });
  }
  function drop3d() { if (R3) { try { R3.dispose(); } catch (e) {} R3 = null; $("stage").classList.remove("on3d"); buildStatic(); } }
  function fxTick(dt) {
    shake = Math.max(0, shake - dt * 30);
    for (var i = parts.length - 1; i >= 0; i--) { var p = parts[i]; p.t += dt; p.vy += 600 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.98; p.rot += dt * 6; if (p.t > p.life) parts.splice(i, 1); }
    for (var j = popups.length - 1; j >= 0; j--) { popups[j].t += dt; if (popups[j].t > 0.9) popups.splice(j, 1); }
    for (var k = msgs.length - 1; k >= 0; k--) { msgs[k].t += dt; if (msgs[k].t > msgs[k].dur) msgs.splice(k, 1); }
  }

  /* =========================== hud, sizing, loop =========================== */
  var hudLast = "";
  function updHud() {
    if (!game) return;
    var s = fmt(game.score) + "|" + game.ball + "|" + game.mult + "|" + (game.maxBall + game.extra);
    if (s === hudLast) return; hudLast = s;
    $("score").textContent = fmt(game.score); $("ballNo").textContent = game.ball; $("ballMax").textContent = game.maxBall; $("mult").textContent = game.mult + "×";
  }
  function updBest() { $("bestScore").textContent = fmt(best.score); $("bestHugs").textContent = best.hugs; }
  function resize() {
    var r = cv.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.max(200, Math.round(r.width * dpr)); cv.width = w; cv.height = Math.round(w / 0.6); scale = w / W;
    if (R3) R3.resize(); else buildStatic();
  }
  var lastT = 0, acc = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (t - lastT) / 1000 || 0); lastT = t;
    if (paused) return;
    if (running) { acc += dt; var n = Math.floor(acc / (1 / 120)); if (n > 0) { var d = n / 120; acc -= d; tick(d); } }
    else time += dt;
    fxTick(dt); draw();
  }

  /* =========================== input =========================== */
  function setFlip(i, on) {
    var f = flips[i]; if (f.pressed === on) return; f.pressed = on;
    if (!game || !running) return;
    if (on) { if (!game.tilted) Snd.fx("flip"); if (game.lanes && !game.tilted) { var L = game.lanes; game.lanes = i === 0 ? [L[1], L[2], L[0]] : [L[2], L[0], L[1]]; } }
    else Snd.fx("flipDown");
    $(i ? "rightBtn" : "leftBtn").classList.toggle("on", on);
  }
  function setPlunger(on) { plunger.held = on && running; $("launchBtn").classList.toggle("on", on); }
  var KEYS = { ArrowLeft: "L", KeyZ: "L", ShiftLeft: "L", ArrowRight: "R", Slash: "R", KeyM: "R", ShiftRight: "R", Space: "P", ArrowDown: "P", Enter: "P", ArrowUp: "N", KeyN: "N" };
  var KEYS2 = { z: "L", Z: "L", "/": "R", m: "R", M: "R", " ": "P", n: "N", N: "N" };
  function keyOf(e) { return KEYS[e.code] || KEYS2[e.key] || (e.key === "Shift" ? (e.location === 2 ? "R" : "L") : null); }
  window.addEventListener("keydown", function (e) {
    if (e.target && e.target.tagName === "INPUT") return;
    var k = keyOf(e); if (!k) return;
    if (!running) { if ((k === "P") && !$("title").hidden) { e.preventDefault(); start(); } else if (k === "P" && !$("over").hidden) { e.preventDefault(); start(); } return; }
    e.preventDefault(); if (e.repeat) return;
    if (k === "L") setFlip(0, true); else if (k === "R") setFlip(1, true); else if (k === "P") setPlunger(true); else if (k === "N") nudge();
  });
  window.addEventListener("keyup", function (e) {
    var k = keyOf(e); if (!k) return;
    if (k === "L") setFlip(0, false); else if (k === "R") setFlip(1, false); else if (k === "P") setPlunger(false);
  });
  // touch / mouse on the table: left half = left flipper, right half = right flipper, plunger lane area = launch
  var ptr = {};
  cv.addEventListener("pointerdown", function (e) {
    if (!running) return; e.preventDefault(); Snd.init();
    var r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    var lane = balls.some(function (b) { return b.lane; });
    var what = lane && x > 0.86 && y > 0.45 ? "P" : x < 0.5 ? "L" : "R";
    ptr[e.pointerId] = what; try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    if (what === "P") setPlunger(true); else setFlip(what === "L" ? 0 : 1, true);
  });
  function ptrUp(e) { var w = ptr[e.pointerId]; if (!w) return; delete ptr[e.pointerId]; if (w === "P") setPlunger(false); else setFlip(w === "L" ? 0 : 1, false); }
  cv.addEventListener("pointerup", ptrUp); cv.addEventListener("pointercancel", ptrUp); cv.addEventListener("lostpointercapture", ptrUp);
  cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  function holdBtn(id, down, up) {
    var b = $(id);
    b.addEventListener("pointerdown", function (e) { e.preventDefault(); Snd.init(); try { b.setPointerCapture(e.pointerId); } catch (er) {} down(); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) { b.addEventListener(ev, function () { up(); }); });
    b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }
  holdBtn("leftBtn", function () { setFlip(0, true); }, function () { setFlip(0, false); });
  holdBtn("rightBtn", function () { setFlip(1, true); }, function () { setFlip(1, false); });
  holdBtn("launchBtn", function () { if (!running) { start(); return; } setPlunger(true); }, function () { setPlunger(false); });
  $("nudgeBtn").addEventListener("pointerdown", function (e) { e.preventDefault(); nudge(); });
  function chip(id, get, set) { var b = $(id); b.setAttribute("aria-pressed", get()); b.addEventListener("click", function () { var v = !get(); set(v); b.setAttribute("aria-pressed", v); if (v && id === "musicBtn" && running) Snd.start(); }); }
  chip("musicBtn", Snd.musicOn, function (v) { Snd.init(); Snd.setMusic(v); });
  chip("sfxBtn", Snd.sfxOn, function (v) { Snd.init(); Snd.setSfx(v); });
  function start() {
    Snd.init(); Snd.fx("start"); Snd.start(); Snd.setFast(false);
    $("title").hidden = true; $("over").hidden = true; running = true; hudLast = ""; newGame();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    track({ ev: "pin_play" }); getTicket();
  }
  $("playBtn").addEventListener("click", start); $("againBtn").addEventListener("click", start);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { paused = true; Snd.suspend(); flips.forEach(function (f) { f.pressed = false; }); plunger.held = false; }
    else { paused = false; lastT = performance.now(); Snd.resume(); if (running) Snd.start(); }
  });
  window.addEventListener("resize", resize);
  window.addEventListener("blur", function () { flips.forEach(function (f) { f.pressed = false; }); plunger.held = false; });
  // preload the art for a quicker first ball
  SQ.forEach(function (s) { artFor(s, "open"); });
  if (document.fonts && document.fonts.load) document.fonts.load('800 40px "Baloo 2"').then(function () { if (!R3) buildStatic(); });
  updBest(); resize(); requestAnimationFrame(frame); loadBoard();
  window.__pin = {
    // read by pinball3d.js
    segs: segs, rails: rails, drops: drops, bumpers: bumpers, heart: heart, saucer: saucer, spinner: spinner, slingL: slingL, slingR: slingR, SL: SL, SR: SR, POSTS: POSTS, INS: INS, PLX: PLX, PLY: PLY,
    get parts() { return parts; }, get time() { return time; }, get shake() { return shake; }, get running() { return running; }, get r3() { return R3; },
    use3d: function (r) { R3 = r; $("stage").classList.add("on3d"); resize(); r.canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); drop3d(); }); }, drop3d: drop3d, msg: msg, add: add, burst: burst, start: start,
    RAMPS: RAMPS, get PACE() { return PACE; }, set PACE(v) { PACE = v; }, get game() { return game; }, balls: function () { return balls; }, flips: flips, physics: physics, tick: tick, newBall: newBall, setFlip: setFlip, plunger: plunger, LV: LV };
})();

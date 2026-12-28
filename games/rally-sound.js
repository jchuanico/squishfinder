/* Squish Rally sound: part kart race, part motocross. No audio files.
   The engines are built from single two-stroke firing pulses rung through an expansion-chamber exhaust, recorded into loops at three
   speeds and cross-faded by revs, so they rasp under load, blip on gear changes and scream when the wheels leave the ground. */
const load = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), R = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor() { this.sfxOn = load("sf_claw_sfx", true); this.musicOn = load("sf_claw_music", true); this.ctx = null; this.vol = 1; }
  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.ctx = new AC(), g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -13; lim.ratio.value = 5; lim.attack.value = 0.004; lim.release.value = 0.18; lim.connect(c.destination); this.master = g(0.9, lim); this.sfx = g(this.sfxOn ? 1 : 0, this.master); this.mus = g(this.musicOn ? 0.30 : 0, this.master);
    /* a short outdoor echo */
    const ir = c.createBuffer(2, c.sampleRate * 1.3, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) { const t = i / c.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 5.5) * (t > 0.018 ? 1 : 0) * 0.7; } } const cv = c.createConvolver(); cv.buffer = ir; const wet = g(0.34, this.sfx); cv.connect(wet); this.echo = g(1, cv);
    this.noise = this.buf(2, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }); this.brown = this.buf(3, (d) => { let l = 0; for (let i = 0; i < d.length; i++) { l = (l + (Math.random() * 2 - 1) * 0.03) / 1.004; d[i] = clamp(l * 5, -1, 1); } });
    this.stones = this.buf(2.4, (d, sr) => { for (let k = 0; k < 1500; k++) { const s = (Math.random() * d.length) | 0, f = R(700, 4200), a = Math.random() ** 3 * 0.9, n = (sr * R(0.002, 0.009)) | 0; for (let i = 0; i < n; i++) d[(s + i) % d.length] += Math.sin(i / sr * 6.283 * f) * a * Math.exp(-i / n * 4); } });
    this.loops = [58, 108, 178].map((f, i) => this.engineLoop(f, i)); this.me = this.voice(true); this.them = [0, 1, 2].map(() => this.voice(false));
    /* tyres, wind, rain, crowd: loops whose level follows the race */
    const loop = (b, type, f, q, to) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = g(0, to || this.sfx); s.connect(fl); fl.connect(gn); s.start(0, Math.random()); return { s, f: fl, g: gn.gain }; };
    this.roll = loop(this.stones, "bandpass", 1500, 0.5); this.scrub = loop(this.noise, "bandpass", 700, 0.8); this.squeal = loop(this.noise, "bandpass", 1150, 14); this.squeal2 = loop(this.noise, "bandpass", 1620, 18); this.wind = loop(this.noise, "bandpass", 420, 0.5); this.rush = loop(this.noise, "highpass", 1800, 0.4); this.rain = loop(this.noise, "highpass", 2600, 0.3); this.rain2 = loop(this.brown, "lowpass", 700, 0.3); this.fall = loop(this.noise, "bandpass", 900, 0.3); this.crowd = loop(this.noise, "bandpass", 950, 1.2, this.echo); this.crowd2 = loop(this.noise, "bandpass", 1700, 2.2, this.echo); this.slosh = loop(this.brown, "bandpass", 480, 0.7); this.ambT = 0; this.nextNote = 0; this.stepN = 0;
  }
  buf(secs, fn) { const c = this.ctx, b = c.createBuffer(1, Math.round(secs * c.sampleRate), c.sampleRate); fn(b.getChannelData(0), c.sampleRate); return b; }
  engineLoop(hz, band) { // one loop: many firing pulses, each slightly different, ringing into each other
    const sr = this.ctx.sampleRate, cyc = Math.round(hz * 0.62), per = sr / hz, n = Math.round(per * cyc), out = new Float32Array(n), F = [[hz * 1.02, 0.9, 0.012], [215, 0.75, 0.010], [430, 0.62, 0.0065], [910, 0.50 + band * 0.1, 0.0036], [1750, 0.30 + band * 0.12, 0.0019], [3300, 0.14 + band * 0.08, 0.0010]];
    for (let k = 0; k < cyc; k++) { const at = Math.round(k * per + R(-1, 1) * per * 0.018), amp = R(0.80, 1.06) * (k % 2 ? 0.94 : 1), len = Math.round(Math.min(sr * 0.055, per * 5)), nz = R(0.18, 0.34), ph = F.map(() => R(-0.25, 0.25)); for (let i = 0; i < len; i++) { const t = i / sr; let v = 0; for (let j = 0; j < F.length; j++) v += Math.sin(6.2832 * F[j][0] * t + ph[j]) * F[j][1] * Math.exp(-t / F[j][2]); v += (Math.random() * 2 - 1) * nz * Math.exp(-t / 0.0034); v -= 0.55 * Math.exp(-(((t - 0.0052) / 0.0013) ** 2)); out[(at + i + n) % n] += v * amp; } }
    let m = 0; for (let i = 0; i < n; i++) { out[i] = Math.tanh(out[i] * (1.15 + band * 0.25)); m = Math.max(m, Math.abs(out[i])); } const b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = out[i] / m; return { b, hz };
  }
  voice(me) { const c = this.ctx, lp = c.createBiquadFilter(), pk = c.createBiquadFilter(), hp = c.createBiquadFilter(), out = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); lp.type = "lowpass"; lp.frequency.value = 900; lp.Q.value = 0.8; pk.type = "peaking"; pk.frequency.value = 1250; pk.gain.value = 5; pk.Q.value = 1.1; hp.type = "highpass"; hp.frequency.value = 55; out.gain.value = 0; lp.connect(pk); pk.connect(hp); hp.connect(out); out.connect(pan); pan.connect(this.sfx); const e = c.createGain(); e.gain.value = me ? 0.10 : 0.3; pan.connect(e); e.connect(this.echo); const L = (me ? this.loops : this.loops.slice(1, 2)).map((l) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = l.b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(lp); s.start(0, Math.random() * 0.3); return { s, g: g.gain, hz: l.hz }; }); return { L, lp, out: out.gain, pan: pan.pan, me, det: R(0.92, 1.1) }; }
  setVoice(v, rpm, gas, vol, pan, dop) { const t = this.ctx.currentTime, hz = (46 + rpm * 158) * v.det * (dop || 1); v.L.forEach((l) => { l.s.playbackRate.setTargetAtTime(clamp(hz / l.hz, 0.3, 3), t, 0.018); const d = Math.log2(hz / l.hz) / 0.85; l.g.setTargetAtTime(v.L.length > 1 ? Math.max(0, Math.cos(clamp(d, -1, 1) * 1.5708)) : 0.9, t, 0.03); }); v.lp.frequency.setTargetAtTime((gas ? 1700 : 620) + rpm * (gas ? 5200 : 1100), t, 0.045); v.out.setTargetAtTime(vol * (gas ? 1 : 0.55), t, 0.05); if (v.pan && pan !== undefined) v.pan.setTargetAtTime(clamp(pan, -0.9, 0.9), t, 0.06); }

  /* ---- one-shots ---- */
  tone(f0, f1, dur, vol, type, at, to, a) { const c = this.ctx, t = c.currentTime + (at || 0), o = c.createOscillator(), g = c.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (a || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(to || this.sfx); o.start(t); o.stop(t + dur + 0.05); return o; }
  hiss(dur, vol, type, f0, f1, q, at, to, b, a) { const c = this.ctx, t = c.currentTime + (at || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b || this.noise; s.loop = true; f.type = type; f.Q.value = q || 0.8; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(to || this.sfx); s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.05); }
  play(n, a, b) {
    if (!this.ctx || !this.sfxOn) return; const T = (...x) => this.tone(...x), H = (...x) => this.hiss(...x), E = this.echo;
    switch (n) {
      case "land": { const f = clamp(a / 13, 0.12, 1); T(120, 36, 0.20 + f * 0.16, 0.75 * f, "sine"); H(0.16 + f * 0.1, 0.55 * f, "lowpass", 900, 160, 0.7); H(0.30, 0.22 * f, "bandpass", 1700, 700, 0.6, 0.02, null, this.stones); [410, 655, 1130].forEach((q, i) => T(q * R(0.97, 1.03), q * 0.98, 0.09 + i * 0.03, 0.055 * f, "triangle", 0.012 + i * 0.008)); T(340, 210, 0.13, 0.05 * f, "sawtooth", 0.07); if (f > 0.55) { T(300, 520, 0.08, 0.06, "sine", 0.05); [0.09, 0.13, 0.19].forEach((q) => H(0.03, 0.09, "bandpass", 3400, 2600, 5, q)); } break; } // thud, spray, frame clank, shock squeak, chain slap
      case "hop": H(0.09, 0.18, "bandpass", 1200, 500, 1); T(170, 260, 0.08, 0.10, "sine"); break;
      case "launch": H(0.45, 0.16, "bandpass", 380, 1500, 0.8, 0, null, null, 0.1); break;
      case "trick": H(0.42, 0.24, "bandpass", 500, 2800, 1.4, 0, null, null, 0.16); [660, 880, 1175].forEach((f, i) => T(f, f, 0.13, 0.055, "triangle", i * 0.055, E)); break;
      case "trickOk": [784, 988, 1175, 1568].forEach((f, i) => { T(f, f, 0.24, 0.09, "triangle", i * 0.055); T(f * 2, f * 2, 0.15, 0.03, "sine", i * 0.055, E); }); this.cheer(0.5); break;
      case "trickBad": T(420, 130, 0.38, 0.14, "sawtooth"); this.squeak(0.8); break;
      case "boost": H(0.7, 0.32, "bandpass", 300, 3200, 0.7, 0, null, null, 0.05); T(90, 340, 0.45, 0.16, "sawtooth"); H(0.10, 0.4, "lowpass", 2200, 300, 0.6); break;
      case "dash": H(0.55, 0.26, "bandpass", 500, 3800, 1.1); [523, 784, 1047, 1568].forEach((f, i) => T(f, f * 1.02, 0.11, 0.06, "square", i * 0.036, E)); break;
      case "turbo": H(0.35, 0.22, "bandpass", 700, 2800, 1); T(200, 560, 0.22, 0.09, "sawtooth"); break;
      case "charge": T(a > 1 ? 1320 : 990, a > 1 ? 1760 : 1180, 0.13, 0.08, "square", 0, E); break;
      case "heart": T(1319, 1319, 0.10, 0.11, "sine"); T(1976, 1976, 0.30, 0.11, "sine", 0.07); T(2637, 2637, 0.22, 0.04, "sine", 0.10, E); break;
      case "bump": this.squeak(clamp(a / 7, 0.3, 1)); H(0.07, 0.24 * clamp(a / 8, 0.2, 1), "lowpass", 800, 200, 0.8); break;
      case "crash": { const f = clamp(a / 14, 0.25, 1); H(0.22, 0.6 * f, "lowpass", 2400, 220, 0.7); T(150, 48, 0.2, 0.5 * f, "triangle"); [530, 890, 1420, 2210].forEach((q, i) => T(q, q * 0.96, 0.16 + i * 0.04, 0.045 * f, "square", i * 0.006)); this.squeak(f); break; }
      case "out": { H(0.5, 0.8, "lowpass", 3000, 120, 0.7); H(0.9, 0.3, "bandpass", 1200, 300, 0.6, 0.03, null, this.stones); T(130, 34, 0.5, 0.7, "sine"); [530, 760, 1120, 1730, 2390].forEach((q, i) => T(q, q * 0.94, 0.3 + i * 0.05, 0.05, "square", i * 0.03)); this.squeak(1); T(300, 1250, 0.5, 0.10, "sine", 0.12); [392, 370, 349, 262].forEach((q, i) => T(q, i === 3 ? q * 0.94 : q, i === 3 ? 0.7 : 0.2, 0.10 * (b === undefined ? 1 : b), "triangle", 0.55 + i * 0.2)); break; }
      case "boing": { const o = T(150, 520, 0.42, 0.34, "sine"), t = this.ctx.currentTime, l = this.ctx.createOscillator(), lg = this.ctx.createGain(); l.frequency.value = 17; lg.gain.value = 55; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + 0.45); T(300, 980, 0.3, 0.08, "triangle", 0.02, E); break; }
      case "splash": { const f = clamp(a / 22, 0.3, 1); H(0.75, 0.55 * f, "bandpass", 1500, 380, 0.5); H(0.4, 0.35 * f, "highpass", 3000, 1500, 0.5, 0.05); T(170, 55, 0.24, 0.3 * f, "sine"); for (let i = 0; i < 6; i++) T(R(500, 1200), R(1300, 2200), 0.05, 0.03, "sine", 0.2 + i * 0.05); break; }
      case "shift": T(210, 90, 0.05, 0.06, "square"); H(0.045, 0.13, "bandpass", 1900, 1200, 2); break;
      case "pop": for (let i = 0; i < 2 + (Math.random() * 3 | 0); i++) H(0.035, R(0.12, 0.34), "lowpass", R(900, 2400), 300, 0.8, i * R(0.04, 0.09), E); break;
      case "beep": T(523, 523, 0.24, 0.17, "square", 0, null, 0.004); T(1046, 1046, 0.2, 0.05, "sine", 0, E); break;
      case "go": [1046, 1318, 1568].forEach((f) => T(f, f, 0.6, 0.095, "square", 0, null, 0.004)); this.horn(); this.cheer(1); break;
      case "lap": [784, 1047, 1319, 1568].forEach((f, i) => T(f, f, 0.2, 0.09, "triangle", i * 0.08, E)); this.cheer(0.8); break;
      case "final": [0, 0.13, 0.26, 0.39].forEach((q, i) => T(i % 2 ? 1319 : 988, i % 2 ? 1319 : 988, 0.12, 0.10, "square", q)); break;
      case "finish": [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { T(f, f, i === 6 ? 0.9 : 0.17, 0.11, "square", i * 0.115); T(f / 2, f / 2, i === 6 ? 0.9 : 0.17, 0.11, "triangle", i * 0.115); }); this.horn(); this.cheer(1.3); break;
      case "rescue": T(320, 960, 0.35, 0.12, "sine"); H(0.4, 0.14, "bandpass", 700, 2200, 1); break;
      case "smooth": T(660, 990, 0.12, 0.06, "sine", 0, E); break;
      case "thunder": { const d = b || 0; H(0.12, 0.5 * a, "highpass", 1400, 700, 0.5, d); H(2.8, 0.95 * a, "lowpass", 420, 55, 0.6, d + 0.03, E, this.brown); H(2.2, 0.8 * a, "lowpass", 160, 45, 0.6, d + 0.25, null, this.brown); break; }
      case "freeze": for (let i = 0; i < 9; i++) T(R(1700, 4200), R(1500, 3600), R(0.15, 0.6), 0.03, "sine", i * 0.07, E); H(0.8, 0.12, "highpass", 5200, 7600, 0.6, 0.1); break;
      case "click": T(740, 980, 0.07, 0.09, "triangle"); break;
      case "bird": { let t = 0; const f = R(2200, 3600); for (let i = 0; i < 3 + (Math.random() * 4 | 0); i++) { T(f * R(0.9, 1.15), f * R(1.05, 1.4), 0.07, 0.014, "sine", t, E, 0.02); t += R(0.09, 0.2); } break; }
    }
  }
  squeak(k) { const f = R(780, 1050); this.tone(f, f * 1.75, 0.09, 0.16 * k, "sine"); this.tone(f * 1.7, f * 1.05, 0.13, 0.13 * k, "sine", 0.085); this.hiss(0.16, 0.05 * k, "bandpass", 2600, 1800, 3); } // squeaky toy
  horn() { [349, 440, 523].forEach((f) => { this.tone(f, f * 0.995, 0.75, 0.06, "sawtooth", 0, this.echo, 0.03); }); }
  cheer(k) { this.hype = Math.max(this.hype || 0, k); for (let i = 0; i < 2 * k; i++) this.tone(R(1500, 2100), R(2300, 2900), 0.28, 0.014, "sine", R(0.05, 0.7), this.echo, 0.06); }

  /* ---- every frame ---- */
  update(dt, S) { // S: {me, others:[{k, d, pan, dop}], live, wet, rainK, wind, flakes, crowd, fall, music, final}
    const c = this.ctx; if (!c) return; const t = c.currentTime, k = S.me, set = (p, v, q) => p.setTargetAtTime(v, t, q || 0.06), L = S.live ? 1 : 0;
    if (k) { const load = k.gas ? 1 : 0; this.setVoice(this.me, k.rpm, load, L * (0.36 + 0.10 * k.rpm) * (S.mine === undefined ? 1 : S.mine), 0); if (this.wasGas && !load && k.rpm > 0.72 && Math.random() < 0.7) { this.play("pop"); k.pop = 0.12; } this.wasGas = load;
      const s = Math.abs(k.speed), on = k.ground > 1 ? 1 : 0, id = k.surf ? k.surf.id : 0, sl = Math.min(1, Math.abs(k.slip) / 9) * on, v = Math.min(1, s / 26) * on * L, soft = id === 6 || id === 7, gravel = [0.5, 0.2, 0.62, 0.5, 0.12, 0.15, 0.10, 0.08, 0.02, 0, 0.05][id] || 0;
      set(this.roll.g, gravel * v * (0.35 + sl)); this.roll.s.playbackRate.setTargetAtTime(0.6 + v * 0.8, t, 0.1); set(this.scrub.g, (0.05 * v + 0.42 * sl * L) * (soft ? 1.25 : id === 8 ? 0.45 : 0.8)); this.scrub.f.frequency.setTargetAtTime(soft ? 1500 + sl * 900 : id === 8 ? 4200 : id === 4 || id === 5 ? 330 : 620 + sl * 380, t, 0.08); const sq = (id === 10 || id === 0 || id === 2) && !S.wet ? Math.max(0, sl - 0.28) * L : 0; set(this.squeal.g, sq * 0.85); set(this.squeal2.g, sq * 0.5); this.squeal.f.frequency.setTargetAtTime(900 + s * 14, t, 0.1); this.squeal2.f.frequency.setTargetAtTime(1390 + s * 17, t, 0.1); set(this.slosh.g, (k.inWater ? 0.9 : id === 4 ? 0.28 : 0) * v); set(this.rush.g, L * (Math.pow(Math.min(1, s / 36), 3) * 0.10 + (k.air > 0.1 ? 0.05 : 0))); }
    this.them.forEach((v, i) => { const o = S.others[i]; if (o) this.setVoice(v, o.k.rpm, o.k.gas, L * 0.30 / (1 + (o.d / 7) ** 2 * 0.55), o.pan, o.dop); else v.out.setTargetAtTime(0, t, 0.1); });
    set(this.wind.g, 0.018 + S.wind * 0.030, 0.4); this.wind.f.frequency.setTargetAtTime(300 + S.wind * 160 + Math.sin(t * 0.7) * 90, t, 0.4); set(this.rain.g, S.rainK * 0.070, 0.4); set(this.rain2.g, S.rainK * 0.28, 0.4); set(this.fall.g, S.fall * 0.22, 0.2); this.hype = Math.max(0, (this.hype || 0) - dt * 0.5); const cr = S.crowd * (0.25 + this.hype) * (0.8 + 0.2 * Math.sin(t * 7)); set(this.crowd.g, cr * 0.28, 0.12); set(this.crowd2.g, cr * 0.14, 0.12);
    this.ambT -= dt; if (this.ambT < 0) { this.ambT = R(1.2, 4); if (S.rainK < 0.1 && S.flakes < 0.3) this.play("bird"); } if (this.musicOn && S.music) this.song(S.final); else this.nextNote = 0;
  }
  /* ---- music: a bright, driving loop in A minor that lifts on the last lap ---- */
  song(final) {
    const c = this.ctx, bpm = final ? 164 : 150, st = 60 / bpm / 4; if (!this.nextNote || this.nextNote < c.currentTime - 0.2) this.nextNote = c.currentTime + 0.05; const m = this.mus, up = final ? 1.0595 * 1.0595 : 1, hz = (n) => 440 * Math.pow(2, (n - 69) / 12) * up;
    const prog = [[45, [57, 60, 64]], [41, [57, 60, 65]], [48, [55, 60, 64]], [43, [55, 59, 62]]], LEAD = ["9.7.4..79.b.c.b.", "9.7.5..45.7.9...", "c.b.7..4.7.9.7..", "b.9.7..27.b.e...", "9.c.b..79.4.7.9.", "a.9.5..9.c.a.9..", "7.b.c..e.c.b.7..", "e.d.b..7.9.b.d.."];
    while (this.nextNote < c.currentTime + 0.13) { const at = this.nextNote - c.currentTime, s = this.stepN % 16, bar = Math.floor(this.stepN / 16), [root, ch] = prog[bar % 4], T = (n, d, v, ty, a) => this.tone(hz(n), hz(n), d, v, ty, at, m, a);
      if (s % 4 === 0) { this.tone(150, 42, 0.17, 0.95, "sine", at, m); } if (s === 4 || s === 12) { this.hiss(0.14, 0.42, "bandpass", 1900, 1300, 0.6, at, m); this.tone(230, 150, 0.09, 0.22, "triangle", at, m); } if (s % 2 === 0) this.hiss(s % 4 === 2 ? 0.075 : 0.028, 0.13, "highpass", 8200, 0, 0.6, at, m); if (final && s % 2) this.hiss(0.02, 0.08, "highpass", 9000, 0, 0.6, at, m);
      const bs = [0, null, 0, 12, null, 0, 12, null, 0, null, 7, 12, null, 0, 10, 12][s]; if (bs !== null) { T(root - 12 + bs, st * 1.5, 0.34, "triangle"); T(root + bs, st * 1.1, 0.075, "sawtooth"); } if (s % 8 === 3 || s % 8 === 6) ch.forEach((n) => T(n + 12, 0.10, 0.055, "square", 0.004));
      const l = LEAD[bar % 8][s]; if (l !== ".") { const n = 60 + parseInt(l, 16); T(n + 12, st * 2.2, 0.115, "square", 0.008); T(n + 24, st * 1.4, 0.045, "triangle"); this.tone(hz(n + 12), hz(n + 12), st * 2, 0.035, "square", at + st * 3, m); } this.nextNote += st; this.stepN++; }
  }
  setSfx(v) { this.sfxOn = v; save("sf_claw_sfx", v); if (this.ctx) this.sfx.gain.setTargetAtTime(v ? 1 : 0, this.ctx.currentTime, 0.05); }
  setMusic(v) { this.musicOn = v; save("sf_claw_music", v); if (this.ctx) this.mus.gain.setTargetAtTime(v ? 0.30 : 0, this.ctx.currentTime, 0.05); }
  hush(v) { if (this.ctx) this.master.gain.setTargetAtTime(v ? 0 : 0.9, this.ctx.currentTime, 0.05); }
}

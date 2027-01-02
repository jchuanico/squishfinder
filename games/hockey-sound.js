/* Squish Hockey sounds: rink organ, crowd, horn and squishy hits. All WebAudio, no files. */
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let ctx, master, music, sfx, crowdG, crowdF, noiseB, timer, last = {};
export const on = { music: load("sf_hockey_music", true), sfx: load("sf_hockey_sfx", true) };
export function init() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  ctx = new AC(); master = ctx.createDynamicsCompressor(); const g = ctx.createGain(); g.gain.value = 0.8; master.connect(g); g.connect(ctx.destination); music = ctx.createGain(); music.gain.value = on.music ? 0.5 : 0; music.connect(master); sfx = ctx.createGain(); sfx.gain.value = on.sfx ? 0.9 : 0; sfx.connect(master);
  noiseB = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = noiseB; s.loop = true; crowdF = ctx.createBiquadFilter(); crowdF.type = "bandpass"; crowdF.frequency.value = 620; crowdF.Q.value = 0.5; crowdG = ctx.createGain(); crowdG.gain.value = 0; s.connect(crowdF); crowdF.connect(crowdG); crowdG.connect(sfx); s.start();
}
export function setMusic(v) { on.music = v; save("sf_hockey_music", v); if (ctx) music.gain.setTargetAtTime(v ? 0.5 : 0, ctx.currentTime, 0.05); }
export function setSfx(v) { on.sfx = v; save("sf_hockey_sfx", v); if (ctx) sfx.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, 0.03); }
export function pause(v) { if (ctx) v ? ctx.suspend() : ctx.resume(); }
export function crowd(level) { if (!ctx) return; const t = ctx.currentTime; crowdG.gain.setTargetAtTime(0.02 + level * level * 0.17, t, 0.18); crowdF.frequency.setTargetAtTime(480 + level * 620, t, 0.2); }
function tone(f, t, dur, type, vol, to, slide, att) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.006)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(to || sfx); o.start(t); o.stop(t + dur + 0.03); }
function noise(t, dur, vol, type, f, q, to) { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseB; b.type = type; b.frequency.value = f; b.Q.value = q || 1; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b); b.connect(g); g.connect(to || sfx); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
const N = (s) => 440 * Math.pow(2, ((+s.slice(-1) + 1) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[s[0]] + (s[1] === "#" ? 1 : s[1] === "b" ? -1 : 0) - 69) / 12);
function organ(n, t, dur, vol) { // drawbars: 16', 8', 5 1/3', 4'
  const f = N(n); [[0.5, 0.5], [1, 1], [1.5, 0.35], [2, 0.6], [4, 0.2]].forEach(([m, k]) => { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = "sine"; o.frequency.value = f * m; l.frequency.value = 6.2; lg.gain.value = f * m * 0.006; l.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime((vol || 0.1) * k, t + 0.012); g.gain.setValueAtTime((vol || 0.1) * k, t + dur * 0.85); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(music); o.start(t); l.start(t); o.stop(t + dur + 0.02); l.stop(t + dur + 0.02); });
}
/* organ riffs (our own tunes): [note, eighths] */
const RIFF = {
  menu: { bpm: 126, loop: true, mel: "C5:2 E5:1 G5:1 A5:2 G5:2 F5:1 E5:1 D5:1 E5:1 C5:4 D5:2 F5:1 A5:1 B5:2 A5:2 G5:1 F5:1 E5:1 D5:1 E5:4 C5:2 E5:1 G5:1 C6:2 B5:2 A5:1 G5:1 A5:1 B5:1 G5:4 F5:1 A5:1 G5:1 E5:1 D5:2 B4:2 C5:2 G4:2 C5:4", bass: "C3 C3 F3 F3 C3 G3 C3 C3 D3 D3 G3 G3 G3 G3 C3 E3 C3 C3 A3 A3 F3 D3 G3 G3 F3 D3 G3 G3 C3 G3 C3 C3" },
  stop1: { bpm: 150, mel: "G4:1 C5:1 E5:1 G5:2 E5:1 G5:4" }, stop2: { bpm: 140, mel: "C5:1 C5:1 D5:1 E5:2 C5:1 E5:1 G5:3" }, stop3: { bpm: 160, mel: "G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 F5:1 F#5:1 G5:4" }, goal: { bpm: 168, mel: "C5:1 E5:1 G5:1 C6:3 A5:1 C6:1 G5:3 E5:1 F5:1 A5:1 G5:1 B5:1 C6:4" }, lose: { bpm: 110, mel: "E5:2 D5:2 C5:2 A4:2 G4:6" }, win: { bpm: 150, mel: "G4:1 G4:1 G4:1 C5:3 E5:1 D5:1 E5:1 F5:3 E5:1 D5:1 G5:2 G5:2 C6:6" }
};
export function play(name) {
  if (!ctx) return; stop(); const r = RIFF[name], e = 60 / r.bpm / 2, mel = r.mel.split(" ").map((x) => x.split(":")), bass = r.bass && r.bass.split(" ");
  const go = (t0) => { let t = t0; mel.forEach(([n, l]) => { organ(n, t, e * l * 0.92, r.loop ? 0.055 : 0.1); if (!r.loop) organ(n.slice(0, -1) + (+n.slice(-1) - 1), t, e * l * 0.92, 0.05); t += e * l; }); if (bass) { const k = (t - t0) / bass.length; bass.forEach((n, i) => { tone(N(n), t0 + i * k, k * 0.8, "triangle", 0.16, music); noise(t0 + i * k + k / 2, 0.05, 0.05, "highpass", 6000, 1, music); if (i % 2 === 1) noise(t0 + i * k, 0.1, 0.1, "bandpass", 1800, 0.8, music); else tone(130, t0 + i * k, 0.13, "sine", 0.3, music, 45); }); } return t; };
  const end = go(ctx.currentTime + 0.06); if (r.loop) { const again = (t) => { timer = setTimeout(() => { if (ctx.state !== "running") { again(ctx.currentTime + 0.5); return; } again(go(Math.max(t, ctx.currentTime + 0.05))); }, Math.max(50, (t - ctx.currentTime - 0.4) * 1000)); }; again(end); }
}
export function stop() { clearTimeout(timer); if (!ctx) return; const g = music; music = ctx.createGain(); music.gain.value = on.music ? 0.5 : 0; music.connect(master); g.gain.setTargetAtTime(0, ctx.currentTime, 0.04); setTimeout(() => g.disconnect(), 400); }
const FX = {
  pass: (t) => { noise(t, 0.05, 0.25, "bandpass", 1500, 2); tone(320, t, 0.05, "triangle", 0.12, sfx, 180); },
  catch: (t) => { noise(t, 0.035, 0.16, "bandpass", 1100, 2); },
  shot: (t, e) => { const b = e.kind === "slap" ? 1 : 0.6; noise(t, 0.07, 0.5 * b, "bandpass", 1900, 1.5); tone(240, t, 0.1, "triangle", 0.3 * b, sfx, 70); },
  onetimer: (t, e) => { noise(t, 0.12, 0.9, "bandpass", 2300, 1.2); tone(190, t, 0.2, "sine", 0.7, sfx, 50); tone(e.perfect ? 1568 : 1175, t + 0.02, 0.22, "square", 0.05); if (e.perfect) tone(2093, t + 0.08, 0.3, "square", 0.05); },
  hit: (t, e) => { const v = Math.min(1, e.v / 9); tone(150, t, 0.22, "sine", 0.7 * v, sfx, 42); noise(t, 0.12, 0.4 * v, "lowpass", 700); squeak(t + 0.02, v); },
  bump: (t, e) => { if (t - (last.b || 0) < 0.12) return; last.b = t; squeak(t, Math.min(0.3, e.v / 30)); },
  board: (t, e) => { tone(95, t, 0.2, "triangle", Math.min(0.5, e.v / 22), sfx, 50); noise(t, 0.16, Math.min(0.3, e.v / 40), "lowpass", 500); },
  puckboard: (t, e) => { if (t - (last.p || 0) < 0.06) return; last.p = t; const v = Math.min(1, e.v / 24); noise(t, 0.08, 0.45 * v, "bandpass", e.high ? 900 : 480, 1.5); tone(e.high ? 260 : 130, t, 0.13, "triangle", 0.35 * v, sfx, 70); },
  glass: (t) => { for (let i = 0; i < 16; i++) tone(2400 + Math.random() * 4200, t + Math.random() * 0.45, 0.16, "sine", 0.07); noise(t, 0.5, 0.45, "highpass", 4200); },
  post: (t) => { [1480, 2210, 3350].forEach((f, i) => tone(f, t, 0.9 - i * 0.2, "sine", 0.24 / (i + 1))); },
  save: (t, e) => { const v = Math.min(1, e.v / 26); noise(t, 0.09, 0.4 * v + 0.1, "lowpass", 900); squeak(t, 0.2 + v * 0.3); if (e.big) ooh(t); },
  block: (t) => { squeak(t, 0.5); noise(t, 0.06, 0.3, "lowpass", 800); }, steal: (t) => { noise(t, 0.05, 0.2, "bandpass", 1700, 3); }, arm: (t) => { tone(520, t, 0.1, "triangle", 0.1, sfx, 880); }, wrap: (t) => { noise(t, 0.3, 0.2, "bandpass", 2600, 1.4); tone(260, t, 0.25, "sine", 0.16, sfx, 620); },
  whistle: (t) => { [0, 0.16].forEach((d) => { for (let i = 0; i < 8; i++) tone(2350 + (i % 2) * 190, t + d + i * 0.016, 0.03, "square", 0.045); }); }, drop: (t) => { noise(t, 0.04, 0.4, "bandpass", 900, 2); tone(880, t, 0.08, "square", 0.05); },
  buzzer: (t) => horn(t, 1.3, [233, 311]), goal: (t) => { horn(t, 2.1, [155.6, 196, 233]); noise(t, 2.6, 0.32, "bandpass", 1000, 0.5); noise(t + 0.2, 2, 0.2, "bandpass", 1900, 0.6); }, count: (t) => tone(660, t, 0.08, "square", 0.07), ui: (t) => tone(740, t, 0.07, "triangle", 0.16, sfx, 990)
};
function squeak(t, v) { const f = 260 + Math.random() * 120; tone(f, t, 0.2, "sine", 0.1 + v * 0.3, sfx, f * 2.1, 0.01); tone(f * 1.9, t + 0.13, 0.16, "sine", 0.05 + v * 0.14, sfx, f * 0.8); }
function horn(t, d, fs) { fs.forEach((f) => [0, 3].forEach((x) => { const o = ctx.createOscillator(), b = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = "sawtooth"; o.frequency.value = f + x; b.type = "lowpass"; b.frequency.value = 1100; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085, t + 0.05); g.gain.setValueAtTime(0.085, t + d - 0.15); g.gain.linearRampToValueAtTime(0.0001, t + d); o.connect(b); b.connect(g); g.connect(sfx); o.start(t); o.stop(t + d + 0.05); })); }
function ooh(t) { noise(t + 0.05, 0.9, 0.22, "bandpass", 520, 1.6); }
export function fx(type, e) { if (!ctx || ctx.state !== "running" || !FX[type]) return; FX[type](ctx.currentTime, e || {}); }

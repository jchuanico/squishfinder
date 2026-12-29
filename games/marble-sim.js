/* Marble Nations Cup: the course and the physics. No graphics here, so it also runs in Node for testing.
   Real units: a 16 mm glass marble is 34 units across, so 1 m = 2125 units. Gravity is a true 9.81 m/s2, and bounce,
   friction and rolling use measured glass-marble values. Courses are built from sections, shuffled for every round. */
import { TIEBREAKERS } from "./marble-data.js";
export const TW = 800, MR = 17, PXM = 2125, G = 9.81 * PXM, DT = 1 / 1200;
const E_RAIL = 0.42, E_PIN = 0.55, E_BUMPER = 0.72, E_MARBLE = 0.78, E_WALL = 0.42, MU = 0.35, ROLL_RES = 0.012, ROLL = 5 / 7;
export function rng(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ================= sections: each one draws itself from y down and returns its height ================= */
const SECTIONS = {
  pins: { name: "Pin field", tone: 0, make(C, y, r) { const off0 = r() < 0.5 ? 0 : 45; for (let k = 0; k < 8; k++) { const off = (k % 2 ? 45 : 0) + off0; for (let x = 35 + off; x < TW - 25; x += 90) C.peg(x, y + 70 + k * 70, 9); } return 650; } },
  zigzag: { name: "Long rails", tone: 1, make(C, y, r) { const n = 5, f = r() < 0.5; for (let i = 0; i < n; i++) { const a = y + 60 + i * 300, L = (i % 2 === 0) !== f; if (L) C.seg(0, a, 640, a + 136); else C.seg(TW, a, 160, a + 136); } const i = 2, a = y + 60 + i * 300, L = !f; const x = 400, rail = a + 136 * (L ? x / 640 : (TW - x) / 640); C.hazard({ type: "crusher", x1: x - 53, x2: x + 53, railY: rail, period: 8, down: 0.15, phase: r() * 8, drop: 120, name: "crushed" }); return 60 + n * 300 + 40; } },
  spinners: { name: "Spinners", tone: 2, make(C, y, r) { C.spin(210, y + 130, 105, 1.5); C.spin(590, y + 130, 105, -1.5); C.spin(400, y + 390, 120, r() < 0.5 ? 1.2 : -1.2, 3); C.seg(0, y + 200, 60, y + 212); C.seg(TW, y + 200, 740, y + 212); return 580; } },
  funnel: { name: "Funnel", tone: 3, make(C, y) { C.seg(0, y + 30, 335, y + 330); C.seg(TW, y + 30, 465, y + 330); C.seg(335, y + 330, 335, y + 390); C.seg(465, y + 330, 465, y + 390); return 480; } },
  bumpers: { name: "Bumper garden", tone: 4, make(C, y) { [[150, 60], [400, 80], [650, 60], [280, 220], [520, 220], [120, 370], [400, 380], [680, 370], [280, 530], [520, 530]].forEach(([x, b]) => C.peg(x, y + b, 20, { rest: E_BUMPER, kind: "bumper" })); return 660; } },
  steep: { name: "Fast rails", tone: 1, make(C, y, r) { const f = r() < 0.5; for (let i = 0; i < 3; i++) { const a = y + 40 + i * 330, L = (i % 2 === 0) !== f; if (L) C.seg(0, a, 640, a + 180); else C.seg(TW, a, 160, a + 180); } const L = f, a = y + 370, x = L ? 330 : 470, rail = a + 180 * 330 / 640; C.hazard({ type: "saw", cx: x, cy: rail - 141, r: 30, av: 9, name: "shredded" }); return 1060; } },
  comb: { name: "Ledges", tone: 0, make(C, y) { C.seg(0, y + 40, 300, y + 82); C.seg(TW, y + 140, 500, y + 182); C.seg(0, y + 240, 300, y + 282); C.seg(TW, y + 340, 500, y + 382); C.peg(400, y + 80, 13); C.peg(400, y + 280, 13); return 470; } },
  windmill: { name: "Windmill", tone: 2, make(C, y, r) { C.seg(0, y + 40, 110, y + 80); C.seg(TW, y + 40, 690, y + 80); C.spin(400, y + 170, 140, r() < 0.5 ? 1.35 : -1.35, 3, { rad: 8 }); C.peg(130, y + 250, 14); C.peg(670, y + 250, 14); return 400; } },
  gears: { name: "Clockwork", tone: 2, make(C, y) { C.spin(250, y + 170, 128, 1.1, 4, { rad: 8 }); C.spin(550, y + 170, 128, -1.1, 4, { rad: 8 }); C.seg(0, y + 60, 78, y + 100); C.seg(TW, y + 60, 722, y + 100); C.seg(0, y + 330, 150, y + 372); C.seg(TW, y + 330, 650, y + 372); C.peg(400, y + 380, 12); return 480; } },
  split: { name: "The split", tone: 5, make(C, y, r) { const m = r() < 0.5, X = (x) => (m ? TW - x : x); // one lane is quick but has a crusher, the other is slow and safe
    C.seg(400, y + 90, 400, y + 860, { rad: 9 }); C.peg(400, y + 80, 15, { kind: "bumper", rest: E_BUMPER });
    C.seg(X(0), y + 180, X(255), y + 285, { fast: 1 }); C.seg(X(391), y + 430, X(140), y + 535, { fast: 1 }); C.seg(X(0), y + 680, X(255), y + 785, { fast: 1 }); C.hazard({ type: "crusher", x1: Math.min(X(212), X(300)), x2: Math.max(X(212), X(300)), railY: y + 430 + 105 * (391 - 256) / 251, period: 4.6, down: 0.16, phase: r() * 4, drop: 110, name: "crushed" });
    for (let i = 0; i < 5; i++) { const a = y + 160 + i * 138; if (i % 2 === 0) C.seg(X(TW), a, X(505), a + 54); else C.seg(X(409), a, X(698), a + 54); } C.lanes = { y: y + 40, risky: m ? 1 : 0 }; return 930; } },
  boost: { name: "Boost belts", tone: 5, make(C, y, r) { const f = r() < 0.5, X = (x) => (f ? TW - x : x); C.seg(X(0), y + 50, X(600), y + 120); C.seg(X(250), y + 79, X(480), y + 106, { rad: 7.5, boost: 5200 }); C.seg(X(TW), y + 330, X(200), y + 400); C.seg(X(550), y + 359, X(320), y + 386, { rad: 7.5, boost: 5200 }); C.peg(X(90), y + 440, 16, { kind: "bumper", rest: E_BUMPER }); return 560; } },
  /* battle royale only */
  tramp: { name: "Trampolines", tone: 4, make(C, y) { [[140, 130, 1], [400, 210, -1], [660, 130, -1], [270, 380, 1], [530, 380, -1], [130, 590, 1], [400, 620, 1], [670, 590, -1]].forEach(([x, b, k]) => C.seg(x - 62, y + b - 13 * k, x + 62, y + b + 13 * k, { rad: 8, rest: 0.93, bounce: 1 })); return 740; } },
  stairs: { name: "Staircase", tone: 1, make(C, y, r) { const f = r() < 0.5; for (let i = 0; i < 4; i++) { const a = y + 60 + i * 135; if ((i % 2 === 0) !== f) C.seg(0, a, 600, a + 60); else C.seg(TW, a, 200, a + 60); } return 620; } },
  hourglass: { name: "Hourglass", tone: 3, make(C, y, r) { for (const b of [30, 500]) { C.seg(0, y + b, 325, y + b + 210); C.seg(TW, y + b, 475, y + b + 210); } C.spin(400, y + 390, 90, r() < 0.5 ? 1.4 : -1.4); return 830; } },
  sawmill: { name: "Sawmill", tone: 5, make(C, y, r) { for (let k = 0; k < 4; k++) if (k !== 1) for (let x = k % 2 ? 100 : 50; x < TW - 20; x += 100) C.peg(x, y + 60 + k * 170, 10); [220, 480].forEach((b, i) => C.hazard({ type: "saw", cx: 400, cy: y + b, x0: 400, sway: 290, f: 1.5, ph: i * 3.14 + r(), r: 30, av: 9, name: "shredded" })); return 680; } },
  presses: { name: "Double press", tone: 2, make(C, y, r) { const f = r() < 0.5, ph = r() * 5; for (let i = 0; i < 2; i++) { const a = y + 180 + i * 330, L = (i === 0) !== f, x = L ? 330 : 470; if (L) C.seg(0, a, 640, a + 120); else C.seg(TW, a, 160, a + 120); C.hazard({ type: "crusher", x1: x - 50, x2: x + 50, railY: a + 120 * 330 / 640, period: 5, down: 0.15, phase: ph + i * 2.5, drop: 110, name: "crushed" }); } return 720; } },
  swings: { name: "Swinging gates", tone: 0, make(C, y) { [[200, 130, 0], [600, 130, 3.14], [400, 330, 1.57], [200, 530, 3.14], [600, 530, 0]].forEach(([x, b, ph]) => C.spin(x, y + b, 100, 0, 1, { ang: Math.sin(ph) * 0.9, swing: 2, f: 2.2, ph })); return 680; } }
};
export const TONES = ["#1f6f78", "#28508f", "#a83a3f", "#5d3f8c", "#c27a1c", "#2f7d4f"];

export function buildCourse(seed, round, royale) {
  const r = rng(seed), segs = [], pegs = [], spinners = [], hazards = [], zones = [];
  const C = { seg: (x1, y1, x2, y2, o) => segs.push(Object.assign({ x1, y1, x2, y2, rad: 6, rest: E_RAIL, kind: "wall" }, o)), peg: (x, y, R, o) => pegs.push(Object.assign({ x, y, r: R || 10, rest: E_PIN, kind: "peg", hit: 0 }, o)), spin: (cx, cy, len, av, arms, o) => spinners.push(Object.assign({ cx, cy, len, av, arms: arms || 2, ang: r() * 6, rad: 7, rest: E_RAIL }, o)), hazard: (h) => hazards.push(h) };
  /* the gate and the starting funnel */
  C.seg(70, 230, 730, 230, { kind: "gate", rad: 5 }); C.seg(0, 240, 150, 330); C.seg(TW, 240, 650, 330); zones.push({ name: "Start", y: 0, h: 400, tone: 3 });
  const pick = (a) => a.splice(Math.floor(r() * a.length), 1)[0], open = ["pins", "bumpers", "comb"], turn = ["spinners", "windmill", "gears"], roll = ["zigzag", "steep", "boost"], plan = [pick(open), pick(roll), pick(turn), "split", pick(open), pick(roll), pick(turn), "funnel"]; if (round >= 2) plan.splice(7, 0, pick(open)); if (round >= 3) plan.splice(8, 0, pick(roll));
  if (royale) { const o = ["pins", "bumpers", "comb"], u = ["spinners", "windmill", "gears"], l = ["zigzag", "steep", "boost"]; const w = ["tramp", "swings", "sawmill", "presses", "hourglass"]; plan.splice(0, plan.length, pick(o), pick(u), pick(w), pick(l), "split", pick(w), pick(o), "stairs", pick(w), pick(u), pick(l), pick(w), pick(o), pick(w), pick(u), "funnel"); }
  let y = 400; for (const k of plan) { const S = SECTIONS[k], h = S.make(C, y, r); zones.push({ name: S.name, key: k, y, h, tone: S.tone }); y += h; }
  /* the home straight: two shallow rails, a trapdoor, and the line */
  const h0 = y; C.seg(0, y + 60, 560, y + 220); C.hazard({ type: "trapdoor", x1: 290, x2: 390, railY: y + 60 + 160 * 340 / 560, period: 5, open: 0.6, phase: r() * 5, name: "lost in the pit" }); C.seg(TW, y + 420, 240, y + 580); const finish = y + 900; C.seg(0, finish - 200, 180, finish - 160); C.seg(TW, finish - 200, 620, finish - 160); const H = finish + (royale ? 700 : 380), hEnd = royale ? finish + 60 : H; zones.push({ name: "Home straight", key: "home", y: h0, h: hEnd - h0, tone: 3 });
  if (royale) { C.seg(0, H - 170, 400, H - 60, { rad: 10, rest: 0.3 }); C.seg(TW, H - 170, 400, H - 60, { rad: 10, rest: 0.3 }); C.spin(400, H - 275, 150, r() < 0.5 ? 1.6 : -1.6, 3, { rad: 8 }); zones.push({ name: "The pit", key: "pit", y: hEnd, h: H - hEnd, tone: 2 }); } // a stirred bowl for the last stand
  else C.seg(0, H - 40, TW, H - 40, { rad: 10, rest: 0.15 });
  /* look-up bins, so a marble only checks what is close to it */
  const T = { segs, pegs, spinners, hazards, zones, finish, H, lanes: C.lanes, seed }; T.bin = () => { const n = Math.ceil(H / 100) + 2, S = Array.from({ length: n }, () => []), P = Array.from({ length: n }, () => []), W = Array.from({ length: n }, () => []), put = (B, a, b, o) => { for (let i = Math.max(0, Math.floor((a - 40) / 100)); i <= Math.min(n - 1, Math.floor((b + 40) / 100)); i++) B[i].push(o); }; T.segs.forEach((s) => put(S, Math.min(s.y1, s.y2), Math.max(s.y1, s.y2), s)); pegs.forEach((p) => put(P, p.y - p.r, p.y + p.r, p)); spinners.forEach((w) => put(W, w.cy - w.len, w.cy + w.len, w)); T.S = S; T.P = P; T.W = W; }; T.bin(); return T;
}

/* ================= one heat ================= */
const STORM_V = 510, STORM = { type: "line", name: "caught by the red line" };
export class Race {
  constructor(countries, seed, round, grace, royale) {
    this.track = buildCourse(seed, round || 0, royale); this.grace = grace || 6; const slot = countries.map((_, i) => i).sort(() => Math.random() - 0.5);
    this.marbles = countries.map((c, i) => { const k = slot[i]; return { c, x: 150 + (k % 4) * 165 + (Math.random() - 0.5) * 20, y: 190 - Math.floor(k / 4) * 40, vx: 0, vy: 0, ang: 0, av: 0, r: MR, done: false, time: null, stillFor: 0, best: 0, bestT: 0, cn: null, dead: false, deadHow: null, deadT: 0, nudges: 3, charge: 0, shells: 1, shell: 0, think: 1 + Math.random() * 4, ai: true }; });
    this.time = 0; this.started = false; this.finished = []; this.over = false; this.after = null; this.acc = 0; this.ev = null; this.storm = null; this.winner = null;
    /* battle royale: everyone on one course, packed in rows, with a red line that sweeps down behind the pack */
    if (royale) { this.storm = { y: -60, v: 0, wait: 1.5, pit: false, next: 0 }; this.marbles.forEach((m, i) => { const k = slot[i]; m.x = 85 + (k % 16) * 42 + (Math.random() - 0.5) * 5; m.y = 206 - Math.floor(k / 16) * 40; m.shells = 2; }); }
  }
  open() { this.started = true; this.track.segs = this.track.segs.filter((s) => s.kind !== "gate"); this.track.bin(); }
  emit(t, m, a, b) { if (this.ev) this.ev(t, m, a, b); }
  /* a flick of the finger: sideways, with a little hop */
  nudge(m, dir) { if (!this.started || m.dead || m.done || m.nudges < 1) return false; m.nudges--; m.vx += dir * 620; m.vy -= 260; m.cn = null; this.emit("nudge", m, dir); return true; }
  /* a steel shell: nothing can break this marble for a moment */
  armor(m) { if (!this.started || m.dead || m.done || m.shells < 1) return false; m.shells--; m.shell = 1.5; this.emit("shell", m); return true; }
  step(s) { this.acc += s; while (this.acc >= DT && !this.over) { this.sub(DT); this.acc -= DT; } }
  sub(dt) {
    const T = this.track, ms = this.marbles; if (this.started) this.time += dt; for (const w of T.spinners) { if (w.swing) w.av = w.swing * Math.cos(this.time * w.f + w.ph); w.ang += w.av * dt; } for (const p of T.pegs) if (p.hit > 0) p.hit -= dt * 3;
    for (const m of ms) {
      if (m.dead) continue; if (m.done && m.y > T.H - 120) { m.vx *= 0.98; m.vy *= 0.98; continue; }
      if (this.started && !m.done) { if (m.nudges < 3) { m.charge += dt / 2.6; if (m.charge >= 1) { m.charge = 0; m.nudges++; } } if (m.shell > 0) m.shell -= dt; if (m.ai) { m.think -= dt; if (m.think < 0) { m.think = 2.5 + Math.random() * 4; if (Math.random() < 0.7) this.nudge(m, m.x < 160 ? 1 : m.x > 640 ? -1 : Math.random() < 0.5 ? 1 : -1); } } }
      if (m.cn) { const n = m.cn, gn = G * n.y, tgx = -gn * n.x, tgy = G - gn * n.y; m.vx += (gn * n.x + tgx * ROLL) * dt; m.vy += (gn * n.y + tgy * ROLL) * dt; const tx = -n.y, ty = n.x, vt = m.vx * tx + m.vy * ty, rr = Math.min(Math.abs(vt), ROLL_RES * G * dt) * Math.sign(vt); m.vx -= rr * tx; m.vy -= rr * ty; if (m.push) { const s = m.push * Math.sign(vt || tx * T.dir || 1) * dt; m.vx += tx * s; m.vy += ty * s; } m.av = vt / m.r; } else m.vy += G * dt;
      m.x += m.vx * dt; m.y += m.vy * dt; m.ang += m.av * dt; m.cn = null; m.push = 0;
      if (m.x < m.r) { m.x = m.r; if (m.vx < 0) m.vx *= -E_WALL; } else if (m.x > TW - m.r) { m.x = TW - m.r; if (m.vx > 0) m.vx *= -E_WALL; } if (m.y < m.r) { m.y = m.r; m.vy = Math.abs(m.vy) * E_WALL; }
      const b = Math.max(0, Math.min(T.S.length - 1, Math.floor(m.y / 100)));
      for (const s of T.S[b]) this.seg(m, s.x1, s.y1, s.x2, s.y2, s.rad, s.rest, 0, 0, 0, s.boost);
      for (const w of T.W[b]) { const dx = m.x - w.cx, dy = m.y - w.cy, R = w.len + w.rad + m.r + 2; if (dx * dx + dy * dy < R * R) for (let a = 0; a < w.arms; a++) { const g = w.ang + a * Math.PI / w.arms, ex = Math.cos(g) * w.len, ey = Math.sin(g) * w.len; this.seg(m, w.cx - ex, w.cy - ey, w.cx + ex, w.cy + ey, w.rad, w.rest, w.cx, w.cy, w.av, 0); } }
      for (const p of T.P[b]) { const dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy), min = m.r + p.r; if (d < min && d > 0) { const nx = dx / d, ny = dy / d; m.x += nx * (min - d); m.y += ny * (min - d); p.hit = 1; this.resolve(m, nx, ny, 0, 0, p.rest, p.kind === "bumper"); if (p.kind === "bumper") { m.vx += nx * 260; m.vy += ny * 260; } } }
    }
    /* with 64 marbles, keep the living sorted by height so each one is only compared with its neighbours */
    const near = this.storm ? this.byHeight() : ms;
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const a = near[i], b = near[j]; if (a.dead || b.dead) continue; const dx = b.x - a.x, dy = b.y - a.y; if (this.storm && dy > 48) break; if (dx > 40 || dx < -40 || dy > 40 || dy < -40) continue; const d = Math.hypot(dx, dy), min = a.r + b.r; if (d < min && d > 0) { const nx = dx / d, ny = dy / d, pen = (min - d) / 2; a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen; const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; if (vn < 0) { const J = -(1 + E_MARBLE) * vn / 2; a.vx -= J * nx; a.vy -= J * ny; b.vx += J * nx; b.vy += J * ny; this.hit(a, -vn * 0.7, false); } } }
    if (this.started) for (const h of T.hazards) {
      if (h.type === "crusher") { const p = (this.time + h.phase) % h.period; h.active = p < h.down; h.t = p; if (h.active) for (const m of ms) if (!m.dead && !m.done && m.x > h.x1 - m.r * 0.5 && m.x < h.x2 + m.r * 0.5 && m.y > h.railY - h.drop && m.y < h.railY + 10) this.smash(m, h); }
      else if (h.type === "saw") { h.ang = (h.ang || 0) + h.av * dt; if (h.sway) h.cx = h.x0 + Math.sin(this.time * h.f + h.ph) * h.sway; for (const m of ms) if (!m.dead && !m.done && Math.hypot(m.x - h.cx, m.y - h.cy) < m.r + h.r - 6) this.smash(m, h); }
      else { const p = (this.time + h.phase) % h.period; h.active = p < h.open; h.t = p; if (h.active) for (const m of ms) if (!m.dead && !m.done && m.x > h.x1 + 4 && m.x < h.x2 - 4 && Math.abs(m.y - (h.railY - m.r - 6)) < 30) this.smash(m, h); }
    }
    for (const m of ms) {
      if (m.dead) { m.deadT += dt; continue; } if (this.storm && m.y > T.H - 30) { m.y = T.H - 90; m.vy = 0; } if (!this.storm && !m.done && m.y > T.finish) { m.done = true; m.time = this.time; this.finished.push(m); this.emit("finish", m, this.finished.length); if (!this.storm && this.finished.length === 4) this.after = this.time; }
      if (!m.done && this.started) { if (Math.hypot(m.vx, m.vy) < 40) m.stillFor += dt; else m.stillFor = 0; if (m.stillFor > 1.6) { m.vx += (Math.random() - 0.5) * 900; m.vy -= 500; m.stillFor = 0; } }
      if (m.y > m.best + 1) { m.best = m.y; m.bestT = this.time; } else if (!m.done && this.started && this.time - m.bestT > 3.5) { m.vx += (Math.random() < 0.5 ? -1 : 1) * (700 + Math.random() * 500); m.vy = -700; m.bestT = this.time; }
    }
    if (this.storm) { if (this.started) this.sweep(dt); return; }
    if (this.started && (ms.every((m) => m.done || m.dead) || (this.after !== null && this.time - this.after > this.grace) || this.time > 60)) this.over = true;
  }
  byHeight() { let L = this.live; if (!L) L = this.live = this.marbles.slice(); let k = 0; for (const m of L) if (!m.dead) L[k++] = m; L.length = k; for (let i = 1; i < k; i++) { const m = L[i]; let j = i - 1; while (j >= 0 && L[j].y > m.y) { L[j + 1] = L[j]; j--; } L[j + 1] = m; } return L; }
  alive() { let n = 0; for (const m of this.marbles) if (!m.dead) n++; return n; }
  /* The line wants fewer marbles left the closer the leader is to the finish: 64 at the top, 1 at the bottom. It moves
     down to whoever is one place too many, at a slow top speed, so a marble that keeps rolling outruns it and reaches the pit at the bottom. */
  sweep(dt) {
    const S = this.storm, ms = this.marbles; if (this.winner) { if (this.time - this.after > 0.7) this.over = true; return; }
    const L = this.byHeight(), at = (i) => L[L.length - 1 - i].y, p = Math.max(0, Math.min(1, (at(0) - 900) / (this.track.finish - 2400)));
    if (!S.pit && S.y > this.track.finish + 60) { S.pit = true; this.emit("pit", ms.find((m) => !m.dead)); }
    if (S.pit) { // the last stand: the line sinks to the highest marble, breaks that one, then waits a beat
      let top = null, n = 0; for (const m of ms) if (!m.dead) { n++; if (m.shell <= 0 && (!top || m.y < top.y)) top = m; }
      if (top && top.y - MR > S.y) S.y = Math.min(top.y - MR, S.y + STORM_V * 0.5 * dt); else if (top && this.time > S.next) { this.smash(top, STORM); S.next = this.time + (n > 12 ? 0.15 : n > 5 ? 0.35 : 0.6); }
    } else if (this.time > S.wait) { const keep = Math.max(1, Math.ceil(ms.length * Math.pow(1 - p, 1.6))), goal = L.length > keep ? at(keep) + MR : S.y, want = Math.max(0, Math.min(STORM_V, (goal - S.y) * 6)); S.v += (want - S.v) * Math.min(1, dt * 5); S.y += S.v * dt; for (const m of L) { if (m.y >= S.y) break; this.smash(m, STORM); } }
    const first = this.finished[0] || (this.alive() === 1 ? ms.find((m) => !m.dead) : null) || (this.time > 120 ? this.order()[0] : null);
    if (first) { this.winner = first; this.after = this.time; this.order().forEach((m, i) => { m.place = i + 1; }); this.emit("win", first); }
  }
  smash(m, h) { if (this.storm && (this.winner || this.alive() < 2)) return; if (m.shell > 0) { if (!m.saved || this.time - m.saved > 0.4) { m.saved = this.time; this.emit("saved", m, h); } if (h.type === "saw") { const d = Math.hypot(m.x - h.cx, m.y - h.cy) || 1; m.vx += (m.x - h.cx) / d * 60; } return; } if (this.storm) m.place = this.alive(); m.dead = true; m.deadHow = h.name; m.deadT = 0; m.cn = null; this.emit("smash", m, h); }
  resolve(m, nx, ny, sx, sy, rest, bumper) { const rx = m.vx - sx, ry = m.vy - sy, vn = rx * nx + ry * ny; if (vn >= 0) return; const tx = -ny, ty = nx, vt = rx * tx + ry * ty, e = -vn < 0.25 * PXM ? 0 : rest, jn = (1 + e) * -vn; m.vx += jn * nx; m.vy += jn * ny; const jt = e > 0 ? Math.min(Math.abs(vt), MU * jn) * Math.sign(vt) : 0; m.vx -= jt * tx; m.vy -= jt * ty; m.av = (vt - jt) / m.r; if (e === 0) m.cn = { x: nx, y: ny }; if (-vn > 0.3 * PXM) this.hit(m, -vn, bumper); }
  seg(m, x1, y1, x2, y2, rad, rest, cx, cy, av, boost) { const ex = x2 - x1, ey = y2 - y1; let t = ((m.x - x1) * ex + (m.y - y1) * ey) / (ex * ex + ey * ey); t = t < 0 ? 0 : t > 1 ? 1 : t; const px = x1 + ex * t, py = y1 + ey * t, dx = m.x - px, dy = m.y - py, min = m.r + rad, d2 = dx * dx + dy * dy; if (d2 >= min * min || d2 === 0) return; const d = Math.sqrt(d2), nx = dx / d, ny = dy / d; m.x += nx * (min - d); m.y += ny * (min - d); this.resolve(m, nx, ny, av ? -av * (py - cy) : 0, av ? av * (px - cx) : 0, rest, false); if (boost && ny < 0) { const L = Math.hypot(ex, ey), k = boost * DT * (ey > 0 ? 1 : -1); m.vx += ex / L * k; m.vy += ey / L * k; m.boosted = this.time; } }
  hit(m, v, bumper) { this.emit("hit", m, Math.min(1, v / (4 * PXM)) * (bumper ? 1.3 : 1), bumper); }
  order() { return this.marbles.slice().sort((a, b) => (a.dead !== b.dead ? (a.dead ? 1 : -1) : a.done && b.done ? a.time - b.time : a.done !== b.done ? (a.done ? -1 : 1) : a.dead ? b.deadT < a.deadT ? 1 : -1 : b.y - a.y)); }
  /* final order. Marbles within 0.03 s tie, and a tie is settled by country facts */
  classify() {
    const res = this.marbles.slice().sort((a, b) => (a.dead !== b.dead ? (a.dead ? 1 : -1) : a.done && b.done ? a.time - b.time : a.done !== b.done ? (a.done ? -1 : 1) : b.best - a.best)).map((m) => ({ m, c: m.c, time: m.time, done: m.done, dead: m.dead, note: null })); const ties = []; let i = 0;
    while (i < res.length) { let j = i; while (j + 1 < res.length && res[j].done && res[j + 1].done && res[j + 1].time - res[j].time < 0.03) j++; if (j > i) { const g = res.slice(i, j + 1); let by = null; g.sort((a, b) => { for (const t of TIEBREAKERS) { const d = (b.c[t.key] - a.c[t.key]) * t.dir; if (d) { by = by || t; return d; } } return 0; }); if (by) { g.forEach((x) => { x.note = "Photo finish: " + by.label + " " + by.fmt(x.c[by.key]); }); ties.push({ who: g.map((x) => x.c.name), by: by.label }); } res.splice(i, g.length, ...g); } i = j + 1; }
    return { order: res, ties };
  }
}

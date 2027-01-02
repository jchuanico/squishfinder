/* Squish Hockey: how a squish skates, shoots, passes and makes saves. No drawing in here: pose() works out where the skates,
   hands and stick blade should be, in the player's own space (+x to its left, +z the way it faces, ice at y 0).
   Every squish shoots from its left side: bottom hand on +x, top hand on -x. */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2, ease = (t) => t * t * (3 - 2 * t);
const P = (x, y, z) => ({ x, y, z }), to = (p, x, y, z, k) => { p.x += (x - p.x) * k; p.y += (y - p.y) * k; p.z += (z - p.z) * k; };

export function newPose() {
  return { ph: Math.random() * 6, eff: 0, slide: 0, cross: 0, blade: P(0.3, 0.05, 0.95), top: P(-0.6, 0.72, 0.5), low: P(0.1, 0.4, 0.7), two: 1, feet: [-1, 1].map((s) => ({ x: s * 0.25, y: 0, z: 0, yaw: s * 0.1, pitch: 0, roll: 0, push: 0 })),
    twist: 0, lean: 0, roll: 0, sway: 0, bob: 0, kind: "pass", ax: 0, az: 0, recv: 0, drop: 0, trap: P(0.95, 0.75, 0.5), block: P(-0.9, 0.62, 0.55), fly: 0, look: 0, swing: 9 };
}
/* keyframes: [time, blade x y z, top hand x y z, twist of the body] */
const KEYS = {
  slap: [[0, 1.0, 0.45, 0.1, -0.2, 0.95, 0.85, 0.7], [0.04, 0.35, 0.05, 0.98, -0.5, 0.78, 0.66, 0.1], [0.1, -0.3, 0.5, 1.5, -0.2, 0.82, 0.78, -0.45], [0.19, -0.95, 1.5, 0.95, 0.1, 1.0, 0.72, -0.8], [0.34, -0.9, 1.45, 0.85, 0.08, 0.98, 0.7, -0.72]],
  ot: [[0, 1.0, 0.4, 0.2, -0.2, 0.92, 0.85, 0.75], [0.035, 0.3, 0.05, 1.0, -0.5, 0.74, 0.66, 0.05], [0.09, -0.4, 0.5, 1.5, -0.15, 0.8, 0.8, -0.6], [0.17, -1.0, 1.6, 0.85, 0.15, 1.02, 0.72, -0.95], [0.36, -0.95, 1.5, 0.75, 0.12, 1.0, 0.7, -0.85]],
  wrist: [[0, 0.5, 0.05, 0.6, -0.62, 0.75, 0.42, 0.35], [0.045, 0.28, 0.05, 1.1, -0.55, 0.74, 0.58, 0.05], [0.11, 0.0, 0.5, 1.6, -0.3, 0.72, 0.72, -0.25], [0.2, -0.15, 0.85, 1.6, -0.2, 0.74, 0.74, -0.4], [0.32, -0.12, 0.8, 1.55, -0.2, 0.74, 0.74, -0.35]],
  pass: [[0, 0.52, 0.05, 0.5, -0.62, 0.74, 0.42, 0.3], [0.05, 0.25, 0.05, 1.08, -0.55, 0.72, 0.58, 0], [0.13, -0.05, 0.1, 1.5, -0.35, 0.68, 0.72, -0.25], [0.28, -0.08, 0.12, 1.5, -0.33, 0.68, 0.72, -0.25]],
  wrap: [[0, 0.5, 0.05, 1.0, -0.5, 0.66, 0.6, 0.35], [0.06, 0.2, 0.05, 1.45, -0.35, 0.62, 0.75, 0], [0.16, -0.45, 0.06, 1.5, -0.2, 0.6, 0.8, -0.5], [0.3, -0.5, 0.08, 1.4, -0.2, 0.62, 0.78, -0.5]]
};
KEYS.dump = KEYS.wrist; KEYS.stuff = KEYS.wrap;
const key = (K, t) => { let i = 0; while (i < K.length - 2 && K[i + 1][0] < t) i++; const a = K[i], b = K[i + 1], u = ease(clamp((t - a[0]) / (b[0] - a[0]), 0, 1)); return a.map((v, j) => lerp(v, b[j], u)); };

/* q: recorded player; c: {v, lat, fwd (own-space velocity), ax, az (own-space acceleration), own, L: puck in own space, state, happy, T, look} */
export function pose(o, q, c, dt) {
  const k = (r) => 1 - Math.exp(-r * dt), v = c.v, A0 = o.feet; o.ax += (c.ax - o.ax) * k(14); o.az += (c.az - o.az) * k(14);
  const down = q.down > 0, coast = o.az < -3 && v > 1, want = down ? 0 : clamp(v / 3.2, 0, 1) * (coast ? 0.12 : 0.62 + clamp(o.az / 22, 0, 0.3) + (q.fast ? 0.28 : 0)); o.eff += (want - o.eff) * k(9); const A = o.eff;
  o.slide += (clamp((Math.abs(c.lat) - 2.3) / 3.2, 0, 1) * (down ? 0 : 1) - o.slide) * k(18); o.cross += (clamp(o.ax / 26, -1, 1) * clamp(v / 6, 0, 1) * (1 - o.slide) - o.cross) * k(10); const back = clamp((-c.fwd - 1) / 2, 0, 1) * (1 - o.slide);
  if (A > 0.03) o.ph += dt * (4.2 + v * 0.82 + (q.fast ? 1.5 : 0)) * (c.goalie ? 0.6 : 1); const S = Math.sin(o.ph);
  /* skates */
  A0.forEach((f, i) => {
    const s = i ? 1 : -1, p = ((o.ph / TAU + (i ? 0.5 : 0)) % 1 + 1) % 1; let x, y = 0, z, yaw, pitch = 0, roll;
    if (p < 0.56) { const e = ease(p / 0.56); x = s * (0.24 + 0.72 * e * A); z = 0.24 * A - 1.0 * e * A; yaw = s * (0.08 + 0.85 * e * A); roll = s * e * 0.5 * A; f.push = Math.sin(Math.min(1, p / 0.5) * Math.PI) * A; }
    else { const u = (p - 0.56) / 0.44, e = ease(u); x = s * (0.24 + 0.72 * A * (1 - e)); z = (-0.76 + e) * A; y = Math.sin(u * Math.PI) * 0.26 * A; yaw = s * (0.08 + 0.85 * A * (1 - e)); pitch = Math.sin(u * Math.PI) * 0.75 * A; roll = s * 0.5 * A * (1 - e); f.push = 0; if (s * o.cross < 0) { const cr = Math.abs(o.cross) * Math.sin(u * Math.PI * 0.8); x = lerp(x, -s * 0.34, cr); z = lerp(z, 0.42, cr); } }
    if (back > 0) { const w = Math.sin(o.ph + (i ? Math.PI : 0)); x = lerp(x, s * (0.36 + 0.24 * w), back); z = lerp(z, 0.16 * Math.cos(o.ph + (i ? Math.PI : 0)), back); y *= 1 - back; yaw = lerp(yaw, -s * 0.25 * w, back); pitch *= 1 - back; }
    if (o.slide > 0) { const lead = Math.sign(c.lat || 1) === s ? 1 : 0; x = lerp(x, s * 0.52, o.slide); z = lerp(z, lead ? 0.16 : -0.1, o.slide); y *= 1 - o.slide; yaw = lerp(yaw, s * 0.06, o.slide); pitch *= 1 - o.slide; roll = lerp(roll, Math.sign(c.lat) * 0.55, o.slide); }
    if (q.charge >= 0 || q.arm) { x = lerp(x, s * 0.5, 0.7); z = lerp(z, s * 0.22, 0.7); y *= 0.3; }
    if (c.goalie) { x = s * (0.42 + 0.1 * Math.abs(S) * A); z = 0.05; y = 0; yaw = s * 0.2; pitch = 0; }
    if (c.happy) { y += 0.12 + 0.12 * Math.sin(c.T * 16 + i * 3); pitch = 0.4; }
    const r = k(down ? 8 : 30); f.x += (x - f.x) * r; f.y += (y - f.y) * r; f.z += (z - f.z) * r; f.yaw += (yaw - f.yaw) * r; f.pitch += (pitch - f.pitch) * r; f.roll += (roll - f.roll) * r;
  });
  /* body: weight rides over the gliding leg, leans into turns, digs in on a stop */
  const wave = S * A, set = (n, t, r) => { o[n] += (t - o[n]) * k(r); };
  set("sway", wave * 0.15, 22); set("bob", (Math.abs(S) * 0.09 - 0.05) * A - o.slide * 0.08, 22); set("lean", down ? 0 : 0.05 + 0.2 * A * clamp(v / 8, 0, 1) - 0.1 * back + clamp(o.az, -30, 0) * 0.005 * (1 - o.slide) + (q.charge >= 0 || q.arm ? 0.12 : 0) + (q.chk > 0 ? 0.3 : 0), 12);
  set("roll", down ? 0 : clamp(-o.ax * 0.0125, -0.42, 0.42) * (1 - o.slide * 0.4) + Math.sign(c.lat) * o.slide * 0.34 - wave * 0.15, 13);
  /* stick and hands */
  const B = o.blade, H = o.top; let bx, by, bz, hx, hy, hz, tw = wave * 0.16 + clamp(c.look, -0.5, 0.5) * (c.own ? 0.15 : 0.55), rate = 16, two = 1; o.swing = q.swing;
  if (c.goalie) return goalie(o, q, c, k, down);
  const sw = q.swing, K = KEYS[o.kind] || KEYS.pass, end = K[K.length - 1][0];
  if (c.happy) { const w = Math.sin(c.T * 13); [bx, by, bz, hx, hy, hz] = [-1.0 - w * 0.25, 2.75, 0.15, -1.05, 1.42 + w * 0.06, 0.25]; two = 0; rate = 14; tw = w * 0.2; }
  else if (sw < end) { const f = key(K, sw); [, bx, by, bz, hx, hy, hz] = f; tw = f[7]; rate = 75; }
  else if (q.charge >= 0) { const g = q.charge; [bx, by, bz, hx, hy, hz] = [1.05 + g * 0.2, 0.35 + g * 1.25, 0.05 - g * 0.6, -0.3 + g * 0.55, 0.9 + g * 0.1, 0.85]; tw = 0.4 + g * 0.5; rate = 20; }
  else if (q.arm) { [bx, by, bz, hx, hy, hz] = [1.25, 1.4 + Math.sin(c.T * 22) * 0.05, -0.45, 0.25, 0.98, 0.9]; tw = 0.72; rate = 26; }
  else if (q.wrap >= 0) { [bx, by, bz, hx, hy, hz] = [clamp(c.L.x, -1, 1) - 0.27, 0.05, clamp(c.L.z - 0.28, 0.6, 1.5), -0.5, 0.7, 0.6]; tw = -clamp(c.L.x, -1, 1) * 0.4; rate = 30; }
  else if (q.chk > 0) { [bx, by, bz, hx, hy, hz] = [0.85, 0.62, 0.8, -0.55, 0.78, 0.68]; tw = 0.35; rate = 30; }
  else if (c.own) { const w = c.L; [bx, by, bz, hx, hy, hz] = [w.x - 0.27, 0.04, w.z - 0.3, -0.84 + (w.x - 0.28) * 0.5, 0.92, 0.34]; rate = 34; tw += (w.x - 0.28) * -0.5; }
  else if (c.recv > 0) { const d = Math.hypot(c.L.x, c.L.z) || 1, r = 1.15; [bx, by, bz, hx, hy, hz] = [clamp(c.L.x / d * r, -0.5, 1.1) - 0.1, 0.05, clamp(c.L.z / d * r, 0.35, 1.25), -0.78, 0.9, 0.34]; rate = 18; }
  else { [bx, by, bz, hx, hy, hz] = [0.45 + S * 0.34 * A, 0.07 + Math.max(0, S) * 0.14 * A, 0.95 - Math.abs(S) * 0.1 * A, -0.76 + S * 0.14 * A, 0.9, 0.34]; if (q.fast && A > 0.5) { two = 0; [bx, by, bz, hx, hy, hz] = [-0.35 + S * 0.25, 0.16, 1.5, -0.72 + S * 0.08, 0.62, 0.45 + S * 0.12]; } if (c.state === "faceoff") [bx, by, bz, hx, hy, hz] = [0.18, 0.05, 1.05, -0.74, 0.84, 0.36]; }
  if (o.recv > 0) { o.recv -= dt; bz -= 0.3 * Math.sin(clamp(o.recv / 0.22, 0, 1) * 3.14); } // soft hands: the blade gives a little when the puck arrives
  to(B, bx, by, bz, k(rate)); to(H, hx, hy, hz, k(rate * 0.8)); set("twist", tw, sw < end ? 40 : 14); set("two", two, 16);
  const f = o.low, free = c.happy ? [1.1, 1.5 + Math.sin(c.T * 13 + 1) * 0.16, 0.25] : [0.86, 0.62 + Math.abs(S) * 0.1, 0.18 - S * 0.5 * A]; // bottom hand: on the shaft, or pumping at the side
  to(f, free[0], free[1], free[2], k(24));
}
function goalie(o, q, c, k, down) {
  const B = o.blade, H = o.top, L = c.L, set = (n, t, r) => { o[n] += (t - o[n]) * k(r); }, near = clamp(1 - (Math.hypot(L.x, L.z) - 3) / 9, 0, 1), hot = c.shot ? 1 : 0, dive = q.dive > 0 ? 1 : 0, dd = c.dd;
  set("fly", dive || q.down > 0 ? 1 : 0, dive ? 26 : 7); set("twist", clamp(c.look, -0.4, 0.4) * 0.5, 10); const S = Math.sin(c.T * 3) * 0.03;
  let tx = 0.98, ty = 0.78 + S, tz = 0.5, bx = -0.98, by = 0.66 - S, bz = 0.5; const reach = hot * near, px = clamp(L.x, -1.7, 1.7), py = clamp(c.py, 0.25, 1.7);
  if (px > 0.1) { tx = lerp(tx, Math.max(0.45, px), reach); ty = lerp(ty, py, reach); tz = lerp(tz, 0.72, reach); } else if (px < -0.1) { bx = lerp(bx, Math.min(-0.45, px), reach); by = lerp(by, py, reach); bz = lerp(bz, 0.72, reach); }
  if (dive) { if (dd > 0) { tx = 1.45; ty = 0.85; } else { bx = -1.45; by = 0.75; } }
  if (q.hold) { tx = 0.16; ty = 0.62; tz = 0.86; bx = -0.3; by = 0.62; bz = 0.82; } if (c.happy) { const w = Math.sin(c.T * 12) * 0.15; tx = 1.05; ty = 1.75 + w; bx = -1.05; by = 1.7 - w; tz = bz = 0.15; }
  to(o.trap, tx, ty, tz, k(hot || dive ? 24 : 12)); to(o.block, bx, by, bz, k(hot || dive ? 24 : 12)); const b = o.block;
  to(H, b.x + 0.02, b.y + 0.12, b.z + 0.02, 1); if (q.swing < 0.28) { const f = key(KEYS.pass, q.swing); to(B, f[1] - 0.3, 0.06, f[3], k(50)); } else if (c.happy) to(B, b.x - 0.2, b.y + 1.1, 0.1, k(14)); else to(B, b.x + 0.62 + clamp(L.x, -1, 1) * 0.15 * near, Math.max(0.05, b.y - 0.72), 0.95, k(20));
  void down;
}

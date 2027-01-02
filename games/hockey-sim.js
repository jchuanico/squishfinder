/* Squish Hockey: the game itself, with no graphics, so it can be tested in Node.
   Units: about one squish width. x = across the rink, z = along it. Team 0 attacks -z (up the screen), team 1 attacks +z.
   Feel: two-button 16-bit hockey. Momentum skating, puck on the stick, goalies that track the puck with a small lag.
   That lag is the whole game: a one-timer or a wraparound beats the goalie because the goalie really is late. */
export const RINK = { W: 13, L: 30, C: 7.5, GZ: 24.5, GW: 1.9, GH: 1.9, GD: 1.7 };
const { W, L, C, GZ, GW, GH, GD } = RINK;
export const PR = 0.8; // skater radius
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), hyp = Math.hypot, sgn = (v) => (v < 0 ? -1 : 1);

export const DIFF = {
  easy:   { ant: 0.12, react: 0.225, tau: 0.15, gspd: 9.5,  gshuf: 5, spd: 0.88, steal: 0.9, acc: 0.62, think: 0.6,  face: 0.42, hit: 0.2, leak: 0.07 },
  medium: { ant: 0.15, react: 0.165,  tau: 0.115, gspd: 11.5, gshuf: 5.35,   spd: 0.96, steal: 1.8, acc: 0.42, think: 0.38, face: 0.3,  hit: 0.45,  leak: 0.045 },
  hard:   { ant: 0.27, react: 0.135, tau: 0.095, gspd: 12.5,  gshuf: 5.6, spd: 1.02, steal: 2.8, acc: 0.3,  think: 0.24, face: 0.21, hit: 0.85,  leak: 0.03 }
};

/* wall: keep a circle inside the rounded rink; returns the impact speed (0 = no contact) */
function wall(o, r, rest) {
  const hx = W - r, hz = L - r, cr = C - r, ax = Math.abs(o.x), az = Math.abs(o.z); let nx = 0, nz = 0, over = 0;
  if (ax > hx - cr && az > hz - cr) { const dx = ax - (hx - cr), dz = az - (hz - cr), d = hyp(dx, dz); if (d > cr) { nx = dx / d; nz = dz / d; over = d - cr; } }
  else if (ax > hx) { nx = 1; over = ax - hx; } else if (az > hz) { nz = 1; over = az - hz; }
  if (over <= 0) return 0;
  nx *= sgn(o.x); nz *= sgn(o.z); o.x -= nx * over; o.z -= nz * over;
  const vn = o.vx * nx + o.vz * nz; if (vn <= 0) return 0;
  o.vx -= nx * vn * (1 + rest); o.vz -= nz * vn * (1 + rest); o.wnx = nx; o.wnz = nz; return vn;
}
/* skaters can't pass through the nets */
function netBlock(o, r) {
  const s = sgn(o.z), az = Math.abs(o.z), x0 = GW + r, z0 = GZ - r * 0.6, z1 = GZ + GD + r * 0.75;
  if (Math.abs(o.x) >= x0 || az <= z0 || az >= z1) return;
  const px = x0 - Math.abs(o.x), pf = az - z0, pb = z1 - az;
  if (px <= pf && px <= pb) { const k = sgn(o.x); o.x = k * x0; if (o.vx * k < 0) o.vx = 0; }
  else if (pb < pf) { o.z = s * z1; if (o.vz * s < 0) o.vz = 0; } else { o.z = s * z0; if (o.vz * s > 0) o.vz = 0; }
}

export class Sim {
  /* o: {teams:[[6 stats],[6 stats]], diff, human:[bool,bool], skaters:5|3, period: seconds, rng}
     stats: {spd, sht, hit} about 0.9..1.1. Index 0 is the goalie, then C, LW, RW, LD, RD. */
  constructor(o) {
    this.o = o; this.rng = o.rng || Math.random; this.human = o.human || [true, false];
    this.D = [o.human && o.human[0] && !o.human[1] ? Object.assign({}, DIFF.medium, { spd: 1 }) : DIFF[o.diff || "medium"], DIFF[o.diff || "medium"]];
    this.skaters = o.skaters || 5; this.p = []; this.score = [0, 0]; this.period = 1; this.periodLen = o.period || 120; this.clock = this.periodLen; this.t = 0;
    this.stat = [0, 1].map(() => ({ shots: 0, hits: 0, ot: 0, otTry: 0, wrap: 0, wrapTry: 0, saves: 0, passes: 0, fo: 0 }));
    this.goals = []; this.read = [{}, {}]; /* what each goalie has learned */ this.ev = []; this.crowd = 0.25; this.ctl = [0, 0]; this.inp = [blank(), blank()]; this.prev = [blank(), blank()]; this.foPress = [null, null];
    for (let t = 0; t < 2; t++) for (let i = 0; i <= this.skaters; i++) {
      const s = o.teams[t][i];
      this.p.push({ id: this.p.length, team: t, role: i, g: i === 0, s, x: 0, z: 0, vx: 0, vz: 0, fx: 0, fz: t ? 1 : -1, down: 0, charge: -1, swing: 9, chk: 0, rec: 0, arm: 0, armT: 0, qp: null, wrap: null, cd: 0, st: 1, turbo: false, think: this.rng() * 0.4, plan: null, side: 1, jx: 0, jz: 0, jt: 0,
        sx: 0, lag: 0, save: null, hold: 0, dive: 0, fz0: 0, goals: 0, assists: 0 });
    }
    this.k = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, own: null, last: null, prev2: null, pass: null, shot: null };
    this.faceoff(0, 0, true);
  }
  emit(type, o) { this.ev.push(Object.assign({ type }, o)); }
  dir(t) { return t ? 1 : -1; }
  team(t) { return this.p.filter((q) => q.team === t && !q.g); }
  goalie(t) { return this.p[t * (this.skaters + 1)]; }
  get owner() { return this.k.own; }

  /* ---------------- face-offs ---------------- */
  faceoff(x, z, snap) {
    this.state = "faceoff"; this.fo = { x, z, t: 0, drop: 1.15 + this.rng() * 0.9, dropped: 0 }; this.foPress = [null, null];
    const k = this.k; Object.assign(k, { x, z, y: 0, vx: 0, vz: 0, vy: 0, own: null, pass: null, shot: null, last: null, prev2: null });
    const spot = { 1: [0, 1.25], 2: [-5, 1.7], 3: [5, 1.7], 4: [-3, 7], 5: [3, 7] };
    this.p.forEach((q) => {
      const s = this.dir(q.team); let tx, tz;
      if (q.g) { tx = 0; tz = -s * (GZ - 1); } else { const a = spot[q.role]; tx = clamp(x + a[0], -W + 1, W - 1); tz = clamp(z - s * a[1], -L + 2, L - 2); if (Math.abs(tz) > GZ - 1 && Math.abs(tx) < 3) tx = 3.4 * sgn(tx || x || 1); }
      q.from = [q.x, q.z]; q.to = [tx, tz]; if (snap) { q.x = tx; q.z = tz; }
      Object.assign(q, { vx: 0, vz: 0, down: 0, charge: -1, chk: 0, rec: 0, arm: 0, qp: null, wrap: null, cd: 0, save: null, hold: 0, dive: 0, plan: null, sx: x });
    });
    this.fo.move = snap ? 0 : 0.9; this.ctl = [this.p[1].id, this.p[this.skaters + 2].id];
  }
  stepFaceoff(dt) {
    const f = this.fo;
    if (f.move > 0) {
      f.move = Math.max(0, f.move - dt); const u = 1 - f.move / 0.9, e = u * u * (3 - 2 * u);
      this.p.forEach((q) => { const ox = q.x, oz = q.z; q.x = q.from[0] + (q.to[0] - q.from[0]) * e; q.z = q.from[1] + (q.to[1] - q.from[1]) * e; q.vx = (q.x - ox) / dt; q.vz = (q.z - oz) / dt; const v = hyp(q.vx, q.vz); if (v > 1) this.turn(q, q.vx / v, q.vz / v, dt, 12); });
      return;
    }
    this.p.forEach((q) => { q.vx = q.vz = 0; const s = this.dir(q.team); this.turn(q, q.g ? 0 : clamp((f.x - q.x) * 0.15, -0.6, 0.6), s, dt, 9); });
    f.t += dt;
    if (f.t < 0.35 && (this.edge(0, "a") || this.edge(1, "a"))) return; // button mashing from the last play
    for (let t = 0; t < 2; t++) if (this.human[t] && this.foPress[t] === null && (this.edge(t, "a") || this.edge(t, "b"))) this.foPress[t] = f.t;
    if (!f.dropped && f.t >= f.drop) { f.dropped = f.t; this.emit("drop", { x: f.x, z: f.z }); this.bot = [0, 1].map((t) => this.D[t].face * (0.75 + this.rng() * 0.8)); }
    if (!f.dropped) return;
    const r = [0, 1].map((t) => { if (!this.human[t]) return this.bot[t]; const q = this.foPress[t]; if (q === null) return 9; return q < f.dropped ? 0.5 + this.rng() * 0.2 : q - f.dropped; });
    const el = f.t - f.dropped; if (el < Math.min(r[0], r[1], 0.9)) return;
    const w = r[0] === r[1] ? (this.rng() < 0.5 ? 0 : 1) : r[0] < r[1] ? 0 : 1, c = this.p[w * (this.skaters + 1) + 1], s = this.dir(w);
    this.state = "play"; this.stat[w].fo++; this.k.last = c; c.swing = 0;
    const i = this.inp[w], m = hyp(i.x, i.z); let dx = 0, dz = -s; if (this.human[w] && m > 0.3) { dx = i.x / m; dz = i.z / m; } else dx = this.rng() < 0.5 ? -0.5 : 0.5;
    const to = this.pick(c, dx, dz); this.pass(c, to, 15); this.emit("faceoffwin", { team: w, x: f.x, z: f.z });
  }

  /* ---------------- helpers ---------------- */
  edge(t, b) { return this.inp[t][b] && !this.prev[t][b]; }
  turn(q, dx, dz, dt, rate) { const a = Math.atan2(q.fx, q.fz), b = Math.atan2(dx, dz); let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const n = a + clamp(d, -rate * dt, rate * dt); q.fx = Math.sin(n); q.fz = Math.cos(n); }
  near(t, x, z, not) { let b = null, bd = 1e9; this.p.forEach((q) => { if (q.team !== t || q.g || q === not || q.down > 0) return; const d = hyp(q.x - x, q.z - z); if (d < bd) { bd = d; b = q; } }); return [b, bd]; }
  laneOpen(a, x, z) { // smallest distance of any opponent to the segment a -> (x,z)
    const dx = x - a.x, dz = z - a.z, l2 = dx * dx + dz * dz || 1; let m = 9; for (let u = 0.1; u < 1; u += 0.1) { const nx = a.x + dx * u, nz = Math.abs(a.z + dz * u); if (Math.abs(nx) < GW + 0.3 && nz > GZ - 0.2 && nz < GZ + GD + 0.3) return 0; }
    this.p.forEach((q) => { if (q.team === a.team || q.down > 0) return; const u = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / l2, 0.08, 1); m = Math.min(m, hyp(a.x + dx * u - q.x, a.z + dz * u - q.z)); }); return m;
  }
  pick(q, dx, dz) { let b = null, bs = -9; this.team(q.team).forEach((m) => { if (m === q || m.down > 0) return; const ex = m.x - q.x, ez = m.z - q.z, d = hyp(ex, ez) || 1, c = (ex * dx + ez * dz) / d, s = c - Math.abs(d - 9) * 0.014 + Math.min(this.laneOpen(q, m.x, m.z), 1.5) * 0.06; if (s > bs) { bs = s; b = m; } }); return b; }
  stickPos(q) { const r = q.g ? 0.9 : 1.02, h = Math.sin(this.t * 9 + q.id) * 0.1; return [q.x + q.fx * r + q.fz * (0.28 + h), q.z + q.fz * r - q.fx * (0.28 + h)]; }

  /* ---------------- actions ---------------- */
  release(q) { const k = this.k; k.own = null; k.last = q; q.cd = 0.28; q.charge = -1; q.plan = null; k.shot = null; k.pass = null; }
  take(q) {
    const k = this.k, was = k.last; if (was && was !== q) { k.prev2 = was.team === q.team ? was : null; }
    if (k.last !== q) { k.last = q; } k.own = q; k.pass = null; k.shot = null; k.y = k.vy = 0; q.think = 0.15 + this.rng() * this.D[q.team].think; q.plan = null; q.charge = -1;
    if (this.human[q.team] && !q.g) this.ctl[q.team] = q.id;
    if (!was || was.team !== q.team) { const d = 1 - q.team; if (this.human[d]) { const b = this.near(d, q.x, q.z - this.dir(q.team) * -2)[0]; if (b) this.ctl[d] = b.id; } this.emit("turnover", { team: q.team }); }
  }
  pass(q, m, sp) {
    if (!m) return; const k = this.k; if (k.own === q) { const s = this.stickPos(q); k.x = s[0]; k.z = s[1]; } this.release(q);
    let d = hyp(m.x - k.x, m.z - k.z), v = sp || 20 + d * 0.38, tx = m.x, tz = m.z;
    for (let i = 0; i < 3; i++) { const t = d / v; tx = clamp(m.x + m.vx * t * 0.85, -W + 1, W - 1); tz = clamp(m.z + m.vz * t * 0.85, -L + 1, L - 1); d = hyp(tx - k.x, tz - k.z) || 1; }
    k.vx = (tx - k.x) / d * v; k.vz = (tz - k.z) / d * v; k.y = 0; k.vy = 0; k.pass = { to: m, t: 0, tried: {}, eta: d / v }; q.swing = 0; m.arm = 0; m.qp = null;
    if (!q.g) this.turn(q, k.vx / v, k.vz / v, 1, 2);
    this.stat[q.team].passes++; if (this.human[q.team]) this.ctl[q.team] = m.id; this.emit("pass", { id: q.id, x: k.x, z: k.z });
  }
  /* aim: -1..1 across the net (undefined = away from the goalie). kind: wrist, slap, ot, wrap */
  shoot(q, aim, power, kind, perfect) {
    const k = this.k, s = this.dir(q.team), gz = s * GZ, D = this.D[q.team], hum = this.human[q.team], st = this.stat[q.team], g = this.goalie(1 - q.team);
    if (k.own === q && kind !== "wrap") { const sp = this.stickPos(q); k.x = sp[0]; k.z = sp[1]; }
    const dist = hyp(k.x, gz - k.z); this.release(q); q.swing = 0; q.arm = 0;
    if (q.z * s < -2 && kind !== "ot") { const v = 27; k.vx = q.fx * v; k.vz = q.fz * v; k.vy = 3; this.emit("shot", { id: q.id, x: k.x, z: k.z, kind: "dump", power: 0.4 }); return; }
    let a = aim; if (a === undefined || Math.abs(a) < 0.25) a = clamp(-(g.x + g.vx * 0.08) * 1.4, -1, 1) * 0.72 || (this.rng() < 0.5 ? -0.6 : 0.6);
    const gauss = (this.rng() + this.rng() + this.rng() - 1.5) * 1.15;
    let sig = (hum ? 0.3 : D.acc) * (0.55 + dist * 0.055) / q.s.sht; if (kind === "slap") sig *= 1.25; if (kind === "ot") sig *= perfect ? 1 : 1.3; if (kind === "wrap") sig = 0.16;
    const tx = clamp(a, -1, 1) * (GW - 0.32) + gauss * sig, v = ({ wrist: 27, slap: 30, ot: perfect ? 35 : 31, wrap: 19 }[kind] + power * 9 * (kind === "slap" || kind === "wrist" ? 1 : 0)) * q.s.sht;
    const hy = kind === "wrap" ? 0.1 : clamp(0.15 + this.rng() * 1.35 + (kind === "slap" ? 0.25 : 0), 0.05, GH + 0.35), dx = tx - k.x, dz = gz + s * 0.2 - k.z, d = hyp(dx, dz) || 1, t = d / v;
    k.vx = dx / d * v; k.vz = dz / d * v; k.y = 0.05; k.vy = hy / t + 7 * t;
    let screen = 0; this.p.forEach((m) => { if (m.g || m === q) return; const u = ((m.x - k.x) * dx + (m.z - k.z) * dz) / (d * d); if (u > 0.3 && u < 0.97 && hyp(k.x + dx * u - m.x, k.z + dz * u - m.z) < 1) screen = 0.06; });
    k.shot = { by: q, kind, t: 0, perfect: !!perfect, tx, tried: {}, on: Math.abs(tx) < GW && hy < GH };
    if (k.shot.on) { st.shots++; } if (kind === "ot") st.otTry++; if (kind === "wrap") st.wrapTry++;
    const gd = this.D[1 - q.team]; g.save = { wait: gd.react * (1 - Math.min(0.5, 0.1 * (this.read[1 - q.team][kind] || 0))) * (0.8 + this.rng() * 0.45) + screen + (kind === "ot" ? (perfect ? 0.05 : 0.02) : kind === "wrap" ? 0.1 : 0), x: tx + gauss * 0.1, t: 0 };
    this.crowd = Math.min(1, this.crowd + (kind === "ot" || kind === "wrap" ? 0.3 : 0.16));
    this.turn(q, dx / d, dz / d, 1, 9);
    this.emit("shot", { id: q.id, x: k.x, z: k.z, kind, power, perfect: !!perfect });
  }
  canWrap(q) { const s = this.dir(q.team), a = q.z * s, ax = Math.abs(q.x); return a > GZ - 1.3 && ax < GW + 3 && a < GZ + GD + 2.2; }
  startWrap(q) {
    const s = this.dir(q.team); let side = Math.abs(q.x) > GW * 0.5 ? sgn(q.x) : Math.abs(q.vx) > 1 ? sgn(q.vx) : sgn(q.x || 1);
    const A = [q.x, q.z], B = [side * (GW + 1.15), s * (GZ + 0.5)], E = [side * (GW + 0.85), s * (GZ - 0.85)], d = hyp(A[0] - B[0], A[1] - B[1]) + hyp(B[0] - E[0], B[1] - E[1]);
    q.charge = -1; q.wrap = { side, t: 0, T: clamp(d / 13, 0.13, 0.42), A, B, E }; this.emit("wrap", { id: q.id });
  }
  check(q) { if (q.chk > 0 || q.rec > 0 || q.down > 0) return; q.chk = 0.3; const m = hyp(q.vx, q.vz), b = 5.5; q.vx += q.fx * b; q.vz += q.fz * b; const v = hyp(q.vx, q.vz), mx = Math.max(m, 13); if (v > mx) { q.vx *= mx / v; q.vz *= mx / v; } this.emit("lunge", { id: q.id }); }

  /* ---------------- people ---------------- */
  humanDrive(t, dt) {
    const k = this.k, i = this.inp[t], q = this.p[this.ctl[t]]; if (!q || q.g) return;
    const m = hyp(i.x, i.z), mine = k.own === q, ours = k.own ? k.own.team === t : k.pass && k.pass.to.team === t;
    q.mx = m > 0.15 ? i.x / Math.max(m, 1) : 0; q.mz = m > 0.15 ? i.z / Math.max(m, 1) : 0; q.turbo = !!i.c;
    if (mine) {
      if (this.edge(t, "a") && !q.wrap) { const l = m > 0.3 ? [i.x / m, i.z / m] : [q.fx, q.fz]; this.pass(q, this.pick(q, l[0], l[1])); return; }
      if (this.edge(t, "b") && !q.wrap) { if (this.canWrap(q)) this.startWrap(q); else q.charge = 0; }
      if (q.charge >= 0) { q.charge = Math.min(1, q.charge + dt / 0.55); if (!i.b) { const c = q.charge; if (q.z * this.dir(t) > GZ - 0.2) this.pass(q, this.pick(q, 0, -this.dir(t))); else this.shoot(q, m > 0.3 ? i.x / m * 1.15 : undefined, c, c > 0.55 ? "slap" : "wrist"); } }
      return;
    }
    if (k.own && k.own.g && k.own.team === t) { if (this.edge(t, "a")) k.own.hold = Math.max(k.own.hold, 9); return; }
    if (k.pass && k.pass.to === q) { // the pass is on its way to you: B arms the one-timer, A the touch pass
      if (this.edge(t, "b")) { q.arm = 1; q.armT = this.t; this.emit("arm", { id: q.id }); }
      if (this.edge(t, "a") && k.pass.t > 0.05) q.qp = m > 0.3 ? [i.x / m, i.z / m] : [q.fx, q.fz];
      if (m < 0.3 || q.arm) this.chase(q); return;
    }
    if (ours) return;
    if (!k.own && this.edge(t, "b") && q.z * this.dir(t) > 6 && hyp(k.x - q.x, k.z - q.z) < 4.5) { q.arm = 2; q.armT = this.t; } // whack a rebound
    else if (this.edge(t, "b")) this.check(q);
    if (this.edge(t, "a")) { const a = this.team(t).filter((e) => e !== q && e.down <= 0).sort((x, y) => hyp(x.x - k.x, x.z - k.z) - hyp(y.x - k.x, y.z - k.z))[0]; if (a) { this.ctl[t] = a.id; this.emit("switch", { id: a.id }); } }
  }
  chase(q) { // skate to where the puck will be
    const k = this.k; let bx = k.x, bz = k.z;
    if (!k.own) for (let t = 0; t < 1.6; t += 0.08) { const f = (1 - Math.exp(-0.42 * t)) / 0.42; bx = clamp(k.x + k.vx * f, -W + 0.6, W - 0.6); bz = clamp(k.z + k.vz * f, -L + 0.6, L - 0.6); if (hyp(bx - q.x, bz - q.z) < 9 * t + 0.9) break; }
    else { const l = clamp(hyp(k.x - q.x, k.z - q.z) / 11, 0, 0.7); bx = k.x + k.own.vx * l; bz = k.z + k.own.vz * l; }
    this.go(q, bx, bz, 1, true);
  }
  go(q, x, z, urg, hard) {
    const s = sgn(q.z); // walk around the nets
    if (Math.abs(q.z) > GZ - 1.2 || Math.abs(z) > GZ - 0.5) { const near = Math.abs(q.z - s * GZ) < 4.5; if (near && sgn(z) === s && (Math.abs(q.z) > GZ + 0.6) !== (Math.abs(z) > GZ + 0.6) && Math.abs(q.x) < GW + 0.95) { x = (Math.abs(x) > 1 ? sgn(x) : sgn(q.x || 1)) * (GW + 1.5); z = Math.abs(q.z) > GZ + 0.6 ? s * (GZ + GD + 0.9) : s * (GZ - 1.3); if (Math.abs(q.x) > GW + 0.5) z = s * GZ; } }
    const dx = x - q.x, dz = z - q.z, d = hyp(dx, dz); if (d < 0.25) { q.mx = q.mz = 0; return; } const m = hard ? 1 : clamp(d / 2.2, 0, 1) * (urg || 1); q.mx = dx / d * m; q.mz = dz / d * m;
  }
  aiCarry(q, dt) {
    const s = this.dir(q.team), a = q.z * s, D = this.D[q.team], k = this.k, g = this.goalie(1 - q.team); q.think -= dt;
    let od = 9, ahead = null; this.p.forEach((e) => { if (e.team === q.team || e.g || e.down > 0) return; const d = hyp(e.x - q.x, e.z - q.z); if (d < od) { od = d; ahead = e; } });
    if (!q.plan) { const r = this.rng(); q.plan = r < 0.34 ? "feed" : r < 0.64 ? "wrap" : r < 0.8 ? "cut" : "shoot"; q.side = this.rng() < 0.7 ? sgn(q.x || 1) : -sgn(q.x || 1); }
    let tx, tz;
    if (a < 9) { tx = q.side * 6.5; tz = s * (a + 8); }
    else if (q.plan === "wrap") { // down the wing, behind the net and out the far side
      if (a < GZ - 1 && Math.abs(q.x) > GW + 0.6 && sgn(q.x) === q.side) { tx = q.side * 5; tz = s * (GZ + 2); if (a > GZ - 4) { tx = q.side * 4; } } else if (a >= GZ - 1.6) { tx = -q.side * (GW + 1.5); tz = s * (GZ + GD + 1); if (Math.abs(q.x) < GW + 0.2 || sgn(q.x) !== q.side) tz = s * (GZ + 0.6); } else { tx = q.side * 5; tz = s * (GZ); }
      if (this.canWrap(q) && a > GZ && sgn(q.x) === -q.side && Math.abs(q.x) > GW * 0.35 && !q.wrap) { this.startWrap(q); return; }
    }
    else if (q.plan === "cut") { tx = a > GZ - 6 ? -q.side * 4.5 : q.side * 4; tz = s * (GZ - 4.2); }
    else if (q.plan === "feed") { tx = q.side * 7.5; tz = s * (GZ - 3.5); }
    else { tx = q.side * 3; tz = s * (GZ - 6); }
    this.go(q, tx, tz, 1, true);
    if (ahead && od < 3.6) { const ex = q.x - ahead.x, ez = q.z - ahead.z, lat = sgn(ex * -q.mz + ez * q.mx || 1), f = (3.6 - od) * 0.42; q.mx += -q.mz * lat * f; q.mz += q.mx * lat * f * 0.4; }
    const mm = hyp(q.mx, q.mz); if (mm > 1) { q.mx /= mm; q.mz /= mm; } q.turbo = a < 12 && q.st > 0.5 && od > 2;
    if (q.think > 0) return; q.think = 0.1 + this.rng() * D.think;
    const mates = this.team(q.team).filter((m) => m !== q && m.down <= 0);
    if (a > 11) {
      if ((q.plan === "feed" && this.rng() < 0.5) || this.rng() < 0.05) { let b = null, bs = 1; mates.forEach((m) => { const ma = m.z * s; if (ma < GZ - 12 || ma > GZ - 1.5 || Math.abs(m.x) > 7.5) return; const l = this.laneOpen(q, m.x, m.z), c = l + (Math.abs(m.x - q.x) > 4 ? 0.7 : 0) + this.rng() * 0.5; if (l > 0.95 && c > bs) { bs = c; b = m; } }); if (b) { this.pass(q, b); if (this.rng() < (q.team && this.D[1] === DIFF.easy ? 0.45 : 0.75)) { b.arm = 1; b.armT = this.t + b.z * 0 + (this.rng() < 0.4 ? 0.2 : -0.3); } return; } }
      const d = hyp(q.x, s * GZ - q.z), open = Math.abs(g.x - clamp(q.x * 0.25, -1.2, 1.2)) > 0.55;
      if (a < GZ - 1 && q.plan !== "wrap" && ((d < 6.5 && this.rng() < 0.55) || (d < 12 && this.rng() < 0.1) || (open && d < 9 && this.rng() < 0.5))) { this.shoot(q, clamp(-(g.x) * 0.8 + (this.rng() - 0.5) * 0.9, -0.95, 0.95), this.rng() * 0.8, d > 9 && this.rng() < 0.6 ? "slap" : "wrist"); return; }
      if (a < GZ - 1 && d < 15 && od < 1.9 && this.rng() < 0.1) { this.shoot(q, this.rng() * 1.6 - 0.8, 0.4, "wrist"); return; }
    }
    if (od < 2.6 && this.rng() < (q.plan === "wrap" && a > 14 ? 0.15 : 0.5)) { let b = null, bs = 0.9; mates.forEach((m) => { const l = this.laneOpen(q, m.x, m.z), c = l + clamp((m.z - q.z) * s, -6, 8) * 0.09; if (c > bs && l > 0.8) { bs = c; b = m; } }); if (b) this.pass(q, b); }
  }
  aiOff(q, dt) { // without the puck, our team has it: get open
    const s = this.dir(q.team), k = this.k, pa = k.z * s, ps = sgn(k.x || 1); let x, a; q.jt -= dt; if (q.jt < 0) { q.jt = 0.7 + this.rng(); q.jx = (this.rng() - 0.5) * 3; q.jz = (this.rng() - 0.5) * 2.4; }
    const zone = pa > 8;
    if (q.role === 1) { x = zone ? -ps * 1.6 : k.x * 0.3; a = zone ? GZ - 6.5 : pa + 5; }
    else if (q.role <= 3) { const sd = q.role === 2 ? -1 : 1, weak = sd !== ps; x = zone ? (weak ? sd * 4.6 : sd * 7.5) : sd * 8; a = zone ? (weak ? GZ - 4.6 : GZ - 8.5) : Math.min(pa + 7, GZ - 5); if (k.own === null && false) a = pa; }
    else { const sd = q.role === 4 ? -1 : 1; x = sd * 5.5; a = zone ? 10.5 : pa - 5; }
    this.go(q, clamp(x + q.jx, -W + 1.2, W - 1.2), s * clamp(a + q.jz, -GZ + 2, GZ - 2.4), 1); q.turbo = !zone && q.st > 0.6 && (q.z * s) < pa;
  }
  aiDef(q, dt, rank) { // they have it: first one on the puck, the rest cover the slot and the back door
    const s = this.dir(q.team), k = this.k, D = this.D[q.team], pa = -k.z * s, c = k.own; // pa: how deep the puck is in our end
    if (rank === 0) { this.chase(q); q.turbo = q.st > 0.4 && hyp(k.x - q.x, k.z - q.z) > 3; if (c && !c.g && hyp(c.x - q.x, c.z - q.z) < 2.3 && this.rng() < D.hit * dt * 1.5) this.check(q); return; }
    const mark = { 1: 1, 2: 5, 3: 4, 4: 3, 5: 2 }[q.role], m = this.p[(1 - q.team) * (this.skaters + 1) + Math.min(mark, this.skaters)];
    let x = m.x, z = m.z; const gz = -s * GZ; const tight = pa > 8 ? 0.2 - D.steal * 0.05 : 0.3; x += (0 - x) * tight; z += (gz - z) * tight;
    if (q.role > 3) { const mid = -s * clamp(pa + 7, 3, GZ - 3.2); z = z * 0.45 + mid * 0.55; x = x * 0.7 + k.x * 0.2; }
    if (this.skaters === 3 && q.role !== 1) { z = z * 0.5 + gz * 0.38; }
    this.go(q, x, clamp(z, -GZ + 2.2, GZ - 2.2), 1); q.turbo = q.st > 0.7 && hyp(x - q.x, z - q.z) > 7;
  }

  skate(q, dt) {
    const D = this.D[q.team], own = this.k.own === q;
    ["cd", "chk", "down", "armT0"].forEach((n) => { if (q[n] > 0) { q[n] = Math.max(0, q[n] - dt); if (n === "chk" && q.chk === 0) q.rec = 0.3; } });
    if (q.rec > 0) q.rec = Math.max(0, q.rec - dt); q.swing += dt;
    if (q.wrap) { // stretch around the post
      const w = q.wrap; w.t += dt; const u = Math.min(1, w.t / w.T), v = 1 - u, ox = q.x, oz = q.z, s = this.dir(q.team);
      q.x = v * v * w.A[0] + 2 * v * u * w.B[0] + u * u * w.E[0]; q.z = v * v * w.A[1] + 2 * v * u * w.B[1] + u * u * w.E[1]; q.vx = clamp((q.x - ox) / dt, -12, 12); q.vz = clamp((q.z - oz) / dt, -12, 12);
      this.turn(q, -w.side * (0.25 + u), -s * (1.1 - u), dt, 22);
      if (!own) { q.wrap = null; return; }
      const k = this.k; k.x = w.side * (GW + 0.45 - u * 0.1) + (1 - u) * (q.x - w.side * GW) * 0.5; k.z = q.z - s * 0.15 * u;
      if (u >= 1) { const i = this.inp[q.team], hum = this.human[q.team]; k.x = w.side * (GW + 0.3); k.z = s * (GZ - 0.6); q.wrap = null; const g = this.goalie(1 - q.team), far = hum ? i.x * w.side < -0.3 : g.x * w.side > 0.7; this.shoot(q, far ? -w.side * 0.9 : w.side * 0.35, 0.5, "wrap"); q.vx *= 0.4; q.vz *= 0.4; }
      return;
    }
    let max = 9.4 * q.s.spd * (this.human[q.team] && this.ctl[q.team] === q.id ? 1 : D.spd), acc = 21;
    if (own) max *= 0.95; if (q.turbo && q.st > 0.02 && (q.mx || q.mz)) { max *= 1.22; acc = 27; q.st = Math.max(0, q.st - dt / 2.6); q.fast = true; } else { q.st = Math.min(1, q.st + dt / 5); q.fast = false; }
    if (q.charge >= 0) { max *= 0.72; } if (q.rec > 0) { max *= 0.6; acc = 10; } if (q.arm) max *= 0.85;
    if (q.down > 0) { q.vx *= Math.exp(-1.9 * dt); q.vz *= Math.exp(-1.9 * dt); }
    else if (q.chk > 0) { /* committed to the lunge */ }
    else {
      const m = hyp(q.mx, q.mz), v = hyp(q.vx, q.vz);
      if (m > 0.05) {
        const back = (q.vx * q.mx + q.vz * q.mz) < 0 ? 1.45 : 1; q.vx += q.mx * acc * back * dt; q.vz += q.mz * acc * back * dt;
        const ux = q.mx / m, uz = q.mz / m, along = q.vx * ux + q.vz * uz, lx = q.vx - ux * along, lz = q.vz - uz * along, gr = Math.exp(-3.4 * dt); q.vx = ux * along + lx * gr; q.vz = uz * along + lz * gr; // edges bite: sideways slip fades
        const n = hyp(q.vx, q.vz), lim = max * Math.min(1, m); if (n > lim) { const e = lim + (n - lim) * Math.exp(-5 * dt); q.vx *= e / n; q.vz *= e / n; }
        if (q.charge < 0 && !q.arm) this.turn(q, ux, uz, dt, own ? 9.5 : 12);
      } else { const f = Math.exp(-(v > 3 ? 1.1 : 2.6) * dt); q.vx *= f; q.vz *= f; }
      const s = this.dir(q.team); if ((q.charge >= 0 && q.z * s > -2) || q.arm) { const dx = -q.x, dz = s * GZ - q.z, d = hyp(dx, dz) || 1; this.turn(q, dx / d, dz / d, dt, 9); }
    }
    q.x += q.vx * dt; q.z += q.vz * dt; netBlock(q, PR * 0.85); const hit = wall(q, PR, 0.25); if (hit > 5) { this.emit("board", { id: q.id, x: q.x + q.wnx * PR, z: q.z + q.wnz * PR, nx: q.wnx, nz: q.wnz, v: hit }); if (q.down > 0 && hit > 9) this.emit("glass", { x: q.x + q.wnx * PR, z: q.z + q.wnz * PR }); }
  }

  keep(g, dt) { // goalie
    const k = this.k, D = this.D[g.team], e = -this.dir(g.team), line = e * GZ, dz = Math.abs(line - k.z), behind = k.z * e > GZ - 0.15; g.swing += dt; g.dive = Math.max(0, g.dive - dt); if (g.cd > 0) g.cd -= dt;
    const ps = k.pass && k.pass.to.team !== g.team && Math.abs(line - k.pass.to.z) < 14 ? k.pass.to : null, ant = ps ? Math.min(0.95, D.ant + 0.02 * (this.read[g.team].ot || 0)) : 0; // cheats toward the receiver
    g.sx += (k.x + (ps ? ps.x - k.x : 0) * ant - g.sx) * (1 - Math.exp(-dt / D.tau));
    if (k.own === g) {
      g.hold += dt; k.x = g.x; k.z = g.z - e * 0.7; k.y = 0.5; g.vx *= Math.exp(-6 * dt); g.x += g.vx * dt;
      const o = this.near(1 - g.team, g.x, g.z)[1]; if (g.hold < 0.75 && o < 2.3) g.press = (g.press || 0) + dt;
      if (g.press > 0.3) { g.press = 0; this.whistle(sgn(g.x || k.x || 1) * 6.5, e * (GZ - 6.5), "FREEZE!"); return; }
      if (g.hold > 0.9) { g.press = 0; let b = null, bs = -9; this.team(g.team).forEach((m) => { const l = Math.min(this.laneOpen(g, m.x, m.z), 3) - hyp(m.x - g.x, m.z - g.z) * 0.05; if (l > bs) { bs = l; b = m; } }); g.hold = 0; k.y = 0; this.pass(g, b, 17); }
      return;
    }
    let tx, out = 1.05, sp = D.gshuf, ac = 34;
    if (behind) { sp *= 1 + Math.min(0.3, 0.07 * (this.read[g.team].wrap || 0)); tx = sgn(g.sx) * (GW - 0.62); out = 0.5; if (Math.abs(g.sx) < 0.4) tx = g.x; }
    else { const q = Math.max(Math.abs(line - k.z), out); tx = clamp(g.sx * out * 1.35 / q, -(GW - 0.6), GW - 0.6); if (q < 3) out = 0.75; if (Math.abs(line - k.z) > 20) out = 1.5; }
    const sv = g.save;
    if (sv) { sv.t += dt; if (sv.t > sv.wait) { tx = clamp(sv.x, -GW - 0.1, GW + 0.1); sp = D.gspd; ac = 95; if (g.dive <= 0 && Math.abs(tx - g.x) > 0.35) { g.dive = 0.55; g.dd = sgn(tx - g.x); } } else { tx = g.x + g.vx * 0.1; } if (sv.t > 1.1 || (!k.shot && sv.t > 0.25)) g.save = null; }
    if (g.down > 0) { g.down -= dt; sp *= 0.35; }
    const wv = clamp((tx - g.x) * 9, -sp, sp); g.vx += clamp(wv - g.vx, -ac * dt, ac * dt); g.x = clamp(g.x + g.vx * dt, -GW - 0.3, GW + 0.3);
    const tz = line - e * out; g.vz = (tz - g.z) * 5; g.z += g.vz * dt;
    const fx = clamp((k.x - g.x) * 0.12, -0.8, 0.8); this.turn(g, fx, -e, dt, 7);
  }
  trySave(x0, z0) { // the puck moved from (x0,z0) this sub-step
    const k = this.k; for (let t = 0; t < 2; t++) {
      const g = this.goalie(t), e = -this.dir(t); if (k.own || g.cd > 0 || Math.abs(k.z - g.z) > 0.5 || k.y > 1.85) continue;
      if (k.z * e > GZ + 0.05) continue;
      const hw = g.dive > 0 ? 1.07 : 0.86, off = k.x - g.x; if (Math.abs(off) > hw) continue;
      const sh = k.shot, v = hyp(k.vx, k.vz); if (sh) { if (sh.tried.g) continue; if (this.rng() < this.D[t].leak * (sh.kind === "ot" ? 2.2 : 1)) { sh.tried.g = 1; continue; } }
      else if (k.pass && k.pass.to.team === t && v > 8) continue;
      g.cd = 0.3; const real = sh && sh.by.team !== t; if (real && sh.on) { this.stat[t].saves++; this.crowd = Math.min(1, this.crowd + 0.15); }
      this.emit("save", { id: g.id, x: k.x, y: k.y, z: k.z, v, kind: sh && sh.kind, big: !!real && (sh.kind === "ot" || sh.kind === "wrap" || g.dive > 0) });
      const center = Math.abs(off) < 0.45; if (v < 9 || this.rng() < (center ? 0.5 : 0.22)) { this.take(g); g.hold = 0; g.press = 0; g.down = 0; }
      else { g.down = 0.5; k.last = sh ? sh.by : k.last; k.shot = null; k.pass = null; const r = 5 + this.rng() * 7; k.vx = (off * 1.3 + (this.rng() - 0.5)) * r * 0.9; k.vz = -e * r * (0.5 + this.rng() * 0.5); k.vy = 1.5 + this.rng() * 2; k.z = g.z - e * 0.55; k.reb = this.t; }
      return;
    }
  }

  /* ---------------- puck ---------------- */
  puck(dt) {
    const k = this.k, q = k.own;
    if (q) {
      if (q.g || q.wrap) return; const s = this.stickPos(q), f = 1 - Math.exp(-22 * dt); k.x += (s[0] - k.x) * f + q.vx * dt * 0.0; k.z += (s[1] - k.z) * f; k.y = 0; k.vx = q.vx; k.vz = q.vz;
      if (Math.abs(k.z) > GZ - 0.25 && Math.abs(k.x) < GW + 0.3 && Math.abs(q.z) > GZ) { k.x = sgn(q.x) * Math.max(Math.abs(k.x), Math.abs(q.x) > GW ? GW + 0.3 : 0); if (Math.abs(k.z) < GZ + GD + 0.2 && Math.abs(k.x) < GW + 0.2) k.z = sgn(k.z) * (GZ + GD + 0.25); } // the puck stays outside the netting
      wall(k, 0.25, 0);
      const g = this.goalie(1 - q.team); if (Math.abs(k.z) < GZ && hyp(k.x - g.x, k.z - g.z) < 0.95 && g.cd <= 0) { this.emit("save", { id: g.id, x: k.x, y: 0, z: k.z, v: 5 }); this.release(q); q.cd = 0.5; this.take(g); g.hold = 0; g.press = 0; } // skated right into the goalie
      else if (Math.abs(q.z) < GZ && Math.abs(k.z) > GZ + 0.1 && Math.abs(k.x) < GW - 0.1 && sgn(k.z) === this.dir(q.team)) { k.shot = { by: q, kind: "stuff", on: true }; this.stat[q.team].shots++; this.goal(q.team); }
      return;
    }
    if (k.pass) { k.pass.t += dt; if (k.pass.t > 2.2) k.pass = null; } if (k.shot) { k.shot.t += dt; if (k.shot.t > 1.6) k.shot = null; }
    const n = 4, h = dt / n;
    for (let i = 0; i < n && !k.own && this.state === "play"; i++) {
      const x0 = k.x, z0 = k.z; k.x += k.vx * h; k.z += k.vz * h; k.y += k.vy * h; k.vy -= 14 * h; if (k.y < 0) { k.y = 0; if (k.vy < -2.5) { this.emit("bounce", { x: k.x, z: k.z }); k.vy *= -0.35; } else k.vy = 0; }
      const fr = Math.exp(-(k.y > 0.05 ? 0.1 : 0.42) * h); k.vx *= fr; k.vz *= fr;
      const hit = wall(k, 0.22, 0.62); if (hit > 3) { this.emit("puckboard", { x: k.x, y: k.y, z: k.z, v: hit, high: k.y > 1.1 }); k.shot = null; if (k.pass) k.pass.t = Math.max(k.pass.t, 1.4); }
      this.trySave(x0, z0); if (k.own) break;
      const a0 = Math.abs(z0), a1 = Math.abs(k.z), ax = Math.abs(k.x), e = sgn(k.z);
      if (a0 < GZ && a1 >= GZ && k.y < GH + 0.15 && ax < GW + 0.16) {
        if (ax > GW - 0.1 || k.y > GH - 0.06) { k.z = z0; k.vz *= -0.5; k.vx = k.vx * 0.5 + (this.rng() - 0.5) * 9; k.vy = 1; if (k.shot) k.shot = null; this.crowd = Math.min(1, this.crowd + 0.2); this.emit("post", { x: k.x, y: k.y, z: k.z }); }
        else { this.goal(e < 0 ? 0 : 1); return; }
      } else if (a1 > GZ && a1 < GZ + GD && ax < GW && k.y < GH) { // outside of the netting
        if (Math.abs(x0) < GW && a0 > GZ && a0 < GZ + GD) { k.x += sgn(x0 || 1) * 6 * h; k.vx = sgn(x0 || 1) * 4; k.vz = e * 1.5; } else if (Math.abs(x0) >= GW) { k.x = x0; k.vx *= -0.35; } else if (a0 >= GZ + GD) { k.z = z0; k.vz *= -0.35; } else { k.x = x0; k.z = z0; k.vx *= -0.3; k.vz *= -0.3; }
        this.emit("netting", { x: k.x, z: k.z });
      }
      if (this.pickup()) break;
    }
  }
  pickup() {
    const k = this.k, v = hyp(k.vx, k.vz); let best = null, bd = 9;
    for (const q of this.p) {
      if (q.g || q.cd > 0 || q.down > 0) continue; const d = hyp(k.x - q.x, k.z - q.z), to = k.pass && k.pass.to === q;
      if (q.arm && d < (to ? 1.75 : 1.5) && k.y < 1.2) { // ONE-TIMER: it never stops moving
        const early = this.t - q.armT; if (q.arm === 2 && early > 0.55) { q.arm = 0; continue; } const reb = q.arm === 2, pf = early < 0.3; if (k.last && k.last !== q) k.prev2 = k.last.team === q.team ? k.last : null; k.last = q; const s = this.stickPos(q); k.x = s[0]; k.z = s[1]; const i = this.inp[q.team], m = hyp(i.x, i.z);
        if (q.z * this.dir(q.team) < 4) { q.arm = 0; this.take(q); return true; }
        const ps = k.prev2; this.shoot(q, this.human[q.team] ? (m > 0.3 ? i.x / m * 1.15 : undefined) : undefined, 0.8, "ot", pf); k.prev2 = ps; k.shot.reb = reb; this.emit("onetimer", { id: q.id, perfect: pf, reb }); return true;
      }
      if (k.y > 1.1) continue; let r = to ? 1.55 : 1.12;
      if (k.shot) { // blocked shots
        if (q === k.shot.by || q.team === k.shot.by.team || d > 0.75 || k.shot.tried[q.id]) continue; k.shot.tried[q.id] = 1; if (this.rng() > 0.42) continue;
        this.emit("block", { id: q.id, x: k.x, z: k.z, v }); k.shot = null; k.vx = k.vx * -0.2 + (this.rng() - 0.5) * 8; k.vz *= -0.22; q.cd = 0.15; return true;
      }
      if (k.pass && !to) { if (q.team === k.pass.to.team) continue; r = 0.95; if (d < r) { if (k.pass.tried[q.id]) continue; k.pass.tried[q.id] = 1; const ch = this.human[q.team] && this.ctl[q.team] === q.id ? 0.85 : 0.3 + this.D[q.team].steal * 0.13; if (this.rng() > ch) continue; } }
      if (d < r && d < bd && (v < 30 || to)) { bd = d; best = q; }
    }
    if (!best) return false; const qp = best.qp; best.arm = 0; best.qp = null; const pass = k.pass; this.take(best);
    if (pass && pass.to !== best) this.emit("steal", { id: best.id }); else this.emit("catch", { id: best.id });
    if (qp) this.pass(best, this.pick(best, qp[0], qp[1])); return true;
  }

  contacts(dt) {
    const P = this.p, k = this.k;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j]; let dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz); if (d > PR * 2 || d < 1e-4) continue; dx /= d; dz /= d; const o = PR * 2 - d;
      const wa = a.g ? 0 : b.g ? 1 : 0.5, rel = (a.vx - b.vx) * dx + (a.vz - b.vz) * dz; if (a.wrap || b.wrap) continue;
      a.x -= dx * o * wa * 0.5; a.z -= dz * o * wa * 0.5; b.x += dx * o * (1 - wa) * 0.5; b.z += dz * o * (1 - wa) * 0.5; if (rel <= 0) continue;
      const foes = a.team !== b.team; let done = false;
      if (foes && !a.g && !b.g) for (const [h, v, s] of [[a, b, 1], [b, a, -1]]) {
        if (h.chk > 0 && v.down <= 0 && (k.own === v || hyp(k.x - v.x, k.z - v.z) < 3.4)) {
          const pw = rel * h.s.hit / v.s.hit; if (pw < 3.2) continue; done = true; const big = pw > 7.5; v.down = big ? 1.0 : 0.6; v.charge = -1; v.arm = 0; v.vx = dx * s * pw * 1.05 + v.vx * 0.3; v.vz = dz * s * pw * 1.05 + v.vz * 0.3; h.vx *= 0.35; h.vz *= 0.35; h.chk = 0.01; this.stat[h.team].hits++; this.crowd = Math.min(1, this.crowd + (big ? 0.22 : 0.1));
          this.emit("hit", { id: h.id, to: v.id, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, nx: dx * s, nz: dz * s, v: pw, big });
          if (k.own === v) { this.release(v); k.last = h; v.cd = 1; k.vx = v.vx * 0.4 + (this.rng() - 0.5) * 7; k.vz = v.vz * 0.4 + (this.rng() - 0.5) * 7; h.cd = 0; if (this.human[h.team]) this.ctl[h.team] = h.id; } break;
        }
      }
      if (done) continue; const jn = rel * 0.55; a.vx -= dx * jn * (a.g ? 0 : 1); a.vz -= dz * jn * (a.g ? 0 : 1); b.vx += dx * jn * (b.g ? 0 : 1); b.vz += dz * jn * (b.g ? 0 : 1); if (rel > 2.5) this.emit("bump", { id: a.id, to: b.id, nx: dx, nz: dz, v: rel });
    }
    const c = k.own; if (c && !c.g && !c.wrap && c.cd <= 0) for (const q of P) { // stick checks: get a body on the puck
      if (q.team === c.team || q.g || q.down > 0 || q.cd > 0) continue; if (hyp(k.x - q.x, k.z - q.z) > 1.05) continue; const hum = this.human[q.team] && this.ctl[q.team] === q.id;
      if (this.rng() < (hum ? 5 : this.D[q.team].steal) * dt) { this.release(c); c.cd = 0.7; k.last = q; this.take(q); this.emit("steal", { id: q.id }); break; }
    }
  }

  /* ---------------- whistles and goals ---------------- */
  whistle(x, z, text) { this.state = "whistle"; this.wt = 1.1; this.next = [x, z]; this.emit("whistle", { text, x, z }); }
  goal(t) {
    const k = this.k, sh = k.shot; let by = sh && sh.by.team === t ? sh.by : k.last && k.last.team === t ? k.last : null, kind = sh && sh.by.team === t ? sh.kind : "own"; if (!by) { by = this.near(t, k.x, k.z)[0] || this.p[t * (this.skaters + 1) + 1]; kind = "lucky"; }
    const as = k.prev2 && k.prev2 !== by && k.prev2.team === t ? k.prev2 : null; this.score[t]++; by.goals++; if (as) as.assists++; if (kind === "ot") this.stat[t].ot++; if (kind === "wrap") this.stat[t].wrap++;
    const g = { team: t, by: by.id, as: as ? as.id : null, kind, perfect: !!(sh && sh.perfect), reb: !!(sh && sh.reb), period: this.period, clock: this.clock, z: sgn(k.z), x: k.x }; this.goals.push(g); const rd = this.read[1 - t]; rd[kind] = (rd[kind] || 0) + 1; this.state = "goal"; this.gt = 0; this.lastGoal = g; k.own = null; k.pass = null; k.shot = null; k.gv = [k.vx * 0.25, k.vz * 0.25]; this.crowd = 1; this.emit("goal", g);
  }
  afterGoal() { if (this.period > 3) { this.state = "over"; this.emit("over", {}); } else if (this.clock <= 0) this.endPeriod(); else this.faceoff(0, 0, true); }
  endPeriod() { if (this.period >= 3 && this.score[0] !== this.score[1]) { this.state = "over"; this.emit("over", {}); } else { this.state = "period"; this.emit("period", { period: this.period }); } }
  nextPeriod() { this.period++; this.clock = this.period > 3 ? 1e9 : this.periodLen; this.ot = this.period > 3; this.faceoff(0, 0, true); }

  /* inputs: [{x,z,a,b,c}, ...] for each human team */
  step(dt, inputs) {
    this.ev = []; this.prev = this.inp; this.inp = [0, 1].map((t) => Object.assign(blank(), inputs && inputs[t])); this.t += dt; this.crowd = Math.max(0.2, this.crowd - dt * 0.14);
    const k = this.k;
    if (this.state === "faceoff") { this.stepFaceoff(dt); return this.ev; }
    if (this.state === "whistle") { this.wt -= dt; this.p.forEach((q) => { q.vx *= Math.exp(-2.4 * dt); q.vz *= Math.exp(-2.4 * dt); if (!q.g) { q.x += q.vx * dt; q.z += q.vz * dt; wall(q, PR, 0.2); netBlock(q, PR * 0.85); } q.swing += dt; q.chk = 0; q.charge = -1; }); if (this.wt <= 0) { if (this.clock <= 0) this.endPeriod(); else this.faceoff(this.next[0], this.next[1]); } return this.ev; }
    if (this.state === "goal") { // the scorer peels off to celebrate, friends pile in
      this.gt += dt; const g = this.lastGoal, by = this.p[g.by]; k.x = clamp(k.x + k.gv[0] * dt, -GW + 0.3, GW - 0.3); k.z += k.gv[1] * dt; k.gv[0] *= Math.exp(-5 * dt); k.gv[1] *= Math.exp(-5 * dt); k.z = clamp(Math.abs(k.z), GZ + 0.2, GZ + GD - 0.3) * g.z; k.y = Math.max(0, k.y - 3 * dt);
      this.p.forEach((q) => { q.swing += dt; q.charge = -1; q.arm = 0; q.chk = 0; q.wrap = null; q.turbo = false; q.mx = q.mz = 0; if (q.down > 0) q.down -= dt; if (q.g) { q.vx *= 0.9; return; } if (q === by) { this.go(q, sgn(by.x || 1) * 6.5, g.z * 15 + Math.sin(this.gt * 3) * 2, 0.9); } else if (q.team === g.team && this.gt > 0.5) { const a = q.id * 2.1; this.go(q, by.x + Math.cos(a) * 1.9, by.z + Math.sin(a) * 1.9, 1); } this.skate(q, dt); }); this.contacts(dt); this.ev = this.ev.filter((e) => e.type !== "hit" && e.type !== "steal"); return this.ev;
    }
    if (this.state !== "play") return this.ev;
    if (this.period <= 3) { const was = this.clock; this.clock = Math.max(0, this.clock - dt); if (was > 0 && this.clock <= 0 && !k.shot) { this.emit("buzzer", {}); k.own = null; this.state = "whistle"; this.wt = 1.4; return this.ev; } if (this.clock <= 0 && !k.shot) { this.emit("buzzer", {}); this.state = "whistle"; this.wt = 1.4; return this.ev; } }
    this.p.forEach((q) => { q.mx = q.mz = 0; q.turbo = false; });
    const side = k.own ? k.own.team : k.pass ? k.pass.to.team : -1;
    for (let t = 0; t < 2; t++) {
      const me = this.human[t] ? this.ctl[t] : -1, list = this.team(t).filter((q) => q.down <= 0 && !q.wrap), rank = {}; list.slice().sort((a, b) => hyp(a.x - k.x, a.z - k.z) - hyp(b.x - k.x, b.z - k.z)).forEach((q, i) => { rank[q.id] = i; });
      list.forEach((q) => {
        if (q.id === me || k.own !== null && k.own.id === q.id && this.human[t]) return;
        if (k.own === q) this.aiCarry(q, dt); else if (k.pass && k.pass.to === q) this.chase(q); else if (side === t) this.aiOff(q, dt); else if (side < 0) { const mr = me >= 0 && rank[me] === 0 ? 1 : 0; if (rank[q.id] === 0 || (rank[q.id] === 1 && mr && hyp(q.x - k.x, q.z - k.z) < 3)) this.chase(q); else if (k.last && k.last.team === t) this.aiOff(q, dt); else this.aiDef(q, dt, 1); }
        else this.aiDef(q, dt, rank[q.id] === 0 || (rank[q.id] === 1 && rank[me] === 0 && hyp(q.x - k.x, q.z - k.z) < 2.5) ? 0 : 1);
      });
      if (this.human[t]) { this.humanDrive(t, dt); const q = this.p[this.ctl[t]]; if (q && q.down > 0 && side !== t) { const b = this.near(t, k.x, k.z)[0]; if (b) this.ctl[t] = b.id; } }
    }
    this.p.forEach((q) => { if (q.arm && !k.pass && q.arm === 1) q.arm = 0; if (q.arm === 2 && this.t - q.armT > 0.6) q.arm = 0; if (k.pass && k.pass.to !== q) q.qp = null; });
    this.team(0).concat(this.team(1)).forEach((q) => { // teammates keep a little space
      if (k.own !== q && (q.mx || q.mz)) this.p.forEach((m) => { if (m === q || m.team !== q.team || m.g) return; const dx = q.x - m.x, dz = q.z - m.z, d = hyp(dx, dz); if (d < 2.6 && d > 0.01 && q.id !== this.ctl[q.team]) { q.mx += dx / d * (2.6 - d) * 0.3; q.mz += dz / d * (2.6 - d) * 0.3; } }); this.skate(q, dt);
    });
    if (this.state !== "play") return this.ev;
    this.keep(this.goalie(0), dt); if (this.state === "play") this.keep(this.goalie(1), dt); if (this.state !== "play") return this.ev;
    this.contacts(dt); this.puck(dt); return this.ev;
  }
  frame() { // everything the picture needs, small enough to record for replays
    const k = this.k; return { t: this.t, state: this.state, crowd: this.crowd, ev: this.ev, ctl: [this.human[0] ? this.ctl[0] : -1, this.human[1] ? this.ctl[1] : -1], to: k.pass ? k.pass.to.id : -1, own: k.own ? k.own.id : -1, shot: !!k.shot, k: [k.x, k.y, k.z, k.vx, k.vz],
      p: this.p.map((q) => ({ x: q.x, z: q.z, vx: q.vx, vz: q.vz, fx: q.fx, fz: q.fz, down: q.down, charge: q.charge, swing: q.swing, arm: q.arm, wrap: q.wrap ? q.wrap.t / q.wrap.T : -1, ws: q.wrap ? q.wrap.side : 0, dive: q.dive, dd: q.dd || 0, chk: q.chk, fast: !!q.fast, st: q.st, hold: k.own === q && q.g })) };
  }
}
function blank() { return { x: 0, z: 0, a: false, b: false, c: false }; }

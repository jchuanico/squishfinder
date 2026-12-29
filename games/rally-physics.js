/* Squish Rally: karts, tricks, computer drivers and race rules. No graphics here, so it also runs in Node for tuning.
   Each kart is a small rigid body held up by four long-travel springs (go-kart grip, motocross suspension), stepped at 120 Hz.
   Kart space: +x left, +y up, +z forward. Steering +1 = left. */
import { WATER, SURF, clamp, lerp, smooth } from "./rally-track.js";

export const TUNE = {
  gravity: 19, hx: 0.74, hz: 0.92, rest: 0.46, radius: 0.34, travel: 0.46, k: 40, c: 3.1, kStop: 260, cStop: 13,
  top: 27, accel: 15, brake: 26, reverse: 8, boostTop: 36.5, boostAccel: 27, grip: 40, gripRate: 9.5, driftGrip: 27, driftRate: 3.0,
  yaw: 2.5, yawFast: 1.42, driftYaw: 1.95, roll: 0.2, hop: 3.1, body: 0.95
};
const RAM = 3.2; // how hard a boosting kart must hit to break a bumper, m/s
const DT = 1 / 120, WHEELS = [[1, 1], [-1, 1], [1, -1], [-1, -1]]; // front-left, front-right, back-left, back-right
const I = { x: 0.62, y: 0.7, z: 0.5 };

export class Kart {
  constructor(id, stats) {
    this.id = id; this.stats = Object.assign({ top: 1, accel: 1, grip: 1, mass: 1 }, stats || {});
    this.p = { x: 0, y: 0, z: 0 }; this.v = { x: 0, y: 0, z: 0 }; this.w = { x: 0, y: 0, z: 0 }; this.q = { x: 0, y: 0, z: 0, w: 1 };
    this.f = { x: 0, y: 0, z: 1 }; this.u = { x: 0, y: 1, z: 0 }; this.l = { x: 1, y: 0, z: 0 };
    this.wheels = WHEELS.map(() => ({ comp: 0, on: false, y: 0, spin: 0, slip: 0, surf: SURF.dirt }));
    this.in = { steer: 0, gas: 0, brake: 0, drift: false, boost: false, trick: 0 };
    this.steer = 0; this.surf = SURF.dirt; this.ground = 4; this.air = 0; this.meter = 40; this.turbo = 0; this.dash = 0; this.speed = 0; this.slip = 0;
    this.drift = 0; this.charge = 0; this.trick = null; this.rpm = 0.2; this.gear = 1; this.stun = 0; this.wet = 0; this.ghost = 0; this.stuck = 0; this.flip = 0; this.events = [];
    this.loc = { s: 0, i: 0, lat: 0, d: 0, cut: -1 }; this.lap = 0; this.prog = 0; this.last = 0; this.laps = []; this.lapT = 0; this.done = 0; this.rank = 1; this.wrong = 0; this.lift = 0; this.airMax = 0; this.held = false; this.squash = 0;
    this.top = 0; this.out = 0; this.outT = 0; this.gone = false; this.poofed = 0; this.safe = 5; this.airLeft = 0; this.sunk = 0; this.pop = 0; this.bumpers = 3; this.hurt = 0; this.kos = 0; this.cause = ""; this.by = null; // everything a new race must clear
  }
  ev(t, a, b) { if (this.events.length < 24) this.events.push({ t, a, b }); }
  axes() {
    const { x, y, z, w } = this.q; const l = this.l, u = this.u, f = this.f;
    l.x = 1 - 2 * (y * y + z * z); l.y = 2 * (x * y + w * z); l.z = 2 * (x * z - w * y);
    u.x = 2 * (x * y - w * z); u.y = 1 - 2 * (x * x + z * z); u.z = 2 * (y * z + w * x);
    f.x = 2 * (x * z + w * y); f.y = 2 * (y * z - w * x); f.z = 1 - 2 * (x * x + y * y);
  }
  place(T, s, lat, up) { // put the kart on the road, facing along it
    const r = T.road, i = Math.round(((s % r.len) + r.len) % r.len / r.ds) % r.n; const x = r.x[i] - r.tz[i] * lat, z = r.z[i] + r.tx[i] * lat;
    this.p.x = x; this.p.z = z; this.p.y = Math.max(T.height(x, z), WATER) + TUNE.rest + TUNE.radius + (up || 0); const yaw = Math.atan2(r.tx[i], r.tz[i]);
    this.q.x = 0; this.q.z = 0; this.q.y = Math.sin(yaw / 2); this.q.w = Math.cos(yaw / 2); ["v", "w"].forEach((k) => { this[k].x = this[k].y = this[k].z = 0; });
    this.axes(); this.loc.i = i; this.loc.s = i * r.ds; this.loc.cut = -1; this.air = 0; this.trick = null; this.drift = 0; this.charge = 0; this.stuck = this.flip = 0; this.dash = 0;
  }
}

const n0 = { x: 0, y: 1, z: 0 }, nA = { x: 0, y: 1, z: 0 };
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

export class Race {
  constructor(track, karts, o) {
    this.T = track; this.karts = karts; this.o = Object.assign({ laps: 3, player: 0, level: 1 }, o || {}); this.env = { wet: 0, snow: 0, frozen: false };
    this.t = 0; this.clock = 0; this.go = false; this.acc = 0; this.ai = karts.map((k, i) => ({ lat: 0, want: 0, nerve: 0.93 + ((i * 7) % 5) * 0.012, seed: i * 1.7, cut: {}, trickAt: 0, pace: 1, mood: Math.random() * 6.28 }));
    this.taken = track.hearts.map(() => 0); this.over = false; this.grid();
  }
  grid() { this.karts.forEach((k, i) => { const row = Math.floor(i / 2); k.place(this.T, this.T.len - 7 - row * 5.2 - (i % 2) * 1.8, i % 2 ? 2.4 : -2.4); k.lap = 0; k.prog = -(7 + row * 5.2 + (i % 2) * 1.8); k.last = k.loc.s; }); }
  start() { this.go = true; }
  step(dt) { this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= DT) { this.acc -= DT; this.tick(); } }
  tick() {
    this.t += DT; if (this.go && !this.over) this.clock += DT;
    for (let i = 0; i < this.karts.length; i++) { const k = this.karts[i]; if (k.gone) continue; if (k.out) { k.outT += DT; Object.assign(k.in, { gas: 0, steer: 0, brake: 0, drift: false, boost: false, trick: 0, reset: false }); this.drive(k); if (k.outT > 2.2) k.gone = true; continue; }
      if (i !== this.o.player || this.auto || k.done) this.think(k, i); this.drive(k); }
    this.bump(); this.pickups(); this.where();
  }

  /* leave the road and hit something hard (or land in the water) and there is a chance, o.knock, that your race is over. Tyre walls and hay are soft and never count. */
  smash(k, soft, fell) {
    if (!this.o.knock || !this.go || k.done || k.out || this.clock < k.safe || soft) return false; if (!fell && (k.loc.cut >= 0 || Math.abs(k.loc.lat) < this.T.road.w[k.loc.i] + 0.6)) return false;
    k.safe = this.clock + 3; if (Math.random() >= this.o.knock) { k.ev("close"); return false; }
    return this.ko(k, "crash", null);
  }
  ko(k, cause, by) { // this kart's race is over: it is thrown in the air and floats away
    k.cause = cause; k.by = by; k.out = this.clock || 0.01; k.outT = 0; k.ghost = 99; k.trick = null; k.drift = 0; k.turbo = k.dash = 0; k.v.x *= 0.5; k.v.z *= 0.5; k.v.y = Math.max(k.v.y, 0) + 8; k.w.x += 4; k.w.y += 5; k.w.z += Math.random() < 0.5 ? 7 : -7; k.ev("out"); return true;
  }

  /* ramming: a boosting kart that drives into another breaks one of its three bumpers. No bumpers left, no race. nx,nz points from a to b */
  ram(a, b, nx, nz, hit) {
    if (!this.o.ram || !this.go || this.clock < 12 || hit < RAM) return; const hot = (k) => k.turbo > 0 || k.dash > 0, va = a.v.x * nx + a.v.z * nz, vb = -(b.v.x * nx + b.v.z * nz), first = va >= vb; const A = first ? a : b, B = first ? b : a;
    if (!hot(A) || A.done || B.done || A.out || B.out || B.hurt > 0) return; B.hurt = 3; A.hurt = Math.max(A.hurt, 0.8); B.bumpers--; A.meter = Math.min(100, A.meter + 12); A.ev("ram", B);
    if (B.bumpers <= 0) { A.kos++; this.ko(B, "ram", A); return; } B.ev("rammed", A); B.stun = Math.max(B.stun, 0.4); B.drift = 0; B.charge = 0; B.v.y += 2.6; B.w.y += (B.id.length % 2 ? 1 : -1) * 5; B.squash = 1;
  }

  /* ================= one kart, one step ================= */
  drive(k) {
    const T = this.T, U = TUNE, c = k.in, p = k.p, v = k.v, w = k.w, st = k.stats, env = this.env;
    const live = this.go && k.stun <= 0; k.stun = Math.max(0, k.stun - DT); k.ghost = Math.max(0, k.ghost - DT); k.hurt = Math.max(0, k.hurt - DT); k.squash *= 0.97;
    let gas = live ? clamp(c.gas, 0, 1) : 0, brake = live ? clamp(c.brake, 0, 1) : 0, steer = clamp(c.steer, -1, 1);
    k.steer += clamp(steer - k.steer, -DT * 7.5, DT * 7.5); k.axes(); const f = k.f, u = k.u, l = k.l;
    let fx = 0, fy = -U.gravity, fz = 0, tx = 0, ty = 0, tz = 0, on = 0, sx = 0, sy = 0, sz = 0, grip = 0, sp = 0, drag = 0, inWater = 0, depth = 0; const vyIn = v.y;
    /* springs */
    for (let i = 0; i < 4; i++) {
      const W = k.wheels[i], a = WHEELS[i][0] * U.hx, b = WHEELS[i][1] * U.hz, rx = l.x * a + f.x * b, ry = l.y * a + f.y * b, rz = l.z * a + f.z * b, x = p.x + rx, y = p.y + ry, z = p.z + rz;
      let h = T.height(x, z); T.normal(x, z, n0, 0.5); let water = h < WATER - 0.02; if (water) { if (env.frozen) { h = WATER; n0.x = n0.z = 0; n0.y = 1; } else { inWater++; depth = Math.max(depth, WATER - h); } }
      const len = (y - h) / Math.max(0.5, u.y), comp = U.rest + U.radius - len; W.on = comp > 0; W.y = clamp(U.rest - Math.max(comp, 0), -0.02, U.rest);
      if (!W.on) { W.comp = 0; W.surf = null; continue; }
      const cc = Math.min(comp, U.travel + 0.35), px = v.x + w.y * rz - w.z * ry, py = v.y + w.z * rx - w.x * rz, pz = v.z + w.x * ry - w.y * rx, vn = px * n0.x + py * n0.y + pz * n0.z;
      let F = U.k * cc - U.c * vn; if (cc > U.travel) F += U.kStop * (cc - U.travel) - U.cStop * Math.min(0, vn); F = clamp(F, 0, 190);
      const nx = n0.x * 0.75 + u.x * 0.25, ny = n0.y * 0.75 + u.y * 0.25, nz = n0.z * 0.75 + u.z * 0.25; fx += nx * F; fy += ny * F; fz += nz * F;
      const tw = 0.42; tx += (ry * nz - rz * ny) * F * tw; ty += (rz * nx - rx * nz) * F * tw * 0.2; tz += (rx * ny - ry * nx) * F * tw;
      W.comp = cc; W.surf = T.surface(x, z, env); const S = W.surf; grip += S.grip; sp += S.speed; drag += S.drag; sx += n0.x; sy += n0.y; sz += n0.z; on++;
    }
    const wasAir = k.air; k.ground = on;
    if (on) { const q = 1 / Math.hypot(sx, sy, sz); nA.x = sx * q; nA.y = sy * q; nA.z = sz * q; grip /= on; sp /= on; drag /= on; k.surf = k.wheels.find((W) => W.on).surf; }
    if (env.wet > 0 && on && k.surf.id !== 8) grip *= 1 - 0.13 * env.wet; if (env.snow > 0.3 && on && k.surf.id !== 8 && k.surf.id !== 10) grip *= 1 - 0.1 * env.snow;
    /* boost, dash panels */
    const wantBoost = live && c.boost && k.meter > 0 && gas > 0; if (wantBoost && k.turbo <= 0) k.ev("boost"); k.turbo = wantBoost ? 0.12 : Math.max(0, k.turbo - DT); if (wantBoost) k.meter = Math.max(0, k.meter - DT * 34); k.dash = Math.max(0, k.dash - DT);
    const hot = k.turbo > 0 || k.dash > 0;
    if (on) for (const d of T.pads) if (k.dash < 0.9 && Math.abs(d.x - p.x) < 3 && Math.abs(d.z - p.z) < 3 && (d.x - p.x) ** 2 + (d.z - p.z) ** 2 < 5.3) { k.dash = 1.15; k.ev("dash"); }

    if (on >= 2) {
      /* tyres: split the ground-plane velocity into forward and sideways */
      const fn = dot(f, nA); let ax = f.x - nA.x * fn, ay = f.y - nA.y * fn, az = f.z - nA.z * fn, q = 1 / (Math.hypot(ax, ay, az) || 1); ax *= q; ay *= q; az *= q;
      const bx = nA.y * az - nA.z * ay, by = nA.z * ax - nA.x * az, bz = nA.x * ay - nA.y * ax; // left along the ground
      const vf = v.x * ax + v.y * ay + v.z * az, vs = v.x * bx + v.y * by + v.z * bz, av = Math.abs(vf); const tr = on / 4;
      /* drifting */
      if (live && c.drift && !k.held && !k.drift && on >= 3) { k.held = true; v.y += U.hop * nA.y; k.ev("hop"); if (Math.abs(steer) > 0.25 && vf > 9) { k.drift = Math.sign(steer); k.charge = 0; k.ev("drift"); } }
      else if (live && c.drift && !k.drift && Math.abs(steer) > 0.35 && vf > 10) { k.drift = Math.sign(steer); k.charge = 0; k.ev("drift"); }
      if (k.drift && (!c.drift || vf < 7 || !live)) { if (k.charge > 0.75 && vf >= 7) { k.dash = Math.max(k.dash, k.charge > 1.7 ? 1.15 : 0.6); k.meter = Math.min(100, k.meter + (k.charge > 1.7 ? 12 : 5)); k.ev("turbo", k.charge > 1.7 ? 2 : 1); } k.drift = 0; k.charge = 0; }
      if (k.drift) { const was = k.charge; k.charge += DT * (0.75 + 0.5 * Math.max(0, steer * k.drift)) * Math.min(1, Math.abs(vs) / 2.5 + 0.35); if ((was < 0.75 && k.charge >= 0.75) || (was < 1.7 && k.charge >= 1.7)) k.ev("charge", k.charge >= 1.7 ? 2 : 1); }
      /* engine */
      const off = hot ? Math.max(sp, 0.86) : sp, top = (hot ? U.boostTop : U.top * st.top * (k.pace || 1)) * off; let a;
      if (gas > 0 && vf > -1) { const r = vf / top; a = r < 1 ? (hot ? U.boostAccel : U.accel * st.accel) * gas * (1 - r * r * 0.86) * (0.55 + 0.45 * Math.min(1, grip)) : -(vf - top) * drag * 1.6; if (this.t - this.t0 < 0.8 && k.rocket) a += 14; }
      else a = -clamp(vf, -1, 1) * (1.4 + av * 0.09) ;
      if (gas > 0 && vf <= -1) a = U.brake * gas;
      if (brake > 0) a = vf > 0.6 ? -U.brake * brake * Math.min(1, grip + 0.15) : (vf > -7 ? -U.reverse * brake : 0);
      if (!live && this.go === false) a = -vf * 8; if (inWater) a -= vf * 0.55 * Math.min(1, depth * 2.2);
      if (k.drift) a += 3.2 * gas;
      fx += ax * a * tr; fy += ay * a * tr; fz += az * a * tr; k.accel = a;
      /* sideways grip, limited by how much the surface can hold */
      const rate = k.drift ? U.driftRate : U.gripRate, cap = (k.drift ? U.driftGrip : U.grip) * grip * st.grip * (inWater ? 0.8 : 1); const side = clamp(-vs * rate * Math.min(1, grip + 0.25), -cap, cap) * tr; fx += bx * side; fy += by * side; fz += bz * side;
      k.slip = vs; k.lift = side;
      /* steering turns the kart about the ground normal */
      const dir = vf < -0.5 ? -1 : 1, bite = Math.min(1, av / 7), hi = smooth(8, 27, av); let yaw = k.steer * lerp(U.yaw, U.yawFast, hi) * bite * dir * (0.72 + 0.28 * Math.min(1, grip));
      if (k.drift) yaw = k.drift * (U.driftYaw * 0.62 + k.steer * k.drift * U.driftYaw * 0.5) * lerp(1.1, 1, hi); const wn = dot(w, nA), ta = clamp((yaw - wn) * 14, -30, 30) * tr; tx += nA.x * ta * I.y; ty += nA.y * ta * I.y; tz += nA.z * ta * I.y;
      /* weight shifting: squat, dive and lean, for looks and feel */
      const pit = clamp(-a * 0.05, -1.1, 1.1), rol = clamp(side * 0.035, -1.2, 1.2) * U.roll * 5; tx += l.x * pit + f.x * rol; ty += l.y * pit + f.y * rol; tz += l.z * pit + f.z * rol;
      /* stay upright on the ground */
      const cx = u.y * nA.z - u.z * nA.y, cy = u.z * nA.x - u.x * nA.z, cz = u.x * nA.y - u.y * nA.x, kp = u.y < 0.4 ? 40 : 11; tx += cx * kp; ty += cy * kp; tz += cz * kp;
      const d = 4.4, wa = dot(w, nA); tx -= (w.x - nA.x * wa) * d * I.x; ty -= (w.y - nA.y * wa) * d * I.x; tz -= (w.z - nA.z * wa) * d * I.x;
      k.speed = vf;
      if (av > 1 || gas) k.wheels.forEach((W, i) => { const spin = i > 1 && gas ? vf + (hot ? 9 : 3.5) * gas * (1 - Math.min(1, av / 22)) : vf; W.spin += spin / U.radius * DT; W.slip = Math.abs(vs) + Math.abs(spin - vf) * 0.7; });
    } else {
      /* in the air: keep the nose on the flight path, let the driver lean it (motocross style) */
      k.lift = 0; const hv = Math.hypot(v.x, v.z), look = clamp((p.y - T.height(p.x, p.z)) / 6, 0, 1); T.normal(p.x + v.x * 0.3, p.z + v.z * 0.3, n0, 1.2);
      const dir = hv > 3 ? Math.atan2(v.y * 0.42, hv) : 0, cf = Math.cos(dir), sf = Math.sin(dir), hl = Math.hypot(f.x, f.z) || 1, gx = f.x / hl, gz = f.z / hl; // wanted up vector on the flight path
      let ux = -gx * sf, uy = cf, uz = -gz * sf; ux = lerp(n0.x, ux, look); uy = lerp(n0.y, uy, look); uz = lerp(n0.z, uz, look); const lean = (gas ? 0.05 : -0.1) - brake * 0.3; ux -= gx * lean; uz -= gz * lean; const ul = 1 / Math.hypot(ux, uy, uz); ux *= ul; uy *= ul; uz *= ul;
      const cx = u.y * uz - u.z * uy, cy = u.z * ux - u.x * uz, cz = u.x * uy - u.y * ux; tx += cx * 15; ty += cy * 15; tz += cz * 15; tx -= w.x * 3; ty -= w.y * 2.6; tz -= w.z * 3; ty += k.steer * 2.1;
      v.x += l.x * k.steer * 2.6 * DT; v.z += l.z * k.steer * 2.6 * DT; // a little air control
      k.wheels.forEach((W, i) => { W.spin += (k.speed + (i > 1 && gas ? 16 : 0)) / U.radius * DT; W.slip = 0; });
      if (k.drift) { k.air > 0.25 && (k.drift = 0, k.charge = 0); }
    }
    if (!c.drift) k.held = false;
    /* tricks: press jump again in the air */
    if (on === 0) {
      k.air += DT; const over = p.y - T.height(p.x, p.z) - 0.8; k.airMax = Math.max(k.airMax, over);
      const left = (v.y + Math.sqrt(Math.max(0, v.y * v.y + 2 * U.gravity * Math.max(0, over)))) / U.gravity; k.airLeft = left;
      if (live && k.air > 0.1 && !k.trick && c.trick && left > 0.42) { k.trick = { kind: c.trick, t: 0, dur: clamp(left * 0.82, 0.42, 0.95) }; k.ev("trick", c.trick); }
    } else { if (wasAir > 0.16) this.land(k, vyIn, wasAir); k.air = 0; k.airMax = 0; }
    if (k.trick) { k.trick.t += DT; if (k.trick.t > k.trick.dur) k.trick.ok = true; }

    /* integrate */
    v.x += fx * DT; v.y += fy * DT; v.z += fz * DT; if (on === 0) { v.x *= 1 - 0.02 * DT; v.z *= 1 - 0.02 * DT; }
    p.x += v.x * DT; p.y += v.y * DT; p.z += v.z * DT; const tl = (tx * l.x + ty * l.y + tz * l.z) / I.x, tu = (tx * u.x + ty * u.y + tz * u.z) / I.y, tf = (tx * f.x + ty * f.y + tz * f.z) / I.z;
    w.x += (l.x * tl + u.x * tu + f.x * tf) * DT; w.y += (l.y * tl + u.y * tu + f.y * tf) * DT; w.z += (l.z * tl + u.z * tu + f.z * tf) * DT; const wl = Math.hypot(w.x, w.y, w.z); if (wl > 9) { w.x *= 9 / wl; w.y *= 9 / wl; w.z *= 9 / wl; }
    const Q = k.q, hx = w.x * DT / 2, hy = w.y * DT / 2, hz = w.z * DT / 2, qx = Q.x + hx * Q.w + hy * Q.z - hz * Q.y, qy = Q.y + hy * Q.w + hz * Q.x - hx * Q.z, qz = Q.z + hz * Q.w + hx * Q.y - hy * Q.x, qw = Q.w - hx * Q.x - hy * Q.y - hz * Q.z, ql = 1 / Math.hypot(qx, qy, qz, qw); Q.x = qx * ql; Q.y = qy * ql; Q.z = qz * ql; Q.w = qw * ql;

    /* the frame never goes through the ground */
    let gy = T.height(p.x, p.z); if (env.frozen && gy < WATER) gy = WATER; if (p.y < gy + 0.36) { p.y = gy + 0.36; T.normal(p.x, p.z, n0, 0.7); const vn = dot(v, n0); if (vn < 0) { v.x -= n0.x * vn * 1.05; v.y -= n0.y * vn * 1.05; v.z -= n0.z * vn * 1.05; } }
    /* drivers who asked to stay on the road (k.rail) lean on an invisible soft wall at its edge */
    if ((k.rail || k.railCut) && !k.out && this.go) { const Z = k.loc.cut >= 0 ? T.cuts[k.loc.cut] : null; if (Z ? k.railCut : k.rail) { const r = Z ? Z.c : T.road, i = Z ? clamp(k.loc.ci || 0, 0, r.n - 1) : k.loc.i, lat = Z ? (p.z - r.z[i]) * r.tx[i] - (p.x - r.x[i]) * r.tz[i] : k.loc.lat, e = Math.abs(lat) - ((Z ? Math.min(Z.hw, 5) : r.w[i]) - 1.1); if (e > -0.7 && e < 12) { const sg = lat < 0 ? -1 : 1, nx = -r.tz[i] * sg, nz = r.tx[i] * sg, vo = v.x * nx + v.z * nz, top = clamp(-e * 3, -7, 2.1); if (vo > top) { const d = (top - vo) * Math.min(1, DT * 16); v.x += nx * d; v.z += nz * d; } } } }
    /* cliffs act as walls */
    const hv = Math.hypot(v.x, v.z); if (hv > 2) { const ax = v.x / hv, az = v.z / hv, h1 = T.height(p.x + ax * 1.5, p.z + az * 1.5); if (h1 - gy > 1.75 && h1 > p.y + 0.5) { T.normal(p.x + ax * 1.1, p.z + az * 1.1, n0, 0.6); const m = Math.hypot(n0.x, n0.z); if (m > 0.45) { const nx = n0.x / m, nz = n0.z / m, vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= nx * vn * 1.35; v.z -= nz * vn * 1.35; if (vn < -5) { k.ev("crash", -vn); k.squash = Math.min(1, -vn / 16); this.smash(k); } } } } }
    /* trees, rocks, tyre walls, mushrooms */
    if (k.ghost <= 0) for (const o of T.around(p.x, p.z)) {
      const dx = p.x - o.x, dz = p.z - o.z, R = o.r + U.body * 0.85, d2 = dx * dx + dz * dz; if (d2 > R * R || p.y - 0.4 > o.y + o.tall) continue;
      if (o.kind === "bouncer") { if (v.y < 4) { v.y = 10.5; const hv2 = Math.hypot(v.x, v.z); if (hv2 < 20) { v.x += f.x * 3; v.z += f.z * 3; } o.hit = 1; k.ev("boing"); k.squash = 0.8; } continue; }
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, vn = v.x * nx + v.z * nz; p.x = o.x + nx * R; p.z = o.z + nz * R;
      if (vn < 0) { const e = 1 + 0.35 * o.hard + (o.hard < 1 ? 0.3 : 0); v.x -= nx * vn * e; v.z -= nz * vn * e; w.y += (nx * f.z - nz * f.x) * vn * 0.08; o.hit = Math.min(1, -vn / 9); if (vn < -4) { k.ev("crash", -vn, o.kind); k.squash = Math.min(1, -vn / 15); if (vn < -13 && o.hard === 1) { k.stun = Math.max(k.stun, 0.35); v.y += 2.5; } this.smash(k, o.hard < 1); } }
    }
    /* revs and gears, for the sound and the exhaust */
    const s = Math.abs(k.speed), G = [0, 8, 14, 20.5, 27, 44]; if (on > 1) { while (k.gear < 5 && s > G[k.gear] * 1.02) { k.gear++; k.ev("shift"); } while (k.gear > 1 && s < G[k.gear - 1] * 0.82) k.gear--; } const base = clamp((s - G[k.gear - 1] * 0.55) / (G[k.gear] - G[k.gear - 1] * 0.55), 0, 1.1);
    const want = on ? (gas ? 0.3 + base * 0.62 : 0.14 + base * 0.45) + (k.drift ? 0.1 : 0) : gas ? 1.08 : 0.4; k.rpm += (want - k.rpm) * Math.min(1, DT * (on ? 13 : 7)); k.gas = gas; k.inWater = inWater;
    /* splash, sink, rescue */
    if (inWater && !k.wet && s > 4) k.ev("splash", s); k.wet = inWater;
    k.flip = u.y < 0.15 && on > 0 ? k.flip + DT : 0; const deep = !env.frozen && gy < WATER - 0.75 && p.y < WATER + 0.55; k.sunk = deep ? (k.sunk || 0) + DT : 0; if (deep) { v.x *= 1 - 2.2 * DT; v.z *= 1 - 2.2 * DT; if (v.y < -1.5) v.y *= 1 - 5 * DT; }
    if (this.go && !k.done && gas > 0.5 && s < 1.2 && on) k.stuck += DT; else k.stuck = Math.max(0, k.stuck - DT * 2);
    if (k.out) return; if ((k.sunk > 0.75 || k.flip > 1.1 || Math.abs(p.x) > 214 || Math.abs(p.z) > 214) && this.smash(k, false, true)) return;
    if (k.sunk > 0.75 || k.flip > 1.1 || k.stuck > (k === this.karts[this.o.player] && !this.auto ? 4 : 1.8) || Math.abs(p.x) > 214 || Math.abs(p.z) > 214 || c.reset || !(p.y > -20)) this.rescue(k);
  }
  land(k, vy, air) {
    const n = this.T.normal(k.p.x, k.p.z, n0, 1), into = -(k.v.x * n.x + k.v.y * n.y + k.v.z * n.z), flat = dot(k.u, n), clean = flat > 0.93 && into < 9; k.squash = Math.min(1, into / 13); k.ev("land", into, air);
    if (k.trick) { const T = k.trick, ok = T.t >= T.dur * 0.8; if (ok) { k.dash = Math.max(k.dash, 0.95); k.meter = Math.min(100, k.meter + 22); k.ev("trickOk", T.kind, air); } else { k.stun = 0.45; k.v.x *= 0.72; k.v.z *= 0.72; k.ev("trickBad"); } k.trick = null; }
    else if (air > 0.7) { k.meter = Math.min(100, k.meter + 6 + air * 4); if (clean) { k.dash = Math.max(k.dash, 0.35); k.ev("smooth", air); } }
  }
  rescue(k) {
    k.ev("rescue"); let s = k.loc.s; const q = k.loc.cut >= 0 ? this.T.cuts[k.loc.cut] : null; if (q) s = q.s0 - 6;
    for (let g = 0; g < 80; g += 4) { const i = Math.round((((s - g) % this.T.len) + this.T.len) % this.T.len / this.T.road.ds) % this.T.road.n; if (this.T.jumps.every((j) => { let d = s - g - j.s; if (d < -this.T.len / 2) d += this.T.len; return d < -22 || d > j.len; }) && this.T.height(this.T.road.x[i], this.T.road.z[i]) > WATER + 0.3) { s -= g; break; } }
    const was = k.loc.s; k.place(this.T, s, 0, 1.6); let d = k.loc.s - was; if (d > this.T.len / 2) d -= this.T.len; if (d < -this.T.len / 2) d += this.T.len; k.prog += d; k.last = k.loc.s; k.ghost = 1.6; k.sunk = 0; k.stun = 0.25;
  }

  /* karts are squishy: they squash together, then spring apart */
  bump() { // each kart is two circles, nose and tail, so they lean on each other instead of passing through
    const K = this.karts, R = 2.2, E = [-0.72, 0.72]; for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
      const a = K[i], b = K[j]; if (a.ghost > 0 || b.ghost > 0) continue; const dx = b.p.x - a.p.x, dz = b.p.z - a.p.z; if (Math.abs(b.p.y - a.p.y) > 1.5 || dx * dx + dz * dz > 14) continue;
      let m = 1e9, ex = 0, ez = 0, pa = 0, pb = 0; for (const u of E) for (const w of E) { const x = dx + b.f.x * w - a.f.x * u, z = dz + b.f.z * w - a.f.z * u, d2 = x * x + z * z; if (d2 < m) { m = d2; ex = x; ez = z; pa = u; pb = w; } } if (m > R * R) continue;
      const d = Math.sqrt(m) || 0.01, nx = ex / d, nz = ez / d, ma = a.stats.mass, mb = b.stats.mass, wa = mb / (ma + mb), wb = 1 - wa, push = Math.min(0.09, (R - d) * 0.3); a.p.x -= nx * push * wa; a.p.z -= nz * push * wa; b.p.x += nx * push * wb; b.p.z += nz * push * wb;
      const rv = (b.v.x - a.v.x) * nx + (b.v.z - a.v.z) * nz; if (rv < 0) { this.ram(a, b, nx, nz, -rv); const J = -rv * 1.3; a.v.x -= nx * J * wa; a.v.z -= nz * J * wa; b.v.x += nx * J * wb; b.v.z += nz * J * wb; a.w.y -= pa * (a.f.z * nx - a.f.x * nz) * J * 0.1; b.w.y += pb * (b.f.z * nx - b.f.x * nz) * J * 0.1; if (rv < -1.8) { a.ev("bump", -rv); b.ev("bump", -rv); a.squash = Math.max(a.squash, Math.min(1, -rv / 9)); b.squash = Math.max(b.squash, Math.min(1, -rv / 9)); } }
    }
  }
  pickups() { const H = this.T.hearts; for (let i = 0; i < H.length; i++) { if (this.taken[i] > 0) { this.taken[i] -= DT; continue; } const h = H[i]; if (h.ice && !this.env.frozen) continue; for (const k of this.karts) { if (k.out) continue; const dx = h.x - k.p.x, dz = h.z - k.p.z; if (dx * dx + dz * dz < 3.2 && Math.abs(h.y - k.p.y) < 1.9) { this.taken[i] = 7; k.meter = Math.min(100, k.meter + 16); k.ev("heart", i); break; } } } }

  /* laps, order, wrong way */
  where() {
    const T = this.T, L = T.len;
    for (const k of this.karts) {
      if (k.out) continue; T.locate(k.p.x, k.p.z, k.loc.i, k.loc, this.env.frozen); let d = k.loc.s - k.last; if (d > L / 2) d -= L; if (d < -L / 2) d += L; k.last = k.loc.s; k.prog += d;
      if (this.go && !k.done) { k.lapT += DT; const lap = Math.floor(k.prog / L) + 1; if (lap > (k.top || 0) && k.prog > 0) { if (k.top) { k.laps.push(k.lapT); k.ev("lap", lap, k.lapT); k.lapT = 0; } k.top = lap; k.lap = lap; if (lap > this.o.laps) { k.done = this.clock; k.lap = this.o.laps; k.ev("finish"); } } }
      const r = T.road, i = k.loc.i; k.wrong = this.go && Math.hypot(k.v.x, k.v.z) > 4 && k.v.x * r.tx[i] + k.v.z * r.tz[i] < -3 && k.loc.cut < 0 ? k.wrong + DT : 0;
    }
    const o = this.karts.slice().sort((a, b) => (a.out || b.out ? (a.out && b.out ? b.out - a.out : a.out ? 1 : -1) : a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.prog - a.prog)); o.forEach((k, i) => { k.rank = i + 1; }); this.order = o;
  }

  /* ================= computer drivers ================= */
  bend(k, sp, nerve) { // how hard this kart must slow for the bends coming up
    const r = this.T.road; let out = 0; for (let q = 6; q < 24 + sp * 1.7; q += 5) { const j = (k.loc.i + Math.round(q / r.ds)) % r.n, vm = Math.sqrt(27 * nerve * (0.75 + 0.25 * (this.env.snow > 0.6 ? 0.55 : 1)) / Math.max(0.004, Math.abs(r.k[j]))); out = Math.max(out, (sp * sp - vm * vm) / (2 * Math.max(3, q))); } return out;
  }
  path(k, m, lat) { // the point m metres further along the road, or along the shortcut this kart is on
    const T = this.T, r = T.road; if (k.loc.cut >= 0) { const q = T.cuts[k.loc.cut], c = q.c, j = (k.loc.ci || 0) + Math.round(m / c.ds); if (j < c.n) return { x: c.x[j], z: c.z[j] }; const i = (Math.round(q.s1 / r.ds) + j - c.n) % r.n; return { x: r.x[i], z: r.z[i] }; }
    const i = (k.loc.i + Math.round(m / r.ds)) % r.n; lat = lat || 0; return { x: r.x[i] - r.tz[i] * lat, z: r.z[i] + r.tx[i] * lat };
  }
  turnings(k, m) { // points m metres ahead down any shortcut that opens right here
    const T = this.T, L = T.len, out = []; if (k.loc.cut >= 0) return out; for (const q of T.cuts) { if (q.ice && !this.env.frozen) continue; let a = q.s0 - k.loc.s; if (a < -L / 2) a += L; if (a > 16 || a < (q.id === "canyon" ? -27 : -14)) continue; /* the canyon path leaves the road very gradually */ const c = q.c, j = clamp(Math.round((m - a) / c.ds), 0, c.n - 1); out.push({ x: c.x[j], z: c.z[j], id: q.id }); } return out;
  }
  think(k, i) {
    const T = this.T, r = T.road, L = T.len, A = this.ai[i], c = k.in, me = this.karts[this.o.player], sp = Math.hypot(k.v.x, k.v.z); c.reset = false;
    if (!this.go) { c.gas = Math.sin(this.t * 5 + A.seed) > 0.2 ? 1 : 0; c.steer = 0; c.brake = 0; c.boost = c.drift = false; return; }
    /* decide on shortcuts just before each one */
    let cut = k.loc.cut >= 0 ? T.cuts[k.loc.cut] : null;
    if (!cut) for (const q of T.cuts) { let a = q.s0 - k.loc.s; if (a < -L / 2) a += L; if (a > 45) A.cut[q.id] = undefined; else if (a > -14 && A.cut[q.id] === undefined) { const skill = this.o.level * 0.17 + ((Math.sin(this.t * 13 + A.seed * 9) + 1) / 2) * 0.62; A.cut[q.id] = q.ice ? this.env.frozen && skill > 0.42 : q.id === "canyon" ? sp > 20 && k.meter > 25 && skill > 0.52 : skill > 0.5; } if (A.cut[q.id] && a > -16 && a < 13) cut = q; }
    let tx, tz, bend = 0; const ahead = 6 + sp * 0.42;
    if (cut) { const q = cut.c; let b = 0, bd = 1e9; for (let j = 0; j < q.n; j += 2) { const d = (q.x[j] - k.p.x) ** 2 + (q.z[j] - k.p.z) ** 2; if (d < bd) { bd = d; b = j; } } const j = b + Math.round(ahead / q.ds); if (j < q.n) { tx = q.x[j]; tz = q.z[j]; } else { const m = (Math.round(cut.s1 / r.ds) + j - q.n) % r.n; tx = r.x[m]; tz = r.z[m]; } }
    else {
      /* racing line: drift towards the inside of the next bend, and around slower karts */
      let kk = 0; for (let j = 4; j < 60; j += 6) kk += r.k[(k.loc.i + j) % r.n]; const inside = clamp(kk / 10 * 95, -1, 1) * 2.7; let dodge = 0;
      A.prey = null; const mean = this.o.ram && this.clock > 12 && !k.done && k.meter > 12 && Math.sin(this.t * 0.45 + A.mood) > [0.8, 0.5, 0.15][this.o.level];
      for (const o of this.karts) { if (o === k || o.out) continue; const dx = o.p.x - k.p.x, dz = o.p.z - k.p.z, fd = dx * k.f.x + dz * k.f.z, sd = dx * k.l.x + dz * k.l.z; if (mean && !o.done && o.hurt <= 0 && fd > 1 && fd < 13 && Math.abs(sd) < 2.4 && !(o === me && this.o.level === 0)) { A.prey = o; dodge += clamp(sd, -2, 2) * 0.8; } else if (fd > 0 && fd < 11 && Math.abs(sd) < 2.7) dodge += (sd > 0 ? 1 : -1) * (1 - fd / 11) * 3.6; }
      A.want = clamp(inside + Math.sin(this.t * 0.35 + A.seed * 4) * 1.5 + dodge, -r.w[k.loc.i] + 1.6, r.w[k.loc.i] - 1.6); A.lat += clamp(A.want - A.lat, -DT * 4, DT * 4);
      const j = (k.loc.i + Math.round(ahead / r.ds)) % r.n; tx = r.x[j] - r.tz[j] * A.lat; tz = r.z[j] + r.tx[j] * A.lat; bend = this.bend(k, sp, A.nerve);
    }
    const yaw = Math.atan2(k.f.x, k.f.z), want = Math.atan2(tx - k.p.x, tz - k.p.z); let e = want - yaw; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    c.steer = clamp(e * 2.7, -1, 1); c.brake = bend > 13 && sp > 11 ? clamp((bend - 11) / 12, 0, 1) : 0; c.gas = c.brake > 0.3 || (Math.abs(e) > 1.3 && sp > 8) ? 0 : 1;
    c.drift = Math.abs(e) > 0.34 && sp > 15 && k.air === 0 && !cut && (k.drift ? true : Math.sin(this.t * 0.7 + A.seed) > -0.2) && k.charge < 1.9;
    if (cut) A.prey = null; const straight = Math.abs(e) < 0.16 && bend < 2; c.boost = (straight && k.meter > (k.turbo > 0 ? 4 : 62)) || (!!cut && cut.id === "canyon" && k.loc.cut < 0 + 1 && k.meter > 0 && k.air === 0 && sp < 33); if (c.boost && cut && cut.jump === undefined && cut.ice) c.boost = straight; if (A.prey && bend < 6 && Math.abs(e) < 0.3) c.boost = k.meter > 0;
    c.trick = k.air > 0.16 && k.airLeft > 0.55 && Math.sin(this.t * 3 + A.seed * 5) > 0.1 ? 1 + Math.floor((A.seed * 3 + this.t) % 4) : 0;
    /* keep it close: a gentle pull towards the player's position in the race */
    const gap = me && me !== k && !me.out && !this.auto ? k.prog - me.prog : 0, lv = this.o.lv || [0.85, 0.94, 1.02][this.o.level]; k.pace = clamp(lv - gap * 0.0011, lv - 0.1, lv + 0.055) * (0.985 + 0.03 * Math.sin(A.seed * 7));
    if (k.done) { k.pace = 0.6; c.boost = false; }
  }
}

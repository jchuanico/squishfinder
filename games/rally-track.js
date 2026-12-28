/* Squish Rally: the land. Pure maths, no graphics, so the same numbers drive the physics, the computer racers and the picture
   (and the whole thing can be tested in Node).

   One height grid covers a 440 m square at 0.5 m steps. The road is a closed curve; jumps, berms and rollers are carved into the
   grid around it. Three shortcuts leave the road: a canyon leap, a mushroom trail, and the lake once it freezes over.
   Axes: x east, z south, y up. "lat" is metres to the right of the centre line. */
export const SIZE = 440, HALF = 220, CELL = 0.5, N = 881, WATER = 3;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function seeded(seed) { return function () { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ---- noise ---- */
const PERM = (() => { const r = seeded(77), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return new Uint8Array(p.concat(p)); })();
const GX = [1, -1, 1, -1, 1.4, -1.4, 0, 0], GZ = [1, 1, -1, -1, 0, 0, 1.4, -1.4];
export function noise(x, z) { // gradient noise, about -1..1
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, X = xi & 255, Z = zi & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const g = (h, a, b) => GX[h & 7] * a + GZ[h & 7] * b;
  const a = PERM[X] + Z, b = PERM[X + 1] + Z;
  return lerp(lerp(g(PERM[a], fx, fz), g(PERM[b], fx - 1, fz), u), lerp(g(PERM[a + 1], fx, fz - 1), g(PERM[b + 1], fx - 1, fz - 1), u), v);
}
export function fbm(x, z, o) { let s = 0, a = 0.5; for (let i = 0; i < (o || 4); i++) { s += noise(x, z) * a; x = x * 2.03 + 17.1; z = z * 2.03 - 9.7; a *= 0.5; } return s; }

/* ---- the road: [x, z, height, half width] ---- */
const ROAD = [
  [-60, 160, 6, 6.6], [-5, 162, 6, 6.6], [55, 157, 6.5, 6.4], [112, 140, 8, 6], [150, 106, 11, 5.8],
  [161, 64, 14, 5.8], [139, 27, 16, 5.6], [108, 21, 15, 5.4], [94, -8, 14, 5.4], [117, -37, 16, 5.6], [156, -63, 20, 6],
  [167, -108, 26, 5.8], [136, -149, 33, 5.8], [84, -164, 39, 6], [38, -143, 43, 6], [2, -160, 41, 6.2], [-46, -165, 32, 6.6],
  [-92, -141, 21, 6.4], [-140, -146, 15, 5.8], [-174, -108, 11, 5.6], [-164, -58, 9, 5.6], [-122, -36, 7.4, 5.8],
  [-68, -40, 6, 6], [-14, -38, 5.4, 6], [34, -12, 4.2, 6], [44, 34, 2.72, 6.2], [14, 74, 4.6, 6], [-44, 82, 6, 6],
  [-100, 68, 7, 5.8], [-152, 84, 8.4, 5.8], [-172, 126, 8, 5.8], [-132, 158, 6.6, 6.4]
];
/* jumps on the road, placed by the nearest map point. up/top/down are lengths in metres. */
const JUMPS = [
  { at: [22, 161], kind: "table", h: 2.1, up: 10, top: 7, down: 13, name: "Kick-off table" },
  { at: [128, 128], kind: "whoops", h: 0.62, wave: 9, n: 4, name: "Whoops" },
  { at: [160, -76], kind: "table", h: 2.3, up: 10, top: 5, down: 12, name: "Step up" },
  { at: [-20, -164], kind: "kicker", h: 2.7, up: 11, down: 22, wood: true, name: "Summit send" },
  { at: [-169, -84], kind: "table", h: 1.7, up: 8, top: 3, down: 10, name: "Log hop" },
  { at: [-92, -37], kind: "double", h: 2.2, up: 9, gap: 9, down: 12, name: "Lakeside double" },
  { at: [-72, 76], kind: "whoops", h: 0.55, wave: 8, n: 3, name: "Rollers" },
  { at: [-154, 146], kind: "table", h: 1.5, up: 8, top: 5, down: 10, name: "Homecoming" }
];
const CUTS = [
  { id: "canyon", name: "Canyon leap", hw: 3.7, pts: [[161, 70, 13.6], [161, 50, 14.6], [161, 32, 15.6], [161, 14, 15.6], [160, -14, 14.8], [159, -34, 16.6], [156, -56, 19]], jump: { from: 12, up: 11, h: 3.1 }, surface: "sand" },
  { id: "mush", name: "Mushroom trail", hw: 3.3, pts: [[-100, -138, 19.4], [-116, -122, 17], [-124, -104, 13], [-138, -88, 12], [-146, -70, 10.5], [-160, -54, 9]], surface: "mud" },
  { id: "ice", name: "Frozen lake", hw: 8, pts: [[-14, -34, 4.8], [-18, -18, 3.4], [-20, 20, 3.1], [-22, 56, 3.3], [-28, 78, 5]], ice: true }
];
/* surfaces: grip = how hard the tyres can push sideways, speed = share of top speed they allow, drag = how fast excess speed bleeds */
export const SURF = {
  dirt: { id: 0, grip: 1.0, speed: 1, drag: 0.6 }, grass: { id: 1, grip: 0.8, speed: 0.62, drag: 1.5 }, sand: { id: 2, grip: 0.86, speed: 0.98, drag: 0.8 },
  dune: { id: 3, grip: 0.66, speed: 0.56, drag: 1.8 }, mud: { id: 4, grip: 0.78, speed: 0.94, drag: 0.9 }, moss: { id: 5, grip: 0.7, speed: 0.58, drag: 1.7 },
  snow: { id: 6, grip: 0.72, speed: 0.97, drag: 0.7 }, powder: { id: 7, grip: 0.55, speed: 0.52, drag: 1.9 }, ice: { id: 8, grip: 0.3, speed: 1.04, drag: 0.2 },
  water: { id: 9, grip: 0.7, speed: 0.72, drag: 1.6 }, wood: { id: 10, grip: 1.05, speed: 1, drag: 0.5 }
};

/* a smooth closed (or open) curve through points, resampled every `step` metres */
function curve(pts, closed, step) {
  const n = pts.length, raw = [], seg = closed ? n : n - 1, D = pts[0].length, P = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  for (let i = 0; i < seg; i++) for (let k = 0; k < 40; k++) {
    const t = k / 40, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), o = [];
    for (let j = 0; j < D; j++) o.push(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t));
    raw.push(o);
  }
  if (closed) raw.push(raw[0]); else raw.push(pts[n - 1].slice());
  const L = [0]; for (let i = 1; i < raw.length; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const total = L[L.length - 1], cnt = Math.round(total / step), ds = total / cnt, m = closed ? cnt : cnt + 1;
  const c = { n: m, ds, len: total, closed, x: new Float32Array(m), z: new Float32Array(m), y: new Float32Array(m), w: new Float32Array(m), tx: new Float32Array(m), tz: new Float32Array(m), k: new Float32Array(m) };
  for (let i = 0, j = 0; i < m; i++) { const d = i * ds; while (j < L.length - 2 && L[j + 1] < d) j++; const t = clamp((d - L[j]) / ((L[j + 1] - L[j]) || 1), 0, 1), a = raw[j], b = raw[j + 1]; c.x[i] = lerp(a[0], b[0], t); c.z[i] = lerp(a[1], b[1], t); c.y[i] = lerp(a[2], b[2], t); c.w[i] = D > 3 ? lerp(a[3], b[3], t) : 4; }
  const at = (i) => (closed ? (i + m) % m : clamp(i, 0, m - 1));
  for (let i = 0; i < m; i++) { const a = at(i - 2), b = at(i + 2), dx = c.x[b] - c.x[a], dz = c.z[b] - c.z[a], l = Math.hypot(dx, dz) || 1; c.tx[i] = dx / l; c.tz[i] = dz / l; }
  const k0 = new Float32Array(m), R = Math.round(3 / ds);
  for (let i = 0; i < m; i++) { const a = at(i - R), b = at(i + R); k0[i] = (c.tx[a] * c.tz[b] - c.tz[a] * c.tx[b]) / (2 * R * ds); } // + = bends right
  blur(k0, c.k, Math.round(4 / ds), at); const y0 = c.y.slice(); blur(y0, c.y, Math.round(7 / ds), at);
  return c;
}
function blur(a, out, r, at) { for (let i = 0; i < a.length; i++) { let s = 0, w = 0; for (let j = -r; j <= r; j++) { const q = 1 - Math.abs(j) / (r + 1); s += a[at(i + j)] * q; w += q; } out[i] = s / w; } }

export function buildTrack() {
  const road = curve(ROAD, true, 0.5), rnd = seeded(2212);
  const near = (c, x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < c.n; i++) { const d = (c.x[i] - x) ** 2 + (c.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  // the start line sits at road distance 0
  const s0 = near(road, -34, 161);
  ["x", "z", "y", "w", "tx", "tz", "k"].forEach((q) => { const a = road[q]; const b = new Float32Array(a.length); for (let i = 0; i < a.length; i++) b[i] = a[(i + s0) % a.length]; road[q] = b; });
  const jumps = JUMPS.map((j) => { const o = Object.assign({}, j, { s: near(road, j.at[0], j.at[1]) * road.ds }); o.len = j.kind === "whoops" ? j.wave * j.n : j.up + (j.top || j.gap || 0) + (j.kind === "kicker" ? 0 : j.down); return o; });
  const cuts = CUTS.map((q) => {
    const c = curve(q.pts, false, 0.5); c.w.fill(q.hw); const a = near(road, q.pts[0][0], q.pts[0][1]), e = q.pts[q.pts.length - 1], b = near(road, e[0], e[1]);
    const o = Object.assign({}, q, { c, s0: a * road.ds, s1: b * road.ds }); if (o.s1 < o.s0) o.s1 += road.len;
    if (q.jump) { let i = 0; while (i < c.n && c.z[i] > q.jump.from) i++; o.lip = i * c.ds; }
    return o;
  });
  const canyon = cuts[0], mush = cuts[1];

  /* bump height a jump adds at distance d past its start */
  function jumpH(j, d) {
    if (d < 0 || d > j.len + 1.5) return 0;
    if (j.kind === "whoops") return d < j.len ? j.h * (0.5 - 0.5 * Math.cos(d / j.wave * Math.PI * 2)) : 0;
    const face = (u) => Math.pow(u, 1.55);
    if (d <= j.up) return j.h * face(d / j.up);
    d -= j.up;
    if (j.kind === "kicker") return j.h * (1 - smooth(0, 1.2, d));
    if (j.kind === "table") return d <= j.top ? j.h : j.h * (1 - smooth(0, j.down, d - j.top));
    if (d < j.gap) return j.h * Math.max(1 - smooth(0, 1.4, d), 0.92 * smooth(j.gap - 1.8, j.gap, d)); // double: a dip between two crests
    return j.h * 0.92 * (1 - smooth(0, j.down, d - j.gap));
  }
  /* ---- which bit of road is nearest, for every grid point close to it ---- */
  const cells = N * N, dist = new Float32Array(cells).fill(1e4), idx = new Int16Array(cells).fill(-1), cutD = new Float32Array(cells).fill(1e4), cutI = new Int16Array(cells).fill(-1), cutK = new Uint8Array(cells);
  const stamp = (c, R, D, I, extra) => {
    for (let i = 0; i < c.n; i += 2) {
      const gx = (c.x[i] + HALF) / CELL, gz = (c.z[i] + HALF) / CELL, r = R / CELL;
      const x0 = Math.max(0, Math.ceil(gx - r)), x1 = Math.min(N - 1, Math.floor(gx + r)), z0 = Math.max(0, Math.ceil(gz - r)), z1 = Math.min(N - 1, Math.floor(gz + r));
      for (let z = z0; z <= z1; z++) { const dz = z - gz; for (let x = x0; x <= x1; x++) { const dx = x - gx, d = (dx * dx + dz * dz) * CELL * CELL, o = z * N + x; if (d < D[o]) { D[o] = d; I[o] = i; if (extra !== undefined) cutK[o] = extra; } } }
    }
  };
  stamp(road, 30, dist, idx);
  cuts.forEach((q, k) => { if (!q.ice) stamp(q.c, 18, cutD, cutI, k); });

  /* ---- a soft blanket through all the road heights, so the hills agree with the road ---- */
  const BN = 45, blanket = new Float32Array(BN * BN);
  for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) { const x = -HALF + i * 10, z = -HALF + j * 10; let s = 0, w = 0; for (let q = 0; q < road.n; q += 16) { const d = (road.x[q] - x) ** 2 + (road.z[q] - z) ** 2, k = 1 / (d * d + 9000); s += road.y[q] * k; w += k; } blanket[j * BN + i] = s / w; }
  const blank = (x, z) => { const u = clamp((x + HALF) / 10, 0, BN - 1.001), v = clamp((z + HALF) / 10, 0, BN - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * BN + i; return lerp(lerp(blanket[o], blanket[o + 1], a), lerp(blanket[o + BN], blanket[o + BN + 1], a), b); };

  /* ---- landscapes: meadow, canyon, forest, alpine ---- */
  function biome(x, z, out) {
    const wx = x + fbm(x * 0.02, z * 0.02, 2) * 26, wz = z + fbm(x * 0.02 + 40, z * 0.02 - 12, 2) * 26;
    const g = (cx, cz, rx, rz) => Math.exp(-(((wx - cx) / rx) ** 2 + ((wz - cz) / rz) ** 2));
    let a = g(-30, 120, 150, 75) + g(-30, 10, 85, 60) + 0.04, b = g(160, 15, 78, 82) * 1.35, c = g(-168, -80, 75, 78) * 1.3, d = g(40, -190, 150, 72) * 1.7;
    a = a ** 4; b = b ** 4; c = c ** 4; d = d ** 4; const s = a + b + c + d; out[0] = a / s; out[1] = b / s; out[2] = c / s; out[3] = d / s; return out;
  }
  /* ---- fill the grid ---- */
  const H = new Float32Array(cells), edge = new Float32Array(cells), latA = new Float32Array(cells), sA = new Float32Array(cells), cutE = new Float32Array(cells), bio = new Uint8Array(cells * 4), B = [0, 0, 0, 0];
  const lakeD = (x, z) => Math.hypot((x + 28) / 62, (z - 22) / 42) + noise(x * 0.045, z * 0.045) * 0.11; // <1 is lake
  const gorge = (x, z) => { const u = Math.max(0, Math.abs(x - 172) - 14), v = z - 0.5 + noise(x * 0.09, 3) * 1.6; return Math.hypot(u, v * 1.15); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, x = -HALF + i * CELL, z = -HALF + j * CELL; biome(x, z, B);
    for (let k = 0; k < 4; k++) bio[o * 4 + k] = Math.round(B[k] * 255);
    // open country
    const hill = fbm(x * 0.017, z * 0.017, 4), rim = smooth(160, 218, Math.max(Math.abs(x), Math.abs(z)) + noise(x * 0.03, z * 0.03) * 12);
    let base = blank(x, z);
    base += hill * (9 * B[0] + 6 * B[1] + 11 * B[2] + 20 * B[3]) + 1.2;
    const mesa = smooth(-0.02, 0.12, noise(x * 0.034 + 5, z * 0.034)) * 0.62 + smooth(0.16, 0.26, noise(x * 0.034 + 5, z * 0.034)) * 0.5; // stepped red cliffs
    base += mesa * 11 * B[1];
    base += (1 - Math.abs(noise(x * 0.03, z * 0.03 + 9))) ** 3 * 10 * B[3];
    base += rim * (17 + 16 * (0.5 + hill)) * (1 - 0.35 * B[0]);
    base = Math.max(base, 4.4 + hill * 0.6);
    // lake bed
    const lk = lakeD(x, z); base = lerp(-1.2 + noise(x * 0.1, z * 0.1) * 0.6, base, smooth(0.72, 1.16, lk));
    // the road, its berms and jumps
    let h = base, e = 99, lat = 99, s = 0; const ri = idx[o];
    if (ri >= 0) {
      const dx = x - road.x[ri], dz = z - road.z[ri], al = dx * road.tx[ri] + dz * road.tz[ri], side = dx * -road.tz[ri] + dz * road.tx[ri], d = Math.sqrt(dist[o]);
      lat = side < 0 ? -d : d; s = ri * road.ds + al; const w = road.w[ri]; e = d - w;
      const f = ri + al / road.ds, i0 = ((Math.floor(f) % road.n) + road.n) % road.n, i1 = (i0 + 1) % road.n; let y = lerp(road.y[i0], road.y[i1], f - Math.floor(f));
      const k = road.k[ri], out = -Math.sign(k) * lat; // metres towards the outside of the bend
      y += smooth(w * 0.15, w * 1.05, out) * Math.min(1, Math.abs(k) * 26) * 1.35; // banked berm
      y += noise(x * 0.35, z * 0.35) * 0.05;
      const keep = 1 - smooth(w * 0.96, w * 1.22, d);
      if (keep > 0) for (const q of jumps) { let u = s - q.s; if (u < -road.len / 2) u += road.len; if (u > road.len / 2) u -= road.len; if (u > 0 && u < q.len + 1.5) y += jumpH(q, u) * keep; }
      const soft = 7 + 11 * (1 - B[1]) , t = smooth(1.2, soft + 5, e); h = lerp(y, base, t);
    }
    // shortcuts
    let ce = 99; const ci = cutI[o];
    if (ci >= 0) {
      const q = cuts[cutK[o]], c = q.c, dx = x - c.x[ci], dz = z - c.z[ci], al = dx * c.tx[ci] + dz * c.tz[ci], d = Math.sqrt(cutD[o]); ce = d - q.hw;
      let y = c.y[ci] + noise(x * 0.3, z * 0.3) * 0.09;
      if (q.jump) { const u = ci * c.ds + al - (q.lip - q.jump.up); if (u > 0 && u <= q.jump.up + 1) y += (u <= q.jump.up ? q.jump.h * Math.pow(u / q.jump.up, 1.5) : q.jump.h) * (1 - smooth(q.hw * 0.95, q.hw * 1.3, d)); }
      const t = smooth(0.3, 8, ce) , onRoad = smooth(-1, 5, e); h = lerp(h, lerp(y, h, t), onRoad);
    }
    // the gorge under the canyon leap
    const gd = gorge(x, z); if (gd < 16 && e > 2) { const t = smooth(6.8, 10.2, gd + noise(x * 0.5, z * 0.5) * 0.5) * 1; h = lerp(Math.min(h, 0.4 + gd * 0.12), h, t); }
    H[o] = h; edge[o] = e; latA[o] = lat; sA[o] = s; cutE[o] = ce;
  }

  /* ---- height and slope at any point ---- */
  function height(x, z) {
    const u = clamp((x + HALF) / CELL, 0, N - 1.001), v = clamp((z + HALF) / CELL, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * N + i;
    const h0 = H[o], h1 = H[o + 1], h2 = H[o + N], h3 = H[o + N + 1]; return (h0 + (h1 - h0) * a) * (1 - b) + (h2 + (h3 - h2) * a) * b;
  }
  function normal(x, z, out, r) { r = r || 0.6; const dx = (height(x - r, z) - height(x + r, z)) / (2 * r), dz = (height(x, z - r) - height(x, z + r)) / (2 * r), l = 1 / Math.sqrt(dx * dx + 1 + dz * dz); out.x = dx * l; out.y = l; out.z = dz * l; return out; }
  const cellAt = (x, z) => clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1);
  const isWood = (o) => { if (edge[o] > 0.4) return false; for (const j of jumps) if (j.wood) { const u = sA[o] - j.s; if (u > 0 && u < j.up + 0.6) return true; } return false; };
  /* env: {wet 0..1, snow 0..1, frozen bool}. Returns a SURF entry; shared objects, do not change them. */
  function surface(x, z, env) {
    const o = cellAt(x, z), y = H[o], e = edge[o], q = o * 4;
    if (y < WATER - 0.06) return env.frozen ? SURF.ice : SURF.water;
    let on = e < 0.25 || cutE[o] < 0.1; const m = bio[q], c = bio[q + 1], f = bio[q + 2], a = bio[q + 3];
    if (on && isWood(o)) return SURF.wood;
    if (a > m && a > c && a > f) return on ? SURF.snow : SURF.powder;
    if (env.snow > 0.6) return on ? SURF.snow : SURF.powder;
    if (c > m && c > f) return on ? SURF.sand : SURF.dune;
    if (f > m) return on ? SURF.mud : SURF.moss;
    return on ? (env.wet > 0.6 ? SURF.mud : SURF.dirt) : SURF.grass;
  }

  /* ---- where a kart is along the lap ---- */
  function locate(x, z, hint, out, frozen) { // hint: last road index (or -1 to search everywhere)
    let b = -1, bd = 1e9; const n = road.n;
    if (hint < 0) { for (let i = 0; i < n; i += 2) { const d = (road.x[i] - x) ** 2 + (road.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } }
    else for (let j = -50; j <= 70; j++) { const i = (hint + j + n) % n, d = (road.x[i] - x) ** 2 + (road.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
    const dx = x - road.x[b], dz = z - road.z[b]; out.i = b; out.d = Math.sqrt(bd); out.lat = dx * -road.tz[b] + dz * road.tx[b]; out.s = b * road.ds + dx * road.tx[b] + dz * road.tz[b]; out.cut = -1;
    if (out.d > road.w[b] + 1.5) for (let k = 0; k < cuts.length; k++) {
      const q = cuts[k], c = q.c; if (q.ice && !frozen) continue;
      let cb = 0, cd = 1e9; for (let i = 0; i < c.n; i += 2) { const d = (c.x[i] - x) ** 2 + (c.z[i] - z) ** 2; if (d < cd) { cd = d; cb = i; } }
      if (Math.sqrt(cd) < q.hw + 5 && cb > 6 && cb < c.n - 6) { const here = hint < 0 ? q.s0 : hint * road.ds; let a = here - q.s0; if (a < -road.len / 2) a += road.len; if (a > -40 && a < q.s1 - q.s0 + 40) { out.cut = k; out.ci = cb; out.s = (q.s0 + (q.s1 - q.s0) * cb / (c.n - 1)) % road.len; out.i = Math.round(out.s / road.ds) % n; out.lat = 0; } }
    }
    if (out.s < 0) out.s += road.len; if (out.s >= road.len) out.s -= road.len; return out;
  }

  /* ---- scenery that can be hit: trees, rocks, tyre walls, bouncy mushrooms ---- */
  const things = [], GRID = 44, hash = Array.from({ length: GRID * GRID }, () => []);
  // straight-on landing lines after every jump and shortcut: nothing solid may stand there, because karts arrive by air
  const lines = jumps.map((j) => { const i = Math.round((j.s + j.up) / road.ds) % road.n; return [road.x[i], road.z[i], road.tx[i], road.tz[i], 78]; }).concat(cuts.map((q) => { const c = q.c, i = c.n - 1; return [c.x[i], c.z[i], c.tx[i], c.tz[i], 34]; }));
  const landing = (x, z) => lines.some(([a, b, tx, tz, len]) => { const dx = x - a, dz = z - b, u = dx * tx + dz * tz; return u > -4 && u < len && Math.abs(dx * -tz + dz * tx) < 6.5 + u * 0.07; });
  const free = (x, z, pad) => { const o = cellAt(x, z); return edge[o] > pad && cutE[o] > pad * 0.7 && H[o] > WATER + 0.5 && !landing(x, z); };
  const put = (kind, x, z, r, tall, size, hard) => { const t = { kind, x, z, y: height(x, z), r, tall, size, rot: rnd() * 6.283, tint: rnd(), hard: hard === undefined ? 1 : hard, hit: 0 }; things.push(t); const u = clamp(Math.floor((x + HALF) / 10), 0, GRID - 1), v = clamp(Math.floor((z + HALF) / 10), 0, GRID - 1); hash[v * GRID + u].push(t); return t; };
  const crowd = (x, z, r) => { for (const t of around(x, z)) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + r) ** 2) return true; return false; };
  function around(x, z) { const u = Math.floor((x + HALF) / 10), v = Math.floor((z + HALF) / 10), out = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const i = u + a, j = v + b; if (i >= 0 && j >= 0 && i < GRID && j < GRID) for (const t of hash[j * GRID + i]) out.push(t); } return out; }
  const nn = { x: 0, y: 1, z: 0 };
  // bouncy mushrooms on the forest trail
  [[0.3, 0.6], [0.56, -0.8], [0.78, 0.5]].forEach(([t, l]) => { const c = mush.c, i = Math.round(t * (c.n - 1)); put("bouncer", c.x[i] - c.tz[i] * l, c.z[i] + c.tx[i] * l, 1.7, 1.1, 1.15 + rnd() * 0.2, 0); });
  // tyre walls and hay on the outside of tight bends
  for (let i = 0; i < road.n; i += 5) { const k = road.k[i]; if (Math.abs(k) < 0.026) continue; const sd = -Math.sign(k), off = road.w[i] + 2.3, x = road.x[i] - road.tz[i] * off * sd, z = road.z[i] + road.tx[i] * off * sd, o = cellAt(x, z); if (cutE[o] < 2.5 || edge[o] < 1.8 || H[o] < WATER + 0.3) continue; if (cuts.some((q) => q.ice && Math.min(...[0, q.c.n - 1].map((e) => Math.hypot(q.c.x[e] - x, q.c.z[e] - z))) < 13)) continue; const t = put(bio[o * 4] > 140 ? "hay" : "tyres", x, z, 0.8, 1.2, 1, 0.55); t.rot = Math.atan2(road.tx[i], road.tz[i]); }
  // woods, cactus, rocks
  let tries = 0; while (things.length < 1150 && tries++ < 30000) {
    const x = (rnd() * 2 - 1) * 206, z = (rnd() * 2 - 1) * 206, o = cellAt(x, z), q = o * 4, a = rnd(), clump = noise(x * 0.05, z * 0.05);
    normal(x, z, nn, 1.2); const wM = bio[q] / 255, wC = bio[q + 1] / 255, wF = bio[q + 2] / 255, wA = bio[q + 3] / 255; let kind, r, tall, size = 0.8 + rnd() * 0.6;
    if (a < wM) { if (clump < 0.02 && rnd() < 0.8) continue; kind = rnd() < 0.82 ? "oak" : "rock"; } else if (a < wM + wC) kind = rnd() < 0.42 ? "cactus" : "redrock"; else if (a < wM + wC + wF) kind = rnd() < 0.72 ? "fir" : "shroom"; else { if (clump < -0.05 && rnd() < 0.6) continue; kind = rnd() < 0.84 ? "pine" : "rock"; }
    const rocky = kind === "rock" || kind === "redrock"; if (nn.y < (rocky ? 0.6 : 0.8)) continue;
    r = { oak: 0.55, fir: 0.5, pine: 0.45, cactus: 0.45, shroom: 0.5, rock: 1.0, redrock: 1.15 }[kind] * size; tall = rocky ? 1.3 * size : 5;
    if (!free(x, z, kind === "oak" ? 5.2 : 3.4) || crowd(x, z, rocky ? 1.5 : 2.1)) continue; put(kind, x, z, r, tall, size);
  }

  // the lake shortcut has no bed of its own in the grid, so clear anything that grew across its two ends
  cuts.filter((q) => q.ice).forEach((q) => { for (let i = things.length - 1; i >= 0; i--) { const t = things[i]; let d = 1e9; for (let j = 0; j < q.c.n; j++) d = Math.min(d, Math.hypot(q.c.x[j] - t.x, q.c.z[j] - t.z)); if (d < 6.2 + t.r) { things.splice(i, 1); hash.forEach((h) => { const k = h.indexOf(t); if (k >= 0) h.splice(k, 1); }); } } });

  /* ---- hearts to collect: refill the boost ---- */
  const hearts = []; const heart = (x, z, up) => hearts.push({ x, z, y: height(x, z) + up, off: 0 });
  const row = (s, l, n, gap, up) => { for (let k = 0; k < n; k++) { const i = Math.round(((s + k * gap) % road.len) / road.ds) % road.n; heart(road.x[i] - road.tz[i] * l, road.z[i] + road.tx[i] * l, up ? up(k) : 0.9); } };
  jumps.forEach((j, q) => { if (j.kind !== "whoops") row(j.s + j.up + 3, q % 2 ? 1.6 : -1.6, 3, 4, (k) => [2.7, 3.2, 3][k]); });
  row(70, 3, 3, 4); row(road.len * 0.46, -2.5, 3, 4); row(road.len * 0.9, 2.5, 3, 4);
  cuts.forEach((q) => { for (let k = 0; k < 3; k++) { const i = Math.round(q.c.n * (0.5 + k * 0.1)); const o = { x: q.c.x[i], z: q.c.z[i], off: 0, ice: !!q.ice }; o.y = (q.jump ? q.c.y[i] + 4.2 - k * 0.5 : Math.max(height(o.x, o.z), WATER) + 1); hearts.push(o); } });
  /* glowing dash panels on the road */
  const pads = [[-2, 162, 0], [-8, -161, 0], [-160, -56, 0], [-20, 80, 1]].map((p) => { const i = near(road, p[0], p[1]); return { i, s: i * road.ds, x: road.x[i] - road.tz[i] * p[2], z: road.z[i] + road.tx[i] * p[2], rot: Math.atan2(road.tx[i], road.tz[i]) }; });

  return { road, cuts, jumps, things, hearts, pads, H, edge, lat: latA, along: sA, cutE, bio, height, normal, surface, locate, around, near: (x, z) => near(road, x, z), lakeD, gorge, isWood, cellAt, jumpH, biome, len: road.len, canyon };
}

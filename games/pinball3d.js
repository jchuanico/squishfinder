/* Squish Pinball in 3D. pinball.js still runs the whole game (physics, rules, sound, input); this file only draws it.
   If anything here fails (no WebGL2, engine blocked), pinball.js keeps its flat 2D table.
   Table space 600 x 1000 maps to world units / 100: X right, Z toward the player, Y up. */
import { THREE, Studio, LITE, setLite, M, makeEnv, canvasTex, glowDecal, glowSprite, glowTex, rbox, extrude, heartShape, starShape, wire, Sparks, hot, clamp, lerp, rnd, seeded, mergeGeometries } from "studio";
import { getLook, plushMesh, setMood } from "plush";

const P = window.__pin, V3 = THREE.Vector3;
const X = (x) => (x - 300) / 100, Z = (y) => (y - 500) / 100, v = (x, y, h) => new V3(X(x), h || 0, Z(y));
const PINK = "#ff5fa2", GOLD = "#ffc648", MINT = "#5cffd6", LILAC = "#b79bff", SKY = "#6fc8ff";

export async function init() {
  const host = document.getElementById("stage"), flat = document.getElementById("game");
  const canvas = document.createElement("canvas"); canvas.className = "gl"; canvas.setAttribute("aria-hidden", "true");
  const st = new Studio(canvas, { aoRadius: 0.3, aoPower: 1.25, bloom: 0.3, threshold: 1.25, exposure: 0.86, saturation: 1.2, contrast: 1.1, vignette: 0.4 });
  const scene = new THREE.Scene(); scene.background = canvasTex(8, 256, (c) => { const g = c.createLinearGradient(0, 0, 0, 256); ["#0a0430", "#1c0a5c", "#3a1488", "#5a1f8c", "#1d0a4a"].forEach((k, i) => g.addColorStop(i / 4, k)); c.fillStyle = g; c.fillRect(0, 0, 8, 256); });
  scene.environment = makeEnv(st.renderer, { top: "#8f86ff", mid: "#5a3fb8", low: "#1a0f3d", power: 0.6 });
  const cam = new THREE.PerspectiveCamera(27, 0.6, 1, 60);

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight("#cfc4ff", "#3a1d66", LITE ? 0.7 : 0.28));
  const key = new THREE.DirectionalLight("#fff1e2", LITE ? 1.5 : 1.55); key.position.set(-3.2, 9, 1.5); key.target.position.set(0, 0, 0); key.castShadow = true;
  key.shadow.mapSize.set(LITE ? 1024 : 2048, LITE ? 1024 : 2048); Object.assign(key.shadow.camera, { left: -5.6, right: 5.6, top: 5.6, bottom: -5.6, near: 1, far: 20 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 3; scene.add(key, key.target);
  const pl = (c, k, x, y, z, d) => { const l = new THREE.PointLight(c, k, d || 7, 1.7); l.position.set(x, y, z); scene.add(l); return l; };
  pl("#ff4fa6", 3.2, -2.4, 1.3, -2.6); pl("#3fc8ff", 3, 2.3, 1.3, 0.6); pl("#ffa64c", 1.6, 0, 1.6, 4.4, 6);
  const pop = pl("#ffffff", 0, 0, 1, 0, 5);

  /* ---------- playfield art ---------- */
  const K = LITE ? 1.7 : 2.6, art = canvasTex(Math.round(600 * K), Math.round(1010 * K), (c) => { c.scale(K, K); paintField(c); });
  const field = new THREE.Mesh(new THREE.PlaneGeometry(6, 10.1), LITE ? new THREE.MeshStandardMaterial({ map: art, roughness: 0.35, envMapIntensity: 0.5 }) : new THREE.MeshPhysicalMaterial({ map: art, color: "#ddd6ee", roughness: 0.6, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.4 }));
  field.rotation.x = -Math.PI / 2; field.position.set(0, 0, 0.05); field.receiveShadow = true; scene.add(field);

  const mats = { chrome: M.chrome("#f3f0ff"), chromeD: M.chrome("#a99fd6", { roughness: 0.25 }), gold: M.chrome("#ffd27a", { roughness: 0.2 }), pink: M.lacquer("#ff4f96"), white: M.lacquer("#e9d8ea"), lilac: M.lacquer("#7a54e0"), deep: M.lacquer("#3a1f86"), rubber: M.rubber("#ff6fae"), rubberW: M.rubber("#e8d3e2"), wall: LITE ? M.lacquer("#9a7bf0") : new THREE.MeshPhysicalMaterial({ color: "#8f6cf0", roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, emissive: "#2a1290", emissiveIntensity: 0.3 }) };
  const add = (g, m, x, y, z, sh) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); o.userData.still = true; if (sh !== 0) { o.castShadow = true; o.receiveShadow = true; } scene.add(o); return o; };

  /* neon that carries a moving pulse of light */
  const pulses = [];
  function pulseMat(a, b, k, reps) {
    const m = new THREE.ShaderMaterial({ uniforms: { a: { value: new THREE.Color(a) }, b: { value: new THREE.Color(b) }, k: { value: k }, t: { value: 0 }, f: { value: 0 }, n: { value: reps || 2 } },
      vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec2 u; uniform vec3 a, b; uniform float k, t, f, n; void main(){ float p = pow(0.5 + 0.5 * sin((u.x * n - t) * 6.2832), 10.0); vec3 c = mix(a, b, u.x); c = mix(c, c * c, 0.6); gl_FragColor = vec4(c * (k * (0.9 + p * 1.9) + f * 5.0) + vec3(p * k * 0.12 + f * 0.6), 1.0); }" });
    pulses.push(m); return m;
  }
  /* flat ribbon of light on the playfield beside a neon tube */
  const lineTex = canvasTex(4, 64, (c) => { const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 4, 64); });
  function ribbon(pts, w, hOf, mat, order) {
    const pos = [], uv = [], ix = []; let L = 0; const D = [0]; for (let i = 1; i < pts.length; i++) D.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d * w / 2, ny = dx / d * w / 2, h = hOf(i); pos.push(X(p[0] + nx), h, Z(p[1] + ny), X(p[0] - nx), h, Z(p[1] - ny)); uv.push(D[i] / L, 0, D[i] / L, 1); if (i) { const k = i * 2; ix.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.renderOrder = order || 1; scene.add(m); return m;
  }
  const spill = (c, k) => new THREE.MeshBasicMaterial({ map: lineTex, color: hot(c, k).clone(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });

  /* ---------- rails: lacquered wall, chrome bar on top, neon at the foot ---------- */
  function wallGeo(pts, w, h) { // a wall of even thickness along a polyline
    const L = [], R = []; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; L.push([p[0] - dy / d * w / 2, p[1] + dx / d * w / 2]); R.push([p[0] + dy / d * w / 2, p[1] - dx / d * w / 2]); });
    const sh = new THREE.Shape(); L.concat(R.reverse()).forEach((q, i) => (i ? sh.lineTo(X(q[0]), -Z(q[1])) : sh.moveTo(X(q[0]), -Z(q[1])))); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 }); g.rotateX(-Math.PI / 2); return g;
  }
  P.rails.forEach((r, i) => {
    const outer = i === 0, h = outer ? 0.34 : 0.22, col = outer ? [PINK, SKY] : [LILAC, MINT];
    add(wallGeo(r.p, outer ? 9 : 7, h), mats.wall);
    add(wire(r.p.map((p) => v(p[0], p[1], h + 0.03)), 0.036, Math.max(12, r.p.length * 3), 10), mats.chrome);
    const cx = 300, inn = r.p.map((p) => { if (!outer) return p; const a = Math.atan2(p[1] - 300, p[0] - 301); return p[1] < 300 ? [301 + Math.cos(a) * 281, 300 + Math.sin(a) * 281] : [p[0] + (p[0] < cx ? 8 : -8), p[1]]; });
    if (outer) { add(wire(inn.map((p) => v(p[0], p[1], 0.07)), 0.02, 160, 6), pulseMat(col[0], col[1], 1.5, 3), 0, 0, 0, 0); ribbon(inn, 58, () => 0.006, spill("#9a3dff", 0.26)); }
    else [-7, 7].forEach((o) => { const q = r.p.map((p, k) => { const a = r.p[Math.max(0, k - 1)], b = r.p[Math.min(r.p.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; return [p[0] - dy / d * o, p[1] + dx / d * o]; }); add(wire(q.map((p) => v(p[0], p[1], 0.05)), 0.013, 40, 6), pulseMat(col[0], col[1], 1.2, 1), 0, 0, 0, 0); if (o > 0) ribbon(r.p, 60, () => 0.007, spill("#6a3dff", 0.24)); });
  });
  P.segs.forEach((s) => { if (s.kind !== "gate" && s.kind !== "deflect") return; add(wire([v(s.ax, s.ay, 0.16), v(s.bx, s.by, 0.16)], 0.028, 4, 10), mats.gold); add(wire([v(s.ax, s.ay, 0.06), v(s.bx, s.by, 0.06)], 0.016, 4, 8), mats.gold); [[s.ax, s.ay], [s.bx, s.by]].forEach((q) => post(q[0], q[1], 0.24, mats.gold)); });
  function post(x, y, h, cap) { add(new THREE.CylinderGeometry(0.035, 0.045, h, 14), mats.chrome, X(x), h / 2, Z(y)); add(new THREE.SphereGeometry(0.052, 14, 10), cap || mats.pink, X(x), h, Z(y)); }

  /* corner plastics outside the arch, with bulbs */
  const bulbs = [], bulbG = new THREE.SphereGeometry(0.045, 12, 8);
  [0, 1].forEach((side) => {
    const s = new THREE.Shape(); for (let i = 0; i <= 26; i++) { const a = side ? -Math.PI / 2 * (i / 26) : -Math.PI + Math.PI / 2 * (i / 26), x = 301 + Math.cos(a) * 296, y = 300 + Math.sin(a) * 296; if (i) s.lineTo(X(x), -Z(y)); else s.moveTo(X(x), -Z(y)); }
    if (side) { s.lineTo(X(301), -Z(-14)); s.lineTo(X(606), -Z(-14)); s.lineTo(X(606), -Z(300)); } else { s.lineTo(X(301), -Z(-14)); s.lineTo(X(-6), -Z(-14)); s.lineTo(X(-6), -Z(300)); }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 2 }); g.rotateX(-Math.PI / 2); add(g, mats.deep);
    for (let i = 1; i < 9; i++) { const a = side ? -Math.PI / 2 * (i / 9.5) : -Math.PI + Math.PI / 2 * (i / 9.5), x = 301 + Math.cos(a) * 318, y = 300 + Math.sin(a) * 318; if (y < -6) continue; const m = add(bulbG, M.neon(i % 2 ? GOLD : PINK, 2), X(clamp(x, 6, 594)), 0.35, Z(y), 0); bulbs.push(m); }
  });
  /* cabinet: side rails, lockdown bar, back panel with a moonlit sky */
  [-1, 1].forEach((k) => { const g = rbox(0.2, 0.62, 10.6, 0.07); add(g, mats.pink, k * 3.09, 0.18, 0.05); add(wire([new V3(k * 3.09, 0.5, -5.2), new V3(k * 3.09, 0.5, 5.3)], 0.04, 4, 10), mats.chrome); });
  const apron = new THREE.Shape(); [[50, 1012], [50, 918], [172, 984], [388, 984], [510, 918], [547, 918], [547, 1012]].forEach((q, i) => (i ? apron.lineTo(X(q[0]), -Z(q[1])) : apron.moveTo(X(q[0]), -Z(q[1])))); apron.closePath();
  { const s = new THREE.Shape(); [[14, 1030], [14, 962], [52, 962], [170, 966], [390, 966], [508, 962], [546, 962], [546, 1030]].forEach((q, i) => (i ? s.lineTo(X(q[0]), -Z(q[1])) : s.moveTo(X(q[0]), -Z(q[1])))); s.closePath(); const g = extrude(s, 0.05, 0.02); g.rotateX(-Math.PI / 2); add(g, mats.lilac, 0, 0.36, 0); add(wire([v(20, 963, 0.43), v(540, 963, 0.43)], 0.022, 4, 8), pulseMat(PINK, GOLD, 1.8, 3), 0, 0, 0, 0); }
  const sky = canvasTex(1024, 384, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#160a45"); g.addColorStop(0.5, "#4a1f98"); g.addColorStop(0.85, "#c04fa8"); g.addColorStop(1, "#ff9d8a"); c.fillStyle = g; c.fillRect(0, 0, w, h); const r = seeded(5);
    for (let i = 0; i < 160; i++) { c.globalAlpha = 0.3 + r() * 0.7; c.fillStyle = "#fff"; c.beginPath(); c.arc(r() * w, r() * h * 0.7, 0.6 + r() * 1.8, 0, 7); c.fill(); } c.globalAlpha = 1;
    [[0.75, "rgba(255,170,220,.28)", 40], [0.88, "rgba(255,220,235,.45)", 52]].forEach((q) => { c.fillStyle = q[1]; for (let i = 0; i < 26; i++) { c.beginPath(); c.arc(i * 42 + r() * 20, h * q[0] + r() * 26 + 24, q[2] * (0.6 + r() * 0.6), 0, 7); c.fill(); } });
    const f = c.createLinearGradient(0, h * 0.62, 0, h * 0.97); f.addColorStop(0, "rgba(0,0,0,0)"); f.addColorStop(1, "#000"); c.globalCompositeOperation = "destination-out"; c.fillStyle = f; c.fillRect(0, h * 0.62, w, h * 0.38); // melts into the night beside the table
  });
  add(new THREE.PlaneGeometry(10, 4.4), new THREE.MeshBasicMaterial({ map: sky, color: "#9c8cc0", transparent: true, depthWrite: false }), 0, 1.35, -5.24, 0).renderOrder = -2;
  const moon = new THREE.Group(); { const s = new THREE.Shape(); s.absarc(0, 0, 0.42, 0.6, 5.3, false); s.absarc(0.2, 0.05, 0.36, 4.75, 1.15, true); moon.add(new THREE.Mesh(extrude(s, 0.06, 0.03, 3), new THREE.MeshStandardMaterial({ color: "#ffe7a3", emissive: "#ffc95e", emissiveIntensity: 1.1, roughness: 0.5 }))); { const q = glowSprite("#ffcf70", 2.2, 0.4); q.material.depthTest = false; q.renderOrder = -1; moon.add(q); } moon.position.set(1.7, 1.5, -5.0); moon.scale.setScalar(1.25); scene.add(moon); }
  const cloudM = new THREE.MeshStandardMaterial({ color: "#fff3fb", roughness: 0.95, emissive: "#6a3fc0", emissiveIntensity: 0.22 });
  function cloud(x, y, z, s, flat2) { const g = new THREE.Group(); [[0, 0, 0, 1], [-0.95, -0.14, 0.05, 0.72], [0.95, -0.12, 0, 0.75], [0.42, 0.42, -0.05, 0.7], [-0.42, 0.34, 0.03, 0.62]].forEach((p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(p[3], 20, 14), cloudM); m.position.set(p[0], p[1], p[2]); m.castShadow = true; m.receiveShadow = true; g.add(m); }); g.scale.set(s, s * (flat2 || 0.8), s); g.position.set(x, y, z); scene.add(g); return g; }
  const clouds = [cloud(-2.3, 0.62, -4.95, 0.36), cloud(-0.9, 0.95, -5.05, 0.24), cloud(0.75, 0.75, -5.05, 0.3), cloud(2.75, 0.55, -4.8, 0.28)];

  /* ---------- top lanes ---------- */
  P.POSTS.forEach((x) => { const g = rbox(0.15, 0.2, 0.62, 0.07); add(g, mats.white, X(x), 0.12, Z(134)); add(rbox(0.17, 0.05, 0.64, 0.024), mats.rubber, X(x), 0.12, Z(134)); add(rbox(0.05, 0.02, 0.46, 0.009), M.neon(PINK, 1.2), X(x), 0.228, Z(134), 0); });

  /* ---------- inserts: lit plastic lenses set into the playfield ---------- */
  const lamps = [];
  const lensTex = (label, fs) => canvasTex(128, 128, (c) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 24; i++) { c.fillStyle = i % 2 ? "rgba(0,0,0,.10)" : "rgba(255,255,255,.2)"; c.beginPath(); c.moveTo(64, 64); c.arc(64, 64, 92, i * Math.PI / 12, (i + 1) * Math.PI / 12); c.fill(); }
    const g = c.createRadialGradient(64, 64, 10, 64, 64, 66); g.addColorStop(0, "rgba(255,255,255,.85)"); g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.35)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    if (label) { c.font = "800 " + (fs || 74) + "px 'Baloo 2', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#2b0f4a"; c.fillText(label, 64, 70); }
  });
  const plain = lensTex(""); plain.keep = true;
  function lamp(geo, x, y, color, o) {
    o = o || {}; const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: o.label ? lensTex(o.label, o.fs) : plain, color: "#000", polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.rotation.x = -Math.PI / 2; if (o.rot) m.rotation.z = -o.rot; m.position.set(X(x), 0.006, Z(y)); scene.add(m);
    const halo = glowDecal(color, (o.r || 0.13) * 5.5, 0); halo.position.set(X(x), 0.012, Z(y)); scene.add(halo);
    const L = { m, halo, base: new THREE.Color(color), col: new THREE.Color(color), v: 0, on: 0, set(on, c) { this.on = on === true ? 1 : on || 0; if (c) this.col.set(c); } }; lamps.push(L); return L;
  }
  const disc = (r) => new THREE.CircleGeometry(r, 36), rim = (x, y, r) => { const t = add(new THREE.TorusGeometry(r, 0.011, 8, 40), mats.chrome, X(x), 0.008, Z(y), 0); t.rotation.x = Math.PI / 2; };
  const round = (x, y, r, col, label, fs) => { rim(x, y, r + 0.008); return lamp(disc(r), x, y, col, { label, fs, r }); };
  const arrowG = (() => { const s = new THREE.Shape(); [[0, 0.21], [0.16, -0.03], [0.065, -0.01], [0.065, -0.18], [-0.065, -0.18], [-0.065, -0.01], [-0.16, -0.03]].forEach((q, i) => (i ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1]))); s.closePath(); const g = new THREE.ShapeGeometry(s), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 2.2 + 0.5, p.getY(i) * 2.2 + 0.5); return g; })();
  const arrow = (x, y, rot, col) => { const b = new THREE.Mesh(arrowG, new THREE.MeshBasicMaterial({ color: "#f3eaff", polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); b.rotation.x = -Math.PI / 2; b.rotation.z = -rot; b.scale.setScalar(1.16); b.position.set(X(x), 0.004, Z(y)); b.material.color.multiplyScalar(0.55); scene.add(b); return lamp(arrowG, x, y, col, { rot, r: 0.15 }); };
  const heartG = (() => { const g = new THREE.ShapeGeometry(heartShape(0.075)), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 6 + 0.5, p.getY(i) * 6 + 0.5); return g; })();
  const I = P.INS, L = {
    hug: I.hug.map((q) => round(q.x, q.y, 0.16, PINK, q.t, 88)), mult: I.mult.map((q) => round(q.x, q.y, 0.135, GOLD, q.t, 62)), lock: I.lock.map((q) => round(q.x, q.y, 0.08, LILAC)), eb: round(I.eb.x, I.eb.y, 0.125, GOLD, "EB", 58), kick: round(I.kick.x, I.kick.y, 0.12, MINT), again: round(I.again.x, I.again.y, 0.12, MINT),
    jack: arrow(I.jack.x, I.jack.y + 6, 0, GOLD), orbL: arrow(I.orbL.x, I.orbL.y, 0, PINK), orbR: arrow(I.orbR.x, I.orbR.y, 0, PINK), drop: arrow(I.drop.x, I.drop.y, Math.PI / 2, LILAC),
    dots: I.hugDots.map((dx) => lamp(heartG, P.heart.x + dx, P.heart.y + 27, PINK, { r: 0.06 })), ramp: P.RAMPS.map((r) => { const m = r.pts[0], n = r.pts[3]; return arrow(m[0], m[1] + 26, Math.atan2(n[1] - m[1], n[0] - m[0]) + Math.PI / 2, r.cols[0]); }),
    lane: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const s = new THREE.Shape(); [[-0.13, -0.05], [0, 0.05], [0.13, -0.05], [0.13, 0], [0, 0.1], [-0.13, 0]].forEach((q, k) => (k ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1]))); s.closePath(); return lamp(new THREE.ShapeGeometry(s), 569, 900 - i * 34, i > 5 ? GOLD : MINT, { r: 0.06 }); })
  };

  /* ---------- bumpers: marshmallow caps ---------- */
  const BC = [["#ff8cbc", "#ff2f7d"], ["#b79bff", "#7a4dff"], ["#7ff0d0", "#12c99a"]];
  const face = (cols, happy) => canvasTex(512, 512, (c) => {
    const g = c.createRadialGradient(230, 190, 20, 256, 256, 256); g.addColorStop(0, "#fff4f8"); g.addColorStop(0.34, "#ffe6f0"); g.addColorStop(0.66, cols[0]); g.addColorStop(1, cols[1]); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    c.fillStyle = "#2f2140"; [196, 316].forEach((x) => { if (happy) { c.strokeStyle = "#2f2140"; c.lineWidth = 13; c.lineCap = "round"; c.beginPath(); c.arc(x, 262, 20, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); } else { c.beginPath(); c.ellipse(x, 252, 19, 23, 0, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(x + 7, 243, 7, 0, 7); c.fill(); c.fillStyle = "#2f2140"; } });
    c.strokeStyle = "#2f2140"; c.lineWidth = 11; c.lineCap = "round"; if (happy) { c.beginPath(); c.arc(256, 276, 24, 0, Math.PI); c.closePath(); c.fillStyle = "#ff5c97"; c.fill(); c.stroke(); } else { c.beginPath(); c.arc(256, 272, 18, 0.25, Math.PI - 0.25); c.stroke(); }
    c.fillStyle = "rgba(255,95,150,.55)"; [160, 352].forEach((x) => { c.beginPath(); c.ellipse(x, 292, 25, 16, 0, 0, 7); c.fill(); });
  });
  const capG = new THREE.SphereGeometry(0.33, 40, 24); capG.scale(1, 1, 0.62); { const p = capG.attributes.position, uv = capG.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.66 + 0.5, p.getY(i) / 0.66 + 0.5); }
  const bumps = P.bumpers.map((b, i) => {
    const g = new THREE.Group(), cols = BC[i], t = [face(cols, false), face(cols, true)]; g.position.set(X(b.x), 0, Z(b.y));
    const mk = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    mk(new THREE.CylinderGeometry(0.33, 0.36, 0.05, 40), mats.white, 0.025); const body = mk(new THREE.CylinderGeometry(0.2, 0.25, 0.3, 32), new THREE.MeshStandardMaterial({ color: cols[1], emissive: cols[1], emissiveIntensity: 0.4, roughness: 0.3 }), 0.2);
    const ring = mk(new THREE.TorusGeometry(0.3, 0.022, 10, 48), M.neon(cols[0], 1.6), 0.1); ring.rotation.x = Math.PI / 2; ring.castShadow = false; const skirt = mk(new THREE.TorusGeometry(0.31, 0.03, 10, 48), mats.chrome, 0.3); skirt.rotation.x = Math.PI / 2;
    const cap = mk(capG, LITE ? new THREE.MeshStandardMaterial({ map: t[0], roughness: 0.35, emissive: "#ffffff", emissiveMap: t[0], emissiveIntensity: 0.12 }) : new THREE.MeshPhysicalMaterial({ map: t[0], roughness: 0.4, clearcoat: 0.9, clearcoatRoughness: 0.12, emissive: "#ffffff", emissiveMap: t[0], emissiveIntensity: 0.12 }), 0.42); cap.rotation.x = -1.02;
    const halo = glowDecal(cols[1], 2, 0.5); halo.position.y = 0.01; g.add(halo); scene.add(g); return { b, g, body, ring, cap, halo, t, k: 0, was: 0, base: hot(cols[0], 1).clone(), hb: new THREE.Color(cols[1]) };
  });

  /* ---------- slingshots ---------- */
  const slings = [[P.SL, P.slingL], [P.SR, P.slingR]].map((q, side) => {
    const t = q[0], s = q[1], cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cy = (t[0][1] + t[1][1] + t[2][1]) / 3, sh = new THREE.Shape(); t.forEach((p, i) => { const x = X(cx + (p[0] - cx) * 1.02), y = -Z(cy + (p[1] - cy) * 1.02); if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }); sh.closePath();
    const pg = extrude(sh, 0.025, 0.03, 3); pg.rotateX(-Math.PI / 2); const plastic = add(pg, LITE ? M.lacquer("#ff6fb0") : new THREE.MeshPhysicalMaterial({ color: "#ff5fa8", roughness: 0.15, clearcoat: 1, emissive: "#ff2f86", emissiveIntensity: 0.35, transparent: true, opacity: 0.9 }), 0, 0.29, 0);
    t.forEach((p) => post(p[0], p[1], 0.38, mats.white)); const band = wire([v(t[0][0], t[0][1], 0.15), v(t[1][0], t[1][1], 0.15), v(t[2][0], t[2][1], 0.15)], 0.032, 16, 8); add(band, mats.rubberW);
    const star = add(extrude(starShape(0.13, 0.06, 5), 0.02, 0.012), M.neon(GOLD, 1.3), X(cx), 0.36, Z(cy + 4), 0); star.rotation.x = -Math.PI / 2;
    const nx = s.side ? -0.9 : 0.9, mid = [(s.ax + s.bx) / 2 + nx * 9, (s.ay + s.by) / 2 - 4], rest = add(wire([v(s.ax, s.ay, 0.15), v(s.bx, s.by, 0.15)], 0.042, 6, 10), mats.rubber), kick = add(wire([v(s.ax, s.ay, 0.15), v(mid[0], mid[1], 0.15), v(s.bx, s.by, 0.15)], 0.046, 10, 10), M.neon("#ffd0e6", 2.4)); kick.visible = false;
    const halo = glowDecal("#ff3f92", 2.4, 0.25); halo.position.set(X(cx), 0.011, Z(cy)); scene.add(halo); return { s, plastic, star, rest, kick, halo, k: 0, side };
  });

  /* ---------- star drop targets, spinner, saucer, heart ---------- */
  const dropG = rbox(0.11, 0.32, 0.35, 0.045), starTop = extrude(starShape(0.1, 0.045, 5), 0.015, 0.01);
  const drops = P.drops.map((d) => { const g = new THREE.Group(), m = new THREE.Mesh(dropG, LITE ? M.lacquer("#ffc23d") : new THREE.MeshPhysicalMaterial({ color: "#ffb92e", roughness: 0.25, clearcoat: 1, emissive: "#ff8a00", emissiveIntensity: 0.35 })); m.castShadow = m.receiveShadow = true; g.add(m); const s = new THREE.Mesh(starTop, M.neon("#fff6d0", 1.8)); s.rotation.y = -Math.PI / 2; s.position.set(-0.058, 0.02, 0); g.add(s); g.position.set(X(d.ax), 0.16, Z((d.ay + d.by) / 2)); scene.add(g); const slot = add(new THREE.BoxGeometry(0.16, 0.01, 0.4), new THREE.MeshBasicMaterial({ color: "#07031a" }), X(d.ax), 0.004, g.position.z, 0); slot.renderOrder = 1; return { d, g, y: 0.16 }; });
  const spinTex = canvasTex(256, 160, (c) => { const g = c.createLinearGradient(0, 0, 256, 160); g.addColorStop(0, "#ff6fb0"); g.addColorStop(0.5, "#ffd166"); g.addColorStop(1, "#5cffd6"); c.fillStyle = g; c.fillRect(0, 0, 256, 160); c.fillStyle = "#fff"; c.translate(128, 80); c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 26 : 60; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); });
  const spin = add(new THREE.BoxGeometry(0.4, 0.26, 0.018), new THREE.MeshStandardMaterial({ map: spinTex, emissiveMap: spinTex, emissive: "#fff", emissiveIntensity: 0.35, roughness: 0.3 }), X(P.spinner.x), 0.2, Z(P.spinner.y));
  add(wire([v(15, P.spinner.y, 0.2), v(59, P.spinner.y, 0.2)], 0.014, 4, 8), mats.chrome);
  const S = P.saucer; { const hole = add(new THREE.CircleGeometry(0.2, 36), new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, "#02000a"); g.addColorStop(0.75, "#160a3a"); g.addColorStop(1, "#6a45d8"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }), polygonOffset: true, polygonOffsetFactor: -3 }), X(S.x), 0.007, Z(S.y), 0); hole.rotation.x = -Math.PI / 2; const r = add(new THREE.TorusGeometry(0.215, 0.028, 12, 48), mats.chrome, X(S.x), 0.02, Z(S.y)); r.rotation.x = Math.PI / 2; }
  const sHalo = glowDecal(LILAC, 1.5, 0.3); sHalo.position.set(X(S.x), 0.014, Z(S.y)); scene.add(sHalo);
  const nap = cloud(X(S.x) - 0.02, 0.3, Z(S.y) - 0.42, 0.21, 0.92); { const f = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(256, 128, (c) => { c.strokeStyle = "#4a3370"; c.lineWidth = 9; c.lineCap = "round"; [80, 176].forEach((x) => { c.beginPath(); c.arc(x, 50, 17, 0.25, Math.PI - 0.25); c.stroke(); }); c.beginPath(); c.arc(128, 70, 10, 0.2, Math.PI - 0.2); c.stroke(); c.fillStyle = "rgba(255,110,165,.6)"; [48, 208].forEach((x) => { c.beginPath(); c.ellipse(x, 78, 18, 11, 0, 0, 7); c.fill(); }); }) })); f.position.set(0, 0.3, 0.98); f.rotation.x = -0.5; nap.add(f); }
  const heartM = LITE ? new THREE.MeshStandardMaterial({ color: "#ff2f72", roughness: 0.25, emissive: "#ff1f66", emissiveIntensity: 0.5 }) : new THREE.MeshPhysicalMaterial({ color: "#ff2f72", roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.04, emissive: "#ff1050", emissiveIntensity: 0.45 });
  const heart = add((() => { const g = extrude(heartShape(0.17), 0.05, 0.055, 6); g.translate(0, 0, -0.025); return g; })(), heartM, X(P.heart.x), 0.34, Z(P.heart.y)); heart.rotation.x = -0.7; add(new THREE.CylinderGeometry(0.14, 0.17, 0.08, 32), mats.chrome, X(P.heart.x), 0.04, Z(P.heart.y)); add(new THREE.CylinderGeometry(0.04, 0.05, 0.2, 14), mats.chrome, X(P.heart.x), 0.14, Z(P.heart.y));
  const hHalo = glowDecal("#ff2f72", 1.7, 0.5); hHalo.position.set(X(P.heart.x), 0.013, Z(P.heart.y)); scene.add(hHalo);

  /* ---------- wire ramps, raised over the table ---------- */
  const ss = (a, b, t) => { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rampH = (r, s) => { const u = s / r.len; return (r.i ? 0.98 : 0.6) * ss(0, r.i ? 0.2 : 0.24, u) * (1 - 0.72 * ss(0.72, 1, u)) + 0.02; };
  const ramps = P.RAMPS.map((r) => {
    const hs = r.L.map((s) => rampH(r, s)), A = r.railA.map((p, i) => v(p[0], p[1], hs[i] + 0.15)), B = r.railB.map((p, i) => v(p[0], p[1], hs[i] + 0.15)), C = r.pts.map((p, i) => v(p[0], p[1], hs[i])), tint = r.i ? "#d9ccff" : "#ffd9e6", cm = M.chrome(tint, { roughness: 0.12 });
    [A, B].forEach((q) => add(wire(q, 0.021, q.length, 7), cm)); const nm = pulseMat(r.cols[0], r.cols[1], 1.25, 5); add(wire(C, 0.015, C.length, 6), nm, 0, 0, 0, 0);
    const ribs = []; for (let d = 26; d < r.len - 6; d += 30) { let k = 0; while (k < r.L.length - 1 && r.L[k] < d) k++; const a = A[k], b = B[k], m = a.clone().add(b).multiplyScalar(0.5), pts = []; for (let j = 0; j <= 8; j++) { const t = j / 8 * Math.PI, w = Math.cos(t), u = Math.sin(t); pts.push(new V3(m.x + (a.x - m.x) * w, m.y - 0.17 * u, m.z + (a.z - m.z) * w)); } ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.009, 5).toNonIndexed()); }
    add(mergeGeometries(ribs, false), cm); for (let d = 90; d < r.len - 60; d += 165) { let k = 0; while (r.L[k] < d) k++; if (hs[k] > 0.3) add(new THREE.CylinderGeometry(0.018, 0.024, hs[k], 10), mats.chromeD, C[k].x, hs[k] / 2, C[k].z); }
    const plate = ribbon(r.pts.slice(0, 14), 30, (i) => hs[i] + 0.004, new THREE.MeshStandardMaterial({ color: r.cols[0], transparent: true, opacity: 0.55, roughness: 0.15, emissive: r.cols[0], emissiveIntensity: 0.35, side: THREE.DoubleSide, depthWrite: false }), 2); plate.receiveShadow = true;
    return { r, nm };
  });

  /* ---------- flippers, plunger ---------- */
  const flips = P.flips.map((f) => {
    const len = f.len / 100, a = f.rp / 100, b = f.rt / 100; const shp = (o) => { const s = new THREE.Shape(), k = Math.asin((a - b) / len); s.absarc(0, 0, a + o, Math.PI / 2 - k, Math.PI * 1.5 + k, false); s.absarc(len, 0, b + o, -Math.PI / 2 + k, Math.PI / 2 - k, false); s.closePath(); return s; };
    const g = new THREE.Group(), g1 = extrude(shp(-0.012), 0.16, 0.02, 3), g2 = extrude(shp(0.012), 0.06, 0.012, 2); [g1, g2].forEach((q) => q.rotateX(-Math.PI / 2)); const m1 = new THREE.Mesh(g1, mats.white), m2 = new THREE.Mesh(g2, mats.rubber); m1.position.y = 0.05; m2.position.y = 0.11; const h = new THREE.Mesh(extrude(heartShape(0.075), 0.02, 0.012), M.neon(PINK, 1.5)); h.rotation.x = -Math.PI / 2; h.position.y = 0.235; h.rotation.z = f.dir > 0 ? 0 : 0;
    [m1, m2].forEach((m) => { m.castShadow = m.receiveShadow = true; }); g.add(m1, m2, h); g.position.set(X(f.px), 0, Z(f.py)); scene.add(g); return { f, g, h };
  });
  const plun = new THREE.Group(); { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.1, 28), mats.pink); k.rotation.x = Math.PI / 2; const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 14), mats.chrome); rod.rotation.x = Math.PI / 2; rod.position.z = 0.5; plun.add(k, rod); [k, rod].forEach((m) => { m.castShadow = true; }); plun.position.set(X(P.PLX), 0.17, Z(P.PLY)); scene.add(plun); }
  const coil = (() => { const pts = []; for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 14; pts.push(new V3(Math.cos(a) * 0.1, Math.sin(a) * 0.1, i / 90)); } return add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, 0.016, 6), mats.chrome, X(P.PLX), 0.17, Z(P.PLY) + 0.05); })();

  /* ---------- plush friends riding on the table ---------- */
  const SQ = window.SQUISHES, by = {}; SQ.forEach((s) => { by[s.id] = s; });
  const pals = []; const place = async (id, x, y, z, s, ry) => { const Lk = await getLook(by[id] || SQ[0], ["open", "happy"]), g = plushMesh(Lk, { fur: true, own: true }); g.scale.setScalar(s); g.position.set(x, y + g.userData.h * s * 0.44, z); g.rotation.set(-0.5, ry || 0, 0); scene.add(g); pals.push({ g, y: g.position.y, hop: 0, ph: Math.random() * 6 }); };
  await Promise.all([place("lola", -2.42, 0.34, -4.42, 0.82, 0.35), place("sunny", 2.45, 0.34, -4.45, 0.74, -0.35)]);

  /* ---------- balls ---------- */
  const ballV = new Map(), spare = [], tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), faceQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0, 0)), ax = new V3();
  const looks = {}; const want = (s) => { if (looks[s.id] === undefined) { looks[s.id] = null; getLook(s, ["open", "happy"]).then((l) => { looks[s.id] = l; }); } return looks[s.id]; };
  SQ.forEach((s, i) => setTimeout(() => want(s), 60 * i));
  const shell = new THREE.SphereGeometry(0.17, 20, 14);
  function viewOf(b) {
    let o = ballV.get(b);
    if (!o) { o = { out: new THREE.Group(), q: faceQ.clone(), h: 0, vh: 0, trail: [], sq: null, mesh: null, glow: glowDecal("#fff", 0.95, 0) }; scene.add(o.out, o.glow); ballV.set(b, o); }
    const lk = want(b.sq); if (o.sq !== b.sq || (lk && !o.real)) { if (o.mesh) { o.out.remove(o.mesh); } o.mesh = new THREE.Group(); const m = lk ? plushMesh(lk, { own: true }) : new THREE.Mesh(shell, M.matte(b.sq.body)); if (lk) m.scale.setScalar(0.375 / Math.max(m.userData.w, m.userData.h)); m.castShadow = true; o.mesh.add(m); o.pl = lk ? m : null; o.real = !!lk; o.out.add(o.mesh); o.sq = b.sq; o.c = new THREE.Color(b.sq.body); o.c.lerp(new THREE.Color("#fff"), 0.25); }
    o.seen = true; return o;
  }
  const sparks = new Sparks(420); scene.add(sparks.mesh); const zz = [0, 1, 2].map((i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(64, 64, (c) => { c.font = "800 54px 'Baloo 2', sans-serif"; c.textAlign = "center"; c.fillStyle = "#fff"; c.fillText("z", 32, 46); }), transparent: true, depthWrite: false })); scene.add(s); return s; });

  /* ---------- camera: fits the whole table, a player's-eye tilt ---------- */
  const base = { pos: new V3(), tgt: new V3(0, 0, 0), shift: 0 }, tv = new V3(); let W = 1, H = 1;
  function fit() {
    const pitch = 1.19, dir = new V3(0, Math.sin(pitch), Math.cos(pitch)); cam.aspect = W / H; let d = 8;
    for (; d < 60; d += 0.05) { cam.position.copy(dir).multiplyScalar(d); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); if (Math.abs(tv.set(3.03, 0.3, 5.15).project(cam).x) <= 0.995 && tv.set(0, 0.4, 5.2).project(cam).y - tv.set(0, 1.0, -5.1).project(cam).y >= -1.99) break; }
    const lo = tv.set(0, 0.3, 5.16).project(cam).y; base.shift = -0.995 - lo; base.d = d; base.dir = dir;
  }
  function aim(t, idle) {
    const sh = P.shake > 0.3 ? P.shake * 0.006 : 0, sway = idle ? 1 : 0; cam.position.copy(base.dir).multiplyScalar(base.d); cam.position.x += Math.sin(t * 0.35) * 0.7 * sway + rnd(-sh, sh); cam.position.y += rnd(-sh, sh); cam.lookAt(rnd(-sh, sh) * 0.4, 0, 0); cam.updateProjectionMatrix(); cam.projectionMatrix.elements[9] -= base.shift; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
  }
  function resize() { const r = flat.getBoundingClientRect(); W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height)); st.size(W, H); fit(); }

  let lastT = performance.now(), T = 0, wasShake = 0; const oc = new THREE.Color();
  function draw(ov) {
    const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; T += dt;
    const gm = P.game || {}, time = P.time, live = P.running, blink = Math.floor(time * 6) % 2 === 0, slow = Math.floor(time * 2.5) % 2 === 0, balls = P.balls(), idle = !live, chase = Math.floor(T * 5);
    /* lamps, same logic as the flat table; an idle table runs a light show */
    const lane = balls.some((b) => b.lane), show = (i) => idle && (chase + i) % 5 === 0;
    L.hug.forEach((l, i) => { const sk = gm.skillLive && gm.skillLane === i && lane; l.set(!!(gm.lanes && gm.lanes[i]) || (sk && blink) || show(i), sk ? GOLD : PINK); }); L.mult.forEach((l, i) => l.set(gm.mult >= i + 2 || show(i))); L.lock.forEach((l, i) => l.set(gm.locks > i || (gm.lockLit && gm.locks === i && blink) || show(i)));
    L.eb.set((gm.ebLit && blink) || show(3)); L.kick.set(!!gm.kickback || show(1)); L.again.set((gm.saveT > 0 && (gm.saveT > 2 || blink)) || gm.extra > 0 || show(2)); L.jack.set((gm.multiball && blink) || show(0)); const cm = gm.comboT > 0;
    L.orbL.set(cm ? blink : slow, cm ? MINT : PINK); L.orbR.set(cm ? blink : !slow, cm ? MINT : PINK); L.drop.set((gm.lockLit !== true && blink && live && !gm.multiball) || show(4)); L.dots.forEach((l, i) => l.set(gm.hugs > i || show(i)));
    L.ramp.forEach((l, i) => { const next = gm.rampT > 0 && gm.rampLast !== i; l.set(next ? blink : (chase + i) % 3 !== 0, next ? MINT : P.RAMPS[i].cols[0]); }); L.lane.forEach((l, i) => l.set(P.plunger.pull > 0 ? P.plunger.pull * 8 > i : lane && live && (chase % 8) === i));
    lamps.forEach((l) => { l.v += (l.on - l.v) * Math.min(1, dt * (l.on > l.v ? 26 : 11)); l.m.material.color.copy(l.col).multiplyScalar(0.3 + l.v * 1.2); l.halo.material.color.copy(l.col).multiplyScalar(l.v * 0.42); l.halo.visible = l.v > 0.02; });
    bulbs.forEach((m, i) => { const on = (chase + i) % 3 === 0 || gm.frenzyT > 0 && blink; m.material.color.copy(m.material.userData.base).multiplyScalar(on ? 3 : 0.7); });
    pulses.forEach((m) => { m.uniforms.t.value = T * (gm.multiball || gm.frenzyT > 0 ? 1.6 : 0.55); m.uniforms.f.value = Math.max(0, m.uniforms.f.value - dt * 3); });
    /* bumpers and friends */
    bumps.forEach((q) => { const f = q.b.flash > 0; if (f && !q.was) { q.k = 1; pop.position.set(q.g.position.x, 0.9, q.g.position.z); pop.color.copy(q.hb); pop.intensity = 16; pals.forEach((p) => { p.hop = Math.max(p.hop, 0.5); }); } q.was = f; q.k = Math.max(0, q.k - dt * 5); const k = q.k, fr = gm.frenzyT > 0 ? 0.5 + 0.5 * Math.sin(T * 14) : 0; q.cap.scale.set(1 + k * 0.16, 1 + k * 0.16, 1 - k * 0.22); q.cap.material.map = q.cap.material.emissiveMap = q.t[f || k > 0.2 ? 1 : 0]; q.cap.material.emissiveIntensity = 0.02 + k * 0.7 + fr * 0.25; q.ring.position.y = 0.12 - k * 0.07; q.ring.material.color.copy(q.base).multiplyScalar(1.05 + k * 6 + fr * 2); q.body.material.emissiveIntensity = 0.35 + k * 4; q.halo.material.color.copy(q.hb).multiplyScalar(0.2 + k * 1.6 + fr * 0.4); });
    slings.forEach((q) => { const f = q.s.flash > 0; if (f && q.k < 0.5) { pop.position.set(q.halo.position.x, 0.9, q.halo.position.z); pop.color.set("#ff5fa2"); pop.intensity = 10; } q.k = f ? 1 : Math.max(0, q.k - dt * 5); q.kick.visible = f; q.rest.visible = !f; if (!LITE) q.plastic.material.emissiveIntensity = 0.3 + q.k * 2; q.star.material.color.copy(q.star.material.userData.base).multiplyScalar(1.2 + q.k * 4); q.halo.material.color.set("#ff3f92").multiplyScalar(0.2 + q.k * 1.4); });
    drops.forEach((q, i) => { q.y += ((q.d.on ? 0.16 : -0.19) - q.y) * Math.min(1, dt * 18); q.g.position.y = q.y; }); spin.rotation.x = P.spinner.ang; spin.material.emissiveIntensity = gm.superSpinT > 0 ? 1.4 + Math.sin(T * 18) * 0.6 : 0.35;
    const hf = P.heart.flash > 0, hb = hf ? 1.25 : 1 + 0.06 * Math.pow(0.5 + 0.5 * Math.sin(T * 5), 4); heart.scale.setScalar(hb); heart.rotation.y = Math.sin(T * 1.3) * 0.28; heartM.color.set(gm.multiball ? "#ffae1a" : "#ff2f72"); heartM.emissive.set(gm.multiball ? "#ff8a00" : "#ff1050"); heartM.emissiveIntensity = hf ? 3 : gm.multiball && blink ? 1.6 : 0.45; hHalo.material.color.set(gm.multiball ? "#ff9a1f" : "#ff2f72").multiplyScalar(hf ? 1.8 : 0.4 + 0.15 * Math.sin(T * 5));
    const wait = gm.lockLit || gm.ebLit || (gm.multiball && gm.jackpots >= 3); sHalo.material.color.set(gm.ebLit ? GOLD : LILAC).multiplyScalar(wait ? 0.9 + 0.6 * Math.sin(time * 8) : 0.22); nap.scale.setScalar(0.21 * (1 + 0.035 * Math.sin(T * 1.6)));
    zz.forEach((s, i) => { const k = (T * 0.35 + i / 3) % 1; s.position.set(nap.position.x + 0.2 + k * 0.3 + Math.sin(k * 9) * 0.04, 0.5 + k * 0.7, nap.position.z - 0.05); s.scale.setScalar(0.1 + k * 0.14); s.material.opacity = Math.sin(k * Math.PI) * 0.9; });
    ramps.forEach((q) => { if (q.r.flash > 0) q.nm.uniforms.f.value = 1; });
    clouds.forEach((c, i) => { c.position.y += Math.sin(T * 0.7 + i * 1.7) * 0.0006; }); moon.rotation.y = Math.sin(T * 0.5) * 0.3;
    pals.forEach((p) => { p.hop = Math.max(0, p.hop - dt * 1.6); const h = Math.abs(Math.sin(T * 9 + p.ph)) * p.hop * 0.4; p.g.position.y = p.y + h + Math.sin(T * 1.8 + p.ph) * 0.012; p.g.rotation.z = Math.sin(T * 1.2 + p.ph) * 0.07; setMood(p.g, p.hop > 0.05 || gm.multiball ? "happy" : "open"); });
    /* flippers + plunger */
    flips.forEach((q) => { const f = q.f; q.g.rotation.y = -Math.atan2(Math.sin(f.ang), f.dir * Math.cos(f.ang)); q.h.rotation.z = -q.g.rotation.y; q.h.material.color.copy(q.h.material.userData.base).multiplyScalar(f.pressed ? 3.5 : 1.3); });
    const pz = P.plunger.pull * 0.34; plun.position.z = Z(P.PLY) + pz + 0.06; coil.position.z = plun.position.z + 0.06; coil.scale.z = Math.max(0.12, 0.42 - pz);
    /* balls */
    sparks.begin(); ballV.forEach((o) => { o.seen = false; });
    balls.forEach((b) => {
      const o = viewOf(b), sp = Math.hypot(b.vx, b.vy); let tH = 0; if (b.ramp) { tH = rampH(b.ramp.r, b.ramp.s); o.h = tH; o.vh = 0; } else if (o.h > 0) { o.vh -= 16 * dt; o.h += o.vh * dt; if (o.h < 0) { o.h = 0; o.vh = Math.abs(o.vh) > 0.8 ? Math.abs(o.vh) * 0.3 : 0; } }
      const sunk = b.held > 0 && Math.hypot(b.x - S.x, b.y - S.y) < 4 ? 0.06 : 0; o.out.position.set(X(b.x), 0.185 + o.h - sunk, Z(b.y));
      if (sp > 30 && !b.held) { ax.set(b.vy, 0, -b.vx).normalize(); tmpQ.setFromAxisAngle(ax, Math.min(sp * 0.012, 13) * dt); o.q.premultiply(tmpQ); } o.q.slerp(faceQ, Math.min(1, dt * (sp < 260 || b.held || b.lane ? 7 : 1.7)));
      const q = Math.min(0.3, b.squash * 0.34); o.out.rotation.y = -b.sqa; o.out.scale.set(1 - q, 1 + q * 0.5, 1 + q * 0.5); o.mesh.quaternion.setFromAxisAngle(ax.set(0, 1, 0), b.sqa).multiply(o.q); if (o.pl) setMood(o.pl, b.happy > 0 ? "happy" : "open");
      o.glow.position.set(X(b.x), 0.016, Z(b.y)); o.glow.material.color.copy(o.c).multiplyScalar(0.16 + Math.min(0.35, sp / 6000));
      o.trail.unshift([X(b.x), 0.17 + o.h, Z(b.y)]); if (o.trail.length > 12) o.trail.pop(); if (sp > 700) o.trail.forEach((p, i) => { if (i) { oc.copy(o.c).multiplyScalar(1.5); sparks.put(p[0], p[1], p[2], 0.36 * (1 - i / 13), oc, 0.2 * (1 - i / 12) * Math.min(1, sp / 1800), 0, 0); } });
    });
    ballV.forEach((o, b) => { if (!o.seen) { scene.remove(o.out, o.glow); ballV.delete(b); } });
    P.parts.forEach((p) => { const a = 1 - p.t / p.life; if (a > 0) sparks.put(X(p.x), 0.3 + Math.sin(Math.min(1, p.t / p.life) * Math.PI) * 0.5, Z(p.y), p.k === "heart" ? 0.2 : p.k === "star" ? 0.18 : 0.13, hot(p.c, 2.1), a, p.k === "heart" ? 2 : p.k === "star" ? 1 : 0, p.rot * (p.k === "heart" ? 0.2 : 1)); }); sparks.end();
    if (P.shake > 7 && wasShake <= 7) { st.shock = 1; st.flash.setRGB(0.25, 0.12, 0.3); pals.forEach((p) => { p.hop = 1.6; }); } wasShake = P.shake; pop.intensity = Math.max(0, pop.intensity - dt * 60);
    st.renderer.toneMappingExposure = gm.tilted ? 0.32 : 0.86; aim(T, idle); st.render([{ scene, cam }], dt);
  }
  const project = (x, y, h) => { tv.set(X(x), h === undefined ? 0.4 : h, Z(y)).project(cam); return { x: (tv.x + 1) * 300, y: (1 - tv.y) * 500 }; };
  /* everything that never moves is baked into one mesh per material: a few dozen draws instead of hundreds */
  [heart, spin, coil].concat(slings.flatMap((q) => [q.plastic, q.star, q.rest, q.kick]), bulbs, scene.children.filter((m) => m.material && m.material.isShaderMaterial === undefined && !m.userData.still)).forEach((m) => { m.userData.still = false; });
  { const by2 = new Map(); scene.children.forEach((m) => { if (!m.isMesh || !m.userData.still || !m.geometry.attributes.uv || !m.geometry.attributes.normal) return; const k2 = m.material.uuid + m.castShadow + m.renderOrder; if (!by2.has(k2)) by2.set(k2, []); by2.get(k2).push(m); });
    by2.forEach((list) => { if (list.length < 2) return; const gs = list.map((m) => { m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); Object.keys(g.attributes).forEach((a) => { if (!["position", "normal", "uv"].includes(a)) g.deleteAttribute(a); }); return g.applyMatrix4(m.matrix); }), one = new THREE.Mesh(mergeGeometries(gs, false), list[0].material); one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow; one.renderOrder = list[0].renderOrder; list.forEach((m) => scene.remove(m)); scene.add(one); }); }
  host.insertBefore(canvas, flat); resize(); draw(); // compile before the switch
  return { draw, project, resize, studio: st, scene, cam, lite: LITE, setLite, dispose: () => { canvas.remove(); st.renderer.dispose(); }, canvas };
}

/* ================= the playfield painting ================= */
function paintField(c) {
  const W = 600, H = 1010, r = seeded(11), G = (x0, y0, x1, y1, st) => { const g = c.createLinearGradient(x0, y0, x1, y1); st.forEach((s, i) => g.addColorStop(i / (st.length - 1), s)); return g; }, R = (x, y, rad, st) => { const g = c.createRadialGradient(x, y, 0, x, y, rad); st.forEach((s) => g.addColorStop(s[0], s[1])); return g; };
  c.fillStyle = G(0, 0, 80, H, ["#1a0c52", "#35179a", "#6a24b4", "#b93aa6", "#f0607f", "#7a2a9c", "#2a1266"]); c.fillRect(0, 0, W, H);
  [[130, 250, 300, "rgba(40,110,255,.5)"], [480, 190, 260, "rgba(255,60,170,.38)"], [90, 620, 260, "rgba(255,70,150,.4)"], [500, 640, 280, "rgba(60,180,255,.38)"], [290, 560, 240, "rgba(255,190,90,.35)"], [290, 860, 260, "rgba(150,70,255,.5)"]].forEach((b) => { c.fillStyle = R(b[0], b[1], b[2], [[0, b[3]], [1, "rgba(0,0,0,0)"]]); c.fillRect(0, 0, W, H); });
  // sunburst behind the bumpers
  c.save(); c.translate(290, 292); for (let i = 0; i < 28; i++) { c.rotate(Math.PI / 14); c.fillStyle = i % 2 ? "rgba(255,150,220,.16)" : "rgba(140,120,255,.10)"; c.beginPath(); c.moveTo(0, 0); c.lineTo(-19, -170); c.lineTo(19, -170); c.fill(); } c.restore();
  c.strokeStyle = "rgba(255,220,250,.55)"; c.lineWidth = 2.5; c.beginPath(); c.arc(290, 292, 120, 0, 7); c.stroke(); c.setLineDash([2, 9]); c.lineCap = "round"; c.lineWidth = 4; c.strokeStyle = "rgba(255,214,110,.8)"; c.beginPath(); c.arc(290, 292, 130, 0, 7); c.stroke(); c.setLineDash([]);
  // rainbow road sweeping to the flippers
  ["#ff4f8b", "#ff9f45", "#ffe066", "#5ce6a8", "#4fb8ff", "#a06bff"].forEach((col, i) => { c.strokeStyle = col; c.globalAlpha = 0.5; c.lineWidth = 9; c.beginPath(); c.moveTo(74 + i * 9, 640); c.bezierCurveTo(130 + i * 9, 560, 120 + i * 8, 500, 215 + i * 7, 470 - i * 2); c.bezierCurveTo(300, 446 + i * 6, 400, 520 + i * 5, 505 - i * 8, 640); c.stroke(); }); c.globalAlpha = 1;
  // star field and constellations
  for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * H, s = 0.5 + r() * 1.5; c.fillStyle = "rgba(255,255,255," + (0.25 + r() * 0.6) + ")"; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); }
  const spark = (x, y, s, col) => { c.fillStyle = R(x, y, s * 2.4, [[0, col], [1, "rgba(0,0,0,0)"]]); c.globalAlpha = 0.5; c.fillRect(x - s * 3, y - s * 3, s * 6, s * 6); c.globalAlpha = 1; c.fillStyle = "#fff"; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? s * 0.22 : s; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); };
  [[160, 330, 9], [430, 360, 8], [380, 60, 7], [130, 560, 8], [450, 600, 9], [200, 760, 7], [372, 752, 8], [280, 930, 6], [240, 430, 7], [345, 480, 8]].forEach((q) => spark(q[0], q[1], q[2], "#ffb3f0"));
  // soft shaded clouds
  const puff = (x, y, s, a, tint) => { [[-1.3, 0.25, 0.62], [1.3, 0.25, 0.64], [-0.62, -0.05, 0.85], [0.66, -0.02, 0.86], [0, -0.3, 1]].forEach((p) => { const px = x + p[0] * s, py = y + p[1] * s, q = p[2] * s; const g = c.createRadialGradient(px - q * 0.3, py - q * 0.4, q * 0.1, px, py, q); g.addColorStop(0, "rgba(255,255,255," + a + ")"); g.addColorStop(0.7, tint.replace("A", a * 0.92)); g.addColorStop(1, tint.replace("A", a * 0.8)); c.fillStyle = g; c.beginPath(); c.arc(px, py, q, 0, 7); c.fill(); }); };
  puff(120, 700, 40, 0.55, "rgba(236,190,255,A)"); puff(462, 706, 38, 0.55, "rgba(190,215,255,A)"); puff(290, 770, 58, 0.42, "rgba(255,190,225,A)"); puff(205, 800, 34, 0.45, "rgba(236,190,255,A)"); puff(384, 806, 34, 0.45, "rgba(200,205,255,A)");
  // crescent moon and the logo
  c.save(); c.shadowColor = "rgba(255,190,90,.9)"; c.shadowBlur = 40; c.fillStyle = G(200, 600, 380, 760, ["#fff6cf", "#ffd36b", "#ff9f56"]); c.beginPath(); c.arc(282, 700, 74, 0.35, 5.5); c.arc(316, 686, 58, 5.05, 0.95, true); c.closePath(); c.fill(); c.restore();
  const word = (s, x, y, size, cols, rot) => { c.save(); c.translate(x, y); c.rotate(rot); c.font = "800 " + size + "px 'Baloo 2', system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.strokeStyle = "#240a4e"; c.lineWidth = size * 0.36; c.strokeText(s, 0, 5); c.strokeStyle = "#fff"; c.lineWidth = size * 0.17; c.strokeText(s, 0, 0); const g = c.createLinearGradient(0, -size * 0.45, 0, size * 0.45); cols.forEach((k, i) => g.addColorStop(i / (cols.length - 1), k)); c.fillStyle = g; c.fillText(s, 0, 0); c.save(); c.globalAlpha = 0.45; c.beginPath(); c.rect(-300, -size * 0.5, 600, size * 0.42); c.clip(); c.fillStyle = "#fff"; c.fillText(s, 0, 0); c.restore(); c.restore(); };
  word("SQUISH", 284, 684, 60, ["#ffd1ea", "#ff5fa8", "#d61f7a"], -0.06); word("PINBALL", 288, 733, 44, ["#fff3b8", "#ffc13d", "#ff8a1f"], -0.06);
  // lanes: darker beds with chevrons
  const bed = (x, y, w, h, col) => { c.fillStyle = col; c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, 12) : c.rect(x, y, w, h); c.fill(); };
  bed(548, 300, 44, 712, "rgba(10,4,40,.62)"); bed(14, 335, 46, 235, "rgba(14,6,52,.5)"); bed(502, 405, 46, 165, "rgba(14,6,52,.5)"); bed(14, 700, 36, 300, "rgba(14,6,52,.45)"); bed(510, 700, 36, 300, "rgba(14,6,52,.45)");
  c.strokeStyle = "rgba(255,150,210,.35)"; c.lineWidth = 4; [[37, 540, 400], [524, 545, 440]].forEach((q) => { for (let y = q[1]; y > q[2]; y -= 26) { c.beginPath(); c.moveTo(q[0] - 12, y); c.lineTo(q[0], y - 10); c.lineTo(q[0] + 12, y); c.stroke(); } });
  // star border and small captions
  const cap = (s, x, y, size, col, rot) => { c.save(); c.translate(x, y); c.rotate(rot || 0); c.font = "800 " + size + "px 'Baloo 2', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 4; c.lineJoin = "round"; c.strokeStyle = "rgba(30,8,70,.75)"; c.strokeText(s, 0, 0); c.fillStyle = col; c.fillText(s, 0, 0); c.restore(); };
  cap("KICKBACK", 32, 775, 13, "#8dffe4", -Math.PI / 2); cap("SPINNER", 37, 410, 13, "#ffd1ea", -Math.PI / 2); cap("SLEEPY CLOUD", 128, 512, 12.5, "#e6d8ff"); cap("SHOOT AGAIN", 280, 886, 12, "#8dffe4"); cap("JACKPOT", 290, 655, 11, "#ffe08a"); cap("RAINBOW", 190, 572, 11.5, "#ffd3e6", -0.3); cap("CLOUD LOOP", 375, 572, 11.5, "#e8deff", 0.27);
  c.fillStyle = "rgba(255,255,255,.06)"; for (let i = 0; i < 1500; i++) c.fillRect(r() * W, r() * H, 1, 1);
}

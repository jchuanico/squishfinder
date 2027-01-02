/* Squish Hockey: the picture. Draws frames from hockey-sim.js (live or recorded, so replays squish exactly the same way).
   The squish: every plush carries springs (squash, bend, a dent with a direction, a ripple) that are driven by what
   happens to it, and a vertex shader bends the body, its fur and its jersey together. */
import { THREE, Studio, LITE, setLite, M, makeEnv, canvasTex, glowDecal, glowTex, rbox, roundRect, wire, Sparks, hot, clamp, lerp, rnd, mergeGeometries } from "studio";
import { getLook, plushMesh, setMood } from "plush";
import { RINK } from "./hockey-sim.js";
const { W, L, C, GZ, GW, GH, GD } = RINK, V3 = THREE.Vector3;

/* ---------------- soft bodies ---------------- */
const SOFT = `
  { vec3 q = transformed; float d = dot(q, uDent.xyz), a = uDent.w;
    float over = max(0.0, d - (0.5 - a)); q -= uDent.xyz * over * 0.92;
    vec3 side = q - uDent.xyz * dot(q, uDent.xyz); q += side * a * 0.75 * smoothstep(-0.35, 0.3, d);
    float h = clamp(q.y + 0.5, 0.0, 1.6); q.xz += uBend * h * h; q.y -= dot(uBend, uBend) * h * 0.4;
    q += normal * sin(q.y * 15.0 + q.x * 7.0 - uRip.y) * uRip.x;
    transformed = q; }
  #include <project_vertex>`;
function soften(mat, u) {
  const was = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => { if (was) was.call(mat, sh, r); Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform vec4 uDent; uniform vec2 uBend, uRip;").replace("#include <project_vertex>", SOFT); };
  mat.customProgramCacheKey = () => "squish-soft"; return mat;
}
let jGeo; function jerseyGeo() { // a little knitted jersey that hugs the same rounded body as the plush
  if (jGeo) return jGeo; const N = LITE ? 30 : 48, R = 14, pos = [], uv = [], idx = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= N; i++) {
    const v = j / R, t = i / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), bk = Math.pow((1 - s) / 2, 0.8), y = -0.485 + v * (0.3 + 0.42 * bk), lim = 1 - Math.pow(Math.abs(2 * y), 2.6); let lo = 0, hi = 0.8;
    for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (Math.pow(Math.abs(2 * m * c), 2.25) + Math.pow(Math.abs(2 * m * s), 2.1) > lim) hi = m; else lo = m; }
    const r = lo * (v > 0.93 ? 1.05 : 1.08); pos.push(c * r, y, s * r); uv.push(1 - i / N, v); if (i < N && j < R) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return (jGeo = g);
}
function jerseyTex(team, num) {
  return canvasTex(1024, 256, (c, w, h) => {
    c.fillStyle = team.color; c.fillRect(0, 0, w, h); c.fillStyle = "#fff"; c.fillRect(0, h - 62, w, 12); c.fillRect(0, h - 22, w, 22); c.fillStyle = team.trim; c.fillRect(0, h - 50, w, 28); c.fillStyle = "#fff"; c.fillRect(0, 0, w, 12);
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.font = "800 190px 'Baloo 2',sans-serif"; c.strokeStyle = team.trim; c.lineWidth = 26; c.strokeText(num, 256, 112); c.fillStyle = "#fff"; c.fillText(num, 256, 112);
    c.globalAlpha = 0.07; c.fillStyle = "#000"; for (let x = 0; x < w; x += 6) c.fillRect(x, 0, 2, h);
  });
}

/* ---------------- rink geometry ---------------- */
function perimeter(off, step) { // points around the boards, read left to right from the ice
  const hx = W + off, hz = L + off, r = C + off, P = []; let u = 0;
  const line = (x0, z0, x1, z1, nx, nz) => { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(d / step)); for (let i = 0; i < n; i++) { P.push({ x: lerp(x0, x1, i / n), z: lerp(z0, z1, i / n), nx, nz }); } };
  const arc = (cx, cz, a0) => { const n = 12; for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI / 2; P.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, nx: -Math.cos(a), nz: -Math.sin(a) }); } };
  line(-hx + r, -hz, hx - r, -hz, 0, 1); arc(hx - r, -hz + r, -Math.PI / 2); line(hx, -hz + r, hx, hz - r, -1, 0); arc(hx - r, hz - r, 0); line(hx - r, hz, -hx + r, hz, 0, -1); arc(-hx + r, hz - r, Math.PI / 2); line(-hx, hz - r, -hx, -hz + r, 1, 0); arc(-hx + r, -hz + r, Math.PI);
  P.push(Object.assign({}, P[0])); P.forEach((p, i) => { if (i) u += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z); p.u = u; }); return P;
}
function strip(o0, y0, o1, y1, rep) { // a band between two offsets/heights, facing the ice (or up)
  const A = perimeter(o0, 2), B = perimeter(o1, 2), n = A.length, pos = [], uv = [], idx = [], T = A[n - 1].u;
  for (let i = 0; i < n; i++) { const b = B[Math.min(i, B.length - 1)]; pos.push(A[i].x, y0, A[i].z, b.x, y1, b.z); const u = A[i].u / T * (rep || 1); uv.push(u, 0, u, 1); if (i < n - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const PX = (x) => (x + W + 0.2), PZ = (z) => (z + L + 0.2), TW = 2 * W + 0.4, TL = 2 * L + 0.4;
function iceTex(home) {
  return canvasTex(LITE ? 1024 : 2048, LITE ? 2048 : 4096, (c, w, h) => {
    c.scale(w / TW, h / TL); c.fillStyle = "#dfeefb"; c.fillRect(0, 0, TW, TL);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(${i % 2 ? "255,255,255" : "170,205,240"},${Math.random() * 0.1})`; c.beginPath(); c.ellipse(Math.random() * TW, Math.random() * TL, rnd(0.5, 4), rnd(0.5, 4), 0, 0, 7); c.fill(); }
    const row = (z, t, col) => { c.fillStyle = col; c.fillRect(0, PZ(z) - t / 2, TW, t); }, red = "#e8364f", blue = "#2f6fe8";
    row(-8.2, 0.55, blue); row(8.2, 0.55, blue); row(0, 0.5, red); c.fillStyle = "#fff"; for (let x = 0.3; x < TW; x += 1.1) c.fillRect(x, PZ(0) - 0.09, 0.5, 0.18); row(-GZ, 0.14, red); row(GZ, 0.14, red);
    // centre ice: a big squish face in the home colours
    const cx = PX(0), cz = PZ(0); c.save(); c.translate(cx, cz); c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, 4.1, 0, 7); c.fill(); c.globalAlpha = 0.92; c.fillStyle = home.color; c.beginPath(); c.moveTo(0, -3.1); c.bezierCurveTo(2.6, -3.1, 3.5, -1.3, 3.5, 0.5); c.bezierCurveTo(3.5, 2.7, 2, 3.2, 0, 3.2); c.bezierCurveTo(-2, 3.2, -3.5, 2.7, -3.5, 0.5); c.bezierCurveTo(-3.5, -1.3, -2.6, -3.1, 0, -3.1); c.fill();
    c.fillStyle = home.trim; c.beginPath(); c.ellipse(0, 1.7, 2.1, 1.1, 0, 0, 7); c.fill(); c.fillStyle = "#241a3a"; [-1.25, 1.25].forEach((x) => { c.beginPath(); c.ellipse(x, 0.1, 0.34, 0.46, 0, 0, 7); c.fill(); }); c.fillStyle = "#fff"; [-1.35, 1.15].forEach((x) => { c.beginPath(); c.arc(x, -0.1, 0.13, 0, 7); c.fill(); }); c.fillStyle = "#ff8fb0"; [-2.1, 2.1].forEach((x) => { c.beginPath(); c.ellipse(x, 0.8, 0.5, 0.28, 0, 0, 7); c.fill(); }); c.strokeStyle = "#241a3a"; c.lineWidth = 0.14; c.lineCap = "round"; c.beginPath(); c.arc(-0.3, 0.72, 0.3, 0.2, 2.9); c.stroke(); c.beginPath(); c.arc(0.3, 0.72, 0.3, 0.2, 2.9); c.stroke(); c.restore();
    c.strokeStyle = blue; c.lineWidth = 0.16; c.beginPath(); c.arc(cx, cz, 4.4, 0, 7); c.stroke();
    for (const s of [-1, 1]) {
      for (const x of [-6.5, 6.5]) { const px = PX(x), pz = PZ(s * (GZ - 6.5)); c.strokeStyle = red; c.lineWidth = 0.14; c.beginPath(); c.arc(px, pz, 3.6, 0, 7); c.stroke(); c.fillStyle = red; c.beginPath(); c.arc(px, pz, 0.45, 0, 7); c.fill(); [-1, 1].forEach((k) => { c.fillRect(px + k * 0.95 - 0.05, pz - 1.1, 0.1, 0.75); c.fillRect(px + k * 0.95 - 0.05, pz + 0.35, 0.1, 0.75); }); c.beginPath(); c.arc(px, PZ(s * 6), 0.4, 0, 7); c.fill(); }
      c.fillStyle = "rgba(80,175,255,.6)"; c.strokeStyle = red; c.lineWidth = 0.12; c.beginPath(); c.ellipse(PX(0), PZ(s * GZ), GW + 0.9, 2.5, 0, s > 0 ? Math.PI : 0, s > 0 ? 2 * Math.PI : Math.PI); c.closePath(); c.fill(); c.stroke();
    }
  });
}

export async function createView(host) {
  const canvas = document.createElement("canvas"); canvas.className = "gl"; host.prepend(canvas);
  const st = new Studio(canvas, { aoRadius: 0.55, aoPower: 1, bloom: 0.42, threshold: 1.25, exposure: 0.92, saturation: 1.14, contrast: 1.06, vignette: 0.3, maxRatio: LITE ? 1.4 : window.devicePixelRatio >= 1.5 ? 1.75 : 1 }), R = st.renderer;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#0b0620"); scene.fog = new THREE.Fog("#0d0726", 60, 110);
  scene.environment = makeEnv(R, { top: "#dfe8ff", mid: "#6a62b8", low: "#a9b8dd", key: "#fff6ea", left: "#ff8fd0", right: "#7fdcff", power: 0.62 });
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 160);
  scene.add(new THREE.HemisphereLight("#eaf2ff", "#9fb4dc", 0.75));
  const sun = new THREE.DirectionalLight("#fff4e4", 2.1); sun.castShadow = true; sun.shadow.mapSize.setScalar(LITE ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 5, far: 60 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4; scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight("#8fb8ff", 0.8); rim.position.set(8, 9, -16); scene.add(rim);

  /* ---- ice: painted lines, skate marks that build up, and real reflections ---- */
  const marksRT = new THREE.WebGLRenderTarget(LITE ? 512 : 1024, LITE ? 1024 : 2048, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), mScene = new THREE.Scene(), mCam = new THREE.OrthographicCamera(-TW / 2, TW / 2, TL / 2, -TL / 2, 0.1, 20); mCam.position.y = 10; mCam.up.set(0, 0, -1); mCam.lookAt(0, 0, 0);
  const MAXM = 64, mGeo = new THREE.BufferGeometry(), mPos = new Float32Array(MAXM * 18), mCol = new Float32Array(MAXM * 18); mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3)); mGeo.setAttribute("color", new THREE.BufferAttribute(mCol, 3)); const mMesh = new THREE.Mesh(mGeo, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthTest: false, side: THREE.DoubleSide, toneMapped: false })); mMesh.frustumCulled = false; mScene.add(mMesh); let mN = 0;
  const mark = (x0, z0, x1, z1, w, k) => { if (mN >= MAXM) return; const dx = x1 - x0, dz = z1 - z0, d = Math.hypot(dx, dz); if (d < 0.01 || d > 2) return; const px = -dz / d * w, pz = dx / d * w, q = [[x0 - px, z0 - pz], [x0 + px, z0 + pz], [x1 + px, z1 + pz], [x0 - px, z0 - pz], [x1 + px, z1 + pz], [x1 - px, z1 - pz]]; q.forEach((v, i) => { const o = mN * 18 + i * 3; mPos[o] = v[0]; mPos[o + 1] = 0; mPos[o + 2] = v[1]; mCol[o] = mCol[o + 1] = mCol[o + 2] = k; }); mN++; };
  const cleanIce = () => { R.setRenderTarget(marksRT); R.setClearColor(0x000000, 1); R.clear(); R.setRenderTarget(null); }; cleanIce();
  const reflRT = LITE ? null : new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), rCam = new THREE.PerspectiveCamera(), rM = new THREE.Matrix4();
  const iceShape = roundRect(2 * W + 0.1, 2 * L + 0.1, C); const iceGeo = new THREE.ShapeGeometry(iceShape, 16); { const p = iceGeo.attributes.position, u = iceGeo.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) + TW / 2) / TW, (p.getY(i) + TL / 2) / TL); } iceGeo.rotateX(-Math.PI / 2);
  const iceMat = new THREE.MeshStandardMaterial({ roughness: LITE ? 0.3 : 0.42, metalness: 0, envMapIntensity: 0.35 });
  iceMat.onBeforeCompile = (sh) => {
    sh.uniforms.marks = { value: marksRT.texture }; sh.uniforms.refl = { value: reflRT ? reflRT.texture : null }; sh.uniforms.rM = { value: rM };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 rM; varying vec4 vR; varying vec2 vI;").replace("#include <project_vertex>", "#include <project_vertex>\nvR = rM * modelMatrix * vec4(transformed, 1.0); vI = uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D marks, refl; varying vec4 vR; varying vec2 vI;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat mk = min(texture2D(marks, vI).r, 0.85); diffuseColor.rgb = mix(diffuseColor.rgb * 0.97, vec3(1.0), mk * 0.62);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor += mk * 0.4;")
      .replace("#include <emissivemap_fragment>", LITE ? "" : `vec2 ru = vR.xy / vR.w; vec3 rf = vec3(0.0); float rw = 0.0; for (int i = 0; i < 7; i++) { float f = float(i) - 3.0; float w = 1.0 - abs(f) * 0.2; rf += min(texture2D(refl, ru + vec2(sin(f * 2.3) * 0.0016, f * 0.0026)).rgb, vec3(3.0)) * w; rw += w; }
        float fr = 0.16 + 0.55 * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.5); totalEmissiveRadiance += rf / rw * fr * (1.0 - mk * 0.6); diffuseColor.rgb *= 1.0 - fr * 0.35;`);
  };
  const ice = new THREE.Mesh(iceGeo, iceMat); ice.receiveShadow = true; scene.add(ice);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 180), new THREE.MeshStandardMaterial({ color: "#140a30", roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.3; scene.add(floor);

  /* ---- boards, glass, stands, nets ---- */
  const add = (g, m, o) => { const k = new THREE.Mesh(g, m); Object.assign(k, o || {}); scene.add(k); return k; };
  const ads = canvasTex(4096, 80, (c, w, h) => { c.fillStyle = "#fbfcff"; c.fillRect(0, 0, w, h); const A = [["SQUISHFINDER.CA", "#ff3f8e"], ["NAP CO. PILLOWS", "#6b3df0"], ["MARSHMALLOW FM 94", "#16a5c8"], ["HOT COCOA HUT", "#a4562a"], ["SQUISH ARCADE", "#ff7a1a"], ["CLOUD NINE ICE", "#2f6fe8"], ["BERRY SODA", "#d01f5c"], ["COZY SOCKS", "#2f9a5f"]]; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "800 62px 'Baloo 2',sans-serif"; A.forEach((a, i) => { const x = (i + 0.5) * w / A.length; c.fillStyle = a[1]; c.fillText(a[0], x, h / 2 + 5, w / A.length - 60); c.fillStyle = "#cfd6ea"; c.fillRect(x + w / A.length / 2 - 2, 0, 3, h); }); }, { repeat: [1, 1] });
  const boardMat = M.lacquer("#ffffff", { side: THREE.DoubleSide }); boardMat.map = ads; add(strip(0, 0.2, 0, 1.1, 2), boardMat, { receiveShadow: true });
  add(strip(-0.03, 0, -0.03, 0.22), M.lacquer("#ffc92e", { side: THREE.DoubleSide }), { receiveShadow: true });
  const capMat = M.lacquer("#ff3f8e", { side: THREE.DoubleSide }); add(strip(-0.05, 1.1, 0.35, 1.16), capMat); add(strip(-0.05, 1.02, -0.05, 1.1), capMat);
  const glass = add(strip(0.14, 1.16, 0.14, 2.9), new THREE.MeshStandardMaterial({ color: "#cfe9ff", transparent: true, opacity: 0.09, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 }));
  const posts = perimeter(0.14, 3.4).slice(0, -1), pi = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1.75, 6), M.chrome("#dfe8ff"), posts.length), m4 = new THREE.Matrix4(); posts.forEach((p, i) => { m4.makeTranslation(p.x, 2.03, p.z); pi.setMatrixAt(i, m4); }); pi.frustumCulled = false; scene.add(pi);
  const standM = new THREE.MeshStandardMaterial({ color: "#2b1a5c", roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.3 }), rows = LITE ? 5 : 8; for (let i = 0; i < rows; i++) { const o = 0.4 + i * 1.5, y = 0.7 + i * 0.85; add(strip(o, y, o + 1.5, y), standM); add(strip(o, y - 0.85, o, y), standM); }
  const nets = [-1, 1].map((s) => {
    const g = new THREE.Group(); g.position.z = s * GZ; if (s < 0) g.rotation.y = Math.PI; // +z = into the net
    const red = M.lacquer("#ff2b46"), v = (x, y, z) => new V3(x, y, z); const fr = new THREE.Mesh(mergeGeometries([wire([v(-GW, 0, 0), v(-GW, GH, 0), v(GW, GH, 0), v(GW, 0, 0)], 0.09, 40), wire([v(-GW, GH, 0), v(-GW * 0.94, GH, 0.6), v(-GW * 0.94, 0.05, GD), v(GW * 0.94, 0.05, GD), v(GW * 0.94, GH, 0.6), v(GW, GH, 0)], 0.05, 60)], false), red); fr.castShadow = true; g.add(fr);
    const nt = canvasTex(64, 64, (c) => { c.strokeStyle = "rgba(255,255,255,.95)"; c.lineWidth = 7; c.beginPath(); c.moveTo(0, 0); c.lineTo(64, 64); c.moveTo(64, 0); c.lineTo(0, 64); c.stroke(); }, { repeat: [1, 1] });
    const w = GW * 0.94, Q = [[v(-w, GH, 0.6), v(w, GH, 0.6), v(-w, 0.05, GD), v(w, 0.05, GD)], [v(-GW, GH, 0), v(GW, GH, 0), v(-w, GH, 0.6), v(w, GH, 0.6)], [v(-GW, GH, 0), v(-w, GH, 0.6), v(-GW, 0, 0), v(-w, 0.05, GD)], [v(GW, GH, 0), v(w, GH, 0.6), v(GW, 0, 0), v(w, 0.05, GD)]], pos = [], uv = [], idx = [];
    Q.forEach((q) => { const n = 8, b = pos.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = q[0].clone().lerp(q[1], i / n), c = q[2].clone().lerp(q[3], i / n), p = a.lerp(c, j / n); pos.push(p.x, p.y, p.z); uv.push(i / n * q[0].distanceTo(q[1]) * 2.6, j / n * q[0].distanceTo(q[2]) * 2.6); if (i < n && j < n) { const k = b + j * (n + 1) + i; idx.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); } } });
    const ng = new THREE.BufferGeometry(); ng.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); ng.setIndex(idx); ng.computeVertexNormals(); const u = { uB: { value: new THREE.Vector4(0, 0.6, 1, 0) } }, nm = new THREE.MeshBasicMaterial({ map: nt, color: "#f4f8ff", transparent: true, side: THREE.DoubleSide, depthWrite: false });
    nm.onBeforeCompile = (sh) => { sh.uniforms.uB = u.uB; sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform vec4 uB;").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat nd = length(transformed - uB.xyz); transformed.z += uB.w * exp(-nd * nd * 1.1) * step(0.05, transformed.z);"); };
    const nmesh = new THREE.Mesh(ng, nm); g.add(nmesh); scene.add(g);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), new THREE.MeshBasicMaterial({ color: "#5a0a18" })); lamp.position.set(0, 3.25, s * (L + 0.2)); scene.add(lamp); const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: "#ff2030", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); gl.scale.setScalar(9); gl.position.copy(lamp.position); scene.add(gl);
    return { g, u: u.uB.value, v: 0, lamp, gl, on: 0 };
  });

  /* ---- the crowd: every squish on the site, bouncing ---- */
  const all = window.SQUISHES, atlas = document.createElement("canvas"); atlas.width = 768; atlas.height = 512; const ax = atlas.getContext("2d");
  await Promise.all(all.slice(0, 24).map((s, i) => new Promise((ok) => { const im = new Image(); im.onload = () => { ax.drawImage(im, (i % 6) * 128 + 4, (i / 6 | 0) * 128 + 4, 120, 120); ok(); }; im.onerror = ok; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(window.squishSVG(s, "happy").replace('<ellipse cx="100" cy="186" rx="64" ry="8" fill="rgba(74,59,92,.13)"/>', "").replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" ')); })));
  const aTex = new THREE.CanvasTexture(atlas); aTex.colorSpace = THREE.SRGBColorSpace; aTex.anisotropy = 4; const fans = []; for (let i = 0; i < rows; i++) perimeter(1.2 + i * 1.5, 1.45).slice(0, -1).forEach((p) => { if (Math.random() < 0.9) fans.push([p.x + rnd(-0.2, 0.2), 1.35 + i * 0.85, p.z + rnd(-0.15, 0.15)]); });
  const fg = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1.5, 1.5); fg.index = pl.index; fg.attributes.position = pl.attributes.position; fg.attributes.uv = pl.attributes.uv; fg.setAttribute("ip", new THREE.InstancedBufferAttribute(new Float32Array(fans.flat()), 3)); fg.setAttribute("iq", new THREE.InstancedBufferAttribute(new Float32Array(fans.flatMap(() => [Math.random() * 24 | 0, Math.random() * 6.28])), 2)); fg.instanceCount = fans.length;
  const fanM = new THREE.ShaderMaterial({ uniforms: { t: { value: aTex }, T: { value: 0 }, E: { value: 0.2 }, K: { value: new THREE.Color(1, 1, 1) } }, side: THREE.DoubleSide,
    vertexShader: "attribute vec3 ip; attribute vec2 iq; uniform float T, E; varying vec2 u; varying float s; void main(){ float b = abs(sin(T * (3.2 + sin(iq.y * 7.0)) + iq.y)) * (0.06 + E * E * 0.75); float q = 1.0 - 0.28 * E * (1.0 - smoothstep(0.0, 0.25, b)); vec3 c = ip; c.y += b; vec2 k = position.xy; k.y = (k.y + 0.6) * q - 0.6; k.x /= sqrt(q); k.x += sin(T * 2.0 + iq.y) * (k.y + 0.6) * 0.1 * E; vec4 m = viewMatrix * vec4(c, 1.0); m.xy += k; gl_Position = projectionMatrix * m; float i = floor(iq.x + 0.5); u = vec2((mod(i, 6.0) + uv.x) / 6.0, 1.0 - (floor(i / 6.0) + 1.0 - uv.y) / 4.0); s = 0.34 + 0.16 * sin(iq.y * 9.0) + E * 0.16; }",
    fragmentShader: "uniform sampler2D t; uniform vec3 K; varying vec2 u; varying float s; void main(){ vec4 c = texture2D(t, u); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * s * K, 1.0); }" });
  const fanMesh = new THREE.Mesh(fg, fanM); fanMesh.frustumCulled = false; scene.add(fanMesh);

  /* ---- puck, rings, particles ---- */
  const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.15, 28), new THREE.MeshStandardMaterial({ color: "#0c0a14", roughness: 0.45 })); puck.castShadow = true; scene.add(puck);
  const halo = glowDecal("#3aa0ff", 1.9, 0.35); halo.position.y = 0.02; scene.add(halo);
  const ringTex = (fn) => canvasTex(256, 256, fn), ringMesh = (tex, size, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, color: col, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.025; m.renderOrder = 2; scene.add(m); return m; };
  const starT = ringTex((c) => { c.translate(128, 128); c.lineJoin = "round"; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 66 : 118; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.lineWidth = 15; c.strokeStyle = "#fff"; c.stroke(); c.globalAlpha = 0.28; c.fillStyle = "#fff"; c.fill(); });
  const dashT = ringTex((c) => { c.translate(128, 128); c.strokeStyle = "#fff"; c.lineWidth = 15; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(0, 0, 108, i * Math.PI / 4, i * Math.PI / 4 + 0.5); c.stroke(); } });
  const rings = [ringMesh(starT, 2.9, "#ffe14a"), ringMesh(starT, 2.9, "#6effa8")], target = ringMesh(dashT, 2.7, "#ffffff");
  const sparks = new Sparks(900); scene.add(sparks.mesh); const parts = [], conf = ["#ff3f8e", "#ffd166", "#5fe3ff", "#8dff8a", "#b18cff", "#ffffff"].map((c) => hot(c, 1)), snowC = hot("#ffffff", 0.95);
  const pop = (x, y, z, n, o) => { for (let i = 0; i < n && parts.length < 800; i++) { const a = Math.random() * 6.283, s = rnd(o.s0 || 1, o.s1 || 5); parts.push({ x, y, z, vx: Math.cos(a) * s + (o.vx || 0), vz: Math.sin(a) * s + (o.vz || 0), vy: rnd(o.u0 === undefined ? 1 : o.u0, o.u1 || 5), g: o.g === undefined ? 12 : o.g, l: rnd(0.5, 1) * (o.life || 0.7), t: 0, r: rnd(0.6, 1.3) * (o.size || 0.25), c: Array.isArray(o.c) ? o.c[Math.random() * o.c.length | 0] : o.c, k: o.kind || 0, w: rnd(-6, 6), d: o.drag || 1 }); } };
  const trail = [];

  /* ---- squishes ---- */
  let P = [], teams = null, shake = 0, T = 0, mode = "play";
  const camP = new V3(0, 30, 20), camT = new V3(0, 0, 0); let aspect = 1.6, snapCam = true;
  const bootG = mergeGeometries([(() => { const g = rbox(0.27, 0.2, 0.44, 0.09, 2); g.translate(0, 0.19, 0.03); return g; })()]), bladeG = (() => { const g = rbox(0.06, 0.1, 0.5, 0.025, 1); g.translate(0, 0.05, 0.04); return g; })(), steel = M.chrome("#e8f0ff");
  function stickGeo(goalie) { const v = (x, y, z) => new V3(x, y, z), w = goalie ? 0.075 : 0.05, a = wire([v(0, 1.05, -0.25), v(0, 0.12, 0.42)], w, 10, 7), b = rbox(goalie ? 0.95 : 0.62, goalie ? 0.3 : 0.19, 0.09, 0.04, 1); b.translate(goalie ? -0.35 : -0.24, goalie ? 0.17 : 0.11, 0.45); [a, b].forEach((g) => { g.deleteAttribute("uv"); }); return mergeGeometries([a, b], false); }
  const sG = stickGeo(false), sGG = stickGeo(true);
  async function setTeams(tm, n) {
    P.forEach((o) => scene.remove(o.g, o.disc)); P = []; const discM = tm.map((q) => new THREE.MeshBasicMaterial({ color: q.color, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); teams = tm; mode = "play"; snapCam = true; if (iceMat.map) iceMat.map.dispose(); iceMat.map = iceTex(tm[0]); iceMat.needsUpdate = true; capMat.color.set(tm[0].color); cleanIce(); rings[0].material.color.copy(hot("#ffe14a", 1.25)); rings[1].material.color.copy(hot("#7dffb8", 1.2));
    const jobs = []; for (let t = 0; t < 2; t++) for (let i = 0; i <= n; i++) jobs.push([t, i]);
    P = await Promise.all(jobs.map(async ([t, i]) => {
      const sq = tm[t].squishes[i], look = await getLook(sq, ["open", "happy"]), u = { uDent: { value: new THREE.Vector4(0, 0, 1, 0) }, uBend: { value: new THREE.Vector2() }, uRip: { value: new THREE.Vector2() } }, m = plushMesh(look, { fur: true, own: true }), ud = m.userData, goalie = i === 0; ud.mats.forEach((k) => { soften(k, u); if (LITE) k.color.setScalar(1.75); });
      const s = goalie ? 1.95 / ud.w : 1.62 / Math.sqrt(ud.w), g = new THREE.Group(), t2 = new THREE.Group(); m.scale.setScalar(s); const h = ud.h * s; m.position.y = h / 2 + 0.17; t2.add(m); g.add(t2); scene.add(g); setMood(m, "open");
      const jm = soften(LITE ? new THREE.MeshLambertMaterial({ color: new THREE.Color(1.75, 1.75, 1.75) }) : new THREE.MeshPhysicalMaterial({ roughness: 0.9, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color("#ffffff") }), u); jm.map = jerseyTex(tm[t], String(goalie ? 1 : tm[t].nums[i])); const j = new THREE.Mesh(jerseyGeo(), jm); j.castShadow = false; j.receiveShadow = true; ud.inner.add(j);
      const bm = M.lacquer(tm[t].trim), boots = [-1, 1].map((k) => { const b = new THREE.Group(), a = new THREE.Mesh(bootG, bm), c = new THREE.Mesh(bladeG, steel); a.castShadow = true; b.add(a, c); b.position.x = k * 0.3 * s * ud.w * 0.62; g.add(b); return b; });
      const stick = new THREE.Group(), sm = new THREE.Mesh(goalie ? sGG : sG, M.lacquer(goalie ? "#fff3dc" : "#ffcf8a")); sm.castShadow = true; stick.add(sm); const hand = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), M.matte(sq.body)); hand.position.set(0, 0.62, 0.05); stick.add(hand); stick.position.set(-0.52 * s * ud.w, 0.05, 0.42); t2.add(stick);
      let pads = null; if (goalie) { pads = new THREE.Group(); const wm = M.lacquer("#ffffff"), cm = M.lacquer(tm[t].color); [-1, 1].forEach((k) => { const a = new THREE.Mesh(rbox(0.62, 0.82, 0.26, 0.11, 2), wm), b = new THREE.Mesh(rbox(0.64, 0.16, 0.28, 0.06, 1), cm), e = b.clone(); a.position.set(k * 0.42, 0.44, 0.72); b.position.set(k * 0.42, 0.62, 0.725); e.position.set(k * 0.42, 0.34, 0.725); a.castShadow = true; pads.add(a, b, e); }); const gv = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 12), cm); gv.scale.set(1, 1.1, 0.55); gv.position.set(1.02, 0.85, 0.35); gv.castShadow = true; pads.add(gv); const bl = new THREE.Mesh(rbox(0.42, 0.6, 0.18, 0.07, 2), wm); bl.position.set(-1.04, 0.75, 0.4); pads.add(bl); t2.add(pads); }
      const disc = new THREE.Mesh(new THREE.RingGeometry(0.72 * (goalie ? 1.25 : 1), 0.98 * (goalie ? 1.25 : 1), 40), discM[t]); disc.rotation.x = -Math.PI / 2; disc.renderOrder = 1; scene.add(disc);
      return { disc, g, t: t2, m, u, h, s, ud, boots, stick, pads, goalie, team: t, sq: 1, sv: 0, bx: 0, bz: 0, bvx: 0, bvz: 0, da: 0, dv: 0, dx: 0, dz: 1, rip: 0, rph: 0, yaw: 0, lx: 0, lz: 0, lvx: 0, lvz: 0, ph: Math.random() * 6, tip: 0, tx: 0, tz: 1, hop: 0, px: 0, pz: 0, fresh: true };
    }));
    if (R.compileAsync) { place(camP, camT); try { await R.compileAsync(scene, cam); } catch (e) {} }
  }
  const worldDent = (o, nx, nz, v) => { o.dx = nx; o.dz = nz; o.da = Math.max(o.da, clamp(v * 0.35, 0, 0.3)); o.dv += v * 3.2; o.rip = Math.max(o.rip, clamp(v * 0.05, 0, 0.045)); };
  function react(e, f) {
    const o = P[e.id], q = P[e.to];
    if (e.type === "hit") { const v = clamp(e.v / 11, 0.35, 1.2); worldDent(q, -e.nx, -e.nz, v); worldDent(o, e.nx, e.nz, v * 0.6); q.sv -= 7 * v; q.tx = e.nx; q.tz = e.nz; shake = Math.max(shake, 0.28 * v); pop(e.x, 0.9, e.z, e.big ? 16 : 8, { s0: 2, s1: 7, u0: 1, u1: 6, c: [hot("#ffe27a", 2.4), hot("#ffffff", 1.6)], kind: 1, size: 0.42, life: 0.6 }); pop(e.x, 0.1, e.z, 14, { c: snowC, size: 0.2, s1: 4, u1: 3 }); if (e.big) st.shock = 0.35; }
    else if (e.type === "bump") { const v = clamp(e.v / 18, 0.05, 0.5); worldDent(o, e.nx, e.nz, v); worldDent(q, -e.nx, -e.nz, v); }
    else if (e.type === "board") { worldDent(o, e.nx, e.nz, clamp(e.v / 11, 0.2, 1)); o.sv -= 2; shake = Math.max(shake, e.v * 0.008); }
    else if (e.type === "glass") { pop(e.x, 2, e.z, 46, { s0: 0.5, s1: 5, u0: -1, u1: 5, c: [hot("#dff4ff", 1.8), hot("#9fdcff", 1.4)], kind: 3, size: 0.17, life: 1.5 }); shake = 0.5; }
    else if (e.type === "shot") { const big = e.kind === "ot" || e.kind === "slap"; if (o) { o.sv += big ? 6 : 3; o.rip = big ? 0.03 : 0.012; } pop(e.x, 0.1, e.z, big ? 12 : 5, { c: snowC, size: 0.17, s1: 3, u1: 2.5 }); trail.hot = e.kind === "ot" ? (e.perfect ? 2 : 1) : 0; }
    else if (e.type === "onetimer") { pop(f.k[0], 0.4, f.k[2], e.perfect ? 26 : 12, { c: [hot("#ffd14a", 3), hot("#ff7a3a", 2.4)], kind: 1, size: 0.4, s1: 7, u1: 4 }); shake = Math.max(shake, 0.22); st.shock = e.perfect ? 0.5 : 0.25; }
    else if (e.type === "save") { const d = Math.hypot(e.x - o.g.position.x, e.z - o.g.position.z) || 1; worldDent(o, (e.x - o.g.position.x) / d, (e.z - o.g.position.z) / d, clamp(e.v / 24, 0.25, 1)); pop(e.x, 0.5, e.z, 10, { c: snowC, size: 0.2, s1: 3 }); if (e.big) shake = Math.max(shake, 0.16); }
    else if (e.type === "post") { pop(e.x, e.y || 0.5, e.z, 12, { c: hot("#ffb0b8", 3), size: 0.16, s1: 6 }); nets[e.z > 0 ? 1 : 0].v += 2; }
    else if (e.type === "block") { const v = clamp(e.v / 26, 0.3, 1), d = Math.hypot(e.x - o.px, e.z - o.pz) || 1; worldDent(o, (e.x - o.px) / d, (e.z - o.pz) / d, v); }
    else if (e.type === "wrap") { o.sv += 4; o.rip = 0.02; }
    else if (e.type === "goal") { const n = nets[e.z > 0 ? 1 : 0]; n.u.set(clamp(e.x * e.z, -1.5, 1.5), 0.6, 1.3, 0); n.v = 11; n.on = 4.2; shake = 0.35; st.shock = 0.5; for (let i = 0; i < 5; i++) pop(rnd(-8, 8), rnd(5, 9), e.z * rnd(14, 24), 34, { c: conf, kind: 3, size: 0.2, s1: 5, u0: 0, u1: 6, g: 3.2, drag: 1.6, life: 3.4 }); pop(e.x, 0.6, e.z * GZ, 24, { c: [hot("#ffe27a", 2.6), hot("#ff6fb2", 2)], kind: 1, size: 0.45, s1: 8, u1: 6 }); P.forEach((o) => { if (o.team === e.team) { setMood(o.m, "happy"); o.hop = 4; } }); }
    else if (e.type === "drop") { puck.userData.fall = 1; }
    else if (e.type === "arm") { o.sv -= 3; }
  }

  function place(p, t) { cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(t); cam.updateMatrixWorld(); }
  const tmpA = new V3(), tmpB = new V3();
  function camera(f, dt, o) {
    const k = f.k, tn = Math.tan(cam.fov * Math.PI / 360), wide = aspect > 1.15, half = wide ? Math.min(14.2, 8.2 * aspect) : lerp(7.6, 10.5, clamp((aspect - 0.6) / 0.55, 0, 1)); let pos = tmpA, tar = tmpB, rate = 4.2;
    if (mode === "replay") { const s = o.gz, a = o.rt || 0, sd = o.gx > 0 ? -1 : 1; pos.set(sd * (10 - a * 4), 5.2 + a * 1.4, s * (GZ - 11.5 + a * 3)); tar.set(clamp(k[0], -5, 5) * 0.6, 0.6, lerp(k[2], s * GZ, 0.55)); rate = 3.4; cam.fov = aspect < 1 ? 56 : 42; }
    else if (mode === "goal") { const q = f.p[o.by]; pos.set(q.x * 0.72, 6.5, q.z + 12); tar.set(q.x, 0.9, q.z); rate = 2.4; cam.fov = 30; }
    else if (mode === "title") { const a = T * 0.11; pos.set(Math.sin(a) * 17, 7.5 + Math.sin(T * 0.2), Math.cos(a) * 21); tar.set(0, 0.6, 0); cam.fov = aspect < 1 ? 48 : 34; rate = 9; }
    else { cam.fov = 30; const d = half / (tn * aspect), lead = clamp(k[4] * 0.16, -3.2, 3.2), low = aspect < 0.8 ? 6 : 0, tz = clamp(k[2] + lead, -L + (wide ? 8.5 : 11), L - (wide ? 7 : 8)) + low, tx = clamp(k[0] * 0.75, -Math.max(0, W + 1 - half), Math.max(0, W + 1 - half)); tar.set(tx, 0, tz); pos.set(tx * 0.94, d * 0.765, tz + d * 0.644); rate = f.state === "faceoff" ? 3 : 4.6; }
    const e = snapCam ? 1 : 1 - Math.exp(-rate * dt); snapCam = false; camP.lerp(pos, e); camT.lerp(tar, e); cam.updateProjectionMatrix(); shake *= Math.exp(-7 * dt); tmpA.copy(camP); tmpA.x += Math.sin(T * 71) * shake; tmpA.y += Math.cos(T * 83) * shake; place(tmpA, camT);
    sun.target.position.set(camT.x * 0.5, 0, clamp(camT.z - 1, -L + 13, L - 13)); sun.position.set(sun.target.position.x - 7, 27, sun.target.position.z - 8);
  }

  function draw(f, dt, o) {
    o = o || {}; if (o.mode && o.mode !== mode) { mode = o.mode; snapCam = o.snap !== false; } dt = Math.min(dt, 0.05); T += dt; f.ev.forEach((e) => react(e, f)); mN = 0;
    const pile = mode === "play" ? 4 : 8; P.forEach((q) => { const fur = q.ud.inner.children[1]; if (fur && fur.isInstancedMesh) fur.count = pile; }); // full fur for close-ups, a short pile from up high
    const n = Math.max(1, Math.ceil(dt / 0.009)), h = dt / n;
    f.p.forEach((q, i) => {
      const a = P[i]; if (!a) return; if (a.fresh || Math.hypot(q.x - a.px, q.z - a.pz) > 3) { a.fresh = false; a.px = q.x; a.pz = q.z; a.lvx = q.vx; a.lvz = q.vz; a.fl = a.fr = null; }
      const v = Math.hypot(q.vx, q.vz), cy = q.fx, sy = q.fz, loc = (x, z) => [x * sy - z * cy, x * cy + z * sy]; // world -> body space (right, forward)
      const axx = clamp((q.vx - a.lvx) / Math.max(dt, 1e-3), -60, 60), azz = clamp((q.vz - a.lvz) / Math.max(dt, 1e-3), -60, 60); a.lvx = q.vx; a.lvz = q.vz; const ac = loc(axx, azz);
      // what shape does the body want to be in right now?
      let want = 1; if (q.charge >= 0) want = 1 - 0.2 * q.charge - 0.05; if (q.arm) want = 0.8; if (q.wrap >= 0) want = 1.1; if (q.chk > 0) want = 0.9; if (q.down > 0) want = 0.62; if (a.goalie && q.dive > 0) want = 0.74; if (q.hold) want = 0.84;
      for (let s = 0; s < n; s++) { // springs: squash, bend (the stuffing lags behind the base) and dent
        a.sv += ((want - a.sq) * 260 - a.sv * 13) * h; a.sq += a.sv * h; a.bvx += (-ac[0] * 1.15 - a.bx * 210 - a.bvx * 9) * h; a.bvz += (-ac[1] * 1.15 - a.bz * 210 - a.bvz * 9) * h; a.bx += a.bvx * h; a.bz += a.bvz * h; a.dv += (-a.da * 320 - a.dv * 15) * h; a.da += a.dv * h; a.rip *= Math.exp(-4.2 * h); a.rph += 26 * h; }
      a.sq = clamp(a.sq, 0.45, 1.45); a.bx = clamp(a.bx, -0.42, 0.42); a.bz = clamp(a.bz, -0.42, 0.42); const d = loc(a.dx, a.dz), u = a.u; u.uDent.value.set(d[0], 0, d[1], clamp(a.da, -0.12, 0.34)); u.uBend.value.set(a.bx, a.bz); u.uRip.value.set(a.rip, a.rph);
      const stretch = 1 + clamp(v * 0.006, 0, 0.07) + (q.chk > 0 ? 0.16 : 0) + (q.wrap >= 0 ? 0.22 * Math.sin(q.wrap * 3.14) : 0), inv = 1 / Math.sqrt(a.sq); a.t.scale.set(inv / Math.sqrt(stretch), a.sq, inv * stretch);
      // skating: push left, push right
      const glide = q.down > 0 ? 0 : clamp(v / 9, 0, 1.25); a.ph += dt * (3 + v * 0.95) * (glide > 0.05 ? 1 : 0); const sw = Math.sin(a.ph), turn = ac[0] * 0.011; if (q.down > 0) a.tip = Math.min(1, a.tip + dt * 7); else a.tip = Math.max(0, a.tip - dt * 4.5);
      a.hop = Math.max(0, a.hop - dt); let y = Math.abs(sw) * 0.06 * glide; if (a.hop > 0) y += Math.abs(Math.sin(T * 9 + i)) * 0.75 * Math.min(1, a.hop); a.g.position.set(q.x, y, q.z); a.g.rotation.y = Math.atan2(q.fx, q.fz);
      a.disc.position.set(q.x, 0.018, q.z); a.disc.visible = mode === "play";
      const td = loc(a.tx, a.tz), tp = Math.sin(a.tip * 1.57) * 1.15, dv = a.goalie && q.dive > 0 ? loc(q.dd, 0)[0] * Math.sin(Math.min(1, q.dive / 0.3) * 1.57) * 0.75 : 0; a.t.rotation.set(clamp(v * 0.018, 0, 0.17) * (q.down > 0 ? 0 : 1) + td[1] * tp, 0, clamp(-turn, -0.35, 0.35) + sw * 0.09 * glide - td[0] * tp - dv); a.t.position.y = 0;
      a.boots.forEach((b, k) => { const s = k ? 1 : -1, ph = Math.max(0, sw * s); b.position.z = (a.goalie ? 0.1 : 0) - ph * 0.27 * glide; b.rotation.y = s * (0.12 + ph * 0.55 * glide); b.position.y = (q.down > 0 ? 0.3 * a.tip : 0); b.visible = !(a.goalie && q.dive > 0); });
      // stick: carry, wind up, follow through
      const so = a.stick; let sx = 0, sYaw = 0; if (q.charge >= 0) { sx = -0.5 - q.charge * 1.25; sYaw = -0.4; } else if (q.arm) { sx = -1.5 + Math.sin(T * 40) * 0.05; sYaw = -0.5; } else if (q.swing < 0.32) { const w = q.swing / 0.32; sx = Math.sin(w * 3.14) * 1.15 * (1 - w * 0.3); sYaw = 0.7 * Math.sin(w * 3.14); } else if (i === f.own) { sYaw = Math.sin(f.t * 9 + i) * 0.16; } if (a.hop > 0) { sx = -2.4 + Math.sin(T * 12) * 0.3; } so.rotation.x = lerp(so.rotation.x, sx, 1 - Math.exp(-34 * dt)); so.rotation.y = lerp(so.rotation.y, sYaw, 1 - Math.exp(-30 * dt));
      if (a.pads) { a.pads.scale.x = lerp(a.pads.scale.x, q.dive > 0 ? 1.3 : 1, 1 - Math.exp(-20 * dt)); }
      if (f.state !== "goal" && mode === "play" && a.ud.mood === "happy" && a.hop <= 0) setMood(a.m, "open");
      // skate marks and spray
      if (v > 1.2 && y < 0.3) { const rx = q.fz * 0.3, rz = -q.fx * 0.3, l = [q.x - rx, q.z - rz], r = [q.x + rx, q.z + rz], sl = Math.abs(loc(q.vx, q.vz)[0]), w = 0.017 + sl * 0.012; if (a.fl) { if (sw < 0.25 || sl > 2) mark(a.fl[0], a.fl[1], l[0], l[1], w, 0.3 + sl * 0.03); if (sw > -0.25 || sl > 2) mark(a.fr[0], a.fr[1], r[0], r[1], w, 0.3 + sl * 0.03); } a.fl = l; a.fr = r; if (sl > 3 && Math.random() < dt * 45) pop(q.x, 0.06, q.z, 2, { c: snowC, size: 0.16, s1: 1.6, u1: 2.6, vx: q.vx * 0.55, vz: q.vz * 0.55, life: 0.5 }); if (q.fast && Math.random() < dt * 20) pop(q.x - q.fx * 0.7, 0.1, q.z - q.fz * 0.7, 1, { c: snowC, size: 0.2, s1: 1, u1: 1.5 }); } else a.fl = a.fr = null;
      a.px = q.x; a.pz = q.z;
    });
    // rings under the squish you steer and the one about to get the puck
    for (let t = 0; t < 2; t++) { const r = rings[t], q = f.p[f.ctl[t]]; r.visible = !!q && mode === "play"; if (q) { r.position.x = q.x; r.position.z = q.z; r.rotation.z = T * 0.9; r.scale.setScalar(1 + Math.sin(T * 6) * 0.03); } }
    const tq = f.p[f.to]; target.visible = !!tq && mode === "play"; if (tq) { target.position.x = tq.x; target.position.z = tq.z; target.rotation.z = -T * 5; const near = clamp(1 - Math.hypot(f.k[0] - tq.x, f.k[2] - tq.z) / 9, 0, 1); target.scale.setScalar(1.45 - near * 0.5); target.material.color.copy(tq.arm ? hot("#ffb21f", 2.6) : hot("#ffffff", 1)); }
    const k = f.k, sp = Math.hypot(k[3], k[4]), pf = puck.userData; pf.fall = Math.max(0, (pf.fall || 0) - dt * 4); puck.visible = mode !== "title"; const waiting = f.state === "faceoff" && !o.dropped; puck.position.set(k[0], k[1] + 0.09 + (waiting ? 2.2 : pf.fall * 2.2), k[2]); puck.rotation.set(k[1] > 0.1 ? Math.sin(T * 30) * 0.3 : 0, T * 9, 0); halo.position.x = k[0]; halo.position.z = k[2]; halo.visible = puck.visible;
    if (sp > 17 && f.own < 0) { trail.push([k[0], k[1] + 0.1, k[2], 0]); } for (let i = trail.length - 1; i >= 0; i--) { trail[i][3] += dt * 4.2; if (trail[i][3] > 1) trail.splice(i, 1); }
    nets.forEach((q) => { q.v += (-q.u.w * 190 - q.v * 7) * dt; q.u.w = clamp(q.u.w + q.v * dt, -0.4, 0.8); q.on = Math.max(0, q.on - dt); const b = q.on > 0 ? 0.55 + 0.45 * Math.sin(T * 13) : 0; q.lamp.material.color.setRGB(0.35 + b * 7, 0.03 + b * 0.5, 0.06 + b * 0.6); q.gl.material.opacity = b * 0.75; });
    sparks.begin(); for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; q.t += dt; if (q.t > q.l) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; } const dr = Math.exp(-q.d * dt); q.vx *= dr; q.vz *= dr; q.vy = q.vy * dr - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.04) { q.y = 0.04; q.vy *= -0.3; } const u = 1 - q.t / q.l; sparks.put(q.x, q.y, q.z, q.r * (0.5 + u * 0.5), q.c, Math.min(1, u * 2), q.k, q.w * q.t); }
    const tc = trail.hot === 2 ? hot("#ffc23a", 3.4) : trail.hot ? hot("#ff8a3a", 2.6) : hot("#9fd4ff", 1.1); trail.forEach((q) => sparks.put(q[0], q[1], q[2], (trail.hot ? 0.75 : 0.42) * (1 - q[3] * 0.7), tc, (1 - q[3]) * 0.6, 0, 0));
    if (f.crowd > 0.55 && Math.random() < f.crowd * 0.5) { const q = fans[Math.random() * fans.length | 0]; sparks.put(q[0], q[1] + 0.6, q[2], rnd(0.8, 1.8), hot("#ffffff", 6), 1, 0, 0); } sparks.end();
    fanM.uniforms.T.value = T; fanM.uniforms.E.value = lerp(fanM.uniforms.E.value, f.crowd, 1 - Math.exp(-4 * dt)); camera(f, dt, o);
    if (mN) { for (let i = mN * 18; i < MAXM * 18; i++) mPos[i] = 0; mGeo.attributes.position.needsUpdate = mGeo.attributes.color.needsUpdate = true; mGeo.setDrawRange(0, mN * 6); R.setRenderTarget(marksRT); R.render(mScene, mCam); R.setRenderTarget(null); }
    if (reflRT) { // the world mirrored in the ice
      rCam.fov = cam.fov; rCam.aspect = cam.aspect; rCam.near = cam.near; rCam.far = cam.far; rCam.projectionMatrix.copy(cam.projectionMatrix); rCam.position.set(tmpA.x, -tmpA.y, tmpA.z); rCam.up.set(0, -1, 0); rCam.lookAt(camT.x, -camT.y, camT.z); rCam.updateMatrixWorld(); rM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(rCam.projectionMatrix).multiply(rCam.matrixWorldInverse);
      const hide = [ice, floor, halo, target, rings[0], rings[1], glass], was = hide.map((q) => q.visible); hide.forEach((q) => { q.visible = false; }); P.forEach((q) => { const fur = q.ud.inner.children[1]; if (fur && fur.isInstancedMesh) fur.visible = false; }); R.setRenderTarget(reflRT); R.setClearColor(0x0b0620, 1); R.clear(); const sa = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.render(scene, rCam); R.shadowMap.autoUpdate = sa; R.setRenderTarget(null); hide.forEach((q, i) => { q.visible = was[i]; }); P.forEach((q) => { const fur = q.ud.inner.children[1]; if (fur && fur.isInstancedMesh) fur.visible = true; });
    }
    st.render([{ scene, cam }], dt);
  }
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; aspect = w / h; cam.aspect = aspect; cam.updateProjectionMatrix(); st.size(w, h); if (reflRT) reflRT.setSize(Math.max(2, st.w >> 1), Math.max(2, st.h >> 1)); snapCam = true; }
  resize();
  return { draw, resize, setTeams, cleanIce, studio: st, lite: LITE, setLite, canvas, snap: () => { snapCam = true; }, clearFx: () => { parts.length = 0; trail.length = 0; P.forEach((a) => { a.hop = 0; a.da = a.dv = a.rip = 0; a.fresh = true; setMood(a.m, "open"); }); }, P: () => P };
}

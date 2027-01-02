/* Squish Hockey: the picture. Draws frames from hockey-sim.js (live or recorded, so replays squish exactly the same way).
   The squish: every plush carries springs (squash, bend, a dent with a direction, a ripple) that are driven by what
   happens to it, and a vertex shader bends the body, its fur and its jersey together.
   hockey-arena.js is the building and the ice, hockey-kit.js the uniforms and gear, hockey-anim.js how they move. */
import { THREE, Studio, LITE, setLite, M, makeEnv, canvasTex, glowDecal, hot, clamp, lerp, rnd, Sparks } from "studio";
import { getLook, plushMesh, setMood } from "plush";
import { RINK } from "./hockey-sim.js";
import { createArena } from "./hockey-arena.js";
import { jerseyGeo, jerseyTex, cloth, makeKit, tube, aim, hide, STICK } from "./hockey-kit.js";
import { newPose, pose } from "./hockey-anim.js";
const { W, L, GZ } = RINK, V3 = THREE.Vector3;

/* ---------------- soft bodies ---------------- */
const SOFT = `
  { vec3 q = transformed; float d = dot(q, uDent.xyz), a = uDent.w;
    float over = max(0.0, d - (0.5 - a)); q -= uDent.xyz * over * 0.92;
    vec3 side = q - uDent.xyz * dot(q, uDent.xyz); q += side * a * 0.75 * smoothstep(-0.35, 0.3, d);
    float h = clamp(q.y + 0.5, 0.0, 1.6); q.xz += uBend * h * h; q.y -= dot(uBend, uBend) * h * 0.4;
    q += normal * sin(q.y * 15.0 + q.x * 7.0 - uRip.y) * uRip.x;
    #ifdef HEM
    float lo = smoothstep(0.34, 0.12, uv.y) * step(0.1, uv.y); q += normal * lo * (sin(uv.x * 44.0 + uRip.y * 0.5) * 0.5 + sin(uv.x * 25.0 - uRip.y * 0.8)) * uHem; q.xz += uBend * lo * 0.35;
    #endif
    transformed = q; }
  #include <project_vertex>`;
const UNDER = `#include <begin_vertex>
  { float cb = pow((1.0 - position.z / max(length(position.xz), 0.001)) * 0.5, 0.8), cy = -0.195 + 0.42 * cb, sz = pow(abs(2.0 * position.x), 2.25) + pow(abs(2.0 * position.z), 2.1) + pow(abs(2.0 * position.y), position.y < 0.0 ? 2.6 : 2.2); vUnder = step(position.y, cy + 0.004) * step(sz, 1.25); }`;
function soften(mat, u, hem) {
  const was = mat.onBeforeCompile, fur = !!(mat.defines && "FUR_SHELL" in mat.defines); if (hem) mat.defines = Object.assign(mat.defines || {}, { HEM: "" });
  mat.onBeforeCompile = (sh, r) => { if (was) was.call(mat, sh, r); Object.assign(sh.uniforms, u); sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform vec4 uDent; uniform vec2 uBend, uRip; uniform float uHem;").replace("#include <project_vertex>", SOFT);
    if (fur) { sh.vertexShader = sh.vertexShader.replace("uniform float uHem;", "uniform float uHem; varying float vUnder;").replace("#include <begin_vertex>", UNDER); sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vUnder;").replace("#include <clipping_planes_fragment>", "if (vUnder > 0.5) discard;\n#include <clipping_planes_fragment>"); } };
  mat.customProgramCacheKey = () => (hem ? "squish-hem" : fur ? "squish-fur" : "squish-soft"); return mat;
}

/* ---------------- ribbons: puck trail and stick swooshes ---------------- */
const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
class Ribbons {
  constructor(max) {
    this.max = max; this.pos = new Float32Array(max * 18); this.col = new Float32Array(max * 24); this.edge = new Float32Array(max * 6); const g = this.g = new THREE.BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage)); at("position", this.pos, 3); at("rgba", this.col, 4); at("edge", this.edge, 1);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: "attribute vec4 rgba; attribute float edge; varying vec4 c; varying float e; void main(){ c = rgba; e = edge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: "varying vec4 c; varying float e; void main(){ float k = 1.0 - e * e; gl_FragColor = vec4(c.rgb, c.a * k * k); }" })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.n = 0; this.d = new V3(); this.s = new V3(); this.v = new V3();
  }
  begin() { this.n = 0; }
  quad(a, b, color) { // rows of [x, y, z, x, y, z, alpha]
    if (this.n >= this.max) return; const o = this.n * 18, c = this.n * 24, k = this.n * 6; [[a, 0], [a, 3], [b, 0], [b, 0], [a, 3], [b, 3]].forEach(([e, j], m) => { for (let q = 0; q < 3; q++) this.pos[o + m * 3 + q] = e[j + q]; this.col[c + m * 4] = color.r; this.col[c + m * 4 + 1] = color.g; this.col[c + m * 4 + 2] = color.b; this.col[c + m * 4 + 3] = e[6]; this.edge[k + m] = j ? 1 : -1; }); this.n++;
  }
  line(pts, cam, width, color, alpha) { // pts: [x, y, z, age 0..1], oldest first: a soft line that always faces the camera
    let px = null; for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], p = pts[i]; this.d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); this.v.set(cam.position.x - p[0], cam.position.y - p[1], cam.position.z - p[2]); this.s.crossVectors(this.d, this.v).normalize(); if (!isFinite(this.s.x)) this.s.set(1, 0, 0);
      const k = i / Math.max(1, pts.length - 1), w = width * (0.2 + 0.8 * k) * 1.35, q = [p[0] + this.s.x * w, p[1] + this.s.y * w, p[2] + this.s.z * w, p[0] - this.s.x * w, p[1] - this.s.y * w, p[2] - this.s.z * w, alpha * k * k * (1 - p[3])]; if (px) this.quad(px, q, color); px = q; }
  }
  sweep(pts, color, alpha) { // pts: [heel x y z, toe x y z, age]: the surface a stick blade sweeps through the air, smoothed between frames
    const n = pts.length; let px = null; for (let i = 0; i < n - 1; i++) { const A = pts[Math.max(0, i - 1)], B = pts[i], C = pts[i + 1], D = pts[Math.min(n - 1, i + 2)], m = clamp(Math.ceil(Math.hypot(C[3] - B[3], C[4] - B[4], C[5] - B[5]) / 0.16), 1, 9);
      for (let j = px ? 1 : 0; j <= m; j++) { const t = j / m, q = []; for (let c = 0; c < 6; c++) q.push(cat(A[c], B[c], C[c], D[c], t)); const k = (i + t) / (n - 1); q.push(alpha * k * (1 - lerp(B[6], C[6], t))); if (px) this.quad(px, q, color); px = q; } }
  }
  end() { this.g.setDrawRange(0, this.n * 6); ["position", "rgba", "edge"].forEach((k) => { this.g.attributes[k].needsUpdate = true; }); this.mesh.visible = this.n > 0; }
}

/* ---------------- depth of field for replays and close-ups (off while you play) ---------------- */
function addFocus(st) { // half-size copy of the picture (alpha: how blurred each spot should be), then one soft round blur of it
  const u = { dz: { value: st.black }, dof: { value: new THREE.Vector4(1, 160, 20, 0) }, sd: { value: st.black } }, out = st.mOut, mk = () => new THREE.WebGLRenderTarget(4, 4, { type: st.type, depthBuffer: false }), small = mk(), soft = mk(); u.sd.value = soft.texture;
  const COC = "uniform sampler2D dz; uniform vec4 dof; float coc(vec2 uv){ float z = texture2D(dz, uv).x; z = dof.x * dof.y / (dof.y - z * (dof.y - dof.x)); float d = 1.0 - dof.z / z; return clamp(((d < 0.0 ? -d * 0.45 : d) - 0.14) * 1.7, 0.0, 1.0) * dof.w; }", mat = (frag, uni) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: uni, vertexShader: out.vertexShader, fragmentShader: "varying vec2 vUv; uniform sampler2D t; " + frag });
  const pre = mat(COC + "void main(){ gl_FragColor = vec4(min(texture2D(t, vUv).rgb, vec3(5.0)), coc(vUv)); }", { t: { value: null }, dz: u.dz, dof: u.dof });
  const blur = mat("uniform float asp; void main(){ vec4 c0 = texture2D(t, vUv); vec3 s = c0.rgb; float w = 1.0; for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + 0.5) / 16.0), a = float(i) * 2.39996; vec4 c = texture2D(t, vUv + vec2(cos(a) * asp, sin(a)) * r * 0.0095); float k = smoothstep(r - 0.3, r + 0.1, c.a); s += c.rgb * k; w += k; } gl_FragColor = vec4(s / w, 1.0); }", { t: { value: small.texture }, asp: { value: 1 } });
  Object.assign(out.uniforms, u); out.fragmentShader = out.fragmentShader.replace("vec3 S(vec2 uv){", "uniform sampler2D sd; " + COC + "\n vec3 S(vec2 uv){").replace("else h = S(vUv);", "else h = S(vUv); if (dof.w > 0.01) h = mix(h, texture2D(sd, vUv).rgb, smoothstep(0.03, 0.3, coc(vUv)));"); out.needsUpdate = true;
  const pass = st.pass.bind(st); st.pass = (m, target) => { if (m === out && u.dof.value.w > 0.01) { const a = st.w >> 1, b = st.h >> 1; if (soft.width !== a || soft.height !== b) { small.setSize(a, b); soft.setSize(a, b); } pre.uniforms.t.value = st.main.texture; blur.uniforms.asp.value = st.h / st.w; pass(pre, small); pass(blur, soft); } pass(m, target); }; return u;
}

export async function createView(host) {
  const canvas = document.createElement("canvas"); canvas.className = "gl"; host.prepend(canvas);
  const st = new Studio(canvas, { aoRadius: 0.55, aoPower: 1.05, bloom: 0.4, threshold: 1.3, exposure: 0.95, saturation: 1.15, contrast: 1.07, vignette: 0.3, maxRatio: LITE ? 1.4 : window.devicePixelRatio >= 1.5 ? 1.75 : 1 }), R = st.renderer, useAO = st.o.ao, focus = useAO ? addFocus(st) : null;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#0b0620"); scene.fog = new THREE.Fog("#0d0726", 70, 130);
  scene.environment = makeEnv(R, { top: "#dfe8ff", mid: "#6a62b8", low: "#a9b8dd", key: "#fff6ea", left: "#ff8fd0", right: "#7fdcff", power: 0.62 });
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 160);
  const hemi = new THREE.HemisphereLight("#eaf2ff", "#b4c6e8", 0.8); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff4e4", 2.1); sun.castShadow = true; sun.shadow.mapSize.setScalar(LITE ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 5, far: 60 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4; scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight("#8fb8ff", 0.8); rim.position.set(8, 9, -16); scene.add(rim);
  const arena = await createArena({ scene, R, st, env: scene.environment }), nets = arena.nets;

  /* ---- puck, rings, particles ---- */
  const puck = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.08], [0.24, -0.08], [0.275, -0.05], [0.28, 0], [0.275, 0.05], [0.24, 0.08], [0, 0.08]].map((p) => new THREE.Vector2(p[0], p[1])), 32), new THREE.MeshStandardMaterial({ color: "#100d1a", roughness: 0.4 })); puck.castShadow = true; scene.add(puck);
  const logo = new THREE.Mesh(new THREE.CircleGeometry(0.19, 28), new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTex(128, 128, (c) => { c.fillStyle = "#100d1a"; c.fillRect(0, 0, 128, 128); c.strokeStyle = "#5c2347"; c.lineWidth = 7; c.beginPath(); c.arc(64, 64, 56, 0, 7); c.stroke(); c.fillStyle = "#8a6a2a"; c.font = "66px Bungee,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("S", 64, 68); }) })); logo.rotation.x = -Math.PI / 2; logo.position.y = 0.082; puck.add(logo);
  const halo = glowDecal("#3aa0ff", 1.9, 0.35); halo.position.y = 0.02; scene.add(halo);
  const ringTex = (fn) => canvasTex(256, 256, fn), ringMesh = (tex, size, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, color: col, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.025; m.renderOrder = 2; scene.add(m); return m; };
  const starT = ringTex((c) => { c.translate(128, 128); c.lineJoin = "round"; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 66 : 118; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.lineWidth = 15; c.strokeStyle = "#fff"; c.stroke(); c.globalAlpha = 0.28; c.fillStyle = "#fff"; c.fill(); });
  const dashT = ringTex((c) => { c.translate(128, 128); c.strokeStyle = "#fff"; c.lineWidth = 15; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(0, 0, 108, i * Math.PI / 4, i * Math.PI / 4 + 0.5); c.stroke(); } });
  const rings = [ringMesh(starT, 2.9, "#ffe14a"), ringMesh(starT, 2.9, "#6effa8")], target = ringMesh(dashT, 2.7, "#ffffff");
  const sparks = new Sparks(900); scene.add(sparks.mesh); const parts = [], conf = ["#ff3f8e", "#ffd166", "#5fe3ff", "#8dff8a", "#b18cff", "#ffffff"].map((c) => hot(c, 1)), snowC = hot("#ffffff", 0.95);
  const pop = (x, y, z, n, o) => { for (let i = 0; i < n && parts.length < 800; i++) { const a = Math.random() * 6.283, s = rnd(o.s0 || 1, o.s1 || 5); parts.push({ x, y, z, vx: Math.cos(a) * s + (o.vx || 0), vz: Math.sin(a) * s + (o.vz || 0), vy: rnd(o.u0 === undefined ? 1 : o.u0, o.u1 || 5), g: o.g === undefined ? 12 : o.g, l: rnd(0.5, 1) * (o.life || 0.7), t: 0, r: rnd(0.6, 1.3) * (o.size || 0.25), c: Array.isArray(o.c) ? o.c[Math.random() * o.c.length | 0] : o.c, k: o.kind || 0, w: rnd(-6, 6), d: o.drag || 1, soft: o.soft }); } };
  const sprayC = [hot("#ffffff", 1.35), hot("#ffffff", 1.35), hot("#b4d8ff", 1), hot("#86bdf5", 0.95)], trail = [], ribbons = new Ribbons(700); scene.add(ribbons.mesh);
  const blobT = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 6, 64, 64, 62); g.addColorStop(0, "rgba(20,30,70,.9)"); g.addColorStop(0.45, "rgba(20,30,70,.45)"); g.addColorStop(1, "rgba(20,30,70,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  const SH = [[0.75, 0.35], [-0.8, 0.4], [0.1, -0.85], [0, 0]], blobs = new THREE.InstancedMesh((() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })(), new THREE.MeshBasicMaterial({ map: blobT, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), 12 * SH.length); blobs.frustumCulled = false; blobs.renderOrder = 0; scene.add(blobs); // arenas light the ice from all sides, so everyone has several faint shadows

  /* ---- squishes ---- */
  let P = [], kits = [], teams = null, shake = 0, T = 0, mode = "play", intro = 0;
  const camP = new V3(0, 30, 20), camT = new V3(0, 0, 0); let aspect = 1.6, snapCam = true; const BASE = 0.34, INTRO = 1.05, inP = new V3(8.5, 3, 14), inT = new V3(0, 8.2, -4);
  async function setTeams(tm, n) {
    P.forEach((o) => scene.remove(o.g, o.disc)); kits.forEach((k) => k.dispose()); P = []; const ringT = canvasTex(256, 256, (c) => { const g = c.createRadialGradient(128, 128, 70, 128, 128, 126); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.35, "rgba(255,255,255,.25)"); g.addColorStop(0.72, "rgba(255,255,255,1)"); g.addColorStop(0.86, "rgba(255,255,255,.9)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 256, 256); }), discM = tm.map((q) => new THREE.MeshBasicMaterial({ map: ringT, color: q.color, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    teams = tm; mode = "play"; snapCam = true; rings[0].material.color.copy(hot("#ffe14a", 1.25)); rings[1].material.color.copy(hot("#7dffb8", 1.2)); await arena.setTeams(tm); kits = tm.map((t) => makeKit(t, n + 1, scene));
    const jobs = []; for (let t = 0; t < 2; t++) for (let i = 0; i <= n; i++) jobs.push([t, i]);
    P = await Promise.all(jobs.map(async ([t, i]) => {
      const sq = tm[t].squishes[i], look = await getLook(sq, ["open", "happy"]), u = { uDent: { value: new THREE.Vector4(0, 0, 1, 0) }, uBend: { value: new THREE.Vector2() }, uRip: { value: new THREE.Vector2() }, uHem: { value: 0 } }, m = plushMesh(look, { fur: true, own: true }), ud = m.userData, goalie = i === 0; ud.mats.forEach((k) => { soften(k, u); if (LITE) k.color.setScalar(1.75); });
      const s = goalie ? 1.95 / ud.w : 1.62 / Math.sqrt(ud.w), g = new THREE.Group(), t2 = new THREE.Group(); t2.rotation.order = "ZXY"; m.scale.setScalar(s); const h = ud.h * s; m.position.y = h / 2 + BASE; t2.add(m); g.add(t2); scene.add(g); setMood(m, "open");
      const jm = soften(cloth(jerseyTex(tm[t], String(goalie ? 1 : tm[t].nums[i]), sq.name.split(" ")[0].toUpperCase(), i === 1 ? "C" : i === 4 ? "A" : ""), [64, 22]), u, true), j = new THREE.Mesh(jerseyGeo(), jm); j.castShadow = false; j.receiveShadow = true; ud.inner.add(j);
      const disc = new THREE.Mesh(new THREE.PlaneGeometry(goalie ? 2.7 : 2.2, goalie ? 2.7 : 2.2), discM[t]); disc.rotation.x = -Math.PI / 2; disc.renderOrder = 1; scene.add(disc);
      return { disc, g, t: t2, m, u, h, w: ud.w * s, s, ud, goalie, team: t, n: i, kit: kits[t], pose: newPose(), swoosh: [], sq: 1, sv: 0, bx: 0, bz: 0, bvx: 0, bvz: 0, da: 0, dv: 0, dx: 0, dz: 1, rip: 0, rph: 0, yaw: null, lvx: 0, lvz: 0, tip: 0, tx: 0, tz: 1, hop: 0, px: 0, pz: 0, feet: [new V3(), new V3()], fresh: true };
    }));
    kits.forEach((k) => { hide(k.stick, 0); hide(k.glove, 0); hide(k.glove, 1); });
    if (R.compileAsync) { place(camP, camT); try { R.setRenderTarget(st.main); const built = R.compileAsync(scene, cam); R.setRenderTarget(null); await built; } catch (e) { R.setRenderTarget(null); } } // built for the picture they are drawn into, so the first frame doesn't build them again
    setTimeout(arena.fill, 60);
  }
  const worldDent = (o, nx, nz, v) => { o.dx = nx; o.dz = nz; o.da = Math.max(o.da, clamp(v * 0.35, 0, 0.3)); o.dv += v * 3.2; o.rip = Math.max(o.rip, clamp(v * 0.05, 0, 0.045)); };
  function react(e, f) {
    const o = P[e.id], q = P[e.to];
    if (e.type === "hit") { const v = clamp(e.v / 11, 0.35, 1.2); worldDent(q, -e.nx, -e.nz, v); worldDent(o, e.nx, e.nz, v * 0.6); q.sv -= 7 * v; q.tx = e.nx; q.tz = e.nz; shake = Math.max(shake, 0.28 * v); pop(e.x, 0.9, e.z, e.big ? 16 : 8, { s0: 2, s1: 7, u0: 1, u1: 6, c: [hot("#ffe27a", 2.4), hot("#ffffff", 1.6)], kind: 1, size: 0.42, life: 0.6 }); pop(e.x, 0.1, e.z, 14, { c: snowC, size: 0.2, s1: 4, u1: 3 }); if (e.big) { st.shock = 0.35; arena.cheer(o.team, 0.35); } }
    else if (e.type === "bump") { const v = clamp(e.v / 18, 0.05, 0.5); worldDent(o, e.nx, e.nz, v); worldDent(q, -e.nx, -e.nz, v); }
    else if (e.type === "board") { worldDent(o, e.nx, e.nz, clamp(e.v / 11, 0.2, 1)); o.sv -= 2; shake = Math.max(shake, e.v * 0.008); }
    else if (e.type === "glass") { pop(e.x, 2, e.z, 46, { s0: 0.5, s1: 5, u0: -1, u1: 5, c: [hot("#dff4ff", 1.8), hot("#9fdcff", 1.4)], kind: 3, size: 0.17, life: 1.5 }); shake = 0.5; }
    else if (e.type === "pass") { o.pose.kind = "pass"; o.sv += 1.5; pop(e.x, 0.06, e.z, 3, { c: snowC, size: 0.13, s1: 2, u1: 1.4 }); trail.hot = 0; }
    else if (e.type === "catch" || e.type === "faceoffwin") { if (o) { o.pose.recv = 0.22; o.sv -= 1.6; } }
    else if (e.type === "shot") { const big = e.kind === "ot" || e.kind === "slap"; if (o) { o.pose.kind = e.kind; o.sv += big ? 6 : 3; o.rip = big ? 0.03 : 0.012; } pop(e.x, 0.1, e.z, big ? 12 : 5, { c: snowC, size: 0.17, s1: 3, u1: 2.5 }); trail.hot = e.kind === "ot" ? (e.perfect ? 2 : 1) : 0; }
    else if (e.type === "onetimer") { pop(f.k[0], 0.4, f.k[2], e.perfect ? 26 : 12, { c: [hot("#ffd14a", 3), hot("#ff7a3a", 2.4)], kind: 1, size: 0.4, s1: 7, u1: 4 }); shake = Math.max(shake, 0.22); st.shock = e.perfect ? 0.5 : 0.25; }
    else if (e.type === "save") { const d = Math.hypot(e.x - o.g.position.x, e.z - o.g.position.z) || 1; worldDent(o, (e.x - o.g.position.x) / d, (e.z - o.g.position.z) / d, clamp(e.v / 24, 0.25, 1)); pop(e.x, 0.5, e.z, 10, { c: snowC, size: 0.2, s1: 3 }); if (e.big) { shake = Math.max(shake, 0.16); arena.cheer(o.team, 0.5); } }
    else if (e.type === "post") { pop(e.x, e.y || 0.5, e.z, 12, { c: hot("#ffb0b8", 3), size: 0.16, s1: 6 }); nets[e.z > 0 ? 1 : 0].v += 2; }
    else if (e.type === "block") { const v = clamp(e.v / 26, 0.3, 1), d = Math.hypot(e.x - o.px, e.z - o.pz) || 1; worldDent(o, (e.x - o.px) / d, (e.z - o.pz) / d, v); }
    else if (e.type === "wrap") { o.sv += 4; o.rip = 0.02; }
    else if (e.type === "goal") { const n = nets[e.z > 0 ? 1 : 0]; n.u.set(clamp(e.x * e.z, -1.5, 1.5), 0.6, 1.3, 0); n.v = 11; n.on = 4.2; arena.goal(e.team, teams[P[e.by].team].squishes[P[e.by].n].id); if (Math.random() < 0.75) arena.pop(e.z > 0 ? 1 : 0); shake = 0.35; st.shock = 0.5; for (let i = 0; i < 5; i++) pop(rnd(-8, 8), rnd(5, 9), e.z * rnd(14, 24), 34, { c: conf, kind: 3, size: 0.2, s1: 5, u0: 0, u1: 6, g: 3.2, drag: 1.6, life: 3.4 }); pop(e.x, 0.6, e.z * GZ, 24, { c: [hot("#ffe27a", 2.6), hot("#ff6fb2", 2)], kind: 1, size: 0.45, s1: 8, u1: 6 }); P.forEach((o) => { if (o.team === e.team) { setMood(o.m, "happy"); o.hop = 4; } }); }
    else if (e.type === "drop") { puck.userData.fall = 1; }
    else if (e.type === "arm") { o.sv -= 3; }
  }


  function place(p, t) { cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(t); cam.updateMatrixWorld(); }
  const tmpA = new V3(), tmpB = new V3();
  function camera(f, dt, o) {
    const k = f.k, tn = Math.tan(cam.fov * Math.PI / 360), wide = aspect > 1.15, half = wide ? Math.min(14.2, 8.2 * aspect) : lerp(7.6, 10.5, clamp((aspect - 0.6) / 0.55, 0, 1)); let pos = tmpA, tar = tmpB, rate = 4.2, fz = 0, blur = 0;
    if (mode === "replay") { const s = o.gz, a = o.rt || 0, sd = o.gx > 0 ? -1 : 1; pos.set(sd * (9.4 - a * 3.4), 4.7 + a * 1.6, s * (GZ - 11.8 + a * 3)); tar.set(clamp(k[0], -5, 5) * 0.6, 0.9, lerp(k[2], s * GZ, 0.55)); rate = 3.4; cam.fov = aspect < 1 ? 56 : 42; blur = 1; }
    else if (mode === "goal") { const q = f.p[o.by], s = q.z < 0 ? -1 : 1; pos.set(q.x * 0.6 + Math.sin(T * 0.5) * 2, 3.3, q.z - s * 10); tar.set(q.x, 1.7, q.z); rate = 2.6; cam.fov = aspect < 1 ? 46 : 36; blur = 0.9; } // from centre ice, so you see faces, the red light and the crowd
    else if (mode === "free") { pos.set(...o.p); tar.set(...o.t); cam.fov = o.fov || 30; rate = 400; }
    else if (mode === "title") { const a = T * 0.1; pos.set(Math.sin(a) * 15.5 * 0.72, 4.3 + Math.sin(T * 0.17) * 1.3, Math.cos(a) * 20); tar.set(Math.sin(a + 2.6) * 2, 2.5, Math.cos(a + 2.6) * 3); cam.fov = aspect < 1 ? 56 : 42; rate = 9; blur = 0.55; }
    else { cam.fov = 30; const tp = Math.tan(30 * Math.PI / 360), d = half / (tp * aspect), lead = clamp(k[4] * 0.16, -3.2, 3.2), low = aspect < 0.8 ? 6 : 0, tz = clamp(k[2] + lead, -L + (wide ? 8.5 : 11), L - (wide ? 7 : 8)) + low, tx = clamp(k[0] * 0.75, -Math.max(0, W + 1 - half), Math.max(0, W + 1 - half)); tar.set(tx, 0, tz); pos.set(tx * 0.94, d * 0.765, tz + d * 0.644); rate = f.state === "faceoff" ? 3 : 4.6; }
    if (intro > 0 && mode === "play") { const u = 1 - intro / INTRO, k = u * u * (3 - 2 * u); intro = Math.max(0, intro - dt); pos.lerp(inP, 1 - k); tar.lerp(inT, 1 - k); cam.fov = lerp(46, 30, k); snapCam = true; } // swoop from the scoreboard up to the lights, done before the puck can drop
    void tn; const e = snapCam ? 1 : 1 - Math.exp(-rate * dt); snapCam = false; camP.lerp(pos, e); camT.lerp(tar, e); cam.updateProjectionMatrix(); shake *= Math.exp(-7 * dt); tmpA.copy(camP); tmpA.x += Math.sin(T * 71) * shake; tmpA.y += Math.cos(T * 83) * shake; place(tmpA, camT);
    if (focus) { const d = focus.dof.value; fz = mode === "replay" ? tmpB.set(k[0], 0.6, k[2]).distanceTo(tmpA) : camT.distanceTo(tmpA); d.set(cam.near, cam.far, lerp(d.z, fz, e === 1 ? 1 : 1 - Math.exp(-6 * dt)), blur); focus.dz.value = st.main && st.main.depthTexture || st.black; }
    sun.target.position.set(camT.x * 0.5, 0, clamp(camT.z - 1, -L + 13, L - 13)); sun.position.set(sun.target.position.x - 7, 27, sun.target.position.z - 8);
  }

  const mB = new THREE.Matrix4(), mF = new THREE.Matrix4(), qe = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, "YXZ"), one = new V3(0.86, 0.86, 0.86), vs = Array.from({ length: 14 }, () => new V3()), UP = new V3(0, 1, 0), refS = new V3(), fwd = new V3(), left = new V3();
  const radius = (a, y) => { const q = a.t.scale, hh = a.h * q.y, u = Math.abs((y - a.t.position.y - BASE * q.y) / hh * 2 - 1); return u >= 1 ? 0 : 0.565 * a.w * Math.max(q.x, q.z) * Math.pow(1 - Math.pow(u, 2.4), 0.45); }; // how wide the body is at this height
  const e0 = new V3(), mid = new V3(), out3 = [0, 0, 0];
  function clear(a, b, h) { // b: blade, h: top hand. Slide the shaft sideways until no part of it is inside the body
    for (let n = 0; n < 3; n++) { e0.subVectors(h, b).normalize().multiplyScalar(STICK).add(b); const dx = e0.x - b.x, dz = e0.z - b.z, t = clamp(-(b.x * dx + b.z * dz) / (dx * dx + dz * dz + 1e-6), 0.12, 1), x = b.x + dx * t, z = b.z + dz * t, y = lerp(b.y, e0.y, t), d = Math.hypot(x, z) || 0.01, need = radius(a, y) + 0.07 - d; if (need <= 0) return; const nx = x / d * need, nz = z / d * need, kb = (1 - t) * 0.8; h.x += nx; h.z += nz; b.x += nx * kb; b.z += nz * kb; }
  }
  function elbow(a, p, q, s) { // push the middle of an arm out past the body, or just let the elbow hang a little
    const gx = a.g.position.x, gz = a.g.position.z; mid.addVectors(p, q).multiplyScalar(0.5); const x = mid.x - gx, z = mid.z - gz, d = Math.hypot(x, z) || 0.01, need = Math.max(0.1, radius(a, mid.y - a.g.position.y) + 0.1 - d); out3[0] = x / d * need; out3[1] = -0.08; out3[2] = z / d * need; void s; return out3;
  }
  function dress(a, i) { // put skates, socks, sleeves, gloves, stick and pads where pose() wants them
    const o = a.pose, K = a.kit, n = a.n, G = a.g.matrix, tip = a.tip, [hip, ank, sh, hand, wr, dir, bl, tp, lo] = vs; a.g.updateMatrix(); a.t.updateMatrix(); mB.multiplyMatrices(G, a.t.matrix); fwd.set(0, 0, 1).transformDirection(G); left.set(1, 0, 0).transformDirection(G);
    for (let k = 0; k < 2; k++) { const f = o.feet[k], s = k ? 1 : -1, j = n * 2 + k; eu.set(f.pitch + tip * 0.9, f.yaw, -f.roll * 0.6); qe.setFromEuler(eu); hip.set(f.x, f.y + tip * 0.35, f.z); mF.compose(hip, qe, one); mF.premultiply(G); K.boot.setMatrixAt(j, mF); ank.set(0, 0.5, -0.07).applyMatrix4(mF); a.feet[k].set(0, 0, 0).applyMatrix4(mF); hip.set(s * 0.2 * a.w, BASE + 0.1 * a.h, 0).applyMatrix4(mB); tube(K.sock, j, hip, ank, 0.15, fwd); }
    bl.set(o.blade.x, o.blade.y, o.blade.z); tp.set(o.top.x, o.top.y, o.top.z); if (tip > 0) { bl.lerp(wr.set(1.0, 0.5, 0.7).applyMatrix4(a.t.matrix), tip); tp.lerp(dir.set(0.35, 0.8, 0.55).applyMatrix4(a.t.matrix), tip); } if (!a.goalie && tip <= 0) clear(a, bl, tp); bl.applyMatrix4(G); tp.applyMatrix4(G); if (tip > 0) { bl.y = Math.max(bl.y, 0.05); tp.y = Math.max(tp.y, 0.1); }
    dir.subVectors(tp, bl).normalize(); refS.copy(UP).multiplyScalar(0.8).addScaledVector(left, 0.5).addScaledVector(fwd, -0.25); if (a.goalie) { aim(K.gstick, 0, bl, dir, refS); } else aim(K.stick, n, bl, dir, refS); if (!a.bladeW) { a.bladeW = new V3(); a.heelW = new V3(); } a.heelW.copy(bl).addScaledVector(dir, 0.12); a.bladeW.copy(dir).multiplyScalar(-Math.cos(0.74)).add(wr.copy(refS).addScaledVector(dir, -refS.dot(dir)).normalize().multiplyScalar(Math.sin(0.74))).multiplyScalar(0.62).add(bl);
    lo.copy(bl).addScaledVector(dir, 0.72); wr.set(o.low.x, o.low.y, o.low.z).applyMatrix4(G); lo.lerp(wr, 1 - o.two);
    for (let k = 0; k < 2; k++) { // 0: top hand (or blocker), 1: bottom hand (or trapper)
      const s = k ? 1 : -1, j = n * 2 + k; sh.set(s * 0.455 * a.w, BASE + 0.43 * a.h, 0.03).applyMatrix4(mB); if (a.goalie) { const q = k ? o.trap : o.block; hand.set(q.x, q.y, q.z).applyMatrix4(tip > 0 ? mB : G); } else hand.copy(k ? lo : bl).addScaledVector(k ? wr.set(0, 0, 0) : dir, k ? 0 : 1.36);
      wr.subVectors(hand, sh).normalize(); ank.copy(hand).addScaledVector(wr, a.goalie ? -0.22 : -0.13); tube(K.sleeve, j, sh, ank, a.goalie ? 0.2 : 0.165, UP, K.bend, ...elbow(a, sh, ank, s)); if (!a.goalie) { wr.subVectors(ank, sh); wr.x -= out3[0] * 2.6; wr.y -= out3[1] * 2.6; wr.z -= out3[2] * 2.6; wr.normalize(); }
      if (!a.goalie) aim(K.glove, j, ank, wr, refS.copy(fwd).addScaledVector(UP, 0.6), 0.94);
      else { refS.copy(fwd); hip.copy(UP).addScaledVector(left, s * (k ? 0.5 : 0.25)).addScaledVector(fwd, -0.1); aim(k ? K.trap : K.block, -1, hand, hip, refS, 1); }
    }
    if (a.goalie) K.pads.forEach((m, k) => { const s = k ? 1 : -1, fl = o.fly; hip.set(s * lerp(0.36, 0.66, fl), lerp(0.45, 0.25, fl) + Math.max(0, Math.sin(o.ph + k * 3.14)) * 0.05 * o.eff, lerp(0.66, 0.74, fl)).applyMatrix4(G); dir.copy(UP).multiplyScalar(lerp(1, 0.12, fl)).addScaledVector(left, -s * fl).addScaledVector(fwd, -0.16 * (1 - fl)).normalize(); refS.copy(fwd).addScaledVector(left, s * 0.16); aim(m, -1, hip, dir, refS, 0.9); });
  }

  function draw(f, dt, o) {
    o = o || {}; if (o.mode && o.mode !== mode) { mode = o.mode; snapCam = o.snap !== false; if (mode === "play") { arena.calm(); arena.reset(); } } dt = Math.min(dt, 0.05); T += dt; f.ev.forEach((e) => react(e, f));
    const pile = mode === "play" ? 3 : mode === "goal" ? 8 : 6; P.forEach((q) => { const fur = q.ud.inner.children[1]; if (fur && fur.isInstancedMesh) fur.count = pile; }); // full fur for close-ups, a short pile from up high
    const n = Math.max(1, Math.ceil(dt / 0.009)), h = dt / n; let bi = 0;
    f.p.forEach((q, i) => {
      const a = P[i]; if (!a) return; const face = Math.atan2(q.fx, q.fz); if (a.yaw === null) a.yaw = face; if (a.fresh || Math.hypot(q.x - a.px, q.z - a.pz) > 3) { a.fresh = false; a.yaw = face; a.px = q.x; a.pz = q.z; a.lvx = q.vx; a.lvz = q.vz; a.fl = a.fr = null; a.swoosh.length = 0; }
      let dy = face - a.yaw; dy -= Math.round(dy / 6.28319) * 6.28319; a.yaw += dy * (1 - Math.exp(-26 * dt)); // a shooter spins to face the net; let the eye follow it
      const v = Math.hypot(q.vx, q.vz), cy = Math.sin(a.yaw), sy = Math.cos(a.yaw), loc = (x, z) => [x * sy - z * cy, x * cy + z * sy]; // world -> body space (left, forward)
      const axx = clamp((q.vx - a.lvx) / Math.max(dt, 1e-3), -60, 60), azz = clamp((q.vz - a.lvz) / Math.max(dt, 1e-3), -60, 60); a.lvx = q.vx; a.lvz = q.vz; const ac = loc(axx, azz);
      // what shape does the body want to be in right now?
      let want = 1; if (q.charge >= 0) want = 1 - 0.2 * q.charge - 0.05; if (q.arm) want = 0.8; if (q.wrap >= 0) want = 1.1; if (q.chk > 0) want = 0.9; if (q.down > 0) want = 0.62; if (a.goalie && q.dive > 0) want = 0.74; if (q.hold) want = 0.84; if (f.state === "faceoff" && !a.goalie) want = 0.93;
      for (let s = 0; s < n; s++) { // springs: squash, bend (the stuffing lags behind the base) and dent
        a.sv += ((want - a.sq) * 260 - a.sv * 13) * h; a.sq += a.sv * h; a.bvx += (-ac[0] * 1.15 - a.bx * 210 - a.bvx * 9) * h; a.bvz += (-ac[1] * 1.15 - a.bz * 210 - a.bvz * 9) * h; a.bx += a.bvx * h; a.bz += a.bvz * h; a.dv += (-a.da * 320 - a.dv * 15) * h; a.da += a.dv * h; a.rip *= Math.exp(-4.2 * h); a.rph += 26 * h; }
      a.sq = clamp(a.sq, 0.45, 1.45); a.bx = clamp(a.bx, -0.42, 0.42); a.bz = clamp(a.bz, -0.42, 0.42); const d = loc(a.dx, a.dz), u = a.u; u.uDent.value.set(d[0], 0, d[1], clamp(a.da, -0.12, 0.34)); u.uBend.value.set(a.bx, a.bz); u.uRip.value.set(a.rip, a.rph); u.uHem.value = clamp(v * 0.0016, 0, 0.016) + clamp(Math.abs(a.sv) * 0.004, 0, 0.02);
      const stretch = 1 + clamp(v * 0.006, 0, 0.07) + (q.chk > 0 ? 0.16 : 0) + (q.wrap >= 0 ? 0.22 * Math.sin(q.wrap * 3.14) : 0), inv = 1 / Math.sqrt(a.sq); a.t.scale.set(inv / Math.sqrt(stretch), a.sq, inv * stretch);
      if (q.down > 0) a.tip = Math.min(1, a.tip + dt * 7); else a.tip = Math.max(0, a.tip - dt * 4.5); a.hop = Math.max(0, a.hop - dt);
      const lv = loc(q.vx, q.vz), lp = loc(f.k[0] - q.x, f.k[2] - q.z), L1 = { x: lp[0], z: lp[1] }, pd = Math.hypot(lp[0], lp[1]), ang = Math.atan2(lp[0], lp[1]), P1 = a.pose, happy = a.hop > 0;
      pose(P1, q, { v, lat: lv[0], fwd: lv[1], ax: ac[0], az: ac[1], own: f.own === i, L: L1, state: f.state, happy, T: T + i * 0.37, look: Math.abs(ang) < 1.9 ? ang : 0, recv: f.to === i && pd < 5 ? 1 : 0, goalie: a.goalie, shot: a.goalie && (f.shot || Math.hypot(f.k[3], f.k[4]) > 12) && f.own < 0, dd: a.goalie ? Math.sign(loc(q.dd, 0)[0]) : 0, py: f.k[1] }, dt);
      let y = 0; if (happy) y += Math.abs(Math.sin(T * 7 + i)) * 0.7 * Math.min(1, a.hop); a.g.position.set(q.x, y, q.z); a.g.rotation.y = a.yaw; a.disc.position.set(q.x, 0.018, q.z); a.disc.visible = mode === "play";
      const td = loc(a.tx, a.tz), tp = Math.sin(a.tip * 1.57) * 1.15, dv = a.goalie && q.dive > 0 ? loc(q.dd, 0)[0] * Math.sin(Math.min(1, q.dive / 0.3) * 1.57) * 0.6 : 0; a.t.rotation.set(P1.lean + td[1] * tp, P1.twist, P1.roll - td[0] * tp - dv); a.t.position.set(P1.sway, P1.bob - P1.fly * 0.1, 0); dress(a, i);
      if (f.state !== "goal" && mode === "play" && a.ud.mood === "happy" && a.hop <= 0) setMood(a.m, "open");
      // several soft shadows
      if (i < 12) SH.forEach(([sx, sz], k) => { const big = k === 3 ? 1.9 : 1.75, r = a.w * big * (1 + y * 0.4); mF.makeScale(r * (k === 3 ? 1 : 0.92), 1, r * (k === 3 ? 0.9 : 0.92)); mF.setPosition(q.x + sx * (1 + y), 0.008 + k * 0.001, q.z + sz * (1 + y)); blobs.setMatrixAt(bi++, mF); });
      // the blade leaves a swoosh through a shot
      const fast = q.swing < 0.26 && !a.goalie && P1.kind !== "pass"; if (fast) a.swoosh.push([a.heelW.x, a.heelW.y, a.heelW.z, a.bladeW.x, a.bladeW.y, a.bladeW.z, 0]); a.swoosh.forEach((p) => { p[6] += dt * 5.5; }); while (a.swoosh.length && a.swoosh[0][6] > 1) a.swoosh.shift();
      // skates cut the ice: one line for each foot that is down, wide scrapes and spray on a stop
      if (v > 1.2 && y < 0.3 && q.down <= 0) { const sl = Math.abs(lv[0]), cut = P1.slide; [0, 1].forEach((k) => { const ft = P1.feet[k], p = a.feet[k], key = k ? "fr" : "fl", on = ft.y < 0.05, was = a[key]; if (on && was && mode !== "title") arena.mark(was[0], was[1], p.x, p.z, 0.016 + sl * 0.012 + ft.push * 0.012, 0.3 + sl * 0.035 + ft.push * 0.12); a[key] = on ? [p.x, p.z] : null;
          if (cut > 0.35 && v > 2 && (azz * q.vz + axx * q.vx < 0 || cut > 0.8)) { for (let m = dt * 300 * cut * Math.min(1, v / 7); m > Math.random(); m--) pop(p.x + rnd(-0.2, 0.2), 0.05, p.z + rnd(-0.2, 0.2), 1, { c: sprayC, size: rnd(0.2, 0.42), s1: 1.5, u0: 0.8, u1: 4.8, vx: q.vx * rnd(0.5, 1), vz: q.vz * rnd(0.5, 1), life: 0.6, g: 11 }); if (Math.random() < dt * 60) pop(p.x, 0.22, p.z, 1, { c: sprayC, size: 1.2, s1: 0.8, u0: 0.5, u1: 1.6, vx: q.vx * 0.55, vz: q.vz * 0.55, life: 0.65, g: 1, drag: 2, soft: 1 }); } if (ft.push > 0.55 * P1.eff && P1.eff > 0.5 && Math.random() < dt * 16) pop(p.x, 0.04, p.z, 1, { c: snowC, size: 0.12, s1: 1, u1: 1.6, life: 0.4 }); }); }
      else { a.fl = a.fr = null; if (q.down > 0 && v > 2 && Math.random() < dt * 30) pop(q.x, 0.08, q.z, 1, { c: snowC, size: 0.2, s1: 1.5, u1: 2, vx: q.vx * 0.4, vz: q.vz * 0.4, life: 0.5 }); }
      a.px = q.x; a.pz = q.z;
    });
    kits.forEach((k) => k.done()); blobs.count = bi; blobs.instanceMatrix.needsUpdate = true; blobs.material.opacity = mode === "play" ? 0.2 : 0.26;
    // rings under the squish you steer and the one about to get the puck
    for (let t = 0; t < 2; t++) { const r = rings[t], q = f.p[f.ctl[t]]; r.visible = !!q && mode === "play"; if (q) { r.position.x = q.x; r.position.z = q.z; r.rotation.z = T * 0.9; r.scale.setScalar(1 + Math.sin(T * 6) * 0.03); } }
    const tq = f.p[f.to]; target.visible = !!tq && mode === "play"; if (tq) { target.position.x = tq.x; target.position.z = tq.z; target.rotation.z = -T * 5; const near = clamp(1 - Math.hypot(f.k[0] - tq.x, f.k[2] - tq.z) / 9, 0, 1); target.scale.setScalar(1.45 - near * 0.5); target.material.color.copy(tq.arm ? hot("#ffb21f", 2.6) : hot("#ffffff", 1)); }
    const k = f.k, sp = Math.hypot(k[3], k[4]), pf = puck.userData; pf.fall = Math.max(0, (pf.fall || 0) - dt * 4); puck.visible = true; const waiting = f.state === "faceoff" && !o.dropped; puck.position.set(k[0], k[1] + 0.09 + (waiting ? 2.2 : pf.fall * 2.2), k[2]); puck.rotation.set(k[1] > 0.1 ? Math.sin(T * 30) * 0.3 : 0, pf.spin = (pf.spin || 0) + dt * clamp(sp, 0, 30) * 0.7, 0); const sm = clamp((sp - 20) / 60, 0, 0.3); puck.scale.set(1 + sm, 1, 1 + sm); halo.position.x = k[0]; halo.position.z = k[2]; halo.visible = mode === "play";
    if (sp > 15 && f.own < 0) { trail.push([k[0], k[1] + 0.09, k[2], 0]); } for (let i = trail.length - 1; i >= 0; i--) { trail[i][3] += dt * (trail.hot ? 3 : 4.4); if (trail[i][3] > 1) trail.splice(i, 1); } if (trail.length > 1) { const b = trail[trail.length - 1], c = trail[trail.length - 2]; if (Math.hypot(b[0] - c[0], b[2] - c[2]) > 3) trail.splice(0, trail.length - 1); }
    sparks.begin(); for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; q.t += dt; if (q.t > q.l) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; } const dr = Math.exp(-q.d * dt); q.vx *= dr; q.vz *= dr; q.vy = q.vy * dr - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.04) { q.y = 0.04; q.vy *= -0.3; } const u = 1 - q.t / q.l; sparks.put(q.x, q.y, q.z, q.r * (q.soft ? 1.6 - u * 0.8 : 0.5 + u * 0.5), q.c, q.soft ? u * 0.5 : Math.min(1, u * 2), q.k, q.w * q.t); }
    if (trail.hot && trail.length) { const q = trail[trail.length - 1]; if (q[3] < 0.1) for (let i = 0; i < 2; i++) pop(q[0], q[1], q[2], 1, { c: trail.hot === 2 ? [hot("#ffc23a", 3), hot("#ff7a2a", 2.6)] : hot("#ff9a4a", 2.2), size: 0.2, s1: 1.4, u0: 0, u1: 1.6, g: 2, life: 0.4, kind: trail.hot === 2 ? 1 : 0 }); }
    if (f.crowd > 0.5 && Math.random() < f.crowd * (mode === "play" ? 0.35 : 0.7)) { const q = arena.fans[Math.random() * arena.fans.length | 0]; sparks.put(q.x, q.y + 0.5, q.z, rnd(0.8, 1.9), hot("#ffffff", 6), 1, 0, 0); } sparks.end();
    camera(f, dt, o); ribbons.begin(); ribbons.line(trail, cam, trail.hot === 2 ? 0.42 : trail.hot ? 0.34 : 0.2, trail.hot === 2 ? hot("#ffb21f", 2.4) : trail.hot ? hot("#ff7a2a", 1.9) : hot("#3f8dff", 0.9), trail.hot ? 0.85 : 0.6); P.forEach((a) => { if (a.swoosh.length > 2) ribbons.sweep(a.swoosh, a.pose.kind === "ot" ? hot("#ffb21f", 1.8) : hot(teams[a.team].color, 1.05), 0.75); }); ribbons.end();
    arena.update(f, dt, T, mode); const sw = arena.showing(); sun.intensity = 2.1 * (1 - sw * 0.32); hemi.intensity = 0.8 * (1 - sw * 0.3); arena.flush(); const roof = mode !== "play" || (intro > 0 && camP.y < 13); arena.roof(roof);
    if (!LITE) { const furs = P.map((q) => q.ud.inner.children[1]).filter((q) => q && q.isInstancedMesh), hid = [halo, target, rings[0], rings[1], blobs, ribbons.mesh].concat(furs); if (mode === "play") kits.forEach((k) => hid.push(k.glove, k.sleeve, k.stick)); /* from high up the body hides their reflections */ arena.reflect(cam, tmpA, camT, hid, mode); arena.roof(roof); }
    if (useAO) st.o.ao = mode !== "play" && mode !== "title"; st.render([{ scene, cam }], dt);
  }
  function resize() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; if (useAO) st.o.ao = true; aspect = w / h; cam.aspect = aspect; cam.updateProjectionMatrix(); st.size(w, h); arena.resize(st.w, st.h); snapCam = true; }
  resize();
  /* keep it smooth: if frames keep coming late, draw fewer pixels. If that doesn't help (a 50 Hz screen, say), go back to full size and leave it. */
  let late = 1 / 60, count = 0, last = 0, miss = 0, full = st.scale, off = false;
  st.govern = (dt) => {
    if (!dt || off || document.hidden) return; late = late * 0.985 + Math.min(dt, 0.05) * 0.015; if (++count < 110 || late < 0.0194) return;
    if (last && late > last * 0.94) miss++; else miss = 0; last = late; count = 0; late = 1 / 60; if (miss >= 3) { st.scale = full; off = true; } else if (st.scale > 0.52) st.scale *= 0.85; else { off = true; return; } st.size(st.cssW, st.cssH); arena.resize(st.w, st.h);
  };
  return { draw, resize, setTeams, cleanIce: arena.cleanIce, board: arena.board, studio: st, lite: LITE, setLite, canvas, arena, snap: () => { snapCam = true; }, intro: () => { intro = INTRO; }, clearFx: () => { parts.length = 0; trail.length = 0; trail.hot = 0; arena.calm(); arena.reset(); P.forEach((a) => { a.hop = 0; a.da = a.dv = a.rip = 0; a.fresh = true; a.swoosh.length = 0; setMood(a.m, "open"); }); }, P: () => P };
}

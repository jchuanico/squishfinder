/* Squish Arcade graphics engine, shared by Dream Catcher, Squish Pickleball and Squish Pinball.
   A small HDR pipeline on top of three.js: the scene is drawn in high dynamic range with 4x MSAA, then gets contact
   shading (screen-space AO), bloom, tone mapping, colour grading and a vignette. Also: studio reflections, shared
   materials, geometry helpers, and a governor that lowers the resolution if a device can't keep up.
   HD or Lite is one setting for the whole arcade (Lite: no AO, fewer bloom levels, simpler materials). */
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rnd = (a, b) => a + Math.random() * (b - a);
export function seeded(seed) { return function () { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const LKEY = "sf_claw3d_lite";
export const LITE = (() => {
  try { const v = localStorage.getItem(LKEY); if (v !== null) return !!JSON.parse(v); } catch (e) {}
  const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(screen.width, screen.height) < 820;
  return (coarse && small) || !!(navigator.deviceMemory && navigator.deviceMemory <= 4);
})();
export function setLite(v) { try { localStorage.setItem(LKEY, JSON.stringify(!!v)); } catch (e) {} }

/* ================= the picture pipeline ================= */
const FSV = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const fsq = (frag, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: FSV, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false }, extra || {}));

export class Studio {
  constructor(canvas, o) {
    o = o || {};
    this.o = Object.assign({ ao: !LITE, aoRadius: 0.35, aoPower: 1.1, bloom: 0.55, threshold: 1.0, exposure: 1, saturation: 1.12, contrast: 1.05, vignette: 0.32, tint: "#ffffff", maxRatio: LITE ? 1.5 : 2 }, o);
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
    if (!r.capabilities.isWebGL2) throw new Error("WebGL2 needed");
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = this.o.exposure;
    r.shadowMap.enabled = true;
    r.shadowMap.type = LITE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    r.autoClear = false;
    r.info.autoReset = false;
    const gl = r.getContext();
    this.hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    this.type = this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.scale = 1; this.w = this.h = 0; this.slow = 0; this.shock = 0; this.flash = new THREE.Color(0, 0, 0);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false;
    this.qs = new THREE.Scene(); this.qs.add(this.quad); this.qc = new THREE.Camera();
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
    this.levels = LITE ? 4 : 5;
    const px = () => ({ value: new THREE.Vector2() });
    this.mBright = fsq(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float thr;
      vec3 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.0)); return c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25); }
      void main(){ vec3 c = (s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) * 0.25;
        float l = max(c.r, max(c.g, c.b)); float k = max(l - thr * 0.8, 0.0) / max(l, 1e-4); gl_FragColor = vec4(c * k * 1.5, 1.0); }`, { t: { value: null }, px: px(), thr: { value: this.o.threshold } });
    this.mDown = fsq(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = texture2D(t, vUv).rgb * 4.0; c += texture2D(t, vUv + px * vec2(-1.0,-1.0)).rgb + texture2D(t, vUv + px * vec2(1.0,-1.0)).rgb + texture2D(t, vUv + px * vec2(-1.0,1.0)).rgb + texture2D(t, vUv + px).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }`, { t: { value: null }, px: px() });
    this.mUp = fsq(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 c = vec3(0.0); c += texture2D(t, vUv + px * vec2(-2.0,0.0)).rgb + texture2D(t, vUv + px * vec2(2.0,0.0)).rgb + texture2D(t, vUv + px * vec2(0.0,-2.0)).rgb + texture2D(t, vUv + px * vec2(0.0,2.0)).rgb;
        c += 2.0 * (texture2D(t, vUv + px * vec2(-1.0,1.0)).rgb + texture2D(t, vUv + px * vec2(1.0,1.0)).rgb + texture2D(t, vUv + px * vec2(-1.0,-1.0)).rgb + texture2D(t, vUv + px * vec2(1.0,-1.0)).rgb); gl_FragColor = vec4(c / 12.0 * k, 1.0); }`,
      { t: { value: null }, px: px(), k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.mAO = fsq(`varying vec2 vUv; uniform sampler2D d; uniform mat4 pi; uniform mat4 pm; uniform vec2 px; uniform float R; uniform float pw;
      vec3 P(vec2 uv){ float z = texture2D(d, uv).x; vec4 p = pi * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main(){ float z0 = texture2D(d, vUv).x; if (z0 >= 1.0) { gl_FragColor = vec4(1.0); return; }
        vec3 p = P(vUv); vec3 r1 = P(vUv + vec2(px.x, 0.0)) - p, r2 = p - P(vUv - vec2(px.x, 0.0)), u1 = P(vUv + vec2(0.0, px.y)) - p, u2 = p - P(vUv - vec2(0.0, px.y));
        vec3 dx = abs(r1.z) < abs(r2.z) ? r1 : r2, dy = abs(u1.z) < abs(u2.z) ? u1 : u2; vec3 n = normalize(cross(dx, dy));
        float a0 = fract(52.9829189 * fract(dot(floor(vUv / px), vec2(0.06711056, 0.00583715)))) * 6.2832; float sc = 0.5 * R * pm[1][1] / max(-p.z, 0.1); float o = 0.0;
        for (int i = 0; i < 14; i++) { float f = (float(i) + 0.6) / 14.0; float a = a0 + float(i) * 2.39996; vec2 uv = vUv + vec2(cos(a) * px.x / px.y, sin(a)) * f * sc; vec3 v = P(uv) - p; float vv = dot(v, v);
          float w = max(0.0, 1.0 - vv / (R * R)); o += max(0.0, dot(v, n) - 0.012 * -p.z * 0.2 - 0.004) / (sqrt(vv) + 0.02) * w; }
        gl_FragColor = vec4(vec3(pow(clamp(1.0 - o / 14.0 * 2.6, 0.0, 1.0), pw)), 1.0); }`, { d: { value: null }, pi: { value: new THREE.Matrix4() }, pm: { value: new THREE.Matrix4() }, px: px(), R: { value: 0.3 }, pw: { value: 1 } });
    this.mBlur = fsq(`varying vec2 vUv; uniform sampler2D t; uniform sampler2D d; uniform vec2 px; uniform vec2 nf;
      float L(vec2 uv){ float z = texture2D(d, uv).x; return nf.x * nf.y / (nf.y - z * (nf.y - nf.x)); }
      void main(){ float c = L(vUv), s = 0.0, w = 0.0; for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { vec2 uv = vUv + vec2(float(x), float(y)) * px; float k = max(0.0, 1.0 - abs(L(uv) - c) * 6.0 / c * 4.0) + 0.001; s += texture2D(t, uv).r * k; w += k; } gl_FragColor = vec4(vec3(s / w), 1.0); }`,
      { t: { value: null }, d: { value: null }, px: px(), nf: { value: new THREE.Vector2() } });
    this.mOut = fsq(`varying vec2 vUv; uniform sampler2D t, b, a; uniform float bloom, sat, con, vig, shock, time; uniform vec3 tint, flash; uniform vec2 res;
      vec3 S(vec2 uv){ return texture2D(t, uv).rgb; }
      void main(){ vec2 c = vUv - 0.5; vec3 h;
        if (shock > 0.001) { vec2 o = c * dot(c, c) * shock * 0.035; h = vec3(S(vUv + o).r, S(vUv).g, S(vUv - o).b); } else h = S(vUv);
        float ao = texture2D(a, vUv).r; h *= mix(vec3(ao), vec3(1.0), vec3(0.10, 0.04, 0.14) * (1.0 - ao)); h += texture2D(b, vUv).rgb * bloom + flash;
        float v = 1.0 - vig * smoothstep(0.28, 0.95, length(c * vec2(1.05, 1.0)) * 1.35); gl_FragColor = vec4(max(h, 0.0) * v * tint, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 g = gl_FragColor.rgb; float l = dot(g, vec3(0.299, 0.587, 0.114)); g = mix(vec3(l), g, sat); g = mix(vec3(0.46), g, con);
        g += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + time) * 43758.5453) - 0.5) / 220.0; gl_FragColor = vec4(clamp(g, 0.0, 1.0), 1.0); }`,
      { t: { value: null }, b: { value: this.black }, a: { value: this.white }, bloom: { value: this.o.bloom }, sat: { value: this.o.saturation }, con: { value: this.o.contrast }, vig: { value: this.o.vignette }, shock: { value: 0 }, time: { value: 0 }, tint: { value: new THREE.Color(this.o.tint) }, flash: { value: this.flash }, res: px() });
  }
  size(w, h) { // css pixels
    const pr = Math.min(this.o.maxRatio, Math.max(1, window.devicePixelRatio || 1) * (window.devicePixelRatio >= 1.5 || LITE ? 1 : 1.2)) * this.scale; // plain desktop screens get a little supersampling
    this.cssW = w; this.cssH = h;
    const r = this.renderer; r.setPixelRatio(pr); r.setSize(w, h, false);
    const W = this.w = Math.max(2, Math.floor(w * pr)), H = this.h = Math.max(2, Math.floor(h * pr));
    (this.rts || []).forEach((t) => { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); });
    const mk = (a, b, extra) => new THREE.WebGLRenderTarget(Math.max(1, a), Math.max(1, b), Object.assign({ type: this.type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, extra || {}));
    this.main = mk(W, H, { depthBuffer: true, samples: 4 });
    this.rts = [this.main];
    if (this.o.ao) { this.main.depthTexture = new THREE.DepthTexture(W, H); this.ao = [mk(W >> 1, H >> 1, { type: THREE.UnsignedByteType }), mk(W >> 1, H >> 1, { type: THREE.UnsignedByteType })]; this.rts.push(...this.ao); }
    this.bl = []; const s0 = LITE ? 4 : 2;
    for (let i = 0; i < this.levels; i++) { const t = mk(Math.round(W / (s0 << i)), Math.round(H / (s0 << i))); this.bl.push(t); this.rts.push(t); }
    this.mOut.uniforms.res.value.set(W, H);
  }
  pass(m, target) { this.quad.material = m; this.renderer.setRenderTarget(target || null); this.renderer.render(this.qs, this.qc); }
  /* passes: [{scene, cam, clearDepth}], drawn in order into one HDR picture; AO is taken from the last pass's camera */
  render(passes, dt) {
    const r = this.renderer; if (!this.main) return;
    r.info.reset();
    r.setRenderTarget(this.main); r.clear(true, true, false);
    let cam = null;
    passes.forEach((p) => { if (!p) return; if (p.clearDepth) r.clearDepth(); if (p.view) { r.setRenderTarget(this.main); } r.render(p.scene, p.cam); cam = p.cam; });
    if (this.pip) { // a small extra view inside the same picture (Dream Catcher's side camera)
      const k = this.w / this.cssW, q = this.pip; if (q.before) q.before(); this.main.scissorTest = true; this.main.scissor.set(q.x * k, q.y * k, q.w * k, q.h * k); this.main.viewport.set(q.x * k, q.y * k, q.w * k, q.h * k);
      r.setRenderTarget(this.main); r.clear(true, true, false); r.render(q.scene, q.cam); if (q.after) q.after(); this.main.scissorTest = false; this.main.viewport.set(0, 0, this.w, this.h); this.main.scissor.set(0, 0, this.w, this.h); r.setRenderTarget(this.main);
    }
    let ao = this.white;
    if (this.o.ao) {
      const u = this.mAO.uniforms, a = this.ao; u.d.value = this.main.depthTexture; u.pi.value.copy(cam.projectionMatrixInverse); u.pm.value.copy(cam.projectionMatrix); u.px.value.set(1 / a[0].width, 1 / a[0].height); u.R.value = this.o.aoRadius; u.pw.value = this.o.aoPower;
      this.pass(this.mAO, a[0]);
      const v = this.mBlur.uniforms; v.t.value = a[0].texture; v.d.value = this.main.depthTexture; v.px.value.copy(u.px.value); v.nf.value.set(cam.near, cam.far); this.pass(this.mBlur, a[1]); ao = a[1].texture;
      if (this.pip) { const k = this.w / this.cssW / 2, q = this.pip; a[1].scissorTest = true; a[1].scissor.set(q.x * k, q.y * k, q.w * k, q.h * k); r.setRenderTarget(a[1]); r.setClearColor(0xffffff, 1); r.clear(true, false, false); r.setClearColor(0x000000, 1); a[1].scissorTest = false; } // no contact shadows from the main camera inside the small view
    }
    const B = this.bl; this.mBright.uniforms.t.value = this.main.texture; this.mBright.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(this.mBright, B[0]);
    for (let i = 1; i < B.length; i++) { this.mDown.uniforms.t.value = B[i - 1].texture; this.mDown.uniforms.px.value.set(1 / B[i - 1].width, 1 / B[i - 1].height); this.pass(this.mDown, B[i]); }
    for (let i = B.length - 2; i >= 0; i--) { this.mUp.uniforms.t.value = B[i + 1].texture; this.mUp.uniforms.px.value.set(0.7 / B[i + 1].width, 0.7 / B[i + 1].height); this.mUp.uniforms.k.value = 0.9; this.pass(this.mUp, B[i]); }
    const o = this.mOut.uniforms; o.t.value = this.main.texture; o.b.value = B[0].texture; o.a.value = ao; o.shock.value = this.shock; o.time.value = (o.time.value + 0.37) % 10;
    this.pass(this.mOut, null);
    this.shock = Math.max(0, this.shock - (dt || 0.016) * 2.4); this.flash.multiplyScalar(Math.pow(0.002, dt || 0.016));
    this.govern(dt);
  }
  govern(dt) { // too slow for a while: draw fewer pixels
    if (!dt || document.hidden) return;
    this.slow = this.slow * 0.985 + Math.min(dt, 0.05) * 0.015; this.n = (this.n || 0) + 1;
    if (this.n > 90 && this.slow > 0.0225 && this.scale > 0.5) { this.scale *= 0.84; this.n = 0; this.slow = 0.016; this.size(this.cssW, this.cssH); }
  }
  gpuMs(fn, n) { const gl = this.renderer.getContext(), px = new Uint8Array(4); n = n || 20; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(); for (let i = 0; i < n; i++) fn(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t) / n; }
}

/* ================= reflections: a photo-studio light tent, coloured per game or court ================= */
export function makeEnv(renderer, c) {
  c = Object.assign({ top: "#b9b4ff", mid: "#7a5fd0", low: "#2a1a55", key: "#fff4e6", left: "#ff7fc0", right: "#6fe0ff", power: 1 }, c || {});
  const s = new THREE.Scene(), P = c.power;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(c.top) }, b: { value: new THREE.Color(c.mid) }, d: { value: new THREE.Color(c.low) } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 p; uniform vec3 a, b, d; void main(){ float y = normalize(p).y; vec3 c = y > 0.0 ? mix(b, a, smoothstep(0.0, 0.8, y)) : mix(b, d, smoothstep(0.0, 0.6, -y)); gl_FragColor = vec4(c, 1.0); }" }));
  s.add(sky);
  const panel = (col, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k * P), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(c.key, 9, 6, 3, 1, 7, 2); panel(c.key, 5, 1.2, 5, 5, 3, 5); panel(c.left, 6, 1.6, 6, -7, 1.5, 1); panel(c.right, 5, 1.6, 6, 7, 1.5, -1); panel("#ffffff", 5, 5, 0.6, 0, 4, -7);
  const pm = new THREE.PMREMGenerator(renderer), was = renderer.autoClear; renderer.autoClear = true;
  const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  const t = pm.fromScene(s, 0.02).texture; renderer.toneMapping = tone; renderer.autoClear = was; pm.dispose();
  s.traverse((m) => { if (m.geometry) { m.geometry.dispose(); m.material.dispose(); } });
  return t;
}

/* ================= materials ================= */
export const M = {
  lacquer: (color, o) => (LITE ? new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.28 }, strip(o))) : new THREE.MeshPhysicalMaterial(Object.assign({ color, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 }, o || {}))),
  chrome: (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color: color || "#f1effa", metalness: 1, roughness: 0.14 }, strip(o))),
  matte: (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85 }, strip(o))),
  rubber: (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6 }, strip(o))),
  neon: (color, k, o) => { const m = new THREE.MeshBasicMaterial(Object.assign({ color: new THREE.Color(color).multiplyScalar(k || 2.5) }, o || {})); m.userData.base = new THREE.Color(color); return m; },
  glass: (color, opacity) => (LITE ? new THREE.MeshStandardMaterial({ color, transparent: true, opacity: opacity || 0.2, roughness: 0.05, depthWrite: false }) : new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity: opacity || 0.2, roughness: 0.03, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false }))
};
function strip(o) { const q = Object.assign({}, o || {}); if (LITE) ["clearcoat", "clearcoatRoughness", "sheen", "sheenColor", "sheenRoughness", "iridescence"].forEach((k) => delete q[k]); return q; }

/* ================= textures ================= */
export function canvasTex(w, h, draw, o) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = o && o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o && o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
  return t;
}
let _glow;
export function glowTex() {
  return _glow || (_glow = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.45)"); g.addColorStop(0.6, "rgba(255,255,255,.1)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }));
}
export function glowSprite(color, size, k) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(color).multiplyScalar(k || 1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); s.scale.set(size, size, 1); return s; }
export function glowDecal(color, size, k) { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: glowTex(), color: new THREE.Color(color).multiplyScalar(k === undefined ? 1 : k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.x = -Math.PI / 2; m.userData.base = new THREE.Color(color); return m; }
export function grainNormal(N, strength, freq) { // fine tileable grain for floors and courts
  const h = new Float32Array(N * N), at = (x, y) => ((y + N) % N) * N + ((x + N) % N); for (let i = 0; i < h.length; i++) h[i] = Math.random();
  for (let k = 0; k < (freq || 1); k++) { const b = h.slice(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[at(x, y)] = (b[at(x, y)] * 2 + b[at(x - 1, y)] + b[at(x + 1, y)] + b[at(x, y - 1)] + b[at(x, y + 1)]) / 6; }
  const c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const nx = (h[at(x - 1, y)] - h[at(x + 1, y)]) * strength, ny = (h[at(x, y - 1)] - h[at(x, y + 1)]) * strength, l = Math.hypot(nx, ny, 1), o = at(x, y) * 4; im.data[o] = (nx / l * 0.5 + 0.5) * 255; im.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; im.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[o + 3] = 255; }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/* ================= geometry ================= */
export function roundRect(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
export function rbox(w, h, d, r, seg) { // rounded box, centred
  r = Math.min(r, w / 2.05, h / 2.05, d / 2.05); const b = r * 0.8;
  const g = new THREE.ExtrudeGeometry(roundRect(w - 2 * b, h - 2 * b, r), { depth: Math.max(1e-4, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg || 3, curveSegments: seg ? seg + 2 : 5 }); g.translate(0, 0, -(d - 2 * b) / 2); return g;
}
export function extrude(shape, depth, bevel, seg) { return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: !!bevel, bevelThickness: bevel || 0, bevelSize: bevel || 0, bevelSegments: seg || 3, curveSegments: 14 }); }
export function heartShape(s) { const h = new THREE.Shape(); h.moveTo(0, -s * 0.9); h.bezierCurveTo(-s * 0.35, -s * 0.5, -s * 1.05, -s * 0.15, -s, s * 0.35); h.bezierCurveTo(-s * 0.95, s * 0.85, -s * 0.25, s * 0.95, 0, s * 0.4); h.bezierCurveTo(s * 0.25, s * 0.95, s * 0.95, s * 0.85, s, s * 0.35); h.bezierCurveTo(s * 1.05, -s * 0.15, s * 0.35, -s * 0.5, 0, -s * 0.9); return h; }
export function starShape(r1, r2, n) { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = Math.PI / 2 + i * Math.PI / n, r = i % 2 ? r2 : r1; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; }
class Poly extends THREE.Curve { // a polyline as a curve (even spacing by length)
  constructor(pts) { super(); this.p = pts; this.L = [0]; for (let i = 1; i < pts.length; i++) this.L.push(this.L[i - 1] + pts[i].distanceTo(pts[i - 1])); this.arcLengthDivisions = 4; }
  getPoint(t, out) { const d = clamp(t, 0, 1) * this.L[this.L.length - 1]; let i = 0; while (i < this.L.length - 2 && this.L[i + 1] < d) i++; const k = (d - this.L[i]) / ((this.L[i + 1] - this.L[i]) || 1); return (out || new THREE.Vector3()).copy(this.p[i]).lerp(this.p[i + 1], k); }
  getPointAt(t, out) { return this.getPoint(t, out); }
  getTangent(t, out) { const a = this.getPoint(Math.max(0, t - 0.004)), b = this.getPoint(Math.min(1, t + 0.004)); return (out || new THREE.Vector3()).copy(b).sub(a).normalize(); }
  getTangentAt(t, out) { return this.getTangent(t, out); }
}
export function wire(pts, radius, seg, sides, caps) { // a round bar along points, with round ends
  const g = new THREE.TubeGeometry(new Poly(pts), seg || Math.max(8, pts.length * 2), radius, sides || 8, false), parts = [g.toNonIndexed()];
  if (caps !== false) [pts[0], pts[pts.length - 1]].forEach((p) => { const s = new THREE.SphereGeometry(radius, 10, 8); s.translate(p.x, p.y, p.z); parts.push(s.toNonIndexed()); });
  return mergeGeometries(parts, false);
}
export function smoothMerge(g) { g.deleteAttribute("uv"); g.deleteAttribute("normal"); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m; }

/* Set builder: many little props baked into a few meshes. Colours are per vertex, darker toward the ground by default,
   which reads as soft ambient shadow. Buckets: matte (default), gloss, glow (self-lit, blooms), soft (clouds). */
export class SetBuilder {
  constructor() { this.b = {}; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); }
  add(geo, color, x, y, z, o) {
    o = o || {}; let g = geo.index ? geo.toNonIndexed() : geo.clone(); if (g.attributes.uv) g.deleteAttribute("uv"); if (g.attributes.uv1) g.deleteAttribute("uv1");
    const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), c = new THREE.Color(color), c2 = o.color2 ? new THREE.Color(o.color2) : null; g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, yh = (g.boundingBox.max.y - y0) || 1, lo = o.lo === undefined ? 0.62 : o.lo, hi = o.hi === undefined ? 1.08 : o.hi, k = o.k || 1, t = new THREE.Color();
    for (let i = 0; i < n; i++) { const u = (p.getY(i) - y0) / yh; t.copy(c); if (c2) t.lerp(c2, u); if (o.fn) o.fn(t, p.getX(i), p.getY(i), p.getZ(i), u); const s = (lo + (hi - lo) * u) * k; col[i * 3] = t.r * s; col[i * 3 + 1] = t.g * s; col[i * 3 + 2] = t.b * s; }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const sc = o.s === undefined ? 1 : o.s; this.e.set(o.rx || 0, o.ry || 0, o.rz || 0); this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, Array.isArray(sc) ? new THREE.Vector3(...sc) : new THREE.Vector3(sc, sc, sc)); g.applyMatrix4(this.m);
    const bk = o.bucket || "matte"; (this.b[bk] = this.b[bk] || []).push(g); return this;
  }
  build(o) {
    o = o || {}; const group = new THREE.Group();
    const mats = { matte: () => (LITE ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, envMapIntensity: 0.55 })), gloss: () => (LITE ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }) : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 })),
      glow: () => new THREE.MeshBasicMaterial({ vertexColors: true }), soft: () => new THREE.MeshLambertMaterial({ vertexColors: true, emissive: o.softGlow || "#40405a", emissiveIntensity: o.softK === undefined ? 0.6 : o.softK }), metal: () => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.22 }) };
    Object.keys(this.b).forEach((k) => { const mesh = new THREE.Mesh(mergeGeometries(this.b[k], false), mats[k]()); this.b[k].forEach((g) => g.dispose()); mesh.castShadow = k !== "glow" && k !== "soft"; mesh.receiveShadow = k !== "glow" && k !== "soft"; mesh.name = k; group.add(mesh); });
    this.b = {}; return group;
  }
}
export function disposeTree(o) { o.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((k) => { if (k.map && !k.map.keep && k.map !== _glow) k.map.dispose(); k.dispose(); }); }); }

/* glowing particles: one instanced draw, HDR colours so they bloom */
export class Sparks {
  constructor(max) {
    this.max = max; const c = canvasTex(256, 64, (x) => {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, "#fff"); g.addColorStop(0.3, "rgba(255,255,255,.8)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
      x.fillStyle = "#fff"; x.translate(96, 32); x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 27; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill();
      x.translate(64, 8); x.beginPath(); x.moveTo(0, 16); x.bezierCurveTo(-34, -10, -16, -32, 0, -16); x.bezierCurveTo(16, -32, 34, -10, 0, 16); x.fill(); x.translate(64, -8); x.fillRect(-14, -24, 28, 48);
    });
    const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.ex = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); [this.pos, this.col, this.ex].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("ip", this.pos); g.setAttribute("ic", this.col); g.setAttribute("ie", this.ex);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { t: { value: c } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: "attribute vec4 ip, ic; attribute vec2 ie; varying vec2 u; varying vec4 c; void main(){ c = ic; u = vec2((uv.x + ie.x) / 4.0, uv.y); float s = sin(ie.y), k = cos(ie.y); vec4 p = modelViewMatrix * vec4(ip.xyz, 1.0); p.xy += mat2(k, s, -s, k) * position.xy * ip.w; gl_Position = projectionMatrix * p; }",
      fragmentShader: "uniform sampler2D t; varying vec2 u; varying vec4 c; void main(){ float a = texture2D(t, u).a * c.a; if (a < 0.01) discard; gl_FragColor = vec4(c.rgb, a); }" }));
    this.mesh.frustumCulled = false; this.g = g; this.n = 0;
  }
  begin() { this.n = 0; }
  put(x, y, z, size, color, alpha, kind, rot) { if (this.n >= this.max) return; const i = this.n++; this.pos.setXYZW(i, x, y, z, size); this.col.setXYZW(i, color.r, color.g, color.b, alpha); this.ex.setXY(i, kind || 0, rot || 0); }
  end() { this.g.instanceCount = this.n; this.pos.needsUpdate = this.col.needsUpdate = this.ex.needsUpdate = true; this.mesh.visible = this.n > 0; }
}
const cc = {}; export function hot(css, k) { const key = css + k; return cc[key] || (cc[key] = new THREE.Color(css).multiplyScalar(k || 1)); }
export { THREE, mergeGeometries, mergeVertices };

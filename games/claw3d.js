/* Dream Catcher 3D: a Squishmallow claw machine for squishfinder.ca/games
   three.js draws it, cannon-es does the physics. The claw is real physics: a kinematic hub with three hinged prongs,
   each driven by its own motor whose force limit is the "give" threshold. Squishes are 3D plush models (stuffed body,
   ears, fins and so on) wearing the site's own squish art and a shell-fur coat, each type with its own size, shape,
   weight and slipperiness. */
import * as THREE from "three";
import * as CANNON from "cannon-es";
import { Studio, SetBuilder, Sparks, LITE, setLite, M, makeEnv, canvasTex, grainNormal, glowSprite, glowDecal, rbox, extrude, heartShape, starShape, wire, hot, mergeGeometries } from "studio";
import { artCanvas, texFrom, buildModel, plushLook, FUR } from "plush";

const SQ = window.SQUISHES, byId = {};
SQ.forEach((s) => { byId[s.id] = s; });
const Sound = window.ClawSound;
function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);
const slug = (s) => s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/* ================= layout (world units; the bin is 2.6 wide and 1.8 deep) ================= */
const BX0 = -1.3, BX1 = 1.3, BZ0 = -0.9, BZ1 = 0.9, CEIL = 2.75;
const CHX = -0.12, CHZ = -0.16, CH_H = 1.45;                // prize chute: front-left corner, x < CHX and z > CHZ
const HOME = { x: (BX0 + CHX) / 2, z: (CHZ + BZ1) / 2 };
const LIM = { x0: -0.92, x1: 0.92, z0: -0.55, z1: 0.55 }; // the whole bin is reachable, HOME (over the chute) included
const TOP_Y = 2.36, MIN_Y = 0.5, RAIL_Y = 2.62;
const STEP = 1 / 120, GRAV = 18;
const MOVE_V = 0.9, MOVE_A = 5, DROP_V = 1.25, LIFT_V = 0.8, CARRY_V = 0.9;
const TURN_TIME = 25, START_TOKENS = 10, BIN_COUNT = 20, REFILL_BELOW = 15;
const G_SQ = 1, G_CLAW = 2, G_ST = 4;

/* claw geometry (arm local frame: +x points out from the hub, -y down) */
const PIVOT_R = 0.13, PIVOT_Y = -0.05, UP_LEN = 0.42, UP_TILT = 0.22, HOOK_LEN = 0.17, HOOK_ANG = -0.55, TIP_R = 0.036;
const IDLE = 0.08, OPEN_MAX = 1.12, CLOSE_MIN = -0.62;
const T = {
  grip: 6.0,       // base motor force limit of each prong while gripping (the give threshold)
  spread: 0.22,    // each prong gets a random strength of grip * (1 +- spread) per turn
  relax: 0.92,     // the claw loosens a little once it reaches the top, like real machines
  open: 0.98,      // how wide the prongs spread on the way down (wider than the biggest squish)
  openForce: 7,    // how hard the open prongs resist when they land on squishes
  closeSpeed: 1.3, // how fast the prongs close (rad/s); too fast and squishes squirt out
  closed: -0.3,    // fully closed prong angle
  capK: 2.6,       // grip capacity = sum of touching prongs' strength x squish friction x centring x capK
  twoArm: 0.5,   // only two prongs touching holds this much of a three-prong grip
  hug: 0.0008,       // prong motor force while holding, as a share of its strength: weight that pries a prong open
                   // past this makes it give, so each prong's own strength decides whether the cradle holds
  // note: cannon applies motor limits per step, so motor numbers act ~120x stronger than they read (the joint uses cap*STEP)
  // tuned with automation/claw3d-test.js (2026-11-25, smaller squishes, fresh pile every 5 drops): centred ~55-65% caught,
  // half-off ~40%, edge ~10%
  slipDist: 0.09   // a gripped squish that sags this far out of the claw slips free
};
const GRIP_FRIC = [0.78, 0.88, 1.0]; // slippery, plush, grippy

/* ================= squish grab profiles =================
   [size, width/height, thickness/width, weight, grip (0 slippery, 1 normal, 2 grippy)] */
const TYPE = {
  cat: [1, 1.15, 0.56, 1, 1], fox: [1, 1.15, 0.55, 1, 1], frog: [1, 1.2, 0.56, 1, 1], axolotl: [1, 1.2, 0.54, 1, 0],
  cow: [1.12, 1.2, 0.58, 1.25, 1], hedgehog: [0.94, 1.1, 0.62, 1, 2], owl: [0.88, 1.0, 0.66, 0.9, 1], pineapple: [0.95, 0.88, 0.6, 1.05, 1],
  unicorn: [1.04, 1.15, 0.55, 1.05, 0], shark: [1.14, 1.45, 0.5, 1.15, 0], mushroom: [1.05, 1.35, 0.45, 0.95, 1], bigfoot: [1.18, 1.05, 0.62, 1.25, 2],
  duck: [1, 1.35, 0.46, 1, 0], squid: [0.95, 0.82, 0.58, 0.95, 1], dino: [1.05, 1.15, 0.56, 1.1, 2], bee: [0.86, 1.1, 0.6, 0.8, 1],
  lion: [1.14, 1.05, 0.62, 1.2, 2], beet: [0.9, 0.95, 0.72, 1.05, 0], sloth: [1.14, 1.35, 0.46, 1.15, 1], dog: [1.04, 1.15, 0.56, 1.05, 1],
  icecream: [0.95, 0.82, 0.6, 1, 0]
};
const DEF = [1, 1.15, 0.56, 1, 1];
function profile(s) {
  const t = TYPE[s.type] || DEF, k = t[0] * rnd(0.95, 1.05);
  const w = 0.72 * k, h = w / t[1], d = w * t[2];
  return { w, h, d, mass: t[3] * k * 0.85, grip: t[4] };
}
// difficulty stars per squish (1 easy .. 3 tricky), from automated grab tests (each squish alone, near-centred drops,
// automation/claw3d-test.js single(id, 0.8): 8 sloppy-aim drops each, 2026-11-25 after shrinking): 7-8 caught = 1 star,
// 5-6 = 2, 4 or fewer = 3. Re-measure if T or TYPE changes.
let STARS = { simon: 3, gordon: 3, benny: 3, leonard: 3, olma: 3,
  cam: 2, wendy: 2, malcolm: 2, connor: 2, hans: 2, maui: 2, lola: 2, avery: 2, claudia: 2, reginald: 2,
  archie: 1, fifi: 1, winston: 1, stacy: 1, danny: 1, sunny: 1, noelani: 1, marcella: 1, glady: 1 };
function starsFor(s) {
  if (STARS[s.id]) return STARS[s.id];
  const t = TYPE[s.type] || DEF;
  const score = (t[0] - 1) * 6 + (t[3] - 1) * 2.5 + (t[4] === 0 ? 1 : t[4] === 2 ? -0.8 : 0) + (t[2] < 0.5 ? 0.6 : 0);
  return score > 1 ? 3 : score > 0.2 ? 2 : 1;
}

/* ================= storage ================= */
const store = load("sf_claw3d", null) || { shelf: {}, gold: {}, best: 0, plays: 0 };
store.shelf = store.shelf || {}; store.gold = store.gold || {};

/* ================= DOM ================= */
const $ = (id) => document.getElementById(id);
const el = {
  canvas: $("game"), stage: $("stage"), machine: $("machine"), pip: $("pip"), loading: $("loading"), toast: $("toast"),
  title: $("title"), over: $("over"), overText: $("overText"), overGot: $("overGot"), play: $("playBtn"), again: $("againBtn"),
  tokens: $("tokens"), caught: $("caught"), pts: $("pts"), timer: $("timer"),
  nameForm: $("nameForm"), nameIn: $("nameIn"), nameMsg: $("nameMsg"), board: $("board"), boardSub: $("boardSub"),
  left: $("leftBtn"), right: $("rightBtn"), up: $("upBtn"), down: $("downBtn"), drop: $("dropBtn"),
  music: $("musicBtn"), sfx: $("sfxBtn"), pipBtn: $("pipBtn"), gfx: $("gfxBtn"), shelfGrid: $("shelfGrid"), shelfSub: $("shelfSub")
};

/* ================= graphics level =================
   HD: velvet plush with fur, soft contact shadows, clearcoat paint, full resolution. Lite (default on phones and low-memory
   devices): same scene and glow with simpler plush shading, a smaller shadow map and capped resolution. One setting for the
   whole arcade, kept in studio.js. */
document.documentElement.classList.toggle("lite", LITE);

/* ================= the picture: studio.js renders in HDR with glow, contact shadows and film-style colour ================= */
const st = new Studio(el.canvas, { aoRadius: 0.3, aoPower: 1.25, bloom: 0.34, threshold: 1.1, exposure: 0.94, saturation: 1.14, contrast: 1.09, vignette: 0.36 });
const renderer = st.renderer;
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
scene.environment = makeEnv(renderer, { top: "#8a7dff", mid: "#5b3fb4", low: "#21124c", key: "#fff0dc", left: "#ff6fc0", right: "#5fdcff", power: 0.8 });
scene.background = canvasTex(256, 320, (c, w, h) => { // the arcade behind the machine, out of focus
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#150a38"); g.addColorStop(0.55, "#2c1262"); g.addColorStop(1, "#12082c"); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const cols = ["255,90,180", "90,210,255", "255,190,90", "170,110,255"]; for (let i = 0; i < 34; i++) { const x = rnd(0, w), y = rnd(0, h), r = rnd(5, 17), k = cols[i % 4]; const q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, "rgba(" + k + ",.26)"); q.addColorStop(0.8, "rgba(" + k + ",.2)"); q.addColorStop(1, "rgba(" + k + ",0)"); c.fillStyle = q; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
});
const cam = new THREE.PerspectiveCamera(40, 0.82, 0.5, 30);
const sideCam = new THREE.PerspectiveCamera(36, 1.25, 0.5, 30);
sideCam.position.set(3.4, 1.25, 0.05); sideCam.lookAt(0, 0.95, 0.05);

// Lite's Lambert plush gets no light from the environment map, so its sky light makes up for it
scene.add(new THREE.HemisphereLight(0xe9dcff, 0x4a2a88, LITE ? 0.95 : 0.3));
const sun = new THREE.DirectionalLight(0xffeeda, LITE ? 1.4 : 1.42);
sun.position.set(1.1, 5.5, 2.4); sun.castShadow = true;
sun.shadow.mapSize.set(LITE ? 1024 : 2048, LITE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: 1, far: 10 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.018; sun.shadow.radius = 3;
scene.add(sun);
const rimPink = new THREE.DirectionalLight(0xff5fb4, 0.95); rimPink.position.set(-3, 1.3, 0.4); scene.add(rimPink);
const rimBlue = new THREE.DirectionalLight(0x55c8ff, 0.8); rimBlue.position.set(3, 1.2, 0.2); scene.add(rimBlue);
const lamp = new THREE.SpotLight(0xffe6c4, 3.4, 4, 0.5, 0.9, 1.4); scene.add(lamp, lamp.target); // rides on the claw and lights whatever is under it

const feltNormal = grainNormal(256, 1.4, 1); feltNormal.repeat.set(7, 5);
const skyTex = canvasTex(1024, 1024, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h); [["#0f0838", 0], ["#25116e", 0.35], ["#5a259c", 0.62], ["#b8479f", 0.84], ["#ff9aa8", 1]].forEach((k) => g.addColorStop(k[1], k[0])); c.fillStyle = g; c.fillRect(0, 0, w, h);
  [["130,90,255", 300, 260, 330], ["255,90,190", 760, 420, 300], ["70,180,255", 560, 150, 260]].forEach((n) => { const q = c.createRadialGradient(n[1], n[2], 0, n[1], n[2], n[3]); q.addColorStop(0, "rgba(" + n[0] + ",.3)"); q.addColorStop(1, "rgba(" + n[0] + ",0)"); c.fillStyle = q; c.fillRect(0, 0, w, h); });
  for (let i = 0; i < 300; i++) { const y = Math.pow(Math.random(), 1.5) * h * 0.8, r = rnd(0.6, 2.4); c.globalAlpha = rnd(0.25, 1); c.fillStyle = ["#fff", "#ffe2f4", "#cfe6ff"][i % 3]; c.beginPath(); c.arc(rnd(0, w), y, r, 0, 7); c.fill(); }
  for (let i = 0; i < 16; i++) { const x = rnd(0, w), y = rnd(0, h * 0.6), r = rnd(6, 14); c.globalAlpha = 0.85; c.fillStyle = "#fff"; c.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, q = k % 2 ? r * 0.16 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); }
  c.globalAlpha = 1;
});
const quilt = canvasTex(512, 512, (c, w) => { // padded night-sky blanket for the bin floor
  c.fillStyle = "#7d58d8"; c.fillRect(0, 0, w, w); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const X = x * 128 + 64, Y = y * 128 + 64, q = c.createRadialGradient(X, Y, 4, X, Y, 84); q.addColorStop(0, "rgba(190,160,255,.75)"); q.addColorStop(0.75, "rgba(110,72,205,.3)"); q.addColorStop(1, "rgba(52,24,130,.75)"); c.fillStyle = q; c.fillRect(X - 64, Y - 64, 128, 128); c.fillStyle = (x + y) % 2 ? "rgba(255,215,240,.5)" : "rgba(255,236,170,.5)"; c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 8 : 19; c.lineTo(X + Math.cos(a) * r, Y + Math.sin(a) * r); } c.fill(); }
}, { repeat: [1.6, 1.6] });

const mats = {
  floor: LITE ? new THREE.MeshLambertMaterial({ map: quilt }) : new THREE.MeshPhysicalMaterial({ map: quilt, roughness: 0.95, normalMap: feltNormal, normalScale: new THREE.Vector2(0.5, 0.5), sheen: 0.7, sheenColor: new THREE.Color("#cdb4ff"), sheenRoughness: 0.6, envMapIntensity: 0.4 }),
  hole: new THREE.MeshBasicMaterial({ color: "#1d0a44" }),
  sky: new THREE.MeshBasicMaterial({ map: skyTex, color: "#c9c0dc" }),
  skySide: new THREE.MeshBasicMaterial({ map: skyTex, color: "#7d72a4" }),
  plexi: M.glass("#d8ecff", 0.13),
  trim: M.lacquer("#ff4f9c"), frame: M.lacquer("#c23fa8"), violet: M.lacquer("#5a35c8"), gold: M.lacquer("#ffb92e", { emissive: "#a85a00", emissiveIntensity: 0.35 }),
  metal: M.chrome("#f3f0ff", { roughness: 0.13 }), metalDark: M.chrome("#a79ddc", { roughness: 0.24 }),
  tip: M.rubber("#ff4f97"), wire: new THREE.MeshStandardMaterial({ color: "#d8cff4", roughness: 0.6 }),
  neonP: M.neon("#ff3f9f", 2.1), neonB: M.neon("#35d4ff", 1.8), neonG: M.neon("#ffd27a", 1.7), led: M.neon("#7dffb0", 2.4), bulbA: M.neon("#ffcf6a", 2), bulbB: M.neon("#ff7fc4", 2),
  laser: new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff5fa8").multiplyScalar(1.6), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
  ring: new THREE.MeshBasicMaterial({ color: "#7dffb0", transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, side: THREE.DoubleSide })
};
function put(geo, mat, x, y, z, shadow) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (shadow) { m.receiveShadow = true; m.castShadow = shadow === 2; }
  scene.add(m); return m;
}
const box = (w, h, d, mat, x, y, z, shadow) => put(new THREE.BoxGeometry(w, h, d), mat, x, y, z, shadow);
const bar = (w, h, d, mat, x, y, z, shadow) => put(rbox(w, h, d, Math.min(w, h, d) * 0.45, 3), mat, x, y, z, shadow); // rounded
const tube = (len, r, mat, x, y, z, axis) => { const m = put(new THREE.CapsuleGeometry(r, len, 6, 12), mat, x, y, z); if (axis === "x") m.rotation.z = Math.PI / 2; if (axis === "z") m.rotation.x = Math.PI / 2; return m; };
// floor (two slabs leave the chute open) and the glowing prize chute
const floorMeshes = [
  box(BX1 - BX0, 0.2, CHZ - BZ0, mats.floor, 0, -0.1, (BZ0 + CHZ) / 2, 1),
  box(BX1 - CHX, 0.2, BZ1 - CHZ, mats.floor, (CHX + BX1) / 2, -0.1, (CHZ + BZ1) / 2, 1)
];
{ // world-sized quilt pattern on both slabs
  floorMeshes.forEach((m) => { const p = m.geometry.attributes.position, u = m.geometry.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) + m.position.x) * 0.55, (p.getZ(i) + m.position.z) * 0.55); });
}
box(CHX - BX0, 0.02, BZ1 - CHZ, mats.hole, HOME.x, -0.35, HOME.z);
box(CHX - BX0, 0.35, 0.01, mats.hole, HOME.x, -0.17, CHZ);
box(0.01, 0.35, BZ1 - CHZ, mats.hole, CHX, -0.17, HOME.z);
{ const d = glowDecal("#ff4fae", 1.5, 0.75); d.position.set(HOME.x, -0.33, HOME.z); scene.add(d); }
// back and side walls with the night sky, plexi chute walls with neon trim
const back = new THREE.Mesh(new THREE.PlaneGeometry(BX1 - BX0, CEIL + 0.1), mats.sky); back.position.set(0, CEIL / 2 - 0.05, BZ0); scene.add(back);
[BX0, BX1].forEach((x, i) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(BZ1 - BZ0, CEIL + 0.1), mats.skySide); p.position.set(x, CEIL / 2 - 0.05, 0); p.rotation.y = i ? -Math.PI / 2 : Math.PI / 2; scene.add(p); });
box(0.03, CH_H, BZ1 - CHZ, mats.plexi, CHX, CH_H / 2, HOME.z);
box(CHX - BX0, CH_H, 0.03, mats.plexi, HOME.x, CH_H / 2, CHZ);
bar(0.05, 0.05, BZ1 - CHZ, mats.metal, CHX, CH_H, HOME.z);
bar(CHX - BX0, 0.05, 0.05, mats.metal, HOME.x, CH_H, CHZ);
tube(BZ1 - CHZ - 0.1, 0.011, mats.neonP, CHX, CH_H + 0.034, HOME.z, "z"); tube(CHX - BX0 - 0.1, 0.011, mats.neonP, HOME.x, CH_H + 0.034, CHZ, "x");
tube(CH_H - 0.1, 0.012, mats.metal, CHX, CH_H / 2, CHZ);
// night-sky scenery on the back wall: moon, dreamcatcher, clouds, hanging stars
const swing = [];
{
  const R = 0.27, th = 0.75, c0 = 0.14, r = Math.hypot(R * Math.cos(th) - c0, R * Math.sin(th)), ph = Math.atan2(R * Math.sin(th), R * Math.cos(th) - c0), s = new THREE.Shape();
  s.absarc(0, 0, R, th, Math.PI * 2 - th, false); s.absarc(c0, 0, r, Math.PI * 2 - ph, ph, true); s.closePath();
  const moon = put(extrude(s, 0.03, 0.022, 4), new THREE.MeshStandardMaterial({ color: "#ffe9b0", roughness: 0.6, emissive: "#ffc765", emissiveIntensity: 0.95 }), -0.86, 2.12, BZ0 + 0.03); moon.rotation.z = 0.42;
  const halo = glowSprite("#ffc56a", 1.3, 0.3); halo.position.set(-0.86, 2.12, BZ0 + 0.02); scene.add(halo);
  const g = new THREE.Group(), hoop = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.02, 12, 56), mats.trim), web = []; g.add(hoop);
  const pt = (a, q) => new THREE.Vector3(Math.cos(a) * q, Math.sin(a) * q, 0); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, h = Math.PI / 10; web.push(wire([pt(a, 0.245), pt(a + h, 0.17), pt(a + 2 * h, 0.245)], 0.0035, 6, 5, false), wire([pt(a + h, 0.17), pt(a + 2 * h, 0.105), pt(a + 3 * h, 0.17)], 0.0035, 6, 5, false), wire([pt(a + 2 * h, 0.105), pt(a + 3 * h, 0.05), pt(a + 4 * h, 0.105)], 0.0035, 6, 5, false)); }
  g.add(new THREE.Mesh(mergeGeometries(web.map((q) => q.index ? q.toNonIndexed() : q)), mats.wire)); const gem = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), mats.neonB); g.add(gem);
  const f = new THREE.Shape(); f.moveTo(0, 0); f.bezierCurveTo(0.06, -0.06, 0.05, -0.17, 0, -0.24); f.bezierCurveTo(-0.05, -0.17, -0.06, -0.06, 0, 0); const fg = extrude(f, 0.004, 0.004, 2);
  [[-0.16, "#ff8fc8", 0.17], [0, "#8fe4ff", 0.24], [0.16, "#ffd98a", 0.17]].forEach((q, i) => { const p = new THREE.Group(), y = -Math.sqrt(0.0625 - q[0] * q[0]); const line = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, q[2] * 0.6, 5), mats.wire); line.position.y = -q[2] * 0.3; const bead = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), mats.gold); bead.position.y = -q[2] * 0.6; const fe = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: q[1], roughness: 0.7, emissive: q[1], emissiveIntensity: 0.25 })); fe.position.y = -q[2] * 0.65; p.add(line, bead, fe); p.position.set(q[0], y, 0); g.add(p); swing.push([p, i * 1.3, 0.13]); });
  g.position.set(-0.02, 2.1, BZ0 + 0.04); scene.add(g); swing.push([g, 0.4, 0.03]);
  const b = new SetBuilder(), ico = new THREE.IcosahedronGeometry(1, 3); [[-1.12, 1.62, 0.17], [-0.62, 1.5, 0.12], [0.55, 1.64, 0.15], [1.08, 1.5, 0.19], [0.92, 2.32, 0.13]].forEach((q, j) => { for (let i = 0; i < 5; i++) { const u = (i - 2) / 2; b.add(ico, j % 2 ? "#ffd3ee" : "#f1e8ff", q[0] + u * q[2] * 1.25, q[1] + (1 - u * u) * q[2] * 0.4, BZ0 + 0.02, { bucket: "soft", s: [q[2] * (0.75 - Math.abs(u) * 0.3), q[2] * (0.6 - Math.abs(u) * 0.22), 0.045], lo: 0.78, hi: 1.02 }); } });
  scene.add(b.build({ softGlow: "#7a4fc0", softK: 0.45 }));
  const sg = extrude(starShape(0.055, 0.026, 5), 0.012, 0.008, 2); [[-0.42, 0.5], [0.38, 0.32], [0.64, 0.62], [1.14, 0.4], [-1.16, 0.34]].forEach((q, i) => { const p = new THREE.Group(), l = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, q[1], 4), mats.wire), z = new THREE.Mesh(sg, i % 2 ? mats.neonP : mats.neonG); l.position.y = -q[1] / 2; z.position.y = -q[1] - 0.04; p.add(l, z); p.position.set(q[0], CEIL, BZ0 + 0.05); scene.add(p); swing.push([p, i * 1.1, 0.07]); });
}
// cabinet front: lacquer panel, prize door, marquee bulbs, chrome posts with neon tubes
bar(BX1 - BX0 + 0.22, 0.62, 0.12, mats.violet, 0, -0.32, BZ1 + 0.05, 1);
bar(BX1 - BX0 + 0.24, 0.07, 0.16, mats.metal, 0, -0.005, BZ1 + 0.05, 1);
const doorTex = canvasTex(512, 192, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#12062e"); g.addColorStop(1, "#43146e"); c.fillStyle = g; c.fillRect(0, 0, w, h); c.font = "800 92px 'Baloo 2', sans-serif"; c.textAlign = "center"; c.shadowColor = "#ff4fae"; c.shadowBlur = 24; c.fillStyle = "#ff9fd2"; c.fillText("PRIZE", w / 2, 128); c.shadowBlur = 0; c.fillStyle = "#fff"; c.fillText("PRIZE", w / 2, 128); });
const door = put(new THREE.PlaneGeometry(CHX - BX0 - 0.2, 0.32), new THREE.MeshBasicMaterial({ map: doorTex }), HOME.x, -0.31, BZ1 + 0.118);
{ const w = (CHX - BX0 - 0.2) / 2, q = [[-w, -0.16], [w, -0.16], [w, 0.16], [-w, 0.16], [-w, -0.16]].map((p) => new THREE.Vector3(p[0] + HOME.x, p[1] - 0.31, BZ1 + 0.12)); for (let i = 0; i < 4; i++) scene.add(new THREE.Mesh(wire([q[i], q[i + 1]], 0.012, 2, 8), mats.neonP));
  const st1 = extrude(starShape(0.1, 0.047, 5), 0.02, 0.014, 3), h1 = extrude(heartShape(0.09), 0.02, 0.014, 3); [[0.16, st1, mats.gold], [0.44, h1, mats.trim], [0.72, st1, mats.gold], [1.0, h1, mats.trim]].forEach((p) => put(p[1], p[2], p[0], -0.31, BZ1 + 0.105)); }
const bulbG = new THREE.SphereGeometry(0.02, 12, 10), bulbM = new THREE.Matrix4(), rows = [mats.bulbA, mats.bulbB].map((m) => { const q = new THREE.InstancedMesh(bulbG, m, 40); q.count = 0; q.frustumCulled = false; scene.add(q); return q; });
for (let i = 0; i < 27; i++) [[-0.075, BZ1 + 0.115], [-0.56, BZ1 + 0.115]].forEach((p) => { const q = rows[i % 2]; q.setMatrixAt(q.count++, bulbM.makeTranslation(BX0 + 0.02 + i * (BX1 - BX0 - 0.04) / 26, p[0], p[1])); });
[[BX0, BZ0], [BX1, BZ0], [BX0, BZ1], [BX1, BZ1]].forEach((p, i) => { put(new THREE.CylinderGeometry(0.042, 0.042, CEIL + 0.5, 18), mats.metal, p[0], CEIL / 2 - 0.25, p[1]); if (i > 1) { tube(CEIL - 0.2, 0.014, i === 2 ? mats.neonP : mats.neonB, p[0] + (i === 2 ? 0.05 : -0.05), CEIL / 2, p[1] + 0.03); [0.1, CEIL - 0.12].forEach((y) => put(new THREE.CylinderGeometry(0.056, 0.056, 0.07, 18), mats.trim, p[0], y, p[1])); } });
tube(BX1 - BX0 - 0.1, 0.012, mats.neonP, 0, 0.03, BZ0 + 0.02, "x"); tube(BZ1 - BZ0 - 0.1, 0.012, mats.neonB, BX1 - 0.02, 0.03, 0, "z"); tube(CHZ - BZ0 - 0.1, 0.012, mats.neonB, BX0 + 0.02, 0.03, (BZ0 + CHZ) / 2, "z");
// gantry: chrome rails, lit bridge, and the carriage with its spring cable
[BZ0 + 0.07, BZ1 - 0.07].forEach((z) => { tube(BX1 - BX0 - 0.08, 0.028, mats.metal, 0, RAIL_Y, z, "x").castShadow = true; });
const bridge = new THREE.Group(); { const a = new THREE.Mesh(rbox(0.1, 0.06, BZ1 - BZ0 - 0.06, 0.025, 3), mats.metalDark), n = new THREE.Mesh(rbox(0.105, 0.012, BZ1 - BZ0 - 0.2, 0.005, 2), mats.neonB); a.castShadow = true; bridge.add(a, n); [-1, 1].forEach((k) => { const e = new THREE.Mesh(rbox(0.17, 0.11, 0.1, 0.03, 3), mats.trim); e.position.set(0, 0.03, k * (BZ1 - 0.07)); bridge.add(e); }); bridge.position.y = RAIL_Y - 0.04; scene.add(bridge); }
const carriage = new THREE.Group(); { const a = new THREE.Mesh(rbox(0.25, 0.13, 0.25, 0.045, 4), mats.trim), n = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.06, 24), mats.metal), s = new THREE.Mesh(extrude(starShape(0.05, 0.024, 5), 0.01, 0.008, 2), mats.gold); a.castShadow = true; n.position.y = -0.085; s.position.set(0, 0, 0.125); carriage.add(a, n, s); scene.add(carriage); }
const cable = new THREE.Group(); { const pts = []; for (let i = 0; i <= 260; i++) { const a = i / 260 * Math.PI * 2 * 20; pts.push(new THREE.Vector3(Math.cos(a) * 0.026, i / 260 - 0.5, Math.sin(a) * 0.026)); } cable.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 520, 0.007, 5), mats.trim), new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 8), mats.metalDark)); scene.add(cable); }
const prizeSign = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(256, 110, (c, w) => { c.font = "800 58px 'Baloo 2', sans-serif"; c.textAlign = "center"; c.lineJoin = "round"; c.lineWidth = 13; c.strokeStyle = "#3a0f5a"; c.strokeText("PRIZE ▼", w / 2, 78); c.fillStyle = "#ffe08a"; c.fillText("PRIZE ▼", w / 2, 78); }), transparent: true, depthWrite: false }));
prizeSign.scale.set(0.5, 0.215, 1); prizeSign.position.set(HOME.x, CH_H + 0.2, HOME.z); scene.add(prizeSign);
// front glass: soft diagonal reflections, so the bin reads as behind glass; LED strip along the top
{
  const glassTex = canvasTex(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    [[0.12, 0.10, 0.2], [0.30, 0.03, 0.13], [0.74, 0.07, 0.1]].forEach(([x, bw, a]) => {
      const g = c.createLinearGradient((x - bw) * w, 0, (x + bw) * w, 0);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.12, "rgba(255,255,255," + a + ")"); g.addColorStop(0.88, "rgba(255,255,255," + a * 0.6 + ")"); g.addColorStop(1, "rgba(255,255,255,0)");
      c.save(); c.translate(w / 2, h / 2); c.rotate(-0.5); c.translate(-w / 2, -h / 2);
      c.fillStyle = g; c.fillRect(-w, -h, w * 3, h * 3); c.restore();
    });
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(BX1 - BX0, CEIL), new THREE.MeshBasicMaterial({ map: glassTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.17 }));
  glass.position.set(0, CEIL / 2, BZ1 + 0.02); glass.renderOrder = 10; scene.add(glass);
  tube(BX1 - BX0 - 0.1, 0.013, mats.neonP, 0, CEIL - 0.02, BZ1 - 0.02, "x");
}
// aim laser and ring
const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1, 8), mats.laser); scene.add(laser);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.098, 40), mats.ring); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5; scene.add(ring);
const ringDot = new THREE.Mesh(new THREE.CircleGeometry(0.02, 20), mats.ring); ringDot.renderOrder = 5; ring.add(ringDot);
// glitter: catches, golden squishes, dust in the light
const sparks = new Sparks(LITE ? 130 : 220), bits = []; scene.add(sparks.mesh); sparks.mesh.renderOrder = 8;
const motes = Array.from({ length: LITE ? 12 : 26 }, () => [rnd(BX0, BX1), rnd(0.6, 2.5), rnd(-0.7, 0.8), rnd(0, 7)]);
const PARTY = ["#ff5fa8", "#ffd166", "#6fe8ff", "#8dffb8", "#c79bff"];
function burst(p, n, gold) { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), v = rnd(0.4, 1.7); bits.push({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * v, vy: rnd(1.2, 3.6), vz: Math.sin(a) * v * 0.7, life: rnd(0.8, 1.7), k: i % 3 === 0 ? 1 : i % 3 === 1 ? 2 : 3, r: rnd(0, 6), s: rnd(0.05, 0.1), c: hot(gold ? (i % 2 ? "#ffd166" : "#fff2b0") : PARTY[i % 5], 1.8) }); } }

/* ================= physics world ================= */
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAV, 0) });
world.broadphase = new CANNON.SAPBroadphase(world);
world.allowSleep = true;
world.solver.iterations = 16;
world.defaultContactMaterial.contactEquationStiffness = 4e6;
world.defaultContactMaterial.contactEquationRelaxation = 4;
const matSq = [new CANNON.Material("slippery"), new CANNON.Material("plush"), new CANNON.Material("grippy")];
const matArm = new CANNON.Material("arm"), matSt = new CANNON.Material("static");
const SQ_ARM_FRIC = [0.45, 0.8, 1.1];
const armCMs = [];
function cm(a, b, friction, restitution) {
  const c = new CANNON.ContactMaterial(a, b, { friction, restitution: restitution || 0.04, contactEquationStiffness: 4e6, contactEquationRelaxation: 4 });
  world.addContactMaterial(c); return c;
}
matSq.forEach((m, i) => {
  armCMs.push(cm(m, matArm, SQ_ARM_FRIC[i]));
  cm(m, matSt, 0.35);
  matSq.forEach((n, j) => { if (j >= i) cm(m, n, 0.45); });
});
cm(matArm, matSt, 0.1);

const statics = new CANNON.Body({ mass: 0, material: matSt, collisionFilterGroup: G_ST, collisionFilterMask: G_SQ | G_CLAW });
function sbox(x0, x1, y0, y1, z0, z1) {
  statics.addShape(new CANNON.Box(new CANNON.Vec3((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)), new CANNON.Vec3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
}
sbox(BX0, BX1, -0.3, 0, BZ0, CHZ);              // floor behind the chute
sbox(CHX, BX1, -0.3, 0, CHZ, BZ1);              // floor right of the chute
sbox(BX0 - 0.2, BX0, -2, CEIL, BZ0, BZ1);        // left wall
sbox(BX1, BX1 + 0.2, -2, CEIL, BZ0, BZ1);        // right wall
sbox(BX0, BX1, -2, CEIL, BZ0 - 0.2, BZ0);        // back wall
sbox(BX0, BX1, -2, CEIL, BZ1, BZ1 + 0.2);        // front glass
sbox(BX0, BX1, CEIL, CEIL + 0.2, BZ0, BZ1);      // ceiling
sbox(CHX - 0.015, CHX + 0.015, 0, CH_H, CHZ, BZ1); // chute walls
sbox(BX0, CHX, 0, CH_H, CHZ - 0.015, CHZ + 0.015);
sbox(BX0, CHX, -1.6, -1.4, CHZ, BZ1);           // catch tray far below the chute
world.addBody(statics);

/* ================= the claw ================= */
const hub = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: G_CLAW, collisionFilterMask: G_SQ, allowSleep: false });
hub.addShape(new CANNON.Sphere(0.12), new CANNON.Vec3(0, -0.01, 0));
hub.position.set(HOME.x, TOP_Y, HOME.z);
hub.isHub = true;
world.addBody(hub);
const hubMesh = new THREE.Group();
{
  const dome = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.24], [0.045, 0.24], [0.055, 0.2], [0.1, 0.175], [0.15, 0.12], [0.165, 0.06], [0.16, 0.02], [0.135, -0.02], [0.13, -0.06], [0.09, -0.11], [0, -0.13]].map((q) => new THREE.Vector2(q[0], q[1])).reverse(), 40), mats.metal); dome.castShadow = true;
  const cap = new THREE.Mesh(new THREE.LatheGeometry([[0.056, 0.205], [0.103, 0.182], [0.156, 0.125], [0.17, 0.075]].map((q) => new THREE.Vector2(q[0], q[1])).reverse(), 40), mats.trim);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.013, 10, 48), mats.led); band.rotation.x = Math.PI / 2; band.position.y = 0.04; // LED ring: green ready, gold moving, pink grabbing
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 10), mats.led); eye.position.y = -0.115;
  hubMesh.add(dome, cap, band, eye); scene.add(hubMesh);
}
const Y = new CANNON.Vec3(0, 1, 0), Z = new CANNON.Vec3(0, 0, 1), DOWN = new CANNON.Vec3(0, -1, 0);
const qAxis = (axis, ang) => new CANNON.Quaternion().setFromAxisAngle(axis, ang);
const dir1 = [Math.sin(UP_TILT), -Math.cos(UP_TILT)], dir2 = [Math.sin(HOOK_ANG), -Math.cos(HOOK_ANG)];
const P1 = [dir1[0] * UP_LEN, dir1[1] * UP_LEN], TIP = [P1[0] + dir2[0] * HOOK_LEN, P1[1] + dir2[1] * HOOK_LEN];
const arms = [];
const bladeG = (() => {
  const cv = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(P1[0] * 0.55 + 0.022, P1[1] * 0.5, 0), new THREE.Vector3(P1[0] + 0.004, P1[1] * 0.97, 0), new THREE.Vector3(TIP[0], TIP[1], 0)]), n = 26, L = [], R = [];
  for (let i = 0; i <= n; i++) { const u = i / n, p = cv.getPoint(u), t = cv.getTangent(u), w = 0.031 * (1 - u * 0.5) * (0.8 + 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.3))); L.push(new THREE.Vector2(p.x - t.y * w, p.y + t.x * w)); R.push(new THREE.Vector2(p.x + t.y * w, p.y - t.x * w)); }
  const g = extrude(new THREE.Shape(L.concat(R.reverse())), 0.046, 0.009, 3); g.translate(0, 0, -0.023); return g;
})();
let MOTOR_SIGN = 1;
for (let k = 0; k < 3; k++) {
  const a = k * Math.PI * 2 / 3, rx = Math.sin(a), rz = Math.cos(a);
  const phi = Math.atan2(-rz, rx), qY = qAxis(Y, phi);
  const pivotA = new CANNON.Vec3(rx * PIVOT_R, PIVOT_Y, rz * PIVOT_R);
  const body = new CANNON.Body({ mass: 0.12, material: matArm, collisionFilterGroup: G_CLAW, collisionFilterMask: G_SQ | G_ST, angularDamping: 0.6, linearDamping: 0.1, allowSleep: false });
  body.addShape(new CANNON.Box(new CANNON.Vec3(0.024, UP_LEN / 2, 0.042)), new CANNON.Vec3(P1[0] / 2, P1[1] / 2, 0), qAxis(Z, UP_TILT));
  body.addShape(new CANNON.Box(new CANNON.Vec3(0.024, HOOK_LEN / 2, 0.042)), new CANNON.Vec3((P1[0] + TIP[0]) / 2, (P1[1] + TIP[1]) / 2, 0), qAxis(Z, HOOK_ANG));
  body.addShape(new CANNON.Sphere(TIP_R), new CANNON.Vec3(TIP[0], TIP[1], 0));
  body.position.set(hub.position.x + pivotA.x, hub.position.y + pivotA.y, hub.position.z + pivotA.z);
  body.quaternion.copy(qY.mult(qAxis(Z, IDLE)));
  body.armIdx = k;
  world.addBody(body);
  const hinge = new CANNON.HingeConstraint(hub, body, { pivotA, axisA: new CANNON.Vec3(-rz, 0, rx), pivotB: new CANNON.Vec3(0, 0, 0), axisB: new CANNON.Vec3(0, 0, 1), collideConnected: false });
  hinge.enableMotor();
  world.addConstraint(hinge);
  // matching visual
  const g = new THREE.Group();
  const blade = new THREE.Mesh(bladeG, mats.metal), bolt = (r, x, y, m) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.082, 18), m); q.rotation.x = Math.PI / 2; q.position.set(x, y, 0); return q; };
  const tip = new THREE.Mesh(new THREE.SphereGeometry(TIP_R + 0.006, 18, 14), mats.tip); tip.position.set(TIP[0], TIP[1], 0); tip.scale.z = 1.25;
  [blade, bolt(0.034, 0, 0, mats.gold), bolt(0.02, P1[0] * 0.99, P1[1] * 0.96, mats.gold), tip].forEach((m) => { m.castShadow = true; g.add(m); });
  scene.add(g);
  arms.push({ k, body, hinge, mesh: g, qY, pivotA, qInv: qY.inverse(), target: IDLE, force: 40, speed: 3, grip: T.grip, th: IDLE });
}
function armAngle(a) {
  const v = a.qInv.mult(a.body.quaternion).vmult(DOWN);
  return Math.atan2(v.x, -v.y);
}
function snapArm(a, ang) {
  // hard mechanical stop: put a prong that got shoved past its range back on its hinge at the limit
  a.body.quaternion.copy(a.qY.mult(qAxis(Z, ang)));
  a.body.position.set(hub.position.x + a.pivotA.x, hub.position.y + a.pivotA.y, hub.position.z + a.pivotA.z);
  a.body.velocity.copy(hub.velocity); a.body.angularVelocity.set(0, 0, 0);
}
function driveArms() {
  for (const a of arms) {
    let th = armAngle(a);
    if (th > OPEN_MAX + 0.08 || th < CLOSE_MIN - 0.08) { th = clamp(th, CLOSE_MIN, OPEN_MAX); snapArm(a, th); }
    a.th = th;
    let w = clamp((a.target - th) * 10, -a.speed, a.speed), F = a.force;
    if (th > OPEN_MAX) { w = -3; F = 400; } else if (th < CLOSE_MIN) { w = 3; F = 400; } // mechanical stops
    a.hinge.setMotorSpeed(MOTOR_SIGN * w);
    a.hinge.setMotorMaxForce(F);
  }
}
function setArms(target, force, speed) { for (const a of arms) { a.target = target; a.force = force; a.speed = speed || 3; } }

/* ================= squishes ================= */
const looks = {}; // id -> {geo, front, back textures, base/shell materials}
const MOODS = ["open", "happy", "wink"];
async function makeLooks() {
  await Promise.all(SQ.map(async (s, i) => {
    const [f, b] = await Promise.all([artCanvas(s, MOODS[i % 3]), artCanvas(s, "back")]);
    const t = TYPE[s.type] || DEF, w = 0.72 * t[0];
    const L = { front: texFrom(f), back: texFrom(b), scale: new THREE.Vector3(w, w / t[1], w * t[2]),
      sheen: new THREE.Color("#ffffff").lerp(new THREE.Color(s.body), 0.55), geo: buildModel(s) };
    L.base = plushLook(L, false, false);
    if (!LITE) L.shell = plushLook(L, true, false);
    looks[s.id] = L;
  }));
}
let squishes = [], uid = 0, bag = [];
const pickMeshes = [];
function nextSquish() {
  if (!bag.length) { bag = SQ.map((s) => s.id); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
  return byId[bag.pop()];
}
const FACE = new CANNON.Vec3(0, 0.8, 0.6).unit();
function addSquish(x, y, z, forceId) {
  const s = forceId ? byId[forceId] : nextSquish(), p = profile(s);
  const body = new CANNON.Body({ mass: p.mass, material: matSq[p.grip], linearDamping: 0.12, angularDamping: 0.45,
    collisionFilterGroup: G_SQ, collisionFilterMask: G_SQ | G_CLAW | G_ST, allowSleep: true, sleepSpeedLimit: 0.12, sleepTimeLimit: 0.8 });
  const r = p.d / 2, ox = p.w / 2 - r, oy = p.h / 2 - r;
  body.addShape(new CANNON.Sphere(r * 1.04));
  if (ox > 0.02) { body.addShape(new CANNON.Sphere(r), new CANNON.Vec3(ox, 0, 0)); body.addShape(new CANNON.Sphere(r), new CANNON.Vec3(-ox, 0, 0)); }
  if (oy > 0.02) { body.addShape(new CANNON.Sphere(r * 0.95), new CANNON.Vec3(0, oy, 0)); body.addShape(new CANNON.Sphere(r * 0.95), new CANNON.Vec3(0, -oy, 0)); }
  body.position.set(x, y, z);
  body.quaternion.copy(qAxis(Y, rnd(-Math.PI, Math.PI)).mult(qAxis(new CANNON.Vec3(1, 0, 0), -Math.PI / 2 + rnd(-0.6, 0.6))));
  const sq = { id: ++uid, s, p, body, gold: false, squash: 0, slip: 0 };
  body.sq = sq;
  body.addEventListener("collide", (e) => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v > 2.4) { if (claw.state !== "title") Sound.boing(Math.min(1, (v - 2.4) / 6)); sq.squash = Math.min(0.16, v * 0.022); }
  });
  world.addBody(body);
  const L = looks[s.id];
  const g = new THREE.Group(), base = new THREE.Mesh(L.geo, L.base);
  base.castShadow = true; base.receiveShadow = true; base.userData.sq = sq; g.add(base); pickMeshes.push(base);
  sq.meshes = [base];
  if (L.shell) { // fur shells: one instanced draw, each instance is one layer of pile
    const fur = new THREE.InstancedMesh(L.geo, L.shell, FUR.shells), I = new THREE.Matrix4();
    for (let k = 0; k < FUR.shells; k++) fur.setMatrixAt(k, I);
    fur.receiveShadow = true; fur.frustumCulled = false; g.add(fur); sq.meshes.push(fur);
  }
  g.scale.set(p.w, p.h, p.d);
  scene.add(g);
  sq.group = g;
  squishes.push(sq);
  return sq;
}
function removeSquish(sq) {
  world.removeBody(sq.body);
  scene.remove(sq.group);
  sq.meshes.forEach((m) => { const i = pickMeshes.indexOf(m); if (i >= 0) pickMeshes.splice(i, 1); });
  squishes = squishes.filter((q) => q !== sq);
}
function makeGold(sq) {
  sq.gold = true;
  const L = looks[sq.s.id];
  L.goldBase = L.goldBase || plushLook(L, false, true);
  if (L.shell) L.goldShell = L.goldShell || plushLook(L, true, true);
  sq.meshes[0].material = L.goldBase; if (sq.meshes[1]) sq.meshes[1].material = L.goldShell;
}
function ensureGold() {
  if (squishes.some((q) => q.gold)) return;
  const top = squishes.filter((q) => !(q.body.position.x < CHX && q.body.position.z > CHZ)).sort((a, b) => b.body.position.y - a.body.position.y).slice(0, 8);
  if (top.length) makeGold(top[Math.floor(Math.random() * top.length)]);
}
// spawn in non-overlapping cells, layer by layer (overlapping spawns explode in a physics engine)
const CELLS = [];
[-0.95, -0.32, 0.31, 0.94].forEach((x) => [-0.55, 0, 0.55].forEach((z) => { if (!(x < CHX + 0.3 && z > CHZ - 0.1)) CELLS.push([x, z]); }));
function spawnRain(n, high) {
  const cells = CELLS.slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < n; i++) {
    const c = cells[i % cells.length], layer = Math.floor(i / cells.length);
    const y = high ? 2.05 + layer * 0.5 : 0.35 + layer * 0.58;
    addSquish(c[0] + rnd(-0.06, 0.06), Math.min(y, CEIL - 0.35), c[1] + rnd(-0.05, 0.05));
  }
}

/* ================= game state ================= */
const claw = { x: HOME.x, y: TOP_Y, z: HOME.z, vx: 0, vz: 0, state: "loading", t: 0, timer: TURN_TIME, lastTick: 99, carrying: null, said: {} };
const game = { tokens: START_TOKENS, caught: 0, pts: 0, got: [], newBest: false, flash: 0, sent: false };
// points per catch: 10 per difficulty star (10/20/30), doubled for a sparkly golden squish
const pointsFor = (q) => 10 * starsFor(q.s) * (q.gold ? 2 : 1);
function track(ev) {
  const url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return;
  try { fetch(url, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify(ev) }).catch(() => {}); } catch (e) {}
}
const input = { left: false, right: false, up: false, down: false, target: null };
let dragId = null;
let contactInfo = { hub: false, support: new Set(), touch: new Map() };

function startGame() {
  if (claw.state === "loading") return;
  Sound.init(); Sound.musicStart(); Sound.coin();
  game.tokens = START_TOKENS; game.caught = 0; game.pts = 0; game.got = []; game.newBest = false; game.sent = false;
  store.plays++; save("sf_claw3d", store);
  track({ ev: "claw_play" });
  getTicket();
  el.title.hidden = true; el.over.hidden = true;
  // drop focus from the hidden overlay (Safari keeps it on the nickname box after a click), so arrows/WASD reach the game
  try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (e) {}
  if (squishes.length < REFILL_BELOW) refill();
  ensureGold();
  nextTurn();
}
function nextTurn() {
  claw.state = "ready"; claw.timer = TURN_TIME; claw.lastTick = 99; claw.carrying = null; claw.said = {};
  arms.forEach((a) => { a.grip = T.grip * rnd(1 - T.spread, 1 + T.spread); });
  setArms(IDLE, 40, 3);
  updatePad();
}
function doDrop() {
  if (claw.state !== "ready") return;
  game.tokens--; Sound.coin(); Sound.zip(false);
  claw.state = "drop"; claw.t = 0; claw.vx = claw.vz = 0; input.target = null;
  setArms(T.open, T.openForce, 3);
  updatePad();
}
function refill() {
  const n = Math.min(6, BIN_COUNT - squishes.length);
  if (n <= 0) return;
  spawnRain(n, true); Sound.rain(); ensureGold();
}

/* one fixed 1/120 s step of the claw logic */
function control(dt) {
  const c = claw;
  switch (c.state) {
    case "ready": {
      const ix = (input.left ? -1 : 0) + (input.right ? 1 : 0), iz = (input.up ? -1 : 0) + (input.down ? 1 : 0);
      if (ix || iz) input.target = null;
      let wx, wz;
      if (input.target) {
        const gx = clamp(input.target.x, LIM.x0, LIM.x1) - c.x, gz = clamp(input.target.z, LIM.z0, LIM.z1) - c.z;
        const dist = Math.hypot(gx, gz), sp = Math.min(MOVE_V, dist * 6);
        wx = dist > 1e-6 ? gx / dist * sp : 0; wz = dist > 1e-6 ? gz / dist * sp : 0;
        if (dist < 0.003 && dragId === null) { c.x += gx; c.z += gz; c.vx = c.vz = 0; wx = wz = 0; input.target = null; }
      } else {
        const n = ix && iz ? Math.SQRT1_2 : 1;
        wx = ix * MOVE_V * n; wz = iz * MOVE_V * n;
      }
      c.vx += clamp(wx - c.vx, -MOVE_A * dt, MOVE_A * dt);
      c.vz += clamp(wz - c.vz, -MOVE_A * dt, MOVE_A * dt);
      c.x += c.vx * dt; c.z += c.vz * dt;
      if (c.x < LIM.x0) { c.x = LIM.x0; c.vx = 0; } if (c.x > LIM.x1) { c.x = LIM.x1; c.vx = 0; }
      if (c.z < LIM.z0) { c.z = LIM.z0; c.vz = 0; } if (c.z > LIM.z1) { c.z = LIM.z1; c.vz = 0; }
      const sp = Math.hypot(c.vx, c.vz) / MOVE_V;
      Sound.motor(Math.min(1, sp), 0.8 + sp * 0.5);
      c.timer -= dt;
      const sec = Math.ceil(c.timer);
      if (sec <= 5 && sec < c.lastTick && sec > 0) { c.lastTick = sec; Sound.tick(false); }
      if (c.timer <= 0) { Sound.tick(true); pop("Time's up!", hubTip(), "#ffd166"); doDrop(); }
      break;
    }
    case "drop": {
      Sound.motor(0.75, 1.5);
      c.t += dt;
      const ci = contactInfo;
      const stop = c.t > 0.25 && (ci.hub || ci.support.size >= 2 || c.y <= MIN_Y);
      if (stop) {
        c.state = "grab"; c.t = 0; Sound.motor(0, 1);
        Sound.thunk(!(ci.hub || ci.support.size)); if (ci.hub || ci.support.size) Sound.boing(0.25);
        const near = nearestUnder();
        if (near && near.off < 0.22) pop("Nice aim!", hubTip(), "#7dffb0");
        // remember how centred the claw landed on each squish: that's the player's aim, before the prongs drag things
        c.landing = new Map();
        for (const q of squishes) {
          const p = q.body.position;
          c.landing.set(q, Math.hypot(p.x - hub.position.x, p.z - hub.position.z) / (Math.max(q.p.w, q.p.h) / 2));
        }
      } else c.y = Math.max(MIN_Y, c.y - DROP_V * dt * Math.min(1, c.t * 4));
      break;
    }
    case "grab": {
      c.t += dt;
      if (c.t > 0.12 && !c.said.close) { c.said.close = true; Sound.clack(); arms.forEach((a) => { a.target = T.closed; a.force = a.grip; a.speed = T.closeSpeed; }); }
      if (c.t > 0.7 && !c.said.grip) { c.said.grip = true; tryGrip(); }
      if (c.t > 0.95) { c.state = "lift"; c.t = 0; Sound.zip(true); }
      break;
    }
    case "lift": {
      c.t += dt;
      Sound.motor(0.8, 1.15);
      c.y = Math.min(TOP_Y, c.y + LIFT_V * dt * Math.min(1, c.t * 3));
      if (c.y >= TOP_Y) {
        c.state = "carry"; c.t = 0;
        arms.forEach((a) => { a.force *= T.relax; }); // the claw loosens a touch at the top
        if (grip) setGripCap(grip.cap * T.relax);
      }
      break;
    }
    case "carry": {
      c.t += dt;
      const gx = HOME.x - c.x, gz = HOME.z - c.z, dist = Math.hypot(gx, gz);
      const sp = Math.min(CARRY_V, dist * 2.5, c.t * 1.8); // ease in/out: jerky starts would rip squishes out
      if (dist < 0.004) { c.x = HOME.x; c.z = HOME.z; c.state = "release"; c.t = 0; Sound.motor(0, 1); }
      else { c.x += gx / dist * sp * dt; c.z += gz / dist * sp * dt; Sound.motor(Math.min(1, sp / CARRY_V) * 0.9, 0.9); }
      break;
    }
    case "release": {
      c.t += dt;
      if (c.t > 0.15 && !c.said.open) { c.said.open = true; dropGrip(); setArms(0.98, 30, 3); }
      // a little shake so tall squishes don't stay wedged between the prongs
      c.y = TOP_Y + (c.t > 0.45 && c.t < 1.05 ? Math.sin((c.t - 0.45) * 42) * 0.03 : 0);
      if (c.t > 1.1 && !c.said.idle) { c.said.idle = true; setArms(IDLE, 40, 3); }
      if (c.t > 1.5) {
        if (squishes.length < REFILL_BELOW) refill();
        if (game.tokens > 0) nextTurn(); else { c.state = "ending"; c.t = 0; updatePad(); }
      }
      break;
    }
    case "ending": {
      c.t += dt;
      if (game.tokens > 0) nextTurn(); else if (c.t > 1.8) gameOver();
      break;
    }
  }
  // kinematic hub follows the claw position exactly
  hub.velocity.set((c.x - hub.position.x) / dt, (c.y - hub.position.y) / dt, (c.z - hub.position.z) / dt);
  driveArms();
  // a gentle nudge so resting squishes tend to lie face up toward the player (not while the claw has them)
  for (const q of squishes) {
    const b = q.body;
    if (b.sleepState === CANNON.Body.SLEEPING || contactInfo.touch.has(q)) continue;
    const f = b.quaternion.vmult(Z), tq = f.cross(FACE);
    b.torque.x += tq.x * 0.9 * b.mass; b.torque.y += tq.y * 0.9 * b.mass; b.torque.z += tq.z * 0.9 * b.mass;
  }
}

function afterStep(dt) {
  // read this step's contacts: what the hub and each prong are touching
  const ci = { hub: false, support: new Set(), touch: new Map() };
  for (const c of world.contacts) {
    const A = c.bi, B = c.bj;
    let sq, other, ny;
    if (A.sq && !B.sq) { sq = A.sq; other = B; ny = c.ni.y; } else if (B.sq && !A.sq) { sq = B.sq; other = A; ny = -c.ni.y; } else continue;
    if (other === hub) { ci.hub = true; continue; }
    if (other.armIdx === undefined) continue;
    let set = ci.touch.get(sq); if (!set) ci.touch.set(sq, (set = new Set()));
    set.add(other.armIdx);
    if (ny > 0.45) ci.support.add(other.armIdx); // prong resting on top of a squish
  }
  contactInfo = ci;
  const c = claw;
  // is the grip holding? an overloaded grip joint lets the squish sag, and past slipDist it pulls free
  if (grip) {
    const p = grip.sq.body.position, hp = hub.position, pa = grip.pA;
    const sag = Math.hypot(hp.x + pa.x - p.x, hp.y + pa.y - p.y, hp.z + pa.z - p.z);
    grip.sag = sag;
    if (!c.said.got && (c.state === "lift" || c.state === "carry") && p.y > 1.0) { c.said.got = true; pop("Got one!", hubTip(), "#fff"); Sound.grip(grip.off); }
    if (sag > T.slipDist) {
      // the grip let go, but the closed prongs may still cradle it all the way to the chute, so don't call it lost yet
      const sq = grip.sq; dropGrip();
      arms.forEach((a) => { a.target = T.closed; });
      c.slipping = { sq, loose: 0, carry: c.state === "carry" };
    }
  }
  // a slipping squish only counts as lost once it has really fallen away from the claw
  if (c.slipping) {
    const s = c.slipping, p = s.sq.body.position;
    if (!squishes.includes(s.sq) || c.state === "release" || c.state === "ready" || c.state === "ending") c.slipping = null; // caught or turn over
    else {
      s.loose = contactInfo.touch.has(s.sq) ? 0 : s.loose + dt;
      if (s.carry || c.state === "carry") s.carry = true;
      if (hub.position.y - p.y > 0.95 || (s.loose > 0.35 && hub.position.y - p.y > 0.5)) {
        if (!(p.x < CHX && p.z > CHZ)) { pop(s.carry ? "So close!" : "Oops!", p, "#ffd166"); Sound.slip(); }
        c.slipping = null;
      }
    }
  }
  // the prize chute: anything that drops out of the bottom on the chute side is caught
  for (const q of squishes.slice()) {
    const p = q.body.position;
    if (p.y < -0.3 && p.x < CHX && p.z > CHZ) { removeSquish(q); if (c.state !== "title" && c.state !== "loading") onCatch(q); }
    else if (p.y < -3 || isNaN(p.x) || isNaN(p.y)) removeSquish(q);
  }
}

function tick() { control(STEP); world.step(STEP); afterStep(STEP); }

function nearestUnder() {
  let best = null;
  for (const q of squishes) {
    const p = q.body.position, dx = p.x - claw.x, dz = p.z - claw.z;
    if (p.y > claw.y) continue;
    const off = Math.hypot(dx, dz) / (Math.max(q.p.w, q.p.h) / 2);
    if (off < 1 && (!best || p.y > best.q.body.position.y - 0.15 && off < best.off)) best = { q, off };
  }
  return best;
}
/* the grip: when at least two prongs are pressing on one squish, a joint forms between the hub and that squish.
   Its force limit is built from each touching prong's own strength, how slippery the squish is, how centred the
   claw is and whether all three prongs made contact. Weight and jolts beyond that limit make it sag and slip. */
let grip = null;
function tryGrip() {
  let best = null;
  for (const [sq, set] of contactInfo.touch) {
    if (set.size < 2) continue;
    const p = sq.body.position;
    if (p.y > hub.position.y) continue;
    const offNow = Math.hypot(p.x - hub.position.x, p.z - hub.position.z) / (Math.max(sq.p.w, sq.p.h) / 2);
    if (offNow > 0.95) continue;
    const off = Math.max(offNow, (claw.landing && claw.landing.get(sq)) || 0);
    const score = set.size * 2 - off;
    if (!best || score > best.score) best = { sq, set, off, score };
  }
  claw.lastGrip = best ? { id: best.sq.s.id, arms: best.set.size, off: best.off } : null;
  if (!best) return;
  let sum = 0; for (const i of best.set) sum += arms[i].grip;
  const center = Math.max(0.15, 1 - 0.85 * best.off * best.off);
  const cap = sum * GRIP_FRIC[best.sq.p.grip] * center * (best.set.size === 3 ? 1 : T.twoArm) * T.capK;
  const p = best.sq.body.position;
  const pA = new CANNON.Vec3(p.x - hub.position.x, p.y - hub.position.y, p.z - hub.position.z);
  // cannon clamps constraint impulses per step, so a force limit in newtons is cap * STEP
  const con = new CANNON.PointToPointConstraint(hub, pA, best.sq.body, new CANNON.Vec3(0, 0, 0), cap * STEP);
  world.addConstraint(con);
  grip = { sq: best.sq, con, cap, pA, off: best.off, arms: best.set.size, weight: best.sq.body.mass * GRAV, sag: 0 };
  claw.lastGrip.cap = cap; claw.lastGrip.weight = grip.weight;
  // prongs hug where they are instead of squeezing further, and lightly: the grip joint's limit decides what holds
  for (const a of arms) { a.target = a.th - 0.06; a.force = a.grip * T.hug; }
}
function setGripCap(cap) {
  if (!grip) return;
  grip.cap = cap;
  grip.con.equations.forEach((e) => { e.maxForce = cap * STEP; e.minForce = -cap * STEP; });
}
function dropGrip() {
  if (!grip) return;
  world.removeConstraint(grip.con);
  grip.sq.body.wakeUp();
  grip = null;
}
function hubTip() { return { x: claw.x, y: claw.y - 0.55, z: claw.z }; }

function onCatch(q) {
  const s = q.s, isNew = !store.shelf[s.id];
  store.shelf[s.id] = (store.shelf[s.id] || 0) + 1;
  if (q.gold) store.gold[s.id] = true;
  const pts = pointsFor(q);
  game.caught++; game.pts += pts; game.got.push({ s, gold: q.gold });
  const bonus = (isNew ? 1 : 0) + (q.gold ? 2 : 0);
  game.tokens += bonus;
  if (game.pts > (store.bestPts || 0)) { store.bestPts = game.pts; game.newBest = true; }
  if (game.caught > store.best) store.best = game.caught;
  save("sf_claw3d", store);
  Sound.win(q.gold); if (bonus) setTimeout(() => Sound.bonus(), 650);
  game.flash = q.gold ? 2.4 : 1.6;
  burst({ x: HOME.x, y: 0.25, z: HOME.z }, q.gold ? 90 : 46, q.gold); st.flash.setRGB(0.22, 0.12, 0.2);
  pop((q.gold ? "GOLDEN! " : "Caught! ") + "+" + pts, { x: HOME.x, y: 0.5, z: HOME.z }, q.gold ? "#ffd166" : "#7dffb0");
  showToast(s, isNew, q.gold, bonus);
  renderShelf(); updatePad();
}
function gameOver() {
  claw.state = "over"; Sound.over(); Sound.motor(0, 1);
  const n = game.caught;
  el.overText.innerHTML = n === 0 ? "No squishes this time. Aim for the middle, check the side view, and try again!" :
    "You caught <b>" + n + "</b> squish" + (n === 1 ? "" : "es") + " for <b>" + game.pts + "</b> points!" +
    (game.newBest ? " 🏆 New best!" : " Best: " + (store.bestPts || 0) + ".");
  el.overGot.innerHTML = game.got.map((g) => window.squishSVG(g.s, "happy")).join("");
  // leaderboard entry: only for a real score; name is plain text (cleaned + checked here and again on the server)
  el.nameForm.hidden = !(game.pts > 0);
  el.nameMsg.textContent = "";
  el.nameIn.value = load("sf_claw3d_name", "");
  if (window.showMeet) window.showMeet(game.got.length ? game.got[game.got.length - 1].s : null, "claw");
  el.over.hidden = false; updatePad();
  track({ ev: "claw_over" });
  setTimeout(() => { try { (game.pts > 0 ? el.nameIn : el.again).focus({ preventScroll: true }); } catch (e) {} }, 50);
}

/* ================= leaderboard =================
   Names: letters, numbers and spaces only, max 10, no bad words (same rules as the server, which has the final say). */
const BAD_SUB = ["fuck","fuk","fck","fvck","phuck","shit","cunt","bitch","whore","slut","pusy","penis","vagina","porn","nazi",
  "hitler","retard","twat","wank","bastard","boob","tits","dildo","jiz","horny","sexy","niga","niger","nigr","fagot","molest",
  "suicide","orgasm","nude","naked","milf","cocaine","kkk","killyou","killurself","killyourself","stfu","wtf","omfg","bulshit",
  "ashole","dumbas","jackas","motherf","bdsm","hentai","xxx","boner","sperm","testicle","scrotum","clit"];
const BAD_WORD = ["ass","as","arse","cum","fag","sex","tit","rape","kys","damn","hel","crap","pis","poo","but","hoe","die","kil",
  "hate","stupid","idiot","dumb","loser","ugly","fat","dick","dik","cock","cok","pedo","anal","anus","semen","weed","fart","mf"];
const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", 9: "g" };
function cleanName(s) {
  return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 10);
}
function badName(name) {
  const n = name.toLowerCase().replace(/[0-9]/g, (d) => LEET[d] || d), joined = n.replace(/ /g, ""), squeezed = joined.replace(/(.)\1+/g, "$1");
  if (BAD_SUB.some((w) => joined.includes(w) || squeezed.includes(w))) return true;
  return n.split(" ").concat([joined]).map((w) => w.replace(/(.)\1+/g, "$1")).some((w) => BAD_WORD.includes(w) || BAD_WORD.includes(w.replace(/s$/, "")));
}
function renderBoard(top, mine) {
  el.board.textContent = "";
  if (!top || !top.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = "No scores yet. Be the first!"; el.board.appendChild(li); return; }
  top.slice(0, 10).forEach((r, i) => {
    const li = document.createElement("li"), nm = document.createElement("span"), pt = document.createElement("b");
    nm.textContent = (i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : (i + 1) + ". ") + r.n; // textContent: names are never HTML
    pt.textContent = r.p + " pts · " + r.c + " 🧸";
    if (mine && r.n === mine.n && r.p === mine.p) li.className = "me";
    li.append(nm, pt); el.board.appendChild(li);
  });
}
// one leaderboard save per game: the server hands out a one-time ticket when a game starts and only accepts a score
// with an unused ticket (so pressing Save again, or re-sending the request, can't add more entries)
function getTicket() {
  game.ticket = null;
  const url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return Promise.resolve(null);
  const want = game; // the game object is reused; tag the request with this start's play count
  const play = store.plays;
  return sfJSON(url + "?game=1&t=" + Date.now()).then((d) => { if (store.plays === play && d && d.t) want.ticket = d.t; return want.ticket; }).catch(() => null);
}
function loadBoard(mine) {
  const url = window.CONFIG && window.CONFIG.voteEndpoint; if (!url) return;
  sfJSON(url + "?board=1&t=" + Date.now()).then((d) => renderBoard(d.top, mine)).catch(() => { el.boardSub.textContent = "Couldn't load the leaderboard right now."; });
}
// strip anything that isn't a plain letter, number or space as it's typed (accents become plain letters)
el.nameIn.addEventListener("input", () => {
  const v = el.nameIn.value, c = v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").replace(/ {2,}/g, " ").slice(0, 10);
  if (c !== v) el.nameIn.value = c;
  el.nameMsg.textContent = "";
});
el.nameForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (game.sent || !(game.pts > 0)) return;
  const name = cleanName(el.nameIn.value);
  el.nameIn.value = name;
  if (!name) { el.nameMsg.textContent = "Type a nickname first (letters and numbers)."; return; }
  if (badName(name)) { el.nameMsg.textContent = "Please pick a different nickname."; return; }
  if (!game.ticket) {
    // the ticket request may have failed (offline); try once more, then ask them to retry
    el.nameMsg.textContent = "Connecting to the leaderboard…";
    getTicket().then((t) => { el.nameMsg.textContent = t ? "Ready! Press Save again." : "Couldn't reach the leaderboard. Check your internet and try again."; });
    return;
  }
  game.sent = true; save("sf_claw3d_name", name);
  const ticket = game.ticket; game.ticket = null; // used up: this game can't save again
  track({ board: { name, pts: game.pts, caught: game.caught, t: ticket } });
  track({ ev: "claw_board" });
  el.nameForm.hidden = true;
  el.nameMsg.textContent = "Saved! Check the leaderboard below the machine.";
  const mine = { n: name, p: game.pts };
  setTimeout(() => loadBoard(mine), 2500);
  setTimeout(() => { try { el.again.focus({ preventScroll: true }); } catch (x) {} }, 50);
});

/* ================= rendering ================= */
let W = 1, H = 1;
const tmpV = new THREE.Vector3();
let camFrozen = false;
function fitCamera() {
  if (camFrozen) return;
  const aspect = W / H; cam.aspect = aspect; cam.updateProjectionMatrix();
  const tgt = new THREE.Vector3(0, 0.95, 0.05), dir = new THREE.Vector3(0, 0.58, 1).normalize();
  const pts = [[-1.36, -0.5, 0.98], [1.36, -0.5, 0.98], [-1.34, 2.66, BZ0], [1.34, 2.66, BZ0], [-1.34, 2.62, 0], [1.34, 2.62, 0]];
  let d = 2;
  for (; d < 14; d += 0.04) {
    cam.position.copy(tgt).addScaledVector(dir, d); cam.lookAt(tgt); cam.updateMatrixWorld();
    if (pts.every((p) => { tmpV.set(p[0], p[1], p[2]).project(cam); return Math.abs(tmpV.x) <= 0.99 && Math.abs(tmpV.y) <= 0.99; })) break;
  }
}
function resize() {
  const r = el.canvas.getBoundingClientRect();
  W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
  st.size(W, H);
  fitCamera();
}
window.addEventListener("resize", resize);

const ray = new THREE.Raycaster();
const DOWN3 = new THREE.Vector3(0, -1, 0);
let showPip = load("sf_claw3d_pip", true);
let lastT = 0;
function render(time) {
  const dt = clamp(time - lastT, 0, 0.05); lastT = time; sparks.begin();
  // squishes follow their bodies, with a little squash when they land
  for (const q of squishes) {
    q.group.position.copy(q.body.position); q.group.quaternion.copy(q.body.quaternion);
    q.squash *= 0.86;
    q.group.scale.set(q.p.w * (1 + q.squash * 0.5), q.p.h * (1 + q.squash * 0.3), q.p.d * (1 - q.squash));
    if (q.gold) {
      const e = 0.16 + 0.1 * Math.sin(time * 5), b = q.body.position, r = q.p.w * 0.62;
      q.meshes.forEach((m) => { m.material.emissiveIntensity = e; });
      for (let i = 0; i < 9; i++) { const a = time * 1.3 + i * 0.698, tw = 0.5 + 0.5 * Math.sin(time * 6 + i * 2.1); sparks.put(b.x + Math.cos(a) * r, b.y + 0.12 + Math.sin(a * 1.7 + i) * 0.17, b.z + Math.sin(a) * r, 0.045 + 0.05 * tw, hot("#ffd45a", 2.6), 0.35 + 0.65 * tw, i % 2, a); }
    }
  }
  hubMesh.position.copy(hub.position);
  for (const a of arms) { a.mesh.position.copy(a.body.position); a.mesh.quaternion.copy(a.body.quaternion); }
  bridge.position.x = claw.x;
  lamp.position.set(claw.x, claw.y + 0.1, claw.z); lamp.target.position.set(claw.x, 0, claw.z); lamp.target.updateMatrixWorld();
  mats.led.color.copy(claw.state === "ready" || claw.state === "title" ? hot("#6dffae", 2.2) : grip ? hot("#ff5fae", 2.6) : hot("#ffc85a", 2.4));
  const party = game.flash > 0, beat = Math.floor(time * (party ? 9 : 2.4)) % 2; mats.bulbA.color.copy(hot(party ? "#7dffb0" : "#ffcf6a", beat ? 2.4 : 0.55)); mats.bulbB.color.copy(hot("#ff7fc4", beat ? 0.55 : 2.4));
  swing.forEach((q) => { q[0].rotation.z = Math.sin(time * 1.1 + q[1]) * q[2]; });
  motes.forEach((m) => { sparks.put(m[0] + Math.sin(time * 0.2 + m[3]) * 0.2, 0.5 + (m[1] + time * 0.03 + m[3]) % 2, m[2], 0.022, hot("#fff0d8", 1.3), 0.22 + 0.2 * Math.sin(time * 1.4 + m[3] * 3), 0, 0); });
  for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.life -= dt; if (b.life <= 0) { bits.splice(i, 1); continue; } b.vy -= 4.2 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.r += dt * 5; sparks.put(b.x, b.y, b.z, b.s, b.c, Math.min(1, b.life * 2), b.k, b.r); }
  sparks.end();
  carriage.position.set(claw.x, RAIL_Y - 0.08, claw.z);
  const top = RAIL_Y - 0.13, bot = hub.position.y + 0.18;
  cable.position.set(claw.x, (top + bot) / 2, claw.z); cable.scale.y = Math.max(0.01, top - bot);
  // aim: straight down from the claw onto whatever it would land on
  const aiming = claw.state === "ready";
  laser.visible = ring.visible = aiming;
  if (aiming) {
    ray.set(new THREE.Vector3(claw.x, claw.y - 0.2, claw.z), DOWN3);
    const hit = ray.intersectObjects(pickMeshes.concat(floorMeshes), false)[0];
    const hy = hit ? hit.point.y : 0;
    laser.position.set(claw.x, (claw.y - 0.2 + hy) / 2, claw.z); laser.scale.y = Math.max(0.01, claw.y - 0.2 - hy);
    ring.position.set(claw.x, hy + 0.012, claw.z);
    ring.scale.setScalar(1 + 0.07 * Math.sin(time * 6)); let col = "#ffffff";
    const q = hit && hit.object.userData.sq;
    if (q) {
      const off = Math.hypot(q.body.position.x - claw.x, q.body.position.z - claw.z) / (Math.max(q.p.w, q.p.h) / 2);
      col = off < 0.25 ? "#7dffb0" : off < 0.55 ? "#ffffff" : "#ffd166";
    }
    mats.ring.color.copy(hot(col, 1.7));
  }
  if (game.flash > 0) game.flash -= 1 / 60;
  el.machine.classList.toggle("flash", game.flash > 0);

  renderer.shadowMap.needsUpdate = true;
  st.pip = null;
  if (showPip) { // the side view is a second camera inside the same picture
    const pr = el.pip.getBoundingClientRect(), cr = el.canvas.getBoundingClientRect(), w = pr.width, h = pr.height;
    if (w > 1 && h > 1) { sideCam.aspect = w / h; sideCam.updateProjectionMatrix(); st.pip = { x: pr.left - cr.left, y: cr.bottom - pr.bottom, w, h, scene, cam: sideCam, before: () => { laser.visible = ring.visible = false; squishes.forEach((q) => { if (q.meshes[1]) q.meshes[1].visible = false; }); }, after: () => { squishes.forEach((q) => { if (q.meshes[1]) q.meshes[1].visible = true; }); } }; } // keep the side view clean, it's for judging depth
  }
  st.render([{ scene, cam }], dt);
  // HUD
  setText(el.tokens, game.tokens); setText(el.caught, game.caught); setText(el.pts, game.pts);
  const tsec = Math.max(0, Math.ceil(claw.timer));
  setText(el.timer, claw.state === "ready" ? "⏱ " + tsec : "⏱ –");
  el.timer.classList.toggle("low", claw.state === "ready" && tsec <= 5);
}
function setText(n, v) { v = String(v); if (n.textContent !== v) n.textContent = v; }

/* floating words over the 3D scene */
function pop(text, p, color) {
  tmpV.set(p.x, p.y, p.z).project(cam);
  const d = document.createElement("div");
  d.className = "pop"; d.textContent = text; d.style.color = color || "#fff";
  d.style.left = clamp((tmpV.x + 1) / 2 * 100, 18, 82) + "%"; d.style.top = clamp((1 - tmpV.y) / 2 * 100, 10, 90) + "%";
  el.stage.appendChild(d);
  setTimeout(() => d.remove(), 1350);
}

/* ================= loop ================= */
let last = 0, acc = 0, running = true, simOn = false;
function frame(ts) {
  if (!running) return;
  const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0; last = ts;
  if (simOn) {
    acc += dt; let n = 0;
    while (acc >= STEP && n < 8) { tick(); acc -= STEP; n++; }
    if (n >= 8) acc = 0;
  }
  render(ts / 1000);
  requestAnimationFrame(frame);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { running = false; Sound.suspend(); releaseAll(); }
  else if (!running) { running = true; last = 0; Sound.resume(); requestAnimationFrame(frame); }
});

/* ================= input ================= */
const held = { left: {}, right: {}, up: {}, down: {} };
function syncInput() {
  for (const k in held) input[k] = !!(held[k].key || held[k].btn);
  el.left.classList.toggle("on", input.left); el.right.classList.toggle("on", input.right);
  el.up.classList.toggle("on", input.up); el.down.classList.toggle("on", input.down);
}
function releaseAll() { for (const k in held) held[k] = {}; dragId = null; syncInput(); }
function updatePad() {
  const ready = claw.state === "ready";
  [el.left, el.right, el.up, el.down, el.drop].forEach((b) => { b.disabled = !ready; });
  if (!ready) { for (const k in held) held[k].btn = false; syncInput(); }
}
function nudge(k) {
  if (claw.state !== "ready") return;
  const d = 0.012;
  if (k === "left") claw.x = clamp(claw.x - d, LIM.x0, LIM.x1);
  if (k === "right") claw.x = clamp(claw.x + d, LIM.x0, LIM.x1);
  if (k === "up") claw.z = clamp(claw.z - d, LIM.z0, LIM.z1);
  if (k === "down") claw.z = clamp(claw.z + d, LIM.z0, LIM.z1);
}
const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "drop", Enter: "drop" };
// some keyboards/browsers leave e.code empty, so fall back to e.key
const KEYS2 = { ArrowLeft: "left", Left: "left", a: "left", ArrowRight: "right", Right: "right", d: "right", ArrowUp: "up", Up: "up", w: "up",
  ArrowDown: "down", Down: "down", s: "down", " ": "drop", Spacebar: "drop", Enter: "drop" };
const keyOf = (e) => KEYS[e.code] || KEYS2[e.key] || KEYS2[(e.key || "").toLowerCase()];
// only a text box the player can actually see (the nickname box) keeps the keys; a hidden one that kept focus doesn't
const typing = (t) => t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.offsetParent !== null && !t.closest("[hidden]");
window.addEventListener("keydown", (e) => {
  const k = keyOf(e); if (!k) return;
  if (typing(e.target)) return;
  if (e.target && e.target.tagName === "A" && e.code === "Enter") return;
  e.preventDefault();
  if (k === "drop") {
    if (e.repeat) return;
    if (claw.state === "title" || claw.state === "over") return startGame();
    return doDrop();
  }
  if (!held[k].key && !e.repeat) nudge(k);
  held[k].key = true; syncInput();
});
window.addEventListener("keyup", (e) => { const k = keyOf(e); if (!k) return; e.preventDefault(); if (k !== "drop") { held[k].key = false; syncInput(); } });
window.addEventListener("blur", releaseAll);
function holdButton(btn, k) {
  const up = () => { held[k].btn = false; syncInput(); };
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault(); if (btn.disabled) return;
    Sound.init();
    try { btn.setPointerCapture(e.pointerId); } catch (x) {}
    if (!held[k].btn) nudge(k);
    held[k].btn = true; syncInput();
  });
  btn.addEventListener("pointerup", up); btn.addEventListener("pointercancel", up); btn.addEventListener("lostpointercapture", up);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}
holdButton(el.left, "left"); holdButton(el.right, "right"); holdButton(el.up, "up"); holdButton(el.down, "down");
el.drop.addEventListener("pointerdown", (e) => {
  e.preventDefault(); if (el.drop.disabled) return;
  el.drop.classList.add("on"); setTimeout(() => el.drop.classList.remove("on"), 140);
  doDrop();
});
el.drop.addEventListener("click", (e) => { if (e.detail === 0) doDrop(); });
el.drop.addEventListener("contextmenu", (e) => e.preventDefault());

// tap / click a spot in the machine and the claw travels there (a squish you tap, or the floor)
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function aimAtPointer(e) {
  const r = el.canvas.getBoundingClientRect();
  if (showPip) { const p = el.pip.getBoundingClientRect(); if (e.clientX >= p.left && e.clientX <= p.right && e.clientY >= p.top && e.clientY <= p.bottom) return false; }
  const nd = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(nd, cam);
  const hit = ray.intersectObjects(pickMeshes, false)[0];
  const pt = hit ? hit.point : ray.ray.intersectPlane(floorPlane, new THREE.Vector3());
  if (!pt) return false;
  // a tap lands on the squish's surface facing you, which sits in front of its middle; pull 80% toward its centre
  const q = hit && hit.object.userData.sq;
  input.target = q ? { x: q.body.position.x + (pt.x - q.body.position.x) * 0.2, z: q.body.position.z + (pt.z - q.body.position.z) * 0.2, sq: q } : { x: pt.x, z: pt.z };
  return true;
}
el.canvas.addEventListener("pointerdown", (e) => {
  if (claw.state !== "ready") return;
  e.preventDefault(); Sound.init();
  if (!aimAtPointer(e)) return;
  dragId = e.pointerId; try { el.canvas.setPointerCapture(e.pointerId); } catch (x) {}
});
el.canvas.addEventListener("pointermove", (e) => { if (dragId === e.pointerId && claw.state === "ready") aimAtPointer(e); });
const endDrag = (e) => { if (dragId === e.pointerId) dragId = null; };
el.canvas.addEventListener("pointerup", endDrag); el.canvas.addEventListener("pointercancel", endDrag);
el.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

el.play.addEventListener("click", startGame);
el.again.addEventListener("click", startGame);
function setToggle(btn, on, a, b) {
  const t = on ? a : b, i = t.indexOf(" ");
  btn.innerHTML = t.slice(0, i) + '<span class="lbl">' + t.slice(i) + "</span>";
  btn.setAttribute("aria-pressed", on ? "true" : "false");
}
setToggle(el.gfx, LITE, "⚡ Lite", "✨ HD");
// switching graphics rebuilds every material, so it reloads the page (the shelf is saved; the current game restarts)
el.gfx.addEventListener("click", () => { setLite(!LITE); location.reload(); });
setToggle(el.music, Sound.musicOn(), "🎵 Music", "🔇 Music");
setToggle(el.sfx, Sound.sfxOn(), "🔊 Sounds", "🔈 Sounds");
setToggle(el.pipBtn, showPip, "👀 Side", "👀 Side");
el.pip.hidden = !showPip;
el.music.addEventListener("click", () => { const on = !Sound.musicOn(); Sound.init(); Sound.setMusic(on); if (on) Sound.musicStart(); setToggle(el.music, on, "🎵 Music", "🔇 Music"); el.music.blur(); });
el.sfx.addEventListener("click", () => { const on = !Sound.sfxOn(); Sound.init(); Sound.setSfx(on); if (on) Sound.blip(); setToggle(el.sfx, on, "🔊 Sounds", "🔈 Sounds"); el.sfx.blur(); });
el.pipBtn.addEventListener("click", () => { showPip = !showPip; save("sf_claw3d_pip", showPip); el.pip.hidden = !showPip; setToggle(el.pipBtn, showPip, "👀 Side", "👀 Side"); el.pipBtn.blur(); });

/* ================= toast + shelf ================= */
let toastTimer;
const starStr = (n) => "★".repeat(n) + "☆".repeat(3 - n);
function showToast(s, isNew, gold, bonus) {
  const st = starsFor(s);
  el.toast.className = "toast show" + (gold ? " gold" : "");
  el.toast.innerHTML = window.squishSVG(s, "happy") + "<div><b>" + (gold ? "✨ Golden " : "") + s.name + "!</b><span>" +
    (isNew ? "New on your shelf!" : "Another one for the shelf") + (bonus ? " +" + bonus + " token" + (bonus > 1 ? "s" : "") : "") +
    "</span><span>" + (st === 3 ? "Tricky catch " : st === 2 ? "Nice catch " : "Catch ") + starStr(st) + "</span></div>";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.toast.className = "toast" + (gold ? " gold" : ""); }, 2600);
}
function renderShelf() {
  const have = SQ.filter((s) => store.shelf[s.id]).length;
  const bestTxt = store.bestPts ? "Best game: " + store.bestPts + " pts." : store.best ? "Best game: " + store.best + " caught." : "";
  el.shelfSub.textContent = have === SQ.length ? "You caught all 24! 🏆 " + bestTxt :
    have + " of " + SQ.length + " caught" + (bestTxt ? ". " + bestTxt : ". Catch them all!") + " ★ = how tricky to grab (10 pts per ★).";
  el.shelfGrid.innerHTML = SQ.map((s) => {
    const n = store.shelf[s.id] || 0, st = "<em>" + starStr(starsFor(s)) + "</em>";
    if (!n) return '<div class="cell no">' + window.squishSVG(s, "open") + "???" + st + "</div>";
    return '<a class="cell' + (store.gold[s.id] ? " gold" : "") + '" href="/squishes/' + slug(s) + '">' + window.squishSVG(s, "happy") +
      (n > 1 ? "<i>×" + n + "</i>" : "") + s.name.replace(/ the /, "<br>the ") + st + "</a>";
  }).join("");
}

/* ================= boot ================= */
function calibrateMotor() {
  // find which motor direction opens the prongs (keeps the code independent of cannon's sign convention)
  const a = arms[0], before = armAngle(a);
  a.hinge.setMotorSpeed(1); a.hinge.setMotorMaxForce(60);
  for (let i = 0; i < 6; i++) world.step(STEP);
  MOTOR_SIGN = armAngle(a) > before ? 1 : -1;
}
(async function boot() {
  resize(); renderShelf(); updatePad(); loadBoard();
  try { if (document.fonts) await document.fonts.load("800 40px 'Baloo 2'"); } catch (e) {}
  await makeLooks();
  calibrateMotor();
  claw.state = "title";
  spawnRain(BIN_COUNT, false);
  for (let i = 0; i < 360; i++) tick(); // let most of the pile settle before anyone sees it
  ensureGold();
  el.loading.hidden = true; el.title.hidden = false;
  simOn = true;
  requestAnimationFrame(frame);
})();

/* hooks for automated tests */
window.__claw3d = {
  claw, game, arms, store, T, input, squishes: () => squishes, world, contact: () => contactInfo,
  start: startGame, drop: doDrop, over: gameOver, onCatch, nearestUnder, armAngle, profile, starsFor, setStars: (s) => { STARS = s; renderShelf(); },
  setXZ: (x, z) => { claw.x = clamp(x, LIM.x0, LIM.x1); claw.z = clamp(z, LIM.z0, LIM.z1); claw.vx = claw.vz = 0; },
  sim: (sec) => { const n = Math.round(sec / STEP); for (let i = 0; i < n; i++) tick(); },
  resetPile: () => { squishes.slice().forEach(removeSquish); spawnRain(BIN_COUNT, false); for (let i = 0; i < 360; i++) tick(); ensureGold(); },
  pause: (v) => { simOn = !v; },
  // video capture: hold(true) stops the live loop, then step with sim() and draw a frame with renderAt(t)
  hold: (v) => { if (v) running = false; else if (!running) { running = true; last = 0; requestAnimationFrame(frame); } },
  renderAt: (t) => render(t), canvas: el.canvas, getGrip: () => grip, armCMs, cam, fitCamera, freezeCam: (v) => { camFrozen = v; }, addSquish, removeSquish, motorSign: () => MOTOR_SIGN, LIM, HOME,
  // GPU cost check: renders n frames back to back and waits for the GPU, returns ms per frame
  studio: st, scene, burst, gpuMs: (n) => { const gl = renderer.getContext(), px = new Uint8Array(4); n = n || 20; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now(); for (let i = 0; i < n; i++) render(performance.now() / 1000); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (performance.now() - t0) / n; }
};

/* Plush models shared by Dream Catcher, Pickleball and Pinball: every squish as a real 3D soft toy (stuffed body, 3D ears,
   horns, fins, wings, tentacles) wearing the site's own art, front and back, with a velvet sheen and a short fur pile.
   Split out of claw3d.js on 2026-12-26 so the three games share one set of models. */
import { THREE, mergeGeometries, mergeVertices, LITE } from "studio";

/* [size, width/height, thickness/width, weight, grip (0 slippery, 1 normal, 2 grippy)] */
export const TYPE = {
  cat: [1, 1.15, 0.56, 1, 1], fox: [1, 1.15, 0.55, 1, 1], frog: [1, 1.2, 0.56, 1, 1], axolotl: [1, 1.2, 0.54, 1, 0],
  cow: [1.12, 1.2, 0.58, 1.25, 1], hedgehog: [0.94, 1.1, 0.62, 1, 2], owl: [0.88, 1.0, 0.66, 0.9, 1], pineapple: [0.95, 0.88, 0.6, 1.05, 1],
  unicorn: [1.04, 1.15, 0.55, 1.05, 0], shark: [1.14, 1.45, 0.5, 1.15, 0], mushroom: [1.05, 1.35, 0.45, 0.95, 1], bigfoot: [1.18, 1.05, 0.62, 1.25, 2],
  duck: [1, 1.35, 0.46, 1, 0], squid: [0.95, 0.82, 0.58, 0.95, 1], dino: [1.05, 1.15, 0.56, 1.1, 2], bee: [0.86, 1.1, 0.6, 0.8, 1],
  lion: [1.14, 1.05, 0.62, 1.2, 2], beet: [0.9, 0.95, 0.72, 1.05, 0], sloth: [1.14, 1.35, 0.46, 1.15, 1], dog: [1.04, 1.15, 0.56, 1.05, 1],
  icecream: [0.95, 0.82, 0.6, 1, 0]
};
export const DEF = [1, 1.15, 0.56, 1, 1];
const SHADOW = '<ellipse cx="100" cy="186" rx="64" ry="8" fill="rgba(74,59,92,.13)"/>';
/* Each squish is a real 3D plush: a stuffed, rounded body (superellipsoid) plus 3D ears, horns, fins, wings, tentacles
   and so on, built from the same shapes as the site's 2D art. The art is projected onto the model from the front
   (face side) and from the back (a face-less version), blended by which way the surface faces, so there are no seams.
   Fur: in HD the model is drawn again as 10 thin "shells" pushed out along the surface; a strand pattern cuts each
   shell away a little more, so the outline and surface read as short minky pile. Lite skips the shells. */
function artCanvas(s, mood) {
  return new Promise((ok) => {
    let svg = window.squishSVG(s, mood).replace(SHADOW, "");
    const S = LITE ? 256 : 512;
    svg = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="' + S + '" height="' + S + '" ');
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = S;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, S, S);
      if (mood === "back") { x.save(); x.scale(S / 200, S / 200); x.fillStyle = "#fff"; x.fillRect(140, 150, 13, 18); x.fillStyle = "#ff7fae"; x.fillRect(140, 150, 13, 5); x.restore(); }
      bleed(c, s.body);
      ok(c);
    };
    img.onerror = () => { const c = document.createElement("canvas"); c.width = c.height = 4; const x = c.getContext("2d"); x.fillStyle = s.body; x.fillRect(0, 0, 4, 4); ok(c); };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}
// spread every painted edge outwards into the empty canvas, so 3D parts a bit bigger than their drawing keep their colour
function bleed(c, fill) {
  const S = c.width, t = document.createElement("canvas"); t.width = t.height = S;
  const tx = t.getContext("2d"), x = c.getContext("2d");
  x.globalCompositeOperation = "destination-over";
  for (const r of [1, 2, 4, 8, 16, 32]) {
    const d = Math.max(1, Math.round(r * S / 256));
    tx.clearRect(0, 0, S, S); tx.drawImage(c, 0, 0);
    for (let a = 0; a < 8; a++) x.drawImage(t, Math.round(Math.cos(a * Math.PI / 4) * d), Math.round(Math.sin(a * Math.PI / 4) * d));
  }
  x.fillStyle = fill; x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = "source-over";
}
function texFrom(c) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* ---- model building. Model space: x = width, y = height, z = toward the face; the body fills -0.5..0.5 on each
   axis and the group is scaled by the squish's w, h, d. Art space is the 200x200 SVG (body ellipse centre 100,110). */
const PX = (sx) => (sx - 100) / 164, PY = (sy) => (110 - sy) / 140;
function smooth(g) { // weld and re-shade: soft, stuffed-looking normals with no hard creases
  g.deleteAttribute("uv"); g.deleteAttribute("normal"); g.clearGroups();
  const m = mergeVertices(g.index ? g : g, 1e-4); m.computeVertexNormals(); return m;
}
function bodyGeo(seg) {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), p = g.attributes.position;
  const f = (x, y, z, r) => Math.pow(Math.abs(2 * r * x), 2.25) + Math.pow(Math.abs(2 * r * y), y < 0 ? 2.6 : 2.2) + Math.pow(Math.abs(2 * r * z), 2.1);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let lo = 0, hi = 1;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (f(x, y, z, m) > 1) hi = m; else lo = m; }
    p.setXYZ(i, x * lo, y * lo, z * lo);
  }
  return smooth(g);
}
function pathShape(d) { // absolute M L Q C Z paths from the art
  const sh = new THREE.Shape(), tok = d.match(/[MLQCZ]|-?[\d.]+/g);
  let i = 0, cmd = "M";
  const n = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    if (/[MLQCZ]/.test(tok[i])) cmd = tok[i++];
    if (cmd === "M") { const a = PX(n()), b = PY(n()); sh.moveTo(a, b); cmd = "L"; }
    else if (cmd === "L") { const a = PX(n()), b = PY(n()); sh.lineTo(a, b); }
    else if (cmd === "Q") { const a = PX(n()), b = PY(n()), c = PX(n()), e = PY(n()); sh.quadraticCurveTo(a, b, c, e); }
    else if (cmd === "C") { const a = PX(n()), b = PY(n()), c = PX(n()), e = PY(n()), g = PX(n()), h = PY(n()); sh.bezierCurveTo(a, b, c, e, g, h); }
    else if (cmd === "Z" && i < tok.length && !/[MLQCZ]/.test(tok[i])) i++;
  }
  return sh;
}
const poly = (pts) => { const sh = new THREE.Shape(); pts.forEach((q, k) => (k ? sh.lineTo(PX(q[0]), PY(q[1])) : sh.moveTo(PX(q[0]), PY(q[1])))); return sh; };
function ell(cx, cy, rx, ry, rot) {
  const a = (rot || 0) * Math.PI / 180, pts = [];
  for (let k = 0; k < 28; k++) { const t = k / 28 * Math.PI * 2, x = Math.cos(t) * rx, y = Math.sin(t) * ry; pts.push([cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]); }
  return poly(pts);
}
const rrect = (x, y, w, h, r) => pathShape("M" + (x + r) + " " + y + " L" + (x + w - r) + " " + y + " Q" + (x + w) + " " + y + " " + (x + w) + " " + (y + r) +
  " L" + (x + w) + " " + (y + h - r) + " Q" + (x + w) + " " + (y + h) + " " + (x + w - r) + " " + (y + h) + " L" + (x + r) + " " + (y + h) +
  " Q" + x + " " + (y + h) + " " + x + " " + (y + h - r) + " L" + x + " " + (y + r) + " Q" + x + " " + y + " " + (x + r) + " " + y + "Z");
function buildModel(s) {
  const t = s.type, tr = (TYPE[t] || DEF)[2], Zw = (v) => v / tr; // Zw: a thickness given as a share of the width
  const parts = [bodyGeo(LITE ? 34 : 52)];
  const flap = (sh, z, thick) => { // a puffy, round-edged cut-out (ears, fins, leaves, wings)
    const th = Zw(thick), g = new THREE.ExtrudeGeometry(sh, { depth: th * 0.2, bevelEnabled: true, bevelThickness: th * 0.4, bevelSize: 0.012, bevelSegments: 3, curveSegments: 10 });
    g.translate(0, 0, z - th * 0.1); parts.push(smooth(g));
  };
  const ball = (cx, cy, rx, ry, z, rz) => { // rz: depth radius as a share of the width (defaults to round)
    const g = new THREE.SphereGeometry(1, 18, 12); g.scale(rx / 164, ry / 140, Zw(rz === undefined ? rx / 164 : rz)); g.translate(PX(cx), PY(cy), z); parts.push(smooth(g));
  };
  const spike = (x0, y0, x1, y1, r) => { // a soft cone from base to tip (horns)
    const bx = PX(x0), by = PY(y0), tx = PX(x1), ty = PY(y1), len = Math.hypot(tx - bx, ty - by);
    const g = new THREE.ConeGeometry(1, 1, 16, 3); g.scale(r / 164, len, Zw(r / 164)); g.rotateZ(Math.atan2(ty - by, tx - bx) - Math.PI / 2); g.translate((bx + tx) / 2, (by + ty) / 2, 0.04); parts.push(smooth(g));
  };
  const tube = (x0, y0, cx, cy, x1, y1, r, z) => {
    const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(PX(x0), PY(y0), z), new THREE.Vector3(PX(cx), PY(cy), z), new THREE.Vector3(PX(x1), PY(y1), z));
    parts.push(smooth(new THREE.TubeGeometry(c, 12, r / 164, 8)));
  };
  const both = (fn) => { fn(1); fn(-1); }, mx = (x, k) => (k > 0 ? x : 200 - x);
  if (t === "cat" || t === "fox") { const h = t === "fox" ? 22 : 30; both((k) => flap(poly([[mx(38, k), 82], [mx(50, k), h], [mx(88, k), 50]]), 0.04, 0.12)); }
  if (t === "frog") both((k) => ball(mx(66, k), 56, 25, 25, 0.12));
  if (t === "axolotl") [[34, 72, -35], [24, 94, -10], [30, 116, 20]].forEach((q) => both((k) => flap(ell(mx(q[0], k), q[1], 20, 7, q[2] * k), 0, 0.06)));
  if (t === "cow") { both((k) => spike(mx(62, k), 50, mx(56, k), 22, 7)); both((k) => flap(ell(mx(30, k), 78, 20, 10, 0), 0.02, 0.07)); }
  if (t === "hedgehog") {
    const pts = [];
    for (let i = 0; i <= 18; i++) { const ang = Math.PI * (1.05 + 0.9 * i / 18), r = i % 2 ? 98 : 80; pts.push([100 + Math.cos(ang) * r, 118 + Math.sin(ang) * r * 0.9]); }
    pts.push([100, 140]);
    flap(poly(pts), -0.16, 0.3);
  }
  if (t === "owl") both((k) => flap(poly([[mx(40, k), 66], [mx(44, k), 22], [mx(76, k), 48]]), 0.02, 0.1));
  if (t === "pineapple") {
    flap(poly([[100, 52], [84, 6], [96, 30], [100, 0], [104, 30], [116, 6]]), 0, 0.1);
    both((k) => flap(poly([[100, 52], [mx(64, k), 18], [mx(92, k), 40]]), 0, 0.08));
  }
  if (t === "unicorn") { both((k) => flap(poly([[mx(34, k), 74], [mx(30, k), 42], [mx(70, k), 52]]), 0.02, 0.09)); spike(100, 48, 100, 6, 11); }
  if (t === "shark") { flap(poly([[80, 48], [112, 6], [132, 52]]), 0, 0.09); both((k) => flap(poly([[mx(24, k), 118], [mx(0, k), 150], [mx(36, k), 140]]), 0.08, 0.07)); }
  if (t === "mushroom") ball(100, 62, 90, 52, -0.02, 0.36);
  if (t === "bigfoot") {
    flap(pathShape("M56 60 Q60 26 78 44 Q84 16 98 40 Q106 12 116 40 Q130 18 134 46 Q148 30 146 62Z"), 0.04, 0.2);
    both((k) => flap(ell(mx(20, k), 104, 18, 28, -12 * k), 0, 0.09));
  }
  if (t === "squid") {
    if (s.fin !== false) flap(pathShape("M60 56 L100 0 L140 56Z"), -0.04, 0.08);
    for (let k = 0; k < 6; k++) flap(rrect(34 + k * 23, 140, 16, 54, 8), 0.06, 0.1);
  }
  if (t === "dino") for (let j = 0; j < 5; j++) { const sx = 52 + j * 24; flap(poly([[sx - 12, 60 + Math.abs(j - 2) * 6], [sx, 22 + Math.abs(j - 2) * 8], [sx + 12, 60 + Math.abs(j - 2) * 6]]), -0.02, 0.08); }
  if (t === "bee") {
    both((k) => flap(ell(mx(44, k), 54, 26, 18, 0), -0.26, 0.04));
    both((k) => { tube(mx(86, k), 48, mx(76, k), 18, mx(64, k), 14, 3, 0.04); ball(mx(64, k), 14, 6.5, 6.5, 0.04); });
  }
  if (t === "lion") {
    for (let q = 0; q < 16; q++) { const a = q / 16 * Math.PI * 2; ball(100 + Math.cos(a) * 84, 112 + Math.sin(a) * 76, 21, 21, -0.06, 0.16); }
    both((k) => ball(mx(54, k), 52, 13, 13, 0.06, 0.06));
  }
  if (t === "beet") {
    flap(rrect(96, 22, 8, 30, 4), 0, 0.05);
    flap(pathShape("M100 32 C82 10 66 8 66 20 C70 30 88 32 100 32Z"), 0, 0.03);
    flap(pathShape("M100 30 C116 6 134 6 134 18 C130 28 112 30 100 30Z"), 0, 0.03);
  }
  if (s.wings) both((k) => flap(ell(mx(30, k), 60, 30, 15, -40 * k), -0.28, 0.04));
  if (s.leaf) {
    flap(pathShape("M100 50 C88 30 70 30 62 40 C78 42 90 46 100 54Z"), 0.02, 0.03);
    flap(pathShape("M100 50 C112 30 130 30 138 40 C122 42 110 46 100 54Z"), 0.02, 0.03);
    flap(rrect(96, 20, 8, 30, 4), 0, 0.045);
  }
  if (t === "dog") both((k) => flap(pathShape(k > 0 ? "M38 84 Q26 4 88 50Z" : "M162 84 Q174 4 112 50Z"), 0.03, 0.08));
  const g = mergeGeometries(parts, false);
  // project the art straight on from the front: u, v follow x, y (the shader picks front or back art by facing)
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) * 164 + 100) / 200; uv[i * 2 + 1] = 1 - (110 - p.getY(i) * 140) / 200; }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

/* ---- plush materials: velvet with no plastic shine. One shader tweak shared by all of them: pick front or back art
   by which way the surface faces, add a soft velvet glow at grazing angles, and (shells only) cut out fur strands. */
const FUR = { shells: 8, len: 0.014, cell: 0.007 }; // ~1.3 cm pile on a 72 cm-wide world scale; ~3-5 ms/frame on a GTX 750 Ti
export function plushLook(L, shell, gold) {
  const o = { map: L.front, color: "#ffffff" };
  // shells must be lit exactly like the base (same lighting model, same shadows) or strand tips sparkle; only the base gets sheen
  const m = LITE ? new THREE.MeshLambertMaterial(o)
    : new THREE.MeshPhysicalMaterial(Object.assign(o, { roughness: 1, metalness: 0, specularIntensity: 0, envMapIntensity: 0.7 },
        shell ? {} : { sheen: 1, sheenRoughness: 0.45, sheenColor: L.sheen }));
  if (shell) { m.alphaToCoverage = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; }
  if (gold) { m.emissive = new THREE.Color("#ff9a10"); m.emissiveIntensity = 0.2; }
  m.defines = { FUR_RIM: LITE ? "0.3" : shell ? "0.12" : "0.0", FUR_BASE: shell || LITE ? "1.0" : "0.88" };
  if (gold) m.defines.FUR_GOLD = "";
  if (shell) { m.defines.FUR_SHELL = ""; m.defines.FUR_SHELLS = String(FUR.shells) + ".0"; }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.backMap = { value: L.back };
    sh.uniforms.furScale = { value: L.scale };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vSide;\n#ifdef FUR_SHELL\nuniform vec3 furScale; varying float vLayer; varying vec3 vFurPos;\n#endif")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSide = normal.z;\n#ifdef FUR_SHELL\n" +
        "vLayer = float(gl_InstanceID + 1) / FUR_SHELLS;\nvFurPos = position * furScale;\n" +
        "vec3 furN = normalize(normal / furScale);\ntransformed += furN * (" + FUR.len.toFixed(4) + " * vLayer) / furScale;\n#endif");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D backMap; varying float vSide;\n#ifdef FUR_SHELL\nvarying float vLayer; varying vec3 vFurPos;\n#endif")
      .replace("#include <map_fragment>",
        "vec4 furFront = texture2D(map, vMapUv), furBack = texture2D(backMap, vMapUv);\n" +
        "diffuseColor *= mix(furBack, furFront, smoothstep(-0.25, 0.25, vSide));\n" +
        "#ifdef FUR_GOLD\nfloat furGl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.56, 0.07) * (0.02 + sqrt(furGl) * 1.15), 0.86);\n#endif\n" +
        "#ifdef FUR_SHELL\n" +
        "vec3 furP = vFurPos / " + FUR.cell.toFixed(4) + "; vec3 furC = floor(furP); vec3 furF = fract(furP) - 0.5;\n" +
        "float furH = fract(sin(dot(furC, vec3(12.9898, 78.233, 37.719))) * 43758.5453);\n" +
        // embroidered eyes and mouths (very dark ink) stay crisp: no pile grows over them
        "vec3 furLw = vec3(0.3, 0.59, 0.11); float furL1 = dot(texture2D(map, vMapUv, 2.0).rgb, furLw), furL2 = dot(texture2D(map, vMapUv, 5.0).rgb, furLw);\n" +
        "float furInk = max(1.0 - smoothstep(0.02, 0.05, dot(diffuseColor.rgb, furLw)), (1.0 - smoothstep(0.5, 0.82, furL1 / max(furL2, 0.004))) * step(0.0, vSide));\n" +
        // soft strand edges: partial coverage goes to the 4x MSAA samples (alpha to coverage), and strands thinner than a
        // pixel fade to their average, so the pile looks soft at any size instead of sparkling
        "float furT = vLayer * 0.9 + 0.04 + furInk, furV = furH * (1.0 - dot(furF, furF) * 1.2);\n" +
        "vec3 furW = fwidth(vFurPos) / " + FUR.cell.toFixed(4) + "; float furPx = max(furW.x, max(furW.y, furW.z));\n" +
        "float furCov = mix(smoothstep(-0.12, 0.12, furV - furT), clamp(1.0 - furT * 1.35, 0.0, 1.0), smoothstep(0.6, 1.9, furPx));\n" +
        "if (furCov < 0.06) discard;\ndiffuseColor.a = furCov;\n" +
        "diffuseColor.rgb *= mix(0.9, 1.0, vLayer);\n" + // gentle root-to-tip shading: strong contrast sparkles like glitter

        "#else\ndiffuseColor.rgb *= FUR_BASE;\n#endif")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" +
        "float furRim = 1.0 - abs(dot(normal, normalize(vViewPosition)));\ntotalEmissiveRadiance += diffuseColor.rgb * furRim * furRim * FUR_RIM;");
  };
  m.customProgramCacheKey = () => "plush3d-a2c";
  return m;
}

/* one squish type, ready to draw. moods: front faces to prepare, e.g. ["open", "happy"] */
const cache = {};
export function getLook(s, moods) {
  moods = moods || ["open"]; const key = s.id + moods.join();
  return cache[key] || (cache[key] = (async () => {
    const arts = await Promise.all(moods.concat("back").map((m) => artCanvas(s, m))), t = TYPE[s.type] || DEF, w = 0.72 * t[0];
    const L = { s, faces: {}, back: texFrom(arts[moods.length]), scale: new THREE.Vector3(w, w / t[1], w * t[2]), sheen: new THREE.Color("#ffffff").lerp(new THREE.Color(s.body), 0.55), geo: buildModel(s) };
    moods.forEach((m, i) => { L.faces[m] = texFrom(arts[i]); }); L.front = L.faces[moods[0]];
    L.base = plushLook(L, false, false); if (!LITE) L.shell = plushLook(L, true, false);
    return L;
  })());
}
/* a drawable plush, 1 unit wide for a standard squish. own: give it its own materials (so its face can change) */
export function plushMesh(L, o) {
  o = o || {}; const g = new THREE.Group(), base = new THREE.Mesh(L.geo, o.own ? plushLook(L, false, false) : L.base), inner = new THREE.Group();
  base.castShadow = true; base.receiveShadow = true; inner.add(base); const mats = [base.material];
  if (o.fur && !LITE) {
    const n = FUR.shells, fur = new THREE.InstancedMesh(L.geo, o.own ? plushLook(L, true, false) : L.shell, n), I = new THREE.Matrix4();
    for (let k = 0; k < n; k++) fur.setMatrixAt(k, I);
    fur.receiveShadow = true; fur.frustumCulled = false; inner.add(fur); mats.push(fur.material);
  }
  const k = 1 / 0.72; inner.scale.set(L.scale.x * k, L.scale.y * k, L.scale.z * k); g.add(inner);
  g.userData = { L, mats, inner, mood: null, w: L.scale.x * k, h: L.scale.y * k, d: L.scale.z * k };
  return g;
}
export function setMood(g, mood) { const u = g.userData; if (u.mood === mood || !u.L.faces[mood]) return; u.mood = mood; u.mats.forEach((m) => { m.map = u.L.faces[mood]; }); }
export { artCanvas, texFrom, buildModel, FUR };

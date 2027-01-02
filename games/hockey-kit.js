/* Squish Hockey: uniforms and gear. Jerseys with names, numbers, crests and a pattern for each team; sleeves, gloves,
   socks, skates, sticks and goalie pads. Everything that repeats is instanced: one draw per team for each kind of gear. */
import { THREE, LITE, canvasTex, rbox, clamp, mergeGeometries, mergeVertices } from "studio";
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q = LITE ? 2 : 3; // Q: how finely the round corners of the gear are cut

/* ---------------- small geometry helpers ---------------- */
const at = (x, y, z, rx, ry, rz, sx, sy, sz) => new M4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new V3(sx || 1, sy || sx || 1, sz || sx || 1));
function tint(g, col, m) { // a part with one flat colour, ready to merge
  if (g.type === "ExtrudeGeometry") { ["normal", "uv"].forEach((k) => g.deleteAttribute(k)); g = mergeVertices(g, 1e-4); g.computeVertexNormals(); } // rounded boxes come faceted: smooth them
  g = g.index ? g.toNonIndexed() : g.clone(); Object.keys(g.attributes).forEach((k) => { if (k !== "position" && k !== "normal") g.deleteAttribute(k); }); if (m) g.applyMatrix4(m);
  const n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(col); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g;
}
const join = (l) => mergeGeometries(l, false), cyl = (a, b, h, n) => new THREE.CylinderGeometry(a, b, h, n || 14), ball = (r, n) => new THREE.SphereGeometry(r, n || 14, Math.round((n || 14) * 0.7));

/* ---------------- jersey ---------------- */
const Y0 = -0.485, YS = 0.72; // the cloth is painted on a flat sheet: height on the body = Y0 + v * YS
let jGeo;
export function jerseyGeo() { // hockey pants, a flared hem that hangs free, and a knitted jersey that climbs up the back
  if (jGeo) return jGeo; const N = LITE ? 32 : 56, pos = [], uv = [], idx = [], rows = []; // rows: [height(back-ness), how far off the body, swatch?]
  for (let j = 0; j <= 3; j++) rows.push([() => Y0 + j / 3 * 0.1, 1.05]);
  rows.push([() => -0.418, 1.19], [() => -0.4, 1.2]); const R = LITE ? 9 : 14;
  for (let j = 1; j <= R; j++) rows.push([(bk) => -0.4 + j / R * (0.205 + 0.42 * bk), 1.13 - 0.085 * Math.pow(Math.min(1, j / R), 0.7)]);
  rows.push([(bk) => -0.195 + 0.42 * bk + 0.002, 1.062, 1], [(bk) => -0.195 + 0.42 * bk + 0.014, 1.058, 1], [(bk) => -0.195 + 0.42 * bk + 0.018, 1.0, 1]); // rolled collar
  rows.forEach(([yf, off, sw], j) => { for (let i = 0; i <= N; i++) {
    const t = i / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), bk = Math.pow((1 - s) / 2, 0.8), y = yf(bk), lim = 1 - Math.pow(Math.abs(2 * y), y < 0 ? 2.6 : 2.2); let lo = 0, hi = 0.8;
    for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (Math.pow(Math.abs(2 * m * c), 2.25) + Math.pow(Math.abs(2 * m * s), 2.1) > lim) hi = m; else lo = m; }
    pos.push(c * lo * off, y, s * lo * off); if (sw) uv.push(0.75, 0.97); else uv.push(1 - i / N, (y - Y0) / YS); if (i < N && j < rows.length - 1) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  } });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return (jGeo = g);
}
const ACC = { T: "#a8f0f6", F: "#ffd23f", S: "#ffe9f2", K: "#ffffff" }; // third colour of each team
const PAT = { // the band around each team's hem: waves, pines, sprinkles, crowns. Draws one tile, 64 wide and 40 high
  T: (c, t) => { c.strokeStyle = t; c.lineWidth = 8; c.lineCap = "round"; [11, 29].forEach((y) => { c.beginPath(); c.moveTo(-8, y); for (let x = -8; x <= 72; x += 4) c.lineTo(x, y + Math.sin(x / 64 * Math.PI * 4) * 5); c.stroke(); }); },
  F: (c, t) => { c.fillStyle = t; [0, 32].forEach((x) => { c.beginPath(); c.moveTo(x + 16, 0); c.lineTo(x + 29, 19); c.lineTo(x + 22, 19); c.lineTo(x + 31, 36); c.lineTo(x + 1, 36); c.lineTo(x + 10, 19); c.lineTo(x + 3, 19); c.fill(); }); },
  S: (c, t, w) => { [[8, 9, 0.5], [27, 24, -0.6], [44, 9, 1.2], [58, 28, 0.2], [11, 31, -1]].forEach(([x, y, r], i) => { c.save(); c.translate(x, y); c.rotate(r); c.fillStyle = ["#ffffff", "#ffe14a", "#7fe3ff", w, "#9dffb0"][i]; c.beginPath(); c.roundRect(-8, -3.5, 16, 7, 3.5); c.fill(); c.restore(); }); },
  K: (c, t) => { c.fillStyle = t; [0, 32].forEach((x) => { c.beginPath(); c.moveTo(x + 3, 35); c.lineTo(x + 3, 9); c.lineTo(x + 10, 20); c.lineTo(x + 16, 3); c.lineTo(x + 22, 20); c.lineTo(x + 29, 9); c.lineTo(x + 29, 35); c.fill(); }); }
};
const dark = (c, k) => "#" + new THREE.Color(c).multiplyScalar(k).getHexString();
export function crest(c, team, r) { // round team badge, centred on 0,0
  c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.fillStyle = team.trim; c.beginPath(); c.arc(0, 0, r * 0.9, 0, 7); c.fill(); c.fillStyle = team.color; c.beginPath(); c.arc(0, 0, r * 0.74, 0, 7); c.fill();
  c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = `${r * 1.15}px Bungee,'Baloo 2',sans-serif`; c.lineJoin = "round"; c.strokeStyle = team.trim; c.lineWidth = r * 0.2; c.strokeText(team.letter, 0, r * 0.04); c.fillText(team.letter, 0, r * 0.04);
}
export function jerseyTex(team, num, name, patch) {
  const W = LITE ? 768 : 1536, H = W / 3;
  return canvasTex(W, H, (c) => {
    c.scale(W / 1536, W / 1536); const w = 1536, h = 512, Y = (y) => h - (y - Y0) / YS * h, acc = ACC[team.letter] || "#fff", hem = Y(-0.4);
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, team.color); g.addColorStop(1, dark(team.color, 0.82)); c.fillStyle = g; c.fillRect(0, 0, w, h);
    // shoulder yoke: dips to a point in the middle of the back
    c.fillStyle = team.trim; c.beginPath(); c.moveTo(0, 0); c.lineTo(768, 0); c.lineTo(768, 20); c.quadraticCurveTo(560, 30, 384, 78); c.quadraticCurveTo(208, 30, 0, 20); c.fill(); c.strokeStyle = acc; c.lineWidth = 9; c.beginPath(); c.moveTo(0, 24); c.quadraticCurveTo(208, 34, 384, 82); c.quadraticCurveTo(560, 34, 768, 24); c.stroke();
    // hem: white, patterned band, white
    c.fillStyle = "#fff"; c.fillRect(0, hem - 74, w, 74); c.fillStyle = team.trim; c.fillRect(0, hem - 64, w, 54); c.save(); c.translate(0, hem - 57); for (let x = 0; x < w; x += 64) { c.save(); c.translate(x, 0); PAT[team.letter] && PAT[team.letter](c, acc, team.color); c.restore(); } c.restore(); c.fillStyle = team.trim; c.fillRect(0, hem - 5, w, 12);
    // pants
    c.fillStyle = dark(team.trim, team.letter === "K" ? 0.3 : 0.62); c.fillRect(0, hem + 5, w, h - hem); c.fillStyle = team.color; [0, 768].forEach((x) => { c.fillRect(x - 26, hem + 5, 52, h); c.fillStyle = "#fff"; c.fillRect(x - 9, hem + 5, 18, h); c.fillStyle = team.color; }); c.fillRect(w - 26, hem + 5, 26, h);
    // name and number on the back (the sheet is stretched 1.39 tall compared with the body)
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.save(); c.translate(384, 0); c.scale(1, 1.36);
    c.font = "800 62px 'Baloo 2',sans-serif"; const nw = Math.min(330, c.measureText(name).width); c.fillStyle = "#fff"; c.strokeStyle = team.trim; c.lineWidth = 12; c.strokeText(name, 0, 88, 330); c.fillText(name, 0, 88, 330);
    c.font = "172px Bungee,'Baloo 2',sans-serif"; c.fillStyle = dark(team.trim, 0.6); c.strokeStyle = dark(team.trim, 0.6); c.lineWidth = 34; c.strokeText(num, 5, 195); c.strokeStyle = acc === "#ffffff" ? team.trim : acc; c.lineWidth = 26; c.strokeText(num, 0, 190); c.strokeStyle = team.trim; c.lineWidth = 15; c.strokeText(num, 0, 190); c.fillStyle = "#fff"; c.fillText(num, 0, 190); c.restore();
    // badge on the chest, captain's letter beside it
    c.save(); c.translate(1152, Y(-0.262)); c.scale(1, 1.36); crest(c, team, 46); if (patch) { c.font = "42px Bungee,sans-serif"; c.fillStyle = "#fff"; c.strokeStyle = team.trim; c.lineWidth = 9; c.strokeText(patch, 118, -6); c.fillText(patch, 118, -6); } c.restore();
    // soft folds, painted in, so the cloth isn't a smooth shell
    for (let i = 0; i < 46; i++) { const x = Math.random() * w, y = 120 + Math.random() * 300, l = 40 + Math.random() * 110; c.strokeStyle = i % 2 ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.08)"; c.lineWidth = 6 + Math.random() * 14; c.lineCap = "round"; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l * 0.3, y + l * 0.5, x + l * (Math.random() - 0.3), y + l); c.stroke(); }
    c.fillStyle = "#fff"; c.fillRect(1100, 0, 104, 32); c.fillStyle = acc === "#ffffff" ? team.trim : acc; c.fillRect(1100, 0, 104, 32); // collar swatch
  });
}
let knit; function knitMap() { // tiny holes of hockey mesh, as a normal map
  return knit || (knit = canvasTex(64, 64, (c) => { const im = c.createImageData(64, 64), H = (x, y) => { const u = (x / 16) * Math.PI, v = (y / 16) * Math.PI; return Math.pow(Math.abs(Math.sin(u) * Math.sin(v + (Math.floor(x / 16) % 2) * 1.57)), 0.7); }; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const nx = (H(x + 63.5, y) - H(x + 64.5, y)) * 1.6, ny = (H(x, y + 64.5) - H(x, y + 63.5)) * 1.6, l = Math.hypot(nx, ny, 1), o = (y * 64 + x) * 4; im.data[o] = (nx / l * 0.5 + 0.5) * 255; im.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; im.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[o + 3] = 255; } c.putImageData(im, 0, 0); }, { data: true, repeat: [1, 1] }));
}
export function cloth(map, rep) { // jersey fabric: soft sheen at the edges, mesh up close
  if (LITE) return new THREE.MeshLambertMaterial({ map, color: new THREE.Color(1.75, 1.75, 1.75) });
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.82, sheen: 0.55, sheenRoughness: 0.5, sheenColor: new THREE.Color("#ffffff"), envMapIntensity: 0.9 }), n = knitMap().clone(); n.repeat.set(rep[0], rep[1]); n.needsUpdate = true; m.normalMap = n; m.normalScale.set(0.45, 0.45); return m;
}

/* ---------------- gear ---------------- */
function tubeTex(team, sock) { // sleeve (shoulder at the top) or sock
  return canvasTex(64, 256, (c) => {
    const acc = ACC[team.letter] || "#fff", bar = (y, h, col) => { c.fillStyle = col; c.fillRect(0, y, 64, h); }; bar(0, 256, team.color);
    if (sock) { bar(0, 60, dark(team.trim, 0.7)); bar(96, 90, "#fff"); bar(108, 66, team.trim); bar(130, 22, acc); } else { bar(0, 120, dark(team.color, 0.93)); bar(128, 76, "#fff"); bar(138, 56, team.trim); bar(155, 22, acc); }
  });
}
function bootGeo(team) { // one skate, sole on the ice at y 0, toe toward +z
  const ink = dark(team.trim, 0.42), p = [tint(rbox(0.055, 0.09, 0.64, 0.024, 1), "#f2f7ff", at(0, 0.045, 0.04)), tint(rbox(0.1, 0.09, 0.2, 0.03, 1), "#ffffff", at(0, 0.125, 0.2)), tint(rbox(0.1, 0.09, 0.18, 0.03, 1), "#ffffff", at(0, 0.125, -0.13)), tint(rbox(0.27, 0.05, 0.56, 0.024, 1), "#ffffff", at(0, 0.175, 0.04)),
    tint(rbox(0.29, 0.22, 0.5, 0.1, Q), ink, at(0, 0.28, 0.05)), tint(ball(0.15), team.color, at(0, 0.27, 0.24, 0, 0, 0, 0.96, 0.75, 0.9)), tint(rbox(0.28, 0.3, 0.29, 0.12, Q), ink, at(0, 0.41, -0.08, -0.08)), tint(rbox(0.2, 0.24, 0.07, 0.03, 1), team.color, at(0, 0.45, 0.085, -0.3)), tint(cyl(0.15, 0.15, 0.05), "#ffffff", at(0, 0.56, -0.07))];
  for (let i = 0; i < 3; i++) p.push(tint(rbox(0.19, 0.028, 0.03, 0.012, 1), "#ffffff", at(0, 0.4 + i * 0.05, 0.155 - i * 0.022)));
  return join(p);
}
function gloveGeo(team) { // wrist at 0, fingers toward +y
  const p = [tint(cyl(0.165, 0.215, 0.2, 16), team.color, at(0, -0.02, 0)), tint(cyl(0.222, 0.222, 0.045, 16), "#ffffff", at(0, -0.11, 0)), tint(rbox(0.35, 0.3, 0.27, 0.12, Q), team.trim, at(0, 0.18, 0)), tint(rbox(0.13, 0.22, 0.15, 0.06, Q), team.trim, at(0.19, 0.14, 0.06, 0, 0, -0.35))];
  for (let i = 0; i < 3; i++) [-1, 1].forEach((s) => p.push(tint(rbox(0.33, 0.085, 0.09, 0.04, 1), i === 1 ? "#ffffff" : team.color, at(0, 0.09 + i * 0.09, s * 0.145)))); return join(p);
}
export const STICK = 1.72, LIE = 0.74; // stick length; angle between the shaft and a blade lying flat
function stickGeo(team, goalie) { // heel at 0, shaft along +y, blade bends off toward +z so it lies flat when the shaft leans
  const acc = ACC[team.letter] || "#fff", w = goalie ? 0.095 : 0.075, p = [tint(rbox(w * 0.75, STICK, w, 0.02, 1), goalie ? "#ffffff" : "#ffd9a0", at(0, STICK / 2, 0)), tint(rbox(w * 0.82, 0.4, w * 1.06, 0.02, 1), team.color, at(0, 0.42, 0)), tint(rbox(w * 0.84, 0.05, w * 1.09, 0.01, 1), acc, at(0, 0.66, 0)), tint(rbox(w * 0.84, 0.05, w * 1.09, 0.01, 1), acc, at(0, 0.18, 0)), tint(rbox(w, 0.2, w * 1.25, 0.025, 1), "#ffffff", at(0, STICK - 0.1, 0)), tint(ball(w * 0.72, 10), "#ffffff", at(0, STICK, 0))];
  if (goalie) p.push(tint(rbox(w * 0.7, 0.62, 0.24, 0.03, 1), "#ffffff", at(0, 0.36, 0.05)), tint(rbox(w * 0.74, 0.1, 0.25, 0.02, 1), team.color, at(0, 0.5, 0.05)));
  const L = goalie ? 0.66 : 0.56, b = new THREE.BoxGeometry(0.055, goalie ? 0.24 : 0.17, L, 1, 2, 8), q = b.attributes.position, half = (goalie ? 0.24 : 0.17) / 2; // curved blade, rounded toe
  for (let i = 0; i < q.count; i++) { const u = q.getZ(i) / L + 0.5; q.setX(i, q.getX(i) + u * u * 0.1); q.setY(i, q.getY(i) * (1 - Math.pow(u, 6) * 0.45) + half * 0.75); q.setZ(i, q.getZ(i) + L / 2 - 0.05); } b.computeVertexNormals();
  p.push(tint(b, goalie ? "#ffffff" : team.trim, new M4().makeRotationX(Math.PI / 2 - LIE))); // +z becomes the flat direction once the shaft leans
  return join(p);
}
function goalieParts(team) { // leg pad, trapper, blocker: each around its own centre, facing +z
  const a = ACC[team.letter] || "#fff", W = "#ffffff", pad = [tint(rbox(0.5, 0.96, 0.22, 0.1, 2), W, at(0, 0, 0)), tint(rbox(0.56, 0.3, 0.26, 0.1, 2), W, at(0, 0.34, 0.03)), tint(rbox(0.5, 0.2, 0.34, 0.09, 2), team.trim, at(0, -0.44, 0.07))];
  [[0.14, team.color], [0, team.trim], [-0.14, team.color]].forEach(([y, c]) => pad.push(tint(rbox(0.52, 0.1, 0.25, 0.045, 1), c, at(0, y, 0.01)))); [-1, 1].forEach((s) => pad.push(tint(rbox(0.09, 0.84, 0.3, 0.04, 1), team.color, at(s * 0.235, -0.02, 0.02)))); pad.push(tint(rbox(0.3, 0.09, 0.28, 0.04, 1), a, at(0, 0.35, 0.05)));
  const trap = [tint(new THREE.SphereGeometry(0.4, 20, 12, 0, 6.3, 0, 1.75), team.color, at(0, 0, -0.1, Math.PI / 2, 0, 0, 1, 0.5, 1.1)), tint(new THREE.TorusGeometry(0.37, 0.065, 8, 22), W, at(0, 0, -0.04, 0, 0, 0, 1, 1.1, 1)), tint(rbox(0.34, 0.24, 0.2, 0.08, 1), team.trim, at(0, -0.44, -0.06))];
  for (let i = -1; i <= 1; i++) { trap.push(tint(rbox(0.6, 0.028, 0.03, 0.012, 1), W, at(0, i * 0.17, -0.02))); trap.push(tint(rbox(0.028, 0.64, 0.03, 0.012, 1), W, at(i * 0.17, 0, -0.02))); }
  const block = [tint(rbox(0.5, 0.74, 0.14, 0.06, 2), W, at(0, 0, 0.03)), tint(rbox(0.34, 0.5, 0.17, 0.05, 1), team.color, at(0, 0.02, 0.03)), tint(rbox(0.36, 0.12, 0.185, 0.04, 1), a, at(0, 0.02, 0.03)), tint(rbox(0.3, 0.3, 0.2, 0.09, 1), team.trim, at(0, -0.02, -0.1))];
  return [pad, trap, block].map(join);
}
const vcol = (o) => (LITE ? new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }) : new THREE.MeshPhysicalMaterial(Object.assign({ vertexColors: true, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.3 }, o || {})));

/* all the gear of one team. n: players including the goalie (index 0) */
export function makeKit(team, n, scene) {
  const tubes = (sock) => { const g = new THREE.CylinderGeometry(sock ? 1 : 0.92, sock ? 0.95 : 1, 1, LITE ? 10 : 16, LITE ? 5 : 10, true); g.translate(0, 0.5, 0); const u = g.attributes.uv; if (sock) for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); else for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); return g; };
  const bend = new THREE.InstancedBufferAttribute(new Float32Array(n * 6), 3); bend.setUsage(THREE.DynamicDrawUsage);
  const slM = cloth(tubeTex(team, false), [6, 4]), slG = tubes(false); slG.setAttribute("iBend", bend); slM.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 iBend;").replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal.y = -dot(objectNormal.xz, iBend.xz) * 4.0 * (1.0 - 2.0 * position.y); // light the bent arm as a bent arm").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat bv = transformed.y; transformed += iBend * 4.0 * bv * (1.0 - bv); transformed.xz *= 1.0 + 0.16 * sin(bv * 3.1416) + 0.03 * sin(bv * 34.0);"); };
  const im = (g, m, c) => { const q = new THREE.InstancedMesh(g, m, c); q.frustumCulled = false; q.castShadow = true; q.receiveShadow = true; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(q); return q; };
  const K = { n, bend, sleeve: im(slG, slM, n * 2), sock: im(tubes(true), cloth(tubeTex(team, true), [6, 4]), n * 2), glove: im(gloveGeo(team), vcol({ roughness: 0.62, clearcoat: 0.15 }), n * 2), boot: im(bootGeo(team), vcol(), n * 2), stick: im(stickGeo(team, false), vcol(), n), gstick: im(stickGeo(team, true), vcol(), 1) }; K.glove.castShadow = K.sock.castShadow = false;
  const [pg, tg, bg] = goalieParts(team), gm = vcol({ roughness: 0.55, clearcoat: 0.25 }); K.pads = [0, 1].map(() => new THREE.Mesh(pg, gm)); K.trap = new THREE.Mesh(tg, gm); K.block = new THREE.Mesh(bg, gm); K.solo = [...K.pads, K.trap, K.block]; K.solo.forEach((m) => { m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; scene.add(m); });
  K.all = [K.sleeve, K.sock, K.glove, K.boot, K.stick, K.gstick];
  K.done = () => { K.all.forEach((m) => { m.instanceMatrix.needsUpdate = true; }); bend.needsUpdate = true; };
  K.dispose = () => { K.all.concat(K.solo).forEach((m) => { scene.remove(m); m.geometry.dispose(); [m.material.map, m.material.normalMap].forEach((t) => t && t.dispose()); m.material.dispose(); if (m.dispose) m.dispose(); }); };
  return K;
}

/* ---------------- placing things between two points ---------------- */
const X = new V3(), Y = new V3(), Z = new V3(), mt = new M4(), zero = new M4().makeScale(0, 0, 0);
export const hide = (mesh, i) => mesh.setMatrixAt(i, zero);
export function tube(mesh, i, a, b, r, ref, bendAttr, bx, by, bz) { // a limb from a to b; (bx,by,bz) pushes its middle out, like an elbow
  Y.subVectors(b, a); const len = Y.length() || 1e-3; Y.multiplyScalar(1 / len); X.crossVectors(Y, ref).normalize(); Z.crossVectors(X, Y);
  if (bendAttr) bendAttr.setXYZ(i, (bx * X.x + by * X.y + bz * X.z) / r, 0, (bx * Z.x + by * Z.y + bz * Z.z) / r);
  mt.set(X.x * r, Y.x * len, Z.x * r, a.x, X.y * r, Y.y * len, Z.y * r, a.y, X.z * r, Y.z * len, Z.z * r, a.z, 0, 0, 0, 1); mesh.setMatrixAt(i, mt);
}
export function aim(mesh, i, p, dir, ref, s) { // put a rigid part at p with its +y along dir and its +z as close to ref as it gets
  Y.copy(dir).normalize(); Z.copy(ref).addScaledVector(Y, -ref.dot(Y)).normalize(); X.crossVectors(Y, Z); s = s || 1;
  mt.set(X.x * s, Y.x * s, Z.x * s, p.x, X.y * s, Y.y * s, Z.y * s, p.y, X.z * s, Y.z * s, Z.z * s, p.z, 0, 0, 0, 1); if (i < 0) mesh.matrix.copy(mt); else mesh.setMatrixAt(i, mt);
}
export { clamp };

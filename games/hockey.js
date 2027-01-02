/* Squish Hockey: teams, menus, controls, replays and the game loop. Rules live in hockey-sim.js, graphics in hockey-view.js. */
import { Sim, RINK } from "./hockey-sim.js";
import { createView } from "./hockey-view.js";
import * as Snd from "./hockey-sound.js";
const $ = (i) => document.getElementById(i), load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const byId = {}; window.SQUISHES.forEach((s) => { byId[s.id] = s; });
/* squishes: goalie, centre, left wing, right wing, left D, right D */
const TEAMS = [
  { name: "Tidal Waves", ab: "TID", letter: "T", color: "#0fa5b8", trim: "#0b3c6e", note: "Quick and slippery", ids: ["gordon", "archie", "wendy", "stacy", "noelani", "avery"], nums: [1, 9, 16, 8, 44, 27], st: { spd: 1.06, sht: 0.99, hit: 0.92 } },
  { name: "Forest Frenzy", ab: "FOR", letter: "F", color: "#f0701a", trim: "#5a2208", note: "Big hitters", ids: ["benny", "fifi", "hans", "winston", "malcolm", "simon"], nums: [1, 19, 11, 22, 55, 4], st: { spd: 0.97, sht: 1, hit: 1.15 } },
  { name: "Snack Attack", ab: "SNK", letter: "S", color: "#e8307f", trim: "#6e0f3c", note: "Sharpshooters", ids: ["marcella", "maui", "olma", "glady", "claudia", "sunny"], nums: [1, 99, 7, 31, 77, 5], st: { spd: 1, sht: 1.08, hit: 0.96 } },
  { name: "Cozy Kings", ab: "COZ", letter: "K", color: "#5f38d8", trim: "#e0a51c", note: "Good at everything", ids: ["leonard", "reginald", "cam", "lola", "connor", "danny"], nums: [1, 10, 88, 21, 6, 33], st: { spd: 1.02, sht: 1.02, hit: 1.03 } }
];
TEAMS.forEach((t) => { t.squishes = t.ids.map((i) => byId[i]); });
const role = [{ spd: 1, sht: 1, hit: 1 }, { spd: 1.03, sht: 1.03, hit: 0.97 }, { spd: 1.04, sht: 1, hit: 0.95 }, { spd: 1.04, sht: 1, hit: 0.95 }, { spd: 0.97, sht: 1.02, hit: 1.1 }, { spd: 0.97, sht: 1.02, hit: 1.1 }], stats = (t) => role.map((r) => ({ spd: r.spd * t.st.spd, sht: r.sht * t.st.sht, hit: r.hit * t.st.hit }));
const opt = Object.assign({ mode: "quick", us: 0, them: 1, diff: "easy", num: matchMedia("(pointer:coarse)").matches ? "3" : "5", len: "120" }, load("sf_hockey_opt", {})), rec = Object.assign({ w: 0, l: 0, g: 0, ot: 0, wrap: 0, cups: 0, games: 0 }, load("sf_hockey", {}));
let cup = load("sf_hockey_cup", null), view, sim = null, phase = "boot", paused = false, demo = true, hist = [], rp = null, slow = 1, slowT = 0, sayT = 0, teamsNow = [0, 1], goalCam = 0, lastTouch = false;

/* ---------------- controls ---------------- */
const held = {}, touch = { x: 0, z: 0, a: false, b: false, c: false };
const K1 = { l: ["ArrowLeft", "KeyA"], r: ["ArrowRight", "KeyD"], u: ["ArrowUp", "KeyW"], d: ["ArrowDown", "KeyS"], a: ["KeyZ", "KeyJ"], b: ["KeyX", "KeyK", "Space"], c: ["KeyC", "KeyL", "ShiftLeft", "ShiftRight"] };
const D1 = { l: ["KeyA"], r: ["KeyD"], u: ["KeyW"], d: ["KeyS"], a: ["KeyF"], b: ["KeyG"], c: ["KeyH"] }, D2 = { l: ["ArrowLeft"], r: ["ArrowRight"], u: ["ArrowUp"], d: ["ArrowDown"], a: ["Comma", "Numpad1"], b: ["Period", "Numpad2"], c: ["Slash", "Numpad3"] };
const keys = (m) => { const on = (n) => m[n].some((k) => held[k]); return { x: on("r") - on("l"), z: on("d") - on("u"), a: on("a"), b: on("b"), c: on("c") }; };
const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : []);
function pad(p) { const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed), dz = (v) => (Math.abs(v) > 0.22 ? v : 0); return { x: dz(p.axes[0] || 0) + b(15) - b(14), z: dz(p.axes[1] || 0) + b(13) - b(12), a: b(0), b: b(2) || b(1), c: b(3) || b(5) || b(7), start: b(9) }; }
const mix = (a, b) => (b ? { x: a.x || b.x, z: a.z || b.z, a: a.a || b.a, b: a.b || b.b, c: a.c || b.c } : a);
let padStart = false; function inputs() {
  const g = pads().map(pad), duo = opt.mode === "duo" && !demo, st = g.some((p) => p.start); if (st && !padStart) { if (phase === "play") pause(!paused); } padStart = st;
  if (window.__hkInput) return window.__hkInput(sim);
  return duo ? [mix(mix(keys(D1), g[0]), touch), mix(keys(D2), g[1])] : [mix(mix(keys(K1), g[0]), touch), null];
}
addEventListener("keydown", (e) => { if (/^(Arrow|Space|Slash)/.test(e.code) && phase === "play" && !paused) e.preventDefault(); if (!e.repeat && (e.code === "Escape" || e.code === "KeyP") && phase === "play") pause(!paused); held[e.code] = true; lastTouch = false; });
addEventListener("keyup", (e) => { held[e.code] = false; }); addEventListener("blur", () => { Object.keys(held).forEach((k) => { held[k] = false; }); });
(() => { // floating stick on the left, three buttons on the right
  const z = $("zone"), base = $("base"), knob = $("knob"); let id = null, ox = 0, oy = 0;
  const put = (el, x, y) => { const r = z.getBoundingClientRect(); el.style.left = x - r.left - el.offsetWidth / 2 + "px"; el.style.top = y - r.top - el.offsetHeight / 2 + "px"; el.style.bottom = "auto"; };
  z.addEventListener("pointerdown", (e) => { id = e.pointerId; ox = e.clientX; oy = e.clientY; z.setPointerCapture(id); put(base, ox, oy); put(knob, ox, oy); lastTouch = true; e.preventDefault(); });
  z.addEventListener("pointermove", (e) => { if (e.pointerId !== id) return; let dx = (e.clientX - ox) / 46, dy = (e.clientY - oy) / 46; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; if (m > 1.5) { ox = e.clientX - dx * 69; oy = e.clientY - dy * 69; put(base, ox, oy); } } touch.x = dx; touch.z = dy; put(knob, ox + dx * 46, oy + dy * 46); });
  const up = (e) => { if (e.pointerId !== id) return; id = null; touch.x = touch.z = 0; put(knob, ox, oy); }; z.addEventListener("pointerup", up); z.addEventListener("pointercancel", up);
  [["tA", "a"], ["tB", "b"], ["tC", "c"]].forEach(([i, k]) => { const b = $(i), set = (v) => (e) => { e.preventDefault(); touch[k] = v; b.classList.toggle("on", v); lastTouch = true; }; b.addEventListener("pointerdown", set(true)); ["pointerup", "pointercancel", "lostpointercapture"].forEach((n) => b.addEventListener(n, set(false))); b.addEventListener("contextmenu", (e) => e.preventDefault()); });
})();
const coarse = () => lastTouch || matchMedia("(pointer:coarse)").matches;

/* ---------------- words on screen ---------------- */
const sayT0 = (v) => (v || 1) < 1;
function say(t, sub, secs) { const s = $("say"); s.textContent = t; if (sub) { const m = document.createElement("small"); m.textContent = sub; s.append(m); } s.classList.toggle("sm", sayT0(secs)); s.classList.remove("go"); void s.offsetWidth; s.classList.add("go"); sayT = secs || 1; }
const first = (s) => s.name.split(" ")[0], who = (id) => { const q = sim.p[id]; return TEAMS[teamsNow[q.team]].squishes[q.role]; };
const ord = (n) => (n > 3 ? "Overtime" : ["1st", "2nd", "3rd"][n - 1] + " period"), mmss = (t) => { const s = Math.ceil(t); return (s / 60 | 0) + ":" + String(s % 60).padStart(2, "0"); };
let hudKey = ""; function hud(f) { if (sim.state !== "goal" && !rp) view.board({ us: sim.score[0], them: sim.score[1], clock: sim.period > 3 ? "OT" : mmss(sim.clock), per: ord(sim.period).toUpperCase() });
  const q = sim.p[sim.ctl[0]], key = [sim.score, sim.period, Math.ceil(sim.clock)].join(); if (key !== hudKey) { hudKey = key; $("sUs").textContent = sim.score[0]; $("sThem").textContent = sim.score[1]; $("clock").textContent = sim.period > 3 ? "OT" : mmss(sim.clock); $("per").textContent = sim.period > 3 ? "Next goal wins" : ord(sim.period); }
  $("mBar").style.width = Math.round(f.crowd * 100) + "%"; $("sBar").style.width = Math.round((q ? q.st : 1) * 100) + "%";
  // short coaching: only on Easy, or for the first few games
  let t = ""; if (phase === "play" && !rp && opt.mode !== "duo" && (opt.diff === "easy" || rec.games < 3)) {
    const k = sim.k, B = coarse() ? "Shoot" : "X", A = coarse() ? "Pass" : "Z"; if (sim.state === "play" && k.pass && k.pass.to.team === 0 && k.pass.to.z < -8 && !k.pass.to.arm) t = [B, "now for a one-timer!"]; else if (sim.state === "play" && k.own && k.own.team === 0 && !k.own.wrap && !k.own.g && sim.canWrap(k.own) && k.own.z < -RINK.GZ + 0.4) t = [B, "to wrap it around!"]; else if (sim.state === "faceoff" && sim.fo.dropped === 0 && sim.fo.move <= 0) t = [A, "when the puck drops"]; }
  const el = $("tip"), s = t ? t.join("|") : ""; if (el.dataset.s !== s) { el.dataset.s = s; el.hidden = !t; if (t) { const k = document.createElement("kbd"); k.textContent = t[0]; el.replaceChildren(k, " " + t[1]); } } if (coarse()) { el.style.bottom = "auto"; el.style.top = "31%"; } else el.style.bottom = el.style.top = "";
  const mine = sim.k.own ? sim.k.own.team === 0 : !!(sim.k.pass && sim.k.pass.to.team === 0), l = mine ? "Pass" : "Switch"; if ($("tA").textContent !== l) { $("tA").textContent = l; $("tB").textContent = mine ? "Shoot" : "Check"; }
}

/* ---------------- what happened this step ---------------- */
function events(ev) {
  ev.forEach((e) => {
    if (e.type !== "goal" || !demo) if (!demo) Snd.fx(e.type, e);
    if (demo) return;
    if (e.type === "hit" && e.big) { slow = 0.25; slowT = 0.1; if (sim.p[e.id].team === 0) say("Squished!", "", 0.7); }
    if (e.type === "glass") say("Crash!", "", 0.8);
    if (e.type === "onetimer" && e.perfect) { slow = 0.3; slowT = 0.13; }
    if (e.type === "save" && e.big) say(sim.p[e.id].team === 0 ? "What a save!" : "Robbed!", "", 0.8);
    if (e.type === "post") say("Off the post!", "", 0.9);
    if (e.type === "whistle") { say("Frozen!", "Face-off", 1); if (Math.random() < 0.7) setTimeout(() => phase === "play" && !paused && Snd.play("stop" + (1 + Math.random() * 3 | 0)), 300); }
    if (e.type === "buzzer") say("Time!", "", 1.2);
    if (e.type === "goal") {
      const g = e, t = { ot: g.perfect ? "Perfect one-timer!" : g.reb ? "Rebound!" : "One-timer!", wrap: "Wraparound!", slap: "Slap shot goal!", wrist: "Goal!", stuff: "Stuffed it in!", lucky: "Lucky bounce!", own: "Goal!" }[g.kind] || "Goal!";
      say(t, first(who(g.by)) + (g.as !== null ? ", from " + first(who(g.as)) : ""), 2.6); goalCam = 0; if (g.team === 0) { rec.g++; if (g.kind === "ot") rec.ot++; if (g.kind === "wrap") rec.wrap++; save("sf_hockey", rec); } setTimeout(() => phase === "play" && Snd.play(g.team === 0 || opt.mode === "duo" ? "goal" : "lose"), 900);
    }
    if (e.type === "period") setTimeout(() => periodBreak(), 300); if (e.type === "over") setTimeout(() => gameOver(), 500);
  });
}

/* ---------------- loop ---------------- */
const DT = 1 / 60; let acc = 0, was = 0;
function tick(dt) { // advances the game by dt seconds and returns the frame to draw
  let f = null; const ev = [];
  if (rp) { // instant replay: recorded frames, slowed down, seen from the corner
    rp.t += dt * 0.5 * 60; const i = Math.min(rp.f.length - 1, rp.t | 0); while (rp.i < i) { rp.i++; rp.f[rp.i].ev.forEach((e) => { ev.push(e); if (["shot", "onetimer", "post", "save"].includes(e.type)) Snd.fx(e.type, e); }); }
    f = Object.assign({}, rp.f[i], { ev }); const inp = inputs(), skip = inp.some((p) => p && (p.a || p.b)); if (!skip) rp.armed = true; if (rp.t >= rp.f.length + 20 || (skip && rp.armed)) { rp = null; $("rep").hidden = true; view.clearFx(); sim.ev = []; sim.afterGoal(); events(sim.ev); sim.ev = []; hist = []; return tick(0); } return [f, { mode: "replay", gz: sim.lastGoal.z, gx: sim.lastGoal.x, rt: Math.min(1, rp.t / rp.f.length) }];
  }
  if (slowT > 0) { slowT -= dt; dt *= slow; }
  acc = Math.min(acc + dt, 0.1); let n = 0; while (acc >= DT) { acc -= DT; n++; const e = sim.step(DT, demo ? null : inputs()); events(e); ev.push(...e); const fr = sim.frame(); hist.push(fr); if (hist.length > 210) hist.shift(); if (demo && sim.state === "goal" && sim.gt > 2.5) { sim.afterGoal(); view.clearFx(); } if (demo && (sim.state === "period" || sim.state === "over")) newDemo(); }
  f = Object.assign({}, sim.frame(), { ev }); // glide between steps on fast screens
  if (sim.state === "goal" && !demo) { if (sim.gt > 2.9 && hist.length > 60) { const end = hist.length - Math.round(2.1 * 60); rp = { f: hist.slice(Math.max(0, end - 150), end), t: 0, i: -1, armed: false }; view.clearFx(); $("rep").hidden = false; $("say").textContent = ""; } }
  const ahead = acc; f.p.forEach((q) => { q.x += q.vx * ahead; q.z += q.vz * ahead; }); if (f.own < 0 && (f.state === "play")) { f.k[0] += f.k[3] * ahead; f.k[2] += f.k[4] * ahead; }
  return [f, demo ? { mode: "title" } : sim.state === "goal" && sim.gt > 0.75 ? { mode: "goal", by: sim.lastGoal.by, snap: false } : { mode: "play", snap: true }, n];
}
function frame(dt) { if (!sim || !view) return; const [f, o] = tick(dt); o.dropped = sim.state === "faceoff" && sim.fo.dropped > 0; view.draw(f, dt, o); if (!demo) hud(f); Snd.crowd(demo || paused ? 0 : f.crowd); if (sayT > 0) { sayT -= dt; if (sayT <= 0) $("say").textContent = ""; } }
function loop(t) { requestAnimationFrame(loop); const dt = Math.min(0.1, (t - was) / 1000 || 0); was = t; if (!paused && phase !== "boot" && phase !== "wait") frame(dt); }

/* ---------------- games ---------------- */
function newDemo() { sim = new Sim({ teams: teamsNow.map((i) => stats(TEAMS[i])), diff: "medium", human: [false, false], skaters: view && view.P().length ? view.P().length / 2 - 1 : 5, period: 300 }); hist = []; }
function cupFoes(us) { return [0, 1, 2, 3].filter((i) => i !== us); }
async function start() {
  Snd.init(); Snd.stop(); if (opt.mode === "cup") { if (!cup || cup.us !== opt.us) cup = { us: opt.us, n: 0, diff: opt.diff }; opt.them = cupFoes(opt.us)[cup.n]; save("sf_hockey_cup", cup); } save("sf_hockey_opt", opt);
  phase = "wait"; $("playBtn").disabled = true; $("playBtn").textContent = "Lacing skates"; teamsNow = [opt.us, opt.them]; const a = TEAMS[opt.us], b = TEAMS[opt.them], n = +opt.num;
  await view.setTeams([a, b], n); const ladder = ["easy", "medium", "hard"], lvl = opt.mode === "cup" ? ladder[Math.min(2, Math.max(0, ladder.indexOf(cup.diff) + [0, 0, 1][cup.n]))] : opt.diff;
  sim = new Sim({ teams: [stats(a), stats(b)], diff: opt.mode === "duo" ? "medium" : lvl, human: [true, opt.mode === "duo"], skaters: n, period: +opt.len }); hist = []; rp = null; demo = false; hudKey = ""; acc = 0;
  document.documentElement.style.setProperty("--us", a.color); document.documentElement.style.setProperty("--them", b.color); $("nUs").textContent = a.name; $("nThem").textContent = b.name; $("aUs").textContent = a.ab; $("aThem").textContent = b.ab;
  $("setup").hidden = true; $("panel").hidden = true; $("hud").hidden = false; $("rep").hidden = true; $("pad").hidden = !matchMedia("(pointer:coarse)").matches; view.clearFx(); view.snap(); view.intro(); phase = "play"; paused = false; say("Drop the puck!", opt.mode === "cup" ? "Squish Cup, game " + (cup.n + 1) + " of 3" : a.name + " against " + b.name, 1.6); Snd.play("stop1");
}
function menu() { demo = true; phase = "menu"; paused = false; rp = null; $("panel").hidden = true; $("hud").hidden = true; $("pad").hidden = true; $("setup").hidden = false; $("say").textContent = ""; $("playBtn").disabled = false; newDemo(); view.clearFx(); paint(); Snd.pause(false); Snd.stop(); Snd.play("menu"); }
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
function panel(title, body, btns) { $("pT").textContent = title; $("pBody").replaceChildren(...body); $("pBtns").replaceChildren(...btns.map(([t, fn, c]) => { const b = el("button", { type: "button", className: c || "quiet", textContent: t }); b.onclick = () => { Snd.fx("ui"); fn(); }; return b; })); $("panel").hidden = false; const b = $("pBtns").firstChild; if (b) b.focus({ preventScroll: true }); }
let onPause = false; // is the pause screen (not a period break or the result) what is showing?
function pause(v) { if (phase !== "play" || v === paused || (!v && !onPause)) return; onPause = v; paused = v; if (v) { const k = $("keys1").cloneNode(true); k.removeAttribute("id"); panel("Paused", [k], [["Resume", () => pause(false), "cta b"], ["Leave the game", menu]]); Snd.pause(true); } else { $("panel").hidden = true; Snd.pause(false); } }
function table() { const a = TEAMS[teamsNow[0]], b = TEAMS[teamsNow[1]], s = sim.stat, r = (n, f) => `<tr><td>${f(0)}</td><td>${n}</td><td>${f(1)}</td></tr>`; return el("table", { innerHTML: `<tr><th>${a.name}</th><th></th><th>${b.name}</th></tr>` + r("Goals", (t) => sim.score[t]) + r("Shots on net", (t) => s[t].shots) + r("One-timer goals", (t) => s[t].ot + " / " + s[t].otTry) + r("Wraparound goals", (t) => s[t].wrap + " / " + s[t].wrapTry) + r("Squishes", (t) => s[t].hits) + r("Face-offs won", (t) => s[t].fo) }); }
function periodBreak() { if (phase !== "play") return; paused = true; onPause = false; Snd.pause(false); Snd.crowd(0.2); const tie = sim.period >= 3; panel(tie ? "Tied after three" : "End of the " + ord(sim.period), [table(), el("p", { textContent: tie ? "Sudden death: the next goal wins." : "The ice is being cleaned.", style: "margin-top:10px" })], [[tie ? "Play overtime" : "Next period", () => { $("panel").hidden = true; paused = false; view.cleanIce(); view.clearFx(); view.snap(); sim.nextPeriod(); hist = []; say(ord(sim.period), sim.period > 3 ? "Next goal wins" : "", 1.4); }, "cta b"]]); Snd.play("stop2"); }
function gameOver() {
  if (phase !== "play") return; paused = true; onPause = false; Snd.pause(false); const win = sim.score[0] > sim.score[1], duo = opt.mode === "duo"; if (!duo) { rec.games++; win ? rec.w++ : rec.l++; }
  let title = duo ? TEAMS[teamsNow[win ? 0 : 1]].name + " win!" : win ? "You win!" : "So close!", next = ["Rematch", start, "cta b"], note = "";
  if (opt.mode === "cup") { if (win) { cup.n++; if (cup.n >= 3) { title = "Cup champions!"; rec.cups++; cup = null; next = ["Play for it again", start, "cta b"]; note = "You beat all three teams. The Squish Cup is yours."; } else { next = ["Next game", start, "cta b"]; note = "Next up: " + TEAMS[cupFoes(opt.us)[cup.n]].name + "."; } } else { note = "You can play this cup game again."; next = ["Try again", start, "cta b"]; } save("sf_hockey_cup", cup); }
  save("sf_hockey", rec); const stars = sim.p.filter((q) => !q.g).concat(sim.goalie(0), sim.goalie(1)).map((q) => ({ q, v: q.g ? sim.stat[q.team].saves * 0.32 + (sim.score[q.team] > sim.score[1 - q.team] ? 1 : 0) : q.goals * 3 + q.assists * 2 })).sort((a, b) => b.v - a.v).slice(0, 3);
  const st = el("div", { className: "stars", innerHTML: stars.map(({ q }, i) => `<div>${window.squishSVG(who(q.id), i ? "open" : "happy")}<b>${i + 1}. ${first(who(q.id))}</b>${q.g ? sim.stat[q.team].saves + " saves" : q.goals + " goals, " + q.assists + " assists"}</div>`).join("") });
  panel(title, [...(note ? [el("p", { textContent: note })] : []), st, table()], [next, ["Change teams", menu], ["More games", () => { location.href = "/games/?from=hockey-end"; }]]); Snd.play(win || duo ? "win" : "lose");
}

/* ---------------- menu ---------------- */
function paint() {
  const seg = (id, k) => [...$(id).children].forEach((b) => b.setAttribute("aria-pressed", String(String(opt[k]) === b.dataset.v))); seg("modeSeg", "mode"); seg("diffSeg", "diff"); seg("numSeg", "num"); seg("lenSeg", "len");
  const inCup = opt.mode === "cup", live = inCup && cup && cup.us === opt.us; if (opt.them === opt.us) opt.them = (opt.us + 1) % 4; const foe = inCup ? cupFoes(opt.us)[live ? cup.n : 0] : opt.them;
  $("teamT").textContent = inCup ? "Pick your team, then beat the other three" : "Pick your team. Tap it again to change who you play"; $("teams").replaceChildren(...TEAMS.map((t, i) => { const b = el("button", { type: "button", className: i === foe ? "foe" : "", innerHTML: `<span class="b">${t.name}</span><small>${t.note}</small><span class="sq">${t.squishes.map((s) => window.squishSVG(s, i === opt.us ? "happy" : "open")).join("")}</span>` + (i === opt.us ? '<span class="tag">You</span>' : i === foe ? `<span class="tag">${opt.mode === "duo" ? "Player 2" : inCup ? "Next" : "Them"}</span>` : "") }); b.style.setProperty("--c", t.color); b.setAttribute("aria-pressed", String(i === opt.us)); b.onclick = () => { Snd.init(); Snd.fx("ui"); if (i === opt.us) { do { opt.them = (opt.them + 1) % 4; } while (opt.them === opt.us); } else opt.us = i; paint(); }; return b; }));
  if (phase === "menu") $("playBtn").textContent = inCup ? (live && cup.n ? "Play game " + (cup.n + 1) : "Start the cup") : "Play"; $("rec").textContent = rec.games ? rec.w + " won, " + rec.l + " lost" + (rec.cups ? ", " + rec.cups + (rec.cups === 1 ? " cup" : " cups") : "") : "";
  $("musicBtn").setAttribute("aria-pressed", String(Snd.on.music)); $("sfxBtn").setAttribute("aria-pressed", String(Snd.on.sfx)); if (view) $("gfxBtn").textContent = view.lite ? "Lite" : "HD";
}
[["modeSeg", "mode"], ["diffSeg", "diff"], ["numSeg", "num"], ["lenSeg", "len"]].forEach(([id, k]) => $(id).addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; opt[k] = b.dataset.v; Snd.init(); Snd.fx("ui"); save("sf_hockey_opt", opt); paint(); }));
$("playBtn").onclick = () => start().catch((e) => { console.error(e); menu(); }); $("pauseBtn").onclick = () => pause(!paused); $("musicBtn").onclick = () => { Snd.init(); Snd.setMusic(!Snd.on.music); paint(); }; $("sfxBtn").onclick = () => { Snd.init(); Snd.setSfx(!Snd.on.sfx); paint(); }; $("gfxBtn").onclick = () => { view.setLite(!view.lite); location.reload(); };
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (phase === "play") pause(true); else Snd.pause(true); } else if (phase === "menu") Snd.pause(false); });
addEventListener("pointerdown", () => { if (phase === "menu") { const fresh = !window.__organ; Snd.init(); if (fresh) { window.__organ = 1; Snd.play("menu"); } } });
paint();
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load("800 40px 'Baloo 2'"), document.fonts.load("40px Bungee")]), new Promise((r) => setTimeout(r, 2500))]); } catch (e) {}
  view = await createView($("stage")); addEventListener("resize", () => view.resize()); teamsNow = [opt.us, opt.them]; await view.setTeams([TEAMS[opt.us], TEAMS[opt.them]], +opt.num); newDemo(); phase = "menu"; $("playBtn").disabled = false; paint(); requestAnimationFrame(loop);
  window.__hk = { get sim() { return sim; }, view, frame, start, opt, pause, menu, get phase() { return phase; }, get rp() { return rp; }, run(s) { for (let i = 0; i < s * 60; i++) tick(1 / 60); }, shot(name) { frame(1 / 60); return fetch("/save/" + name, { method: "PUT", body: Uint8Array.from(atob(view.canvas.toDataURL("image/jpeg", 0.9).split(",")[1]), (c) => c.charCodeAt(0)) }).then((r) => r.status); } };
})().catch((e) => { console.error(e); $("playBtn").textContent = "This game needs a newer browser"; });

/* Squish Domination: an accurate, label-free world map (Natural Earth 1:50m land, Equal Earth projection, so
 * every territory's on-screen size is its true share of the land). The land (minus Antarctica) is split
 * between the 24 squishes by an additively weighted spherical Voronoi: each squish has a home point and a
 * weight, and every land pixel belongs to the squish with the smallest (great-circle distance - weight).
 * Weights are solved so each squish's land share = (BASE + its all-time quiz picks) / total, so a pick grows
 * that squish's territory. Picks come from the anonymous stats counters (pick_<id>, sent by the quiz).
 * ?s=<id> highlights a squish; &grow=1 (link from the quiz result) replays its latest +1 growing in. */
(function () {
  "use strict";
  var SQ = window.SQUISHES || [], byId = {};
  SQ.forEach(function (s) { byId[s.id] = s; });
  // home point [lon, lat] and map colour for each squish
  var HOME = {
    connor: [-98, 39, "#c9ccd6"], benny: [-125, 60, "#8a5a38"], avery: [-78, 53, "#2f8f5b"], winston: [-45, 72, "#4fb3b0"],
    archie: [-102, 21, "#ffaccc"], simon: [-68, -4, "#a8794f"], maui: [-48, -12, "#ffd85a"], glady: [-66, -32, "#ffc4e1"],
    fifi: [0, 22, "#f2645f"], sunny: [28, 22, "#ffe27a"], leonard: [20, 0, "#e3b27a"], marcella: [24, -22, "#6cc56f"],
    lola: [40, 6, "#c58fe0"], hans: [8, 48, "#9a6440"], malcolm: [32, 57, "#e8473f"], cam: [75, 62, "#ffb3c6"],
    stacy: [125, 63, "#a9b6ef"], claudia: [46, 28, "#8e2150"], danny: [68, 42, "#98dc62"], olma: [79, 20, "#f2545b"],
    noelani: [105, 32, "#3fcfd0"], reginald: [100, 48, "#d9893f"], wendy: [105, 13, "#8fd36b"], gordon: [134, -25, "#a3aab3"]
  };
  var IDS = Object.keys(HOME).filter(function (id) { return byId[id]; }), N = IDS.length;
  var ICE = [238, 243, 248], BORDER = [255, 255, 255];
  var q = new URLSearchParams(location.search), HL = IDS.indexOf(q.get("s")), GROW = q.get("grow") === "1" && HL > -1;

  var wrap = document.getElementById("mapwrap"), base = document.getElementById("mapbase"), terr = document.getElementById("mapterr"),
      coast = document.getElementById("mapcoast"), pins = document.getElementById("mappins"), tip = document.getElementById("maptip"),
      status = document.getElementById("mapstatus"), legend = document.getElementById("maplegend");

  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  var COL = IDS.map(function (id) { return rgb(HOME[id][2]); });
  var SEED = IDS.map(function (id) {
    var l = HOME[id][0] * Math.PI / 180, p = HOME[id][1] * Math.PI / 180;
    return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
  });

  var W, H, proj, owner, LP, LX, LY, LZ, nL, ICEP, SAMP, weights, picks = IDS.map(function () { return 0; }), shares;

  function setStatus(t) { if (status) status.textContent = t; }

  /* ---------- geometry ---------- */
  function build(land) {
    var cssW = wrap.clientWidth, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    W = Math.round(Math.min(2600, Math.max(600, cssW * dpr)));
    var sphere = { type: "Sphere" }, pad = Math.round(W * 0.006);
    proj = d3.geoEqualEarth().fitWidth(W - 2 * pad, sphere);
    var b = d3.geoPath(proj).bounds(sphere);
    H = Math.ceil(b[1][1] - b[0][1]) + 2 * pad;
    proj.translate([proj.translate()[0] + pad - b[0][0], proj.translate()[1] + pad - b[0][1]]);
    [base, terr, coast].forEach(function (c) { c.width = W; c.height = H; });
    wrap.style.aspectRatio = W + " / " + H;

    // ocean + graticule
    var g = base.getContext("2d"), path = d3.geoPath(proj, g);
    var grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, "#cfeaf7"); grad.addColorStop(1, "#b9def2");
    g.beginPath(); path(sphere); g.fillStyle = grad; g.fill();
    g.beginPath(); path(d3.geoGraticule10()); g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = Math.max(1, W / 1600); g.stroke();
    g.beginPath(); path(sphere); g.strokeStyle = "rgba(90,120,150,.35)"; g.lineWidth = Math.max(1, W / 900); g.stroke();

    // coastlines on top (vector, crisp at any size)
    var c = coast.getContext("2d"), cp = d3.geoPath(proj, c);
    c.beginPath(); cp(land); c.strokeStyle = "rgba(60,50,80,.45)"; c.lineWidth = Math.max(0.8, W / 2200); c.lineJoin = "round"; c.stroke();

    // land mask -> list of land pixels with their 3D position on the globe
    var m = document.createElement("canvas"); m.width = W; m.height = H;
    var mc = m.getContext("2d"), mp = d3.geoPath(proj, mc);
    mc.beginPath(); mp(land); mc.fillStyle = "#000"; mc.fill();
    var a = mc.getImageData(0, 0, W, H).data, lp = [], xs = [], ys = [], zs = [], ice = [];
    owner = new Uint8Array(W * H).fill(255);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var p = y * W + x;
      if (a[p * 4 + 3] < 128) continue;
      var ll = proj.invert([x + 0.5, y + 0.5]);
      if (!ll || !isFinite(ll[1])) continue;
      if (ll[1] < -60) { ice.push(p); owner[p] = 254; continue; }
      var lo = ll[0] * Math.PI / 180, la = ll[1] * Math.PI / 180, cl = Math.cos(la);
      lp.push(p); xs.push(cl * Math.cos(lo)); ys.push(cl * Math.sin(lo)); zs.push(Math.sin(la));
    }
    nL = lp.length; LP = Int32Array.from(lp); LX = Float32Array.from(xs); LY = Float32Array.from(ys); LZ = Float32Array.from(zs);
    ICEP = ice;
    // every ~6th pixel each way: an equal-area sample for solving the weights quickly
    var st = Math.max(3, Math.round(W / 380)), s = [];
    for (var i = 0; i < nL; i++) { var pp = LP[i]; if ((pp % W) % st === 0 && ((pp / W) | 0) % st === 0) s.push(i); }
    SAMP = Int32Array.from(s);
  }

  function nearest(i, w) {
    var x = LX[i], y = LY[i], z = LZ[i], best = 0, bv = 1e9;
    for (var k = 0; k < N; k++) {
      var d = x * SEED[k][0] + y * SEED[k][1] + z * SEED[k][2];
      var v = Math.acos(d > 1 ? 1 : d < -1 ? -1 : d) - w[k];
      if (v < bv) { bv = v; best = k; }
    }
    return best;
  }

  // weights so each squish's share of the land matches its target share
  function solve(target, w0) {
    var w = (w0 || IDS.map(function () { return 0; })).slice(), n = SAMP.length, cnt = new Float64Array(N);
    for (var it = 0; it < 160; it++) {
      cnt.fill(0);
      for (var j = 0; j < n; j++) cnt[nearest(SAMP[j], w)]++;
      var err = 0, step = it < 40 ? 0.9 : 0.5;
      for (var k = 0; k < N; k++) { var e = target[k] - cnt[k] / n; err = Math.max(err, Math.abs(e)); w[k] += step * e; }
      if (err < 0.0012) break;
    }
    return w;
  }

  function assign(w, list) {
    if (list) { for (var j = 0; j < list.length; j++) owner[LP[list[j]]] = nearest(list[j], w); return; }
    for (var i = 0; i < nL; i++) owner[LP[i]] = nearest(i, w);
  }

  /* ---------- drawing ---------- */
  var tctx, img;
  function paint() {
    if (!tctx) { tctx = terr.getContext("2d"); img = tctx.createImageData(W, H); }
    var d = img.data, hl = HL, k, p, o, c, dim;
    for (k = 0; k < ICEP.length; k++) { p = ICEP[k] * 4; d[p] = ICE[0]; d[p + 1] = ICE[1]; d[p + 2] = ICE[2]; d[p + 3] = 255; }
    for (k = 0; k < nL; k++) {
      p = LP[k]; o = owner[p];
      var edge = (o !== nb(p + 1, p) || o !== nb(p - 1, p) || o !== nb(p + W, p) || o !== nb(p - W, p));
      c = edge ? BORDER : COL[o]; dim = hl > -1 && o !== hl && !edge;
      var q4 = p * 4;
      d[q4] = dim ? (c[0] + 255 * 0.8) / 1.8 : c[0]; d[q4 + 1] = dim ? (c[1] + 255 * 0.8) / 1.8 : c[1];
      d[q4 + 2] = dim ? (c[2] + 255 * 0.8) / 1.8 : c[2]; d[q4 + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
  }
  // neighbour's owner, or our own if it's sea/ice/off the row (so coasts don't get a white border)
  function nb(q, p) {
    if (q < 0 || q >= owner.length || (q === p + 1 && q % W === 0) || (q === p - 1 && p % W === 0)) return owner[p];
    var o = owner[q]; return o >= N ? owner[p] : o;
  }

  function areas() {
    var a = new Float64Array(N), sx = new Float64Array(N), sy = new Float64Array(N), sz = new Float64Array(N);
    for (var i = 0; i < nL; i++) { var o = owner[LP[i]]; a[o]++; sx[o] += LX[i]; sy[o] += LY[i]; sz[o] += LZ[i]; }
    var cen = [];
    for (var k = 0; k < N; k++) {
      var l = Math.hypot(sx[k], sy[k], sz[k]) || 1, lon = Math.atan2(sy[k], sx[k]) * 180 / Math.PI, lat = Math.asin(sz[k] / l) * 180 / Math.PI;
      cen.push(proj([lon, lat]) || [0, 0]);
    }
    // snap each centre onto that squish's own land (a C-shaped territory's centre can fall outside it)
    var best = cen.map(function () { return 1e18; }), at = cen.map(function (c) { return c.slice(); });
    for (var j = 0; j < nL; j += 3) {
      var p = LP[j], o2 = owner[p], x = p % W, y = (p / W) | 0, dx = x - cen[o2][0], dy = y - cen[o2][1], dd = dx * dx + dy * dy;
      if (dd < best[o2]) { best[o2] = dd; at[o2] = [x, y]; }
    }
    return { share: Array.from(a, function (v) { return v / nL; }), at: at };
  }

  function drawPins(info) {
    if (!pins.children.length) {
      IDS.forEach(function (id, k) {
        var b = document.createElement("button");
        b.className = "pin" + (k === HL ? " hl" : ""); b.type = "button"; b.dataset.k = k;
        b.setAttribute("aria-label", byId[id].name);
        b.innerHTML = window.squishSVG ? window.squishSVG(byId[id], k === HL ? "happy" : "open") : "";
        pins.appendChild(b);
      });
    }
    var cw = wrap.clientWidth, ch = wrap.clientHeight;
    [].forEach.call(pins.children, function (b) {
      var k = +b.dataset.k, size = cw < 560 ? Math.max(15, Math.min(cw * 0.06, Math.sqrt(info.share[k]) * cw * 0.15))
                                : Math.max(22, Math.min(cw * 0.075, Math.sqrt(info.share[k]) * cw * 0.2));
      if (k === HL) size *= 1.25;
      // keep the whole squish inside the frame (Greenland's centre is close to the top edge)
      var x = Math.min(cw - size * 0.5 - 2, Math.max(size * 0.5 + 2, info.at[k][0] / W * cw)),
          y = Math.min(ch - size * 0.4 - 2, Math.max(size * 0.62 + 4, info.at[k][1] / H * ch));
      b.style.left = (x / cw * 100) + "%"; b.style.top = (y / ch * 100) + "%";
      b.style.width = b.style.height = size.toFixed(1) + "px";
    });
  }

  function drawLegend() {
    var rows = IDS.map(function (id, k) { return { id: id, k: k, s: shares[k], n: picks[k] }; })
      .sort(function (a, b) { return b.s - a.s || b.n - a.n; });
    var max = rows[0].s;
    legend.innerHTML = rows.map(function (r, i) {
      var s = byId[r.id];
      return '<li class="' + (r.k === HL ? "hl" : "") + '" data-k="' + r.k + '"><span class="rk">' + (i + 1) + "</span>" +
        (window.squishSVG ? window.squishSVG(s, "open") : "") +
        '<span class="nm"><b></b><i style="width:' + (r.s / max * 100).toFixed(1) + "%;background:" + HOME[r.id][2] + '"></i></span>' +
        '<span class="pct">' + (r.s * 100).toFixed(1) + "%<small>" + r.n + (r.n === 1 ? " pick" : " picks") + "</small></span></li>";
    }).join("");
    [].forEach.call(legend.querySelectorAll("li"), function (li) { li.querySelector("b").textContent = byId[IDS[+li.dataset.k]].name; });
  }

  /* ---------- animation between two sets of weights ---------- */
  function animate(w0, w1, ms, done) {
    // only pixels that change hands at either end need recomputing each frame
    var o0 = new Uint8Array(nL), ch = [];
    for (var i = 0; i < nL; i++) o0[i] = owner[LP[i]];
    for (i = 0; i < nL; i++) if (nearest(i, w1) !== o0[i]) ch.push(i);
    var list = Int32Array.from(ch), t0 = performance.now(), wt = w0.slice();
    if (!list.length || matchMedia("(prefers-reduced-motion: reduce)").matches) { assign(w1, list); paint(); return done(); }
    (function frame(now) {
      var t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      for (var k = 0; k < N; k++) wt[k] = w0[k] + (w1[k] - w0[k]) * e;
      assign(t < 1 ? wt : w1, list); paint();
      if (t < 1) requestAnimationFrame(frame); else done();
    })(t0);
  }

  function targets(pk) {
    var tot = pk.reduce(function (a, b) { return a + b; }, 0), B = Math.max(4, tot / 12);
    return pk.map(function (n) { return (B + n) / (B * N + tot); });
  }

  function settle() {
    var info = areas(); shares = info.share; drawPins(info); drawLegend();
  }

  /* ---------- tooltip ---------- */
  function showTip(k, cx, cy) {
    if (k < 0) { tip.hidden = true; return; }
    var s = byId[IDS[k]], r = wrap.getBoundingClientRect();
    tip.innerHTML = "<b></b><span>" + (shares[k] * 100).toFixed(1) + "% of the world · " + picks[k] + (picks[k] === 1 ? " pick" : " picks") + "</span>";
    tip.querySelector("b").textContent = s.name;
    tip.hidden = false;
    var x = Math.min(r.width - tip.offsetWidth - 6, Math.max(6, cx - r.left - tip.offsetWidth / 2));
    tip.style.left = x + "px"; tip.style.top = Math.max(4, cy - r.top - tip.offsetHeight - 14) + "px";
  }
  function at(e) {
    var r = terr.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * W), y = Math.floor((e.clientY - r.top) / r.height * H);
    if (x < 0 || y < 0 || x >= W || y >= H) return -1;
    var o = owner[y * W + x]; return o < N ? o : -1;
  }
  wrap.addEventListener("pointermove", function (e) {
    if (!shares) return;
    var b = e.target.closest(".pin"); showTip(b ? +b.dataset.k : at(e), e.clientX, e.clientY);
  });
  wrap.addEventListener("pointerleave", function () { tip.hidden = true; });
  wrap.addEventListener("click", function (e) {
    if (!shares) return;
    var b = e.target.closest(".pin"), k = b ? +b.dataset.k : at(e);
    showTip(k, e.clientX, e.clientY);
  });

  /* ---------- go ---------- */
  function fetchPicks() {
    var url = window.CONFIG && CONFIG.voteEndpoint;
    if (!url) return Promise.reject();
    // the server reads one stored day per requested day (~30 ms each), so only ask for the days since the site began
    var days = Math.min(400, Math.ceil((Date.now() - Date.UTC(2026, 10, 15)) / 86400000) + 1);
    return sfJSON(url + "?stats=1&days=" + days, 12000).then(function (j) {
      var t = {};
      Object.keys(j.days || {}).forEach(function (d) {
        var day = j.days[d]; Object.keys(day).forEach(function (k) { if (k.indexOf("pick_") === 0) t[k.slice(5)] = (t[k.slice(5)] || 0) + day[k]; });
      });
      return IDS.map(function (id) { return t[id] || 0; });
    });
  }

  var pickP = fetchPicks();
  Promise.all([
    fetch("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-50m.json", { integrity: "sha384-c0VeCJd1wVbV5WQZNjf1hcMqPr9QXweEArnbdgS1k75TBNjta2M/NddyAulA/Glb" }).then(function (r) { return r.json(); }),
    new Promise(function (r) { setTimeout(r, 30); })
  ]).then(function (res) {
    var land = topojson.feature(res[0], res[0].objects.land);
    build(land);
    var eq = IDS.map(function () { return 1 / N; }), w0 = solve(eq);
    weights = w0; assign(w0); paint(); settle(); wrap.classList.add("ready");
    setStatus("Counting everyone's quiz picks…");
    pickP.then(function (pk) {
      picks = pk;
      var final = targets(pk), w1 = solve(final, w0);
      var before = w1, beforeT = null;
      if (GROW && pk[HL] > 0) { // replay this visitor's pick: grow from one pick fewer
        var less = pk.slice(); less[HL]--; beforeT = targets(less); before = solve(beforeT, w1);
      }
      animate(w0, before, 1600, function () {
        weights = before; settle();
        if (before === w1) return finish();
        setTimeout(function () {
          wrap.classList.add("growing");
          animate(before, w1, 1400, function () { weights = w1; settle(); finish(true); });
        }, 500);
      });
      function finish(grew) {
        var tot = pk.reduce(function (a, b) { return a + b; }, 0);
        setStatus(grew ? byId[IDS[HL]].name + "'s territory just grew! 🎉 " + tot + " quiz picks so far." :
          tot + " quiz picks so far. Every pick grows that squish's land!");
      }
    }).catch(function () { setStatus("Couldn't load the picks right now, so everyone has an equal share. Try again later!"); });
  }).catch(function () { setStatus("The map couldn't load. Please refresh the page."); });

  var rt;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { if (shares) { var info = areas(); drawPins(info); } }, 150);
  });
})();

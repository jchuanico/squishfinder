/* Squish art for /games (copied from app.js squishSVG; regenerate if the art in app.js changes). */
(function () {
  "use strict";
  function squishSVG(s, mood, cls) {
    mood = mood || "open";
    var B = mood === "back"; // the plush's back: same colours and patches, no face, belly or snout (claw3d.js)
    var b = s.body, a = s.accent, ink = s.ink || "#3a2e45", eye = s.eye || "#2b2235";
    var back = "", front = "", face = 0, ex = 26, ey = 110, showMouth = true, eyeR = 1;
    // clip patterns (tie-dye, cone lattice) to the body outline; ids stay unique on a page with many squishes
    var BODY_D = "M100 40C152 40 182 70 182 116C182 162 150 180 100 180C50 180 18 162 18 116C18 70 48 40 100 40Z";
    var clipId = "sqc" + (squishSVG.n = (squishSVG.n || 0) + 1);
    var clipped = function (svg) { return svg ? '<g clip-path="url(#' + clipId + ')">' + svg + "</g>" : ""; };
    var t = s.type;
    if (t === "cat" || t === "fox") {
      var h = t === "fox" ? 22 : 30;
      back += '<polygon points="38,82 50,' + h + ' 88,50" fill="' + b + '"/><polygon points="162,82 150,' + h + ' 112,50" fill="' + b + '"/>';
      back += t === "fox"
        ? '<polygon points="46,48 50,' + h + ' 60,42" fill="' + a + '"/><polygon points="154,48 150,' + h + ' 140,42" fill="' + a + '"/>'
        : '<polygon points="50,64 54,42 74,52" fill="' + a + '"/><polygon points="150,64 146,42 126,52" fill="' + a + '"/>';
    }
    if (t === "frog") {
      back += '<circle cx="66" cy="56" r="24" fill="' + b + '"/><circle cx="134" cy="56" r="24" fill="' + b + '"/>';
      if (!B) front += '<circle cx="66" cy="56" r="14" fill="#fff"/><circle cx="134" cy="56" r="14" fill="#fff"/>';
      ey = 57; ex = 34; face = 20;
    }
    if (t === "axolotl") {
      [[34,72,-35],[24,94,-10],[30,116,20]].forEach(function (g) {
        back += '<ellipse cx="' + g[0] + '" cy="' + g[1] + '" rx="20" ry="7" transform="rotate(' + g[2] + ' ' + g[0] + ' ' + g[1] + ')" fill="' + a + '"/>';
        back += '<ellipse cx="' + (200 - g[0]) + '" cy="' + g[1] + '" rx="20" ry="7" transform="rotate(' + (-g[2]) + ' ' + (200 - g[0]) + ' ' + g[1] + ')" fill="' + a + '"/>';
      });
    }
    if (t === "cow") {
      back += '<polygon points="62,48 56,22 74,42" fill="#f3e2b8"/><polygon points="138,48 144,22 126,42" fill="#f3e2b8"/>';
      back += '<ellipse cx="30" cy="78" rx="20" ry="10" fill="' + b + '" stroke="#e6e0ea" stroke-width="2"/><ellipse cx="170" cy="78" rx="20" ry="10" fill="' + a + '"/>';
      // one big black patch on the lower left (as on the real plush) plus a patch around the right ear
      front += '<path d="M19 112 C30 120 50 132 58 154 C64 168 70 176 78 179 C46 177 20 160 19 112Z" fill="' + a + '"/>';
      front += '<ellipse cx="148" cy="74" rx="22" ry="16" transform="rotate(20 148 74)" fill="' + a + '"/>';
      if (!B) front += '<ellipse cx="100" cy="140" rx="30" ry="17" fill="#ffc6d6"/><ellipse cx="90" cy="140" rx="4" ry="5" fill="#d9879f"/><ellipse cx="110" cy="140" rx="4" ry="5" fill="#d9879f"/>';
      showMouth = false;
    }
    if (t === "hedgehog") {
      var pts = [];
      for (var i = 0; i <= 18; i++) {
        var ang = Math.PI * (1.05 + 0.9 * i / 18), r = i % 2 ? 98 : 80;
        pts.push((100 + Math.cos(ang) * r).toFixed(1) + "," + (118 + Math.sin(ang) * r * 0.9).toFixed(1));
      }
      back += '<polygon points="' + pts.join(" ") + '" fill="' + a + '"/>';
    }
    if (t === "owl") {
      back += '<polygon points="40,66 44,22 76,48" fill="' + b + '"/><polygon points="160,66 156,22 124,48" fill="' + b + '"/>';
      if (!B) front += '<circle cx="74" cy="104" r="19" fill="#fff"/><circle cx="126" cy="104" r="19" fill="#fff"/>' +
        '<polygon points="92,118 108,118 100,132" fill="' + a + '"/>';
      ey = 104; eyeR = 1.25; showMouth = false;
    }
    if (t === "pineapple") {
      back += '<polygon points="100,52 84,6 96,30 100,0 104,30 116,6" fill="' + a + '"/><polygon points="100,52 64,18 92,40" fill="#3d9a41"/><polygon points="100,52 136,18 108,40" fill="#3d9a41"/>';
      var dots = [[48,78],[152,78],[40,140],[160,140],[70,160],[130,160],[100,60]];
      dots.forEach(function (d) { front += '<path d="M' + (d[0]-6) + ' ' + (d[1]-6) + 'l12 12M' + (d[0]+6) + ' ' + (d[1]-6) + 'l-12 12" stroke="#e5b52e" stroke-width="3" stroke-linecap="round"/>'; });
    }
    if (t === "unicorn") {
      // white ears, pink horn with a darker swirl, white snout with pink nostrils (tie-dye comes from s.spots)
      back += '<polygon points="34,74 30,42 70,52" fill="#fbf6fd" stroke="#dcc6ec" stroke-width="2.5"/><polygon points="166,74 170,42 130,52" fill="#fbf6fd" stroke="#dcc6ec" stroke-width="2.5"/>';
      back += '<polygon points="40,64 37,49 56,54" fill="#ffc6e2"/><polygon points="160,64 163,49 144,54" fill="#ffc6e2"/>';
      back += '<polygon points="90,46 100,6 110,46" fill="#ffb3d9"/><path d="M92 38 l16 -5 M94 27 l12 -4 M96 16 l8 -3" stroke="#e05aa0" stroke-width="2.5" stroke-linecap="round"/>';
      if (!B) front += '<ellipse cx="100" cy="136" rx="23" ry="13" fill="#fff"/><ellipse cx="92" cy="136" rx="3" ry="4" fill="#ff8fc0"/><ellipse cx="108" cy="136" rx="3" ry="4" fill="#ff8fc0"/>';
      showMouth = false;
    }
    if (t === "shark") {
      back += '<polygon points="80,46 112,6 132,50" fill="' + b + '"/>';
      back += '<polygon points="22,120 0,150 34,140" fill="' + b + '"/><polygon points="178,120 200,150 166,140" fill="' + b + '"/>';
    }
    if (t === "mushroom") {
      face = 18;
      front += '<path d="M12 104 C10 40 58 12 100 12 C142 12 190 40 188 104 C150 90 50 90 12 104Z" fill="' + a + '"/>';
      front += '<circle cx="62" cy="50" r="11" fill="#fff"/><circle cx="104" cy="34" r="9" fill="#fff"/><circle cx="144" cy="58" r="13" fill="#fff"/><circle cx="92" cy="72" r="7" fill="#fff"/><circle cx="34" cy="84" r="6" fill="#fff"/><circle cx="168" cy="88" r="5" fill="#fff"/>';
    }
    if (t === "bigfoot") {
      // shaggy tufts on top, big floppy ears, pale face mask and one little tooth
      back += '<path d="M56 56 Q60 26 78 44 Q84 16 98 40 Q106 12 116 40 Q130 18 134 46 Q148 30 146 58Z" fill="' + a + '"/>';
      back += '<ellipse cx="20" cy="104" rx="18" ry="28" transform="rotate(-12 20 104)" fill="' + a + '"/><ellipse cx="180" cy="104" rx="18" ry="28" transform="rotate(12 180 104)" fill="' + a + '"/>';
      if (s.face && !B) front += '<ellipse cx="100" cy="114" rx="50" ry="34" fill="' + s.face + '"/>';
      if (!B) front += '<rect x="108" y="126" width="6" height="7" rx="1.5" fill="#fff" stroke="#c9b9a8" stroke-width="1"/>';
    }
    if (t === "duck") {
      front += '<path d="M18 112 C18 66 50 40 100 40 C150 40 182 66 182 112 C150 98 50 98 18 112Z" fill="' + a + '"/>';
      front += '<path d="M24 114 C60 102 140 102 176 114" stroke="#fff" stroke-width="6" fill="none"/>';
      if (!B) front += '<ellipse cx="100" cy="126" rx="22" ry="11" fill="#ffb02e"/><path d="M84 126 q16 7 32 0" stroke="#d58a10" stroke-width="2" fill="none"/>';
      ey = 82; showMouth = false;
    }
    if (t === "squid") {
      if (s.fin !== false) back += '<path d="M60 52 L100 0 L140 52Z" fill="' + a + '"/>';
      for (var k = 0; k < 6; k++) back += '<rect x="' + (34 + k * 23) + '" y="150" width="16" height="44" rx="8" fill="' + (k % 2 ? a : b) + '"/>';
    }
    if (t === "dino") {
      var sp = "";
      for (var j = 0; j < 5; j++) { var sx = 52 + j * 24; sp += '<polygon points="' + (sx - 12) + ',' + (54 - (j === 2 ? 4 : 0) + Math.abs(j - 2) * 6) + ' ' + sx + ',' + (22 + Math.abs(j - 2) * 8) + ' ' + (sx + 12) + ',' + (54 + Math.abs(j - 2) * 6) + '" fill="' + a + '"/>'; }
      back += sp;
    }
    if (t === "bee") {
      back += '<ellipse cx="44" cy="54" rx="26" ry="18" fill="#dff3ff" stroke="#b9dcf2" stroke-width="2"/><ellipse cx="156" cy="54" rx="26" ry="18" fill="#dff3ff" stroke="#b9dcf2" stroke-width="2"/>';
      back += '<path d="M84 44 Q76 18 64 14" stroke="' + a + '" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="64" cy="14" r="6" fill="' + a + '"/>';
      back += '<path d="M116 44 Q124 18 136 14" stroke="' + a + '" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="136" cy="14" r="6" fill="' + a + '"/>';
      // black-and-white striped belly, like the real plush
      [124, 138, 152, 166].forEach(function (y) {
        var hw = 50 * Math.sqrt(Math.max(0, 1 - Math.pow((y + 3 - 146) / 30, 2)));
        front += '<rect x="' + (100 - hw).toFixed(1) + '" y="' + y + '" width="' + (2 * hw).toFixed(1) + '" height="7" rx="3" fill="' + a + '"/>';
      });
    }
    if (t === "lion") {
      var m = "";
      for (var q = 0; q < 16; q++) { var ang2 = q / 16 * Math.PI * 2; m += '<circle cx="' + (100 + Math.cos(ang2) * 84).toFixed(1) + '" cy="' + (112 + Math.sin(ang2) * 76).toFixed(1) + '" r="20" fill="' + (s.mane ? s.mane[q % s.mane.length] : a) + '"/>'; }
      back += m + '<circle cx="54" cy="52" r="13" fill="' + b + '"/><circle cx="146" cy="52" r="13" fill="' + b + '"/>';
    }
    if (t === "beet") {
      // short red stem and two green leaves with red veins; lighter stripes across the front
      back += '<rect x="96" y="26" width="8" height="22" rx="4" fill="#a8304f"/>';
      back += '<path d="M100 32 C82 10 66 8 66 20 C70 30 88 32 100 32Z" fill="#4caf50"/><path d="M100 32 C78 22 72 18 68 18" stroke="#c0395a" stroke-width="2" fill="none"/>';
      back += '<path d="M100 30 C116 6 134 6 134 18 C130 28 112 30 100 30Z" fill="#3d9a41"/><path d="M100 30 C122 18 128 16 132 16" stroke="#c0395a" stroke-width="2" fill="none"/>';
      front += '<path d="M44 150 Q100 168 156 150 M58 166 Q100 178 142 166" stroke="' + a + '" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>';
    }
    if (s.wings) {
      back += '<ellipse cx="30" cy="60" rx="30" ry="15" transform="rotate(-40 30 60)" fill="' + s.wings + '" stroke="#b9a8f0" stroke-width="2.5"/>' +
              '<ellipse cx="170" cy="60" rx="30" ry="15" transform="rotate(40 170 60)" fill="' + s.wings + '" stroke="#b9a8f0" stroke-width="2.5"/>';
    }
    if (s.leaf) {
      back += '<path d="M100 46 C88 30 70 30 62 40 C78 42 90 46 100 52Z" fill="' + s.leaf + '"/><path d="M100 46 C112 30 130 30 138 40 C122 42 110 46 100 52Z" fill="' + s.leaf + '"/>' +
              '<rect x="96" y="22" width="8" height="24" rx="4" fill="' + s.leaf + '"/>';
    }
    if (t === "sloth" && !B) {
      front += '<ellipse cx="100" cy="114" rx="70" ry="40" fill="' + s.belly + '"/>';
      front += '<ellipse cx="72" cy="112" rx="24" ry="15" transform="rotate(-18 72 112)" fill="' + a + '"/><ellipse cx="128" cy="112" rx="24" ry="15" transform="rotate(18 128 112)" fill="' + a + '"/>';
      front += '<ellipse cx="100" cy="126" rx="7" ry="5" fill="#5a3a22"/>';
    }
    if (t === "dog") {
      var ear = s.ear || b;
      back += '<path d="M38 80 Q26 4 86 48Z" fill="' + ear + '"/><path d="M162 80 Q174 4 114 48Z" fill="' + ear + '"/>' +
              '<path d="M48 70 Q40 24 74 50Z" fill="#fff"/><path d="M152 70 Q160 24 126 50Z" fill="#fff"/>';
      if (!B) front += '<ellipse cx="100" cy="134" rx="36" ry="24" fill="' + s.belly + '"/><ellipse cx="100" cy="120" rx="9" ry="6.5" fill="#2b2235"/>';
      if (s.tongue && !B) front += '<path d="M94 128 q6 16 12 0Z" fill="#ff7fa0"/>';
      if (s.collar !== false) front += '<path d="M36 150 Q100 178 164 150 L156 166 Q100 192 44 166Z" fill="' + a + '"/><path d="M86 170 L114 170 L100 194Z" fill="' + a + '"/>';
    }
    if (t === "icecream") {
      // chocolate topping with sprinkles, tie-dye scoop (s.spots), and a waffle cone with a diamond pattern
      front += '<path d="M32 76 C44 50 70 41 100 41 C130 41 156 50 168 76 Q158 86 148 76 Q137 90 125 77 Q113 91 101 77 Q89 91 77 77 Q65 89 54 76 Q43 86 32 76Z" fill="' + a + '"/>';
      var sp2 = [[64,62,"#ff6b6b",20],[86,52,"#ffd166",-30],[118,54,"#7fd8c0",40],[140,64,"#a37bff",-15],[100,66,"#9fd9ff",35],[76,72,"#ff9fc2",-40],[128,72,"#ffd166",25]];
      sp2.forEach(function (q) { front += '<rect x="' + (q[0] - 6) + '" y="' + (q[1] - 2) + '" width="12" height="4.5" rx="2.2" fill="' + q[2] + '" transform="rotate(' + q[3] + ' ' + q[0] + ' ' + q[1] + ')"/>'; });
      front += '<path d="M20 138 Q30 148 40 138 Q50 148 60 138 Q70 148 80 138 Q90 148 100 138 Q110 148 120 138 Q130 148 140 138 Q150 148 160 138 Q170 148 180 138 C178 166 150 180 100 180 C50 180 22 166 20 138Z" fill="' + (s.cone || "#c98a4e") + '"/>';
      var lat = "";
      for (var d = 0; d < 6; d++) { var lx0 = 34 + d * 24; lat += "M" + lx0 + " 148 l26 26 M" + (lx0 + 26) + " 148 l-26 26 "; }
      front += clipped('<path d="' + lat + '" stroke="#9c6533" stroke-width="2.5" stroke-linecap="round"/>');
    }
    if (s.flower && !B) {
      front += '<g transform="translate(66 56)">' + [0, 72, 144, 216, 288].map(function (r) { return '<ellipse cx="0" cy="-8" rx="6" ry="8" fill="' + s.flower + '" transform="rotate(' + r + ')"/>'; }).join("") + '<circle r="4.5" fill="#fff"/></g>';
    }
    var spotsSvg = "";
    (s.spots || []).forEach(function (p) { spotsSvg += '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + p[2] + '" ry="' + p[3] + '" fill="' + p[4] + '"' + (p[5] ? ' opacity="' + p[5] + '"' : "") + '/>'; });
    // tie-dye blotches sit under the type's features (snout, cone, topping); patches and seeds sit on top
    spotsSvg = clipped(spotsSvg);
    if (s.dyeUnder) front = spotsSvg + front; else front += spotsSvg;

    var body = '<clipPath id="' + clipId + '"><path d="' + BODY_D + '"/></clipPath><path d="' + BODY_D + '" fill="' + b + '"/>';
    if (s.stripes) body += '<path d="M100 42 L100 178 M70 46 Q56 110 68 176 M130 46 Q144 110 132 176 M42 66 Q26 116 44 166 M158 66 Q174 116 156 166" stroke="' + s.stripes + '" stroke-width="8" fill="none" stroke-linecap="round"/>';
    var belly = s.belly ? '<ellipse cx="100" cy="146" rx="' + (t === "hedgehog" ? 62 : 50) + '" ry="' + (t === "hedgehog" ? 44 : 30) + '" fill="' + s.belly + '"/>' : "";
    if (t === "hedgehog") belly = '<ellipse cx="100" cy="128" rx="60" ry="46" fill="' + s.belly + '"/>';
    if (B) belly = "";

    var fy = ey + (t === "frog" ? 0 : face);
    function eyeOpen(x) {
      return '<ellipse cx="' + x + '" cy="' + fy + '" rx="' + 6.5 * eyeR + '" ry="' + 8.5 * eyeR + '" fill="' + eye + '"/>' +
        (s.eye ? '<ellipse cx="' + x + '" cy="' + fy + '" rx="2.2" ry="6" fill="#1d1d24"/>' : "") +
        '<circle cx="' + (x - 2) + '" cy="' + (fy - 3.5) + '" r="2.4" fill="#fff"/>';
    }
    function eyeHappy(x) { return '<path d="M' + (x - 7) + ' ' + (fy + 2) + ' q7 -10 14 0" stroke="' + (s.eye || ink) + '" stroke-width="3.5" fill="none" stroke-linecap="round"/>'; }
    var lx = 100 - ex, rx = 100 + ex;
    var eyes = mood === "happy" ? eyeHappy(lx) + eyeHappy(rx) : mood === "wink" ? eyeOpen(lx) + eyeHappy(rx) : eyeOpen(lx) + eyeOpen(rx);
    var cy = 126 + face, my = 124 + face;
    var cheeks = '<ellipse cx="' + (lx - 14) + '" cy="' + cy + '" rx="10" ry="5.5" fill="#ff8fb0" opacity=".6"/><ellipse cx="' + (rx + 14) + '" cy="' + cy + '" rx="10" ry="5.5" fill="#ff8fb0" opacity=".6"/>';
    var mouth = showMouth ? '<path d="M93 ' + my + ' q3.5 5 7 0 q3.5 5 7 0" stroke="' + ink + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>' : "";
    if (mood === "happy" && showMouth) mouth = '<path d="M92 ' + my + ' q8 11 16 0Z" fill="#ff6b8f" stroke="' + ink + '" stroke-width="2" stroke-linejoin="round"/>';

    return '<svg class="squish ' + (cls || "") + '" viewBox="0 0 200 200" role="img" aria-label="' + s.name + ' illustration">' +
      '<ellipse cx="100" cy="186" rx="64" ry="8" fill="rgba(74,59,92,.13)"/>' +
      back + body + belly + front + (B ? "" : cheeks + eyes + mouth) + "</svg>";
  }
  window.squishSVG = squishSVG;
  // game-over "Meet your squish" link -> /squishes/<slug>?from=<game> (the profile page has the buy buttons)
  window.showMeet = function (s, from) {
    var a = document.getElementById("meetLink"); if (!a) return;
    if (!s || !s.name) { a.hidden = true; return; }
    a.href = "/squishes/" + s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "?from=" + from;
    a.textContent = "💗 Meet " + s.name + " ›"; a.hidden = false;
  };
})();

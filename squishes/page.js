/* Squish Finder profile pages: anonymous counters (same rules as the quiz: no cookies, no personal data). */
(function () {
  var url = window.CONFIG && CONFIG.voteEndpoint;
  function track(ev) {
    if (!url) return;
    try { fetch(url, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ ev: ev }) }).catch(function () {}); } catch (e) {}
  }
  try {
    if (!sessionStorage.getItem("sf_v")) {
      sessionStorage.setItem("sf_v", "1");
      var host = ""; try { host = new URL(document.referrer).hostname; } catch (e) {}
      var utm = (location.search.match(/[?&]utm_source=([a-z]+)/i) || [])[1];
      var known = { pinterest: /pinterest|pin\.it/, google: /google\./, bing: /bing\.|duckduckgo|yahoo/, reddit: /reddit/,
                    facebook: /facebook|fb\.|messenger/, instagram: /instagram/, tiktok: /tiktok/ }, src = null;
      if (utm && known[utm.toLowerCase()]) src = utm.toLowerCase();
      else { for (var k in known) if (known[k].test(host)) { src = k; break; } }
      if (!src && /[?&]from=share/.test(location.search)) src = "shared";
      if (!src) src = !host ? "direct" : (host === location.hostname ? null : "other");
      track(src ? ["visit", "src_" + src] : "visit");
    }
  } catch (e) {}
  // arrived from a friend's shared result: say so and point them at the quiz
  try {
    if (/[?&]from=share/.test(location.search)) {
      var h1 = document.querySelector(".detail h1"), main = document.querySelector("main.page");
      if (h1 && main) {
        var name = h1.textContent.replace(/ Squishmallow$/, ""), gift = /[?&]gift=1/.test(location.search);
        var box = document.createElement("div");
        box.className = "shared-banner";
        box.innerHTML = "<p>" + (gift ? "💌 A friend thinks <b></b> is the perfect Squishmallow gift!" : "💌 A friend got <b></b> in the Squish Finder quiz!") +
          " Which one are <b>you</b>?</p><a class=\"btn\" href=\"/\">Take the 6-question quiz ✨</a>";
        box.querySelector("b").textContent = name;
        main.insertBefore(box, main.firstChild);
      }
    }
  } catch (e) {}
  try {
    var foot = document.querySelector(".foot");
    if (foot) {
      var p = document.createElement("div");
      p.className = "follow";
      p.innerHTML = '<span>Follow Squish Finder</span>' +
        '<a href="https://www.facebook.com/squishfinder" target="_blank" rel="me noopener">💙 Facebook</a>' +
        '<a href="https://www.instagram.com/squishfinder22/" target="_blank" rel="me noopener">📸 Instagram</a>' +
        '<a href="https://www.youtube.com/@squishfinder22" target="_blank" rel="me noopener">▶️ YouTube Shorts</a>';
      foot.insertBefore(p, foot.firstChild);
    }
  } catch (e) {}
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-buy]");
    if (!a) return;
    // where the click happened: a squish page (reached from a game or not), the gift guide, or another page
    var path = location.pathname, at = /\/squishes\//.test(path) ? (/[?&]from=(claw|pinball|pickleball)/.test(location.search) ? "game" : "page")
      : /gift-guide/.test(path) ? "guide" : "other";
    track(["buy_" + a.dataset.buy, "buy_" + a.dataset.id, "buy_at_" + at]);
  });
})();

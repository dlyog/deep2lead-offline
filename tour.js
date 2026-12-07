/* Deep2Lead offline — header controls, guided tour, attract-mode demo.
 *
 * Three jobs, together because they share the header strip:
 *
 *  1. A compact control cluster. The old header spelled out "● OFFLINE BUILD"
 *     in text, which was wide enough to push the (i) button onto a second line
 *     and to sit underneath the game's own fullscreen button -- that button is
 *     position:fixed, so nothing in the normal flow can avoid it. The cluster
 *     is fixed too, parked to the left of it, and the offline marker is now an
 *     icon with the words in its tooltip.
 *
 *  2. A guided tour, on a button rather than on load. Someone who opened the
 *     app wants to play; a tour that starts itself is an obstacle. It is one
 *     click away and it remembers nothing, so it can be replayed.
 *
 *  3. An attract-mode demo for a first-time visitor, which is the conference
 *     case: a screen nobody is touching should be playing, not idling on a
 *     menu. Two agents play while a caption explains what is happening, and
 *     one button drops the watcher into the game.
 */
(function () {
  "use strict";

  var SEEN_KEY = "d2l_attract_seen_v1";
  var params = new URLSearchParams(location.search);
  var MODE = params.get("mode") || "solo";
  var ATTRACT = params.get("attract") === "1";

  /* ------------------------------------------------------------------ icons */

  function svg(paths, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 15) + '" height="' +
      (size || 15) + '" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
  }

  var ICON_OFFLINE = svg(
    '<path d="M3 3l18 18"/>' +
    '<path d="M18.4 15.3A4 4 0 0 0 17 8h-1.3A7 7 0 0 0 7 5.5"/>' +
    '<path d="M4.5 9.5A4.5 4.5 0 0 0 6 18h10"/>');
  var ICON_TOUR = svg('<circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/>' +
    '<path d="M9.3 9.5a2.8 2.8 0 0 1 5.2 1.1c0 1.5-2.1 1.9-2.4 3"/>', 14);

  /* -------------------------------------------------- header control strip */

  var CSS =
    '#d2lCtl{position:fixed;top:12px;z-index:99500;display:flex;align-items:center;' +
      'gap:6px;height:44px;padding:0 9px;border-radius:11px;' +
      'background:rgba(12,20,34,.82);border:1px solid rgba(90,120,170,.33);' +
      'backdrop-filter:blur(7px);font:12px/1 ui-sans-serif,system-ui,sans-serif}' +
    '#d2lCtl button{display:inline-flex;align-items:center;gap:5px;height:28px;' +
      'padding:0 9px;border-radius:7px;border:1px solid transparent;cursor:pointer;' +
      'background:transparent;color:#cdd9ee;font:600 11.5px/1 inherit;white-space:nowrap}' +
    '#d2lCtl button:hover{background:rgba(255,255,255,.09);color:#fff}' +
    '#d2lCtl .d2l-offmark{display:inline-flex;align-items:center;gap:5px;' +
      'padding:0 7px;height:28px;border-radius:7px;color:#f6ad55;' +
      'background:rgba(246,173,85,.13);cursor:help}' +
    '#d2lCtl .d2l-sep{width:1px;height:18px;background:rgba(120,150,195,.3)}' +

    /* tour spotlight */
    '#d2lTour[hidden]{display:none}' +
    '#d2lTour{position:fixed;inset:0;z-index:100500}' +
    '#d2lTour .tr-mask{position:absolute;inset:0;background:rgba(4,8,15,.74);' +
      'transition:clip-path .28s ease}' +
    '#d2lTour .tr-ring{position:absolute;border:2px solid #58a6ff;border-radius:11px;' +
      'box-shadow:0 0 0 4px rgba(88,166,255,.2);transition:all .28s ease;pointer-events:none}' +
    '#d2lTour .tr-card{position:absolute;max-width:330px;background:#111a2b;' +
      'border:1px solid #22304d;border-radius:13px;padding:17px 19px;color:#e8eefc;' +
      'box-shadow:0 18px 50px rgba(0,0,0,.6);font:13.5px/1.55 ui-sans-serif,system-ui,sans-serif;' +
      'transition:all .28s ease}' +
    '#d2lTour .tr-step{font-size:10.5px;letter-spacing:.11em;text-transform:uppercase;' +
      'color:#8fa3c4;font-weight:700}' +
    '#d2lTour h3{margin:6px 0 7px;font-size:16px;line-height:1.3}' +
    '#d2lTour p{margin:0;color:#aebdd6;font-size:13px}' +
    '#d2lTour .tr-row{display:flex;gap:8px;align-items:center;margin-top:15px}' +
    '#d2lTour .tr-row button{flex:0 0 auto;padding:8px 14px;border-radius:8px;' +
      'border:1px solid #22304d;background:transparent;color:#cdd9ee;cursor:pointer;' +
      'font:600 12.5px/1 inherit}' +
    '#d2lTour .tr-next{background:#58a6ff !important;color:#04101f !important;border:0 !important}' +
    '#d2lTour .tr-spacer{flex:1}' +

    /* attract strip */
    '#d2lAttract[hidden]{display:none}' +
    '#d2lAttract{position:fixed;left:0;right:0;bottom:0;z-index:99800;' +
      'display:flex;align-items:center;gap:12px;padding:12px 18px;flex-wrap:wrap;' +
      'background:linear-gradient(0deg,rgba(6,11,20,.97),rgba(6,11,20,.82));' +
      'border-top:1px solid rgba(90,120,170,.33);' +
      'font:13px/1.45 ui-sans-serif,system-ui,sans-serif;color:#cdd9ee}' +
    '#d2lAttract .at-tag{font-size:10px;letter-spacing:.12em;text-transform:uppercase;' +
      'font-weight:700;color:#58a6ff;white-space:nowrap}' +
    // min-width:0 alone lets the caption shrink to nothing between two
    // non-shrinking buttons -- at a narrow width it collapsed to one word per
    // line and grew a strip tall enough to bury the match it describes.
    '#d2lAttract .at-txt{flex:1 1 260px;min-width:260px;max-height:3.2em;overflow:hidden}' +
    '#d2lAttract b{color:#fff}' +
    '#d2lAttract button{flex:0 0 auto;padding:10px 17px;border:0;border-radius:9px;' +
      'background:#58a6ff;color:#04101f;font:700 13px/1 inherit;cursor:pointer}' +
    '#d2lAttract .at-dismiss{background:transparent;color:#8fa3c4;' +
      'border:1px solid rgba(120,150,195,.35);font-weight:600}' +
    '@media (max-width:620px){#d2lAttract .at-txt{flex-basis:100%;min-width:0;' +
      'max-height:4.5em}#d2lAttract button{flex:1 1 auto}}';

  function injectCSS() {
    var st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // The fullscreen button is fixed at the top-right. Park the cluster clear of
  // it by measuring, rather than guessing an offset that breaks when the
  // game's own layout changes.
  function placeCluster(el) {
    var fs = document.getElementById("gcFullscreenToggle");
    var gap = 10;
    if (fs) {
      var r = fs.getBoundingClientRect();
      el.style.right = Math.round(window.innerWidth - r.left + gap) + "px";
    } else {
      el.style.right = "14px";
    }
  }

  function buildCluster() {
    if (document.getElementById("d2lCtl")) return;
    var el = document.createElement("div");
    el.id = "d2lCtl";
    el.innerHTML =
      '<span class="d2l-offmark" id="d2lOffMark" ' +
        'title="Offline build — no server, no LLM, no live model call">' +
        ICON_OFFLINE + '</span>' +
      '<span class="d2l-sep"></span>' +
      '<button type="button" id="d2lTourBtn" title="Take a short tour">' +
        ICON_TOUR + '<span>Tour</span></button>' +
      '<button type="button" id="d2lInfoBtn2" title="What this build is, and ' +
        'what the numbers mean" aria-label="About this build">i</button>';
    document.body.appendChild(el);
    placeCluster(el);
    window.addEventListener("resize", function () { placeCluster(el); });

    document.getElementById("d2lTourBtn")
      .addEventListener("click", function () { Tour.start(); });
    document.getElementById("d2lInfoBtn2")
      .addEventListener("click", function () { window.D2LDisclaimer.open(); });
  }

  /* --------------------------------------------------------------- the tour */

  var STEPS = [
    { sel: ".d2l-mode-link",
      title: "Three ways to play",
      body: "Play the target yourself, race an agent, or watch two agents " +
            "play each other. Same game and same molecules in all three." },
    { sel: "#score-comparison, #best-score-text, .fe-score-row",
      title: "The bar to beat",
      body: "Every target starts from a real known drug. The bar sits above " +
            "it — you have to find something the pipeline scored better." },
    { sel: "#missileRack, .missile-rack",
      title: "You get a limited number of shots",
      body: "Most shots will not improve on your best. That is what lead " +
            "optimisation actually looks like: progress comes in rare steps." },
    { sel: "#assayPipelinePanel, .assay-pipeline-panel",
      title: "Each hit gets scored",
      body: "Binding affinity, drug-likeness and how hard it would be to " +
            "make. A molecule that binds superbly but cannot be synthesised " +
            "is not a lead." },
    { sel: "#moleculeDeck, .molecule-deck",
      title: "Your best molecule so far",
      body: "The structure you are holding. Beating the bar means finding a " +
            "better one — not designing one: every molecule here already " +
            "exists in the bundled dataset." },
    { sel: "#d2lOffMark",
      title: "Nothing here is live",
      body: "No model runs in this app. Every score was computed ahead of " +
            "time, which is why it works with no network. The (i) button has " +
            "the full story, including where the molecules came from." },
  ];

  var Tour = {
    i: 0, steps: [], el: null,

    build: function () {
      if (this.el) return;
      var d = document.createElement("div");
      d.id = "d2lTour";
      d.hidden = true;
      d.innerHTML =
        '<div class="tr-mask"></div><div class="tr-ring"></div>' +
        '<div class="tr-card">' +
          '<div class="tr-step" id="trStep"></div>' +
          '<h3 id="trTitle"></h3><p id="trBody"></p>' +
          '<div class="tr-row">' +
            '<button type="button" id="trQuit">Skip</button>' +
            '<span class="tr-spacer"></span>' +
            '<button type="button" id="trPrev">Back</button>' +
            '<button type="button" class="tr-next" id="trNext">Next</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(d);
      this.el = d;
      d.querySelector("#trQuit").addEventListener("click", this.stop.bind(this));
      d.querySelector("#trPrev").addEventListener("click", this.prev.bind(this));
      d.querySelector("#trNext").addEventListener("click", this.next.bind(this));
      document.addEventListener("keydown", function (e) {
        if (d.hidden) return;
        if (e.key === "Escape") Tour.stop();
        if (e.key === "ArrowRight") Tour.next();
        if (e.key === "ArrowLeft") Tour.prev();
      });
    },

    start: function () {
      this.build();
      // Skip steps whose element is not on screen in this mode -- the arena
      // has no missile rack, and a spotlight on nothing is worse than no step.
      this.steps = STEPS.filter(function (s) {
        var el = document.querySelector(s.sel);
        return el && el.getBoundingClientRect().width > 0;
      });
      if (!this.steps.length) return;
      this.i = 0;
      this.el.hidden = false;
      this.render();
    },

    stop: function () { if (this.el) this.el.hidden = true; },
    prev: function () { if (this.i > 0) { this.i--; this.render(); } },
    next: function () {
      if (this.i >= this.steps.length - 1) return this.stop();
      this.i++; this.render();
    },

    render: function () {
      var s = this.steps[this.i];
      var el = document.querySelector(s.sel);
      if (!el) return this.next();
      var r = el.getBoundingClientRect();
      var pad = 8;
      var box = { x: r.left - pad, y: r.top - pad,
                  w: r.width + pad * 2, h: r.height + pad * 2 };

      var ring = this.el.querySelector(".tr-ring");
      ring.style.left = box.x + "px";
      ring.style.top = box.y + "px";
      ring.style.width = box.w + "px";
      ring.style.height = box.h + "px";

      // Cut the highlighted box out of the dimming layer.
      this.el.querySelector(".tr-mask").style.clipPath =
        "polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0," +
        box.x + "px " + box.y + "px," +
        box.x + "px " + (box.y + box.h) + "px," +
        (box.x + box.w) + "px " + (box.y + box.h) + "px," +
        (box.x + box.w) + "px " + box.y + "px," +
        box.x + "px " + box.y + "px)";

      this.el.querySelector("#trStep").textContent =
        "Step " + (this.i + 1) + " of " + this.steps.length;
      this.el.querySelector("#trTitle").textContent = s.title;
      this.el.querySelector("#trBody").textContent = s.body;
      this.el.querySelector("#trNext").textContent =
        this.i === this.steps.length - 1 ? "Done" : "Next";
      this.el.querySelector("#trPrev").style.visibility =
        this.i === 0 ? "hidden" : "visible";

      // Place the card beside the highlight, kept inside the viewport.
      var card = this.el.querySelector(".tr-card");
      var cw = 330, ch = card.offsetHeight || 180;
      var left = box.x + box.w + 16;
      if (left + cw > window.innerWidth - 12) left = box.x - cw - 16;
      if (left < 12) left = Math.min(12, window.innerWidth - cw - 12);
      var top = box.y;
      if (top + ch > window.innerHeight - 12) top = window.innerHeight - ch - 12;
      if (top < 12) top = 12;
      card.style.left = Math.round(left) + "px";
      card.style.top = Math.round(top) + "px";
    },
  };

  /* ------------------------------------------------------------ attract mode */

  function buildAttractStrip() {
    var d = document.createElement("div");
    d.id = "d2lAttract";
    d.innerHTML =
      '<span class="at-tag">Demo</span>' +
      '<div class="at-txt">Two agents are searching the same library of real ' +
        'molecules for one that beats the known drug. <b>Neither is designing ' +
        'anything</b> — they are choosing from results a pipeline produced ' +
        'earlier.</div>' +
      '<button type="button" id="atPlay">Play it yourself</button>' +
      '<button type="button" class="at-dismiss" id="atTour">Take the tour</button>';
    document.body.appendChild(d);
    document.getElementById("atPlay").addEventListener("click", function () {
      try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) {}
      location.href = "index.html";
    });
    document.getElementById("atTour").addEventListener("click", function () {
      try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) {}
      Tour.start();
    });
  }

  function maybeAttract() {
    var seen = false;
    try { seen = localStorage.getItem(SEEN_KEY) === "1"; } catch (e) {}

    // A first visit used to be redirected straight into a running Agent Arena
    // match. That was wrong: the arena is the SPECTATOR view with no controls,
    // so every new visitor -- and every Incognito window, where every visit is
    // a first visit -- landed somewhere they could not play and never saw the
    // app's own front door. Attract mode is now opt-in via ?attract=1 only.
    if (!seen) {
      try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) {}
    }
    if (!ATTRACT || MODE !== "arena") return;

    buildAttractStrip();
    // Start the match without the watcher doing anything. The arena wires its
    // own button on D2LOffline.ready(), so wait for that rather than racing it.
    var tries = 0;
    var t = setInterval(function () {
      var btn = document.getElementById("arStart");
      if (btn) {
        clearInterval(t);
        var welcome = document.getElementById("gcWelcomePlay");
        if (welcome) welcome.click();
        setTimeout(function () { btn.click(); }, 400);
      } else if (++tries > 60) {
        clearInterval(t);
      }
    }, 250);
  }

  /* -------------------------------------------------------------------- boot */

  function boot() {
    injectCSS();
    buildCluster();
    Tour.build();
    window.D2LTour = Tour;
    maybeAttract();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();

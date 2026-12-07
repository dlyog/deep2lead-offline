/**
 * Agent modes for the offline Discovery Arena.
 *
 *   ?mode=solo   (default) the normal single-player run, untouched
 *   ?mode=rival  you play the real 3D battle; an agent races you to the same bar
 *   ?mode=arena  two agents play each other and the audience watches
 *
 * HONESTY
 * -------
 * There is no model running here. Every molecule and every score was produced
 * earlier by the real Deep2Lead v2 pipeline (a fine-tuned generator) and the
 * IBM MAMMAL binding model, and is bundled in data/pool.json. What an "agent"
 * does offline is *search that fixed corpus*: it picks which molecule to try
 * next. The two agents differ in search policy -- one exploits, one explores --
 * not in the model behind them, and the UI says so rather than implying a
 * live head-to-head between two neural networks. pKd is a model estimate, not
 * a measured Ki or IC50.
 */
(function () {
  "use strict";

  var OFFLINE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M18.4 15.3A4 4 0 0 0 17 8h-1.3A7 7 0 0 0 7 5.5"/><path d="M4.5 9.5A4.5 4.5 0 0 0 6 18h10"/></svg>';

  var MODE = (new URLSearchParams(location.search).get("mode") || "solo").toLowerCase();
  if (["solo", "rival", "arena"].indexOf(MODE) < 0) MODE = "solo";
  document.documentElement.setAttribute("data-d2l-mode", MODE);
  window.D2L_MODE = MODE;

  // Search policies over the same corpus. pImprove = how often it reaches for
  // something better than its current best; reach = how far above it looks.
  // Search policies over the same corpus. pImprove = how often the agent reaches
  // for something better than its current best; reach = how far above it looks;
  // widen = how many times it doubles that reach before giving up for the turn.
  //
  // The two are deliberately matched on expected gain per turn (p x reach / 2)
  // and differ in variance: the Optimiser creeps, the Explorer lurches. Over
  // 250 simulated matches on each of the six targets that comes out close to
  // even -- 46-52% each, median 18-21 rounds -- so the result of any one match
  // is genuinely open. A demo whose winner is a foregone conclusion is theatre.
  var PROFILES = {
    optimiser: {
      key: "optimiser", name: "Agent Optimiser", emoji: "🧪",
      blurb: "Exploits. Small, reliable steps just above its current best.",
      policy: { pImprove: 0.72, pSideways: 0.20, reach: 0.010, widen: 3 },
      think: [700, 1500],
    },
    explorer: {
      key: "explorer", name: "Agent Explorer", emoji: "🛰️",
      blurb: "Explores. Reaches further, misses more often, lurches ahead.",
      policy: { pImprove: 0.34, pSideways: 0.20, reach: 0.022, widen: 3 },
      think: [900, 2100],
    },
    // The rival plays by exactly the human's odds -- same policy the offline
    // shim uses for your own fires -- so the race is fair rather than scripted.
    rival: {
      key: "rival", name: "Agent Rival", emoji: "🛰️",
      blurb: "Same corpus, same odds as you.",
      policy: { pImprove: 0.62, pSideways: 0.26, reach: 0.09, widen: 0 },
      think: [900, 2100],
    },
  };

  var pct = function (v) { return (v * 100).toFixed(1) + "%"; };
  var rnd = function (lo, hi) { return lo + Math.random() * (hi - lo); };

  // SmilesDrawer chokes on stereo markers; the 2D topology is what we want
  // anyway. Same normalisation the live game uses.
  function drawable(smiles) {
    if (!smiles) return smiles;
    return smiles
      .replace(/\[([A-Z][a-z]?)@@H\]/g, "$1")
      .replace(/\[([A-Z][a-z]?)@H\]/g, "$1")
      .replace(/\[([A-Z][a-z]?)@@\]/g, "[$1]")
      .replace(/\[([A-Z][a-z]?)@\]/g, "[$1]");
  }

  // SmiDrawer draws into an <svg> element. The canvas entry point in this build
  // of SmilesDrawer treats a 4th argument as "info only" and quietly draws
  // nothing, which is a silent blank panel rather than an error -- so this uses
  // the SVG path, the same one the offline shim uses for the game's own
  // structure images.
  function drawMolecule(svgId, smiles) {
    var el = document.getElementById(svgId);
    if (!el) return;
    el.innerHTML = "";
    if (typeof window.SmiDrawer !== "function" || !smiles) return;
    try {
      new window.SmiDrawer({
        width: Number(el.getAttribute("width")) || 320,
        height: Number(el.getAttribute("height")) || 168,
      }).draw(drawable(smiles), el, "dark");
    } catch (e) { /* unparseable: leave it blank rather than show a wrong structure */ }
  }

  // ----------------------------------------------------------- rival mode ---
  // You play the real battle. The agent answers each of your fires with one of
  // its own, drawn from the same corpus. It never touches the game's code --
  // it only listens for the turn event the offline shim emits.
  function initRival() {
    var prof = PROFILES.rival;
    var state = { best: 0, bestSmiles: null, turns: 0, played: new Set(),
                  threshold: null, targetId: null, done: false, humanWon: false };

    var el = document.createElement("aside");
    el.id = "d2lRival";
    el.innerHTML =
      '<div class="rv-head">' +
        '<span class="rv-emoji">' + prof.emoji + '</span>' +
        '<div class="rv-id"><b>' + prof.name + '</b><small>racing you to the bar</small></div>' +
        '<button class="rv-collapse" id="rvCollapse" title="Collapse">–</button>' +
      '</div>' +
      '<div class="rv-body" id="rvBody">' +
        '<div class="rv-score"><span id="rvBest">—</span>' +
          '<small id="rvTurns">0 turns</small></div>' +
        '<div class="rv-track"><div class="rv-bar" id="rvBar"></div></div>' +
        '<div class="rv-status" id="rvStatus">Waiting for your first shot…</div>' +
        '<svg id="rvMol" class="rv-mol" width="238" height="104" viewBox="0 0 238 104"></svg>' +
        '<code class="rv-smiles" id="rvSmiles"></code>' +
        '<p class="rv-note">Replay, not live inference — the agent is choosing ' +
        'from molecules Deep2Lead v2 already generated and scored.</p>' +
      '</div>';
    // Start collapsed to a title bar. Fully open, the panel lands on top of the
    // patient case file the player is still reading, and announces a race that
    // has not started yet. It opens itself on the first scored shot, which is
    // the moment the agent actually has something to say.
    el.classList.add("collapsed");
    document.body.appendChild(el);
    var collapseBtn = document.getElementById("rvCollapse");
    collapseBtn.textContent = "+";
    collapseBtn.addEventListener("click", function () {
      el.classList.toggle("collapsed");
      this.textContent = el.classList.contains("collapsed") ? "+" : "–";
      opened = true;   // an explicit choice outranks the auto-open
    });

    var opened = false;
    function revealOnce() {
      if (opened) return;
      opened = true;
      el.classList.remove("collapsed");
      collapseBtn.textContent = "–";
    }

    function render() {
      document.getElementById("rvBest").textContent = state.best ? pct(state.best) : "—";
      document.getElementById("rvTurns").textContent =
        state.turns + (state.turns === 1 ? " turn" : " turns");
      var frac = state.threshold ? Math.min(1, state.best / state.threshold) : 0;
      document.getElementById("rvBar").style.width = (frac * 100).toFixed(1) + "%";
    }

    function finish(agentFirst) {
      if (state.done) return;
      state.done = true;
      el.classList.add(agentFirst ? "lost" : "won");
      document.getElementById("rvStatus").innerHTML = agentFirst
        ? "<b>The agent cleared the bar first.</b> Keep firing — your run still counts."
        : "<b>You cleared the bar first.</b> The agent is still searching.";
    }

    function takeTurn() {
      if (state.done) return;
      var mol = window.D2LOffline.draw(state.targetId, state.best, state.played, prof.policy);
      if (!mol) { document.getElementById("rvStatus").textContent = "Agent ran out of candidates."; return; }
      state.played.add(mol.s);
      state.turns += 1;
      var improved = mol.c > state.best;
      if (improved) { state.best = mol.c; state.bestSmiles = mol.s; }
      document.getElementById("rvSmiles").textContent =
        mol.s.length > 62 ? mol.s.slice(0, 62) + "…" : mol.s;
      document.getElementById("rvStatus").innerHTML = improved
        ? '<span class="up">' + pct(mol.c) + " — new best for the agent</span>"
        : '<span class="flat">' + pct(mol.c) + " — no improvement</span>";
      drawMolecule("rvMol", mol.s);
      render();
      if (state.threshold && state.best >= state.threshold) finish(true);
    }

    document.addEventListener("d2l:attack", function (e) {
      var d = e.detail || {};
      revealOnce();
      state.targetId = d.targetId;
      state.threshold = d.threshold;
      if (d.won) { state.humanWon = true; finish(false); }
      if (state.done) return;
      document.getElementById("rvStatus").textContent = "Agent is choosing…";
      el.classList.add("thinking");
      setTimeout(function () {
        el.classList.remove("thinking");
        takeTurn();
      }, rnd(prof.think[0], prof.think[1]));
    });

    render();
  }

  // ----------------------------------------------------------- arena mode ---
  // Two agents, one target, nobody playing. Built for a room watching a screen.
  function initArena() {
    var SPEEDS = { "0.5": 3200, "1": 1600, "2": 850, "4": 450 };
    var MAX_ROUNDS = 60;

    var ui, timer = null, running = false, round = 0, finished = false;
    var targetId = null, threshold = 0, knownScore = 0, starterSmiles = null;
    var sides = {};

    // Both agents open where a real campaign opens: holding the known drug for
    // this target. Starting from zero would have them "discover" the known drug
    // first, which is not the problem anyone is actually trying to solve.
    function blankSide(key, profKey) {
      return { key: key, prof: PROFILES[profKey], best: knownScore, bestSmiles: starterSmiles,
               turns: 0, played: new Set(), last: null, done: false };
    }

    function build() {
      ui = document.createElement("div");
      ui.id = "d2lArena";
      ui.innerHTML =
        '<header class="ar-top">' +
          '<div class="ar-brand"><b>Agent Arena</b><span class="ar-tag">SPECTATOR</span>' +
            '<span class="ar-offline" title="Offline build \u2014 no server, no LLM, no live model call">' + OFFLINE_ICON + '</span>' +
            '<button class="ar-info" id="arInfo" type="button" aria-label="Offline build disclaimer" ' +
              'title="What this build is, and what the numbers mean">i</button></div>' +
          '<div class="ar-ctl">' +
            '<label>Target <select id="arTarget"></select></label>' +
            '<label>Speed <select id="arSpeed">' +
              '<option value="0.5">0.5×</option><option value="1" selected>1×</option>' +
              '<option value="2">2×</option><option value="4">4×</option>' +
            '</select></label>' +
            '<button id="arStart" class="ar-primary">Start match</button>' +
            '<button id="arReset" class="ar-ghost">Rematch</button>' +
            '<a class="ar-ghost ar-exit" href="index.html">Exit</a>' +
          '</div>' +
        '</header>' +
        '<div class="ar-body">' +
          sideHtml("a") +
          '<section class="ar-center">' +
            '<div class="ar-round">Round <b id="arRound">0</b> <small>of ' + MAX_ROUNDS + '</small></div>' +
            '<div class="ar-target" id="arTargetCard"></div>' +
            '<div class="ar-feed-wrap"><div class="ar-feed" id="arFeed"></div></div>' +
          '</section>' +
          sideHtml("b") +
        '</div>' +
        '<div class="ar-result" id="arResult" hidden></div>';
      document.body.appendChild(ui);
    }

    function sideHtml(s) {
      return '<section class="ar-agent" data-side="' + s + '">' +
        '<div class="ar-ahead"><span class="ar-emoji" id="arEmoji' + s + '"></span>' +
          '<div><b id="arName' + s + '"></b><small id="arBlurb' + s + '"></small></div></div>' +
        '<div class="ar-best"><span id="arBest' + s + '">—</span><small id="arTurns' + s + '">0 turns</small></div>' +
        '<div class="ar-track"><div class="ar-bar" id="arBar' + s + '"></div></div>' +
        '<svg id="arMol' + s + '" class="ar-mol" width="320" height="168" viewBox="0 0 320 168"></svg>' +
        '<div class="ar-last" id="arLast' + s + '">—</div>' +
        '<code class="ar-smiles" id="arSmiles' + s + '"></code>' +
      '</section>';
    }

    function paintStatic() {
      ["a", "b"].forEach(function (s) {
        document.getElementById("arEmoji" + s).textContent = sides[s].prof.emoji;
        document.getElementById("arName" + s).textContent = sides[s].prof.name;
        document.getElementById("arBlurb" + s).textContent = sides[s].prof.blurb;
      });
    }

    function paintTarget() {
      var t = window.D2LOffline.target(targetId) || {};
      document.getElementById("arTargetCard").innerHTML =
        '<div class="ar-tname">' + (t.name || targetId) + '</div>' +
        '<div class="ar-tmeta">' + [t.disease, t.uniprot_id ? "UniProt " + t.uniprot_id : "",
          (t.n_molecules || 0).toLocaleString() + " molecules"].filter(Boolean).join(" · ") + '</div>' +
        '<div class="ar-bars">' +
          '<div><span class="k">Known drug scores</span><b>' + pct(knownScore) + '</b></div>' +
          '<div><span class="k">Bar to beat</span><b class="hot">' + pct(threshold) + '</b></div>' +
        '</div>';
    }

    function feed(cls, html) {
      var f = document.getElementById("arFeed");
      var li = document.createElement("div");
      li.className = "ar-line " + (cls || "");
      li.innerHTML = html;
      f.appendChild(li);
      f.scrollTop = f.scrollHeight;
    }

    function paintSide(s) {
      var st = sides[s];
      document.getElementById("arBest" + s).textContent = st.best ? pct(st.best) : "—";
      document.getElementById("arTurns" + s).textContent =
        st.turns + (st.turns === 1 ? " turn" : " turns");
      document.getElementById("arBar" + s).style.width =
        (Math.min(1, threshold ? st.best / threshold : 0) * 100).toFixed(1) + "%";
      if (st.last) {
        document.getElementById("arLast" + s).innerHTML =
          '<span class="' + (st.last.improved ? "up" : "flat") + '">' + pct(st.last.c) + '</span>' +
          '<span class="k">pKd ' + (st.last.p != null ? st.last.p.toFixed(2) : "—") + '</span>' +
          '<span class="k">QED ' + (st.last.q != null ? st.last.q.toFixed(2) : "—") + '</span>';
        document.getElementById("arSmiles" + s).textContent =
          st.last.s.length > 70 ? st.last.s.slice(0, 70) + "…" : st.last.s;
        drawMolecule("arMol" + s, st.last.s);
      }
    }

    function turn(s) {
      var st = sides[s];
      if (st.done || finished) return;
      var mol = window.D2LOffline.draw(targetId, st.best, st.played, st.prof.policy);
      if (!mol) { st.done = true; feed("sys", st.prof.name + " has no candidates left."); return; }
      st.played.add(mol.s);
      st.turns += 1;
      var improved = mol.c > st.best;
      var gain = improved ? mol.c - st.best : 0;
      if (improved) { st.best = mol.c; st.bestSmiles = mol.s; }
      st.last = { s: mol.s, c: mol.c, p: mol.p, q: mol.q, improved: improved };
      paintSide(s);
      feed(improved ? "up side-" + s : "side-" + s,
        '<b>' + st.prof.name + '</b> ' + pct(mol.c) +
        (improved ? ' <span class="tag">new best +' + (gain * 100).toFixed(2) + '</span>'
                  : ' <span class="k">no improvement</span>'));
      if (st.best >= threshold) win(s);
    }

    function win(s) {
      if (finished) return;
      finished = true; stop();
      var st = sides[s];
      var other = sides[s === "a" ? "b" : "a"];
      var box = document.getElementById("arResult");
      box.hidden = false;
      box.innerHTML =
        '<div class="ar-rin"><div class="ar-wtag">MATCH OVER</div>' +
        '<h3>' + st.prof.emoji + " " + st.prof.name + ' cleared the bar</h3>' +
        '<p>' + pct(st.best) + ' in ' + st.turns + ' turns · ' + other.prof.name +
        ' reached ' + pct(other.best) + ' in ' + other.turns + ' turns.</p>' +
        '<p class="ar-caveat">Clearing the bar means a molecule already in the corpus has a ' +
        '<em>predicted</em> score above the threshold. It is not a discovery, and nothing ' +
        'here has been measured in a lab.</p>' +
        '<button class="ar-primary" id="arAgain">Rematch</button></div>';
      document.getElementById("arAgain").addEventListener("click", reset);
      feed("sys", "<b>Match over.</b> " + st.prof.name + " cleared " + pct(threshold) + ".");
    }

    function exhausted() {
      if (finished) return;
      finished = true; stop();
      var lead = sides.a.best >= sides.b.best ? sides.a : sides.b;
      var box = document.getElementById("arResult");
      box.hidden = false;
      box.innerHTML =
        '<div class="ar-rin"><div class="ar-wtag">' + MAX_ROUNDS + ' ROUNDS — NOBODY CLEARED IT</div>' +
        '<h3>Ahead on score: ' + lead.prof.emoji + " " + lead.prof.name + '</h3>' +
        '<p>' + pct(sides.a.best) + ' vs ' + pct(sides.b.best) + ', bar was ' + pct(threshold) + '.</p>' +
        '<p class="ar-caveat">This is the normal outcome. Most optimisation runs do not clear ' +
        'the bar, and a run that stalls is data too.</p>' +
        '<button class="ar-primary" id="arAgain">Rematch</button></div>';
      document.getElementById("arAgain").addEventListener("click", reset);
    }

    function tick() {
      if (finished) return;
      round += 1;
      document.getElementById("arRound").textContent = round;
      turn("a");
      // Stagger the second agent so the room can read one line at a time.
      setTimeout(function () { turn("b"); }, Math.min(500, interval() / 3));
      if (round >= MAX_ROUNDS) setTimeout(exhausted, interval());
    }

    function interval() {
      return SPEEDS[document.getElementById("arSpeed").value] || 1600;
    }

    function start() {
      if (finished || running) return;
      running = true;
      document.getElementById("arStart").textContent = "Pause";
      timer = setInterval(tick, interval());
      tick();
    }

    function stop() {
      running = false;
      if (timer) { clearInterval(timer); timer = null; }
      var b = document.getElementById("arStart");
      if (b) b.textContent = finished ? "Match over" : "Resume";
    }

    function reset() {
      stop();
      finished = false; round = 0;
      sides.a = blankSide("a", "optimiser");
      sides.b = blankSide("b", "explorer");
      document.getElementById("arResult").hidden = true;
      document.getElementById("arRound").textContent = "0";
      document.getElementById("arFeed").innerHTML = "";
      document.getElementById("arStart").textContent = "Start match";
      ["a", "b"].forEach(function (s) {
        document.getElementById("arLast" + s).textContent = "—";
        document.getElementById("arSmiles" + s).textContent = "";
        document.getElementById("arMol" + s).innerHTML = "";
        paintSide(s);
      });
      paintStatic();
      ["a", "b"].forEach(function (s) { drawMolecule("arMol" + s, starterSmiles); });
      feed("sys", "Target set to <b>" + (window.D2LOffline.target(targetId) || {}).name +
        "</b>. Both agents start from the known drug at " + pct(knownScore) +
        " · bar to beat " + pct(threshold) + ".");
    }

    function setTarget(id) {
      targetId = id;
      var t = window.D2LOffline.target(id) || {};
      threshold = t.win_threshold || 0.7;
      knownScore = t.known_drug_score || 0;
      starterSmiles = t.starter_smiles || null;
      paintTarget();
      reset();
    }

    window.D2LOffline.ready().then(function () {
      build();
      sides.a = blankSide("a", "optimiser");
      sides.b = blankSide("b", "explorer");
      var sel = document.getElementById("arTarget");
      window.D2LOffline.targets().forEach(function (t) {
        var o = document.createElement("option");
        o.value = t.id; o.textContent = t.short_name || t.name;
        sel.appendChild(o);
      });
      sel.value = window.D2LOffline.builtTarget || sel.options[0].value;
      sel.addEventListener("change", function () { setTarget(this.value); });
      document.getElementById("arSpeed").addEventListener("change", function () {
        if (running) { stop(); start(); }
      });
      document.getElementById("arStart").addEventListener("click", function () {
        if (finished) return;
        running ? stop() : start();
      });
      document.getElementById("arReset").addEventListener("click", reset);
      document.getElementById("arInfo").addEventListener("click", function () {
        window.D2LDisclaimer.open();
      });
      setTarget(sel.value);
    });
  }

  function boot() {
    // Mark the mode menu so it is obvious which one is running.
    var links = document.querySelectorAll("[data-mode]");
    for (var i = 0; i < links.length; i++) {
      links[i].classList.toggle("active", links[i].getAttribute("data-mode") === MODE);
    }
    if (MODE === "rival") initRival();
    else if (MODE === "arena") initArena();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();

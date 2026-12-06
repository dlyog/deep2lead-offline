// Agent rival — the "Human + Agent" race layer for the coop battle.
//
// Fully additive: game_battle_3d.js runs the human's normal solo battle
// untouched; this module runs a live agent rival that races to the same boss
// and updates the rival HUD. It never touches the PathoHunt3D class — it only
// reads DOM signals (story dismissed, human discovery) and drives its own HUD.
// ── FIRE TRACER ───────────────────────────────────────────────────────────
// Installed BEFORE the solo-battle early-return so it captures session/start too.
// Logs every game API call so the win-threshold decision is fully visible in the
// console. Look for [FIRE-TRACE]. This does not change any behaviour.
(function () {
  "use strict";
  if (window.__gcFireTracer) return;
  window.__gcFireTracer = true;
  var origFetch = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = (init && init.method) || (typeof input === "object" && input && input.method) || "GET";
    var p = origFetch.apply(this, arguments);
    try {
      if (/\/game\/session\/start/.test(url) && /post/i.test(method)) {
        var body = {}; try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
        console.log("%c[FIRE-TRACE] → session/start", "color:#ffcf6b;font-weight:800",
          "request win_threshold=" + body.win_threshold + " | GAME_WIN_SCORE=" + window.GAME_WIN_SCORE + " | URL=" + location.href);
        p.then(function (r) { r.clone().json().then(function (d) {
          var s = d.session || {};
          console.log("%c[FIRE-TRACE] ← SESSION win_threshold = " + s.win_threshold, "color:#ffcf6b;font-weight:800;font-size:13px",
            "  ← THIS is the bar you must beat to win");
        }).catch(function () {}); });
      } else if (/\/session\/[^/]+\/attack$/.test(url) && /post/i.test(method)) {
        console.log("%c[FIRE-TRACE] → FIRE submitted", "color:#7bdcff;font-weight:800");
        p.then(function (r) { var st = r.status; r.clone().json().then(function (d) {
          console.log("%c[FIRE-TRACE] ← fire ack http=" + st, "color:#7bdcff;font-weight:800",
            "attack_id=" + (d.attack_id || (d.attack && d.attack.id)));
        }).catch(function () {}); });
      } else if (/\/attack\/[^/]+\/ai-result/.test(url)) {
        p.then(function (r) { if (r.status !== 200) return; r.clone().json().then(function (d) {
          var score = d.best_props && d.best_props.composite_score;
          var thr = d.discovery_threshold;
          console.log("%c[FIRE-TRACE] ← SCORE CONFIRMED", "color:#8ef58e;font-weight:800;font-size:13px",
            "score=" + (score != null ? (score * 100).toFixed(1) + "%" : "?") +
            " | threshold=" + (thr != null ? (thr * 100).toFixed(1) + "%" : "(none→boss default)") +
            " | WON=" + d.won +
            (score != null && thr != null ? "  →  " + (score >= thr ? "AT/ABOVE bar ✅" : "BELOW bar ❌") : ""));
        }).catch(function () {}); });
      }
    } catch (e) {}
    return p;
  };
  console.log("%c[FIRE-TRACE] installed — watching session/start, attack, ai-result", "color:#ff8a8a;font-weight:800");
})();

(function () {
  "use strict";

  var agent = window.GAME_COMPETE_AGENT;
  if (!agent || !agent.id) return;                 // solo battle — nothing to do
  var targetId = window.GAME_BOSS_TARGET_ID || window.GAME_BOSS_ID;

  var maxTurns = window.GAME_MAX_FIRES || 10;   // agent gets one turn per human fire, up to this
  var winScore = (window.GAME_WIN_SCORE && window.GAME_WIN_SCORE > 0) ? window.GAME_WIN_SCORE : null;

  var rival = null;          // server rival state
  var started = false;
  var raceDecided = false;   // whoever reaches a discovery first "wins the race"
  var agentTurns = 0;        // agent turns taken
  var agentBusy = false;     // an agent turn is resolving
  var pollTimer = null;
  var handoffTimer = null;   // pending "YOUR TURN" hand-back
  var runEnded = false;      // an end screen is up — no more turns/sound
  var agentTurnPromise = null;  // in-flight /rival/step for the agent's live turn (fired when it's
                                // the agent's turn, after the human's shot resolves — no overlap)

  function el(id) { return document.getElementById(id); }

  // Verbose logging so the turn flow is easy to trace / paste back.
  function LOG() {
    try {
      var a = Array.prototype.slice.call(arguments);
      console.log.apply(console, ["%c[RIVAL]", "color:#7bdcff;font-weight:700", "phase=" + phase].concat(a));
    } catch (e) {}
  }

  // Structured per-turn stage tracer — one clean line per (turn, actor, stage) so a
  // full game reads like a script and any issue is easy to spot / paste back:
  //   [TURN 1 · HUMAN · FIRE]     molecule fired
  //   [TURN 1 · HUMAN · BINDING]  real scoring in progress
  //   [TURN 1 · HUMAN · RESULT]   SCORED 44% — MISS (below 80%)   | or FAILED — dropped/no score
  //   [TURN 1 · AGENT · DESIGN]   designing (real LLM+MAMMAL)
  //   [TURN 1 · AGENT · FIRE]     fired VK-8546
  //   [TURN 1 · AGENT · RESULT]   SCORED 63% — no cure            | or WON @ 82% | or FAILED — skipped
  function TLOG(actor, turn, stage, detail) {
    try {
      var color = actor === "HUMAN" ? "#7bdcff" : "#ff8a8a";
      console.log("%c[TURN " + turn + " · " + actor + " · " + stage + "]",
        "color:" + color + ";font-weight:800", detail == null ? "" : detail);
    } catch (e) {}
  }

  function api(url, opts) {
    return fetch(url, Object.assign({ headers: { "Content-Type": "application/json" } }, opts || {}))
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || r.statusText); return d; }); });
  }

  // ── Red agent ship in the shared 3D scene ─────────────────────────────────
  // Reads the running game (window.pathoHunt3D) to reuse its scene + boss, so
  // the solo game file stays untouched. The human is the blue ship (bottom);
  // the agent is a red ship in the top lane firing red shots at the same boss.
  var Ship3D = (function () {
    var THREE = window.THREE;
    var ship = null, projectiles = [], raf = null, bob = 0;
    var activeShots = [];

    function game() { return window.pathoHunt3D; }

    function build() {
      if (ship || !THREE) return;
      var g = game();
      if (!g || !g.scene) return;
      var group = new THREE.Group();
      var bodyMat = new THREE.MeshPhongMaterial({ color: 0xff3b3b, emissive: 0x440000 });
      var body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.2, 4, 6), bodyMat);
      body.rotation.x = -Math.PI / 2;                 // nose points down toward the boss
      group.add(body);
      var wingMat = new THREE.MeshPhongMaterial({ color: 0xaa2222, emissive: 0x220000 });
      [-2.8, 2.8].forEach(function (x) {
        var w = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.5, 4), wingMat);
        w.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2;
        w.position.set(x, 0, -0.5);
        group.add(w);
      });
      var thrusterMat = new THREE.MeshPhongMaterial({ color: 0xffaa00, emissive: 0xff6600 });
      var thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.2, 1, 6), thrusterMat);
      thruster.rotation.x = Math.PI / 2;
      thruster.position.set(0, 0, -2.5);
      group.add(thruster);
      group.userData.thruster = thruster;
      group.scale.setScalar(0.85);
      group.position.set(0, 13, 32);                  // top-center lane, mirror of the human
      g.scene.add(group);
      ship = group;
      loop();
    }

    function bossPos() {
      var g = game();
      if (g && g.monster && g.monster.position) return g.monster.position;
      return { x: 0, y: 5, z: 0 };
    }

    function fire() {
      if (!ship || !THREE) return Promise.resolve({ reason: "3d-unavailable" });
      var g = game();
      if (!g || !g.scene) return Promise.resolve({ reason: "scene-unavailable" });
      // A bigger, glowing red warhead so the agent's shot is clearly visible.
      var shot = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.95, 0),
        new THREE.MeshPhongMaterial({ color: 0xff5a5a, emissive: 0xff2200, emissiveIntensity: 1.3 }));
      shot.position.copy(ship.position);
      try {
        var light = new THREE.PointLight(0xff3020, 2.4, 26);
        shot.add(light);
      } catch (e) {}
      var bp = bossPos();
      shot.userData.target = new THREE.Vector3(bp.x, bp.y, bp.z);
      shot.userData.start = ship.position.clone();
      shot.userData.t = 0;
      var settled = false;
      var resolveImpact;
      var impactPromise = new Promise(function (resolve) { resolveImpact = resolve; });
      function settle(reason) {
        if (settled) return;
        settled = true;
        clearTimeout(shot.userData.impactFallback);
        var idx = activeShots.indexOf(shot);
        if (idx >= 0) activeShots.splice(idx, 1);
        resolveImpact({ reason: reason });
      }
      shot.userData.settle = settle;
      shot.userData.impactFallback = setTimeout(function () { settle("timeout"); }, 2500);
      g.scene.add(shot);
      projectiles.push(shot);
      activeShots.push(shot);
      if (ship.userData.thruster) ship.userData.thruster.material.emissiveIntensity = 2.6;
      return impactPromise;
    }

    function trailPuff(pos) {
      var g = game();
      if (!g || !g.scene || !THREE) return;
      var puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0.55 }));
      puff.position.copy(pos);
      puff.userData.fade = true;
      g.scene.add(puff);
      projectiles.push(puff);
    }

    function impactFlash(pos) {
      var g = game();
      if (!g || !g.scene || !THREE) return;
      var flash = new THREE.Mesh(
        new THREE.SphereGeometry(2.2, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0.85 }));
      flash.position.copy(pos);
      flash.userData.fade = true; flash.userData.grow = true;
      g.scene.add(flash);
      projectiles.push(flash);
    }

    function loop() {
      raf = requestAnimationFrame(loop);
      var g = game();
      if (!g || !g.scene) return;
      bob += 0.03;
      if (ship) {
        ship.position.x = Math.sin(bob) * 2.2;        // gentle drift
        ship.rotation.z = Math.sin(bob) * 0.06;
        if (ship.userData.thruster) {
          var m = ship.userData.thruster.material;
          m.emissiveIntensity += (0.8 - m.emissiveIntensity) * 0.1;  // decay flash
        }
      }
      for (var i = projectiles.length - 1; i >= 0; i--) {
        var p = projectiles[i];
        if (p.userData.fade) {                          // trail puffs + impact flash
          p.material.opacity *= 0.86;
          if (p.userData.grow) p.scale.multiplyScalar(1.14);
          if (p.material.opacity < 0.04) {
            g.scene.remove(p);
            if (p.geometry) p.geometry.dispose();
            if (p.material) p.material.dispose();
            projectiles.splice(i, 1);
          }
          continue;
        }
        // Warhead: slower, visible flight toward the boss, leaving a trail.
        p.userData.t += 0.045;
        p.position.lerp(p.userData.target, 0.075);
        p.rotation.x += 0.3; p.rotation.y += 0.2;
        if ((p.userData.t * 100 | 0) % 4 === 0) trailPuff(p.position);
        if (p.userData.t >= 1 || p.position.distanceTo(p.userData.target) < 1.4) {
          impactFlash(p.userData.target);
          if (p.userData.settle) p.userData.settle("impact");
          g.scene.remove(p);
          if (p.geometry) p.geometry.dispose();
          if (p.material) p.material.dispose();
          projectiles.splice(i, 1);
        }
      }
    }

    function remove() {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      var g = game();
      activeShots.slice().forEach(function (shot) {
        if (shot.userData && shot.userData.settle) shot.userData.settle("cancelled");
      });
      projectiles.slice().forEach(function (p) {
        if (g && g.scene) g.scene.remove(p);
        if (p.geometry) p.geometry.dispose();
        if (p.material) p.material.dispose();
      });
      projectiles = [];
      activeShots = [];
      if (g && g.scene && ship) g.scene.remove(ship);
      ship = null;
    }

    return { build: build, fire: fire, remove: remove };
  })();

  // ── HUD ─────────────────────────────────────────────────────────────────
  function initHud() {
    if (el("rivalEmoji")) el("rivalEmoji").textContent = agent.emoji || "🤖";
    if (el("rivalName")) el("rivalName").textContent = agent.name || "Agent";
    if (el("rivalRank")) el("rivalRank").textContent =
      (agent.rank_title || "rival") + (agent.drugs_discovered ? " · " + agent.drugs_discovered + " leads" : "");
    setStatus("warming up…");
  }

  function setStatus(txt) { if (el("rivalStatus")) el("rivalStatus").textContent = txt; }

  // Persistent, bold turn indicator at the top of the rival card.
  // kind: "you" | "wait" | "agent" | "over".  sub: small trailing detail.
  function setTurnIndicator(kind, sub) {
    var box = el("turnIndicator"), txt = el("turnIndicatorText");
    if (!box || !txt) return;
    box.className = "turn-indicator turn-indicator--" + kind;
    var label = kind === "agent"
      ? "🤖 " + ((agent.name || "AGENT").toUpperCase()) + "'S TURN"
      : kind === "wait" ? "🧪 YOUR MOLECULE BINDING"
      : kind === "over" ? "🏁 GAME OVER" : "🎯 YOUR TURN";
    txt.textContent = label + (sub ? " — " + sub : "");
  }

  function renderHud() {
    if (!rival) return;
    var pct = Math.max(0, Math.min(100, rival.hp_pct));
    if (el("rivalHpFill")) el("rivalHpFill").style.width = pct + "%";
    if (el("rivalHpText")) el("rivalHpText").textContent = pct.toFixed(0) + "%";
    if (el("rivalBest")) el("rivalBest").textContent = "best " + (rival.best_score * 100).toFixed(0) + "%";
    updateScoreDials();
  }

  function firePulse(fired) {
    var box = el("rivalFire");
    if (!box) return;
    var dmg = fired && fired.damage ? " · −" + fired.damage.toFixed(0) + " HP" : "";
    box.textContent = "⚡ fired " + (fired && fired.score ? (fired.score * 100).toFixed(0) + "%" : "") + dmg;
    box.classList.remove("show"); void box.offsetWidth; box.classList.add("show");
    var hud = el("rivalHud");
    if (hud) { hud.classList.remove("pulse"); void hud.offsetWidth; hud.classList.add("pulse"); }
  }

  function banner(text, kind) {
    var b = el("raceBanner");
    if (!b) return;
    el("raceBannerText").textContent = text;
    b.className = "race-banner " + (kind || "");
    b.style.display = "flex";
    b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
  }

  // ── Sound (Web Audio, no assets) ──────────────────────────────────────────
  var Sound = (function () {
    var ctx = null;
    function ac() { try { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} return ctx; }
    function tone(freq, start, dur, type, gain) {
      var c = ac(); if (!c) return;
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine"; o.frequency.value = freq;
      var t0 = c.currentTime + start;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.14, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    }
    return {
      resume: function () { var c = ac(); if (c && c.state === "suspended") c.resume(); },
      yourTurn:  function () { tone(523, 0, 0.14, "sine"); tone(784, 0.11, 0.20, "sine"); },
      agentTurn: function () { tone(392, 0, 0.14, "triangle"); tone(294, 0.11, 0.22, "triangle"); },
      fire:      function () { tone(880, 0, 0.09, "sawtooth", 0.10); tone(440, 0.06, 0.12, "sawtooth", 0.10); },
      win:       function () { tone(523, 0, 0.12); tone(659, 0.12, 0.12); tone(988, 0.24, 0.28); },
    };
  })();

  // ── Turn banner + agent molecule card ─────────────────────────────────────
  function ensureTurnUi() {
    if (el("turnBanner")) return;
    // Append inside #gameViewport so they render in native fullscreen too
    // (elements on document.body are hidden when the viewport is fullscreened).
    var host = el("gameViewport") || document.body;
    var tb = document.createElement("div");
    tb.id = "turnBanner"; tb.className = "turn-banner";
    host.appendChild(tb);
    var card = document.createElement("div");
    card.id = "agentMolCard"; card.className = "agent-mol-card";
    card.innerHTML =
      '<div class="amc-head"><span class="amc-emoji" id="amcEmoji">🤖</span>' +
      '<span class="amc-name" id="amcName">Agent</span><span class="amc-turn" id="amcTurn"></span></div>' +
      '<img class="amc-img" id="amcImg" alt="agent molecule" width="150" height="96">' +
      '<div class="amc-code" id="amcCode">—</div>' +
      '<div class="amc-stats"><span class="amc-score" id="amcScore">—</span>' +
      '<span class="amc-dmg" id="amcDmg"></span></div>' +
      '<div class="amc-reason" id="amcReason"></div>';
    host.appendChild(card);

    // Human molecule card — mirrors the agent's, shown after YOUR shot resolves.
    var hcard = document.createElement("div");
    hcard.id = "humanMolCard"; hcard.className = "human-mol-card";
    hcard.innerHTML =
      '<div class="amc-head"><span class="amc-emoji">🧪</span>' +
      '<span class="amc-name">You</span><span class="amc-turn" id="hmcTurn"></span></div>' +
      '<img class="amc-img" id="hmcImg" alt="your molecule" width="150" height="96">' +
      '<div class="amc-code" id="hmcCode">—</div>' +
      '<div class="amc-stats"><span class="amc-score" id="hmcScore">—</span>' +
      '<span class="amc-dmg" id="hmcDmg"></span></div>' +
      '<div class="amc-reason" id="hmcReason"></div>';
    host.appendChild(hcard);

    // Agent "binding in progress" popup — mirrors the human's Commander Review so
    // the ~15-20s agent turn shows real work + a tip (not a silent wait).
    var ap = document.createElement("div");
    ap.id = "agentProgress"; ap.className = "agent-progress";
    ap.innerHTML =
      '<div class="ap-head"><span class="ap-spin"></span>' +
      '<span id="apTitle">AGENT BINDING IN PROGRESS</span></div>' +
      '<div class="ap-body">Designing a molecule and scoring binding affinity with a real ' +
      'LLM + IBM&nbsp;MAMMAL — this takes ~15-20s.</div>' +
      '<div class="ap-tip" id="apTip"></div>';
    host.appendChild(ap);

    // Two big circular score dials — YOU (left) vs AGENT (right) — so each
    // side's score reads at a glance. Filled ring + big % in the centre.
    var dials = document.createElement("div");
    dials.id = "scoreDials";
    dials.innerHTML = _dialHtml("dialHuman", "human", "YOU") + _dialHtml("dialAgent", "agent", (agent.name || "AGENT").toUpperCase());
    host.appendChild(dials);
    updateScoreDials();
  }

  function _dialHtml(id, cls, label) {
    return '<div class="score-dial score-dial--' + cls + '" id="' + id + '">' +
      '<svg viewBox="0 0 80 80" aria-hidden="true">' +
      '<circle class="sd-track" cx="40" cy="40" r="34"></circle>' +
      '<circle class="sd-fill" id="' + id + 'Arc" cx="40" cy="40" r="34"></circle></svg>' +
      '<div class="sd-center"><div class="sd-pct" id="' + id + 'Pct">0%</div>' +
      '<div class="sd-label">' + label + '</div></div></div>';
  }

  // Update both score rings. Human = the game's running best; agent = rival best.
  function _setDial(arcId, pctId, dialId, frac, bar) {
    frac = Math.max(0, Math.min(1, frac || 0));
    var arc = el(arcId);
    if (arc) {
      var C = 2 * Math.PI * 34;
      arc.style.strokeDasharray = C.toFixed(1);
      arc.style.strokeDashoffset = (C * (1 - frac)).toFixed(1);
    }
    if (el(pctId)) el(pctId).textContent = Math.round(frac * 100) + "%";
    var d = el(dialId);
    if (d) d.classList.toggle("is-cure", bar != null && frac >= bar);   // green when at/over the cure bar
  }
  function updateScoreDials() {
    var g = game();
    _setDial("dialHumanArc", "dialHumanPct", "dialHuman", g ? (g.bestScore || 0) : 0, threshold);
    _setDial("dialAgentArc", "dialAgentPct", "dialAgent", rival ? (rival.best_score || 0) : 0, threshold);
  }

  function showTurn(text, kind) {
    ensureTurnUi();
    var tb = el("turnBanner");
    tb.textContent = text; tb.className = "turn-banner " + (kind || "");
    tb.classList.remove("show"); void tb.offsetWidth; tb.classList.add("show");
  }

  function showAgentCard(fired) {
    ensureTurnUi();
    var card = el("agentMolCard");
    el("amcEmoji").textContent = agent.emoji || "🤖";
    el("amcName").textContent = agent.name || "Agent";
    el("amcTurn").textContent = "turn " + agentTurns + "/" + maxTurns;
    el("amcCode").textContent = fired.codename || "candidate";
    el("amcScore").textContent = (fired.score * 100).toFixed(0) + "%";
    el("amcScore").className = "amc-score" + (fired.won ? " win" : "");
    el("amcDmg").textContent = fired.damage ? "−" + fired.damage.toFixed(0) + " HP" : "";
    if (el("amcReason")) el("amcReason").textContent = fired.summary || "Computational candidate only. Toxicity and manufacturing were not evaluated.";
    var img = el("amcImg");
    if (fired.smiles) { img.style.display = "block"; img.src = "/api/v2/mol/svg?smiles=" + encodeURIComponent(fired.smiles); }
    else img.style.display = "none";
    card.classList.remove("show"); void card.offsetWidth; card.classList.add("show");
    clearTimeout(card._t); card._t = setTimeout(function () { card.classList.remove("show"); }, 6000);
  }

  // Agent "binding in progress" popup (shown during the agent's live ~15-20s turn).
  var _agentTips = [
    "The agent refines the best-known scaffold — small edits, big affinity swings.",
    "IBM MAMMAL predicts binding affinity (pKd); higher = a stronger fit.",
    "A good drug balances binding with drug-likeness (QED, Lipinski).",
    "Adding polar groups can improve binding but may hurt permeability.",
    "The agent raises its sampling temperature when it stalls, to explore new scaffolds.",
    "Rings and halogens often boost binding to a protein pocket.",
  ];
  function showAgentProgress() {
    ensureTurnUi();
    var box = el("agentProgress");
    if (!box) return;
    if (el("apTitle")) el("apTitle").textContent = (agent.name || "AGENT").toUpperCase() + " BINDING IN PROGRESS";
    if (el("apTip")) el("apTip").textContent = "💡 " + _agentTips[Math.floor(Math.random() * _agentTips.length)];
    box.classList.add("show");
  }
  function hideAgentProgress() {
    var box = el("agentProgress");
    if (box) box.classList.remove("show");
  }

  // Human result card — same layout as the agent's, shown after YOUR shot scores.
  function showHumanCard(shot) {
    ensureTurnUi();
    if (!shot) return;
    var card = el("humanMolCard");
    el("hmcTurn").textContent = "turn " + round + "/" + maxTurns;
    el("hmcCode").textContent = shot.codename || "your molecule";
    var pct = Math.round((shot.score || 0) * 100);
    el("hmcScore").textContent = pct + "%";
    el("hmcScore").className = "amc-score" + ((shot.score || 0) >= threshold ? " win" : "");
    el("hmcDmg").textContent = shot.damage ? "−" + shot.damage.toFixed(0) + " HP" : "";
    if (el("hmcReason")) el("hmcReason").textContent = shot.summary || "Computational candidate only. Toxicity and manufacturing were not evaluated.";
    var img = el("hmcImg");
    if (shot.smiles) { img.style.display = "block"; img.src = "/api/v2/mol/svg?smiles=" + encodeURIComponent(shot.smiles); }
    else img.style.display = "none";
    card.classList.remove("show"); void card.offsetWidth; card.classList.add("show");
    clearTimeout(card._t); card._t = setTimeout(function () { card.classList.remove("show"); }, 6000);
  }

  // ── Strict turn-based duel ────────────────────────────────────────────────
  // The human and the agent alternate ONE molecule each. After the human fires,
  // firing is locked until (their shot scores → then) the agent takes its turn,
  // and only then is the human unlocked for the next round. Whoever crosses the
  // cure threshold first wins immediately; otherwise the highest score after all
  // turns wins. All locking is done through the shared game object — the solo
  // game file is never modified.
  var phase = "idle";        // idle | human | human_wait | agent | over
  var humanFiresSeen = 0;    // g.firesSubmitted observed (a fire = turn started)
  var humanResolvedSeen = 0; // g.attackCount baseline before the current shot resolves
  var humanApplied = 0;      // applyAttackResult calls seen (increments on hit/miss/ERROR)
  var humanAppliedSeen = 0;  // humanApplied baseline before the current shot resolves
  var humanBindingLogged = false;  // TLOG BINDING printed once for the current shot
  var lastHumanShot = null;  // { score, damage, error } captured by the applyAttackResult wrapper
  var waitStart = 0;         // ms timestamp the current human binding wait began
  var round = 1;             // current round number (1-based)
  var threshold = 0.65;      // cure threshold both racers must beat
  var HUMAN_WAIT_SAFETY_MS = 150000;  // if a binding hangs this long, don't stall forever

  function game() { return window.pathoHunt3D; }

  // Lock/unlock the human's fire input via the shared game object. We clear
  // _lockTimestamp so the game's 35s auto-unlock safety never releases our lock.
  function lockHuman() { var g = game(); if (g) { g.attackLocked = true; g._lockTimestamp = null; } }
  function unlockHuman() { var g = game(); if (g && !g.isGameOver) { g.attackLocked = false; g._lockTimestamp = null; } }

  // Hard turn gate: wrap the running game's launchAttack (this instance only —
  // solo never loads this file) so a fire is *only* accepted on the human's turn.
  // This closes the tiny window where the game clears its own attackLocked on a
  // score before our poll re-locks. Purely a runtime wrapper; the file is untouched.
  var fireGateInstalled = false;
  function installFireGate() {
    if (fireGateInstalled) return;
    var g = game();
    if (!g || typeof g.launchAttack !== "function") return;
    fireGateInstalled = true;
    var orig = g.launchAttack.bind(g);
    g.launchAttack = function () {
      if (raceDecided || (phase !== "human" && phase !== "idle")) {
        LOG("fire BLOCKED (not your turn)");
        try { g.showLockedWarning(); } catch (e) {}
        showTurn(phase === "agent"
          ? "🤖 " + ((agent.name || "AGENT").toUpperCase()) + "'S TURN — hold fire"
          : phase === "human_choice"
          ? "🏆 Lead threshold — choose on screen: Take This Win or Continue Improving"
          : "⏳ Wait for your turn — hold fire", "agent");
        return Promise.resolve();
      }
      LOG("fire ALLOWED → launchAttack()");
      return orig();
    };
    // Robust turn-resolution signal. The shared game only increments attackCount on
    // a SUCCESSFUL score; when scoring FAILS (e.g. the LLM host times out) its
    // applyAttackResult early-returns without touching attackCount, so our
    // human_wait would hang on "binding" until the 150s safety net. Wrap
    // applyAttackResult (runtime only — solo file untouched) to bump a counter on
    // EVERY resolution: hit, miss, or error. human_wait keys off this so a failed
    // shot hands the turn to the agent immediately instead of stalling.
    if (typeof g.applyAttackResult === "function" && !g._coopApplyWrapped) {
      g._coopApplyWrapped = true;
      var origApply = g.applyAttackResult.bind(g);
      g.applyAttackResult = function (data, proj) {
        var out = origApply(data, proj);
        humanApplied += 1;
        if (data && !data.error) {
          lastHumanShot = { score: (data.best_props && (data.best_props.candidate_score ?? data.best_props.composite_score)) || 0,
                            damage: data.damage || 0,
                            smiles: data.best_smiles || (data.attack && data.attack.smiles) || null,
                            codename: data.molName || (data.attack && (data.attack.mol_name || data.attack.name)) || null,
                            summary: data.best_props && data.best_props.summary,
                            error: null };
        } else {
          lastHumanShot = { score: 0, damage: 0, smiles: null, codename: null, error: (data && data.error) || "unknown" };
        }
        LOG("human shot RESOLVED (applyAttackResult #" + humanApplied +
            (data && data.error ? " — ERROR: " + data.error : "") + ")");
        return out;
      };
      LOG("applyAttackResult wrapper installed (error-aware turn resolution)");
    }
    // Hit/miss in the shared game is decided by MISSILE GEOMETRY, not the molecule
    // score: a projectile that lands >9 units from the boss (or that the boss DODGES
    // — 18-38% RNG) is treated as a miss and thrown away by onProjectileMiss WITHOUT
    // scoring the molecule or bumping attackCount. In solo you just re-fire; in the
    // coop duel the turn machine waits on attackCount, so a dodge stranded the turn on
    // "binding" forever. A turn-based molecule duel shouldn't have an arcade dodge, so:
    //   1) neutralize the boss dodge (projectiles reliably reach + park + score), and
    //   2) as a safety net, convert any remaining geometric miss into a PARK so the
    //      molecule still scores and the turn resolves + hands to the agent.
    // Both are runtime wrappers on this instance only — the solo game file is untouched.
    if (typeof g.triggerDodge === "function" && !g._coopNoDodge) {
      g._coopNoDodge = true;
      g.triggerDodge = function () { /* no arcade dodge in the turn-based coop duel */ };
      LOG("boss dodge neutralized (coop duel — every molecule must score)");
    }
    if (typeof g.onProjectileMiss === "function" && !g._coopMissWrapped) {
      g._coopMissWrapped = true;
      var origMiss = g.onProjectileMiss.bind(g);
      g.onProjectileMiss = function (proj, idx) {
        if (proj && !proj.parked && !proj._coopForcedPark) {
          proj._coopForcedPark = true;
          proj.parked = true;                 // flow into the normal park→score→resolve path
          proj.hitTime = Date.now();
          try { g.showAnalyzing(proj.molName); } catch (e) {}
          LOG("coop: projectile 'miss' → forced park (molecule still scores; turn won't strand)");
          return;                             // do NOT discard/splice — render loop resolves it
        }
        return origMiss(proj, idx);
      };
      LOG("onProjectileMiss wrapper installed (coop miss → park + score)");
    }
    // Coop is a turn-based duel with NO time limit — you can think or step away on
    // your turn. Neutralize the real-time "host immune system" spore damage so the
    // host can't collapse (MISSION FAILED) while you're idle. Spores still fly for
    // ambiance; they just do no damage. Instance-only — solo never loads this file.
    if (typeof g.takeDamage === "function" && !g._coopHostShield) {
      g._coopHostShield = true;
      g.takeDamage = function () { /* invulnerable host in the coop duel */ };
      if (typeof g.playerHP === "number") g.playerHP = 1000;
      LOG("host shield installed (spores are non-lethal in coop)");
    }
    LOG("fire gate installed");
  }

  function start() {
    if (started) return;
    started = true;
    ensureTurnUi();
    try { Ship3D.build(); } catch (e) { /* 3D optional */ }
    var body = { agent_id: agent.id, target_id: targetId };
    if (winScore) body.win_threshold = winScore;
    // Fair start: the agent inherits the SAME community best-known molecule the
    // human starts from, so both dials begin at the same score instead of the
    // human getting a free head-start while the agent starts at 0%.
    if (window.GAME_COMMUNITY_SEED) body.seed_smiles = window.GAME_COMMUNITY_SEED;
    if (window.GAME_COMMUNITY_SEED_SCORE) body.seed_score = window.GAME_COMMUNITY_SEED_SCORE;
    api("/api/v3/rival", { method: "POST", body: JSON.stringify(body) })
      .then(function (r) {
        rival = r; renderHud();
        var g = game();
        threshold = winScore || (g && g.winThreshold) || 0.65;
        humanFiresSeen = g ? (g.firesSubmitted || 0) : 0;
        phase = "human"; round = 1;
        installFireGate();
        LOG("rival started id=" + rival.id + " agent=" + (agent.name) +
            " | THRESHOLD=" + threshold + " (GAME_WIN_SCORE=" + window.GAME_WIN_SCORE +
            ", game.winThreshold=" + (g && g.winThreshold) + ", rival.win_threshold=" + rival.win_threshold + ")" +
            " maxTurns=" + maxTurns);
        setStatus("your turn — fire!");
        setTurnIndicator("you", "fire molecule 1/" + maxTurns);
        showTurn("🎯 YOUR TURN — fire molecule 1/" + maxTurns, "you");
        Sound.yourTurn();
        pollTimer = setInterval(tick, 400);
      })
      .catch(function (e) { LOG("rival START FAILED: " + (e && e.message)); setStatus("unavailable"); if (el("rivalLive")) el("rivalLive").style.display = "none"; });
  }

  // Poll the shared game object to drive the turn state machine.
  // STRICT SEQUENTIAL: your turn stays until you fire; then we wait for YOUR
  // binding score (the game's Commander Review popup shows meanwhile); only when
  // your score is in does the agent take its turn and fire (visually). Then back
  // to you. Nobody is ever told it's their turn while a molecule is still binding.
  function tick() {
    if (runEnded || raceDecided) return;
    var g = game();
    if (!g || !rival || rival.status !== "active") return;

    if (phase === "human") {
      var fs = g.firesSubmitted || 0;
      if (fs > humanFiresSeen) {
        LOG("human fired — firesSubmitted " + humanFiresSeen + " → " + fs + " (round " + round + "/" + maxTurns + ")");
        TLOG("HUMAN", round, "FIRE", "molecule fired (" + round + "/" + maxTurns + ")");
        humanFiresSeen = fs;
        humanResolvedSeen = g.attackCount || 0;   // baseline — wait for THIS shot to resolve
        humanAppliedSeen = humanApplied;           // error-aware baseline (fires even on a failed score)
        humanBindingLogged = false;                // arm the BINDING stage log for this shot
        lockHuman();
        phase = "human_wait";
        waitStart = Date.now();
        setTurnIndicator("wait", "your molecule is binding — hold fire");
        setStatus("your molecule is binding…");
        // NOTE: the agent's turn runs LIVE after your shot resolves (see runAgentTurn) —
        // no prefetch/overlap — so you can visibly watch it spend its real ~15-20s of
        // LLM+MAMMAL, same as your own molecule.
      }
    } else if (phase === "human_wait") {
      // Keep the game's "Commander Review in progress" popup open the whole wait
      // (coop-only, guarded runtime tweak — the shared solo file is not edited).
      if (g._dgAutoDismiss) { clearTimeout(g._dgAutoDismiss); g._dgAutoDismiss = null; }
      var scored = (g.attackCount || 0) > humanResolvedSeen;     // a SUCCESSFUL score landed (ai_status=done)
      var applied = humanApplied > humanAppliedSeen;             // applyAttackResult ran (hit/miss/error)
      // "Stranded" = the shot's projectile was dropped with NO score and nothing is
      // pending. This is how friendly-fire on a green cell (friendlyFire) and a spore
      // block leave the turn: the projectile is removed inline in the render loop
      // WITHOUT scoring, so attackCount never moves and no ai-result poll is running.
      // Signal (per the Network tab): no ai-result poll in flight AND no molecule
      // still flying/docking AND no score → the shot is gone, hand to the agent.
      var pending = (g.pendingAiCount || 0) > 0;                 // a real binding score is being polled
      var inFlight = !!(g.projectiles && g.projectiles.length);  // a shot is still flying or docking
      // Real binding has begun (ai-result polling running) — log it once per shot.
      if (pending && !humanBindingLogged) {
        humanBindingLogged = true;
        TLOG("HUMAN", round, "BINDING", "real scoring in progress (LLM+MAMMAL, ai-result polling)");
      }
      var stranded = !scored && !applied && !pending && !inFlight && (Date.now() - waitStart) > 1500;
      var failed = (applied && !scored) || stranded;             // resolved without a score (error/dropped)
      var resolved = scored || failed;
      var timedOut = (Date.now() - waitStart) > HUMAN_WAIT_SAFETY_MS;
      if (resolved || timedOut) {
        LOG("human molecule " + (scored ? "RESOLVED (best=" + (g.bestScore || 0).toFixed(3) + ", threshold=" + threshold + ")"
                                          : stranded ? "DROPPED (friendly-fire/spore, no score) — handing to agent"
                                          : failed ? "FAILED to score — handing to agent" : "TIMED OUT") + "");
        var barPct = Math.round(threshold * 100);
        if (scored) {
          var shotPct = Math.round(((lastHumanShot && lastHumanShot.score) || (g.bestScore || 0)) * 100);
          var isCure = (g.bestScore || 0) >= threshold;
          TLOG("HUMAN", round, "RESULT", "CANDIDATE SCORE " + shotPct + "% — " +
               (isCure ? "LEAD THRESHOLD (>= " + barPct + "%) ✅" : "HELD (below " + barPct + "%)"));
          showHumanCard(lastHumanShot);   // your molecule structure + score (mirrors the agent card)
          updateScoreDials();
        } else if (stranded) {
          TLOG("HUMAN", round, "RESULT", "FAILED — shot dropped (friendly-fire / spore), no score ❌");
        } else if (failed) {
          TLOG("HUMAN", round, "RESULT", "FAILED — no score" +
               (lastHumanShot && lastHumanShot.error ? " (" + lastHumanShot.error + ")" : " (LLM error)") + " ❌");
        } else if (timedOut) {
          TLOG("HUMAN", round, "RESULT", "TIMED OUT after " + Math.round(HUMAN_WAIT_SAFETY_MS / 1000) + "s ❌");
        }
        try { if (typeof g._dismissCommanderGuide === "function") g._dismissCommanderGuide(); } catch (e) {}
        // Crossed the cure threshold → the game shows its "Continue or Win" choice.
        // We DON'T force game-over here — we wait for the human's button choice
        // (Take This Win = win the race; Continue Improving = keep racing).
        // Crossing the bar only pauses the race when the game actually raises its
        // Continue-or-Win overlay — that overlay's two buttons are the ONLY exit
        // from human_choice. The game raises it on ITS win flag, which the server
        // computes as (composite >= threshold AND session.status == "active"); the
        // status flips to "won" at the FIRST crossing, so every later shot comes
        // back won=false and no overlay appears. g.bestScore, by contrast, stays
        // above the bar forever. Parking unconditionally therefore deadlocked the
        // player from the second crossing on: no overlay, no buttons, and the fire
        // gate refusing their own turn. Park only when the overlay is on screen.
        if (scored && (g.bestScore || 0) >= threshold && choiceOverlayVisible()) {
          LOG("human crossed threshold → awaiting Take-Win / Continue choice");
          phase = "human_choice";
          setTurnIndicator("you", "lead threshold! — advance it or keep improving");
          setStatus("lead threshold reached — choose on screen");
          watchChoiceOverlay();
          return;
        }
        if (scored && (g.bestScore || 0) >= threshold) {
          LOG("above threshold but no choice overlay (already banked) → play on");
        }
        phase = "agent";
        runAgentTurn();
      }
    }
  }

  // Is the game's Continue-or-Win overlay actually on screen? Parking the turn in
  // human_choice is only safe while it is, because its buttons are the only way out.
  function choiceOverlayVisible() {
    var o = document.getElementById("continueOrWinOverlay");
    if (!o) return false;
    if (o.classList && o.classList.contains("visible")) return true;
    // Defensive: tolerate a build that toggles inline display instead of the class.
    return !!(o.style && o.style.display && o.style.display !== "none");
  }

  // Safety net for the parked turn: if the overlay goes away without either button
  // handing the turn on (dismissed, re-rendered, closed by other game code), resume
  // the race instead of stranding the player in a phase where firing is blocked.
  var choiceWatch = null;
  function watchChoiceOverlay() {
    if (choiceWatch) clearInterval(choiceWatch);
    var started = Date.now();
    choiceWatch = setInterval(function () {
      var done = (phase !== "human_choice") || raceDecided || runEnded;
      if (done) { clearInterval(choiceWatch); choiceWatch = null; return; }
      if (choiceOverlayVisible()) return;            // still deciding
      if (Date.now() - started < 400) return;        // let the overlay settle first
      if (agentBusy || agentTurnPromise) return;     // never double-issue a turn
      clearInterval(choiceWatch); choiceWatch = null;
      LOG("choice overlay closed without a choice → resuming race (agent's turn)");
      phase = "agent";
      lockHuman();
      runAgentTurn();
    }, 250);
  }

  // Human clicked "Continue Improving" after crossing the threshold — keep racing:
  // they used their turn, so it's the agent's turn now.
  function onHumanContinue() {
    if (raceDecided || runEnded || phase !== "human_choice") return;
    LOG("human chose CONTINUE → agent's turn");
    phase = "agent";
    lockHuman();                 // the game just re-opened firing; it's the agent's turn
    runAgentTurn();
  }

  // Issue the agent's one turn: a real LLM+MAMMAL molecule design + score via
  // force_sync /rival/step (~15-20s). Runs LIVE when it's the agent's turn (no
  // overlap/prefetch) so the wait is visible, same as the human's own binding.
  // The promise resolves to a tagged envelope so the reveal step can't throw.
  function startAgentTurnRequest() {
    if (agentTurnPromise || raceDecided || runEnded) return;
    if (!rival || rival.status !== "active") return;
    var t0 = Date.now();
    LOG("agent turn REQUEST (live, agentTurns=" + agentTurns + ") POST /api/v3/rival/" + rival.id + "/step");
    TLOG("AGENT", round, "DESIGN", "designing molecule (real LLM+MAMMAL via /rival/step, ~15-20s)…");
    agentTurnPromise = api("/api/v3/rival/" + rival.id + "/step", { method: "POST", body: JSON.stringify({ max_turns: maxTurns }) })
      .then(function (r) { LOG("agent request DONE in " + ((Date.now() - t0) / 1000).toFixed(1) + "s"); return { ok: true, r: r }; },
            function (e) { LOG("agent request ERROR after " + ((Date.now() - t0) / 1000).toFixed(1) + "s: " + (e && e.message)); return { ok: false, e: e }; });
  }

  // The agent takes exactly one turn, LIVE: it fires the /rival/step request now
  // and the human watches the real ~15-20s of design + binding before the result
  // is revealed. Then it hands the turn back to the human.
  function runAgentTurn() {
    agentBusy = true;
    if (el("rivalLive")) el("rivalLive").classList.remove("idle");
    setTurnIndicator("agent", "designing + binding…");
    showTurn("🤖 " + ((agent.name || "AGENT").toUpperCase()) + "'S TURN — designing…", "agent");
    Sound.agentTurn();
    setStatus((agent.name || "Agent") + " is designing a molecule…");
    var t0 = Date.now();
    startAgentTurnRequest();   // fire the real request now (live)
    showAgentProgress();       // "agent binding in progress" popup + tip during the wait
    LOG("agent turn LIVE (agentTurns=" + agentTurns + ", waiting on real /rival/step)");
    agentTurnPromise.then(function (out) {
      agentTurnPromise = null;
      hideAgentProgress();
      if (raceDecided || runEnded) { agentBusy = false; return; }
      if (!out.ok) return onAgentTurnError(out.e, t0);
      var r = out.r;
      LOG("agent turn DONE in " + ((Date.now() - t0) / 1000).toFixed(1) + "s (live) — status=" + r.status +
          " fired=" + JSON.stringify(r.fired) + " best=" + r.best_score);
      rival = r; renderHud(); agentTurns += 1;
      var agentPct = Math.round(((r.fired && r.fired.score) || 0) * 100);
      var agentBar = Math.round(threshold * 100);

      // Fire first; reveal only when the projectile reports impact. The projectile
      // promise has its own timeout fallback so degraded WebGL cannot strand a turn.
      var impact = Promise.resolve({ reason: "no-projectile" });
      if (r.fired && r.fired.smiles) {
        try { impact = Ship3D.fire(); } catch (e) { impact = Promise.resolve({ reason: "fire-error" }); }
        Sound.fire();
        setTurnIndicator("agent", "missile inbound…");
        showTurn("🤖 " + ((agent.name || "AGENT").toUpperCase()) + " FIRES — impact incoming", "agent");
        TLOG("AGENT", round, "FIRE", "fired " + (r.fired.codename || r.fired.smiles) +
             " (took " + ((Date.now() - t0) / 1000).toFixed(1) + "s live)");
      } else {
        TLOG("AGENT", round, "FIRE", "no molecule produced this turn");
      }

      impact.then(function (impactResult) {
        if (raceDecided || runEnded) { agentBusy = false; return; }
        LOG("agent projectile settled: " + (impactResult && impactResult.reason || "unknown"));
        if (r.fired && r.fired.smiles) { firePulse(r.fired); showAgentCard(r.fired); }
        if (r.status === "won") {
          LOG("AGENT WON @ " + agentPct + "%");
          TLOG("AGENT", round, "RESULT", "SCORED " + agentPct + "% — WON @ >= " + agentBar + "% bar 🏆");
          onRivalWin(agentPct); agentBusy = false; return;
        }
        TLOG("AGENT", round, "RESULT", "CANDIDATE SCORE " + agentPct + "% — " +
             (agentPct >= agentBar ? "LEAD THRESHOLD" : "held below " + agentBar + "%"));
        agentBusy = false;
        if (humanFiresSeen >= maxTurns && agentTurns >= maxTurns) { LOG("both out of turns → finishByScore"); finishByScore(); return; }
        round = Math.min(round + 1, maxTurns);
        phase = "human";
        unlockHuman();
        LOG("handback → YOUR TURN round " + round + " (agent hit " + agentPct + "%, agentTurns=" + agentTurns + ")");
        setTurnIndicator("you", "fire molecule " + round + "/" + maxTurns);
        showTurn("🎯 YOUR TURN — fire molecule " + round + "/" + maxTurns + "  ·  agent hit " + agentPct + "%", "you");
        Sound.yourTurn();
        setStatus("your turn — agent best " + (rival.best_score * 100).toFixed(0) + "%");
      });
    });
  }

  // Agent stumbled. If the run is out of turns, still settle by score; otherwise
  // don't strand the human — give the turn straight back.
  function onAgentTurnError(e, t0) {
    hideAgentProgress();
    LOG("agent turn ERROR after " + ((Date.now() - t0) / 1000).toFixed(1) + "s: " + (e && e.message));
    TLOG("AGENT", round, "RESULT", "FAILED — skipped a shot (" + (e && e.message || "error") + ") ❌");
    agentBusy = false; agentTurns += 1;
    if (humanFiresSeen >= maxTurns && agentTurns >= maxTurns) { finishByScore(); return; }
    round = Math.min(round + 1, maxTurns);
    phase = "human";
    unlockHuman();
    setTurnIndicator("you", "fire molecule " + round + "/" + maxTurns);
    showTurn("🎯 YOUR TURN — the agent skipped a shot", "you");
    setStatus("your turn");
  }

  function stopLoop() {
    runEnded = true;
    phase = "over";
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (handoffTimer) { clearTimeout(handoffTimer); handoffTimer = null; }
    try { Ship3D.remove(); } catch (e) {}
  }

  // Neither racer cured the pathogen within the turn limit → compare best scores.
  function finishByScore() {
    stopLoop();
    setTurnIndicator("over", "turns used up");
    var g = game();
    // Nudge the game into its end screen if it hasn't shown one yet.
    if (g && !g.isGameOver && typeof g._startEndGame === "function") { try { g._startEndGame(); } catch (e) {} }
    var card = el("firesEndCard");
    if (card) injectAgentFinal(card, true);
  }

  // Agent crossed the cure threshold → agent wins, game over immediately.
  function onRivalWin(agentPct) {
    if (raceDecided) return;
    raceDecided = true;
    stopLoop();
    lockHuman();
    setTurnIndicator("over", "agent identified the lead");
    setStatus("lead candidate identified");
    if (el("rivalLive")) el("rivalLive").classList.add("idle");
    var pctTxt = (agentPct != null ? agentPct : Math.round((rival.best_score || 0) * 100)) + "%";
    banner("🤖 " + (agent.name || "Agent") + " identified the top lead at " + pctTxt + " — game over!", "lost");
    var g = game();
    if (g && !g.isGameOver && typeof g._startEndGame === "function") { try { g._startEndGame(); } catch (e) {} }
    setTimeout(function () { var card = el("firesEndCard"); if (card) injectAgentFinal(card, true); }, 400);
  }

  // Human crossed the discovery threshold (continue-or-win / victory screen).
  function onHumanWin() {
    if (raceDecided) return;      // rival already won the race
    LOG("HUMAN WON (bestScore=" + ((game() && game().bestScore) || 0) + ")");
    raceDecided = true;
    stopLoop();
    unlockHuman();
    setTurnIndicator("over", "you identified the lead 🏆");
    Sound.win();
    banner("🏆 You identified the stronger lead — you beat " + (agent.name || "the agent") + "!", "won");
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }

  // Add (or refresh, when update=true) the HUMAN vs AGENT scoreboard on the end
  // screen. Does NOT stop the loop or remove the ship — the agent may still owe a
  // final turn when the game's end overlay first appears; terminal handlers
  // (finishByScore / onRivalWin / game-over) do the teardown and the final update.
  function injectAgentFinal(card, update) {
    if (!card) return;
    var existing = el("agentFinalRow");
    if (existing && !update) return;
    var g = window.pathoHunt3D;
    var humanBest = (g && g.bestScore) ? g.bestScore : 0;
    var agentBest = rival ? rival.best_score : 0;
    var bar = winScore || (g && g.winThreshold) || 0.65;
    var agentWon = rival && rival.status === "won";
    var humanWon = humanBest >= bar;
    var verdict;
    if (agentWon && !humanWon) verdict = "🤖 " + (agent.name || "Agent") + " identified the stronger lead. Rematch?";
    else if (humanWon && !agentWon) verdict = "🏆 You identified the stronger lead — you win!";
    else if (Math.round(humanBest * 100) >= Math.round(agentBest * 100)) verdict = "🏆 You beat " + (agent.name || "the agent") + " on score!";
    else verdict = "🤖 " + (agent.name || "The agent") + " scored higher this run.";
    var html =
      '<div class="afr-title">HUMAN vs AGENT</div>' +
      '<div class="afr-vs">' +
      '<span class="afr-side afr-you"><b>' + Math.round(humanBest * 100) + '%</b><small>YOU</small></span>' +
      '<span class="afr-sep">vs</span>' +
      '<span class="afr-side afr-agent"><b>' + Math.round(agentBest * 100) + '%</b><small>' + esc(agent.emoji || "🤖") + " " + esc(agent.name || "Agent") + '</small></span>' +
      '</div>' +
      '<div class="afr-verdict">' + esc(verdict) + '</div>';
    if (existing) { existing.innerHTML = html; return; }
    var row = document.createElement("div");
    row.id = "agentFinalRow";
    row.className = "agent-final-row";
    row.innerHTML = html;
    card.appendChild(row);
  }

  // ── DOM signals (no coupling to the game class) ───────────────────────────
  function watchVisible(id, onShow) {
    var node = el(id);
    if (!node) return;
    var obs = new MutationObserver(function () {
      // Overlays show via inline style.display OR a `visible` class — watch both.
      var styleVis = node.style.display && node.style.display !== "none";
      var classVis = node.classList && node.classList.contains("visible");
      if (styleVis || classVis) onShow();
    });
    obs.observe(node, { attributes: true, attributeFilter: ["style", "class"] });
  }

  function boot() {
    initHud();
    // Start the race once the mission briefing is dismissed.
    var startBtn = el("storyStartBtn");
    if (startBtn) startBtn.addEventListener("click", function () { Sound.resume(); setTimeout(start, 600); });
    // Fallback: if the story screen is already hidden, start anyway.
    var story = el("storyScreen");
    if (story) {
      var obs = new MutationObserver(function () {
        if (story.style.display === "none") { obs.disconnect(); start(); }
      });
      obs.observe(story, { attributes: true, attributeFilter: ["style"] });
    } else {
      start();
    }
    // Continue-or-Win choice: crossing the cure threshold is NOT an automatic
    // game-over. Respect the human's button choice — "Take This Win" ends the race
    // as a win; "Continue Improving" keeps racing (handled by onHumanContinue).
    var winBtn = el("cowBtnWin");
    if (winBtn) winBtn.addEventListener("click", function () { onHumanWin(); });
    var contBtn = el("cowBtnContinue");
    if (contBtn) contBtn.addEventListener("click", function () { onHumanContinue(); });
    // Show the agent's final result on whichever end screen appears; stop on game over.
    watchVisible("screen-game-over", function () { stopLoop(); try { Ship3D.remove(); } catch (e) {} });
    watchVisible("firesEndOverlay", function () { injectAgentFinal(el("firesEndCard")); });
    watchVisible("screen-victory", function () {
      onHumanWin();
      injectAgentFinal(document.querySelector("#screen-victory .victory-card"));
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

// Battle arena — creates a match and drives it step-by-step, side by side.
// agent_vs_agent: both lanes auto-step. human_vs_agent: lane 0 is you (attack
// button), lane 1 auto-steps. Each step is one real LLM-backed attack.
(function () {
  "use strict";

  var params = new URLSearchParams(location.search);
  var mode = params.get("mode") || "agent_vs_agent";
  var watch = params.get("watch");           // agent id → quick spectator vs a random opponent
  var STEP_DELAY = 900;                        // ms between auto steps (keeps it watchable + rate-limit safe)

  var MATCH = null, autoOn = true, busy = false;
  var ARENA3D = [];

  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s || "").replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }

  function api(url, opts) {
    return fetch(url, Object.assign({ headers: { "Content-Type": "application/json" } }, opts || {}))
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || r.statusText); return d; }); });
  }

  // ── Assay-result popup (mirrors the main game's Commander Review) ──────────
  var _assayTimer = null;
  function showAssayPopup(mol, laneName) {
    if (!mol || !mol.smiles) return;
    var overlay = el("arpOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "arpOverlay";
      overlay.className = "arp-overlay";
      overlay.innerHTML =
        '<div class="arp-card" role="dialog" aria-label="Assay result">' +
        '  <div class="arp-head"><span class="arp-icon">🛡️</span>' +
        '    <div><div class="arp-title">ASSAY COMPLETE</div>' +
        '    <div class="arp-sub" id="arpSub"></div></div>' +
        '    <button class="arp-x" id="arpX" type="button" aria-label="Close">✕</button></div>' +
        '  <div class="arp-stage"><span class="arp-step done">✅ Fired</span><span class="arp-arrow">▸</span>' +
        '    <span class="arp-step done">⚡ Scored</span><span class="arp-arrow">▸</span>' +
        '    <span class="arp-step" id="arpHpStep">💥 HP hit</span></div>' +
        '  <div class="arp-score" id="arpScore"></div>' +
        '  <div class="arp-chips" id="arpChips"></div>' +
        '  <div class="arp-smiles"><span>SMILES</span><code id="arpSmiles"></code></div>' +
        '  <button class="arp-ok" id="arpOk" type="button">✓ GOT IT — KEEP FIRING</button>' +
        '</div>';
      document.body.appendChild(overlay);
      var close = function () { overlay.classList.remove("show"); if (_assayTimer) clearTimeout(_assayTimer); };
      el("arpOk").onclick = close;
      el("arpX").onclick = close;
      overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    }
    var pct = function (v) { return (Number(v || 0) * 100).toFixed(1) + "%"; };
    var beat = mol.discovery_threshold != null && mol.score >= mol.discovery_threshold;
    el("arpSub").textContent = (laneName || "You") + " · " + (mol.codename || "candidate");
    el("arpScore").innerHTML =
      '<div class="arp-score-main"><span class="arp-score-val">' + pct(mol.score) + '</span>' +
      '<span class="arp-score-lbl">drug-likeness</span></div>' +
      '<div class="arp-dmg">−' + (Number(mol.damage || 0)).toFixed(1) + ' boss HP</div>';
    var chips = [];
    chips.push('<span class="arp-chip">QED <b>' + (mol.qed != null ? mol.qed.toFixed(2) : "—") + '</b></span>');
    if (mol.lipinski_pass != null)
      chips.push('<span class="arp-chip ' + (mol.lipinski_pass ? "ok" : "warn") + '">Lipinski <b>' + (mol.lipinski_pass ? "pass" : "fail") + '</b></span>');
    if (mol.logp != null) chips.push('<span class="arp-chip">LogP <b>' + mol.logp + '</b></span>');
    if (mol.mw != null) chips.push('<span class="arp-chip">MW <b>' + mol.mw + '</b></span>');
    if (mol.pkd != null) chips.push('<span class="arp-chip">Binding pKd <b>' + mol.pkd + '</b></span>');
    el("arpChips").innerHTML = chips.join("");
    el("arpSmiles").textContent = mol.smiles;
    var hpStep = el("arpHpStep");
    hpStep.className = "arp-step done";
    el("arpScore").classList.toggle("arp-hit", beat);
    overlay.classList.add("show");
    if (_assayTimer) clearTimeout(_assayTimer);
    _assayTimer = setTimeout(function () { overlay.classList.remove("show"); }, 6000);
  }

  // ── Build the match from URL params ───────────────────────────────────────
  function boot() {
    if (watch) return bootWatch();
    if (!params.get("boss") || !params.get("a")) {
      el("arenaLanes").innerHTML = '<div class="arena-empty">Pick an agent and target from the Agents page to start a match.</div>';
      el("arenaStatus").textContent = "";
      return;
    }
    var body = { mode: mode, target_id: params.get("boss"), difficulty: "junior" };
    if (mode === "human_vs_agent") { body.agent_a = params.get("a"); body.human_name = "You"; }
    else { body.agent_a = params.get("a"); body.agent_b = params.get("b"); }
    startMatch(body);
  }

  // "Watch this agent": pit it against another agent on its first target.
  function bootWatch() {
    api("/api/v3/agents").then(function (d) {
      var agents = d.agents || [];
      var me = agents.filter(function (a) { return a.id === watch; })[0];
      var opp = agents.filter(function (a) { return a.id !== watch; })[0] || me;
      var boss = (me && me.target_pool && me.target_pool[0]) || "influenza_na";
      startMatch({ mode: "agent_vs_agent", target_id: boss, agent_a: watch, agent_b: opp.id, difficulty: "junior" });
    });
  }

  function startMatch(body) {
    el("arenaLanes").innerHTML = '<div class="arena-empty">Setting up the match…</div>';
    api("/api/v3/match", { method: "POST", body: JSON.stringify(body) }).then(function (m) {
      MATCH = m;
      el("arenaTitle").textContent = m.mode === "human_vs_agent" ? "Human + Agent Co-op" : "Agent vs Agent";
      el("arenaBoss").innerHTML = "Target: <b>" + (m.boss_emoji || "") + " " + esc(m.boss_name) + "</b> · 10 turns · highest best score wins";
      renderLanes();
      el("arenaControls").hidden = false;
      if (m.mode === "human_vs_agent") { el("humanInput").hidden = false; }
      el("autoToggle").hidden = false;
      el("rematchBtn").hidden = false;
      if (m.mode === "agent_vs_agent") loop();
      else updateStatus();
    }).catch(function (e) {
      el("arenaLanes").innerHTML = '<div class="arena-empty">Could not start: ' + esc(e.message) + '</div>';
    });
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  function renderLanes() {
    el("arenaLanes").innerHTML = MATCH.lanes.map(function (l, i) {
      return '<div class="lane ' + l.status + '" id="lane' + i + '">' +
        '<div class="lane-head"><span class="lane-emoji">' + (l.emoji || "🤖") + '</span>' +
        '<div><div class="lane-name">' + esc(l.name) + (l.kind === "human" ? " <span class=\"lane-you\">you</span>" : "") + '</div>' +
        '<div class="lane-persona">' + (l.persona ? esc(l.persona) : (l.kind === "human" ? "you" : "")) + '</div></div>' +
        '<span class="lane-turn" id="turn' + i + '">turn ' + l.turn + '/' + (MATCH.turn_limit || 10) + '</span></div>' +
        '<div class="lane-stage" id="stage' + i + '">' +
          '<div class="lane-hud left"><span>Boss HP</span><b id="hpText' + i + '">' + l.hp_pct + '%</b></div>' +
          '<div class="lane-hud right"><span>Best</span><b id="best' + i + '">' + (l.best_score * 100).toFixed(1) + '%</b></div>' +
          '<div class="lane-reticle"></div>' +
          '<div class="lane-loaded" id="loaded' + i + '"><span>Loaded molecule</span><b>auto seed</b></div>' +
        '</div>' +
        '<div class="hpbar"><div id="hp' + i + '" style="width:' + l.hp_pct + '%"></div></div>' +
        '<div class="lane-mol-mini" id="molMini' + i + '"><span class="empty-mini">No molecule fired yet</span></div>' +
        '<div class="smiles-box"><span>SMILES</span><code id="smiles' + i + '">' + esc(l.seed || "auto seed") + '</code></div>' +
        '<div class="lane-thinking" id="think' + i + '"></div>' +
        '<div class="lane-history" id="hist' + i + '"></div>' +
        '<div class="lane-outcome" id="out' + i + '"></div></div>';
    }).join("");
    ARENA3D = MATCH.lanes.map(function (_, i) { return initLaneScene(i); });
  }

  function updateLane(i) {
    var l = MATCH.lanes[i];
    var laneEl = el("lane" + i);
    laneEl.className = "lane " + l.status;
    el("hp" + i).style.width = l.hp_pct + "%";
    el("hpText" + i).textContent = l.hp_pct + "%";
    el("turn" + i).textContent = "turn " + l.turn + "/" + (MATCH.turn_limit || 10);
    el("best" + i).textContent = "best " + (l.best_score * 100).toFixed(1) + "%";
    var last = l.molecules[l.molecules.length - 1];
    if (last) {
      el("smiles" + i).textContent = (last.smiles || "").slice(0, 44);
      el("loaded" + i).querySelector("b").textContent = (last.score * 100).toFixed(1) + "%";
      drawMolMini(i, last.smiles);
      pulseLaneScene(i, last.score || 0);
    }
    el("hist" + i).innerHTML = l.molecules.slice(-8).map(function (m) {
      return '<span class="h ' + (m.won ? "best" : "") + '">' + (m.score * 100).toFixed(0) + '%</span>';
    }).join("");
    if (l.status === "won") { el("out" + i).textContent = "Winner"; el("out" + i).className = "lane-outcome won"; }
    else if (l.status === "lost") { el("out" + i).textContent = "Lower best score"; el("out" + i).className = "lane-outcome lost"; }
    else { el("out" + i).textContent = ""; el("out" + i).className = "lane-outcome"; }
  }

  function drawMolMini(i, smiles) {
    var box = el("molMini" + i);
    if (!box || !smiles) return;
    box.innerHTML = '<img src="/api/v2/mol/svg?smiles=' + encodeURIComponent(smiles) + '" alt="2D molecule" ' +
      'onerror="this.closest(\'.lane-mol-mini\').textContent=' + "'Invalid structure'" + '">';
  }

  function initLaneScene(i) {
    var host = el("stage" + i);
    if (!host || typeof THREE === "undefined") return null;
    var scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x050b18, 18, 48);
    var camera = new THREE.PerspectiveCamera(62, host.clientWidth / host.clientHeight, 0.1, 100);
    camera.position.set(0, 2.4, 17);
    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.prepend(renderer.domElement);

    scene.add(new THREE.AmbientLight(0x9ddcff, 0.28));
    var light = new THREE.PointLight(0x67e8f9, 1.5, 70);
    light.position.set(0, 9, 12);
    scene.add(light);

    var boss = new THREE.Group();
    boss.add(new THREE.Mesh(
      new THREE.TorusKnotGeometry(1.8, 0.48, 120, 14),
      new THREE.MeshPhongMaterial({ color: 0xf59e0b, emissive: 0x3a1800, flatShading: true })
    ));
    for (var s = 0; s < 8; s++) {
      var spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 1.1, 6),
        new THREE.MeshPhongMaterial({ color: 0xfbbf24, emissive: 0x2a1200 })
      );
      var a = (Math.PI * 2 * s) / 8;
      spike.position.set(Math.cos(a) * 2.1, Math.sin(a) * 1.1, 0);
      spike.rotation.z = -a + Math.PI / 2;
      boss.add(spike);
    }
    boss.position.set(0, 3.4, 0);
    scene.add(boss);

    var ship = new THREE.Group();
    ship.add(new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 2.6, 4),
      new THREE.MeshPhongMaterial({ color: 0x67e8f9, emissive: 0x073344, flatShading: true })
    ));
    ship.children[0].rotation.x = Math.PI;
    var wingMat = new THREE.MeshPhongMaterial({ color: 0x38bdf8, emissive: 0x041b2f, flatShading: true });
    var left = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.2, 4), wingMat);
    left.position.set(-1.2, -0.45, 0); left.rotation.z = Math.PI / 2;
    var right = left.clone(); right.position.x = 1.2; right.rotation.z = -Math.PI / 2;
    ship.add(left); ship.add(right);
    ship.position.set(0, -4.4, 0);
    scene.add(ship);

    var stars = new THREE.Group();
    for (var p = 0; p < 28; p++) {
      var star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.05 + Math.random() * 0.08),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.45 })
      );
      star.position.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, -8 - Math.random() * 20);
      stars.add(star);
    }
    scene.add(stars);

    var state = { scene: scene, camera: camera, renderer: renderer, boss: boss, ship: ship, shot: null, hit: 0 };
    function animate() {
      if (!state.renderer) return;
      requestAnimationFrame(animate);
      var t = Date.now() * 0.001;
      boss.rotation.x += 0.008;
      boss.rotation.y += 0.013;
      boss.position.x = Math.sin(t + i) * 0.8;
      ship.position.x = Math.sin(t * 1.4 + i) * 1.1;
      stars.rotation.y += 0.0008;
      if (state.shot) {
        state.shot.position.y += 0.34;
        if (state.shot.position.y > 3.2) {
          scene.remove(state.shot);
          state.shot = null;
          state.hit = 12;
        }
      }
      if (state.hit > 0) {
        boss.scale.setScalar(1 + state.hit * 0.012);
        state.hit -= 1;
      } else {
        boss.scale.setScalar(1);
      }
      renderer.render(scene, camera);
    }
    animate();
    return state;
  }

  function pulseLaneScene(i, score) {
    var state = ARENA3D[i];
    if (!state || typeof THREE === "undefined") return;
    if (state.shot) state.scene.remove(state.shot);
    var color = score >= 0.8 ? 0x34d399 : score >= 0.65 ? 0x67e8f9 : 0xf59e0b;
    state.shot = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 1),
      new THREE.MeshPhongMaterial({ color: color, emissive: color, transparent: true, opacity: 0.9 })
    );
    state.shot.position.set(state.ship.position.x, -3.3, 0);
    state.scene.add(state.shot);
  }

  function think(i, on) { el("think" + i).textContent = on ? "🧪 generating molecule…" : ""; }

  // ── Step loop ─────────────────────────────────────────────────────────────
  function activeAgentLanes() {
    var out = [];
    if (!MATCH) return out;
    var limit = MATCH.turn_limit || 10;
    if (MATCH.mode === "human_vs_agent") {
      var human = MATCH.lanes[0];
      MATCH.lanes.forEach(function (l, i) {
        if (l.kind === "agent" && l.status === "active" && l.turn < human.turn && l.turn < limit) out.push(i);
      });
      return out;
    }
    MATCH.lanes.forEach(function (l, i) { if (l.kind === "agent" && l.status === "active" && l.turn < limit) out.push(i); });
    return out;
  }

  function stepLane(i, smiles) {
    if (!MATCH || busy) return Promise.resolve();
    busy = true; think(i, true);
    return api("/api/v3/match/" + MATCH.id + "/step", { method: "POST", body: JSON.stringify({ lane: i, smiles: smiles }) })
      .then(function (m) {
        MATCH = m; think(i, false); updateLane(0); updateLane(1); updateStatus(); busy = false;
        // Show an assay-result popup for the human's own fire (like the main game's
        // Commander Review). Skip it in agent-vs-agent spectator mode (too fast).
        if (MATCH.mode === "human_vs_agent" && i === 0) {
          var lane = MATCH.lanes[0];
          var mol = lane && lane.molecules[lane.molecules.length - 1];
          if (mol) showAssayPopup(mol, lane.name);
        }
        if (MATCH.mode === "human_vs_agent" && i === 0 && autoOn) setTimeout(loop, STEP_DELAY);
      })
      .catch(function (e) { think(i, false); el("arenaStatus").textContent = "⚠ " + e.message; busy = false; });
  }

  function loop() {
    if (!MATCH || !autoOn) return;
    var lanes = activeAgentLanes();
    if (!lanes.length || MATCH.status === "done") { updateStatus(); return; }
    // step the agent lane that has taken the fewest turns (keeps them roughly in sync)
    lanes.sort(function (a, b) { return MATCH.lanes[a].turn - MATCH.lanes[b].turn; });
    stepLane(lanes[0]).then(function () { setTimeout(loop, STEP_DELAY); });
  }

  function updateStatus() {
    if (!MATCH) return;
    if (MATCH.status === "done") {
      var winners = MATCH.winner_names || MATCH.lanes.filter(function (l) { return l.status === "won"; }).map(function (l) { return l.name; });
      el("arenaStatus").textContent = winners.length ? ("🏆 " + winners.join(" & ") + " win by best score") : "Match over";
      el("autoToggle").hidden = true;
    } else if (MATCH.mode === "human_vs_agent") {
      var human = MATCH.lanes[0], agent = MATCH.lanes[1], limit = MATCH.turn_limit || 10;
      if (human.turn >= limit && agent.turn >= limit) el("arenaStatus").textContent = "scoring…";
      else if (agent.turn < human.turn) el("arenaStatus").textContent = "agent turn…";
      else el("arenaStatus").textContent = "your turn — enter a SMILES or use auto";
    } else {
      el("arenaStatus").textContent = "auto match in progress…";
    }
  }

  // ── Controls ──────────────────────────────────────────────────────────────
  var autoBtn = el("autoToggle");
  if (autoBtn) autoBtn.onclick = function () {
    autoOn = !autoOn;
    autoBtn.textContent = autoOn ? "⏸ Pause auto-play" : "▶ Resume auto-play";
    if (autoOn) loop();
  };
  function submitHumanTurn(useAuto) {
    if (!MATCH || !MATCH.lanes || MATCH.lanes[0].status !== "active") return;
    var input = el("humanSmiles");
    var smiles = useAuto ? "" : input.value.trim();
    if (useAuto) input.value = "";
    el("arenaStatus").textContent = smiles ? "your turn submitted…" : "auto-generating your molecule…";
    stepLane(0, smiles);
  }

  var humanBtn = el("humanAttackBtn");
  if (humanBtn) humanBtn.onclick = function () { submitHumanTurn(false); };
  var humanAutoBtn = el("humanAutoBtn");
  if (humanAutoBtn) humanAutoBtn.onclick = function () { submitHumanTurn(true); };

  boot();
})();

// Public Agents page — stats, roster, molecule gallery, arena launcher.
(function () {
  "use strict";
  var PERSONA_EMOJI = { refiner: "🔬", explorer: "🧭", aggressor: "⚔️", generalist: "🎯" };
  var AGENTS = [];

  function esc(s) { return String(s || "").replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }
  function el(id) { return document.getElementById(id); }

  function loadStats() {
    fetch("/api/v3/agents/stats").then(function (r) { return r.json(); }).then(function (s) {
      el("stAgents").textContent = s.total_agents;
      el("stRunning").textContent = s.running_now;
      el("stMolecules").textContent = s.total_molecules;
      el("stDrugs").textContent = s.total_drugs;
    }).catch(function () {});
  }

  function loadRoster() {
    fetch("/api/v3/agents").then(function (r) { return r.json(); }).then(function (d) {
      AGENTS = d.agents || [];
      renderRoster();
      fillArenaSelects();
    });
  }

  function renderRoster() {
    var root = el("agpRoster");
    if (!AGENTS.length) { root.innerHTML = '<div class="agp-empty">No agents yet. An admin can create them in the Agent Console.</div>'; return; }
    root.innerHTML = AGENTS.map(function (a) {
      var rep = a.reputation || {};
      return '<div class="agp-card">' +
        '<div class="agp-card-head"><span class="agp-emoji">' + (a.avatar_emoji || "🤖") + '</span>' +
        '<div><div class="agp-name">' + esc(a.name) + '</div>' +
        '<div class="agp-persona">' + (PERSONA_EMOJI[a.persona] || "") + " " + a.persona + '</div></div>' +
        '<span class="agp-rank">' + (rep.rank_title || "Intern") + '</span></div>' +
        '<div class="agp-card-stats">' +
        '<span><span class="agp-dot ' + (a.online ? "online" : "") + '"></span>' + (a.online ? "hunting now" : "idle") + '</span>' +
        '<span title="High-score candidate hits">🧪 <b>' + (rep.drugs_discovered || 0) + '</b></span>' +
        '<span>★ <b>' + (rep.reputation_score || 0) + '</b></span></div>' +
        '<div class="agp-card-actions">' +
        '<button class="agp-btn primary agp-play" data-id="' + a.id + '">Play with agent</button>' +
        '<button class="agp-btn agp-progress" data-id="' + a.id + '" data-name="' + esc(a.name) + '">Progress</button>' +
        '</div>' +
        '</div>';
    }).join("");
    root.querySelectorAll(".agp-play").forEach(function (b) {
      b.onclick = function () { launchHumanVsAgent(b.dataset.id); };
    });
    root.querySelectorAll(".agp-progress").forEach(function (b) {
      b.onclick = function () { openProgress(b.dataset.id, b.dataset.name); };
    });
  }

  function fillArenaSelects() {
    var opts = AGENTS.map(function (a) { return '<option value="' + a.id + '">' + (a.avatar_emoji || "🤖") + " " + esc(a.name) + '</option>'; }).join("");
    el("arenaAgentA").innerHTML = opts;
    el("arenaAgentB").innerHTML = opts;
    if (AGENTS.length > 1) el("arenaAgentB").selectedIndex = 1;
  }

  function loadBosses() {
    fetch("/api/v3/game/bosses").then(function (r) { return r.json(); }).then(function (bosses) {
      el("arenaBoss").innerHTML = bosses.map(function (b) {
        return '<option value="' + b.target_id + '">' + (b.boss_emoji || "🦠") + " " + esc(b.name || b.target_id) + '</option>';
      }).join("");
    });
  }

  function selectedBoss() {
    var boss = el("arenaBoss");
    if (boss && boss.value) return boss.value;
    return "";
  }

  function launchHumanVsAgent(agentId) {
    var boss = selectedBoss();
    if (!boss) {
      alert("Pick a target first.");
      return;
    }
    var p = new URLSearchParams({ mode: "human_vs_agent", boss: boss, a: agentId });
    location.href = "/agents/arena?" + p.toString();
  }

  function loadGallery() {
    fetch("/api/v3/agents/molecules?limit=48").then(function (r) { return r.json(); }).then(function (d) {
      var mols = d.molecules || [];
      var root = el("agpGallery");
      el("galleryHint").textContent = mols.length ? (mols.length + " shown, newest first") : "";
      if (!mols.length) { root.innerHTML = '<div class="agp-empty">No agent molecules yet — start a battle or let agents run.</div>'; return; }
      root.innerHTML = mols.map(function (m, i) {
        var svgUrl = "/api/v2/mol/svg?smiles=" + encodeURIComponent(m.smiles || "");
        return '<div class="agp-mol"><div class="agp-mol-img">' +
          '<img src="' + svgUrl + '" alt="2D molecule structure" loading="lazy" onerror="this.closest(\'.agp-mol-img\').classList.add(\'bad\');this.remove();">' +
          '<span>' + esc((m.smiles || "").slice(0, 34)) + '</span></div>' +
          '<div class="ms"><span class="sc">' + (m.composite_score * 100).toFixed(0) + '%</span>' +
          (m.won ? '<span class="badge-won">🧪 hit candidate</span>' : '<span>' + esc(m.target_name) + '</span>') + '</div>' +
          '<div class="mm">' + esc((m.smiles || "").slice(0, 40)) + '</div>' +
          '<div class="mm" style="color:#93a4bf">by ' + esc(m.agent_name) + '</div></div>';
      }).join("");
    });
  }

  function drawMolecules(mols) {
    if (typeof SmilesDrawer === "undefined") return;
    var drawer = new SmilesDrawer.Drawer({ width: 200, height: 120, padding: 6 });
    mols.forEach(function (m, i) {
      if (!m.smiles) return;
      try {
        SmilesDrawer.parse(m.smiles, function (tree) {
          drawer.draw(tree, "mol" + i, "light", false);
        }, function () {});
      } catch (e) {}
    });
  }

  function openProgress(id, name) {
    el("pmTitle").textContent = name + " — recent activity";
    el("pmBody").innerHTML = "Loading…";
    el("progressModal").hidden = false;
    fetch("/api/v3/agents/" + id).then(function (r) { return r.json(); }).then(function (a) {
      var runs = (a.recent_runs || []);
      var body = '<p style="color:#93a4bf;margin:0 0 12px">Rank <b style="color:#a78bfa">' + ((a.reputation || {}).rank_title || "Intern") +
        '</b> · ' + ((a.reputation || {}).drugs_discovered || 0) + ' high-score candidates · ' + ((a.reputation || {}).games_played || 0) + ' games</p>';
      body += runs.length ? runs.map(function (r) {
        return '<div class="pm-run"><span>' + (r.target_id || "—") + ' · <span style="color:' +
          (r.status === "won" ? "#34d399" : "#93a4bf") + '">' + r.status + (r.discovered ? " 🧪" : "") + '</span></span>' +
          '<span>' + (r.best_score ? (r.best_score * 100).toFixed(1) + "%" : "—") + '</span></div>';
      }).join("") : '<div class="agp-empty">No runs yet.</div>';
      body += '<div style="margin-top:16px"><a class="agp-btn primary" href="/agents/arena?watch=' + id + '">▶ Watch ' + esc(name) + ' battle live</a></div>';
      el("pmBody").innerHTML = body;
    });
  }
  el("pmClose").onclick = function () { el("progressModal").hidden = true; };
  el("progressModal").addEventListener("click", function (e) { if (e.target === el("progressModal")) el("progressModal").hidden = true; });

  // Arena launchers → go to the arena page with params
  el("btnAgentVsAgent").onclick = function () {
    var p = new URLSearchParams({ mode: "agent_vs_agent", boss: el("arenaBoss").value, a: el("arenaAgentA").value, b: el("arenaAgentB").value });
    if (el("arenaAgentA").value === el("arenaAgentB").value) { alert("Pick two different agents."); return; }
    location.href = "/agents/arena?" + p.toString();
  };
  el("btnHumanVsAgent").onclick = function () {
    var p = new URLSearchParams({ mode: "human_vs_agent", boss: el("arenaBoss").value, a: el("arenaAgentA").value });
    location.href = "/agents/arena?" + p.toString();
  };

  loadStats(); loadRoster(); loadBosses(); loadGallery();
  setInterval(loadStats, 15000);
})();

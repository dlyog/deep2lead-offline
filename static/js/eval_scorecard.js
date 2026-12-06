/* Scientific Scorecard — renders the multi-objective candidate evaluation for
   the most recent confirmed attack. Self-contained: reads the attack payload
   (attack.to_dict()) and paints into #evalScorecard. Guarded everywhere so it
   is a no-op when the container or data is absent (solo + coop share it).

   Educational research visualization. Never asserts safety/efficacy. */
(function () {
  "use strict";

  var STATUS = {
    pass:        { label: "Pass",        cls: "pass" },
    warning:     { label: "Caution",     cls: "warning" },
    fail:        { label: "Fail",        cls: "fail" },
    unavailable: { label: "No model",    cls: "unavailable" },
    simulated:   { label: "Simulated",   cls: "simulated" }
  };

  var DISCLAIMER =
    "These are early-stage computational predictions from software models — some " +
    "measured, several simulated, several unavailable. They do not establish safety, " +
    "efficacy, manufacturability, or clinical benefit. Laboratory and clinical " +
    "validation are required before any real-world use.";

  var _chart = null;
  var _open = false;          // remembers the user's expand/collapse choice
  var _detailOpen = false;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function normalize(attack) {
    if (!attack) return null;
    var lead = attack.lead_score;
    var evals = attack.evaluations || [];
    var cats = attack.eval_categories || attack.categories || [];
    if (lead == null && !evals.length) return null;   // pre-eval / legacy row
    return {
      lead: lead,
      smiles: attack.smiles || "",
      pkd: (attack.pkd != null ? attack.pkd : null),
      profile: attack.lead_profile || "balanced",
      confidence: attack.overall_confidence,
      gate: attack.gate || null,
      gatePassed: attack.gate_passed,
      pareto: attack.pareto_optimal,
      evaluations: evals,
      categories: cats,
      strengths: attack.strengths || [],
      weaknesses: attack.weaknesses || []
    };
  }

  function badge(status) {
    var s = STATUS[status] || STATUS.unavailable;
    return '<span class="eval-badge eval-badge--' + s.cls + '">' + s.label + "</span>";
  }

  function countBy(evals, status) {
    return evals.filter(function (e) { return e.status === status; }).length;
  }

  // ── rendering ──────────────────────────────────────────────────────────
  function render(el, m) {
    var simulated = countBy(m.evaluations, "simulated");
    var unavailable = countBy(m.evaluations, "unavailable");
    var gateOk = m.gatePassed !== false;
    var leadTxt = (m.lead == null) ? "—" : m.lead;

    el.className = "eval-scorecard" + (_open ? " is-open" : "");
    el.innerHTML =
      '<button class="eval-sc-head" type="button" aria-expanded="' + _open + '">' +
        '<span class="eval-sc-caret">▶</span>' +
        '<span class="eval-sc-title">Scientific Scorecard' +
          "<small>Multi-objective candidate evaluation</small></span>" +
        '<span class="eval-sc-headbadges">' +
          (m.pareto ? '<span class="eval-badge eval-badge--pareto">★ Pareto-optimal</span>' : "") +
          '<span class="eval-badge eval-badge--' + (gateOk ? "pass\">✓ Safety gates" : "fail\">✕ Gate failed") + "</span>" +
        "</span>" +
        '<span class="eval-sc-lead"><b>' + leadTxt + '</b><span>/100 Lead</span></span>' +
      "</button>" +
      '<div class="eval-sc-body">' +
        summaryChips(m, simulated, unavailable) +
        '<div class="eval-sc-grid">' +
          '<div class="eval-sc-radar-wrap"><canvas id="evalScRadar" height="240"></canvas></div>' +
          '<div class="eval-sc-cats">' + categoryBars(m.categories) + "</div>" +
        "</div>" +
        gateBlock(m.gate, gateOk) +
        highlightBlock(m) +
        '<div class="eval-sc-patient" id="evalScPatient"></div>' +
        '<div class="ql-panel" id="evalScQuantum"></div>' +
        '<div class="eval-sc-detail">' +
          '<button class="eval-sc-toggle-detail" type="button">' +
            (_detailOpen ? "Hide" : "Show") + " all " + m.evaluations.length + " evaluations</button>" +
          '<div class="eval-sc-detail-body" style="display:' + (_detailOpen ? "block" : "none") + '">' +
            detailTable(m.evaluations) +
          "</div>" +
        "</div>" +
        '<div class="eval-sc-disclaimer">' + esc(DISCLAIMER) + "</div>" +
      "</div>";

    // interactions
    el.querySelector(".eval-sc-head").addEventListener("click", function () {
      _open = !_open;
      el.classList.toggle("is-open", _open);
      el.querySelector(".eval-sc-head").setAttribute("aria-expanded", _open);
      if (_open) drawRadar(m.categories);
    });
    var dt = el.querySelector(".eval-sc-toggle-detail");
    if (dt) dt.addEventListener("click", function () {
      _detailOpen = !_detailOpen;
      var body = el.querySelector(".eval-sc-detail-body");
      body.style.display = _detailOpen ? "block" : "none";
      dt.textContent = (_detailOpen ? "Hide" : "Show") + " all " + m.evaluations.length + " evaluations";
    });

    if (_open) drawRadar(m.categories);
    loadPatient(el, m.smiles);
    if (window.QuantumLab && m.smiles) {
      window.QuantumLab.mount(el.querySelector("#evalScQuantum"), {
        smiles: m.smiles, pkd: m.pkd, targetId: window.GAME_BOSS_TARGET_ID || ""
      });
    }
  }

  // ── simulated patient compatibility heatmap (Phase 4, feature-gated) ─────
  function loadPatient(el, smiles) {
    var host = el.querySelector("#evalScPatient");
    if (!host || !smiles) return;
    fetch("/api/v3/eval/patient-compatibility?smiles=" + encodeURIComponent(smiles))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.enabled || !d.profiles) { host.innerHTML = ""; return; }
        host.innerHTML = renderPatient(d);
      })
      .catch(function () { host.innerHTML = ""; });
  }

  function renderPatient(d) {
    var cells = d.profiles.map(function (p) {
      var cls = "eval-pt-cell eval-pt--" + (p.rating || "unavailable");
      var val = (p.normalized_score == null) ? "n/a" : Math.round(p.normalized_score);
      var tip = p.considerations && p.considerations.length
        ? p.name + " — considered: " + p.considerations.join("; ")
        : p.name + " — " + (p.description || "");
      return '<div class="' + cls + '" title="' + esc(tip) + '">' +
        '<span class="eval-pt-emoji">' + esc(p.emoji || "") + "</span>" +
        '<span class="eval-pt-name">' + esc(p.name) + "</span>" +
        '<span class="eval-pt-val">' + val + "</span>" +
      "</div>";
    }).join("");
    return '<div class="eval-sc-patient-wrap">' +
      '<h5 class="eval-pt-title">Simulated patient compatibility <span>experimental</span></h5>' +
      '<div class="eval-pt-grid">' + cells + "</div>" +
      '<div class="eval-sc-disclaimer">' + esc(d.disclaimer || "") + "</div>" +
    "</div>";
  }

  function summaryChips(m, simulated, unavailable) {
    var conf = (m.confidence == null) ? "—" : Math.round(m.confidence * 100) + "%";
    return '<div class="eval-sc-summary">' +
      chip("Profile", esc(m.profile)) +
      chip("Overall confidence", conf) +
      chip("Simulated", simulated + " values") +
      chip("Unavailable", unavailable + " values") +
    "</div>";
  }
  function chip(k, v) { return '<span class="eval-sc-chip">' + esc(k) + " <b>" + v + "</b></span>"; }

  function categoryBars(cats) {
    if (!cats || !cats.length) return '<div class="eval-sc-chip">No category data.</div>';
    return cats.filter(function (c) { return (c.weight || 0) > 0; }).map(function (c) {
      var na = !c.available || c.score == null;
      var pct = na ? 0 : Math.max(0, Math.min(100, c.score));
      return '<div class="eval-sc-cat' + (na ? " eval-sc-cat--na" : "") + '">' +
        '<span class="eval-sc-cat-label">' + esc(c.label || c.category) +
          " <i>" + Math.round((c.weight || 0) * 100) + "%</i></span>" +
        '<span class="eval-sc-track"><span class="eval-sc-fill" style="width:' + pct + '%"></span></span>' +
        '<span class="eval-sc-cat-val">' + (na ? "n/a" : Math.round(pct)) + "</span>" +
      "</div>";
    }).join("");
  }

  function gateBlock(gate, ok) {
    if (!gate || !gate.checks) return "";
    if (ok) return "";
    var fails = (gate.checks || []).filter(function (c) { return !c.passed; });
    return '<div class="eval-sc-disclaimer" style="border-left-color:rgba(255,62,62,.6);background:rgba(255,62,62,.08)">' +
      "<b>Hard safety gate failed — this candidate would be rejected:</b> " +
      esc(fails.map(function (c) { return c.detail; }).join(" ")) + "</div>";
  }

  function highlightBlock(m) {
    if (!m.strengths.length && !m.weaknesses.length) return "";
    var out = '<div class="eval-sc-summary" style="margin-top:12px">';
    m.strengths.forEach(function (s) { out += chip("Strength", esc(s)); });
    m.weaknesses.forEach(function (w) { out += chip("Watch", esc(w)); });
    return out + "</div>";
  }

  function detailTable(evals) {
    var groups = {};
    evals.forEach(function (e) { (groups[e.category] = groups[e.category] || []).push(e); });
    return Object.keys(groups).map(function (cat) {
      var rows = groups[cat].map(function (e) {
        var val = (e.raw_value == null) ? "—" : e.raw_value + (e.unit ? " " + e.unit : "");
        var src = e.source_model ? " · " + esc(e.source_model) : "";
        return '<div class="eval-sc-row">' +
          '<span class="eval-sc-row-name">' + esc(e.display_name) +
            "<small>" + esc(e.explanation || "") + "</small></span>" +
          '<span class="eval-sc-row-val">' + esc(val) + src + "</span>" +
          "<span>" + badge(e.status) + "</span>" +
        "</div>";
      }).join("");
      return '<div class="eval-sc-catgroup"><h5>' + esc(cat) + "</h5>" + rows + "</div>";
    }).join("");
  }

  function drawRadar(cats) {
    if (typeof window.Chart === "undefined") return;
    var canvas = document.getElementById("evalScRadar");
    if (!canvas) return;
    var use = (cats || []).filter(function (c) { return (c.weight || 0) > 0; });
    var labels = use.map(function (c) { return (c.label || c.category).split(" ")[0]; });
    var data = use.map(function (c) { return (c.available && c.score != null) ? c.score : 0; });
    if (_chart) { _chart.destroy(); _chart = null; }
    _chart = new window.Chart(canvas.getContext("2d"), {
      type: "radar",
      data: { labels: labels, datasets: [{
        label: "Candidate", data: data,
        backgroundColor: "rgba(0,242,255,0.16)", borderColor: "#00f2ff",
        pointBackgroundColor: "#00f2ff", borderWidth: 2, pointRadius: 3
      }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { r: {
          min: 0, max: 100,
          angleLines: { color: "rgba(255,255,255,0.08)" },
          grid: { color: "rgba(255,255,255,0.08)" },
          pointLabels: { color: "#a9bccd", font: { size: 10 } },
          ticks: { display: false, stepSize: 25 }
        } }
      }
    });
  }

  // ── public API ─────────────────────────────────────────────────────────
  window.EvalScorecard = {
    update: function (attack) {
      var el = document.getElementById("evalScorecard");
      if (!el) return;
      var m = normalize(attack);
      if (!m) { el.style.display = "none"; return; }
      el.style.display = "";
      render(el, m);
    },
    reset: function () {
      var el = document.getElementById("evalScorecard");
      if (el) { el.style.display = "none"; el.innerHTML = ""; }
      if (_chart) { _chart.destroy(); _chart = null; }
    }
  };
})();

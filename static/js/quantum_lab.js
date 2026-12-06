/* Quantum Interaction Lab — educational mock UI.
   A student-facing toggle + panel that visualizes a SIMULATED VQE-style binding
   workflow. No quantum chemistry runs anywhere; every value is a teaching prop
   and is never mixed into the Lead Score. Self-gates on the /api/v3/eval/quantum
   endpoint (returns enabled:false when the feature flag is off). */
(function () {
  "use strict";

  var KEY = "gc_quantum_enabled";
  var _chart = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function isOn() { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } }
  function setOn(v) { try { localStorage.setItem(KEY, v ? "1" : "0"); } catch (e) {} }

  // host = container element; ctx = { smiles, pkd, targetId }
  function mount(host, ctx) {
    if (!host || !ctx || !ctx.smiles) return;
    host._qctx = ctx;
    renderShell(host);
  }

  function renderShell(host) {
    var on = isOn();
    host.innerHTML =
      '<div class="ql-head">' +
        '<span class="ql-atom">⚛</span>' +
        '<div class="ql-head-txt"><b>Quantum Binding Experiment</b>' +
          "<small>Experimental · simulated · not in the Lead Score</small></div>" +
        '<label class="ql-toggle"><input type="checkbox" ' + (on ? "checked" : "") + '>' +
          "<span class=\"ql-slider\"></span></label>" +
      "</div>" +
      '<div class="ql-body"></div>';
    var cb = host.querySelector(".ql-toggle input");
    cb.addEventListener("change", function () {
      setOn(cb.checked);
      loadBody(host);
    });
    loadBody(host);
  }

  function loadBody(host) {
    var body = host.querySelector(".ql-body");
    if (!isOn()) {
      body.innerHTML =
        '<p class="ql-teaser">Turn this on to run a <b>simulated</b> quantum electronic-structure ' +
        'experiment on your molecule and see why quantum computers could one day sharpen ' +
        'binding-affinity estimates. <a href="/game/quantum-lab" target="_blank">Learn how it works →</a></p>';
      if (_chart) { _chart.destroy(); _chart = null; }
      return;
    }
    body.innerHTML = '<p class="ql-teaser">Preparing simulated quantum experiment…</p>';
    var ctx = host._qctx;
    var url = "/api/v3/eval/quantum?smiles=" + encodeURIComponent(ctx.smiles) +
      (ctx.pkd != null ? "&pkd=" + encodeURIComponent(ctx.pkd) : "") +
      (ctx.targetId ? "&target_id=" + encodeURIComponent(ctx.targetId) : "");
    fetch(url).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.enabled) { host.style.display = "none"; return; }
        if (d.status === "unavailable") { body.innerHTML = '<p class="ql-teaser">' + esc((d.error && d.error.userMessage) || "Quantum simulation unavailable.") + "</p>"; return; }
        renderResult(body, d);
        awardBadge();
      })
      .catch(function () { body.innerHTML = '<p class="ql-teaser">Quantum simulation unavailable.</p>'; });
  }

  function renderResult(body, d) {
    var ps = d.problemSummary, en = d.energies, cmp = d.comparators, q = d.quality;
    body.innerHTML =
      '<div class="ql-banner">🧪 ' + esc(d.banner) + " — no quantum computer was used</div>" +
      // four DISTINCT quantities, side by side
      '<div class="ql-compare">' +
        compareCell("AI prediction", "MAMMAL ML", cmp.aiPredictedPkd != null ? cmp.aiPredictedPkd + " pKd" : "n/a", "ai") +
        compareCell("Docking", "geometric fit", cmp.dockingScore != null ? cmp.dockingScore : "Not available", "dock") +
        compareCell("Quantum estimate", "electronic energy", en.interactionEnergyKcalMol + " kcal/mol", "quantum") +
        compareCell("Experimental", "lab measured", "Not available", "exp") +
      "</div>" +
      '<p class="ql-note">These are <b>four different quantities</b> and are never interchangeable. ' +
        "The quantum value is an electronic <i>interaction energy</i> — not a binding free energy, not pKd.</p>" +
      // quantum region resource summary
      '<div class="ql-region">' +
        '<h5>Quantum region (reduced active space)</h5>' +
        '<div class="ql-chips">' +
          chip("Active electrons", ps.activeElectrons) + chip("Active orbitals", ps.activeOrbitals) +
          chip("Qubits required", ps.qubitCount) + chip("Circuit depth", ps.circuitDepth) +
          chip("Hamiltonian terms", ps.hamiltonianTermCount) + chip("Mapping", ps.fermionMapping) +
          chip("Ansatz", ps.ansatz) + chip("Basis set", ps.basisSet) +
        "</div></div>" +
      // convergence chart
      '<div class="ql-conv"><h5>Simulated VQE convergence</h5>' +
        '<canvas id="qlConvChart" height="180"></canvas>' +
        '<div class="ql-conv-foot">Final energy <b>' + en.complexEnergyHartree + " Ha</b>" +
          " · exact reference " + d.referenceComparison.exactEnergyHartree + " Ha · Δ " +
          d.referenceComparison.absoluteErrorHartree + " Ha</div></div>" +
      // why quantum
      '<div class="ql-why"><h5>Why would a quantum computer help?</h5><p>' + esc(d.whyQuantum) + "</p></div>" +
      // approximations + warnings
      approxBlock(q) +
      '<div class="ql-disc">' + esc(d.disclaimer) + "</div>" +
      '<p class="ql-learn"><a href="/game/quantum-lab" target="_blank">Open the Quantum Learning Lab (guide + quiz) →</a></p>';
    drawConvergence(d.convergence, d.referenceComparison.exactEnergyHartree);
  }

  function compareCell(title, sub, val, kind) {
    return '<div class="ql-cell ql-cell--' + kind + '"><span class="ql-cell-t">' + esc(title) +
      "</span><span class=\"ql-cell-v\">" + esc(val) + "</span><span class=\"ql-cell-s\">" + esc(sub) + "</span></div>";
  }
  function chip(k, v) { return '<span class="ql-chip">' + esc(k) + " <b>" + esc(v) + "</b></span>"; }

  function approxBlock(q) {
    var appr = (q.approximations || []).map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("");
    var warn = (q.warnings || []).map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("");
    return '<div class="ql-approx"><div><h5>Approximations</h5><ul>' + appr + "</ul></div>" +
      '<div><h5>Warnings</h5><ul>' + warn + "</ul></div></div>" +
      '<p class="ql-applic">Applicability: <b>' + esc(q.applicability) + "</b> · confidence " +
      Math.round((q.confidence || 0) * 100) + "% · excluded from the Lead Score.</p>";
  }

  function drawConvergence(history, exact) {
    if (typeof window.Chart === "undefined") return;
    var canvas = document.getElementById("qlConvChart");
    if (!canvas) return;
    if (_chart) { _chart.destroy(); _chart = null; }
    var labels = history.map(function (h) { return h.iteration; });
    var data = history.map(function (h) { return h.energyHartree; });
    var exactLine = history.map(function () { return exact; });
    _chart = new window.Chart(canvas.getContext("2d"), {
      type: "line",
      data: { labels: labels, datasets: [
        { label: "VQE energy", data: data, borderColor: "#b085e0",
          backgroundColor: "rgba(176,133,224,0.12)", borderWidth: 2, tension: 0.25,
          pointRadius: 2, fill: true },
        { label: "Exact reference", data: exactLine, borderColor: "#00f2ff",
          borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false }
      ] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#a9bccd", font: { size: 10 }, boxWidth: 12 } } },
        scales: {
          x: { title: { display: true, text: "iteration", color: "#7f97ad", font: { size: 10 } },
               ticks: { color: "#7f97ad", font: { size: 9 } }, grid: { color: "rgba(255,255,255,0.05)" } },
          y: { title: { display: true, text: "energy (Hartree)", color: "#7f97ad", font: { size: 10 } },
               ticks: { color: "#7f97ad", font: { size: 9 } }, grid: { color: "rgba(255,255,255,0.06)" } }
        }
      }
    });
  }

  function awardBadge() {
    try {
      if (localStorage.getItem("gc_quantum_badge") === "1") return;
      localStorage.setItem("gc_quantum_badge", "1");
      if (window.pathoHunt3D && typeof window.pathoHunt3D.log === "function") {
        window.pathoHunt3D.log("⚛ Quantum Explorer badge earned — you ran a simulated quantum experiment!", "#b085e0");
      }
    } catch (e) {}
  }

  window.QuantumLab = { mount: mount, isEnabled: isOn };
})();

// Molecule Lab Tuning — player-adjustable hyperparameters with teaching tooltips.
// Exposes window.MoleculeTuning:
//   .get()               -> {noise, temperature, n_molecules} sent with each attack
//   .trackResult(better) -> feed is_new_best; nudges the player to experiment when stuck
// Defaults are the "system-recommended" values; students learn by changing them.
(function () {
  var DEFAULTS = { noise: 0.20, temperature: 0.90, n_molecules: 5 };
  var state = Object.assign({}, DEFAULTS);
  var noImprove = 0;
  var nudged = false;

  var PARAMS = [
    {
      key: "noise", label: "Diversity", min: 0.05, max: 0.90, step: 0.05,
      fmt: function (v) { return Math.round(v * 100) + "%"; },
      help: "How far each new molecule may drift from your current best. " +
            "LOW = safe, small tweaks that refine a good lead. HIGH = bold, different " +
            "structures that explore new chemistry. Raise it when your score is stuck — " +
            "small tweaks can't escape a dead-end scaffold.",
    },
    {
      key: "temperature", label: "Creativity", min: 0.30, max: 1.50, step: 0.05,
      fmt: function (v) { return v.toFixed(2); },
      help: "How adventurous the AI is when designing. LOW = predictable, similar ideas " +
            "(good once you're close). HIGH = surprising, varied ideas that can jump to a " +
            "better region — but it's more hit-or-miss, so scores swing more.",
    },
    {
      key: "n_molecules", label: "Batch size", min: 3, max: 12, step: 1,
      fmt: function (v) { return String(v); },
      help: "How many candidate molecules the AI designs each shot. MORE = a wider search " +
            "and better odds of a strong binder, but takes a little longer. Only the " +
            "best-binding candidate (by MAMMAL) is fired.",
    },
  ];

  function el(id) { return document.getElementById(id); }

  function build() {
    var host = document.getElementById("gameViewport") || document.body;
    if (document.getElementById("mtPanel")) return;

    var wrap = document.createElement("div");
    wrap.id = "mtWrap"; wrap.className = "mt-wrap";
    var rows = PARAMS.map(function (p) {
      return (
        '<div class="mt-row">' +
          '<div class="mt-row-head">' +
            '<span class="mt-name">' + p.label +
              '<button class="mt-help" data-key="' + p.key + '" aria-label="What is ' + p.label + '?">?</button>' +
            '</span>' +
            '<span class="mt-val" id="mtVal-' + p.key + '"></span>' +
          '</div>' +
          '<input type="range" class="mt-slider" id="mtSlider-' + p.key + '" ' +
            'min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' + state[p.key] + '">' +
          '<div class="mt-tip" id="mtTip-' + p.key + '">' + p.help + '</div>' +
        '</div>'
      );
    }).join("");

    wrap.innerHTML =
      '<button class="mt-toggle" id="mtToggle" title="Molecule tuning">⚙ <span>Tune</span></button>' +
      '<div class="mt-panel" id="mtPanel">' +
        '<div class="mt-title">🧪 Molecule Lab Tuning' +
          '<button class="mt-close" id="mtClose" aria-label="Close">×</button></div>' +
        '<div class="mt-sub">Recommended defaults are set. Stuck at the same score? ' +
          'Experiment — raise Diversity or Creativity to explore new molecules.</div>' +
        rows +
        '<button class="mt-predict" id="mtPredict">🔮 Predict best settings (AI)</button>' +
        '<div class="mt-reason" id="mtReason"></div>' +
        '<button class="mt-reset" id="mtReset">↺ Reset to recommended</button>' +
      '</div>';
    host.appendChild(wrap);

    PARAMS.forEach(function (p) {
      var s = el("mtSlider-" + p.key), out = el("mtVal-" + p.key);
      out.textContent = p.fmt(state[p.key]);
      s.addEventListener("input", function () {
        var v = p.key === "n_molecules" ? parseInt(s.value, 10) : parseFloat(s.value);
        state[p.key] = v;
        out.textContent = p.fmt(v);
      });
    });
    // Tooltips (hover + tap toggle for mobile)
    wrap.querySelectorAll(".mt-help").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var tip = el("mtTip-" + b.getAttribute("data-key"));
        if (tip) tip.classList.toggle("show");
      });
    });
    el("mtToggle").addEventListener("click", function () { wrap.classList.toggle("open"); nudged = false; wrap.classList.remove("nudge"); });
    el("mtClose").addEventListener("click", function () { wrap.classList.remove("open"); });
    el("mtReset").addEventListener("click", function () {
      state = Object.assign({}, DEFAULTS);
      PARAMS.forEach(function (p) {
        el("mtSlider-" + p.key).value = state[p.key];
        el("mtVal-" + p.key).textContent = p.fmt(state[p.key]);
      });
    });

    // 🔮 Ask the advisor LLM for the best next parameters, given the search state.
    el("mtPredict").addEventListener("click", function () {
      var btn = el("mtPredict"), reason = el("mtReason");
      btn.disabled = true; btn.textContent = "🔮 Thinking…"; reason.textContent = "";
      var g = window.pathoHunt3D || {};
      var recent = (g.attackLog || []).slice(-5).map(function (a) { return Math.round((a.composite || 0) * 1000) / 1000; });
      fetch("/api/v3/game/hyperparams/predict", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          best_score: Math.round((g.bestScore || 0) * 1000) / 1000,
          stalled: noImprove,
          recent_scores: recent,
          current: window.MoleculeTuning.get(),
        }),
      }).then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (rec) {
          PARAMS.forEach(function (p) {
            if (rec[p.key] != null) {
              state[p.key] = rec[p.key];
              el("mtSlider-" + p.key).value = rec[p.key];
              el("mtVal-" + p.key).textContent = p.fmt(rec[p.key]);
            }
          });
          reason.textContent = "🔮 " + (rec.reason || "Applied AI-suggested settings.");
          nudged = false; wrap.classList.remove("nudge");
        })
        .catch(function () { reason.textContent = "AI advisor unavailable — tune manually."; })
        .then(function () { btn.disabled = false; btn.textContent = "🔮 Predict best settings (AI)"; });
    });
  }

  window.MoleculeTuning = {
    get: function () { return { noise: state.noise, temperature: state.temperature, n_molecules: state.n_molecules }; },
    trackResult: function (isNewBest) {
      if (isNewBest) { noImprove = 0; nudged = false; return; }
      noImprove += 1;
      if (noImprove >= 3 && !nudged) {
        nudged = true;
        var wrap = document.getElementById("mtWrap");
        if (wrap) {
          wrap.classList.add("nudge");
          var t = document.getElementById("mtToggle");
          if (t) t.setAttribute("title", "Stuck? Try raising Diversity or Creativity to explore.");
        }
      }
    },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();

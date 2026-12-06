// "Meet the Agents" roster overlay for the selector menu.
// Self-contained: hooks a menu button + overlay, no coupling with the arcade
// state machine in game_selector_3d.js. The chosen agent (its best molecule for
// the boss) is used later as the battle teammate seed.
(function () {
  "use strict";

  var SELECT_KEY = "gc_selected_agent";
  var PERSONA_EMOJI = { refiner: "🔬", explorer: "🧭", aggressor: "⚔️", generalist: "🎯" };

  var overlay = document.getElementById("agentsOverlay");
  var openBtn = document.getElementById("menuMeetAgents");
  var chip = document.getElementById("agentsOnlineChip");
  if (!overlay || !openBtn) return;

  var grid = overlay.querySelector("#apGrid");
  var closeBtn = overlay.querySelector("#apClose");
  var clearBtn = overlay.querySelector("#apClear");

  function esc(s) { return String(s || "").replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }

  function selectedId() { return localStorage.getItem(SELECT_KEY) || ""; }

  function render(agents) {
    if (!agents.length) {
      grid.innerHTML = '<div class="ap-empty">No agents are playing yet. An admin can create them in the Agent Console.</div>';
      return;
    }
    var sel = selectedId();
    grid.innerHTML = agents.map(function (a) {
      var rep = a.reputation || {};
      return '<div class="ap-card ' + (a.id === sel ? "selected" : "") + '" data-id="' + a.id + '" data-name="' + esc(a.name) + '">' +
        '<div class="ap-card-head"><span class="ap-emoji">' + (a.avatar_emoji || "🤖") + '</span>' +
        '<div><div class="ap-name">' + esc(a.name) + '</div>' +
        '<div class="ap-persona">' + (PERSONA_EMOJI[a.persona] || "") + " " + a.persona + '</div></div>' +
        '<span class="ap-rank">' + (rep.rank_title || "Intern") + '</span></div>' +
        '<div class="ap-stats">' +
        '<span><span class="ap-dot ' + (a.online ? "online" : "") + '"></span>' + (a.online ? "hunting now" : "idle") + '</span>' +
        '<span>🧪 <b>' + (rep.drugs_discovered || 0) + '</b> hits</span>' +
        '<span>★ <b>' + (rep.reputation_score || 0) + '</b></span></div></div>';
    }).join("");

    grid.querySelectorAll(".ap-card").forEach(function (card) {
      card.onclick = function () {
        var id = card.dataset.id;
        if (selectedId() === id) { localStorage.removeItem(SELECT_KEY); }
        else {
          localStorage.setItem(SELECT_KEY, id);
          localStorage.setItem(SELECT_KEY + "_name", card.dataset.name);
        }
        render(agents);
      };
    });
  }

  function load() {
    grid.innerHTML = '<div class="ap-empty">Loading agents…</div>';
    fetch("/api/v3/agents").then(function (r) { return r.json(); })
      .then(function (d) { render(d.agents || []); })
      .catch(function () { grid.innerHTML = '<div class="ap-empty">Could not load agents.</div>'; });
  }

  function open() { overlay.classList.add("open"); load(); }
  function close() { overlay.classList.remove("open"); }

  openBtn.addEventListener("click", open);
  closeBtn.addEventListener("click", close);
  clearBtn.addEventListener("click", function () {
    localStorage.removeItem(SELECT_KEY);
    localStorage.removeItem(SELECT_KEY + "_name");
    load();
  });
  overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });

  // Live "agents online" chip on the menu + panel header.
  var apOnline = overlay.querySelector("#apOnline");
  function refreshOnline() {
    fetch("/api/v3/agents/online").then(function (r) { return r.json(); })
      .then(function (d) {
        var txt = d.online > 0 ? (d.online + " agent" + (d.online === 1 ? "" : "s") + " hunting") : "";
        if (chip) chip.textContent = txt;
        if (apOnline) apOnline.textContent = d.online + " online";
      })
      .catch(function () {});
  }
  refreshOnline();
  setInterval(refreshOnline, 20000);
})();

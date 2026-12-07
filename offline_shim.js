/**
 * Offline shim — lets the real Deep2Lead 3D battle run with no server.
 *
 * The game's own JavaScript is untouched. This replaces window.fetch and
 * answers the handful of API calls a battle makes, drawing from a bundled
 * pool of molecules the pipeline already generated and scored. Anything it
 * does not recognise falls through to the network, so a hosted copy keeps
 * working normally.
 *
 * HONESTY
 * -------
 * Every molecule and pKd here is real output from Deep2Lead v2 — a fine-tuned
 * generator and the IBM MAMMAL binding model. They are *replayed*, not
 * generated live. The shim marks every response `simulated: true`, rewrites
 * the page's "ONLINE VERIFIED" badge to a permanent "OFFLINE BUILD" marker,
 * and puts the full disclaimer one click away behind it -- presenting a
 * replay as live inference would breach the lab's own Principle VII. pKd is
 * a model estimate, never a measured Ki or IC50.
 *
 * Deliberately NOT reusing offline_game_engine.js, which invents molecules by
 * string surgery and estimates properties from regex character counts.
 */
(function () {
  "use strict";

  var OFFLINE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M18.4 15.3A4 4 0 0 0 17 8h-1.3A7 7 0 0 0 7 5.5"/><path d="M4.5 9.5A4.5 4.5 0 0 0 6 18h10"/></svg>';

  const POOL_URL = "data/pool.json";
  const realFetch = window.fetch.bind(window);

  let POOL = null;
  const sessions = new Map();     // id -> run state
  let poolReady = null;

  function loadPool() {
    if (!poolReady) {
      poolReady = realFetch(POOL_URL)
        .then((r) => r.json())
        .then((p) => { POOL = p; return p; });
    }
    return poolReady;
  }

  // ------------------------------------------------------------- drawing ---
  // Shapes a run as optimisation rather than noise. A uniform draw spikes on
  // the first turn and then flatlines, which reads as broken.
  const DEFAULT_POLICY = { pImprove: 0.62, pSideways: 0.26, reach: 0.09, widen: 0 };

  function inBand(list, lo, hi) {
    return list.filter((m) => m.c >= lo && m.c <= hi);
  }

  // `policy` lets an agent vary how it searches the same corpus: a cautious
  // optimiser takes small reliable steps, an explorer swings wider and misses
  // more often. Same molecules, same scores -- only the search differs.
  function draw(targetId, incumbent, played, policy) {
    const pol = Object.assign({}, DEFAULT_POLICY, policy || {});
    const all = (POOL.pools || {})[targetId] || [];
    const pool = all.filter((m) => !played.has(m.s));
    if (!pool.length) return null;
    const roll = Math.random();
    let band;
    if (roll < pol.pImprove) {
      if (pol.widen) {
        // Widen the reach a step at a time instead of falling back to "anything
        // better", which lets a searcher leap to the top of the corpus on turn
        // two. Agents use this so a match is a climb worth watching. The human
        // keeps the original fallback: a 10-fire run needs it to stay winnable
        // (measured: 78% of runs clear the bar with it, 37% without).
        band = [];
        for (let r = pol.reach, k = 0; k < pol.widen && !band.length; k++, r *= 2) {
          band = inBand(pool, incumbent + 0.001, incumbent + r);
        }
        if (!band.length) {
          band = inBand(pool, Math.max(0, incumbent - 0.04), incumbent + 0.001);
        }
      } else {
        band = inBand(pool, incumbent + 0.001, incumbent + pol.reach);
        if (!band.length) band = inBand(pool, incumbent + 0.001, 1);
      }
    } else if (roll < pol.pImprove + pol.pSideways) {
      band = inBand(pool, Math.max(0, incumbent - 0.04), incumbent + 0.001);
    } else {
      band = inBand(pool, 0, Math.max(0, incumbent - 0.02));
    }
    if (!band.length) band = pool;
    return band[Math.floor(Math.random() * band.length)];
  }

  const uuid = () =>
    "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });

  const targetMeta = (id) =>
    (POOL.targets || []).find((t) => t.id === id) || null;

  function json(body, status) {
    return new Response(JSON.stringify(body), {
      status: status || 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  // -------------------------------------------------------------- session ---
  function startSession(targetId) {
    const t = targetMeta(targetId);
    if (!t) return json({ error: `no offline pool for '${targetId}'` }, 404);
    const id = uuid();
    sessions.set(id, {
      id, targetId, attacks: 0, best: 0, bestSmiles: null,
      played: new Set(), threshold: t.win_threshold, status: "active",
      hp: 100,
    });
    return json({
      session: sessionDict(sessions.get(id)),
      boss: bossDict(t),
      simulated: true,
    });
  }

  function sessionDict(s) {
    return {
      id: s.id, target_id: s.targetId, mode: "sim_demo", difficulty: "junior",
      status: s.status, attacks_count: s.attacks, best_score: s.best,
      win_threshold: s.threshold, boss_current_hp: s.hp,
      boss_initial_hp: 100, phase: 0, simulated: true,
    };
  }

  function bossDict(t) {
    return {
      id: t.id, target_id: t.id, name: t.name, common_name: t.name,
      game_name: t.game_name || t.name, disease: t.disease || "",
      uniprot_id: t.uniprot_id || "", plain_english: t.plain_english || "",
      amino_acid_seq: t.amino_acid_seq || "",
      starter_smiles: t.starter_smiles || "",
      known_drug_score: t.known_drug_score,
      win_threshold: t.win_threshold, max_attacks: 999,
    };
  }

  function attack(sessionId) {
    const s = sessions.get(sessionId);
    if (!s) return json({ error: "unknown session" }, 404);
    if (s.status !== "active") return json({ error: "session is not active" }, 400);

    const mol = draw(s.targetId, s.best, s.played);
    if (!mol) return json({ error: "offline pool exhausted" }, 409);
    s.played.add(mol.s);
    s.attacks += 1;

    const composite = mol.c;
    const isBest = composite > s.best;
    if (isBest) { s.best = composite; s.bestSmiles = mol.s; }
    // Damage tracks improvement, so the boss bar still responds to progress.
    const damage = Math.max(2, Math.round(composite * 26));
    s.hp = Math.max(0, s.hp - damage);
    const won = s.best >= s.threshold;
    if (won) s.status = "won";

    const props = {
      composite_score: composite, pkd: mol.p, qed: mol.q,
      sas: mol.sas ?? null, logp: mol.logp ?? null, mw: mol.mw ?? null,
      lipinski_pass: mol.lip ?? null, simulated: true,
    };
    // The rival layer listens for this instead of reaching into the game.
    try {
      document.dispatchEvent(new CustomEvent("d2l:attack", {
        detail: {
          targetId: s.targetId, smiles: mol.s, composite, pkd: mol.p, qed: mol.q,
          attackNumber: s.attacks, isBest, best: s.best,
          threshold: s.threshold, won,
        },
      }));
    } catch (e) { /* never let a listener break the turn */ }

    return json({
      session: sessionDict(s),
      attack: {
        id: uuid(), smiles: mol.s, composite_score: composite, pkd: mol.p,
        qed: mol.q, attack_number: s.attacks, is_best: isBest,
        ai_status: "done", simulated: true,
      },
      best_smiles: mol.s, best_props: props, all_candidates: [mol.s],
      damage, new_hp: s.hp, won, lost: false, is_new_best: isBest,
      ai_status: "done", simulated: true,
      mol_name: "D2L-" + String(s.attacks).padStart(4, "0"),
      latency_ms: 0,
    });
  }

  // ------------------------------------------------- molecule depiction ---
  // The live site renders structures server-side with RDKit. Offline there is
  // no RDKit, so SmilesDrawer (already vendored and already used elsewhere in
  // this game) draws them in the browser instead.
  function moleculeSvg(smiles) {
    const w = 320, h = 180;
    try {
      if (window.SmiDrawer && typeof window.SmiDrawer.apply === "function") {
        const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        el.setAttribute("width", w); el.setAttribute("height", h);
        new window.SmiDrawer({ width: w, height: h }).draw(smiles, el, "light");
        return new Response(new XMLSerializer().serializeToString(el),
          { headers: { "Content-Type": "image/svg+xml" } });
      }
    } catch (e) { /* fall through to the placeholder */ }
    const safe = String(smiles || "").slice(0, 44)
      .replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));
    return new Response(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
         <rect width="100%" height="100%" fill="#fff"/>
         <text x="50%" y="48%" text-anchor="middle" font-family="monospace"
               font-size="10" fill="#333">${safe}</text>
         <text x="50%" y="64%" text-anchor="middle" font-family="sans-serif"
               font-size="9" fill="#888">structure view unavailable offline</text>
       </svg>`, { headers: { "Content-Type": "image/svg+xml" } });
  }

  // ----------------------------------------------------------- the shim ---
  const START = /\/api\/v3\/game\/session\/start$/;
  const ATTACK = /\/api\/v3\/game\/session\/([^/]+)\/attack$/;
  const AI_RESULT = /\/api\/v3\/game\/attack\/([^/]+)\/ai-result$/;
  const MOL_SVG = /\/api\/v[23]\/mol(ecule)?\/svg/;
  const VALIDATE = /\/api\/v3\/game\/validate$/;
  const LEADERBOARD = /\/api\/v3\/game\/leaderboard/;
  const TTS = /\/api\/v3\/game\/tts/;

  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input
      : (input && input.url) || String(input);
    let path;
    try { path = new URL(url, location.href).pathname; } catch (e) { path = url; }

    if (!/\/api\//.test(path)) return realFetch(input, init);
    await loadPool();

    if (START.test(path)) {
      let body = {};
      try { body = JSON.parse((init && init.body) || "{}"); } catch (e) {}
      return startSession(body.target_id || window.D2L_OFFLINE_TARGET
                          || window.GAME_BOSS_ID);
    }
    const a = path.match(ATTACK);
    if (a) return attack(a[1]);

    // Scoring is synchronous offline, so a poll can only mean "already done".
    if (AI_RESULT.test(path)) return json({ ai_status: "done", simulated: true });

    if (MOL_SVG.test(path)) {
      const q = new URL(url, location.href).searchParams;
      return moleculeSvg(q.get("smiles") || "");
    }
    if (VALIDATE.test(path)) return json({ valid: true, simulated: true });
    // Leaderboards are a server-side, cross-player concept. Offline there are
    // no other players, and inventing entries would be a lie.
    if (LEADERBOARD.test(path)) return json({ entries: [], offline: true });
    if (TTS.test(path)) return json({ audio: null, offline: true }, 204);

    return json({ error: "offline build: endpoint unavailable", path }, 501);
  };

  // ------------------------------------------------------ the disclaimer ---
  // Nobody should be able to mistake a replay for live inference, least of all
  // at a conference -- but a permanent bar across the bottom of a 3D game is
  // the wrong way to say it. The marker stays visible at all times in the
  // header ("OFFLINE BUILD"); the detail sits one click away behind it.
  var HF = "https://huggingface.co/";
  var DISCLAIMER_HTML =
    '<div class="d2ld-back" data-d2ld-close></div>' +
    '<div class="d2ld-box" role="dialog" aria-modal="true" aria-labelledby="d2ldTitle">' +
      '<button class="d2ld-x" data-d2ld-close aria-label="Close">\u00d7</button>' +
      '<div class="d2ld-tag">OFFLINE BUILD</div>' +
      '<h2 id="d2ldTitle">What you are looking at</h2>' +

      '<p class="d2ld-lede">This is a <em>learning tool</em>, not drug discovery. ' +
        'Nothing is being discovered while you play. You are exploring a fixed ' +
        'set of molecules that a pipeline produced earlier, so you can see how ' +
        'lead optimisation behaves &mdash; the dead ends, the rare jumps, the ' +
        'gap between a good score and a real drug.</p>' +

      '<h3>Where these molecules came from</h3>' +
      '<p class="d2ld-step"><b>1 &middot; Generated.</b> A Deep2Lead agent runs on ' +
        'our own servers on a regular schedule and asks our fine-tuned model for ' +
        'new candidates &mdash; ' +
        '<a href="' + HF + 'dlyog/gemma-cure" target="_blank" rel="noopener">' +
        'dlyog/gemma-cure</a>, published openly on Hugging&nbsp;Face.</p>' +
      '<p class="d2ld-step"><b>2 &middot; Scored.</b> Each candidate is run through ' +
        'public hosted models: ' +
        '<a href="' + HF + 'ibm-research/biomed.omics.bl.sm.ma-ted-458m" ' +
        'target="_blank" rel="noopener">IBM MAMMAL</a> for predicted binding, with ' +
        '<a href="' + HF + 'google/cellgemma-e4b" target="_blank" rel="noopener">' +
        'Google CellGemma</a> being brought in for predicted cell response. ' +
        'RDKit supplies drug-likeness and synthetic accessibility.</p>' +
      '<p class="d2ld-step"><b>3 &middot; Filtered, then shipped to you.</b> Only ' +
        'molecules against well-studied, safe teaching targets are bundled into ' +
        'this app. That filtering is deliberate, and it is why this build cannot ' +
        'design something new on demand.</p>' +

      '<h3>The honest caveats</h3>' +
      '<dl>' +
        '<dt>Replay, not live inference.</dt>' +
        '<dd>No model runs in this app at all. Every score you see was computed ' +
          'ahead of time and bundled. That is what lets it work with no network ' +
          'and no GPU.</dd>' +
        '<dt>pKd is an estimate.</dt>' +
        '<dd>A model prediction, never a measured Ki or IC50.</dd>' +
        '<dt>Clearing the bar is not a discovery.</dt>' +
        '<dd>It means you found a molecule already in the bundle whose ' +
          '<em>predicted</em> score beats the known drug. Nothing here has been ' +
          'measured in a laboratory, and a predicted binder stays a hypothesis ' +
          'until a wet lab says otherwise.</dd>' +
        '<dt>The agents are search policies.</dt>' +
        '<dd>In the agent modes both sides search the same fixed bundle. They ' +
          'differ in how they search it, not in the model behind them. There is ' +
          'no model behind them.</dd>' +
        '<dt>Educational use only.</dt>' +
        '<dd>Scores are not medical advice, clinical validation, safety evidence, ' +
          'manufacturing evidence, or a replacement for laboratory research. All ' +
          'third-party trademarks belong to their owners; no affiliation or ' +
          'endorsement is implied.</dd>' +
      '</dl>' +

      '<h3>This app improves over time</h3>' +
      '<p class="d2ld-step">As the server agent finds better molecules, we publish ' +
        'refreshed datasets to the public repository. To pick them up, pull the ' +
        'repo and rebuild &mdash; your copy then plays against a better corpus. ' +
        'The app itself never phones home to get them.</p>' +

      '<p class="d2ld-foot">Real-time generative design is available under ' +
        'contract, not in this build. &middot; ' +
        '<a href="https://www.dlyog.com/responsible-ai" target="_blank" rel="noopener">' +
        'DLYog AI constitution</a></p>' +
      '<button class="d2ld-ok" data-d2ld-close>Got it</button>' +
    '</div>';

  var DISCLAIMER_CSS =
    '#d2lDisclaimer[hidden]{display:none}' +
    '#d2lDisclaimer{position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:20px}' +
    '#d2lDisclaimer .d2ld-back{position:absolute;inset:0;background:rgba(4,8,15,.78);backdrop-filter:blur(3px)}' +
    '#d2lDisclaimer .d2ld-box{position:relative;max-width:560px;max-height:84vh;overflow-y:auto;' +
      'background:#111a2b;border:1px solid #22304d;border-radius:16px;padding:24px 26px;color:#e8eefc;' +
      'font:14px/1.6 ui-sans-serif,-apple-system,"Segoe UI",Roboto,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.6)}' +
    '#d2lDisclaimer .d2ld-x{position:absolute;top:12px;right:14px;width:28px;height:28px;border-radius:8px;' +
      'border:1px solid #22304d;background:transparent;color:#e8eefc;font-size:17px;line-height:1;cursor:pointer}' +
    '#d2lDisclaimer .d2ld-tag{font-size:10.5px;font-weight:700;letter-spacing:.11em;color:#f6ad55}' +
    '#d2lDisclaimer h2{margin:7px 0 12px;font-size:19px;line-height:1.3}' +
    '#d2lDisclaimer h3{margin:20px 0 8px;font-size:12px;letter-spacing:.07em;' +
      'text-transform:uppercase;color:#8fa3c4;font-weight:700}' +
    '#d2lDisclaimer .d2ld-lede{margin:0 0 4px;color:#cdd9ee;font-size:13.5px}' +
    '#d2lDisclaimer .d2ld-lede em{color:#f6ad55;font-style:normal;font-weight:650}' +
    '#d2lDisclaimer .d2ld-step{margin:0 0 9px;color:#aebdd6;font-size:13px}' +
    '#d2lDisclaimer .d2ld-step b{color:#e8eefc;font-weight:650}' +
    '#d2lDisclaimer dt{font-weight:650;color:#f6ad55;margin-top:13px}' +
    '#d2lDisclaimer dd{margin:2px 0 0;color:#aebdd6;font-size:13.5px}' +
    '#d2lDisclaimer dd em{color:#fff;font-style:normal;font-weight:600}' +
    '#d2lDisclaimer .d2ld-foot{margin:18px 0 0;padding-top:13px;border-top:1px solid #22304d;' +
      'color:#8fa3c4;font-size:12.5px}' +
    '#d2lDisclaimer a{color:#58a6ff}' +
    '#d2lDisclaimer .d2ld-ok{margin-top:16px;width:100%;padding:10px;border:0;border-radius:9px;' +
      'background:#58a6ff;color:#04101f;font:650 14px/1 inherit;cursor:pointer}' +
    '.d2l-info-btn{margin-left:7px;width:23px;height:23px;border-radius:50%;vertical-align:middle;' +
      'border:1px solid rgba(246,173,85,.55);background:transparent;color:#f6ad55;' +
      'font:700 12px/1 ui-sans-serif,system-ui,sans-serif;cursor:pointer}' +
    '.d2l-info-btn:hover{background:rgba(246,173,85,.16)}';

  function buildDisclaimer() {
    var st = document.createElement("style");
    st.textContent = DISCLAIMER_CSS;
    document.head.appendChild(st);

    var box = document.createElement("div");
    box.id = "d2lDisclaimer";
    box.hidden = true;
    box.innerHTML = DISCLAIMER_HTML;
    box.addEventListener("click", function (e) {
      if (e.target.hasAttribute && e.target.hasAttribute("data-d2ld-close")) close();
    });
    document.body.appendChild(box);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !box.hidden) close();
    });
    function open() { box.hidden = false; }
    function close() { box.hidden = true; }
    window.D2LDisclaimer = { open: open, close: close };
  }

  // Put the opener next to the offline marker in the page header.
  function addInfoButton() {
    // tour.js builds the header cluster (offline mark, Tour, (i)). Only fall
    // back to the inline button if that file is absent.
    if (document.getElementById("d2lCtl")) return;
    var badge = document.getElementById("gameModeBadge");
    if (!badge || document.getElementById("d2lInfoBtn")) return;
    var b = document.createElement("button");
    b.id = "d2lInfoBtn";
    b.className = "d2l-info-btn";
    b.type = "button";
    b.title = "What this build is, and what the numbers mean";
    b.setAttribute("aria-label", "Offline build disclaimer");
    b.textContent = "i";
    b.addEventListener("click", function () { window.D2LDisclaimer.open(); });
    badge.parentNode.insertBefore(b, badge.nextSibling);
  }

  document.addEventListener("DOMContentLoaded", function () {
    buildDisclaimer();
    addInfoButton();

    // The live page claims "ONLINE VERIFIED" because it really did reach the
    // server. In an offline build that claim is false, so correct it rather
    // than leave a misleading badge on screen. The game writes these elements
    // after load and rewrites them as play proceeds, so a single pass at
    // DOMContentLoaded misses them -- watch the document instead.
    function correctOnlineClaims() {
      document.querySelectorAll("*").forEach(function (el) {
        if (el.children.length === 0 &&
            /ONLINE\s*VERIFIED/i.test(el.textContent || "")) {
          // An icon, not the words: spelled out, the marker was wide enough
          // to push the (i) button onto a second line and to sit under the
          // game's fixed fullscreen button. The words live in the tooltip.
          el.innerHTML = OFFLINE_ICON;
          el.title = "Offline build \u2014 no server, no LLM, no live model call";
          el.style.filter = "grayscale(1)";
        }
        if (el.children.length === 0 && /^ONLINE LAB$/i.test((el.textContent || "").trim())) {
          el.textContent = "REPLAY LAB";
        }
      });
      addInfoButton();
    }
    correctOnlineClaims();
    new MutationObserver(correctOnlineClaims)
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  // Shared with agent_modes.js so the agents play the same corpus by the same
  // rules as the human, rather than carrying a second copy of either.
  window.D2LOffline = {
    ready: loadPool,
    pool: function () { return POOL; },
    targets: function () { return (POOL && POOL.targets) || []; },
    target: targetMeta,
    draw: draw,
    svg: moleculeSvg,
    builtTarget: window.D2L_OFFLINE_TARGET || null,
  };

  console.log("[D2L] offline shim active — no server, no LLM, no MAMMAL call");
})();

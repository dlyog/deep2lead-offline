/*
 * Keeping the offline build from getting stuck on an old version.
 *
 * This bundle is handed out at a conference and installed as a PWA, so some
 * people will already have an older build cached on the same origin -- most
 * likely http://localhost:8778, which the README has always used. Left alone,
 * a cache-first worker serves that old build forever and "pull the new
 * container" does nothing, because the container was never the problem.
 *
 * Three things happen here:
 *   1. The worker is registered with updateViaCache:"none", so the browser
 *      revalidates sw.js against the server instead of its own HTTP cache.
 *   2. Every start forces registration.update() and drops any cache that is
 *      not the one the current worker owns.
 *   3. A visible "Update app" control, plus a banner when a new version has
 *      downloaded, so a stuck client can always be fixed from the page.
 *
 * Self-contained by design, like pipeline_loop.js: index.html is regenerated
 * by build.py from the live site, so anything that lives only in a template
 * is lost on the next rebuild.
 */
(function () {
  "use strict";

  if (!("serviceWorker" in navigator)) return;

  var CSS = [
    '.d2lup-banner{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;',
      'z-index:99995;display:none;align-items:center;gap:14px;padding:11px 16px;',
      'border-radius:10px;background:#12213a;border:1px solid #2d456b;',
      'box-shadow:0 10px 30px rgba(0,0,0,.45);font-size:.78rem;color:#dbe7f3;',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}',
    '.d2lup-banner.is-on{display:flex;}',
    '.d2lup-btn{cursor:pointer;border:none;border-radius:7px;padding:7px 14px;',
      'font-size:.76rem;font-weight:700;background:#7fd4c1;color:#0b1420;}',
    '.d2lup-btn:hover{background:#6ac4b0;}',
    '.d2lup-x{cursor:pointer;background:none;border:none;color:#7f93aa;font-size:1.1rem;}'
  ].join("");

  function css() {
    if (document.getElementById("d2lup-css")) return;
    var s = document.createElement("style");
    s.id = "d2lup-css";
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function banner(msg, label, onClick) {
    css();
    var el = document.getElementById("d2lupBanner");
    if (!el) {
      el = document.createElement("div");
      el.id = "d2lupBanner";
      el.className = "d2lup-banner";
      document.body.appendChild(el);
    }
    el.innerHTML = "";
    var text = document.createElement("span");
    text.textContent = msg;
    var btn = document.createElement("button");
    btn.className = "d2lup-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    var x = document.createElement("button");
    x.className = "d2lup-x";
    x.setAttribute("aria-label", "Dismiss");
    x.textContent = "×";
    x.addEventListener("click", function () { el.classList.remove("is-on"); });
    el.appendChild(text); el.appendChild(btn); el.appendChild(x);
    el.classList.add("is-on");
  }

  /* ---------------------------------------------------------------- purge */

  function purgeViaWorker(sw) {
    // MessageChannel so we know the worker finished before reloading. Reload
    // too early and the old caches are still there when the page comes back.
    return new Promise(function (resolve) {
      if (!sw) return resolve(false);
      var ch = new MessageChannel();
      var done = false;
      ch.port1.onmessage = function () { done = true; resolve(true); };
      try { sw.postMessage({ type: "D2L_PURGE" }, [ch.port2]); }
      catch (e) { return resolve(false); }
      setTimeout(function () { if (!done) resolve(false); }, 4000);
    });
  }

  async function hardRefresh() {
    try {
      // Belt and braces: ask the worker to clear what it owns, clear anything
      // we can see from here, then drop the registrations entirely so the next
      // load installs from scratch.
      await purgeViaWorker(navigator.serviceWorker.controller);
      if (window.caches) {
        var keys = await caches.keys();
        await Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }
      var regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(function (r) { return r.unregister(); }));
    } catch (e) {
      /* fall through -- a reload is still better than doing nothing */
    }
    // Cache-busted so the shell itself cannot come from the HTTP cache.
    var u = new URL(location.href);
    u.searchParams.set("_fresh", Date.now().toString(36));
    location.replace(u.toString());
  }

  window.D2LUpdate = { refresh: hardRefresh };

  /* ------------------------------------------------------- register + wire */

  function wireButtons() {
    document.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("[data-d2l-update]") : null;
      if (!t) return;
      e.preventDefault();
      t.disabled = true;
      if (t.tagName === "BUTTON") t.textContent = "Updating…";
      hardRefresh();
    });
  }

  function register() {
    navigator.serviceWorker.register("sw.js", {
      scope: "./",
      // Without this the browser may validate sw.js against its own HTTP
      // cache and keep seeing the old bytes, so the worker never updates and
      // the app is stuck with no way out from inside the page.
      updateViaCache: "none"
    }).then(function (reg) {
      // Force a check on every start rather than waiting for the browser's
      // own 24-hour cadence.
      try { reg.update(); } catch (e) {}

      reg.addEventListener("updatefound", function () {
        var incoming = reg.installing;
        if (!incoming) return;
        incoming.addEventListener("statechange", function () {
          // A worker reaching "installed" while one is already in control
          // means a genuinely new build is waiting, not a first install.
          if (incoming.state === "installed" && navigator.serviceWorker.controller) {
            banner("A newer version of the app is ready.", "Update now", hardRefresh);
          }
        });
      });
    }).catch(function (err) {
      console.warn("SW registration failed:", err);
    });
  }

  function init() {
    wireButtons();
    register();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

// Fullscreen / immersive mode for Deep2Lead battle pages.
// A single pinned toggle hides the sidebar (layout fullscreen, always works)
// and also requests native fullscreen where allowed. The exit control is always
// visible above the game VFX so the player can leave with one tap.
(function () {
  "use strict";

  // Only engage on the battle page (it owns #gameViewport).
  var viewport = document.getElementById("gameViewport");
  if (!viewport) return;

  var NUDGE_KEY = "gc_fs_nudge_seen";
  var toggle, nudge;

  function isImmersive() { return document.body.classList.contains("gc-immersive"); }

  function nativeFsElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function requestNative() {
    var el = viewport;
    var fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (fn) { try { fn.call(el); } catch (e) { /* layout-only fallback */ } }
  }

  function exitNative() {
    if (!nativeFsElement()) return;
    var fn = document.exitFullscreen || document.webkitExitFullscreen;
    if (fn) { try { fn.call(document); } catch (e) {} }
  }

  function enter() {
    document.body.classList.add("gc-immersive");
    requestNative();
    updateToggle();
  }

  function exit() {
    document.body.classList.remove("gc-immersive");
    exitNative();
    updateToggle();
  }

  function updateToggle() {
    if (!toggle) return;
    var on = isImmersive();
    toggle.innerHTML = on ? "✕" : "⛶";
    toggle.title = on ? "Exit fullscreen (Esc)" : "Enter fullscreen";
    toggle.setAttribute("aria-label", toggle.title);
  }

  function buildToggle() {
    toggle = document.createElement("button");
    toggle.id = "gcFullscreenToggle";
    toggle.type = "button";
    toggle.addEventListener("click", function () { isImmersive() ? exit() : enter(); });
    document.body.appendChild(toggle);

    var rotate = document.createElement("div");
    rotate.id = "gcRotateHint";
    rotate.innerHTML = "↻ Rotate to landscape for the best view";
    document.body.appendChild(rotate);

    updateToggle();
  }

  // Keep button + body class in sync when the user exits native fullscreen via
  // Esc, the OS back-swipe, or the browser chrome.
  function onFsChange() {
    if (!nativeFsElement() && isImmersive()) {
      // native fullscreen ended but layout immersive is still on — drop it too
      document.body.classList.remove("gc-immersive");
      updateToggle();
    }
  }
  document.addEventListener("fullscreenchange", onFsChange);
  document.addEventListener("webkitfullscreenchange", onFsChange);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && isImmersive()) exit();
  });

  // One-time "Go fullscreen?" nudge on small/touch viewports.
  function maybeNudge() {
    var touch = window.matchMedia("(max-width: 900px)").matches ||
      ("ontouchstart" in window);
    if (!touch || localStorage.getItem(NUDGE_KEY)) return;
    nudge = document.createElement("div");
    nudge.id = "gcFsNudge";
    nudge.innerHTML = '<span>Go fullscreen for a better view?</span>' +
      '<button class="yes">Fullscreen</button><button class="no">Not now</button>';
    document.body.appendChild(nudge);
    nudge.querySelector(".yes").onclick = function () { localStorage.setItem(NUDGE_KEY, "1"); dismissNudge(); enter(); };
    nudge.querySelector(".no").onclick = function () { localStorage.setItem(NUDGE_KEY, "1"); dismissNudge(); };
    setTimeout(dismissNudge, 9000);
  }
  function dismissNudge() { if (nudge) { nudge.remove(); nudge = null; } }

  buildToggle();
  maybeNudge();
})();

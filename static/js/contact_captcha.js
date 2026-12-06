/* Contact-form CAPTCHA — 4x4 color grid challenge.
   Exposes window.ContactCaptcha.solve() → Promise<{token, answer}>.
   The form caller awaits this before POSTing to /api/contact.
*/
(function () {
  "use strict";

  const ROWS = 4;
  const COLS = 4;
  let overlay, gridEl, errorEl, verifyBtn, cancelBtn;
  let activeToken = null;
  let selected = new Set(); // "r,c" keys
  let resolveFn = null;
  let rejectFn  = null;
  let activeChallengeUrl = "/api/contact/challenge";

  function buildModal() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.className = "cc-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <div class="cc-modal">
        <h3 class="cc-title">Verify You're Human</h3>
        <p class="cc-subtitle">Click the <strong>least common color</strong> in each row (4x4 grid)</p>
        <div class="cc-grid" id="ccGrid"></div>
        <p class="cc-error" id="ccError"></p>
        <div class="cc-actions">
          <button type="button" class="cc-btn cc-btn-cancel" id="ccCancel">Cancel</button>
          <button type="button" class="cc-btn cc-btn-verify" id="ccVerify">Verify</button>
        </div>
        <p class="cc-help">Click boxes to select/unselect. Pick one cell per row.</p>
      </div>`;
    document.body.appendChild(overlay);

    gridEl    = overlay.querySelector("#ccGrid");
    errorEl   = overlay.querySelector("#ccError");
    verifyBtn = overlay.querySelector("#ccVerify");
    cancelBtn = overlay.querySelector("#ccCancel");

    cancelBtn.addEventListener("click", () => close({ reason: "cancelled" }));
    verifyBtn.addEventListener("click", onVerify);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close({ reason: "cancelled" });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && overlay.classList.contains("open")) close({ reason: "cancelled" });
    });
  }

  function renderGrid(grid) {
    gridEl.innerHTML = "";
    selected = new Set();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "cc-cell";
        cell.style.background = grid[r][c];
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.setAttribute("aria-label", `Row ${r + 1}, column ${c + 1}`);
        cell.addEventListener("click", () => toggle(cell, r, c));
        gridEl.appendChild(cell);
      }
    }
  }

  function toggle(cellEl, r, c) {
    // Only one selection per row — clicking a new cell in the same row replaces.
    Array.from(gridEl.children).forEach((el) => {
      if (Number(el.dataset.r) === r && el !== cellEl) el.classList.remove("selected");
    });
    for (const k of Array.from(selected)) {
      if (k.startsWith(`${r},`)) selected.delete(k);
    }
    const key = `${r},${c}`;
    if (cellEl.classList.contains("selected")) {
      cellEl.classList.remove("selected");
      selected.delete(key);
    } else {
      cellEl.classList.add("selected");
      selected.add(key);
    }
  }

  function setError(msg) { errorEl.textContent = msg || ""; }

  async function loadChallenge() {
    setError("");
    verifyBtn.disabled = true;
    verifyBtn.textContent = "Loading…";
    try {
      const res = await fetch(activeChallengeUrl, { method: "GET" });
      if (!res.ok) {
        if (res.status === 429) throw new Error("Too many attempts — please wait a moment.");
        throw new Error("Could not load challenge.");
      }
      const data = await res.json();
      activeToken = data.challenge_token;
      renderGrid(data.grid);
    } finally {
      verifyBtn.disabled = false;
      verifyBtn.textContent = "Verify";
    }
  }

  function answerArray() {
    const ans = [];
    for (let r = 0; r < ROWS; r++) {
      let picked = -1;
      for (const k of selected) {
        const [rr, cc] = k.split(",").map(Number);
        if (rr === r) { picked = cc; break; }
      }
      ans.push(picked);
    }
    return ans;
  }

  function onVerify() {
    const ans = answerArray();
    if (ans.some((v) => v < 0)) {
      setError("Pick one cell in every row.");
      return;
    }
    setError("");
    close({ token: activeToken, answer: ans });
  }

  function open(challengeUrl) {
    activeChallengeUrl = challengeUrl || "/api/contact/challenge";
    buildModal();
    setError("");
    overlay.classList.add("open");
    return loadChallenge().catch((e) => setError(e.message || "Failed to load."));
  }

  function close(result) {
    if (!overlay) return;
    overlay.classList.remove("open");
    if (resolveFn) {
      const fn = resolveFn;
      resolveFn = null; rejectFn = null;
      fn(result);
    }
  }

  function solve() {
    return new Promise((resolve) => {
      resolveFn = resolve;
      open("/api/contact/challenge");
    });
  }

  /** solve() variant that accepts a custom challenge endpoint URL. */
  function solveWithUrl(challengeUrl) {
    return new Promise((resolve) => {
      resolveFn = resolve;
      open(challengeUrl);
    });
  }

  /** Refresh the grid (call after a wrong-answer response). */
  async function refresh() {
    setError("Wrong selection. Try again.");
    await loadChallenge();
  }

  window.ContactCaptcha = { solve, solveWithUrl, refresh };
})();

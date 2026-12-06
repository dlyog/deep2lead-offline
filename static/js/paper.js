/* Deep2Lead Research Paper — interactive behaviors */

(function () {
  "use strict";

  // ── Citation tooltip on hover ───────────────────────────────
  function buildCiteMap() {
    const refItems = document.querySelectorAll(".paper-refs li[id]");
    const map = {};
    refItems.forEach(function (li) {
      map[li.id] = li.textContent.trim();
    });
    return map;
  }

  function attachCiteTooltips() {
    const citeMap = buildCiteMap();
    const cites = document.querySelectorAll("a.cite[href^='#ref']");
    cites.forEach(function (a) {
      const refId = a.getAttribute("href").slice(1);
      const text = citeMap[refId];
      if (!text) return;

      let tip = null;

      a.addEventListener("mouseenter", function () {
        tip = document.createElement("div");
        tip.style.cssText = [
          "position:fixed",
          "z-index:9999",
          "max-width:340px",
          "background:#1a1a2e",
          "color:#e2e8f0",
          "font-size:0.74rem",
          "font-family:Georgia,serif",
          "line-height:1.5",
          "padding:8px 12px",
          "border-radius:5px",
          "border:1px solid #3a3a5e",
          "box-shadow:0 4px 16px rgba(0,0,0,0.4)",
          "pointer-events:none",
        ].join(";");
        tip.textContent = text;
        document.body.appendChild(tip);
        positionTip(tip, a);
      });

      a.addEventListener("mousemove", function () {
        if (tip) positionTip(tip, a);
      });

      a.addEventListener("mouseleave", function () {
        if (tip) { tip.remove(); tip = null; }
      });
    });
  }

  function positionTip(tip, anchor) {
    const rect = anchor.getBoundingClientRect();
    const tw = tip.offsetWidth || 340;
    const th = tip.offsetHeight || 60;
    let left = rect.left;
    let top  = rect.bottom + 6;
    if (left + tw > window.innerWidth - 12) left = window.innerWidth - tw - 12;
    if (top + th > window.innerHeight - 12) top = rect.top - th - 6;
    tip.style.left = left + "px";
    tip.style.top  = top  + "px";
  }

  // ── Smooth scroll for internal cite links ──────────────────
  function attachSmoothScroll() {
    document.querySelectorAll("a.cite[href^='#']").forEach(function (a) {
      a.addEventListener("click", function (e) {
        const target = document.querySelector(a.getAttribute("href"));
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.style.background = "#fff7d4";
          setTimeout(function () { target.style.background = ""; }, 1800);
        }
      });
    });
  }

  // ── Print button ────────────────────────────────────────────
  function attachPrint() {
    const btn = document.getElementById("paperPrintBtn");
    if (btn) btn.addEventListener("click", function () { window.print(); });
  }

  // ── Copy BibTeX ─────────────────────────────────────────────
  function attachBibtex() {
    const btn = document.getElementById("paperBibtexBtn");
    const bibtex = `@article{chawdhury2026gemmacure,
  title   = {{Deep2Lead}: Gamified Drug Discovery with Fine-Tuned Large Language Models},
  author  = {Chawdhury, Tarun Kumar and Chawdhury, Tanisha},
  year    = {2026},
  note    = {Kaggle Gemma 4 Good Hackathon; arXiv preprint in preparation},
  url     = {https://gemmacure.dlyog.com}
}`;
    if (!btn) return;
    btn.addEventListener("click", function () {
      navigator.clipboard.writeText(bibtex).then(function () {
        btn.textContent = "Copied!";
        setTimeout(function () { btn.textContent = "BibTeX"; }, 2200);
      }).catch(function () {
        prompt("Copy BibTeX:", bibtex);
      });
    });
  }

  // ── Highlight active TOC entry on scroll ────────────────────
  function attachTOCHighlight() {
    const sections = document.querySelectorAll(".paper-section[id], .paper-full[id]");
    const tocLinks = document.querySelectorAll(".paper-toc a[href^='#']");
    if (!tocLinks.length) return;

    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          tocLinks.forEach(function (l) { l.style.fontWeight = ""; l.style.color = ""; });
          const link = document.querySelector(".paper-toc a[href='#" + entry.target.id + "']");
          if (link) { link.style.fontWeight = "bold"; link.style.color = "#1a56db"; }
        }
      });
    }, { threshold: 0.3 });

    sections.forEach(function (s) { observer.observe(s); });
  }

  document.addEventListener("DOMContentLoaded", function () {
    attachCiteTooltips();
    attachSmoothScroll();
    attachPrint();
    attachBibtex();
    attachTOCHighlight();
  });
})();

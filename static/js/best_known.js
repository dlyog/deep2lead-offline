// Best-Known Molecules viewer: copy-SMILES buttons + relative timestamps.
(function () {
  document.querySelectorAll(".bk-copy").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var smiles = btn.getAttribute("data-smiles") || "";
      navigator.clipboard.writeText(smiles).then(function () {
        var prev = btn.textContent;
        btn.textContent = "Copied"; btn.classList.add("copied");
        setTimeout(function () { btn.textContent = prev; btn.classList.remove("copied"); }, 1400);
      }).catch(function () {});
    });
  });

  document.querySelectorAll(".bk-when").forEach(function (el) {
    var iso = el.getAttribute("data-iso");
    if (!iso) return;
    var d = new Date(iso);
    if (isNaN(d)) return;
    var days = Math.floor((Date.now() - d.getTime()) / 86400000);
    el.textContent = "· " + (days <= 0 ? "today" : days === 1 ? "yesterday" : days + "d ago");
  });
})();

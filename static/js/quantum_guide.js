/* Quantum Learning Lab — interactive quiz.
   Client-side scored questions with per-answer explanations. Reinforces the
   guide's honest framing (simulation, distinct quantities, no quantum advantage). */
(function () {
  "use strict";

  var QUESTIONS = [
    {
      q: "Fundamentally, what holds a drug molecule to its protein target?",
      options: ["Magnetism between atoms", "Electrons — bonds, hydrogen bonds, and electrostatics",
        "Gravity between the two molecules", "The color of the molecule"],
      correct: 1,
      why: "Binding is governed by electrons: shared bonds, hydrogen bonds, electrostatic attraction, and electron correlation."
    },
    {
      q: "Why is describing many electrons exactly so hard for a classical computer?",
      options: ["Electrons move too slowly to measure",
        "The wavefunction grows exponentially with the number of electrons",
        "Classical computers cannot do addition", "Electrons do not follow any rules"],
      correct: 1,
      why: "The size of the electronic wavefunction grows exponentially, so exact calculation quickly becomes intractable on classical hardware."
    },
    {
      q: "What is the core idea behind why a quantum computer could help?",
      options: ["It runs classical code faster",
        "Qubits can natively represent the exponentially large electronic state",
        "It replaces the need for any chemistry", "It measures real proteins directly"],
      correct: 1,
      why: "Qubits can represent superpositions, so a quantum computer could represent the electronic wavefunction natively instead of approximating it — for a small active region."
    },
    {
      q: "In VQE, how do the quantum and classical parts work together?",
      options: ["The quantum computer does everything alone",
        "A quantum processor estimates the energy; a classical optimizer updates the circuit parameters",
        "A classical computer guesses random numbers", "They never interact"],
      correct: 1,
      why: "VQE is hybrid: the quantum device measures the energy of a trial state and a classical optimizer iteratively lowers it toward the ground state."
    },
    {
      q: "Is a SMILES string plus a protein sequence enough for a real quantum binding calculation?",
      options: ["Yes, that's all you ever need",
        "No — you also need a 3D structure, a binding pose, and a defined active space",
        "No — you only need the molecule's weight", "Yes, if the molecule is small"],
      correct: 1,
      why: "A physically meaningful calculation needs 3D structure, protonation/conformer, a binding pose, a reduced binding-site region, and a chosen active space."
    },
    {
      q: "The in-game Quantum Binding Experiment's numbers come from…",
      options: ["A real IBM quantum computer",
        "A deterministic educational simulation — no quantum chemistry runs",
        "Live laboratory measurements", "A classical DFT calculation"],
      correct: 1,
      why: "It is a labeled educational mock. Every value is a reproducible teaching prop — no quantum chemistry and no hardware are used."
    },
    {
      q: "Can the quantum electronic interaction energy be reported directly as pKd?",
      options: ["Yes, they're the same thing",
        "No — that needs a validated calibration model; they are different quantities",
        "Yes, just multiply by 1.36", "Only on real hardware"],
      correct: 1,
      why: "Electronic interaction energy (ΔE), binding free energy (ΔG), Kd, and pKd are distinct. Converting to pKd requires a defensible, calibrated free-energy model."
    },
    {
      q: "Does running on real quantum hardware prove the result is more accurate?",
      options: ["Yes, hardware always wins",
        "No — hardware execution alone does not establish accuracy or quantum advantage",
        "Yes, because it is expensive", "Only if it is fast"],
      correct: 1,
      why: "Using quantum hardware does not by itself prove better accuracy or a quantum advantage over an appropriate classical method."
    }
  ];

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  var answered = 0, correctCount = 0;

  function build() {
    var host = document.getElementById("qgQuiz");
    if (!host) return;
    host.innerHTML = QUESTIONS.map(function (item, qi) {
      var opts = item.options.map(function (opt, oi) {
        return '<button class="qg-opt" data-q="' + qi + '" data-o="' + oi + '">' +
          esc(opt) + "</button>";
      }).join("");
      return '<div class="qg-q" id="qgq-' + qi + '">' +
        '<div class="qg-q-title"><span>' + (qi + 1) + "</span>" + esc(item.q) + "</div>" +
        '<div class="qg-opts">' + opts + "</div>" +
        '<div class="qg-explain" hidden></div></div>';
    }).join("");
    host.querySelectorAll(".qg-opt").forEach(function (btn) {
      btn.addEventListener("click", onAnswer);
    });
  }

  function onAnswer(e) {
    var btn = e.currentTarget;
    var qi = +btn.getAttribute("data-q"), oi = +btn.getAttribute("data-o");
    var block = document.getElementById("qgq-" + qi);
    if (block.classList.contains("qg-done")) return;
    block.classList.add("qg-done");
    var item = QUESTIONS[qi];
    var isCorrect = oi === item.correct;
    block.querySelectorAll(".qg-opt").forEach(function (b) {
      var bo = +b.getAttribute("data-o");
      b.disabled = true;
      if (bo === item.correct) b.classList.add("qg-correct");
      else if (bo === oi) b.classList.add("qg-wrong");
    });
    var ex = block.querySelector(".qg-explain");
    ex.hidden = false;
    ex.innerHTML = (isCorrect ? "✅ <b>Correct.</b> " : "❌ <b>Not quite.</b> ") + esc(item.why);
    answered++;
    if (isCorrect) correctCount++;
    if (answered === QUESTIONS.length) showScore();
  }

  function showScore() {
    var el = document.getElementById("qgScore");
    if (!el) return;
    el.hidden = false;
    var pct = Math.round((correctCount / QUESTIONS.length) * 100);
    var msg = pct === 100 ? "Perfect — you've got the concept and the caveats. ⚛"
      : pct >= 70 ? "Nice work — you understand why quantum could help and why it isn't magic."
      : "Good start — re-read sections 3–6 and try again.";
    el.innerHTML = "<b>Score: " + correctCount + " / " + QUESTIONS.length + " (" + pct + "%)</b><br>" + msg;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();

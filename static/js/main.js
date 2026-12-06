// ── Scroll reveal ────────────────────────────────────────────────────────────
const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((e, i) => {
      if (e.isIntersecting) {
        e.target.style.transitionDelay = `${i * 60}ms`;
        e.target.classList.add("visible");
        revealObserver.unobserve(e.target);
      }
    });
  },
  { threshold: 0.12 }
);
document.querySelectorAll(".reveal").forEach(el => revealObserver.observe(el));

// ── Sticky nav shadow ────────────────────────────────────────────────────────
const nav = document.getElementById("nav");
window.addEventListener("scroll", () => {
  nav.classList.toggle("scrolled", window.scrollY > 20);
}, { passive: true });

// ── Mobile menu ──────────────────────────────────────────────────────────────
const hamburger   = document.getElementById("hamburger");
const mobileMenu  = document.getElementById("mobileMenu");
hamburger.addEventListener("click", () => {
  mobileMenu.classList.toggle("open");
});
mobileMenu.querySelectorAll("a").forEach(a => {
  a.addEventListener("click", () => mobileMenu.classList.remove("open"));
});

// ── Contact form (mailto fallback) ───────────────────────────────────────────
function handleContact(e) {
  e.preventDefault();
  const name    = document.getElementById("contactName").value.trim();
  const email   = document.getElementById("contactEmail").value.trim();
  const type    = document.getElementById("contactType").value;
  const message = document.getElementById("contactMessage").value.trim();
  const status  = document.getElementById("formStatus");

  if (!name || !email || !message) {
    showStatus("Please fill in all required fields.", "warn");
    return;
  }

  const subject = encodeURIComponent(`[Deep2Lead] ${type}: ${name}`);
  const body    = encodeURIComponent(`Name: ${name}\nEmail: ${email}\nType: ${type}\n\n${message}`);
  window.open(`mailto:tarunchawdhury@gmail.com?subject=${subject}&body=${body}`, "_blank");

  showStatus("Opening your email client…", "ok");
  setTimeout(() => {
    document.getElementById("contactForm").reset();
    status.style.display = "none";
  }, 3000);
}

function showStatus(msg, type) {
  const el = document.getElementById("formStatus");
  el.style.display = "block";
  el.style.background = type === "ok"
    ? "rgba(52,211,153,0.1)"
    : type === "warn"
    ? "rgba(251,191,36,0.1)"
    : "rgba(248,113,113,0.1)";
  el.style.border = `1px solid ${type === "ok" ? "#34d399" : type === "warn" ? "#fbbf24" : "#f87171"}`;
  el.style.color  = type === "ok" ? "#34d399" : type === "warn" ? "#fbbf24" : "#f87171";
  el.textContent  = msg;
}

// ── Smooth anchor scroll (offset for fixed nav) ──────────────────────────────
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener("click", e => {
    const target = document.querySelector(a.getAttribute("href"));
    if (target) {
      e.preventDefault();
      const top = target.getBoundingClientRect().top + window.scrollY - 72;
      window.scrollTo({ top, behavior: "smooth" });
    }
  });
});

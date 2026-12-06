// Deep2Lead landing page — nav, scroll reveal, and the CAPTCHA-gated contact form.

document.addEventListener('DOMContentLoaded', () => {
    const hamburger = document.getElementById('hamburger');
    const mobileMenu = document.getElementById('mobileMenu');
    if (hamburger && mobileMenu) {
        hamburger.addEventListener('click', () => mobileMenu.classList.toggle('open'));
    }

    const nav = document.getElementById('nav');
    if (nav) {
        window.addEventListener('scroll', () => {
            nav.style.boxShadow = window.scrollY > 10 ? '0 4px 24px rgba(0,0,0,.4)' : '';
        });
    }

    // Wire the form before the reveal animation: .reveal is decoration, the contact
    // form is not, and a failure in the observer must never take the form down with it.
    const form = document.getElementById('contactForm');
    if (form) form.addEventListener('submit', handleContact);

    const reveals = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
        // Without the observer nothing would ever get .visible, leaving the page blank.
        reveals.forEach(el => el.classList.add('visible'));
        return;
    }
    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.1 });
    reveals.forEach(el => observer.observe(el));
});

async function handleContact(e) {
    e.preventDefault();
    const status = document.getElementById('formStatus');
    const btn = e.target.querySelector('button[type="submit"]');
    const form = e.target;
    status.textContent = '';

    if (!window.ContactCaptcha) {
        status.textContent = 'Verification not ready. Refresh the page and try again.';
        status.className = 'form-status err';
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Verifying…';

    const payloadBase = {
        name: document.getElementById('contactName').value.trim(),
        email: document.getElementById('contactEmail').value.trim(),
        type: document.getElementById('contactType').value,
        message: document.getElementById('contactMessage').value.trim(),
    };

    let challenge = await window.ContactCaptcha.solve();
    while (challenge && challenge.token && challenge.answer) {
        btn.textContent = 'Sending…';
        try {
            const res = await fetch('/api/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...payloadBase,
                    challenge_token: challenge.token,
                    challenge_answer: challenge.answer,
                }),
            });
            const data = await res.json();
            if (res.ok && data.success) {
                status.textContent = data.message;
                status.className = 'form-status ok';
                form.reset();
                break;
            }
            if (res.status === 403 && data.captcha_failed) {
                // Wrong selection — re-prompt with a fresh grid.
                await window.ContactCaptcha.refresh();
                challenge = await window.ContactCaptcha.solve();
                if (!challenge || !challenge.token) {
                    status.textContent = 'Verification cancelled.';
                    status.className = 'form-status err';
                    break;
                }
                continue;
            }
            status.textContent = res.status === 429
                ? 'Too many submissions. Please wait a minute and try again.'
                : (data.error || 'Something went wrong. Please try again.');
            status.className = 'form-status err';
            break;
        } catch {
            status.textContent = 'Network error. Please try again.';
            status.className = 'form-status err';
            break;
        }
    }

    if ((!challenge || !challenge.token) && !status.textContent) {
        status.textContent = 'Verification required to send.';
        status.className = 'form-status err';
    }

    btn.disabled = false;
    btn.textContent = 'Send Message';
}

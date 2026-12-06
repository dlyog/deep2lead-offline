document.addEventListener('DOMContentLoaded', () => {
    const form   = document.getElementById('authForm');
    const btn    = document.getElementById('authSubmit');
    const status = document.getElementById('authStatus');

    if (!form) return;

    if (new URLSearchParams(window.location.search).get('plan') === 'premium') {
        const premium = form.querySelector('input[name="plan"][value="premium"]');
        if (premium) premium.checked = true;
    }

    // Pre-fill display name from localStorage call sign
    const nameInput = document.getElementById('authName');
    if (nameInput) nameInput.value = localStorage.getItem('gc_player_name') || '';

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('authEmail').value.trim();
        const name  = (nameInput?.value || '').trim();
        const plan = form.querySelector('input[name="plan"]:checked')?.value || 'free';
        if (!email) return;

        btn.disabled    = true;
        btn.textContent = 'VERIFY…';
        status.style.display = 'none';

        // Open the color-grid CAPTCHA modal before hitting the API
        let challenge;
        try {
            challenge = await window.ContactCaptcha.solveWithUrl('/api/auth/challenge');
        } catch {
            btn.disabled    = false;
            btn.textContent = 'SEND MAGIC LINK';
            return;
        }

        // User cancelled the CAPTCHA modal
        if (!challenge || !challenge.token) {
            btn.disabled    = false;
            btn.textContent = 'SEND MAGIC LINK';
            return;
        }

        btn.textContent = 'SENDING...';

        try {
            const resp = await fetch('/api/auth/request-link', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email,
                    display_name:     name,
                    plan,
                    challenge_token:  challenge.token,
                    challenge_answer: challenge.answer,
                }),
            });
            const data = await resp.json();

            // Wrong CAPTCHA answer — show a fresh challenge automatically
            if (resp.status === 403 && data.captcha_failed) {
                window.ContactCaptcha.refresh();
                challenge = await window.ContactCaptcha.solveWithUrl('/api/auth/challenge');
                if (!challenge || !challenge.token) {
                    btn.disabled    = false;
                    btn.textContent = 'SEND MAGIC LINK';
                    return;
                }
                // Retry once with the new answer
                const retry = await fetch('/api/auth/request-link', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        email,
                        display_name:     name,
                        plan,
                        challenge_token:  challenge.token,
                        challenge_answer: challenge.answer,
                    }),
                });
                const retryData = await retry.json();
                status.style.display = 'block';
                status.className = 'auth-status ' + (retry.ok ? (retryData.status === 'already_sent' ? 'info' : 'success') : 'error');
                status.textContent = retryData.message || retryData.error || 'Something went wrong.';
                if (retry.ok && name) localStorage.setItem('gc_player_name', name);
                if (retry.ok) form.style.display = 'none';
                return;
            }

            status.style.display = 'block';
            status.className = 'auth-status ' + (resp.ok ? (data.status === 'already_sent' ? 'info' : 'success') : 'error');
            status.textContent = data.message || data.error || 'Something went wrong.';

            if (resp.ok && name) localStorage.setItem('gc_player_name', name);
            if (resp.ok) form.style.display = 'none';
        } catch {
            status.style.display = 'block';
            status.className = 'auth-status error';
            status.textContent = 'Network error — please try again.';
        } finally {
            btn.disabled    = false;
            btn.textContent = 'SEND MAGIC LINK';
        }
    });
});

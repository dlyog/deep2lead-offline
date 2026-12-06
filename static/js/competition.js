/* ── Competition page ────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', () => {
    initCreateForm();
    initCompetitionCards();
    initJoinButtons();
});

function initCreateForm() {
    const form = document.getElementById('compCreateForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn    = form.querySelector('.comp-submit-btn');
        const status = document.getElementById('compCreateStatus');

        const name      = form.querySelector('#compName').value.trim();
        const desc      = form.querySelector('#compDesc').value.trim();
        const startAt   = form.querySelector('#compStartAt').value;
        const endAt     = form.querySelector('#compEndAt').value;
        const targetRaw = form.querySelector('#compTargets').value.trim();
        const targetIds = targetRaw ? targetRaw.split(',').map(s => s.trim()).filter(Boolean) : [];

        if (!name || !startAt || !endAt) {
            _showStatus(status, 'Name, start and end date are required.', 'error');
            return;
        }

        btn.disabled = true;
        btn.textContent = 'CREATING...';

        try {
            const resp = await fetch('/api/v3/game/competitions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, description: desc, target_ids: targetIds, start_at: startAt, end_at: endAt }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Failed to create competition');
            _showStatus(status, `✓ "${data.competition.name}" created!`, 'success');
            form.reset();
            setTimeout(() => location.reload(), 1200);
        } catch (err) {
            _showStatus(status, err.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'CREATE COMPETITION';
        }
    });
}

function initCompetitionCards() {
    document.querySelectorAll('.comp-card').forEach(card => {
        card.addEventListener('click', () => {
            const panel = card.querySelector('.comp-lb-panel');
            if (!panel) return;
            const isOpen = panel.classList.contains('open');
            document.querySelectorAll('.comp-lb-panel.open').forEach(p => p.classList.remove('open'));
            if (!isOpen) {
                panel.classList.add('open');
                const compId = card.dataset.compId;
                if (!panel.dataset.loaded) {
                    panel.dataset.loaded = '1';
                    _loadLeaderboard(compId, panel);
                }
            }
        });
    });
}

async function _loadLeaderboard(compId, panel) {
    const lb = panel.querySelector('.comp-lb-body');
    if (!lb) return;
    lb.innerHTML = '<div class="comp-lb-loading">Loading...</div>';
    try {
        const resp = await fetch(`/api/v3/game/competitions/${compId}/leaderboard`);
        const data = await resp.json();
        const entries = data.entries || [];
        if (!entries.length) {
            lb.innerHTML = '<div class="comp-lb-loading">No scores yet — be the first!</div>';
            return;
        }
        lb.innerHTML = `
            <table class="comp-lb-table">
                <thead><tr>
                    <th>#</th><th>PLAYER</th><th>TARGET</th><th>SCORE</th><th>TIME</th>
                </tr></thead>
                <tbody>${entries.map((e, i) => `
                    <tr>
                        <td>${i + 1}</td>
                        <td>${_esc(e.player_name || e.display_name || 'Anonymous')}</td>
                        <td>${_esc(e.target_id || '')}</td>
                        <td>${Math.round((e.composite_score || 0) * 100)}%</td>
                        <td>${_fmtDuration(e.duration_seconds)}</td>
                    </tr>
                `).join('')}</tbody>
            </table>
        `;
    } catch {
        lb.innerHTML = '<div class="comp-lb-loading">Failed to load scores.</div>';
    }
}

function initJoinButtons() {
    document.querySelectorAll('.comp-join-open').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const compId = btn.dataset.compId;
            btn.disabled = true;
            btn.textContent = 'JOINING...';
            try {
                const resp = await fetch(`/api/v3/game/competitions/${compId}/join`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                });
                const data = await resp.json();
                if (!resp.ok) throw new Error(data.error || 'Failed to join');
                btn.textContent = 'ENROLLED ✓';
                btn.classList.remove('comp-join-open');
                btn.classList.add('comp-join-enrolled');
                const countEl = document.getElementById(`pcount-${compId}`);
                if (countEl && data.participant_count != null) {
                    const n = data.participant_count;
                    countEl.textContent = `${n} participant${n !== 1 ? 's' : ''}`;
                }
            } catch (err) {
                btn.disabled = false;
                btn.textContent = 'JOIN COMPETITION';
                alert(err.message);
            }
        });
    });
}

function _fmtDuration(secs) {
    if (secs == null) return '—';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function _showStatus(el, msg, type) {
    if (!el) return;
    el.textContent = msg;
    el.style.color = type === 'error' ? '#f06060' : '#4ade80';
    el.style.display = 'block';
}

function _esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

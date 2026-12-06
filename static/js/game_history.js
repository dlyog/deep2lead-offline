/* ── Game History page ──────────────────────────────────────────────── */

let allSessions = [];
let currentFilter = 'all';

const STATUS_LABELS = {
    won: '⚡ Won', lost: '💀 Lost', abandoned: '🚪 Abandoned', active: '⏳ Active'
};

function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        + ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

function fmtDuration(s) {
    if (!s) return '—';
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60), sec = s % 60;
    return sec ? `${m}m ${sec}s` : `${m}m`;
}

function scoreClass(v) {
    if (v >= 0.65) return 'good';
    if (v >= 0.45) return 'ok';
    return 'bad';
}

function renderStats(sessions) {
    const total  = sessions.length;
    const won    = sessions.filter(s => s.status === 'won').length;
    const attacks = sessions.reduce((a, s) => a + (s.attacks_count || 0), 0);
    const best   = sessions.reduce((b, s) => Math.max(b, s.best_score || 0), 0);

    document.getElementById('statTotal').textContent   = total;
    document.getElementById('statWon').textContent     = won;
    document.getElementById('statAttacks').textContent = attacks;
    document.getElementById('statBestScore').textContent = best ? `${Math.round(best * 100)}%` : '—';
}

// Serialise session data so onclick can pass it cleanly
const _sessionCache = {};

function buildCard(s) {
    _sessionCache[s.id] = s;

    const best    = s.best_attack;
    const score   = best ? best.composite_score : null;
    const smiles  = best ? best.smiles : null;
    const pct     = score !== null ? Math.round(score * 100) : null;
    const scoreClass_ = score !== null ? scoreClass(score) : '';

    const hpPct = s.boss_initial_hp
        ? Math.round(((s.boss_initial_hp - Math.max(0, s.boss_current_hp)) / s.boss_initial_hp) * 100)
        : 0;

    // Inline SMILES preview (truncated) — clicking opens popup
    const molPreview = smiles ? `
        <div class="gh-best-mol" style="cursor:pointer;" onclick="openDiscoveryPopup(_sessionCache['${s.id}'])" title="Click to view molecule + protein">
            <span class="gh-mol-label">Best Molecule</span>
            <span class="gh-mol-smiles" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${smiles}">${smiles}</span>
            ${pct !== null ? `<span class="gh-mol-score ${scoreClass_}">${pct}%</span>` : ''}
            <span style="font-size:.7rem;color:#58a6ff;margin-left:4px;">🔬 View</span>
        </div>` : '';

    const card = document.createElement('div');
    card.className = `gh-session-card status-${s.status}`;
    card.dataset.sessionId = s.id;
    card.dataset.status = s.status;

    card.innerHTML = `
        <div class="gh-boss-icon">${s.boss_emoji || '🦠'}</div>
        <div class="gh-session-info">
            <div class="gh-session-top">
                <span class="gh-boss-name">${s.boss_name}</span>
                <span class="gh-status-badge ${s.status}">${STATUS_LABELS[s.status] || s.status}</span>
            </div>
            <div class="gh-session-meta">
                <span class="gh-meta-item">⚔️ <strong>${s.attacks_count || 0}</strong> attacks</span>
                <span class="gh-meta-item">💥 <strong>${hpPct}%</strong> pathogen HP drained</span>
                <span class="gh-meta-item">⏱ <strong>${fmtDuration(s.duration_s)}</strong></span>
                <span class="gh-meta-item">🎯 Mode: <strong>${s.mode}</strong></span>
            </div>
            ${molPreview}
        </div>
        <div class="gh-session-actions">
            <div class="gh-date">${fmtDate(s.time_started)}</div>
            <a href="/game/pathohunt-3d/${s.target_id}" class="gh-action-btn replay">🔁 Replay</a>
            ${smiles ? `<button class="gh-action-btn save" style="background:linear-gradient(135deg,#58a6ff22,#7c3aed22);border:1px solid #58a6ff44;color:#58a6ff;" onclick="openDiscoveryPopup(_sessionCache['${s.id}'])">🔬 Explore</button>` : ''}
        </div>
    `;
    return card;
}

function applyFilter(filter) {
    currentFilter = filter;
    document.querySelectorAll('.gh-filter-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.filter === filter);
    });
    renderList();
}

function renderList() {
    const list = document.getElementById('ghSessionList');
    list.innerHTML = '';
    const filtered = currentFilter === 'all'
        ? allSessions
        : allSessions.filter(s => s.status === currentFilter);

    if (!filtered.length) {
        list.innerHTML = `<div class="gh-empty">
            <h3>No sessions found</h3>
            <p>Try a different filter or <a href="/game/pathohunt-3d">start a new battle</a>.</p>
        </div>`;
        return;
    }
    filtered.forEach(s => list.appendChild(buildCard(s)));
}

async function saveToExperiment(sessionId, btn) {
    btn.textContent = '⏳ Saving…';
    btn.className = 'gh-action-btn saving';
    btn.disabled = true;

    try {
        const resp = await fetch(`/api/v3/game/session/${sessionId}/save`, { method: 'POST' });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Save failed');

        btn.textContent = '✅ Saved';
        btn.className = 'gh-action-btn saved';

        const toast = document.getElementById('ghToast');
        toast.innerHTML = `✅ Discovery saved!`;
        toast.style.display = 'block';
        setTimeout(() => { toast.style.display = 'none'; }, 5000);
    } catch (e) {
        btn.textContent = '⚠ Retry';
        btn.className = 'gh-action-btn save';
        btn.disabled = false;
        alert(e.message);
    }
}

async function loadHistory() {
    try {
        const resp = await fetch('/api/v3/game/history/full');
        allSessions = await resp.json();
        renderStats(allSessions);
        renderList();
    } catch {
        document.getElementById('ghSessionList').innerHTML =
            '<div class="gh-empty"><h3>Failed to load history</h3><p>Please refresh the page.</p></div>';
    }
}

// Filter buttons
document.querySelectorAll('.gh-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => applyFilter(btn.dataset.filter));
});

loadHistory();

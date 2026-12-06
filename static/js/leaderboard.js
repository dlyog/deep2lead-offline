/* ── Leaderboard page ──────────────────────────────────── */
const PLAYER_KEY = 'gc_player_name';

let activeTarget = '';

function myName() {
    return (localStorage.getItem(PLAYER_KEY) || '').trim();
}

function escHtml(s) {
    return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/* ── Tab switching ─────────────────────────────────────── */
function initTabs() {
    document.querySelectorAll('.lb-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.lb-tab').forEach(t => {
                t.classList.remove('lb-tab-active');
                t.setAttribute('aria-selected', 'false');
            });
            tab.classList.add('lb-tab-active');
            tab.setAttribute('aria-selected', 'true');
            activeTarget = tab.dataset.target || '';
            loadLeaderboard(activeTarget);
        });
    });
}

/* ── Data fetch ─────────────────────────────────────────── */
async function loadLeaderboard(targetId) {
    const panel = document.getElementById('lbPanel');
    panel.innerHTML = '<div class="lb-loading">LOADING...</div>';
    try {
        const url = targetId
            ? `/api/v3/game/leaderboard/${encodeURIComponent(targetId)}?limit=50`
            : '/api/v3/game/leaderboard?limit=50';
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const rows = await resp.json();
        renderTable(rows, targetId);
    } catch (e) {
        panel.innerHTML = '<div class="lb-empty">Could not load leaderboard. Try again later.</div>';
    }
}

/* ── Table render ───────────────────────────────────────── */
function renderTable(rows, targetId) {
    const panel = document.getElementById('lbPanel');
    if (!rows || rows.length === 0) {
        panel.innerHTML = '<div class="lb-empty">No entries yet — win a battle to claim your spot!</div>';
        return;
    }

    const me = myName().toLowerCase();
    const showBoss = !targetId;
    const bossMap = {};
    (window.BOSSES_JSON || []).forEach(b => { bossMap[b.target_id || b.id] = b; });

    const bossHeader = showBoss ? '<th>ENEMY</th>' : '';

    const rowsHtml = rows.map((entry, i) => {
        const rank = i + 1;
        const isMe = me && (entry.player_name || '').toLowerCase() === me;
        const rankLabel = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
        const score = ((entry.composite_score || 0) * 100).toFixed(1);
        const date = entry.won_at ? new Date(entry.won_at).toLocaleDateString() : '—';
        const boss = bossMap[entry.target_id] || {};
        const bossCell = showBoss
            ? `<td class="lb-boss-cell">${escHtml(boss.game_emoji || '🦠')} ${escHtml(boss.game_name || entry.target_id)}</td>`
            : '';
        const youBadge = isMe ? ' <span class="lb-you-badge">YOU</span>' : '';
        const dur = fmtDuration(entry.duration_seconds);

        return `<tr class="${isMe ? 'lb-row-me' : ''}">
  <td class="lb-rank">${rankLabel}</td>
  <td class="lb-player">${escHtml(entry.player_name || 'Anonymous')}${youBadge}</td>
  ${bossCell}
  <td class="lb-molecule" title="${escHtml(entry.smiles || '')}">${escHtml(entry.mol_name || '—')}</td>
  <td class="lb-score">${score}%</td>
  <td class="lb-time">${dur}</td>
  <td class="lb-attacks">${entry.attacks_count ?? '—'}</td>
  <td class="lb-date">${date}</td>
</tr>`;
    }).join('');

    panel.innerHTML = `
<table class="lb-table">
  <thead>
    <tr>
      <th>#</th>
      <th>PLAYER</th>
      ${showBoss ? '<th>ENEMY</th>' : ''}
      <th>MOLECULE</th>
      <th>SCORE</th>
      <th>TIME</th>
      <th>ATTACKS</th>
      <th>DATE</th>
    </tr>
  </thead>
  <tbody>${rowsHtml}</tbody>
</table>`;
}

/* ── "Viewing as" badge ─────────────────────────────────── */
function initYourName() {
    const name = myName();
    const el = document.getElementById('lbYourName');
    if (!el || !name) return;
    el.textContent = `Viewing as: ${name}`;
    el.style.display = 'block';
}

function fmtDuration(secs) {
    if (secs == null) return '—';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/* ── Init ───────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initYourName();
    loadLeaderboard('');
});

/**
 * admin_dashboard.js — Deep2Lead Admin Dashboard
 * Loads live stats, drives reprocess jobs, polls job progress.
 */

const AdminDash = {
    stats: null,
    activeJobs: {},      // jobId → {type, intervalId}
    refreshInterval: null,

    async init() {
        await this.loadStats();
        document.getElementById('btn-refresh').addEventListener('click', () => this.loadStats());
        document.getElementById('btn-mammal-reprocess').addEventListener('click', () => this.startMammalReprocess());
        document.getElementById('btn-novelty-reprocess').addEventListener('click', () => this.startNoveltyReprocess());
        document.getElementById('btn-csv').addEventListener('click', () => {
            window.open('/api/v3/internal/discoveries.csv', '_blank');
        });
    },

    async loadStats() {
        const btn = document.getElementById('btn-refresh');
        if (btn) { btn.disabled = true; btn.textContent = 'Refreshing…'; }
        try {
            const r = await fetch('/api/v3/internal/admin/stats');
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            this.stats = await r.json();
            this.renderAll(this.stats);
            document.getElementById('last-updated').textContent =
                'Last updated: ' + new Date().toLocaleTimeString();
        } catch (e) {
            this._showError('Could not load stats: ' + e.message);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '↻ Refresh'; }
        }
    },

    renderAll(s) {
        this.renderPipelineBanner(s);
        this.renderStatCards(s);
        this.renderFailedAttacks(s.failed_attacks || []);
        this.renderDiscoveries(s.discoveries?.recent || []);
        this.renderDiscoveryBadges(s.discoveries?.by_status || {});
        this.updateReprocessControls(s);
    },

    renderPipelineBanner(s) {
        const done    = s.attacks?.by_status?.done    || 0;
        const pending = s.attacks?.by_status?.pending_ai || 0;
        const failed  = s.attacks?.by_status?.failed_ai  || 0;
        const pkdNull = s.attacks?.pkd_null_count || 0;

        const el = document.getElementById('pipeline-banner');
        el.innerHTML = `
            <div class="pipeline-pill ok">
                <span class="pill-num">${done.toLocaleString()}</span>
                <span>Attacks confirmed</span>
            </div>
            <div class="pipeline-pill ${pending > 0 ? 'warn' : 'ok'}">
                <span class="pill-num">${pending}</span>
                <span>Pending Commander review</span>
            </div>
            <div class="pipeline-pill ${failed > 0 ? 'error' : 'ok'}">
                <span class="pill-num">${failed}</span>
                <span>Failed AI — needs reprocess</span>
            </div>
            <div class="pipeline-pill ${pkdNull > 0 ? 'warn' : 'ok'}">
                <span class="pill-num">${pkdNull}</span>
                <span>RDKit-only (no pKd)</span>
            </div>
        `;
    },

    renderStatCards(s) {
        const sessions = s.sessions?.by_status || {};
        const won  = sessions.won  || 0;
        const lost = sessions.lost || 0;
        const active = sessions.active || 0;
        const totalSess = won + lost + active + (sessions.abandoned || 0);

        const discoveries = s.discoveries?.by_status || {};
        const novel  = discoveries.novel  || 0;
        const unchecked = discoveries.unchecked || 0;
        const totalDisc = s.discoveries?.total || 0;

        document.getElementById('stat-sessions').textContent = totalSess.toLocaleString();
        document.getElementById('stat-sessions-sub').textContent = `${won} wins · ${lost} losses`;
        document.getElementById('stat-sessions-24h').textContent = (s.sessions?.last_24h || 0) + ' today';

        document.getElementById('stat-attacks').textContent = (
            (s.attacks?.by_status?.done || 0) +
            (s.attacks?.by_status?.failed_ai || 0) +
            (s.attacks?.by_status?.pending_ai || 0)
        ).toLocaleString();
        document.getElementById('stat-attacks-sub').textContent =
            `${s.attacks?.pkd_null_count || 0} missing pKd`;

        document.getElementById('stat-discoveries').textContent = totalDisc.toLocaleString();
        document.getElementById('stat-discoveries-sub').textContent =
            `${novel} novel · ${unchecked} unchecked`;

        document.getElementById('stat-users').textContent = (s.users?.real || 0).toLocaleString();
        document.getElementById('stat-users-sub').textContent = `${s.users?.total || 0} total accounts`;
    },

    renderFailedAttacks(failed) {
        const tbody = document.getElementById('failed-attacks-tbody');
        const countBadge = document.getElementById('failed-count-badge');

        if (countBadge) countBadge.textContent = failed.length;

        if (!failed.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No failed attacks — all pipeline jobs resolved.</td></tr>';
            return;
        }
        tbody.innerHTML = failed.map(a => {
            const rdkit = a.preliminary_rdkit_score != null ? `${Math.round(a.preliminary_rdkit_score * 100)}%` : '—';
            const age = a.created_at ? _reltime(a.created_at) : '—';
            return `<tr>
                <td class="smiles-mono" title="${a.smiles}">${a.smiles}</td>
                <td>${a.target_id}</td>
                <td>${rdkit}</td>
                <td>${age}</td>
                <td><span class="badge badge-failed">failed_ai</span></td>
            </tr>`;
        }).join('');
    },

    renderDiscoveries(recent) {
        const tbody = document.getElementById('discoveries-tbody');
        if (!recent.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No discoveries yet.</td></tr>';
            return;
        }
        tbody.innerHTML = recent.map(d => {
            const pct = Math.round((d.composite_score || 0) * 100);
            const barColor = pct >= 65 ? '#6ee7b7' : pct >= 50 ? '#f5a623' : '#ff6b63';
            const pkdStr = d.pkd != null ? d.pkd.toFixed(2) : '—';
            const statusCls = d.novelty_status === 'novel' ? 'badge-novel'
                            : d.novelty_status === 'unchecked' ? 'badge-unchecked' : 'badge-known';
            const age = d.created_at ? _reltime(d.created_at) : '—';
            return `<tr>
                <td class="smiles-mono" title="${d.canonical_smiles}">${d.canonical_smiles?.substring(0, 28) || '—'}</td>
                <td>${d.target_id}</td>
                <td>
                    <span class="score-bar"><span class="score-bar-fill" style="width:${pct}%;background:${barColor};"></span></span>
                    <span style="color:${barColor}">${pct}%</span>
                </td>
                <td>${pkdStr}</td>
                <td><span class="badge ${statusCls}">${d.novelty_status}</span></td>
                <td style="font-size:0.7rem;color:var(--text-muted)">${age}</td>
            </tr>`;
        }).join('');
    },

    renderDiscoveryBadges(byStatus) {
        const el = document.getElementById('discovery-status-summary');
        if (!el) return;
        el.innerHTML = Object.entries(byStatus).map(([status, cnt]) => {
            const cls = status === 'novel' ? 'badge-novel' : status === 'unchecked' ? 'badge-unchecked' : 'badge-known';
            return `<span class="badge ${cls}" style="margin-right:6px;">${cnt} ${status}</span>`;
        }).join('');
    },

    updateReprocessControls(s) {
        const failedCount = s.attacks?.by_status?.failed_ai || 0;
        const uncheckedCount = s.discoveries?.by_status?.unchecked || 0;
        document.getElementById('mammal-reprocess-count').textContent = failedCount;
        document.getElementById('novelty-reprocess-count').textContent = uncheckedCount;

        const mammalBtn = document.getElementById('btn-mammal-reprocess');
        if (mammalBtn) mammalBtn.disabled = failedCount === 0;

        const noveltyBtn = document.getElementById('btn-novelty-reprocess');
        if (noveltyBtn) noveltyBtn.disabled = uncheckedCount === 0;
    },

    async startMammalReprocess() {
        const targetSel = document.getElementById('mammal-target-filter');
        const limitInput = document.getElementById('mammal-limit');
        const payload = { limit: parseInt(limitInput?.value || '50') };
        if (targetSel?.value) payload.target_id = targetSel.value;

        const btn = document.getElementById('btn-mammal-reprocess');
        btn.disabled = true;
        btn.textContent = 'Starting…';

        try {
            const r = await fetch('/api/v3/internal/reprocess-mammal', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(payload),
            });
            const data = await r.json();
            if (data.job_id) {
                this._trackJob(data.job_id, 'mammal', data.total, 'mammal-progress');
                btn.textContent = `Running (${data.total} attacks)…`;
            } else {
                btn.disabled = false;
                btn.textContent = 'Reprocess MAMMAL';
                this._showToast(data.message || 'Nothing to reprocess');
            }
        } catch (e) {
            btn.disabled = false;
            btn.textContent = 'Reprocess MAMMAL';
            this._showError('Failed to start job: ' + e.message);
        }
    },

    async startNoveltyReprocess() {
        const limitInput = document.getElementById('novelty-limit');
        const payload = { limit: parseInt(limitInput?.value || '100') };

        const btn = document.getElementById('btn-novelty-reprocess');
        btn.disabled = true;
        btn.textContent = 'Starting…';

        try {
            const r = await fetch('/api/v3/internal/reprocess-novelty', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(payload),
            });
            const data = await r.json();
            if (data.job_id) {
                this._trackJob(data.job_id, 'novelty', data.total, 'novelty-progress');
                btn.textContent = `Running (${data.total} rows)…`;
            } else {
                btn.disabled = false;
                btn.textContent = 'Re-check ChEMBL';
                this._showToast(data.message || 'Nothing to reprocess');
            }
        } catch (e) {
            btn.disabled = false;
            btn.textContent = 'Re-check ChEMBL';
            this._showError('Failed to start job: ' + e.message);
        }
    },

    _trackJob(jobId, type, total, progressElId) {
        const progressWrap = document.getElementById(progressElId);
        if (progressWrap) progressWrap.classList.add('visible');

        const intervalId = setInterval(async () => {
            try {
                const r = await fetch(`/api/v3/internal/reprocess-status/${jobId}`);
                const job = await r.json();

                const pct = job.total > 0 ? Math.round(job.done / job.total * 100) : 0;
                const fill = progressWrap?.querySelector('.progress-bar-fill');
                const text = progressWrap?.querySelector('.progress-text');
                if (fill) fill.style.width = pct + '%';
                if (text) text.textContent =
                    `${job.done} / ${job.total} processed · ${job.errors} errors`;

                if (job.status === 'done') {
                    clearInterval(intervalId);
                    delete this.activeJobs[jobId];
                    if (fill) fill.style.background = job.errors > 0 ? '#f5a623' : '#6ee7b7';
                    if (text) text.textContent = `Done: ${job.done - job.errors} succeeded · ${job.errors} failed`;
                    const btnId = type === 'mammal' ? 'btn-mammal-reprocess' : 'btn-novelty-reprocess';
                    const btn = document.getElementById(btnId);
                    if (btn) {
                        btn.textContent = type === 'mammal' ? 'Reprocess MAMMAL' : 'Re-check ChEMBL';
                    }
                    // Reload stats after job finishes
                    setTimeout(() => this.loadStats(), 1500);
                }
            } catch (_) { /* network hiccup */ }
        }, 2000);

        this.activeJobs[jobId] = { type, intervalId };
    },

    _showToast(msg) {
        const el = document.getElementById('admin-toast');
        if (!el) return;
        el.textContent = msg;
        el.style.display = 'block';
        setTimeout(() => { el.style.display = 'none'; }, 4000);
    },

    _showError(msg) {
        const el = document.getElementById('admin-error');
        if (!el) return;
        el.textContent = msg;
        el.style.display = 'block';
        setTimeout(() => { el.style.display = 'none'; }, 6000);
    },
};

function _reltime(isoStr) {
    const diff = Date.now() - new Date(isoStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1)   return 'just now';
    if (mins < 60)  return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24)   return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

document.addEventListener('DOMContentLoaded', () => AdminDash.init());

/* ── State ─────────────────────────────────────────────── */
const BLOB_COLORS = ['c1','c2','c3','c4','c5','c6','c7'];
let currentAudio = null;
let overlayBossId = null;

/* ── Canvas background ─────────────────────────────────── */
function initCanvas() {
    const canvas = document.getElementById('bgCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let W, H, particles;

    function resize() {
        W = canvas.width  = window.innerWidth;
        H = canvas.height = window.innerHeight;
        particles = buildParticles();
    }

    function buildParticles() {
        const count = Math.floor((W * H) / 22000);
        return Array.from({ length: Math.min(count, 40) }, () => makeParticle());
    }

    function makeParticle() {
        const r = 6 + Math.random() * 20;
        return {
            x: Math.random() * W,
            y: Math.random() * H,
            r,
            vx: (Math.random() - 0.5) * 0.3,
            vy: (Math.random() - 0.5) * 0.3,
            spikes: 6 + Math.floor(Math.random() * 5),
            hue: Math.random() * 60 + 160,
            alpha: 0.1 + Math.random() * 0.25,
            rot: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.004,
        };
    }

    function drawSpike(ctx, p) {
        const inner = p.r * 0.52;
        const outer = p.r;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        for (let i = 0; i < p.spikes * 2; i++) {
            const angle = (i / (p.spikes * 2)) * Math.PI * 2;
            const dist  = i % 2 === 0 ? outer : inner;
            const x = Math.cos(angle) * dist;
            const y = Math.sin(angle) * dist;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = `hsla(${p.hue}, 100%, 65%, ${p.alpha})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.fillStyle = `hsla(${p.hue}, 100%, 65%, ${p.alpha * 0.15})`;
        ctx.fill();
        ctx.restore();
    }

    function tick() {
        ctx.clearRect(0, 0, W, H);
        particles.forEach(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.rot += p.rotSpeed;
            if (p.x < -p.r * 2) p.x = W + p.r;
            if (p.x > W + p.r * 2) p.x = -p.r;
            if (p.y < -p.r * 2) p.y = H + p.r;
            if (p.y > H + p.r * 2) p.y = -p.r;
            drawSpike(ctx, p);
        });
        requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resize);
    resize();
    tick();
}

/* ── Screen transitions ────────────────────────────────── */
/* ── Play mode ─────────────────────────────────────────── */
// When true, picking a target launches the Human+Agent race instead of solo play.
window.gcCompeteMode = false;

function initPlayMode() {
    const solo  = document.getElementById('modeSolo');
    const agent = document.getElementById('modeAgent');
    if (!solo || !agent) return;

    function select(competeMode) {
        window.gcCompeteMode = competeMode;
        solo.classList.toggle('active', !competeMode);
        agent.classList.toggle('active', competeMode);
        solo.setAttribute('aria-checked', String(!competeMode));
        agent.setAttribute('aria-checked', String(competeMode));
    }

    solo.addEventListener('click', () => select(false));
    agent.addEventListener('click', () => select(true));
}

/* ── In-game hints toggle ──────────────────────────────── */
function initTutorialToggle() {
    const btn = document.getElementById('menuTutorialToggle');
    if (!btn) return;

    const wins   = window.WINS_COUNT ?? 99;
    const forced = wins < 2;

    // Hints stay on for the first two victories so new players are never left stranded.
    if (forced) {
        btn.querySelector('.gs-menu-label').textContent = 'Hints on while you learn';
        btn.querySelector('.gs-menu-arrow').textContent = '●';
        btn.classList.add('gs-tool-locked');
        btn.disabled = true;
        btn.title = 'In-game hints stay on until you win 2 battles.';
        return;
    }

    const isOn = localStorage.getItem('pathoguide') === 'on';
    _updateToggleLabel(btn, isOn);

    btn.addEventListener('click', () => {
        const nowOn = localStorage.getItem('pathoguide') !== 'on';
        localStorage.setItem('pathoguide', nowOn ? 'on' : 'off');
        _updateToggleLabel(btn, nowOn);
    });
}

function _updateToggleLabel(btn, on) {
    const label = btn.querySelector('.gs-menu-label');
    const arrow = btn.querySelector('.gs-menu-arrow');
    if (label) label.textContent = on ? 'In-game hints: on' : 'In-game hints: off';
    if (arrow) arrow.textContent = on ? '●' : '○';
    btn.classList.toggle('gs-tool-on', on);
    btn.setAttribute('aria-pressed', String(on));
}

/* ── Dossier grid ──────────────────────────────────────── */
function buildDossierGrid() {
    const grid = document.getElementById('bossSelectorGrid');
    if (!grid || !window.BOSSES_JSON) return;
    if (grid.children.length > 0) return; // already built

    const total = window.BOSSES_JSON.length;
    const unlocked = window.BOSSES_JSON.filter(b => b.unlocked).length;
    const countEl = document.getElementById('selectCount');
    if (countEl) countEl.textContent = `${unlocked} / ${total}`;

    window.BOSSES_JSON.forEach((boss, idx) => {
        const locked = !boss.unlocked;
        const blobCls = 'gs-blob-' + BLOB_COLORS[idx % BLOB_COLORS.length];

        const diffLabel = boss.game_level <= 2 ? 'Scientist Jr.' :
                          boss.game_level <= 4 ? 'Research Fellow' :
                          boss.game_level <= 6 ? 'Principal Investigator' : 'Nobel Prize';
        const diffCls = boss.game_level <= 2 ? 'gs-diff-junior' :
                        boss.game_level <= 4 ? 'gs-diff-fellow' :
                        boss.game_level <= 6 ? 'gs-diff-pi' : 'gs-diff-nobel';

        const card = document.createElement('div');
        card.className = 'gs-dossier' + (locked ? ' gs-locked' : '');

        card.innerHTML = `
            <div class="gs-dossier-header">
                <span>FILE #${String(idx + 1).padStart(3, '0')}</span>
                <span class="gs-dossier-status ${locked ? 'gs-status-locked' : 'gs-status-active'}">${locked ? 'CLASSIFIED' : 'ACTIVE'}</span>
            </div>
            <div class="gs-dossier-visual">
                <div class="gs-dossier-scan"></div>
                <div class="gs-dossier-blob ${blobCls}">${boss.game_emoji || '🦠'}</div>
            </div>
            <div class="gs-dossier-body">
                <div class="gs-dossier-name">${boss.game_name || boss.id}</div>
                <div class="gs-dossier-disease">${boss.disease || boss.short_name || ''}</div>
                <div class="gs-dossier-pills">
                    <span class="gs-lvl-pill">LVL ${boss.game_level}</span>
                    <span class="gs-diff-pill ${diffCls}">${diffLabel}</span>
                </div>
            </div>
            ${locked ? `
            <div class="gs-classified-overlay">
                <div class="gs-classified-stamp">CLASSIFIED</div>
                <div class="gs-classified-hint">Beat Level ${boss.game_level - 1} to unlock</div>
            </div>` : ''}
        `;

        if (!locked) {
            card.addEventListener('click', () => openBossOverlay(boss));
        }
        grid.appendChild(card);
    });

    // stagger blob animation
    grid.querySelectorAll('.gs-dossier-blob').forEach((b, i) => {
        b.style.animationDelay = (i * 0.5) + 's';
    });

    _loadCompetitionBanner();
}

async function _loadCompetitionBanner() {
    const container = document.getElementById('competitionBannerArea');
    if (!container) return;
    if (localStorage.getItem('gc_game_mode') === 'offline') {
        container.innerHTML = `
            <div class="gs-comp-banner gs-offline-banner">
                <span class="gs-comp-icon">LOCAL</span>
                <div class="gs-comp-text">
                    <strong>OFFLINE PRACTICE:</strong> target selection and battles use cached/browser-only data when available.
                </div>
            </div>
        `;
        return;
    }
    try {
        const resp = await fetch('/api/v3/game/competitions?active=1');
        const data = await resp.json();
        const active = (data.competitions || []).filter(c => c.is_active);
        if (!active.length) return;
        const comp = active[0];
        const endDate = comp.end_at.substring(0, 16).replace('T', ' ') + ' UTC';
        container.innerHTML = `
            <div class="gs-comp-banner">
                <span class="gs-comp-icon">⚡</span>
                <div class="gs-comp-text">
                    <strong>LIVE COMPETITION:</strong> ${_escComp(comp.name)}
                    <span class="gs-comp-ends">— ends ${endDate}</span>
                </div>
                <a href="/game/competitions" class="gs-comp-link">VIEW →</a>
            </div>
        `;
    } catch { /* silent */ }
}

function _escComp(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/* ── Boss intro overlay ────────────────────────────────── */
function openBossOverlay(boss) {
    overlayBossId = boss.target_id || boss.id;
    const overlay = document.getElementById('bossIntroOverlay');
    const panel   = document.getElementById('bossIntroPanel');
    if (!overlay || !panel) return;

    const knownPct = Math.round((boss.known_drug_score || 0.60) * 100);
    const winPct   = Math.round((boss.win_threshold_easy || 0.70) * 100);

    panel.innerHTML = `
        <span class="gs-intro-emoji">${boss.game_emoji || '🦠'}</span>
        <div class="gs-intro-name">${boss.game_name || boss.id}</div>
        <div class="gs-intro-disease">${boss.disease || ''} · ${boss.short_name || ''}</div>
        <div class="gs-intro-lore">${boss.game_intro || boss.plain_english || 'A dangerous pathogen awaits. Design molecules to defeat it.'}</div>
        <div class="gs-intro-stats">
            <div class="gs-intro-stat">
                <span class="gs-intro-stat-val">${knownPct}%</span>
                <span class="gs-intro-stat-label">Known Drug Score</span>
            </div>
            <div class="gs-intro-stat">
                <span class="gs-intro-stat-val">${winPct}%</span>
                <span class="gs-intro-stat-label">Win Threshold</span>
            </div>
            <div class="gs-intro-stat">
                <span class="gs-intro-stat-val">LVL ${boss.game_level}</span>
                <span class="gs-intro-stat-label">Difficulty</span>
            </div>
        </div>
        <div class="gs-name-entry">
            <div class="gs-name-label">CALL SIGN · LEADERBOARD NAME</div>
            <input type="text" id="overlayPlayerName" class="gs-name-input"
                   placeholder="ANONYMOUS" maxlength="20"
                   autocomplete="off" spellcheck="false">
            <div class="gs-name-hint">Optional · Saved for next session</div>
        </div>
        <div class="gs-mode-choice" role="radiogroup" aria-label="Battle mode">
            <button class="gs-mode-btn active" type="button" data-mode="online" aria-pressed="true">
                <span class="gs-mode-title">Online Verified Battle</span>
                <span class="gs-mode-copy">Official AI scoring, leaderboard, and discovery review.</span>
            </button>
            <button class="gs-mode-btn" type="button" data-mode="offline" aria-pressed="false">
                <span class="gs-mode-title">Offline Practice Arena</span>
                <span class="gs-mode-copy">Browser-only simulation. No backend calls after launch.</span>
            </button>
        </div>
        <div class="gs-run-settings">
            <div class="gs-run-row">
                <label class="gs-run-label" for="gsTurns">⏱ TURNS <b id="gsTurnsVal">10</b></label>
                <input type="range" id="gsTurns" class="gs-run-slider" min="5" max="20" step="1" value="10">
                <div class="gs-run-scale"><span>5</span><span>20</span></div>
            </div>
            <div class="gs-run-row">
                <label class="gs-run-label" for="gsWin">🎯 WIN THRESHOLD <b id="gsWinVal">75%</b></label>
                <input type="range" id="gsWin" class="gs-run-slider" min="70" max="100" step="5" value="75">
                <div class="gs-run-scale"><span>70%</span><span>100%</span></div>
            </div>
            <div class="gs-run-hint">More turns + higher threshold = a longer, harder game.</div>
        </div>
        <div class="gs-intro-btns">
            <button class="gs-cancel-btn" id="overlayCancel">Cancel</button>
            <button class="gs-enter-btn"  id="overlayEnter">⚔ ENTER BATTLE</button>
        </div>
    `;

    overlay.style.display = 'flex';

    const enterBtn = document.getElementById('overlayEnter');
    if (enterBtn) enterBtn.innerHTML = window.gcCompeteMode ? '🤖 COMPETE WITH AGENT' : '⚔ ENTER BATTLE';

    // Run-length controls — restore last choice + live labels
    const turnsInp = document.getElementById('gsTurns');
    const winInp   = document.getElementById('gsWin');
    if (turnsInp) {
        turnsInp.value = localStorage.getItem('gc_turns') || '10';
        const tv = document.getElementById('gsTurnsVal');
        const syncTurns = () => { if (tv) tv.textContent = turnsInp.value; localStorage.setItem('gc_turns', turnsInp.value); };
        turnsInp.addEventListener('input', syncTurns); syncTurns();
    }
    if (winInp) {
        winInp.value = localStorage.getItem('gc_win') || String(Math.min(100, Math.max(70, Math.round(winPct / 5) * 5)));
        const wv = document.getElementById('gsWinVal');
        const syncWin = () => { if (wv) wv.textContent = winInp.value + '%'; localStorage.setItem('gc_win', winInp.value); };
        winInp.addEventListener('input', syncWin); syncWin();
    }

    const nameInp = document.getElementById('overlayPlayerName');
    if (nameInp) nameInp.value = localStorage.getItem('gc_player_name') || '';
    let selectedMode = localStorage.getItem('gc_game_mode') || 'online';
    if (!['online', 'offline'].includes(selectedMode)) selectedMode = 'online';
    const modeBtns = Array.from(panel.querySelectorAll('.gs-mode-btn'));
    const updateModeBtns = () => {
        modeBtns.forEach(btn => {
            const active = btn.dataset.mode === selectedMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    };
    modeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            selectedMode = btn.dataset.mode || 'online';
            localStorage.setItem('gc_game_mode', selectedMode);
            if (selectedMode === 'offline') stopTTS();
            updateModeBtns();
        });
    });
    updateModeBtns();

    document.getElementById('overlayEnter').addEventListener('click', () => {
        const name = (nameInp?.value || '').trim();
        if (name) localStorage.setItem('gc_player_name', name);
        stopTTS();
        const targetId = overlayBossId;
        // Run-length params — apply to both solo and compete.
        const turns = (document.getElementById('gsTurns')?.value) || '10';
        const winPctSel = parseInt((document.getElementById('gsWin')?.value) || '75', 10);
        const runQS = `turns=${turns}&win=${(winPctSel / 100).toFixed(2)}`;
        // Human+Agent race: launch the coop battle (agent auto-picked server-side,
        // or the one stashed in localStorage by a prior pick). No pre-quiz.
        if (window.gcCompeteMode) {
            const pick = localStorage.getItem('gc_selected_agent');
            const agentQS = pick ? `agent=${encodeURIComponent(pick)}&` : '';
            window.location.href = `/game/pathohunt-3d/vs/${targetId}?${agentQS}${runQS}`;
            return;
        }
        // Generate a quiz group ID that links pre-quiz to post-quiz for this run
        const quizGroupId = crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2));
        localStorage.setItem(`gc_quiz_group_${targetId}`, quizGroupId);
        if (selectedMode !== 'offline' && typeof showQuizModal === 'function') {
            const wins  = window.WINS_COUNT ?? 0;
            const level = wins < 3 ? 'easy' : wins < 8 ? 'medium' : 'hard';
            showQuizModal({
                targetId,
                context: 'pre',
                sessionId: quizGroupId,
                level,
                onComplete: () => { window.location.href = `/game/pathohunt-3d/${targetId}?mode=${selectedMode}&${runQS}`; },
            });
        } else {
            window.location.href = `/game/pathohunt-3d/${targetId}?mode=${selectedMode}&${runQS}`;
        }
    });
    document.getElementById('overlayCancel').addEventListener('click', closeOverlay);

    const introText = boss.game_intro || boss.plain_english || '';
    if (introText && selectedMode !== 'offline') playBossIntro(introText.substring(0, 300));
}

function closeOverlay() {
    const overlay = document.getElementById('bossIntroOverlay');
    if (overlay) overlay.style.display = 'none';
    stopTTS();
    overlayBossId = null;
}

/* ── TTS ───────────────────────────────────────────────── */
function stopTTS() {
    if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
    }
}

async function playBossIntro(text) {
    stopTTS();
    try {
        const resp = await fetch('/api/v3/game/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });
        const blob = await resp.blob();
        const audio = new Audio(URL.createObjectURL(blob));
        currentAudio = audio;
        audio.play().catch(() => {});
        audio.onended = () => { currentAudio = null; };
    } catch (e) {}
}

/* ── Init ──────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    initCanvas();
    // The targets are the reason people are here — show them immediately rather than
    // gating them behind a title screen and a menu.
    buildDossierGrid();
    initPlayMode();
    initTutorialToggle();

    const overlay = document.getElementById('bossIntroOverlay');
    if (overlay) {
        overlay.addEventListener('click', e => {
            if (e.target === overlay) closeOverlay();
        });
    }
});

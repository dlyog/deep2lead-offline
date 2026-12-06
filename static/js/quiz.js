/* ── Deep2Lead Knowledge Quiz Modal ─────────────────────── */
/* Usage: showQuizModal({ targetId, context, sessionId, onComplete, level }) */

// Drug-discovery concept cards shown before the post-quiz
const CONCEPT_CARDS = [
    {
        title: "How Drugs Block Pathogens",
        body: "Drugs work by fitting into a protein's active site — like a key in a lock. When your molecule blocks this pocket, the pathogen can't function and is neutralised.",
        term: "Enzyme Inhibition",
        def: "Preventing a protein from doing its job by occupying its active site. Most antiviral drugs (Tamiflu, HIV protease inhibitors) work this way.",
        tags: ["binding", "general"],
    },
    {
        title: "What Makes a Good Drug? (QED)",
        body: "QED (Quantitative Estimate of Drug-likeness) scores a molecule 0–1. High QED means the molecule has the right size, solubility, and chemical properties to behave like a medicine.",
        term: "Drug-likeness",
        def: "A score predicting whether a molecule can be absorbed, distributed, and tolerated by the body. Approved drugs average QED ≈ 0.6–0.8.",
        tags: ["qed", "properties"],
    },
    {
        title: "Lipinski's Rule of Five",
        body: "For a molecule to be absorbed orally it should have: MW < 500 Da, LogP < 5, H-bond donors ≤ 5, H-bond acceptors ≤ 10. Breaking multiple rules usually means the drug won't reach its target.",
        term: "Oral Bioavailability",
        def: "Fraction of a drug that enters circulation after being swallowed. Lipinski's rules predict this without any experiment.",
        tags: ["lipinski", "properties"],
    },
    {
        title: "Synthesis Accessibility (SAS)",
        body: "Even a perfect molecule is useless if chemists can't make it. SAS scores synthesis difficulty 1 (easy) to 10 (near impossible). Most approved drugs score 2–4.",
        term: "SAS Score",
        def: "Synthesis Accessibility Score. High SAS = expensive or impossible to manufacture. Medicinal chemists always balance potency with synthetic feasibility.",
        tags: ["sas", "properties"],
    },
    {
        title: "Molecular Structure & Activity",
        body: "Tiny changes in a molecule — one atom, one ring, one bond — can completely flip its potency. This is why drug discovery requires thousands of experiments: small tweaks have big effects.",
        term: "Structure-Activity Relationship (SAR)",
        def: "The study of how molecular structure changes affect biological activity. SAR guides medicinal chemists to improve potency while maintaining drug-like properties.",
        tags: ["sar", "general"],
    },
    {
        title: "Why Drug Discovery Takes So Long",
        body: "On average 12–15 years and $2.6 billion separate a molecule idea from an approved drug. Only 1 in ~10,000 screened compounds ever reaches a patient — most fail for safety or absorption reasons.",
        term: "Drug Development Pipeline",
        def: "Discovery → preclinical → Phase I/II/III trials → FDA approval. Each stage filters out unsafe or ineffective molecules, with most candidates failing in clinical trials.",
        tags: ["general"],
    },
    {
        title: "The Composite Score Explained",
        body: "In Deep2Lead your score combines QED (45%), SAS ease (30%), Tanimoto similarity to known drugs (15%), and a Lipinski bonus (10%). A score above the known drug benchmark means you found something potentially better.",
        term: "Composite Drug Score",
        def: "A weighted combination of drug-likeness metrics. Beating the known drug's composite score is the win condition — it means your molecule is theoretically a stronger candidate.",
        tags: ["scoring", "general"],
    },
];

window.showQuizModal = async function ({ targetId = '', context = 'pre', sessionId = null,
                                        onComplete = null, level = 'easy' } = {}) {
    const qs = await _fetchQuestions(targetId, context, level);
    if (!qs || qs.length === 0) { onComplete?.(); return; }

    if (context === 'post') {
        // Show learning moment cards first, then quiz
        _renderLearningMoments(targetId, () => _renderModal(qs, context, sessionId, targetId, onComplete));
    } else {
        _renderModal(qs, context, sessionId, targetId, onComplete);
    }
};

async function _fetchQuestions(targetId, context, level) {
    try {
        const params = new URLSearchParams({ context, level });
        if (targetId) params.set('target_id', targetId);
        const resp = await fetch(`/api/v3/quiz/questions?${params}`);
        const data = await resp.json();
        return data.questions || [];
    } catch { return []; }
}

// ── Learning Moments (shown before post-quiz) ─────────────────────────────────
function _renderLearningMoments(targetId, onDone) {
    document.getElementById('gcQuizOverlay')?.remove();

    // Pick 3 concept cards
    const shuffled = [...CONCEPT_CARDS].sort(() => Math.random() - 0.5);
    const cards = shuffled.slice(0, 3);

    const overlay = document.createElement('div');
    overlay.id = 'gcQuizOverlay';
    overlay.className = 'quiz-overlay';
    document.body.appendChild(overlay);

    let idx = 0;

    function render(i) {
        const c = cards[i];
        const panel = document.createElement('div');
        panel.className = 'quiz-panel';
        panel.innerHTML = `
            <div class="quiz-learning-header">
                <span class="quiz-badge quiz-badge-learn">CONCEPT REVIEW ${i + 1} / ${cards.length}</span>
                <span class="quiz-learning-sub">Read before your knowledge check</span>
            </div>
            <div class="quiz-learning-title">${_esc(c.title)}</div>
            <div class="quiz-learning-body">${_esc(c.body)}</div>
            <div class="quiz-learning-term">
                <span class="quiz-term-label">KEY TERM</span>
                <span class="quiz-term-name">${_esc(c.term)}</span>
                <div class="quiz-term-def">${_esc(c.def)}</div>
            </div>
            <div class="quiz-learning-footer">
                <button class="quiz-skip-btn" id="lmSkipAll">Skip all</button>
                <button class="quiz-next-btn" id="lmNext" style="display:block">${i < cards.length - 1 ? 'Next Concept →' : 'Start Knowledge Check →'}</button>
            </div>
        `;
        overlay.innerHTML = '';
        overlay.appendChild(panel);

        document.getElementById('lmNext').addEventListener('click', () => {
            idx++;
            if (idx < cards.length) render(idx);
            else { overlay.remove(); onDone(); }
        });
        document.getElementById('lmSkipAll').addEventListener('click', () => {
            overlay.remove(); onDone();
        });
    }

    render(0);
}

// ── Quiz questions modal ──────────────────────────────────────────────────────
function _renderModal(questions, context, sessionId, targetId, onComplete) {
    document.getElementById('gcQuizOverlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'gcQuizOverlay';
    overlay.className = 'quiz-overlay';
    document.body.appendChild(overlay);

    const label = context === 'post' ? 'POST-GAME KNOWLEDGE CHECK' : 'PRE-GAME WARM-UP';
    overlay._questions = questions;
    const answers = questions.map(() => ({ selected_index: -1, revealed: false }));
    let idx = 0;

    function render(i) {
        const q = questions[i];
        const panel = document.createElement('div');
        panel.className = 'quiz-panel';
        panel.innerHTML = `
            <div class="quiz-header">
                <span class="quiz-badge">${_esc(label)}</span>
                <span class="quiz-progress">Q${i + 1} / ${questions.length}</span>
            </div>
            <div class="quiz-question">${_esc(q.question)}</div>
            <div class="quiz-options" id="quizOptions">
                ${(q.options || []).map((opt, oi) =>
                    `<button class="quiz-option" data-idx="${oi}">${_esc(opt)}</button>`
                ).join('')}
            </div>
            <div class="quiz-explanation" id="quizExplanation"></div>
            <div class="quiz-footer">
                <div>
                    <button class="quiz-skip-btn" id="quizSkip">Skip all</button>
                    <button class="quiz-reveal-btn" id="quizReveal">View Answer & Explanation</button>
                </div>
                <button class="quiz-next-btn" id="quizNext" style="display:none">
                    ${i < questions.length - 1 ? 'Next →' : 'See Results'}
                </button>
            </div>
            ${window.USER_IS_REAL ? `
            <div class="quiz-chat-hint">
                💬 <button class="quiz-chat-link" id="quizAskChat">Ask the Help Bot for more</button>
            </div>` : ''}
        `;
        overlay.innerHTML = '';
        overlay.appendChild(panel);

        // Restore previous answer if navigating back
        if (answers[i].selected_index >= 0) {
            _applyAnswer(panel, q, answers[i].selected_index, answers[i].selected_index === q.correct_index);
        } else if (answers[i].revealed) {
            _revealAnswer(panel, q);
        }

        panel.querySelectorAll('.quiz-option').forEach(btn => {
            btn.addEventListener('click', () => {
                if (answers[i].selected_index >= 0 || answers[i].revealed) return;
                const sel = parseInt(btn.dataset.idx, 10);
                answers[i].selected_index = sel;
                _applyAnswer(panel, q, sel, sel === q.correct_index);
            });
        });

        document.getElementById('quizReveal').addEventListener('click', () => {
            if (answers[i].selected_index >= 0) return;
            answers[i].revealed = true;
            _revealAnswer(panel, q);
        });

        document.getElementById('quizSkip').addEventListener('click', () => {
            overlay.remove();
            onComplete?.();
        });

        document.getElementById('quizNext').addEventListener('click', () => {
            idx++;
            if (idx < questions.length) render(idx);
            else _reflectionStep(answers, questions, context, sessionId, targetId, panel, onComplete, overlay);
        });

        document.getElementById('quizAskChat')?.addEventListener('click', () => {
            if (typeof openHelpChat !== 'function') return;
            // Pass the current quiz question text + any selected/correct option as
            // context to the chatbot so it answers immediately.
            const correctOpt = (q.options || [])[q.correct_index];
            const hint = correctOpt ? ` (The correct answer is "${correctOpt}" — explain why in plain language.)` : '';
            openHelpChat(`Quiz question: ${q.question}${hint}`);
        });
    }

    render(0);
}

function _applyAnswer(panel, q, sel, isCorrect) {
    const opts = panel.querySelectorAll('.quiz-option');
    opts.forEach((b, i) => {
        b.classList.toggle('correct', i === q.correct_index);
        b.classList.toggle('wrong', i === sel && !isCorrect);
        b.disabled = true;
    });
    const expEl = document.getElementById('quizExplanation');
    if (expEl) {
        expEl.innerHTML = `
            <div class="quiz-result-tag ${isCorrect ? 'correct' : 'wrong'}">${isCorrect ? '✓ CORRECT' : '✗ INCORRECT'}</div>
            ${_esc(q.explanation || '')}
        `;
        expEl.classList.add('visible');
    }
    document.getElementById('quizReveal').style.display = 'none';
    document.getElementById('quizNext').style.display = 'block';
}

function _revealAnswer(panel, q) {
    const opts = panel.querySelectorAll('.quiz-option');
    opts.forEach((b, i) => { b.classList.toggle('correct', i === q.correct_index); b.disabled = true; });
    const expEl = document.getElementById('quizExplanation');
    if (expEl) {
        expEl.innerHTML = `
            <div class="quiz-result-tag" style="color:#f59e0b;">→ ANSWER REVEALED</div>
            ${_esc(q.explanation || '')}
        `;
        expEl.classList.add('visible');
    }
    document.getElementById('quizReveal').style.display = 'none';
    document.getElementById('quizNext').style.display = 'block';
}

// ── Reflection step (after questions, before summary) ─────────────────────────
function _reflectionStep(answers, questions, context, sessionId, targetId, panel, onComplete, overlay) {
    const targetLabel = (targetId || 'drug discovery').replace(/_/g, ' ');
    const reflPanel = document.createElement('div');
    reflPanel.className = 'quiz-panel';
    reflPanel.innerHTML = `
        <div class="quiz-header">
            <span class="quiz-badge quiz-badge-reflect">REFLECTION</span>
            <span class="quiz-ai-badge">🤖 AI Scoring</span>
        </div>
        <div class="quiz-question">In your own words, what's one thing you learned about <em>${_esc(targetLabel)}</em> or drug discovery today?</div>
        <textarea class="quiz-reflection-input" id="quizReflectionText" placeholder="Write anything — your thoughts, what surprised you, a concept that clicked..." maxlength="500" rows="4"></textarea>
        <div class="quiz-reflection-hint">Your response will be scored by AI (0–3 bonus points). Specific, thoughtful answers score higher.</div>
        <div class="quiz-footer" style="margin-top:12px;">
            <button class="quiz-skip-btn" id="reflSkip">Skip</button>
            <button class="quiz-next-btn" id="reflSubmit" style="display:block">Submit &amp; See Results</button>
        </div>
    `;
    overlay.innerHTML = '';
    overlay.appendChild(reflPanel);

    document.getElementById('reflSkip').addEventListener('click', () => {
        _submitAndSummary(answers, context, sessionId, targetId, null, reflPanel, onComplete, overlay);
    });

    document.getElementById('reflSubmit').addEventListener('click', async () => {
        const text = document.getElementById('quizReflectionText')?.value.trim() || '';
        const btn = document.getElementById('reflSubmit');
        btn.disabled = true;
        btn.textContent = 'Scoring...';
        _submitAndSummary(answers, context, sessionId, targetId, text || null, reflPanel, onComplete, overlay);
    });
}

// ── Score submission + summary ────────────────────────────────────────────────
async function _submitAndSummary(answers, context, sessionId, targetId, reflectionText, panel, onComplete, overlay) {
    const realAnswers = answers
        .map((a, i) => ({ question_id: answers[i]._qid || (panel._questions || [])[i]?.id, selected_index: a.selected_index }))
        .filter(a => a.selected_index >= 0 && a.question_id);

    // Re-build with question ids from the original questions array stored on overlay
    const qs = overlay._questions || [];
    const answersWithIds = answers.map((a, i) => ({
        question_id: qs[i]?.id,
        selected_index: a.selected_index,
    })).filter(a => a.selected_index >= 0 && a.question_id);

    let result = { score: 0, total: answersWithIds.length, xp_earned: 0 };
    if (answersWithIds.length > 0) {
        try {
            const resp = await fetch('/api/v3/quiz/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ answers: answersWithIds, context, session_id: sessionId }),
            });
            result = await resp.json();
        } catch { /* show summary anyway */ }
    }

    // AI-score reflection if provided
    let reflResult = null;
    if (reflectionText) {
        try {
            const rResp = await fetch('/api/v3/quiz/score-reflection', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: reflectionText, target_id: targetId }),
            });
            if (rResp.ok) reflResult = await rResp.json();
        } catch { /* skip */ }
    }

    // Fetch pre/post improvement if post-quiz
    let improvementHtml = '';
    if (context === 'post' && sessionId) {
        try {
            const impResp = await fetch(`/api/v3/quiz/improvement?session_id=${encodeURIComponent(sessionId)}`);
            if (impResp.ok) {
                const imp = await impResp.json();
                if (imp.pre && imp.post) {
                    const delta = imp.delta;
                    const arrow = delta > 0 ? '↑' : delta < 0 ? '↓' : '→';
                    const color = delta > 0 ? '#3fb950' : delta < 0 ? '#f87171' : '#94a3b8';
                    const msg   = delta > 0 ? `+${delta} improvement!` : delta < 0 ? `${delta} — keep practicing` : 'Same score — consistent!';
                    improvementHtml = `
                        <div class="quiz-improvement">
                            <div class="quiz-improvement-label">LEARNING PROGRESS</div>
                            <div class="quiz-improvement-row">
                                <span class="quiz-imp-pre">Pre&nbsp;${imp.pre.correct}/${imp.pre.total}</span>
                                <span class="quiz-imp-arrow">${arrow}</span>
                                <span class="quiz-imp-post">Post&nbsp;${imp.post.correct}/${imp.post.total}</span>
                                <span class="quiz-imp-delta" style="color:${color}">${msg}</span>
                            </div>
                        </div>`;
                }
            }
        } catch { /* skip */ }
    }

    // Reflection score block
    let reflHtml = '';
    if (reflResult) {
        const starColors = ['#666', '#f59e0b', '#f59e0b', '#3fb950'];
        const stars = '★'.repeat(reflResult.score) + '☆'.repeat(3 - reflResult.score);
        reflHtml = `
            <div class="quiz-refl-result">
                <div class="quiz-refl-header">
                    <span class="quiz-ai-badge">🤖 AI Scoring</span>
                    <span class="quiz-refl-stars" style="color:${starColors[reflResult.score] || '#f59e0b'}">${stars}</span>
                    <span class="quiz-refl-pts">+${reflResult.score} pts</span>
                </div>
                <div class="quiz-refl-feedback">${_esc(reflResult.feedback || '')}</div>
            </div>`;
    }

    const totalBonus = reflResult?.score || 0;
    const totalXp = (result.xp_earned || 0) + totalBonus * 10;

    panel.innerHTML = `
        <div class="quiz-summary">
            <div class="quiz-badge" style="display:inline-block;margin-bottom:8px;">RESULTS</div>
            <div class="quiz-summary-score">${result.score} / ${result.total || qs.length}</div>
            <div class="quiz-summary-label">CORRECT ANSWERS</div>
            ${totalXp > 0
                ? `<div class="quiz-summary-xp">+${totalXp} XP earned 🧬</div>`
                : `<div class="quiz-summary-xp" style="opacity:0.5">Keep playing to improve! 💪</div>`}
            ${reflHtml}
            ${improvementHtml}
            <div class="quiz-chat-hint" style="margin-bottom:16px;">
                💬 <button class="quiz-chat-link" id="summaryAskChat">Ask the Help Bot to explain anything</button>
            </div>
            <button class="quiz-done-btn" id="quizDone">CONTINUE</button>
        </div>
    `;

    document.getElementById('summaryAskChat')?.addEventListener('click', () => {
        if (typeof openHelpChat === 'function') openHelpChat();
    });

    document.getElementById('quizDone').addEventListener('click', () => {
        overlay.remove();
        onComplete?.();
    });
}

function _esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

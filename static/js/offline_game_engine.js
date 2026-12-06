/**
 * offline_game_engine.js
 * Browser-only practice engine for Deep2Lead battles.
 * This module must not call fetch(). It exists so Offline Practice Arena can run
 * after PWA install without backend, LLM, MAMMAL, auth, leaderboard, or sync calls.
 */
(function () {
    const STORE_KEY = 'gc_offline_runs_v1';

    const STARTERS = [
        'CC(=O)OC1=CC=CC=C1C(=O)O',
        'CC(C)CC1=CC=C(C=C1)C(C)C(=O)O',
        'CN1C=NC2=C1C(=O)N(C(=O)N2C)C',
        'CCOC(=O)C1=CC=CC=C1N',
        'CCN(CC)CCOC(=O)C1=CC=CC=C1',
    ];

    const FRAGMENTS = ['N', 'O', 'Cl', 'F', 'C(=O)N', 'CO', 'CN', 'C1=CC=CC=C1'];

    function hashString(input) {
        let h = 2166136261;
        const s = String(input || '');
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function rng(seed) {
        let x = hashString(seed) || 1;
        return function () {
            x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
            return ((x >>> 0) / 4294967296);
        };
    }

    function clamp(v, min, max) {
        return Math.max(min, Math.min(max, v));
    }

    function countMatches(smiles, re) {
        return (String(smiles || '').match(re) || []).length;
    }

    function estimateProperties(smiles, targetId) {
        const s = String(smiles || '');
        const len = s.length;
        const rings = countMatches(s, /\d/g) / 2;
        const aromatic = countMatches(s, /[cnops]/g);
        const hetero = countMatches(s, /[NOSPFClBr]/g);
        const donors = countMatches(s, /[NO]/g);
        const halogens = countMatches(s, /Cl|Br|F/g);
        const branches = countMatches(s, /\(/g);
        const mw = clamp(120 + len * 5.2 + rings * 18 + halogens * 22, 90, 780);
        const logp = clamp(0.6 + rings * 0.55 + aromatic * 0.08 + halogens * 0.32 - hetero * 0.10, -1.2, 7.5);
        const sas = clamp(2.0 + branches * 0.32 + rings * 0.45 + Math.max(0, len - 70) * 0.035, 1.0, 9.5);
        const lipinski = mw <= 500 && logp <= 5 && donors <= 10;
        const qed = clamp(
            0.82
            - Math.abs(mw - 360) / 680
            - Math.max(0, logp - 3.2) * 0.07
            - Math.max(0, sas - 4.2) * 0.035
            + Math.min(0.08, hetero * 0.012),
            0.12,
            0.94
        );
        const targetBias = (hashString(`${targetId}:${s}`) % 17) / 100;
        const bindingProxy = clamp(
            0.34
            + Math.min(0.16, rings * 0.035)
            + Math.min(0.12, hetero * 0.014)
            + Math.min(0.08, aromatic * 0.008)
            - Math.max(0, logp - 5) * 0.08
            - Math.max(0, sas - 6) * 0.035
            + targetBias,
            0.12,
            0.90
        );
        const composite = clamp(bindingProxy * 0.50 + qed * 0.32 + (1 - (sas - 1) / 9) * 0.18, 0.10, 0.92);
        return {
            rdkit_score: composite,
            composite_score: composite,
            qed,
            sas,
            logp,
            mw,
            lipinski_pass: lipinski,
            tanimoto: clamp(0.25 + (hashString(s) % 45) / 100, 0.20, 0.82),
            pkd: null,
        };
    }

    function mutateSmiles(seed, targetId, index) {
        const base = seed || STARTERS[index % STARTERS.length];
        const rand = rng(`${targetId}:${base}:${index}:${Date.now() >> 12}`);
        let s = base;
        const frag = FRAGMENTS[Math.floor(rand() * FRAGMENTS.length)];
        if (s.length > 72 && rand() < 0.55) {
            s = s.slice(0, Math.max(18, Math.floor(s.length * (0.72 + rand() * 0.12))));
        } else if (rand() < 0.45) {
            s += frag;
        } else if (s.includes('C') && rand() < 0.7) {
            s = s.replace('C', frag.startsWith('C') ? frag : 'C' + frag);
        } else {
            s = STARTERS[Math.floor(rand() * STARTERS.length)];
        }
        return s.replace(/\s+/g, '');
    }

    function molName(smiles, index) {
        return `LOCAL-${(hashString(smiles) % 9000 + 1000).toString()}-${index + 1}`;
    }

    function generateCandidates(opts = {}) {
        const targetId = opts.targetId || 'target';
        const seed = opts.seed || opts.starterSmiles || STARTERS[0];
        const count = opts.count || 5;
        const seen = new Set();
        const out = [];
        for (let i = 0; out.length < count && i < count * 5; i++) {
            const smiles = mutateSmiles(seed, targetId, i);
            if (!smiles || seen.has(smiles)) continue;
            seen.add(smiles);
            const props = estimateProperties(smiles, targetId);
            out.push({
                smiles,
                name: molName(smiles, i),
                composite: props.composite_score,
                qed: props.qed,
                sas: props.sas,
                logp: props.logp,
                mw: props.mw,
                lipinski: props.lipinski_pass,
                offline: true,
            });
        }
        return out;
    }

    function scoreAttack(opts = {}) {
        const targetId = opts.targetId || 'target';
        const smiles = opts.smiles || '';
        const props = estimateProperties(smiles, targetId);
        const damage = Math.max(0, Math.round(props.composite_score * 110));
        return {
            local_attack_id: `offline-${Date.now()}-${hashString(smiles).toString(16)}`,
            ai_status: 'offline_simulated',
            damage,
            best_smiles: smiles,
            best_props: props,
            preliminary: props,
            is_new_best: false,
            offline: true,
            message: 'Browser-only practice simulation. Official binding requires Online Verified mode.',
        };
    }

    function loadRuns() {
        try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); }
        catch (_) { return []; }
    }

    function saveRunSummary(summary) {
        const runs = loadRuns();
        runs.unshift({ ...summary, savedAt: Date.now() });
        localStorage.setItem(STORE_KEY, JSON.stringify(runs.slice(0, 20)));
    }

    window.OfflineDeep2Lead = {
        generateCandidates,
        scoreAttack,
        estimateProperties,
        saveRunSummary,
        loadRuns,
    };
})();

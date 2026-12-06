// Global audio manager — pre-cached TTS, pause/resume, mute
const audioMgr = {
    current: null,
    cache: {},      // key -> Blob (pre-generated)
    paused: false,  // soft pause — audio can resume
    muted: true,    // hard mute — off by default; user enables via story screen toggle

    // Play a raw blob immediately
    play(blob) {
        this.stop();
        if (this.muted || this.paused) return;
        const audio = new Audio(URL.createObjectURL(blob));
        this.current = audio;
        audio.play().catch(() => {});
        audio.onended = () => { this.current = null; };
    },

    // Play from pre-generated cache
    playKey(key) {
        const blob = this.cache[key];
        if (blob) this.play(blob);
    },

    // Pre-generate a batch of clips in parallel: { key: 'text', ... }
    async preload(clips) {
        const entries = Object.entries(clips).filter(([, t]) => t && t.length > 0);
        await Promise.allSettled(entries.map(async ([key, text]) => {
            try {
                const r = await fetch('/api/v3/game/tts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: String(text).substring(0, 300) })
                });
                if (r.ok) this.cache[key] = await r.blob();
            } catch (_) {}
        }));
    },

    stop() {
        if (this.current) { this.current.pause(); URL.revokeObjectURL(this.current.src); this.current = null; }
    },

    // Soft pause — click button to resume
    pause() {
        this.paused = true;
        if (this.current && !this.current.paused) this.current.pause();
        this._updateBtn();
    },

    // Resume from soft pause
    resume() {
        this.paused = false;
        if (this.current && this.current.paused && !this.muted) this.current.play().catch(() => {});
        this._updateBtn();
    },

    togglePause() { this.paused ? this.resume() : this.pause(); },

    // Hard mute (M key)
    toggleMute() {
        this.muted = !this.muted;
        if (this.muted) this.stop();
        this._updateBtn();
    },

    // Backward-compat (button click → pause toggle)
    toggle() { this.togglePause(); },

    _updateBtn() {
        const btn = document.getElementById('btnMute');
        if (!btn) return;
        if (this.muted)        { btn.textContent = '🔇'; btn.title = 'Unmute (M)'; }
        else if (this.paused)  { btn.textContent = '⏸️'; btn.title = 'Resume audio'; }
        else                   { btn.textContent = '🔊'; btn.title = 'Pause audio (M = mute)'; }
    }
};

const BOSS_PROFILES = {
    influenza_na: {
        color: 0x4488ff, emissive: 0x001133, secondaryColor: 0x88aaff,
        buildMesh: () => {
            const geo = new THREE.IcosahedronGeometry(5, 1);
            return new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0x4488ff, emissive: 0x001133, flatShading: true }));
        },
        rotY: 0.012, rotX: 0.006, idleAnim: 'pulse', sporeColor: 0x4488ff,
    },
    covid19_mpro: {
        color: 0xff6600, emissive: 0x330a00,
        buildMesh: () => {
            const g = new THREE.Group();
            g.add(new THREE.Mesh(new THREE.TorusKnotGeometry(4, 1.2, 120, 16), new THREE.MeshPhongMaterial({ color: 0xff6600, emissive: 0x330a00, flatShading: true })));
            for (let i = 0; i < 8; i++) {
                const spike = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2, 6), new THREE.MeshPhongMaterial({ color: 0xffaa44, emissive: 0x220000 }));
                const a = (i / 8) * Math.PI * 2;
                spike.position.set(Math.cos(a) * 6.5, Math.sin(a) * 6.5, 0);
                spike.lookAt(0, 0, 0); spike.rotateX(Math.PI / 2);
                g.add(spike);
            }
            return g;
        },
        rotY: 0.018, rotX: 0.004, idleAnim: 'spin', sporeColor: 0xff6600,
    },
    hiv_protease: {
        color: 0xff2222, emissive: 0x330000,
        buildMesh: () => {
            const g = new THREE.Group();
            [[0,0,0],[5,3,0],[-5,3,0],[5,-3,0],[-5,-3,0]].forEach(([x,y,z], i) => {
                const m = new THREE.Mesh(new THREE.OctahedronGeometry(i===0?3.5:2, 0),
                    new THREE.MeshPhongMaterial({ color: i===0?0xff2222:0xff4444, emissive: 0x330000, wireframe: i>0 }));
                m.position.set(x,y,z); g.add(m);
            });
            return g;
        },
        rotY: 0.01, rotX: 0.008, idleAnim: 'orbit', sporeColor: 0xff2222,
    },
    egfr_kinase: {
        color: 0xaa44ff, emissive: 0x110033,
        buildMesh: () => {
            const g = new THREE.Group();
            g.add(new THREE.Mesh(new THREE.TorusGeometry(4, 1.2, 16, 32), new THREE.MeshPhongMaterial({ color: 0xaa44ff, emissive: 0x110033 })));
            const r2 = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.25, 8, 32), new THREE.MeshPhongMaterial({ color: 0xdd88ff, wireframe: true }));
            r2.rotation.x = Math.PI / 3; g.add(r2);
            const r3 = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.15, 8, 32), new THREE.MeshPhongMaterial({ color: 0xcc66ff, wireframe: true }));
            r3.rotation.x = -Math.PI / 4; r3.rotation.y = Math.PI / 6; g.add(r3);
            return g;
        },
        rotY: 0.016, rotX: 0.004, idleAnim: 'spin', sporeColor: 0xaa44ff,
    },
    braf_v600e: {
        color: 0xffcc00, emissive: 0x221100,
        buildMesh: () => {
            const geo = new THREE.BoxGeometry(7,7,7,3,3,3);
            const pos = geo.attributes.position;
            for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i)+(Math.random()-.5)*2.5, pos.getY(i)+(Math.random()-.5)*2.5, pos.getZ(i)+(Math.random()-.5)*2.5);
            geo.computeVertexNormals();
            return new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0xffcc00, emissive: 0x221100, flatShading: true }));
        },
        rotY: 0.009, rotX: 0.018, idleAnim: 'twitch', sporeColor: 0xffcc00,
    },
    sirt1: {
        color: 0xcccccc, emissive: 0x222222,
        buildMesh: () => new THREE.Mesh(new THREE.TorusKnotGeometry(4.5, 0.8, 200, 20, 2, 3), new THREE.MeshPhongMaterial({ color: 0xcccccc, emissive: 0x222222, transparent: true, opacity: 0.85 })),
        rotY: 0.006, rotX: 0.002, idleAnim: 'float', sporeColor: 0xaaaaaa,
    },
    cdk2: {
        color: 0xff4400, emissive: 0x220000,
        buildMesh: () => {
            const g = new THREE.Group();
            g.add(new THREE.Mesh(new THREE.CylinderGeometry(3,3,8,8), new THREE.MeshPhongMaterial({ color: 0xff4400, emissive: 0x220000, flatShading: true })));
            g.userData.orbs = [];
            for (let i = 0; i < 4; i++) {
                const orb = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), new THREE.MeshPhongMaterial({ color: 0xff6600, emissive: 0x110000 }));
                const angle = (i / 4) * Math.PI * 2;
                orb.position.set(Math.cos(angle)*7, 0, Math.sin(angle)*7);
                g.add(orb);
                g.userData.orbs.push({ mesh: orb, angle, speed: 0.025 });
            }
            return g;
        },
        rotY: 0.02, rotX: 0, idleAnim: 'timer', sporeColor: 0xff4400,
    },
};
BOSS_PROFILES.default = BOSS_PROFILES.covid19_mpro;

const THEMES = {
    jungle: { bg: 0x000a1a, fog: 0x000a1a, floor: 0x002233, env: 0x00ff88, name: "BIO_JUNGLE_7" },
    space:  { bg: 0x000000, fog: 0x050010, floor: 0x110022, env: 0xffffff, name: "ORBITAL_VOID" },
    sky:    { bg: 0x87ceeb, fog: 0xb0e2ff, floor: 0xffffff, env: 0xffffff, name: "STRATOSPHERE" },
    ocean:  { bg: 0x001a2e, fog: 0x002b4d, floor: 0x004d80, env: 0x00f2ff, name: "ABYSS_TRENCH" },
    desert: { bg: 0x2e1a00, fog: 0x4d2b00, floor: 0x804d00, env: 0xffcc00, name: "SILICA_DUNE" },
    city:   { bg: 0x050505, fog: 0x111111, floor: 0x222222, env: 0xff00ff, name: "NEON_METRO" },
};

const DIFFICULTY = {
    easy:   { speedMin: 0.015, speedMax: 0.04,  smallDmg: 5,   largeDmg: 10,  largeHealth: 1, spawnRate: 6000 },
    normal: { speedMin: 0.06,  speedMax: 0.15,  smallDmg: 10,  largeDmg: 20,  largeHealth: 2, spawnRate: 4000 },
    hard:   { speedMin: 0.25,  speedMax: 0.5,   smallDmg: 25,  largeDmg: 50,  largeHealth: 3, spawnRate: 2500 },
};

function molCodename(smiles) {
    let h = 0;
    for (let c of smiles) h = (h * 31 + c.charCodeAt(0)) & 0xffffffff;
    const p = ["CX","DL","VK","MX","BT","ZR","PH","QL"][(h >>> 0) % 8];
    return `${p}-${((h >>> 0) % 9000) + 1000}`;
}

function toStars(val, max) {
    const stars = Math.round((val / (max || 1)) * 5);
    return '★'.repeat(Math.max(0, stars)) + '☆'.repeat(Math.max(0, 5 - stars));
}

function sasToStars(sas) {
    return toStars(1 - (sas - 1) / 9, 1);
}

const DOCKING_FACTS = [
    { title: "How Molecular Docking Works", body: "Your molecule is being computationally fitted into the pathogen's active site — like a key into a lock. The docking score predicts how tightly it binds.", term: "Binding Affinity", def: "How strongly a drug sticks to its target protein. Measured in Ki or IC50 — lower values mean tighter binding and stronger inhibition of the pathogen." },
    { title: "Lipinski's Rule of 5", body: "Good oral drugs follow 5 rules: MW < 500 Da, LogP < 5, H-bond donors ≤ 5, acceptors ≤ 10. Violating these often predicts poor absorption through the gut wall.", term: "Bioavailability", def: "The fraction of a drug that reaches the bloodstream after oral dosing. Poor bioavailability = drug never reaches its target, no matter how potent it is." },
    { title: "QED — Drug-likeness Score", body: "QED (Quantitative Estimate of Drug-likeness) scores molecules 0–1. Aspirin ≈ 0.55, Ibuprofen ≈ 0.73. Above 0.6 is considered strongly drug-like.", term: "Drug-likeness", def: "A composite score of molecular properties predicting oral drug potential. The higher the QED, the more likely the molecule behaves like a real medicine." },
    { title: "Synthesis Accessibility", body: "A brilliant molecule is useless if chemists can't make it. SAS scores synthesis difficulty 1 (trivial) to 10 (near impossible). Simple ring systems score lower — aim for ≤ 4.", term: "SAS Score", def: "Synthesis Accessibility Score (1–10). Most approved drugs score 2–4. Complex or rare bond patterns push the score up and make manufacturing harder." },
    { title: "ADMET — Beyond Binding", body: "Even a perfect binder can fail if it's toxic, unstable in the body, or excreted too fast. Over 90% of drug candidates fail in clinical trials — mostly due to ADMET failures, not potency.", term: "ADMET", def: "Absorption, Distribution, Metabolism, Excretion, Toxicity. Five key properties that determine whether a drug actually works safely in a living patient." },
    { title: "Structure–Activity Relationship", body: "Tiny changes to a molecule can completely change its potency. Adding one fluorine atom, flipping a ring, or changing a linker can make or break a drug candidate.", term: "SAR", def: "Structure–Activity Relationship: the study of how molecular structure changes affect biological activity. The core tool used by medicinal chemists every day." },
    { title: "The Active Site Pocket", body: "The pathogen's protein has a precise 3D pocket lined with amino acids. Your molecule must complement its shape and charge to lock in and block the enzyme.", term: "Active Site", def: "The specific region of a protein where a drug binds. Blocking it can halt the pathogen's critical function — this is the goal of all enzyme inhibitor drugs." },
    { title: "Real Drug Discovery", body: "Tamiflu (Oseltamivir) took 10+ years and ~$1 billion to develop before it could block Influenza NA. In this game you're compressing that entire journey into seconds!", term: "Drug Discovery Timeline", def: "On average, 12–15 years and $2.6 billion separate an idea from an approved drug. Only 1 in ~10,000 screened compounds ever reaches a patient." },
];

function getAttackMsg(composite, bossName, isNewBest) {
    const nb = isNewBest ? ' 🏆 New best!' : '';
    if (composite >= 0.80) return `Perfect strike! Your molecule nearly perfectly blocks ${bossName}.${nb}`;
    if (composite >= 0.70) return `Excellent hit! Better than known drugs against ${bossName}.${nb}`;
    if (composite >= 0.60) return `Good hit! The molecule shows real therapeutic potential.${nb}`;
    if (composite >= 0.50) return `Moderate hit. Keep improving molecular properties.${nb}`;
    if (composite >= 0.40) return `Weak hit. Try a different molecular structure.`;
    return `Minimal effect. The pathogen barely noticed. Keep experimenting!`;
}

class PathoHunt3D {
    constructor() {
        this.container = document.getElementById('gameViewport');
        this.canvas = document.getElementById('render-canvas');
        this.scene = null; this.camera = null; this.renderer = null;
        this.monster = null; this.envGroup = null;
        this.projectiles = []; this.explosions = []; this.obstacles = [];
        this.bossHP = window.GAME_INITIAL_HP || 300;
        this.bossInitialHP = window.GAME_INITIAL_HP || 300;
        this.playerHP = 1000;
        this.sessionId = null;
        const urlMode = new URLSearchParams(window.location.search).get('mode');
        const storedMode = localStorage.getItem('gc_game_mode');
        this.playMode = urlMode || storedMode || 'online';
        if (!['online', 'offline'].includes(this.playMode)) this.playMode = 'online';
        localStorage.setItem('gc_game_mode', this.playMode);
        this.isOfflinePractice = this.playMode === 'offline';
        this.isGameOver = false;
        this.attackLocked = false;
        this.deckSize = this.isOfflinePractice ? 5 : 3;
        this.maxPendingAi = this.isOfflinePractice ? 3 : (window.GC_ATTACK_CAPACITY || 3);
        this.currentDeck = [];
        this.selectedCardIdx = 0;
        this.selectedSmiles = window.GAME_STARTER_SMILES || '';
        this.selectedMolName = 'SEED';
        this.selectedMolScore = 0;
        // Seed from community best so the AI mutates the strongest known molecule
        const commSeed = window.GAME_COMMUNITY_SEED || '';
        const commScore = window.GAME_COMMUNITY_SEED_SCORE || 0;
        this.bestScore = commScore;
        this.bestConfirmedSmiles = commSeed || null;
        this.bestConfirmedMolName = commSeed ? 'Community Best' : null;
        this._isCommunitySeed = !!commSeed;
        this.knownScore = window.GAME_KNOWN_SCORE || 0.60;
        // Win threshold: player-chosen score (GAME_WIN_SCORE, 0.70–1.0) or default known+5%.
        this.winThreshold = (window.GAME_WIN_SCORE && window.GAME_WIN_SCORE > 0)
            ? window.GAME_WIN_SCORE : this.knownScore + 0.05;
        this.attackCount = 0;
        this.maxFires = window.GAME_MAX_FIRES || 10;   // player-chosen run length (5–20), default 10
        this.firesSubmitted = 0;     // increments on each launch (resolved+pending)
        this.journeyDots = [];       // [{composite, molName}]
        this.consecutiveLowScores = 0;  // hint system trigger
        this.scienceCardTimer = null;
        this.mouse = new THREE.Vector2();
        this.raycaster = new THREE.Raycaster();
        this.isAiming = false;
        this.targetPoint = new THREE.Vector3();
        this.spawnTimer = null;
        this.wonMolecule = null;
        this.bossProfile = BOSS_PROFILES[window.GAME_BOSS_ID] || BOSS_PROFILES.default;

        // Real-game state
        this.keys = {};
        this.playerShipX = 0;
        this.playerShipY = -7;   // vertical position (up/down)
        this.playerShip = null;
        this.bossTargetX = 0;
        this.bossTargetY = 5;
        this.bossMoveTimer = 0;
        this.safeObjects = [];
        this.safeSpawnTimer = null;
        this.comboCount = 0;
        this.gameStarted = false;
        this.lastFrameTime = Date.now();
        this.fireReady = true;
        this.fireCooldown = 800;
        this.attackTimeoutMs = 115000;
        this._warned300 = false;
        this._warned150 = false;

        // Dodge system
        this.bossEvasionMode = false;
        this.bossEvadeTimer = 0;
        this.dodgeCooldown = false;

        // Run timer
        this.runStartTime = null;
        this.runTimerInterval = null;

        // Phase / mutation / outbreak / pinning / notebook
        this.bossPhase = 0;
        this.pinnedSmiles = null;
        this.outbreakMode = false;
        this.outbreakTimeLeft = 480;
        this.outbreakTimer = null;
        this.attackLog = [];       // [{n, composite, molName}]
        this.totalRp = 0;

        // Async attack card state tracking (Phase 1)
        // pendingBySlot: slotIdx → attackId — used to style deck cards while Commander reviews
        this.pendingBySlot = new Map();
        this.assaySlots = [];
        this.pendingAiCount = 0;
        this.firedCardIdx = 0;

        this.init();
    }

    async init() {
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(75, this.container.clientWidth / this.container.clientHeight, 0.1, 1000);
        this.camera.position.set(0, 5, 45);
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.canvas.appendChild(this.renderer.domElement);
        this.envGroup = new THREE.Group();
        this.scene.add(this.envGroup);
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.4));
        const light = new THREE.PointLight(0x00f2ff, 1.5, 100);
        light.position.set(20, 20, 20);
        this.scene.add(light);
        this.monster = this.bossProfile.buildMesh();
        this.monster.position.set(0, 5, 0);
        this.scene.add(this.monster);
        this.applyTheme('jungle');
        this.buildPlayerShip();
        this.setupEventListeners();
        this.animate();
        await this.startSession();
        await this.resumePendingAttacks();
        this.initModeUi();
        this._initAssayTabs();
        this._initMissileRack();
        this.renderAssaySlots();

        // Surface community seed in HUD if one exists
        if (this._isCommunitySeed && this.bestScore > 0) {
            this.updateHUD();
            const pct = Math.round(this.bestScore * 100);
            setTimeout(() => this.log(
                `🌐 Community seed loaded — starting from best known molecule (${pct}%). AI will mutate it.`,
                '#a78bfa'), 1200);
        }

        // preloadAudio() is deferred until user opts in via voice toggle in story screen
        this.showStoryScreen();
    }

    initModeUi() {
        const badge = document.getElementById('gameModeBadge');
        const kicker = document.getElementById('assayModeKicker');
        const note = document.getElementById('assayModeNote');
        if (badge) {
            badge.textContent = this.isOfflinePractice ? '⚡ SIMULATION' : '✅ ONLINE VERIFIED';
            badge.classList.toggle('offline', this.isOfflinePractice);
        }
        if (kicker) kicker.textContent = this.isOfflinePractice ? '⚡ SIMULATION LAB' : 'ONLINE LAB';
        if (note) {
            note.textContent = this.isOfflinePractice
                ? 'RDKit simulation — no MAMMAL binding. Trainee Commander scoring only.'
                : 'Chief Commander (MAMMAL) reviews every confirmed hit. Trainee score shown while waiting.';
        }
        const designBtn = document.getElementById('btnDesignMol');
        if (designBtn && this.isOfflinePractice) {
            designBtn.disabled = true;
            designBtn.title = 'AI molecule design is available in Online Verified mode.';
            designBtn.style.opacity = '0.45';
            designBtn.style.cursor = 'not-allowed';
        }
        document.body.classList.toggle('gc-offline-practice', this.isOfflinePractice);
    }

    preloadAudio() {
        if (this.isOfflinePractice) return;
        const boss = window.GAME_BOSS_NAME || 'the pathogen';
        const ps   = window.GAME_PATIENT_STORY || {};

        const clips = {
            // Evade taunts
            evade_0: 'Ooh, you missed! The pathogen dodged your molecule. Try again!',
            evade_1: 'So close! It slipped away. Pick a better molecule and fire!',
            evade_2: "Ha! The target evaded. Don't give up — hit it harder next time!",
            evade_3: 'Missed! The pathogen is fast. Adjust your aim and try again!',

            // Friendly fire
            ff_0: 'Oh no, you destroyed a healthy cell! The patient loses 80 hit points!',
            ff_1: 'That was a friendly cell! Watch your targeting — minus 80 hit points!',
            ff_2: 'Oof, friendly fire! You just nuked a healthy cell. Minus 80 hit points!',
            ff_3: 'Careful! You hit a friendly cell. The patient is taking damage — minus 80 hit points!',

            // HP warnings
            warn_300: 'Warning! Host defences are critical. Engage the target now or the mission fails!',
            warn_150: 'Critical alert! Immune system collapse imminent. Fire your best molecule immediately!',

            // Attack quality messages (uses boss name so generate after boss is known)
            hit_perfect:   `Perfect strike! Your molecule nearly perfectly blocks ${boss}.`,
            hit_excellent: `Excellent hit! Better than known drugs against ${boss}.`,
            hit_good:      'Good hit! The molecule shows real therapeutic potential.',
            hit_moderate:  'Moderate hit. Keep improving molecular properties.',
            hit_weak:      'Weak hit. Try a different molecular structure.',
            hit_minimal:   'Minimal effect. The pathogen barely noticed. Keep experimenting!',

            // Phase taunts
            phase2: window.GAME_PHASE2_TAUNT || '',
            phase3: window.GAME_PHASE3_TAUNT || '',

            // Patient intro narration
            patient_intro: ps.name ? `Patient ${ps.name}, age ${ps.age}. ${ps.urgency || ''}` : '',

            // Outbreak escalation
            outbreak_escalate: 'Warning! Outbreak is escalating — pathogen spore pressure rising!',

            // Boss intro fallback (no patient story)
            boss_intro: (window.GAME_PLAIN_ENGLISH || window.GAME_BOSS_FLAVOR || '').substring(0, 280),

            // Patient outcomes — known from game_levels.json at page load
            patient_win:  (ps.outcome_win  || '').substring(0, 280),
            patient_loss: (ps.outcome_loss || '').substring(0, 280),
        };

        // Pre-generate all mutation descriptions
        (window.GAME_MUTATION_POOL || []).forEach(m => {
            if (m.id && m.name) {
                clips[`mut_${m.id}`] = `Pathogen mutation detected: ${m.name}. ${(m.description || '').substring(0, 150)}`;
            }
        });

        // Show a subtle loading indicator on the mute button while pre-generating
        const btn = document.getElementById('btnMute');
        if (btn) { btn.textContent = '⏳'; btn.title = 'Pre-loading audio…'; }
        audioMgr.preload(clips).then(() => {
            audioMgr._updateBtn();
        });
    }

    buildPlayerShip() {
        const g = new THREE.Group();
        const bodyMat = new THREE.MeshPhongMaterial({ color: 0x00f2ff, emissive: 0x003344 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.2, 4, 6), bodyMat);
        body.rotation.x = Math.PI / 2;
        g.add(body);

        const wingMat = new THREE.MeshPhongMaterial({ color: 0x0088aa, emissive: 0x001122 });
        const wingGeoL = new THREE.ConeGeometry(0.5, 3.5, 4);
        const wL = new THREE.Mesh(wingGeoL, wingMat);
        wL.rotation.z = Math.PI / 2;
        wL.position.set(-2.8, 0, 0.5);
        g.add(wL);

        const wR = new THREE.Mesh(wingGeoL, wingMat);
        wR.rotation.z = -Math.PI / 2;
        wR.position.set(2.8, 0, 0.5);
        g.add(wR);

        const thrusterMat = new THREE.MeshPhongMaterial({ color: 0xff6600, emissive: 0xff3300 });
        const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.2, 1, 6), thrusterMat);
        thruster.rotation.x = Math.PI / 2;
        thruster.position.set(0, 0, 2.5);
        g.add(thruster);
        g.userData.thruster = thruster;

        g.position.set(0, -8, 32);
        this.scene.add(g);
        this.playerShip = g;
    }

    showStoryScreen() {
        const overlay = document.getElementById('storyScreen');
        if (!overlay) { this.startBattle(); return; }

        // ── Slide 0: Patient story ───────────────────────────────
        const ps = window.GAME_PATIENT_STORY || {};
        const nameEl = document.getElementById('patientName');
        if (nameEl) nameEl.textContent = ps.name ? `${ps.name}, age ${ps.age}` : (window.GAME_BOSS_NAME || 'Unknown Patient');
        const statsEl = document.getElementById('patientStats');
        if (statsEl) statsEl.textContent = ps.condition || '';
        const urgEl = document.getElementById('patientUrgency');
        if (urgEl) urgEl.textContent = ps.urgency ? `🚨 ${ps.urgency}` : '';

        // ── Slide 1: Boss science ────────────────────────────────
        const bossNameEl = document.getElementById('storyBossName');
        const emojiEl = document.getElementById('storyBossEmoji');
        const textEl = document.getElementById('storyText');
        const winEl = document.getElementById('storyWinPct');
        const knownEl = document.getElementById('storyKnownPct');
        if (bossNameEl) bossNameEl.textContent = window.GAME_BOSS_NAME || window.GAME_BOSS_ID;
        if (emojiEl) emojiEl.textContent = window.GAME_BOSS_EMOJI || '🦠';
        if (textEl) textEl.textContent = window.GAME_PLAIN_ENGLISH || window.GAME_BOSS_FLAVOR || 'A dangerous pathogen is threatening the host.';
        if (winEl) winEl.textContent = Math.round((this.winThreshold || 0.70) * 100) + '%';
        if (knownEl) knownEl.textContent = Math.round(this.knownScore * 100) + '%';

        // ── Carousel logic ───────────────────────────────────────
        let currentSlide = ps.name ? 0 : 1;
        const totalSlides = ps.name ? 3 : 2;
        const slideIds = ps.name ? ['slide-0', 'slide-1', 'slide-2'] : ['slide-1', 'slide-2'];

        const showSlide = (idx) => {
            currentSlide = idx;
            slideIds.forEach((sid, i) => {
                const el = document.getElementById(sid);
                if (el) el.classList.toggle('active-slide', i === idx);
            });
            const dots = overlay.querySelectorAll('.story-dot');
            dots.forEach((d, i) => d.classList.toggle('active', i === idx));
            const prev = document.getElementById('storyPrev');
            const next = document.getElementById('storyNext');
            if (prev) prev.disabled = idx === 0;
            if (next) {
                if (idx >= slideIds.length - 1) {
                    next.style.display = 'none';
                } else {
                    next.style.display = '';
                    next.textContent = idx === 0 ? 'Science ▶' : 'Controls ▶';
                }
            }
        };

        showSlide(currentSlide);
        overlay.style.display = 'flex';

        document.getElementById('storyPrev')?.addEventListener('click', () => showSlide(Math.max(0, currentSlide - 1)));
        document.getElementById('storyNext')?.addEventListener('click', () => showSlide(Math.min(slideIds.length - 1, currentSlide + 1)));
        overlay.querySelectorAll('.story-dot').forEach((d, i) => d.addEventListener('click', () => showSlide(i)));

        // Voice toggle: enable/disable preloading in real time
        document.getElementById('voiceToggle')?.addEventListener('change', e => {
            if (e.target.checked) {
                audioMgr.muted = false;
                audioMgr._updateBtn();
                if (!this._audioPreloaded) {
                    this._audioPreloaded = true;
                    this.preloadAudio();
                }
            } else {
                audioMgr.muted = true;
                audioMgr.stop();
                audioMgr._updateBtn();
            }
        });

        const startBtn = document.getElementById('storyStartBtn');
        if (startBtn) {
            startBtn.addEventListener('click', () => {
                this.outbreakMode = document.getElementById('outbreakToggle')?.checked || false;
                overlay.style.display = 'none';
                this.startBattle();
            });
        }

        // Narrate patient intro or boss intro — both pre-generated
        if (ps.name) audioMgr.playKey('patient_intro');
        else audioMgr.playKey('boss_intro');
    }

    startBattle() {
        this.gameStarted = true;
        this.runStartTime = Date.now();
        this.updateSpawnRate();
        this.startSafeSpawner();
        this.renderDeckLoading();
        this.fetchDeck();
        this.updateWinMarker();
        this.log(`${this.isOfflinePractice ? 'OFFLINE PRACTICE' : 'MISSION'} STARTED — TARGET: ${window.GAME_BOSS_NAME || window.GAME_BOSS_ID}`);
        this.loadLeaderboard();
        if (this.outbreakMode) this.startOutbreakTimer();
        this.startRunTimer();
    }

    startRunTimer() {
        const el = document.getElementById('run-timer');
        if (!el) return;
        el.style.display = 'block';
        if (this.runTimerInterval) clearInterval(this.runTimerInterval);
        this.runTimerInterval = setInterval(() => {
            if (!this.runStartTime) return;
            const secs = Math.floor((Date.now() - this.runStartTime) / 1000);
            const m = Math.floor(secs / 60);
            const s = String(secs % 60).padStart(2, '0');
            el.textContent = `${m}:${s}`;
        }, 1000);
    }

    stopRunTimer() {
        if (this.runTimerInterval) { clearInterval(this.runTimerInterval); this.runTimerInterval = null; }
    }

    startSafeSpawner() {
        if (this.safeSpawnTimer) clearInterval(this.safeSpawnTimer);
        this.safeSpawnTimer = setInterval(() => this.spawnSafeObject(), 3500);
        setTimeout(() => this.spawnSafeObject(), 800);
    }

    spawnSafeObject() {
        if (this.isGameOver || !this.gameStarted) return;
        const size = 0.8 + Math.random() * 1.2;
        const mesh = new THREE.Mesh(
            new THREE.OctahedronGeometry(size, 1),
            new THREE.MeshPhongMaterial({ color: 0x00ff88, emissive: 0x004422, transparent: true, opacity: 0.85 })
        );
        mesh.position.set((Math.random() - 0.5) * 70, Math.random() * 22 - 4, -60);
        const speed = 0.05 + Math.random() * 0.07;
        mesh.userData.velocity = new THREE.Vector3((Math.random() - 0.5) * 0.04, Math.sin(Date.now() * 0.001 + Math.random() * 6) * 0.008, speed);
        mesh.userData.pulseT = Math.random() * Math.PI * 2;
        mesh.userData.isSafe = true;
        this.scene.add(mesh);
        this.safeObjects.push(mesh);
    }

    triggerDodge() {
        if (!this.gameStarted || !this.monster) return;
        this.dodgeCooldown = true;
        this.bossEvasionMode = true;
        // Snap to an evasion target far from current position
        const side = Math.random() > 0.5 ? 1 : -1;
        this.bossTargetX = side * (12 + Math.random() * 16);
        this.bossTargetY = 3 + Math.random() * 10;
        this.bossMoveTimer = Date.now() + 1500; // hold evasion target for 1.5s
        // Quick rotation flash
        this.monster.traverse(m => {
            if (m.isMesh && m.material) {
                const orig = m.material.emissive?.getHex?.() || 0;
                m.material.emissive?.setHex(0xffaa00);
                setTimeout(() => m.material.emissive?.setHex(orig), 300);
            }
        });
        setTimeout(() => {
            this.bossEvasionMode = false;
            this.dodgeCooldown = false;
        }, 2200);
    }

    onProjectileMiss(proj, idx) {
        this.scene.remove(proj.mesh);
        if (idx !== undefined) this.projectiles.splice(idx, 1);
        else {
            const i = this.projectiles.indexOf(proj);
            if (i > -1) this.projectiles.splice(i, 1);
        }
        this.attackLocked = false;
        this.comboCount = 0;
        this.consecutiveLowScores = (this.consecutiveLowScores || 0) + 1;
        this.updateComboDisplay();
        this.log('Molecule missed the binding pocket — every test is data!', '#f6ad55');

        // Floating miss feedback
        const div = document.createElement('div');
        div.className = 'float-dmg';
        div.style.cssText = 'color:#f6ad55;font-size:18px;font-weight:900;';
        div.textContent = '🔬 No pocket fit — adjust scaffold!';
        const rect = this.container.getBoundingClientRect();
        div.style.left = (rect.width * 0.42 + (Math.random() - 0.5) * 50) + 'px';
        div.style.top = (rect.height * 0.32) + 'px';
        this.container.appendChild(div);
        setTimeout(() => div.remove(), 1800);

        // Flash orange instead of red
        const vd = document.getElementById('vfx-flash');
        if (vd) {
            vd.style.background = 'rgba(255,120,0,0.18)';
            vd.style.opacity = '1';
            setTimeout(() => { vd.style.opacity = '0'; setTimeout(() => { vd.style.background = ''; }, 200); }, 220);
        }
        // Miss = molecule not consumed — keep deck as-is, just unlock

        // Taunt voice line (pre-generated)
        audioMgr.playKey(`evade_${Math.floor(Math.random() * 4)}`);
    }

    friendlyFire() {
        this.comboCount = 0;
        this.updateComboDisplay();
        this.takeDamage(80);
        this.attackLocked = false;
        this.log('FRIENDLY FIRE! Healthy cell destroyed! -80 HP', '#ff6600');

        const vf = document.getElementById('vfx-flash');
        if (vf) {
            vf.style.background = 'rgba(0,255,136,0.35)';
            vf.style.opacity = '1';
            setTimeout(() => { vf.style.opacity = '0'; setTimeout(() => { vf.style.background = ''; }, 200); }, 250);
        }

        const div = document.createElement('div');
        div.className = 'float-dmg';
        div.style.color = '#ff6600';
        div.style.fontSize = '20px';
        div.textContent = '⚠️ FRIENDLY FIRE -80 HP';
        const rect = this.container.getBoundingClientRect();
        div.style.left = (rect.width * 0.3 + (Math.random() - 0.5) * 40) + 'px';
        div.style.top = (rect.height * 0.42) + 'px';
        this.container.appendChild(div);
        setTimeout(() => div.remove(), 2200);

        // Big centred horror message
        const msgs = [
            'Oh no! You destroyed a healthy cell! 😱',
            'That was a friendly cell! Watch your aim! 💔',
            'Oof! You just nuked a healthy cell! 😬',
            'Friendly fire! The patient is suffering! 🩸',
        ];
        const msgDiv = document.createElement('div');
        msgDiv.className = 'ff-alert';
        msgDiv.textContent = msgs[Math.floor(Math.random() * msgs.length)];
        this.container.appendChild(msgDiv);
        setTimeout(() => msgDiv.remove(), 2800);

        // Friendly-fire voice line (pre-generated)
        audioMgr.playKey(`ff_${Math.floor(Math.random() * 4)}`);

        // Molecule was consumed by friendly cell — replace only that slot
        setTimeout(() => this.refreshOneCard(this.firedCardIdx ?? 0), 300);
    }

    updateComboDisplay() {
        const badge = document.getElementById('comboBadge');
        if (!badge) return;
        if (this.comboCount >= 2) {
            badge.textContent = this.comboCount >= 5 ? `🔥🔥 ${this.comboCount}x Optimization Streak` : `🔥 ${this.comboCount}x Optimization Streak`;
            badge.style.display = 'block';
            badge.className = 'combo-badge optimization-streak' + (this.comboCount >= 5 ? ' combo-hot' : '');
        } else {
            badge.style.display = 'none';
        }
    }

    async startSession() {
        if (this.isOfflinePractice) {
            this.sessionId = `offline-${window.GAME_BOSS_ID || 'target'}-${Date.now()}`;
            this.updateHUD();
            this.log('⚡ SIMULATION MODE — RDKit scoring only, no MAMMAL binding. No backend calls.', '#00f2ff');
            return;
        }
        try {
            const playerName = (localStorage.getItem('gc_player_name') || '').trim();
            const payload = { target_id: window.GAME_BOSS_ID, mode: 'docking_battle', difficulty: 'junior' };
            if (playerName) payload.player_name = playerName;
            if (window.GAME_WIN_SCORE && window.GAME_WIN_SCORE > 0) payload.win_threshold = window.GAME_WIN_SCORE;
            if (window.GAME_SIMULATED) payload.simulated = true;  // offline demo: replays stored molecules
            const resp = await fetch('/api/v3/game/session/start', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await resp.json();
            if (data.session) {
                this.sessionId = data.session.id;
                this.bossHP = data.session.boss_current_hp;
                this.bossInitialHP = data.session.boss_initial_hp || 300;
                this.updateHUD();
            }
        } catch (e) {
            this.log("SESSION SYNC ERROR", "#ff3e3e");
        }
    }

    async resumePendingAttacks() {
        if (this.isOfflinePractice) return;
        if (typeof idbGetAllPending !== 'function') return;
        const pending = await idbGetAllPending();
        if (!pending.length) return;

        // Filter to attacks from the current session; clear stale ones
        const mine   = pending.filter(p => p.sessionId === this.sessionId);
        const stale  = pending.filter(p => p.sessionId !== this.sessionId);

        for (const p of stale) {
            if (typeof idbClearPending === 'function') idbClearPending(p.attackId);
        }

        if (stale.length && !mine.length) {
            // Let the player know their previous session had pending attacks
            this.log(`${stale.length} Commander review(s) from your previous session were submitted to the server.`, '#fbbf24');
        }

        // Resume polling for same-session attacks (e.g. hard reload mid-game)
        for (const { attackId, molName } of mine) {
            this.pendingAiCount = (this.pendingAiCount || 0) + 1;
            this.updatePendingBadge();
            this.pollAiResult(attackId, molName);
        }
        if (mine.length) {
            this.log(`Reconnecting ${mine.length} pending Commander review(s)...`, '#fbbf24');
        }
    }

    renderDeckLoading() {
        const dc = document.getElementById('deckCards');
        if (!dc) return;
        const count = this.deckSize || 1;
        dc.innerHTML = Array.from({length: count}, () =>
            `<div class="mol-card loading"><div class="mol-loading-text">GENERATING...</div></div>`
        ).join('');
    }

    _candidateSeedQS() {
        const seed = this.pinnedSmiles || this.bestConfirmedSmiles;
        return seed ? `?pinned_seed=${encodeURIComponent(seed)}` : '';
    }

    async fetchDeck() {
        if (!this.sessionId) return;
        if (this.isOfflinePractice) {
            const seed = this.pinnedSmiles || this.bestConfirmedSmiles || window.GAME_STARTER_SMILES || '';
            const candidates = window.OfflineDeep2Lead?.generateCandidates({
                targetId: window.GAME_BOSS_ID,
                starterSmiles: window.GAME_STARTER_SMILES,
                seed,
                count: this.deckSize || 5,
            }) || [];
            if (candidates.length) {
                this.currentDeck = candidates;
                this.renderDeck(candidates);
            } else {
                this.renderFallbackDeck();
            }
            return;
        }
        try {
            const qs = this._candidateSeedQS();
            const resp = await fetch(`/api/v3/game/session/${this.sessionId}/candidates${qs}`);
            const data = await resp.json();
            if (data.candidates && data.candidates.length) {
                this.currentDeck = data.candidates;
                this.renderDeck(data.candidates);
            } else {
                this.renderFallbackDeck();
            }
        } catch (e) {
            this.renderFallbackDeck();
        }
    }

    // Replace only the slot that was consumed, keep the other cards unchanged
    async refreshOneCard(firedIdx) {
        if (!this.sessionId) return;
        if (this.isOfflinePractice) {
            const seed = this.pinnedSmiles || this.bestConfirmedSmiles || this.currentDeck[firedIdx]?.smiles || window.GAME_STARTER_SMILES || '';
            const candidates = window.OfflineDeep2Lead?.generateCandidates({
                targetId: window.GAME_BOSS_ID,
                starterSmiles: window.GAME_STARTER_SMILES,
                seed,
                count: Math.max(3, this.deckSize || 5),
            }) || [];
            const existingSmiles = new Set(
                this.currentDeck.filter((_, i) => i !== firedIdx).map(c => c.smiles)
            );
            const replacement = candidates.find(c => !existingSmiles.has(c.smiles)) || candidates[0];
            if (replacement) {
                this.currentDeck[firedIdx] = replacement;
                this.renderDeck(this.currentDeck);
                this.selectCard(Math.min(firedIdx, this.currentDeck.length - 1));
            }
            return;
        }
        try {
            const qs = this._candidateSeedQS();
            const resp = await fetch(`/api/v3/game/session/${this.sessionId}/candidates${qs}`);
            const data = await resp.json();
            if (data.candidates && data.candidates.length) {
                // Pick the first candidate that isn't already in the other deck slots
                const existingSmiles = new Set(
                    this.currentDeck.filter((_, i) => i !== firedIdx).map(c => c.smiles)
                );
                const replacement = data.candidates.find(c => !existingSmiles.has(c.smiles))
                                 || data.candidates[0];
                if (this.currentDeck[firedIdx]) {
                    this.currentDeck[firedIdx] = replacement;
                } else {
                    this.currentDeck.push(replacement);
                }
                this.renderDeck(this.currentDeck);
                // Auto-select next available card (prefer lowest index)
                const nextIdx = firedIdx === 0 && this.currentDeck.length > 1 ? 0 : Math.max(0, firedIdx - 1);
                this.selectCard(nextIdx);
            }
        } catch (e) {
            // On error keep existing deck — player can still fire other slots
        }
    }

    renderFallbackDeck() {
        const smiles = window.GAME_STARTER_SMILES || '';
        this.currentDeck = [{ smiles, name: 'SEED-1', composite: 0.4, qed: 0.4, sas: 4, lipinski: true }];
        this.renderDeck(this.currentDeck);
    }

    renderDeck(candidates) {
        const dc = document.getElementById('deckCards');
        if (!dc) return;
        dc.innerHTML = '';
        candidates = candidates.slice(0, this.deckSize || 1);
        candidates.forEach((c, i) => {
            const pct = Math.round(c.composite * 100);
            const barColor = pct >= 65 ? '#3fb950' : pct >= 50 ? '#f6ad55' : '#ff3e3e';
            const shortSmiles = c.smiles.length > 22 ? c.smiles.substring(0, 22) + '...' : c.smiles;
            const isPinned = this.pinnedSmiles === c.smiles;
            const knownPct = Math.round(this.knownScore * 100);
            const delta = pct - knownPct;
            const deltaStr = delta >= 0 ? `+${delta}% vs known` : `${delta}% vs known`;
            const deltaColor = delta >= 0 ? '#3fb950' : '#f6ad55';
            const isPending = false; // pending assays live in the Assay Pipeline, not on replacement deck cards
            const div = document.createElement('div');
            div.className = `mol-card${i === 0 ? ' selected' : ''}${isPending ? ' attack-card--field' : ''}`;
            div.id = `card-${i}`;
            const pendingBadgeHTML = isPending
                ? `<div class="card-status-badge" data-tip="MAMMAL AI is computing binding affinity. HP updates in ~30–60s when complete.">⚡ AI Processing…</div>`
                : '';
            div.innerHTML = `
                <div class="mol-card-key">[${i + 1}]</div>
                <button class="mol-card-pin${isPinned ? ' pinned' : ''}" data-idx="${i}" title="Pin as scaffold">📌</button>
                <div class="mol-card-name">${c.name}</div>
                <div class="mol-card-smiles" title="${c.smiles}">${shortSmiles}</div>
                <div class="mol-card-power">
                    <div class="power-bar" style="width:${pct}%;background:${barColor};"></div>
                </div>
                <div class="mol-card-pct" style="color:${barColor}">${pct}%</div>
                <div class="mol-card-delta" style="color:${deltaColor};font-size:0.65rem;margin-top:2px;">${deltaStr}</div>
                ${pendingBadgeHTML}
            `;
            div.addEventListener('click', e => {
                e.stopPropagation();
                const wasSelected = this.selectedCardIdx === i;
                this.selectCard(i);
                if (wasSelected) this.fireSelectedFromDeck();
            });
            dc.appendChild(div);
        });
        // Pin button events (stop propagation so card click isn't also triggered)
        dc.querySelectorAll('.mol-card-pin').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const idx = parseInt(btn.dataset.idx);
                const smiles = candidates[idx]?.smiles;
                if (this.pinnedSmiles === smiles) {
                    this.pinnedSmiles = null;
                    this.log('SCAFFOLD PIN removed', '#888');
                } else {
                    this.pinnedSmiles = smiles;
                    this.log(`SCAFFOLD PINNED: ${candidates[idx]?.name}`, '#f6ad55');
                }
                this.renderDeck(candidates);
                const bar = document.getElementById('pinnedSeedBar');
                if (bar) { bar.style.display = this.pinnedSmiles ? 'block' : 'none'; }
            });
        });
        // Guide: fire deck_loaded trigger on the very first render
        if (!this._deckFirstLoaded) {
            this._deckFirstLoaded = true;
            setTimeout(() => window.GuideSystem?.trigger('deck_loaded'), 600);
        }

        // Update pinned-seed indicator
        let bar = document.getElementById('pinnedSeedBar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'pinnedSeedBar';
            bar.className = 'pinned-seed-bar';
            bar.textContent = '📌 SCAFFOLD LOCKED';
            dc.parentElement?.appendChild(bar);
        }
        bar.style.display = this.pinnedSmiles ? 'block' : 'none';
        this.selectCard(0);
    }

    selectCard(idx) {
        if (idx >= this.currentDeck.length) return;
        this.selectedCardIdx = idx;
        this.selectedSmiles = this.currentDeck[idx].smiles;
        this.selectedMolName = this.currentDeck[idx].name;
        this.selectedMolScore = this.currentDeck[idx].composite || 0;
        document.querySelectorAll('.mol-card').forEach((c, i) => c.classList.toggle('selected', i === idx));
        this.log(`SELECTED: ${this.selectedMolName}`);
        this.updateMoleculeDock();
        this.pulseHudIcon('edgeActivityBtn', 'edge-pulse', 1200);
        this.pulseMoleculeDock();
    }

    updateMoleculeDock() {
        const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };

        // Compact bar always shows best confirmed molecule
        const hasBest = this.bestScore > 0;
        const isSeedOnly = this._isCommunitySeed && hasBest && this.attackCount === 0;
        const bestName = isSeedOnly ? '🌐 Community Seed'
            : (this.bestConfirmedMolName || (hasBest ? 'Best molecule' : '—'));
        const bestPct  = hasBest ? Math.round(this.bestScore * 100) : null;
        const threshold = Math.round((this.winThreshold || 0.65) * 100);

        setText('dockMolName', hasBest ? bestName : 'No confirmed score yet');
        setText('dockScoreText', hasBest ? `${bestPct}%` : '—');

        const fill = document.getElementById('dockScoreFill');
        if (fill) {
            // Bar fills from 0 → win threshold (capped at 100%)
            const barPct = hasBest ? Math.min(100, (this.bestScore / (this.winThreshold || 0.65)) * 100) : 0;
            fill.style.width = `${barPct}%`;
            fill.style.background = hasBest && bestPct >= threshold
                ? 'linear-gradient(90deg,#3fb950,#51d88a)'
                : 'linear-gradient(90deg,#f5a623,#ffd36b)';
        }

        const gapEl = document.getElementById('dockGapText');
        if (gapEl) {
            if (!hasBest) {
                gapEl.textContent = `Need ${threshold}% to win`;
                gapEl.style.color = '#7890a5';
            } else if (bestPct >= threshold) {
                gapEl.textContent = '🏆 Threshold reached!';
                gapEl.style.color = '#3fb950';
            } else {
                gapEl.textContent = `+${threshold - bestPct}% to win`;
                gapEl.style.color = '#f5a623';
            }
        }

        // Edge HUD still tracks selected card
        const selPct = Math.round(Math.max(0, Math.min(1, this.selectedMolScore || 0)) * 100);
        setText('edgeScoreMini', `${selPct}%`);
        setText('edgeSelectedMol', `${this.selectedMolName || '—'} · ${selPct}% selected`);
    }

    pulseMoleculeDock() {
        const dock = document.getElementById('moleculeDeck');
        if (!dock) return;
        dock.classList.remove('edge-pulse');
        void dock.offsetWidth;
        dock.classList.add('edge-pulse');
        setTimeout(() => dock.classList.remove('edge-pulse'), 1400);
    }

    pulseHudIcon(id, className = 'edge-pulse', duration = 1200) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove(className);
        void el.offsetWidth;
        el.classList.add(className);
        if (duration) setTimeout(() => el.classList.remove(className), duration);
    }

    fireSelectedFromDeck() {
        if (this.isGameOver || !this.gameStarted) return;
        if (this.attackLocked) { this.showLockedWarning(); return; }
        if (!this.fireReady) return;
        this.fireReady = false;
        setTimeout(() => { this.fireReady = true; }, this.fireCooldown);
        this.launchAttack();
    }

    injectDesignedMolecule(smiles, label) {
        // Prepend the custom-designed molecule to the deck and select it
        const custom = { smiles, name: label, composite: 0, qed: 0, sas: 0, lipinski: true };
        this.currentDeck = [custom, ...this.currentDeck.slice(0, Math.max(0, (this.deckSize || 1) - 1))];
        this.renderDeck(this.currentDeck);
        // Select it immediately
        this.selectedSmiles  = smiles;
        this.selectedMolName = label;
        document.querySelectorAll('.mol-card').forEach((c, i) => c.classList.toggle('selected', i === 0));
        this.log(`🧪 CUSTOM DRUG LOADED: ${label}`, '#00f2ff');
        // Dynamic confirmation — label is unknown at preload time
        this.playTTS(`Custom drug ${label} loaded. Ready to fire!`);
    }

    setupEventListeners() {
        const onResize = () => {
            if (!this.container) return;
            this.camera.aspect = this.container.clientWidth / this.container.clientHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('orientationchange', () => setTimeout(onResize, 300));

        window.addEventListener('keydown', e => {
            // Don't intercept keys when user is typing in an input/textarea
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) {
                e.preventDefault();
            }
            this.keys[e.code] = true;
            if (e.code === 'Space' && !e.repeat) this.onSpacebarFire();
            if (e.code === 'Digit1') this.selectCard(0);
            if (e.code === 'Digit2') this.selectCard(1);
            if (e.code === 'Digit3') this.selectCard(2);
            if (e.code === 'Digit4') this.selectCard(3);
            if (e.code === 'Digit5') this.selectCard(4);
            if (e.code === 'KeyM' && !e.repeat) audioMgr.toggleMute();
        });
        window.addEventListener('keyup', e => { this.keys[e.code] = false; });

        this.container.addEventListener('mousemove', e => this.onMouseMove(e));
        this.container.addEventListener('mousedown', e => {
            if (this.isUiControlEvent(e)) return;
            if (this.isGameOver || this.attackLocked) return;
            this.isAiming = true;
            document.getElementById('crosshair-ui')?.classList.add('aiming');
        });
        this.container.addEventListener('mouseup', e => {
            if (this.isUiControlEvent(e)) {
                this.cancelAiming();
                return;
            }
            this.onMouseUp();
        });
        document.getElementById('biome-select')?.addEventListener('change', e => this.applyTheme(e.target.value));
        document.getElementById('diff-select')?.addEventListener('change', () => this.updateSpawnRate());
        this.setupEdgeHudInteractions();
        document.getElementById('scClose')?.addEventListener('click', () => this.hideScienceCard());
        document.getElementById('btnCustomSmiles')?.addEventListener('click', () => {
            const row = document.getElementById('deckCustomRow');
            if (row) row.style.display = row.style.display === 'none' ? 'flex' : 'none';
        });
        document.getElementById('btnSetCustom')?.addEventListener('click', () => {
            const val = document.getElementById('customSmilesInput')?.value.trim();
            if (val) {
                this.selectedSmiles = val;
                this.selectedMolName = molCodename(val);
                this.log(`CUSTOM: ${this.selectedMolName}`);
                document.querySelectorAll('.mol-card').forEach(c => c.classList.remove('selected'));
                const row = document.getElementById('deckCustomRow');
                if (row) row.style.display = 'none';
            }
        });
        document.getElementById('btn-cross-validate')?.addEventListener('click', () => this.crossValidate());
        document.getElementById('btn-post-quiz')?.addEventListener('click', () => this.launchPostQuiz());
        document.getElementById('btnMute')?.addEventListener('click', () => audioMgr.togglePause());

        // Leaderboard toggle
        document.getElementById('btnLeaderboard')?.addEventListener('click', () => {
            const panel = document.getElementById('leaderboardPanel');
            if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
        });
        document.getElementById('lbClose')?.addEventListener('click', () => {
            document.getElementById('leaderboardPanel').style.display = 'none';
        });

        // Notebook
        document.getElementById('btnNotebook')?.addEventListener('click', () => this.showNotebook());
        document.getElementById('btn-show-notebook')?.addEventListener('click', () => this.showNotebook());
        document.getElementById('notebookClose')?.addEventListener('click', () => {
            document.getElementById('notebookOverlay').style.display = 'none';
        });
        document.getElementById('notebookCsvBtn')?.addEventListener('click', () => this.exportNotebookCsv());

        // Docking guide resume button
        const resumeBtn = document.getElementById('dgResumeBtn');
        if (resumeBtn) {
            ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(type => {
                resumeBtn.addEventListener(type, e => {
                    e.preventDefault();
                    e.stopPropagation();
                    this.cancelAiming();
                    if (type === 'click') this._forceDismissGuide();
                });
            });
        }

        // Weapon loadout picker (story screen)
        document.querySelectorAll('.story-weapon-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.story-weapon-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.deckSize = parseInt(btn.dataset.count, 10) || 1;
            });
        });

        this.setupMobileControls();
    }

    setupMobileControls() {
        // Only activate on touch devices
        if (!window.matchMedia('(pointer: coarse)').matches) return;

        const zone = document.getElementById('joystick-zone');
        const thumb = document.getElementById('joystick-thumb');
        const fireBtn = document.getElementById('fire-btn');
        if (!zone || !thumb || !fireBtn) return;

        const RADIUS = 36;
        let activeTouchId = null;
        let baseX = 0, baseY = 0;

        const clearMove = () => {
            this.keys['ArrowLeft'] = false;
            this.keys['ArrowRight'] = false;
            this.keys['ArrowUp'] = false;
            this.keys['ArrowDown'] = false;
        };

        zone.addEventListener('touchstart', e => {
            e.preventDefault();
            if (activeTouchId !== null) return;
            const t = e.changedTouches[0];
            activeTouchId = t.identifier;
            const r = zone.getBoundingClientRect();
            baseX = r.left + r.width / 2;
            baseY = r.top + r.height / 2;
        }, { passive: false });

        zone.addEventListener('touchmove', e => {
            e.preventDefault();
            if (activeTouchId === null) return;
            let touch = null;
            for (const t of e.touches) {
                if (t.identifier === activeTouchId) { touch = t; break; }
            }
            if (!touch) return;

            const dx = touch.clientX - baseX;
            const dy = touch.clientY - baseY;
            const dist = Math.hypot(dx, dy);
            const clamp = Math.min(dist, RADIUS);
            const angle = Math.atan2(dy, dx);
            const tx = Math.cos(angle) * clamp;
            const ty = Math.sin(angle) * clamp;

            thumb.style.transform = `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px))`;

            const dead = 8;
            clearMove();
            if (Math.abs(tx) > dead) this.keys[tx > 0 ? 'ArrowRight' : 'ArrowLeft'] = true;
            if (Math.abs(ty) > dead) this.keys[ty > 0 ? 'ArrowDown' : 'ArrowUp'] = true;
        }, { passive: false });

        const endJoystick = e => {
            for (const t of e.changedTouches) {
                if (t.identifier === activeTouchId) {
                    activeTouchId = null;
                    thumb.style.transform = 'translate(-50%, -50%)';
                    clearMove();
                    break;
                }
            }
        };
        zone.addEventListener('touchend', endJoystick, { passive: false });
        zone.addEventListener('touchcancel', endJoystick, { passive: false });

        // Fire button — tap to fire
        fireBtn.addEventListener('touchstart', e => {
            e.preventDefault();
            fireBtn.classList.add('pressed');
            this.onSpacebarFire();
        }, { passive: false });
        fireBtn.addEventListener('touchend', e => {
            e.preventDefault();
            fireBtn.classList.remove('pressed');
        }, { passive: false });
        fireBtn.addEventListener('touchcancel', e => {
            fireBtn.classList.remove('pressed');
        }, { passive: false });
    }

    setupEdgeHudInteractions() {
        // Sidebar toggle: single tab expands/collapses all HUD buttons
        const sidebarToggle = document.getElementById('hudSidebarToggle');
        const sidebarEl = document.getElementById('edgeHudLeft');
        if (sidebarToggle && sidebarEl) {
            sidebarToggle.addEventListener('click', e => {
                e.stopPropagation();
                const expanded = sidebarEl.classList.toggle('hud-expanded');
                sidebarToggle.setAttribute('aria-expanded', expanded);
                if (!expanded) {
                    // Close any open panels when collapsing sidebar
                    sidebarEl.querySelectorAll('.edge-hud-item.open').forEach(el => el.classList.remove('open'));
                }
            });
        }

        document.querySelectorAll('.edge-hud-btn').forEach(btn => {
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                const item = btn.closest('.edge-hud-item');
                if (!item) return;
                const willOpen = !item.classList.contains('open');
                document.querySelectorAll('.edge-hud-item.open').forEach(el => {
                    if (el !== item) el.classList.remove('open');
                });
                item.classList.toggle('open', willOpen);
            });
        });

        document.querySelectorAll('[data-edge-close]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                btn.closest('.edge-hud-item')?.classList.remove('open');
            });
        });

        const settingsToggle = document.getElementById('settingsToggle');
        const settingsClose = document.getElementById('settingsClose');
        const settingsBackdrop = document.getElementById('settingsBackdrop');
        settingsToggle?.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleSettingsDrawer();
        });
        settingsClose?.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            this.closeSettingsDrawer();
        });
        settingsBackdrop?.addEventListener('click', () => this.closeSettingsDrawer());

        const dockToggle = document.getElementById('moleculeDockToggle');
        const dockClose = document.getElementById('moleculeDockClose');
        dockToggle?.addEventListener('click', e => {
            if (e.target.closest('#btnDesignMol')) return;
            e.preventDefault();
            e.stopPropagation();
            this.toggleMoleculeDock();
        });
        dockToggle?.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.toggleMoleculeDock();
            }
        });
        dockClose?.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            this.closeMoleculeDock();
        });
        document.getElementById('btnDesignMol')?.addEventListener('click', e => {
            e.stopPropagation();
        });

        document.addEventListener('click', e => {
            if (!e.target.closest('.edge-hud')) this.closeEdgePanels();
            if (!e.target.closest('.molecule-dock')) this.closeMoleculeDock();
        });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                this.closeSettingsDrawer();
                this.closeEdgePanels();
                this.closeMoleculeDock();
            }
        });
    }

    closeEdgePanels() {
        document.querySelectorAll('.edge-hud-item.open').forEach(el => el.classList.remove('open'));
    }

    toggleSettingsDrawer() {
        const drawer = document.getElementById('settingsDrawer');
        if (drawer?.classList.contains('open')) this.closeSettingsDrawer();
        else this.openSettingsDrawer();
    }

    openSettingsDrawer() {
        const drawer = document.getElementById('settingsDrawer');
        const toggle = document.getElementById('settingsToggle');
        const backdrop = document.getElementById('settingsBackdrop');
        drawer?.classList.add('open');
        toggle?.classList.add('active');
        if (backdrop) backdrop.hidden = false;
    }

    closeSettingsDrawer() {
        const drawer = document.getElementById('settingsDrawer');
        const toggle = document.getElementById('settingsToggle');
        const backdrop = document.getElementById('settingsBackdrop');
        drawer?.classList.remove('open');
        toggle?.classList.remove('active');
        if (backdrop) backdrop.hidden = true;
    }

    toggleMoleculeDock() {
        document.getElementById('moleculeDeck')?.classList.toggle('open');
    }

    closeMoleculeDock() {
        document.getElementById('moleculeDeck')?.classList.remove('open');
    }

    onSpacebarFire() {
        if (this.isGameOver || !this.gameStarted) return;
        if (this.attackLocked) { this.showLockedWarning(); return; }
        if (!this.fireReady) return;
        this.fireReady = false;
        setTimeout(() => { this.fireReady = true; }, this.fireCooldown);
        this.launchAttack();
    }

    applyTheme(themeKey) {
        const theme = THEMES[themeKey] || THEMES.jungle;
        this.renderer.setClearColor(theme.bg);
        this.scene.fog = new THREE.FogExp2(theme.fog, 0.012);
        document.getElementById('loc-name').innerText = theme.name;
        while (this.envGroup.children.length) this.envGroup.remove(this.envGroup.children[0]);
        const grid = new THREE.GridHelper(300, 50, theme.floor, theme.bg);
        grid.position.y = -5; this.envGroup.add(grid);
        for (let i = 0; i < 30; i++) {
            const sz = Math.random() * 2 + 1;
            const m = new THREE.Mesh(new THREE.ConeGeometry(0.6, sz * 3, 4),
                new THREE.MeshPhongMaterial({ color: theme.floor, emissive: theme.env, emissiveIntensity: 0.2 }));
            m.position.set((Math.random()-.5)*180, -5+sz, (Math.random()-.5)*120);
            this.envGroup.add(m);
        }
    }

    updateSpawnRate() {
        if (this.spawnTimer) clearInterval(this.spawnTimer);
        const diff = document.getElementById('diff-select')?.value || 'normal';
        this.spawnTimer = setInterval(() => this.spawnObstacle(), DIFFICULTY[diff].spawnRate);
    }

    onMouseMove(event) {
        const rect = this.container.getBoundingClientRect();
        const x = event.clientX - rect.left, y = event.clientY - rect.top;
        this.mouse.x = (x / this.container.clientWidth) * 2 - 1;
        this.mouse.y = -(y / this.container.clientHeight) * 2 + 1;
        const ch = document.getElementById('crosshair-ui');
        if (ch) { ch.style.left = x + 'px'; ch.style.top = y + 'px'; }
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
        this.raycaster.ray.intersectPlane(plane, this.targetPoint);
    }

    onMouseUp() {
        if (this.isAiming && !this.isGameOver && this.gameStarted) {
            if (this.attackLocked) this.showLockedWarning();
            else this.launchAttack();
        }
        this.cancelAiming();
    }

    cancelAiming() {
        this.isAiming = false;
        document.getElementById('crosshair-ui')?.classList.remove('aiming');
    }

    isUiControlEvent(event) {
        const target = event?.target;
        if (!target || !target.closest) return false;
        return Boolean(target.closest([
            'button',
            'a',
            'input',
            'select',
            'textarea',
            '[role="button"]',
            '.edge-hud',
            '.settings-toggle',
            '.settings-drawer',
            '.settings-backdrop',
            '#dockingGuide',
            '.molecule-deck',
            '.molecule-dock',
            '.tactical-sidebar',
            '.science-card',
            '.leaderboard-panel',
            '#notebookOverlay',
            '#molDesignerOverlay',
            '.mdes-modal'
        ].join(',')));
    }

    _showCapacityWarning() {
        const now = Date.now();
        if (this._lastCapWarn && now - this._lastCapWarn < 1800) return;
        this._lastCapWarn = now;
        const div = document.createElement('div');
        div.className = 'locked-warn capacity-warn';
        div.innerHTML = `🔬 <strong>Assay slots full (${this.maxPendingAi}/${this.maxPendingAi})</strong><br><span>Review results while a slot opens.</span>`;
        this.container.appendChild(div);
        setTimeout(() => div.remove(), 3500);
        // Pulse the strip to draw attention
        const strip = document.getElementById('cmdReviewStrip');
        if (strip) { strip.classList.add('strip-shake'); setTimeout(() => strip.classList.remove('strip-shake'), 500); }
        const panel = document.getElementById('assayPipelinePanel');
        if (panel) { panel.classList.add('assay-shake'); setTimeout(() => panel.classList.remove('assay-shake'), 500); }
    }

    _showScaffoldEvolution(smiles, composite, prevScaffold) {
        const pct = Math.round(composite * 100);
        const name = molCodename(smiles);
        const isFirst = prevScaffold === null;
        const logMsg = isFirst
            ? `🧬 First hit confirmed! Future molecules will mutate ${name} (${pct}%)`
            : `🧬 Scaffold evolved → mutations now based on ${name} (new best: ${pct}%)`;
        this.log(logMsg, '#6ee7b7');
        const scName = document.getElementById('scaffoldName');
        const scCopy = document.getElementById('scaffoldCopy');
        if (scName) scName.textContent = `${name} (${pct}%)`;
        if (scCopy) {
            scCopy.textContent = this.isOfflinePractice
                ? 'Practice lead evolved locally. Official verification requires Online Verified mode.'
                : 'Future AI molecule cards now mutate this confirmed best scaffold.';
        }
        const div = document.createElement('div');
        div.className = 'scaffold-evolved-toast';
        div.innerHTML = `🧬 <strong>Scaffold ${isFirst ? 'Anchored' : 'Evolved'}!</strong><br><span>AI mutations now build on <em>${name}</em> (${pct}% score)</span>`;
        this.container.appendChild(div);
        setTimeout(() => { div.classList.add('fade-out'); setTimeout(() => div.remove(), 500); }, 4000);
    }

    _getRefinementTip(prelim) {
        if (!prelim) return null;
        if ((prelim.mw || 0) > 500)       return 'MW > 500 Da — try removing a ring or bulky group';
        if ((prelim.logp || 0) > 5)        return 'High lipophilicity — add -OH or -NH₂ to improve absorption';
        if ((prelim.sas || 0) > 6)         return 'Hard to synthesize — simplify the core scaffold';
        if ((prelim.qed || 1) < 0.4)       return 'Low drug-likeness (QED) — balance polarity and MW';
        if (prelim.lipinski_pass === false) return 'Fails Lipinski rules — reduce H-bond donors or MW';
        return null;
    }

    showLockedWarning() {
        // Debounce — don't spam if player holds space or clicks repeatedly
        const now = Date.now();
        if (this._lastLockedWarn && now - this._lastLockedWarn < 1200) return;
        this._lastLockedWarn = now;

        const msgs = [
            '⚠️ Missile still in flight — wait for impact!',
            '⏳ Hold on! Your molecule is still analysing.',
            '🔬 Previous shot in progress — let it finish!',
            '💥 Damage calculating — stand by!',
        ];
        const text = msgs[Math.floor(Math.random() * msgs.length)];

        // Float it near the crosshair / center-top of arena
        const div = document.createElement('div');
        div.className = 'locked-warn';
        div.textContent = text;
        this.container.appendChild(div);
        setTimeout(() => div.remove(), 1600);

        // Also pulse the analyzing badge so player notices it
        const badge = document.getElementById('analyzingOverlay');
        if (badge && badge.style.display !== 'none') {
            badge.classList.add('badge-pulse');
            setTimeout(() => badge.classList.remove('badge-pulse'), 600);
        }
    }

    async launchAttack() {
        if (!this.selectedSmiles || this.attackLocked || this.isGameOver) return;
        // Fire limit — solo run cap
        if (this.firesSubmitted >= this.maxFires) {
            this.log(`All ${this.maxFires} fires used — waiting for results to resolve.`, '#f6ad55');
            return;
        }
        // Lab capacity cap — max 3 simultaneous AI simulations
        if ((this.pendingAiCount || 0) >= this.maxPendingAi) {
            this._showCapacityWarning();
            return;
        }
        this.attackLocked = true;
        this._lockTimestamp = Date.now();
        this.firedCardIdx = this.selectedCardIdx;
        // Decrement missile rack immediately on fire
        this.firesSubmitted = (this.firesSubmitted || 0) + 1;
        this._updateMissileRack(this.firesSubmitted - 1);
        // Last missile fired — schedule end-game popup regardless of other events
        if (this.firesSubmitted >= this.maxFires) {
            clearTimeout(this._endGameTimeout);
            this._endGameTimeout = setTimeout(() => this._startEndGame(), 900);
        }

        const type = document.getElementById('missile-select')?.value || 'standard';
        const isParabolic = document.getElementById('traj-select')?.value === 'nonlinear';
        const color = type === 'hypersonic' ? 0xff00ff : 0x00f2ff;

        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.5),
            new THREE.MeshPhongMaterial({ color, emissive: color }));
        body.rotation.x = Math.PI / 2;
        const group = new THREE.Group(); group.add(body);

        const shipX = this.playerShip ? this.playerShip.position.x : 0;
        const shipY = this.playerShip ? this.playerShip.position.y + 1 : -7;
        group.position.set(shipX, shipY, 32);
        this.scene.add(group);

        const smilesToSend = this.selectedSmiles;
        const molName = this.selectedMolName;

        const bossPos = this.monster ? this.monster.position.clone() : new THREE.Vector3(0, 5, 0);
        const proj = {
            mesh: group, t: 0,
            speed: type === 'hypersonic' ? 2.5 : 1.5,
            isParabolic,
            startPos: group.position.clone(),
            targetPos: bossPos,
            parked: false, hitTime: 0,
            apiResult: null, apiSettled: false,
            apiStarted: false, abortController: null,
            smiles: smilesToSend,
            molName,
        };
        this.projectiles.push(proj);
        this.log(`FIRING: ${molName}`, "#00f2ff");
        // Release lock immediately — pendingAiCount cap is the real concurrency gate
        this.attackLocked = false;
        this._lockTimestamp = null;
    }

    // ── Async pipeline helpers ────────────────────────────────────────────────

    reconAnimationIntensity(smiles) {
        if (!smiles || smiles.length < 5) return 0.3;
        const aromatic  = (smiles.match(/[a-z]/g) || []).length;
        const nitrogen  = (smiles.match(/N/g)      || []).length;
        const rings     = (smiles.match(/\d/g)     || []).length / 2;
        const lenScore  = Math.min(0.3, smiles.length / 200);
        return Math.min(1.0, 0.3 + lenScore
            + Math.min(0.15, aromatic * 0.01)
            + Math.min(0.1,  nitrogen * 0.02)
            + Math.min(0.1,  rings    * 0.03));
    }

    _ensurePendingBadge() {
        if (document.getElementById('gc-pending-badge')) return;
        const hpWrap = document.getElementById('enemy-hp-bar')?.parentElement
            || document.getElementById('enemy-hp-fill')?.closest('.hp-bar-wrapper')
            || document.querySelector('.hud-row');
        if (!hpWrap) return;
        const badge = document.createElement('span');
        badge.id = 'gc-pending-badge';
        badge.style.cssText = 'display:none;margin-left:10px;background:#f5a623;color:#1a1a2e;border-radius:4px;padding:2px 8px;font-size:0.78rem;font-weight:700;letter-spacing:.02em;vertical-align:middle;';
        hpWrap.appendChild(badge);
    }

    updatePendingBadge() {
        this._ensurePendingBadge();
        const badge = document.getElementById('gc-pending-badge');
        if (!badge) return;
        const n = this.pendingAiCount || 0;
        badge.style.display = n > 0 ? 'inline-block' : 'none';
        badge.textContent   = n === 1 ? '1 under Commander review' : `${n} under Commander review`;
        // Pulse the boss health button while attacks are pending
        const bossBtn = document.getElementById('edgeHealthBtn');
        if (bossBtn) bossBtn.classList.toggle('boss--pending-review', n > 0);
        this.renderAssaySlots();
        this._updateLabBriefing();
    }

    _assaySlotForAttack(attackId) {
        return this.assaySlots.find(s => s.attackId === attackId);
    }

    upsertAssaySlot(slot) {
        if (!slot?.attackId) return;
        const existing = this._assaySlotForAttack(slot.attackId);
        if (existing) Object.assign(existing, slot);
        else this.assaySlots.push({ createdAt: Date.now(), ...slot });
        this.assaySlots = this.assaySlots.slice(-this.maxPendingAi);
        this.renderAssaySlots();
    }

    resolveAssaySlot(attackId, result) {
        const slot = this._assaySlotForAttack(attackId);
        if (slot) {
            const mammalUsed = result?.mammal_used === true;
            const finalScore = result?.best_props?.composite_score ?? result?.preliminary?.composite_score ?? slot.score;
            slot.status = result?.damage > 0 ? 'confirmed_hit' : 'confirmed_miss';
            slot.resultText = result?.damage > 0 ? 'Binding confirmed' : 'No binding detected';
            slot.score = finalScore;
            slot.mammalUsed = mammalUsed;
            this.renderAssaySlots();
            // Push to history before removing from live
            this._pushAssayHistory(slot);
            setTimeout(() => {
                this.assaySlots = this.assaySlots.filter(s => s.attackId !== attackId);
                this.renderAssaySlots();
            }, 3200);
        }
    }

    _commanderLabel(mammalUsed, isOffline) {
        if (isOffline) return { text: 'Sim Engine', cls: 'cmd-sim' };
        if (mammalUsed) return { text: '⭐ Chief Commander', cls: 'cmd-chief' };
        return { text: '🧪 Trainee Commander', cls: 'cmd-trainee' };
    }

    _pushAssayHistory(slot) {
        if (!slot) return;
        if (!this.assayHistory) this.assayHistory = [];
        this.assayHistory.unshift({
            molName: slot.molName || 'Molecule',
            score: slot.score,
            rdkitScore: slot.rdkitScore,
            mammalUsed: slot.mammalUsed,
            status: slot.status,
            ts: Date.now(),
        });
        this._renderAssayHistory();
    }

    _renderAssayHistory() {
        const list = document.getElementById('assayHistoryList');
        if (!list) return;
        if (!this.assayHistory || !this.assayHistory.length) {
            list.innerHTML = '<div class="assay-history-empty">No completed assays yet.</div>';
            return;
        }
        list.innerHTML = this.assayHistory.slice(0, 30).map(h => {
            const pct = h.score != null ? `${Math.round(h.score * 100)}%` : '--';
            const rdPct = h.rdkitScore != null ? `${Math.round(h.rdkitScore * 100)}%` : null;
            const cmd = this._commanderLabel(h.mammalUsed, this.isOfflinePractice);
            const hit = h.status === 'confirmed_hit';
            return `<div class="assay-history-row ${hit ? 'hist-hit' : 'hist-miss'}">
                <div class="hist-mol">${h.molName}</div>
                <div class="hist-scores">
                    <span class="hist-final ${hit ? 'hist-score-hit' : 'hist-score-miss'}">${pct}</span>
                    ${rdPct ? `<span class="hist-rdkit" title="Trainee score">${rdPct} Trainee</span>` : ''}
                </div>
                <div class="hist-cmd ${cmd.cls}">${cmd.text}</div>
            </div>`;
        }).join('');
    }

    _initAssayTabs() {
        const btnLive = document.getElementById('assayTabLive');
        const btnHist = document.getElementById('assayTabHistory');
        const paneLive = document.getElementById('assayTabPanelLive');
        const paneHist = document.getElementById('assayTabPanelHistory');
        if (!btnLive || !btnHist) return;
        btnLive.addEventListener('click', () => {
            btnLive.classList.add('active'); btnLive.setAttribute('aria-selected', 'true');
            btnHist.classList.remove('active'); btnHist.setAttribute('aria-selected', 'false');
            paneLive.style.display = ''; paneHist.style.display = 'none';
        });
        btnHist.addEventListener('click', () => {
            btnHist.classList.add('active'); btnHist.setAttribute('aria-selected', 'true');
            btnLive.classList.remove('active'); btnLive.setAttribute('aria-selected', 'false');
            paneLive.style.display = 'none'; paneHist.style.display = '';
            this._renderAssayHistory();
        });
    }

    renderAssaySlots() {
        const root = document.getElementById('assaySlots');
        const capEl = document.getElementById('assayCapacityText');
        if (capEl) capEl.textContent = `${this.pendingAiCount || 0}/${this.maxPendingAi}`;
        if (!root) return;
        const slots = [];
        for (let i = 0; i < this.maxPendingAi; i++) {
            slots.push(this.assaySlots[i] || null);
        }
        root.innerHTML = slots.map((slot, i) => {
            if (!slot) {
                return `<div class="assay-slot empty">
                    <div class="assay-slot-top"><span>SLOT ${i + 1}</span><strong>OPEN</strong></div>
                    <div class="assay-slot-body">Fire a molecule to start an assay.</div>
                </div>`;
            }
            const isConfirmed = slot.status === 'confirmed_hit' || slot.status === 'confirmed_miss';
            const cmd = this._commanderLabel(isConfirmed ? slot.mammalUsed : false, this.isOfflinePractice);
            const finalPct = slot.score != null ? `${Math.round(slot.score * 100)}%` : '--';
            const rdPct = slot.rdkitScore != null ? `${Math.round(slot.rdkitScore * 100)}%` : null;
            const statusLabel = {
                launched: 'Launched',
                field_report: 'Field Report',
                binding_ai: this.isOfflinePractice ? '⚡ Simulating' : '⏳ Chief Review',
                confirmed_hit: '✅ Binding Confirmed',
                confirmed_miss: '❌ No Binding',
            }[slot.status] || 'Processing';
            const cls = slot.status || 'binding_ai';
            return `<div class="assay-slot ${cls}">
                <div class="assay-slot-top"><span>SLOT ${i + 1}</span><strong>${statusLabel}</strong></div>
                <div class="assay-slot-name">${slot.molName || 'Molecule'}</div>
                <div class="assay-slot-score-row">
                    <span class="assay-slot-score">${isConfirmed ? finalPct : (rdPct || finalPct)}</span>
                    <span class="assay-slot-scorer ${cmd.cls}">${isConfirmed ? cmd.text : (this.isOfflinePractice ? '⚡ Sim Engine' : '🧪 Trainee Commander')}</span>
                </div>
                ${isConfirmed && rdPct ? `<div class="assay-slot-rdkit">Trainee: ${rdPct} → Chief: ${finalPct}</div>` : ''}
                <div class="assay-slot-body">${slot.resultText || slot.tip || (this.isOfflinePractice ? 'Browser-only simulation.' : 'Awaiting Chief Commander review.')}</div>
            </div>`;
        }).join('');
    }

    // ── Lab Briefing waiting room ──────────────────────────────────────────────

    _labBriefingStart() {
        const tips = window.GC_DISCOVERY_TIPS;
        if (!tips || !tips.length) return;
        if (this._lbActive) return;
        this._lbActive = true;
        this._lbIndex = Math.floor(Math.random() * tips.length);
        this._lbShowTip();
        this._lbTimer = setInterval(() => {
            this._lbIndex = (this._lbIndex + 1) % tips.length;
            this._lbShowTip();
        }, 9000);
        const card = document.getElementById('labBriefingCard');
        if (card) { card.style.display = 'flex'; card.classList.add('lb-enter'); }
        const dismiss = document.getElementById('lbDismiss');
        if (dismiss) dismiss.onclick = () => this._labBriefingStop(true);
    }

    _lbShowTip() {
        const tips = window.GC_DISCOVERY_TIPS;
        if (!tips) return;
        const t = tips[this._lbIndex % tips.length];
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        set('lbCategory', t.category);
        set('lbIcon', t.icon);
        set('lbTitle', t.title);
        set('lbBody', t.body);
        set('lbFact', t.fact);
        set('lbSlotCount', this.pendingAiCount || this.maxPendingAi);
        // Progress dots
        const dotsEl = document.getElementById('lbDots');
        if (dotsEl) {
            dotsEl.innerHTML = tips.slice(0, Math.min(12, tips.length)).map((_, i) =>
                `<span class="lb-dot${i === this._lbIndex % Math.min(12, tips.length) ? ' lb-dot-active' : ''}"></span>`
            ).join('');
        }
        // Fade animation
        const card = document.getElementById('labBriefingCard');
        if (card) { card.classList.remove('lb-fade'); void card.offsetWidth; card.classList.add('lb-fade'); }
    }

    _labBriefingStop(manual = false) {
        if (!this._lbActive && !manual) return;
        this._lbActive = false;
        if (this._lbTimer) { clearInterval(this._lbTimer); this._lbTimer = null; }
        const card = document.getElementById('labBriefingCard');
        if (card) {
            card.classList.add('lb-exit');
            setTimeout(() => { card.style.display = 'none'; card.classList.remove('lb-enter', 'lb-exit', 'lb-fade'); }, 380);
        }
    }

    _updateLabBriefing() {
        const full = (this.pendingAiCount || 0) >= (this.maxPendingAi || 3);
        if (full && !this._lbActive) this._labBriefingStart();
        else if (!full && this._lbActive) this._labBriefingStop();
    }

    // ── End Lab Briefing ───────────────────────────────────────────────────────

    showFieldReport(data) {
        this.pendingAiCount = (this.pendingAiCount || 0) + 1;
        this.updatePendingBadge();
        this.updateCmdReviewStrip();
        const prelim = data.preliminary || {};
        const rdkit  = prelim.rdkit_score != null ? Math.round(prelim.rdkit_score * 100) : '?';
        const lip    = prelim.lipinski_pass ? '✓ Lipinski' : '✗ Lipinski';
        const qedStr = prelim.qed != null ? ` · QED ${Math.round(prelim.qed * 100)}%` : '';
        this.log(`FIELD REPORT: Drug-likeness ${rdkit}%${qedStr} · ${lip} — AI binding simulation running…`, '#f5a623');
        const attackId = data.attack?.id || data.local_attack_id;
        if (attackId) {
            this.upsertAssaySlot({
                attackId,
                molName: data.molName || data.attack?.mol_name || data.attack?.name || this.selectedMolName,
                status: 'binding_ai',
                score: prelim.rdkit_score ?? prelim.composite_score,
                rdkitScore: prelim.rdkit_score ?? null,
                mammalUsed: false,
                tip: this._getRefinementTip(prelim) || (this.isOfflinePractice ? 'Simulation in progress.' : 'Awaiting Chief Commander review.'),
            });
        }
        return { rdkit, lip, qedStr, qed: prelim.qed, lipinski_pass: prelim.lipinski_pass };
    }

    clearFieldReport(attackId) {
        this.pendingAiCount = Math.max(0, (this.pendingAiCount || 0) - 1);
        this.updatePendingBadge();
        this.updateCmdReviewStrip();
        if (this.pendingAiCount === 0) this.log('All AI binding simulations complete.', '#6ee7b7');
    }

    updateCmdReviewStrip() {
        const strip = document.getElementById('cmdReviewStrip');
        if (!strip) return;
        if (document.getElementById('assayPipelinePanel')) {
            strip.style.display = 'none';
            return;
        }
        const n = this.pendingAiCount || 0;
        if (n === 0) {
            strip.style.display = 'none';
            strip.style.borderColor = '';
            return;
        }
        strip.style.display = 'flex';
        // Capacity state
        const atCap = n >= this.maxPendingAi;
        strip.style.borderColor = atCap ? 'rgba(255,62,62,0.55)' : '';
        const textEl = document.getElementById('cmdStripText');
        const timeEl = strip.querySelector('.cmd-strip-time');
        const hintEl = strip.querySelector('.cmd-strip-hint');
        if (textEl) {
            textEl.textContent = atCap
                ? `Lab full (${n}/${this.maxPendingAi}) — wait for a result`
                : n === 1 ? '1 molecule under AI binding simulation' : `${n}/${this.maxPendingAi} molecules simulating`;
            textEl.style.color = atCap ? '#ff6b63' : '#f5a623';
        }
        // Show refinement tip when 2+ pending
        const tip = n >= 2 && this._lastPrelimData ? this._getRefinementTip(this._lastPrelimData) : null;
        if (tip && hintEl) {
            hintEl.textContent = `💡 ${tip}`;
            hintEl.style.color = '#6ee7b7';
        } else if (hintEl) {
            hintEl.textContent = atCap ? 'fire unlocks when a result arrives' : 'fire another molecule while waiting';
            hintEl.style.color = '';
        }
        if (timeEl) timeEl.style.display = atCap ? 'none' : '';
    }

    transitionToCommanderReview(molName, prelimData) {
        const guide = document.getElementById('dockingGuide');
        if (!guide || guide.style.display === 'none') return;

        // Stop progress bar animation
        if (this._dgRaf) { cancelAnimationFrame(this._dgRaf); this._dgRaf = null; }
        if (this._dgAutoDismiss) { clearTimeout(this._dgAutoDismiss); this._dgAutoDismiss = null; }

        // Switch visual mode
        guide.classList.add('dg-commander-mode');
        guide.classList.remove('dg-complete');
        const titleEl = document.getElementById('dgTitle');
        const iconEl  = document.getElementById('dgIcon');
        if (titleEl) titleEl.textContent = 'COMMANDER REVIEW IN PROGRESS';
        if (iconEl)  iconEl.textContent  = '🛡️';

        // Swap phases to Commander Review steps
        const phasesEl = document.getElementById('dgPhases');
        if (phasesEl) {
            phasesEl.innerHTML = `
                <span class="dg-phase-step done">✅ Launched</span>
                <span class="dg-phase-arrow">▶</span>
                <span class="dg-phase-step active">⚡ AI Simulation</span>
                <span class="dg-phase-arrow">▶</span>
                <span class="dg-phase-step">⏳ HP Update</span>
            `;
        }

        // Hide insight, show commander section
        const insightEl = document.getElementById('dgInsightSection');
        const cmdEl     = document.getElementById('dgCommanderSection');
        if (insightEl) insightEl.style.display = 'none';
        if (cmdEl)     cmdEl.style.display = '';

        // Fill in prelim score
        const prelim = prelimData || {};
        const rdkit  = prelim.rdkit_score != null ? Math.round(prelim.rdkit_score * 100) : null;
        const lip    = prelim.lipinski_pass ? '✓ Lipinski pass' : '✗ Lipinski fail';
        const qed    = prelim.qed != null ? ` · QED ${Math.round(prelim.qed * 100)}%` : '';
        const prelimEl = document.getElementById('dgCmdPrelim');
        if (prelimEl) {
            prelimEl.textContent = rdkit != null
                ? `🧪 Drug-Likeness: ${rdkit}%${qed} · ${lip}`
                : `🧪 Preliminary analysis complete`;
        }

        // Swap wait hint and show GOT IT button
        const waitHint = document.getElementById('dgWaitHint');
        const resumeBtn = document.getElementById('dgResumeBtn');
        const gotItBtn  = document.getElementById('dgGotItBtn');
        if (waitHint)  waitHint.style.display = 'none';
        if (resumeBtn) resumeBtn.style.display = 'none';
        if (gotItBtn) {
            gotItBtn.style.display = '';
            gotItBtn.onclick = () => this._dismissCommanderGuide();
        }

        // Enable pointer events so user can dismiss
        guide.style.pointerEvents = 'auto';
        // Click anywhere on the guide card to dismiss (the binding keeps processing).
        guide.onclick = (e) => { if (e.target.closest('a,input,select')) return; this._dismissCommanderGuide(); };

        // Auto-dismiss after 7s
        this._dgAutoDismiss = setTimeout(() => this._dismissCommanderGuide(), 7000);
    }

    _dismissCommanderGuide() {
        if (this._dgAutoDismiss) { clearTimeout(this._dgAutoDismiss); this._dgAutoDismiss = null; }
        const guide = document.getElementById('dockingGuide');
        if (!guide || guide.style.display === 'none') return;
        guide.classList.add('dg-exit');
        setTimeout(() => {
            guide.style.display = 'none';
            guide.classList.remove('dg-exit', 'dg-commander-mode');
            guide.style.pointerEvents = '';
            // Reset for next use
            const titleEl = document.getElementById('dgTitle');
            const iconEl  = document.getElementById('dgIcon');
            if (titleEl) titleEl.textContent = 'DOCKING IN PROGRESS';
            if (iconEl)  iconEl.textContent  = '🔬';
            const insightEl = document.getElementById('dgInsightSection');
            const cmdEl     = document.getElementById('dgCommanderSection');
            if (insightEl) insightEl.style.display = '';
            if (cmdEl)     cmdEl.style.display = 'none';
            const gotItBtn  = document.getElementById('dgGotItBtn');
            const waitHint  = document.getElementById('dgWaitHint');
            if (gotItBtn) gotItBtn.style.display = 'none';
            if (waitHint) waitHint.style.display = '';
            const phasesEl = document.getElementById('dgPhases');
            if (phasesEl) {
                phasesEl.innerHTML = `
                    <span class="dg-phase-step" id="dgStep0">🧬 Membrane</span>
                    <span class="dg-phase-arrow">▶</span>
                    <span class="dg-phase-step" id="dgStep1">🔗 Binding</span>
                    <span class="dg-phase-arrow">▶</span>
                    <span class="dg-phase-step" id="dgStep2">⚗️ Docking</span>
                `;
            }
        }, 380);
    }

    async pollAiResult(attackId, molName) {
        const interval = window.GC_POLL_INTERVAL_MS || 3000;
        const maxPolls = Math.ceil(120000 / interval);
        let polls = 0;
        while (polls < maxPolls) {
            await new Promise(r => setTimeout(r, interval));
            polls++;
            try {
                const r = await fetch(`/api/v3/game/attack/${attackId}/ai-result`);
                if (r.status === 202) continue;
                if (!r.ok) continue;
                const data = await r.json();
                if (data.ai_status === 'pending_ai') continue;
                if (typeof idbClearPending === 'function') idbClearPending(attackId);
                // Remove card slot from pending map and flash confirmation colour
                this.pendingBySlot.forEach((aid, slot) => {
                    if (aid === attackId) {
                        this.pendingBySlot.delete(slot);
                        const cardEl = document.getElementById(`card-${slot}`);
                        if (cardEl) {
                            const cls = (data.damage > 0) ? 'attack-card--confirmed-hit' : 'attack-card--confirmed-miss';
                            cardEl.classList.add(cls);
                        }
                    }
                });
                // Brief "result arrived" flash on the strip before hiding
                const strip = document.getElementById('cmdReviewStrip');
                if (strip && strip.style.display !== 'none') {
                    const textEl = document.getElementById('cmdStripText');
                    if (textEl) textEl.textContent = data.damage > 0 ? 'Binding confirmed! HP updated' : 'AI result: no binding detected';
                    strip.style.borderColor = data.damage > 0 ? 'rgba(63,185,80,0.6)' : 'rgba(139,148,158,0.4)';
                }
                this.resolveAssaySlot(attackId, data);
                this.clearFieldReport(attackId);
                // If ai result comes back before missile animation finishes, attach it
                const pendingProj = this.projectiles.find(p => p._asyncAttackId === attackId);
                if (pendingProj) {
                    pendingProj.apiResult = data;
                    pendingProj.apiSettled = true;
                } else {
                    // Missile already cleaned up — apply result directly
                    this.applyAttackResult(data, null);
                }
                return;
            } catch (_) { /* network hiccup, keep polling */ }
        }
        if (typeof idbClearPending === 'function') idbClearPending(attackId);
        this.pendingBySlot.forEach((aid, slot) => { if (aid === attackId) this.pendingBySlot.delete(slot); });
        this.resolveAssaySlot(attackId, { damage: 0 });
        this.clearFieldReport(attackId);
        this.log('Commander review timed out — score unavailable. Admin can reprocess.', '#ff3e3e');
    }

    // ─────────────────────────────────────────────────────────────────────────

    startAttackScoring(proj) {
        if (!proj || proj.apiStarted) return;
        proj.apiStarted = true;

        if (this.isOfflinePractice) {
            const result = window.OfflineDeep2Lead?.scoreAttack({
                targetId: window.GAME_BOSS_ID,
                smiles: proj.smiles,
                knownScore: this.knownScore,
            });
            if (!result) {
                proj.apiResult = { error: 'Offline simulation engine unavailable.' };
                proj.apiSettled = true;
                return;
            }
            const attackId = result.local_attack_id;
            const slotIdx = this.firedCardIdx ?? 0;
            proj._asyncAttackId = attackId;
            result.molName = proj.molName;
            result.attack = { id: attackId };
            result.is_new_best = (result.best_props?.composite_score || 0) > (this.bestScore || 0);
            result.new_hp = Math.max(0, this.bossHP - result.damage);
            result.session = {
                attacks_count: this.attackCount + 1,
                best_score: Math.max(this.bestScore || 0, result.best_props?.composite_score || 0),
            };
            result.won = (result.best_props?.composite_score || 0) >= this.winThreshold || result.new_hp <= 0;
            result.lost = false;
            this.pendingBySlot.set(slotIdx, attackId);
            this._lastPrelimData = result.preliminary || null;
            this.showFieldReport(result);
            this.transitionToCommanderReview(proj.molName, result.preliminary || {});
            setTimeout(() => this.refreshOneCard(slotIdx), 400);
            setTimeout(() => {
                proj.apiResult = result;
                proj.apiSettled = true;
            }, 1100);
            return;
        }

        if (!this.sessionId) {
            proj.apiResult = { error: 'Game session is not ready yet.' };
            proj.apiSettled = true;
            return;
        }

        const controller = new AbortController();
        proj.abortController = controller;
        fetch(`/api/v3/game/session/${this.sessionId}/attack`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ smiles: proj.smiles, tuning: window.MoleculeTuning?.get() }),
            signal: controller.signal,
        }).then(async r => {
            let data = {};
            try { data = await r.json(); } catch (_) {}
            if (!r.ok) {
                data.error = data.error || `Attack failed with HTTP ${r.status}`;
                data.http_status = r.status;
                proj.apiResult = data;
                proj.apiSettled = true;
                return;
            }
            // Async mode: 202 = pending AI confirmation
            if (r.status === 202 && data.ai_status === 'pending_ai') {
                const attackId = data.attack?.id;
                const slotIdx  = this.firedCardIdx ?? 0;
                if (attackId) {
                    proj._asyncAttackId = attackId;
                    this.pendingBySlot.set(slotIdx, attackId);
                }
                // Remove missile from scene immediately — HP won't change until confirmed
                this.scene.remove(proj.mesh);
                const pIdx = this.projectiles.indexOf(proj);
                if (pIdx > -1) this.projectiles.splice(pIdx, 1);
                this.attackLocked = false;
                // Store prelim data for refinement tips
                this._lastPrelimData = data.preliminary || null;
                data.molName = proj.molName;
                // Transition docking guide to Commander Review mode (instead of closing it)
                this.transitionToCommanderReview(proj.molName, data.preliminary || {});
                this.showFieldReport(data);
                // Replace the fired card slot — renderDeck will style it as pending
                setTimeout(() => this.refreshOneCard(slotIdx), 400);
                if (attackId) {
                    if (typeof idbSavePending === 'function') idbSavePending(attackId, this.sessionId, proj.molName);
                    this.pollAiResult(attackId, proj.molName);
                }
                return;
            }
            // Sync mode (ATTACK_ASYNC_ENABLED=false) — existing behavior
            proj.apiResult = data;
            proj.apiSettled = true;
        }).catch(err => {
            if (err && err.name === 'AbortError') return;
            proj.apiResult = { error: 'Network error while scoring the molecule.' };
            proj.apiSettled = true;
        });
    }

    showAnalyzing(molName) {
        const el = document.getElementById('analyzingOverlay');
        const mn = document.getElementById('analyzingMolName');
        if (el) el.style.display = 'flex';
        if (mn) mn.textContent = molName || '';
        document.getElementById('edgeActivityBtn')?.classList.add('edge-blink');
        if (this.monster) {
            this.monster.traverse(m => {
                if (m.isMesh && m.material && m.material.emissive) m.material.emissive.setHex(0xffaa00);
            });
        }
        this.showDockingGuide(molName); // show educational guide during docking
    }

    hideAnalyzing() {
        const el = document.getElementById('analyzingOverlay');
        if (el) el.style.display = 'none';
        document.getElementById('edgeActivityBtn')?.classList.remove('edge-blink');
        const profile = this.bossProfile;
        if (this.monster) {
            this.monster.traverse(m => {
                if (m.isMesh && m.material && m.material.emissive) m.material.emissive.setHex(profile.emissive || 0x000000);
            });
        }
        this.hideDockingGuide(); // hide educational guide when docking completes
    }

    applyAttackResult(data, proj) {
        this.hideAnalyzing();
        if (proj) {
            this.scene.remove(proj.mesh);
            const i = this.projectiles.indexOf(proj);
            if (i > -1) this.projectiles.splice(i, 1);
        }

        if (!data || data.error) {
            this.showAttackError(data?.error || 'Molecule scoring failed. Try firing again.');
            this.attackLocked = false;
            this.refreshOneCard(this.firedCardIdx ?? 0);
            return;
        }

        const damage = data.damage || 0;
        const newHP = data.new_hp;
        const props = data.best_props || {};
        const composite = props.composite_score || 0;
        const isNewBest = data.is_new_best || false;

        if (data.local_attack_id) {
            this.pendingBySlot.forEach((aid, slot) => {
                if (aid === data.local_attack_id) {
                    this.pendingBySlot.delete(slot);
                    const cardEl = document.getElementById(`card-${slot}`);
                    if (cardEl) cardEl.classList.add(data.damage > 0 ? 'attack-card--confirmed-hit' : 'attack-card--confirmed-miss');
                }
            });
            this.resolveAssaySlot(data.local_attack_id, data);
            this.clearFieldReport(data.local_attack_id);
        }

        // Only deduct boss HP when molecule scores in the green zone (≥ known drug score)
        const inGreenZone = composite >= (this.knownScore || 0);
        if (inGreenZone) this.bossHP = newHP;
        else this.log('Low binding — no damage to target.', '#7890a5');

        // Always track the all-time highest score and best molecule (client-side authority)
        const molName = proj?.molName || data.molName || data.attack?.mol_name || null;
        const isClientBest = composite > this.bestScore;
        if (isClientBest) {
            this.bestScore = composite;
            if (molName) this.bestConfirmedMolName = molName;
            this._isCommunitySeed = false;  // player now owns a personal best
            if (data.best_smiles) {
                const prevScaffold = this.bestConfirmedSmiles;
                this.bestConfirmedSmiles = data.best_smiles;
                this._showScaffoldEvolution(data.best_smiles, composite, prevScaffold);
            }
        } else if (data.is_new_best && data.best_smiles && data.best_smiles !== this.bestConfirmedSmiles) {
            if (molName) this.bestConfirmedMolName = molName;
            const prevScaffold = this.bestConfirmedSmiles;
            this.bestConfirmedSmiles = data.best_smiles;
            this._showScaffoldEvolution(data.best_smiles, composite, prevScaffold);
        }
        this.attackCount = data.session?.attacks_count || (this.attackCount + 1);
        // Feed the tuning panel so it can nudge the player to experiment when stuck.
        window.MoleculeTuning?.trackResult(isClientBest || !!data.is_new_best);
        // Paint the multi-objective Scientific Scorecard for this candidate (no-op if absent).
        window.EvalScorecard?.update(data.attack || data.best_props);

        // Guide: after first successful attack
        if (this.attackCount === 1) {
            setTimeout(() => window.GuideSystem?.trigger('after_first_attack'), 1200);
        }

        // Log attack for notebook
        this.attackLog.push({ n: this.attackCount, composite, molName: proj?.molName || '?' });

        // RP earned
        if (data.rp_earned) {
            this.totalRp += data.rp_earned;
            const rpEl = document.getElementById('rp-display');
            if (rpEl) rpEl.textContent = `⭐ ${this.totalRp} RP`;
            if (data.rp_earned > 10) this.log(`+${data.rp_earned} RP earned!`, '#f5c518');
        }

        // Memory penalty note
        if (data.memory_penalty) {
            this.log('⚠️ Molecular memory penalty — try a novel scaffold!', '#888');
            this.pulseHudIcon('edgeActivityBtn', 'edge-warning', 1800);
        }

        // Phase transition
        if (data.phase_changed && data.session) {
            const newPhase = data.session.phase ?? this.bossPhase;
            if (newPhase !== this.bossPhase) {
                this.bossPhase = newPhase;
                this.triggerPhaseTransition(newPhase, data.new_mutation);
            }
        } else if (data.new_mutation) {
            this.showMutationAlert(data.new_mutation);
        }

        if (composite >= 0.55) {
            this.comboCount++;
            this.consecutiveLowScores = 0;
        } else {
            this.comboCount = 0;
            this.consecutiveLowScores = (this.consecutiveLowScores || 0) + 1;
        }
        this.updateComboDisplay();
        this.updateBaselineStrip(composite);
        this.addJourneyDot(composite, proj?.molName || '?');
        if (composite >= this.knownScore) this.liveNoveltyCheck(data.best_smiles || '');
        this.checkAndShowHint();

        const comboDmgBonus = this.comboCount >= 3 ? 1.25 : 1;
        this.createExplosion(this.monster.position.clone(), this.bossProfile.color || 0xff3e3e, 2 * comboDmgBonus);
        this.showFloatingDamage(damage * comboDmgBonus, isNewBest, composite);
        this.updateHUD();
        this.showScienceCard(data);
        this.setBossWounded();

        // Skip "Continue or Win" dialog when fires are already exhausted — end-game handles it
        if (data.won && this.firesSubmitted < this.maxFires) {
            this.stopRunTimer(); this._labBriefingStop(); this.showContinueOrWin(data); return;
        }
        if (data.lost) {
            this.isGameOver = true;
            this.stopRunTimer();
            this._labBriefingStop();
            const r = document.getElementById('game-over-reason');
            if (r) r.textContent = 'You exhausted all attack attempts without defeating the pathogen. Try easier difficulty or a different molecule strategy.';
            document.getElementById('screen-game-over').style.display = 'flex';
            this.showPatientOutcome(false);
            if (this.outbreakTimer) clearInterval(this.outbreakTimer);
            return;
        }

        // Last pending result resolved while end-game overlay is open → finalize
        if (this.isGameOver && this.pendingAiCount === 0) {
            const overlay = document.getElementById('firesEndOverlay');
            if (overlay?.classList.contains('visible')) {
                this._updateEndGameCalc();
                setTimeout(() => this._finalizeEndGame(), 600);
            }
            return;
        }
        // Update calculating overlay count while waiting
        if (this.isGameOver && this.pendingAiCount > 0) {
            this._updateEndGameCalc();
        }

        this.attackLocked = false;
        // Only replace the slot that was fired — other cards stay unchanged
        setTimeout(() => this.refreshOneCard(this.firedCardIdx ?? 0), 500);
    }

    showAttackError(message) {
        const text = String(message || 'Molecule scoring failed. Try again.').substring(0, 140);
        this.log(`SCORING ERROR: ${text}`, "#ff3e3e");
        this.pulseHudIcon('edgeActivityBtn', 'edge-warning', 1800);
        const div = document.createElement('div');
        div.className = 'locked-warn';
        div.style.borderColor = 'rgba(255,62,62,0.55)';
        div.style.color = '#ff6b63';
        div.textContent = `⚠️ ${text}`;
        this.container.appendChild(div);
        setTimeout(() => div.remove(), 2600);
    }

    showFloatingDamage(damage, isNewBest, composite) {
        const div = document.createElement('div');
        div.className = 'float-dmg' + (isNewBest ? ' float-dmg-best' : damage > 0 ? ' float-dmg-hit' : ' float-dmg-miss');
        const pct = composite !== undefined ? Math.round(composite * 100) : null;
        if (pct !== null) {
            const beatKnown = composite >= this.knownScore;
            div.textContent = isNewBest ? `⭐ ${pct}% candidate score — New Lead!` : beatKnown ? `✅ ${pct}% — Advances for review!` : `${pct}% candidate score`;
        } else {
            div.textContent = damage > 0 ? `${damage.toFixed(1)} pts` : 'Candidate held';
        }
        const arena = this.container.getBoundingClientRect();
        div.style.left = (arena.width * 0.45 + (Math.random()-.5)*60) + 'px';
        div.style.top = (arena.height * 0.35) + 'px';
        this.container.appendChild(div);
        setTimeout(() => div.remove(), 1800);
    }

    showScienceCard(data) {
        const props = data.best_props || {};
        const composite = props.candidate_score ?? props.composite_score ?? 0;
        const qed = props.qed || 0;
        const sas = props.sas || 5;
        const lipinski = props.lipinski_pass;
        const tanimoto = props.tanimoto || 0;
        const isNewBest = data.is_new_best;

        document.getElementById('scMolName').textContent = molCodename(data.best_smiles || '');
        document.getElementById('scPowerVal').textContent = `${Math.round(composite * 100)}%`;
        document.getElementById('scPowerVal').style.color = composite >= 0.65 ? '#3fb950' : composite >= 0.5 ? '#f6ad55' : '#ff3e3e';
        document.getElementById('scQED').textContent = toStars(qed, 1);
        document.getElementById('scSAS').textContent = sasToStars(sas);
        document.getElementById('scLipinski').textContent = lipinski ? '✅ Yes' : '❌ No';

        // Use the evidence-bounded backend explanation. Presentation code must
        // not infer toxicity, efficacy, or manufacturability from heuristics.
        const msg = props.summary || `Candidate ranked at ${Math.round(composite * 100)}% for further computational review. Toxicity and manufacturing were not evaluated.`;
        document.getElementById('scMsg').textContent = msg;
        const nb = document.getElementById('scNewBest');
        if (nb) nb.style.display = isNewBest ? 'block' : 'none';

        const card = document.getElementById('scienceCard');
        if (card) card.classList.add('visible');

        if (this.scienceCardTimer) clearTimeout(this.scienceCardTimer);
        this.scienceCardTimer = setTimeout(() => this.hideScienceCard(), 7000);

        // Play the matching pre-generated hit clip
        const hitKey = composite >= 0.80 ? 'hit_perfect'
                     : composite >= 0.70 ? 'hit_excellent'
                     : composite >= 0.60 ? 'hit_good'
                     : composite >= 0.50 ? 'hit_moderate'
                     : composite >= 0.40 ? 'hit_weak'
                     : 'hit_minimal';
        audioMgr.playKey(hitKey);
    }

    hideScienceCard() {
        const card = document.getElementById('scienceCard');
        if (card) card.classList.remove('visible');
        if (this.scienceCardTimer) { clearTimeout(this.scienceCardTimer); this.scienceCardTimer = null; }
    }

    setBossWounded() {
        const hpPct = this.bossHP / (this.bossInitialHP || 300);
        if (hpPct < 0.5 && this.bossProfile.rotY) {
            this.bossProfile._rotYBoost = this.bossProfile.rotY * 0.5;
        }
        // Update phase indicator text
        const phases = ['', '⚠️ PHASE 2 — WOUNDED', '🔴 PHASE 3 — CRITICAL'];
        const pi = document.getElementById('phaseIndicator');
        if (pi && this.bossPhase > 0) {
            pi.textContent = phases[this.bossPhase] || '';
            pi.style.display = 'block';
        }
    }

    triggerPhaseTransition(newPhase, mutation) {
        const phaseTaunts = [null, window.GAME_PHASE2_TAUNT, window.GAME_PHASE3_TAUNT];
        const taunt = phaseTaunts[newPhase];
        const phaseColors = [0x000000, 0xff6600, 0xff0000];
        const phaseColor = phaseColors[newPhase] || 0xff0000;

        // Flash boss with phase colour
        if (this.monster) {
            this.monster.traverse(m => {
                if (m.isMesh && m.material?.emissive) m.material.emissive.setHex(phaseColor);
            });
            setTimeout(() => {
                this.monster?.traverse(m => {
                    if (m.isMesh && m.material?.emissive) m.material.emissive.setHex(this.bossProfile.emissive || 0);
                });
            }, 600);
        }

        // Phase banner
        const phaseLabels = ['', 'PHASE 2: WOUNDED', 'PHASE 3: CRITICAL'];
        this.log(`⚡ ${phaseLabels[newPhase] || 'NEW PHASE'} — pathogen adapting!`, '#ff6600');

        if (taunt) {
            const phaseDiv = document.createElement('div');
            phaseDiv.className = 'ff-alert';
            phaseDiv.style.cssText = 'border-color:#ff6600;color:#ff6600;text-shadow:0 0 12px #ff6600;font-size:17px;';
            phaseDiv.textContent = `💀 ${taunt}`;
            this.container.appendChild(phaseDiv);
            setTimeout(() => phaseDiv.remove(), 3500);
            // Play pre-generated phase taunt
            const phaseKey = newPhase === 1 ? 'phase2' : 'phase3';
            setTimeout(() => audioMgr.playKey(phaseKey), 800);
        }

        if (mutation) this.showMutationAlert(mutation);
    }

    showMutationAlert(mutation) {
        const el = document.getElementById('mutationAlert');
        if (!el) return;
        document.getElementById('mutAlertIcon').textContent = mutation.icon || '🧬';
        document.getElementById('mutAlertName').textContent = mutation.name || 'Unknown Mutation';
        document.getElementById('mutAlertDesc').textContent = mutation.description || '';
        el.style.display = 'flex';
        this.log(`🧬 MUTATION: ${mutation.name}`, '#ff3e3e');
        setTimeout(() => { el.style.display = 'none'; }, 4500);
        // Play pre-generated mutation clip, fall back to dynamic TTS
        const mutKey = `mut_${mutation.id}`;
        if (audioMgr.cache[mutKey]) audioMgr.playKey(mutKey);
        else this.playTTS(`Warning! Pathogen mutation: ${mutation.name}. ${(mutation.description||'').substring(0,100)}`);
    }

    startOutbreakTimer() {
        const el = document.getElementById('outbreak-timer');
        if (el) el.style.display = 'block';
        this.outbreakTimer = setInterval(() => {
            this.outbreakTimeLeft--;
            const m = Math.floor(this.outbreakTimeLeft / 60);
            const s = String(this.outbreakTimeLeft % 60).padStart(2, '0');
            if (el) {
                el.textContent = `⏱ ${m}:${s}`;
                if (this.outbreakTimeLeft <= 60) el.classList.add('critical');
            }
            // Escalate spore rate every 2 minutes
            if (this.outbreakTimeLeft % 120 === 0 && this.outbreakTimeLeft > 0) {
                this.log('🦠 OUTBREAK ESCALATING — spore pressure rising!', '#ff3e3e');
                const diff = document.getElementById('diff-select')?.value || 'normal';
                const baseRate = DIFFICULTY[diff]?.spawnRate || 4000;
                const escalation = Math.max(1200, baseRate - ((480 - this.outbreakTimeLeft) / 120) * 600);
                if (this.spawnTimer) clearInterval(this.spawnTimer);
                this.spawnTimer = setInterval(() => this.spawnObstacle(), escalation);
            }
            if (this.outbreakTimeLeft <= 0) {
                clearInterval(this.outbreakTimer);
                if (!this.isGameOver) {
                    this.isGameOver = true;
                    this.stopRunTimer();
                    const r = document.getElementById('game-over-reason');
                    if (r) r.textContent = 'The outbreak window closed. The pathogen spread beyond containment.';
                    document.getElementById('screen-game-over').style.display = 'flex';
                    this.showPatientOutcome(false);
                }
            }
        }, 1000);
    }

    async loadLeaderboard() {
        if (this.isOfflinePractice) {
            const list = document.getElementById('lbList');
            if (list) list.innerHTML = '<div style="opacity:0.65;font-size:10px;padding:8px;">Offline practice has no leaderboard. Start Online Verified mode for official ranking.</div>';
            return;
        }
        try {
            const resp = await fetch(`/api/v3/game/leaderboard/${window.GAME_BOSS_ID}`);
            const entries = await resp.json();
            const list = document.getElementById('lbList');
            if (!list) return;
            if (!entries.length) { list.innerHTML = '<div style="opacity:0.5;font-size:10px;padding:8px;">No entries yet — be first!</div>'; return; }
            list.innerHTML = entries.slice(0, 8).map((e, i) => {
                const rankClass = i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : '';
                const name = (e.player_name || e.username || 'Scientist').substring(0, 12);
                const pct = Math.round((e.composite_score || e.best_score || 0) * 100);
                const secs = e.duration_seconds;
                const time = secs != null ? (Math.floor(secs/60) + ':' + String(secs%60).padStart(2,'0')) : '';
                return `<div class="lb-entry"><span class="lb-rank ${rankClass}">${i+1}</span><span class="lb-name">${name}</span><span class="lb-score">${pct}%</span>${time ? `<span class="lb-time" style="font-size:9px;opacity:0.6;margin-left:4px">${time}</span>` : ''}</div>`;
            }).join('');
        } catch (e) { /* leaderboard unavailable — silent */ }
    }

    showNotebook() {
        const overlay = document.getElementById('notebookOverlay');
        if (!overlay) return;
        overlay.style.display = 'flex';

        const canvas = document.getElementById('notebookChart');
        if (!canvas || !window.Chart || !this.attackLog.length) return;

        // Destroy previous chart instance if exists
        if (this._notebookChart) { this._notebookChart.destroy(); this._notebookChart = null; }

        const labels = this.attackLog.map(a => `#${a.n}`);
        const scores = this.attackLog.map(a => Math.round(a.composite * 100));
        const colors = scores.map(s => s >= 65 ? '#3fb950' : s >= 50 ? '#f6ad55' : '#ff3e3e');

        this._notebookChart = new Chart(canvas, {
            type: 'scatter',
            data: {
                datasets: [{
                    label: 'Candidate Score',
                    data: this.attackLog.map((a, i) => ({ x: i + 1, y: Math.round(a.composite * 100) })),
                    pointBackgroundColor: colors,
                    pointBorderColor: colors,
                    pointRadius: 6,
                    showLine: true,
                    borderColor: 'rgba(0,242,255,0.3)',
                    borderWidth: 1,
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: ctx => {
                                const a = this.attackLog[ctx.dataIndex];
                                return `${a.molName}: ${Math.round(a.composite*100)}%`;
                            }
                        }
                    }
                },
                scales: {
                    x: { title: { display: true, text: 'Attack #', color: '#888' }, ticks: { color: '#888' }, grid: { color: 'rgba(255,255,255,0.05)' } },
                    y: { title: { display: true, text: 'Score (%)', color: '#888' }, ticks: { color: '#888' }, grid: { color: 'rgba(255,255,255,0.05)' }, min: 0, max: 100,
                         annotations: { winLine: { type: 'line', yMin: Math.round(this.winThreshold*100), yMax: Math.round(this.winThreshold*100), borderColor: '#3fb950', borderWidth: 1, label: { content: 'Win threshold', display: true } } }
                    }
                },
                backgroundColor: 'transparent',
            }
        });

        // Summary stats
        const best = Math.max(...scores);
        const avg = Math.round(scores.reduce((a,b)=>a+b,0)/scores.length);
        const statsEl = document.getElementById('notebookStats');
        if (statsEl) statsEl.textContent = `${this.attackLog.length} attacks · Best: ${best}% · Avg: ${avg}%`;

        // Threshold line annotation fallback
        if (canvas.getContext) {
            // Draw win threshold line via afterDraw plugin workaround — skip if chartjs-plugin-annotation not loaded
        }
    }

    exportNotebookCsv() {
        const rows = ['Attack,Molecule,Score_%'];
        this.attackLog.forEach(a => rows.push(`${a.n},"${a.molName}",${Math.round(a.composite*100)}`));
        const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `pathohunt_${window.GAME_BOSS_ID}_notebook.csv`;
        a.click(); URL.revokeObjectURL(url);
    }

    showPatientOutcome(won) {
        const ps = window.GAME_PATIENT_STORY || {};
        const text = won ? ps.outcome_win : ps.outcome_loss;
        if (!text) return;
        const id = won ? 'patient-outcome-win' : 'patient-outcome-loss';
        const el = document.getElementById(id);
        if (el) { el.innerHTML = `<strong>${ps.name || 'Patient'}:</strong> ${text}`; el.style.display = 'block'; }
        if (text) setTimeout(() => audioMgr.playKey(won ? 'patient_win' : 'patient_loss'), 3000);
    }

    updateWinMarker() {
        const marker = document.getElementById('win-threshold-marker');
        if (marker) marker.style.left = `${this.winThreshold * 100}%`;
    }

    updateHUD() {
        const initHP = this.bossInitialHP || 300;
        const bossHpPct = Math.max(0, this.bossHP / initHP * 100);
        document.getElementById('enemy-hp-fill').style.width = `${bossHpPct}%`;
        document.getElementById('enemy-hp-text').innerText = `${this.bossHP.toFixed(1)} HP`;
        document.getElementById('player-hp-fill').style.width = `${this.playerHP / 10}%`;
        document.getElementById('player-hp-text').innerText = `${this.playerHP} / 1000`;
        const bsPct = Math.min(100, this.bestScore / Math.max(this.winThreshold, 0.01) * 100);
        document.getElementById('best-score-fill').style.width = `${bsPct}%`;
        document.getElementById('best-score-text').textContent = `${Math.round(this.bestScore * 100)}%`;
        const ac = document.getElementById('attack-counter');
        if (ac) {
            const firesLeft = Math.max(0, this.maxFires - this.firesSubmitted);
            ac.textContent = `FIRES: ${this.firesSubmitted}/${this.maxFires}`;
            ac.className = firesLeft <= 1 ? 'fires-critical' : firesLeft <= 3 ? 'fires-low' : '';
        }
        const bossMini = document.getElementById('edgeBossHpMini');
        if (bossMini) bossMini.textContent = Math.round(this.bossHP);
        const shieldMini = document.getElementById('edgeShieldMini');
        if (shieldMini) shieldMini.textContent = this.playerHP;
        const bestMini = document.getElementById('edgeBestMini');
        if (bestMini) bestMini.textContent = `${Math.round(this.bestScore * 100)}%`;
        const shieldBtn = document.getElementById('edgeShieldBtn');
        if (shieldBtn) shieldBtn.classList.toggle('edge-danger', this.playerHP <= 300 && !this.isGameOver);
        // Winning badge: show when bestScore beats known drug baseline
        const wb = document.getElementById('winningBadge');
        if (wb) wb.style.display = (this.bestScore >= this.knownScore && !this.isGameOver) ? 'block' : 'none';
        // Keep baseline strip known drug label current
        const bsKnownEl = document.getElementById('bs-known-pct');
        if (bsKnownEl) bsKnownEl.textContent = Math.round(this.knownScore * 100) + '%';
        this._updateMissileRack();
    }

    _initMissileRack() {
        const pips = document.getElementById('missileRackPips');
        if (!pips) return;
        pips.innerHTML = '';
        for (let i = 0; i < this.maxFires; i++) {
            const pip = document.createElement('div');
            pip.className = 'missile-pip';
            pip.dataset.idx = i;
            pips.appendChild(pip);
        }
        // Reflect the real run length in the "N/total" counter (not a hardcoded 10).
        const totalEl = document.getElementById('missileRackTotal');
        if (totalEl) totalEl.textContent = this.maxFires;
        this._updateMissileRack();
    }

    _updateMissileRack(justFiredIdx) {
        const pips = document.getElementById('missileRackPips');
        if (!pips) return;
        const fired = this.firesSubmitted || 0;
        const left = Math.max(0, this.maxFires - fired);
        pips.querySelectorAll('.missile-pip').forEach((pip, i) => {
            const isFired = i < fired;
            const isJustFired = justFiredIdx !== undefined && i === fired - 1;
            pip.className = 'missile-pip' + (isFired ? ' fired' : '') + (isJustFired ? ' just-fired' : '');
        });
        const countEl = document.getElementById('missileRackLeft');
        if (countEl) countEl.textContent = left;
        const countWrap = countEl?.parentElement;
        if (countWrap) {
            countWrap.className = 'missile-rack-count' + (left <= 1 ? ' rack-crit' : left <= 2 ? ' rack-low' : '');
        }
        // One-time low-missile warning at 2 remaining
        if (left === 2 && !this._lowMissileWarnShown) {
            this._lowMissileWarnShown = true;
            this._showMissileWarning();
        }
        // (end-game trigger is in launchAttack, not here, to avoid race with updateHUD calls)
    }

    _showMissileWarning() {
        this.log('⚠️ Only 2 missiles left — make them count!', '#f6ad55');
        const div = document.createElement('div');
        div.className = 'missile-warn-toast';
        div.textContent = '⚠️ 2 MISSILES REMAINING';
        this.container?.appendChild(div);
        setTimeout(() => div.remove(), 3000);
    }

    log(msg, color) {
        color = color || "#00f2ff";
        const c = document.getElementById('combat-log');
        if (!c) return;
        const d = document.createElement('div');
        d.className = 'log-entry';
        d.style.cssText = `color:${color};border-color:${color}`;
        d.innerHTML = "> " + msg;
        c.prepend(d);
        while (c.children.length > 6) c.lastChild.remove();
    }

    async playTTS(text) {
        if (this.isOfflinePractice) return;
        try {
            const r = await fetch('/api/v3/game/tts', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: text.substring(0, 200) })
            });
            const blob = await r.blob();
            audioMgr.play(blob);
        } catch (e) {}
    }

    setAnalyzingPhase(line1, line2) {
        const el = document.getElementById('analyzingText');
        const el2 = document.getElementById('analyzingMolName');
        if (el) el.textContent = line1 || 'ANALYZING MOLECULAR IMPACT';
        if (el2) el2.textContent = line2 || '';
    }

    // ── Docking education guide ───────────────────────────────────
    showDockingGuide(molName) {
        const el = document.getElementById('dockingGuide');
        if (!el) return;
        const fact = DOCKING_FACTS[Math.floor(Math.random() * DOCKING_FACTS.length)];
        const set = (id, val) => { const n = document.getElementById(id); if (n) n.textContent = val; };
        set('dgMolLabel',  molName || '–');
        set('dgFactTitle', fact.title);
        set('dgFactBody',  fact.body);
        set('dgTermName',  fact.term);
        set('dgTermDef',   fact.def);
        document.querySelectorAll('.dg-phase-step').forEach(s => s.classList.remove('active', 'done'));
        const fill = document.getElementById('dgProgressFill');
        if (fill) fill.style.width = '0%';
        el.style.display = 'flex';
        el.classList.remove('dg-exit');
        // animate progress bar over ~3 s (matches docking phase duration)
        this._dgStart = Date.now();
        if (this._dgRaf) cancelAnimationFrame(this._dgRaf);
        const tick = () => {
            if (!this._dgStart) return;
            const pct = Math.min(95, ((Date.now() - this._dgStart) / 3200) * 100);
            if (fill) fill.style.width = pct + '%';
            if (pct < 95) this._dgRaf = requestAnimationFrame(tick);
        };
        this._dgRaf = requestAnimationFrame(tick);
    }

    hideDockingGuide() {
        if (this._dgRaf) { cancelAnimationFrame(this._dgRaf); this._dgRaf = null; }
        this._dgStart = null;
        const el = document.getElementById('dockingGuide');
        if (!el || el.style.display === 'none') return;
        const fill = document.getElementById('dgProgressFill');
        if (fill) fill.style.width = '100%';
        // Mark all phase steps done
        document.querySelectorAll('.dg-phase-step').forEach(s => { s.classList.remove('active'); s.classList.add('done'); });
        // Transition to post-docking "resume" state — let user finish reading
        el.classList.add('dg-complete');
        const waitHint = document.getElementById('dgWaitHint');
        const completeHint = document.getElementById('dgCompleteHint');
        const resumeBtn = document.getElementById('dgResumeBtn');
        if (waitHint) waitHint.style.display = 'none';
        if (completeHint) completeHint.style.display = '';
        if (resumeBtn) resumeBtn.style.display = '';
        // Auto-dismiss after 2.5 s — result is already applied, don't block the game
        if (this._dgAutoDismiss) clearTimeout(this._dgAutoDismiss);
        this._dgAutoDismiss = setTimeout(() => this._forceDismissGuide(), 2500);
    }

    _forceDismissGuide() {
        if (this._dgAutoDismiss) { clearTimeout(this._dgAutoDismiss); this._dgAutoDismiss = null; }
        const el = document.getElementById('dockingGuide');
        if (!el || el.style.display === 'none') return;
        el.classList.remove('dg-complete');
        const waitHint = document.getElementById('dgWaitHint');
        const completeHint = document.getElementById('dgCompleteHint');
        const resumeBtn = document.getElementById('dgResumeBtn');
        if (waitHint) waitHint.style.display = '';
        if (completeHint) completeHint.style.display = 'none';
        if (resumeBtn) resumeBtn.style.display = 'none';
        el.classList.add('dg-exit');
        setTimeout(() => { el.style.display = 'none'; el.classList.remove('dg-exit'); }, 380);
    }

    setDockingGuideStep(step) {
        document.querySelectorAll('.dg-phase-step').forEach((el, i) => {
            el.classList.toggle('done',   i < step);
            el.classList.toggle('active', i === step);
        });
    }
    // ─────────────────────────────────────────────────────────────

    spawnObstacle() {
        if (this.isGameOver || !this.gameStarted) return;
        const diff = document.getElementById('diff-select')?.value || 'normal';
        const s = DIFFICULTY[diff];
        const isLarge = Math.random() > 0.8;
        const size = isLarge ? 3 : 1.2;
        const sporeColor = this.bossProfile.sporeColor || 0xff3e3e;
        const mesh = new THREE.Mesh(
            isLarge ? new THREE.IcosahedronGeometry(size, 1) : new THREE.OctahedronGeometry(size, 0),
            new THREE.MeshPhongMaterial({ color: sporeColor, wireframe: true, emissive: 0x110000 })
        );
        mesh.position.set((Math.random()-.5)*100, Math.random()*30, -50);
        const spd = s.speedMin + Math.random() * (s.speedMax - s.speedMin);
        mesh.velocity = new THREE.Vector3((this.camera.position.x-mesh.position.x)*0.003, (this.camera.position.y-mesh.position.y)*0.003, spd);
        mesh.health = isLarge ? s.largeHealth : 1;
        mesh.damage = isLarge ? s.largeDmg : s.smallDmg;
        mesh.isLarge = isLarge;
        this.scene.add(mesh);
        this.obstacles.push(mesh);
    }

    createExplosion(pos, color, size) {
        size = size || 1;
        const g = new THREE.Group(); g.position.copy(pos); this.scene.add(g);
        for (let i = 0; i < 20 * size; i++) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.2,0.2,0.2), new THREE.MeshBasicMaterial({ color }));
            p.velocity = new THREE.Vector3((Math.random()-.5)*size, (Math.random()-.5)*size, (Math.random()-.5)*size);
            g.add(p);
        }
        this.explosions.push({ group: g, life: 1.0 });
    }

    takeDamage(val) {
        if (this.attackLocked) return;   // immune while docking — player can't move
        const prevHP = this.playerHP;
        this.playerHP = Math.max(0, this.playerHP - val);
        this.pulseHudIcon('edgeShieldBtn', 'edge-flash', 900);
        const vd = document.getElementById('vfx-damage');
        if (vd) { vd.style.opacity = 0.5; setTimeout(() => vd.style.opacity = 0, 150); }
        this.updateHUD();

        // Low HP warnings at thresholds (spoken once per threshold)
        if (!this._warned300 && prevHP > 300 && this.playerHP <= 300) {
            this._warned300 = true;
            this.log('⚠️ WARNING: Host defences critical! Engage the target fast!', '#ff3e3e');
            audioMgr.playKey('warn_300');
        }
        if (!this._warned150 && prevHP > 150 && this.playerHP <= 150) {
            this._warned150 = true;
            this.log('🚨 CRITICAL: Immune collapse imminent!', '#ff0000');
            audioMgr.playKey('warn_150');
        }

        if (this.playerHP <= 0 && !this.isGameOver) {
            this.isGameOver = true;
            document.getElementById('screen-game-over').style.display = 'flex';
            this._schedulePostQuiz();
        }
    }

    // Strip stereo markers that SmilesDrawer can't handle, keeping the 2D topology
    _drawableSmiles(smiles) {
        if (!smiles) return smiles;
        return smiles
            .replace(/\[([A-Z][a-z]?)@@H\]/g, '$1')   // [C@@H] → C
            .replace(/\[([A-Z][a-z]?)@H\]/g, '$1')    // [C@H]  → C
            .replace(/\[([A-Z][a-z]?)@@\]/g, '[$1]')  // [C@@]  → [C]
            .replace(/\[([A-Z][a-z]?)@\]/g, '[$1]');  // [C@]   → [C]
    }

    _startEndGame() {
        // Called immediately when last missile is fired
        if (this.isGameOver) return;
        this.isGameOver = true;
        this.stopRunTimer();
        this._labBriefingStop();

        const overlay = document.getElementById('firesEndOverlay');
        if (!overlay) return;

        // Reflect the actual run length (not a hardcoded 10) in the end-screen eyebrow.
        const eyebrow = document.getElementById('feEyebrow');
        if (eyebrow) eyebrow.textContent = `RUN COMPLETE · ${this.firesSubmitted}/${this.maxFires} MISSILES FIRED`;

        // Show calculating phase immediately
        const pending = this.pendingAiCount || 0;
        const calcEl = document.getElementById('feCalculating');
        const resultEl = document.getElementById('feResult');
        if (calcEl) calcEl.style.display = pending > 0 ? '' : 'none';
        if (resultEl) resultEl.style.display = pending > 0 ? 'none' : '';

        const bestPct = Math.round(this.bestScore * 100);
        const calcBest = document.getElementById('feCalcBest');
        if (calcBest) calcBest.textContent = bestPct > 0 ? `${bestPct}%` : '—';

        const calcMsg = document.getElementById('feCalcMsg');
        if (calcMsg) calcMsg.textContent = pending > 0
            ? `Awaiting ${pending} final binding assessment${pending > 1 ? 's' : ''}…`
            : 'All results in — compiling final score…';

        overlay.classList.add('visible');

        document.getElementById('feBtnPlayAgain').onclick = () => { window.location.reload(); };
        document.getElementById('feBtnLeaderboard').onclick = () => {
            overlay.classList.remove('visible');
            document.getElementById('btnLeaderboard')?.click();
        };

        if (pending === 0) this._finalizeEndGame();
    }

    _updateEndGameCalc() {
        // Called on each pending resolve while overlay is open
        const pending = this.pendingAiCount || 0;
        const calcMsg = document.getElementById('feCalcMsg');
        if (calcMsg) calcMsg.textContent = pending > 0
            ? `Awaiting ${pending} final binding assessment${pending > 1 ? 's' : ''}…`
            : 'All results in — compiling final score…';
        const calcBest = document.getElementById('feCalcBest');
        if (calcBest) calcBest.textContent = `${Math.round(this.bestScore * 100)}%`;
    }

    _finalizeEndGame() {
        // Called when all pending results resolved — show final molecule + score
        const calcEl = document.getElementById('feCalculating');
        const resultEl = document.getElementById('feResult');
        if (calcEl) calcEl.style.display = 'none';
        if (resultEl) resultEl.style.display = '';

        const smiles = this.bestConfirmedSmiles || '';
        const bestPct = Math.round(this.bestScore * 100);
        const knownPct = Math.round((window.GAME_KNOWN_SCORE || 0.60) * 100);
        const diff = bestPct - knownPct;

        document.getElementById('feTitle').textContent = '🔬 Run Complete';
        document.getElementById('feSubtitle').textContent = bestPct > 0
            ? diff >= 0
                ? `Your best: ${bestPct}% — ${diff}% above the reference drug (${knownPct}%).`
                : `Your best: ${bestPct}% — ${Math.abs(diff)}% below the reference drug (${knownPct}%).`
            : 'No confirmed binding scores this run — try a different molecule strategy.';

        const scoreRow = document.getElementById('feScoreRow');
        if (scoreRow && bestPct > 0) scoreRow.innerHTML = `
            <div style="text-align:center;">
                <div style="font-size:0.65rem;color:#7890a5;margin-bottom:2px;">YOUR BEST</div>
                <div style="font-size:1.6rem;font-weight:900;color:${diff>=0?'#3fb950':'#f6ad55'}">${bestPct}%</div>
            </div>
            <div style="text-align:center;">
                <div style="font-size:0.65rem;color:#7890a5;margin-bottom:2px;">REFERENCE DRUG</div>
                <div style="font-size:1.6rem;font-weight:900;color:#888">${knownPct}%</div>
            </div>`;

        const molLabel = document.getElementById('feMolName');
        if (molLabel) molLabel.textContent = this.bestConfirmedMolName || '–';

        const smilesEl = document.getElementById('feSmiles');
        const noSmilesEl = document.getElementById('feNoSmiles');
        if (smiles) {
            if (smilesEl) { smilesEl.textContent = smiles; smilesEl.style.display = ''; }
            if (noSmilesEl) noSmilesEl.style.display = 'none';
        } else {
            if (smilesEl) smilesEl.style.display = 'none';
            if (noSmilesEl) noSmilesEl.style.display = '';
        }

        const molImg = document.getElementById('feMolImg');
        const molLoading = document.getElementById('feMolLoading');
        if (molImg) {
            if (smiles) {
                molImg.style.display = 'none';
                if (molLoading) molLoading.style.display = '';
                molImg.onload = () => {
                    if (molLoading) molLoading.style.display = 'none';
                    molImg.style.display = '';
                };
                molImg.onerror = () => {
                    if (molLoading) molLoading.style.display = 'none';
                    molImg.style.display = 'none';
                    if (noSmilesEl) noSmilesEl.style.display = '';
                };
                molImg.src = '/api/v3/molecule/svg?smiles=' + encodeURIComponent(smiles);
            } else {
                molImg.style.display = 'none';
                if (molLoading) molLoading.style.display = 'none';
            }
        }
    }

    showContinueOrWin(data) {
        const overlay = document.getElementById('continueOrWinOverlay');
        if (!overlay) { this.onVictory(data); return; }

        const smiles = data.best_smiles || this.bestConfirmedSmiles || '';
        const bestPct = Math.round((data.session?.best_score || this.bestScore) * 100);
        const knownPct = Math.round((window.GAME_KNOWN_SCORE || 0.60) * 100);
        const diff = bestPct - knownPct;

        document.getElementById('cowSubtitle').textContent =
            `Your molecule scored ${bestPct}% — ${diff >= 0 ? `+${diff}% above` : `${Math.abs(diff)}% below`} the known drug (${knownPct}%).`;
        document.getElementById('cowSmiles').textContent = smiles || '–';
        document.getElementById('cowScoreRow').innerHTML = `
            <div style="text-align:center;">
                <div style="font-size:0.7rem;color:#7890a5;margin-bottom:2px;">YOUR BEST</div>
                <div style="font-size:1.8rem;font-weight:900;color:${diff>=0?'#3fb950':'#f6ad55'}">${bestPct}%</div>
            </div>
            <div style="text-align:center;">
                <div style="font-size:0.7rem;color:#7890a5;margin-bottom:2px;">KNOWN DRUG</div>
                <div style="font-size:1.8rem;font-weight:900;color:#888">${knownPct}%</div>
            </div>`;

        // Render molecule via server-side RDKit SVG
        const cowMolImg = document.getElementById('cowMolImg');
        if (cowMolImg) {
            if (smiles) {
                cowMolImg.style.display = '';
                cowMolImg.src = '/api/v3/molecule/svg?smiles=' + encodeURIComponent(smiles);
            } else {
                cowMolImg.style.display = 'none';
            }
        }

        overlay.classList.add('visible');

        document.getElementById('cowBtnWin').onclick = () => {
            overlay.classList.remove('visible');
            this.onVictory(data);
        };
        document.getElementById('cowBtnContinue').onclick = () => {
            overlay.classList.remove('visible');
            // If all fires already used, go straight to end-of-run summary
            if (this.firesSubmitted >= this.maxFires && this.pendingAiCount === 0) {
                setTimeout(() => this._startEndGame(), 300);
                return;
            }
            this.isGameOver = false;
            this.attackLocked = false;
            // Lock in the best molecule as scaffold seed for continued runs
            if (smiles) this.bestConfirmedSmiles = smiles;
            this.log(`Continuing — best molecule (${bestPct}%) locked as scaffold seed. Keep pushing!`, '#3fb950');
            this._showScaffoldEvolution(smiles, this.bestScore, null);
            // Resume run timer
            if (!this.runTimerInterval) this.startRunTimer();
        };
    }

    async onVictory(result) {
        this.isGameOver = true;
        this.wonMolecule = { smiles: result.best_smiles, tanimoto: result.best_props?.tanimoto || 0 };
        // Hide winning badge now that game is over
        const wb = document.getElementById('winningBadge');
        if (wb) wb.style.display = 'none';
        // Flash the screen green before showing victory
        const flash = document.getElementById('victoryFlash');
        if (flash) {
            flash.style.transition = 'opacity 0.15s ease-in';
            flash.style.opacity = '0.45';
            setTimeout(() => { flash.style.transition = 'opacity 0.6s ease-out'; flash.style.opacity = '0'; }, 200);
        }
        await new Promise(r => setTimeout(r, 320));
        document.getElementById('screen-victory').style.display = 'flex';
        document.getElementById('win-smiles').innerText = result.best_smiles || '–';

        const knownPct = Math.round((window.GAME_KNOWN_SCORE || 0.60) * 100);
        const bestPct = Math.round((result.session?.best_score || this.bestScore) * 100);
        const diff = bestPct - knownPct;

        document.getElementById('score-comparison').innerHTML = `
            <div style="display:flex;justify-content:space-between;gap:20px;margin-bottom:10px;">
                <div style="text-align:center;flex:1">
                    <div style="font-size:0.75rem;color:#888;margin-bottom:4px;">YOUR BEST</div>
                    <div style="font-size:1.6rem;font-weight:900;color:${diff>=0?'#3fb950':'#f6ad55'}">${bestPct}%</div>
                </div>
                <div style="text-align:center;flex:1">
                    <div style="font-size:0.75rem;color:#888;margin-bottom:4px;">KNOWN DRUG</div>
                    <div style="font-size:1.6rem;font-weight:900;color:#888">${knownPct}%</div>
                </div>
            </div>
            <div style="color:${diff>=0?'#3fb950':'#f6ad55'};font-weight:700;">
                ${diff>=0?`+${diff}% better than the known drug! 🎉`:`${Math.abs(diff)}% below the known drug — great learning!`}
            </div>
        `;
        document.getElementById('session-stats').innerHTML = `
            <span>⚔️ ${result.session?.attacks_count || this.attackCount} attacks</span>
            <span>🏆 Best: ${bestPct}%</span>
            ${this.isOfflinePractice ? '<span>OFFLINE PRACTICE - local only</span>' : ''}
        `;
        if (this.isOfflinePractice && typeof window.OfflineDeep2Lead?.saveRunSummary === 'function') {
            window.OfflineDeep2Lead.saveRunSummary({
                targetId: window.GAME_BOSS_ID,
                bestSmiles: result.best_smiles,
                bestScore: result.session?.best_score || this.bestScore,
                attacksCount: result.session?.attacks_count || this.attackCount,
            });
            const novelty = document.getElementById('novelty-status');
            if (novelty) {
                novelty.innerText = 'LOCAL SIMULATION';
                novelty.className = 'novelty-badge badge-existing';
            }
            const crossBtn = document.getElementById('btn-cross-validate');
            if (crossBtn) crossBtn.textContent = 'Verify Online';
        }
        this.playTTS(this.isOfflinePractice
            ? `Practice mission complete. Your local simulation score is ${bestPct} percent.`
            : `Great job! By defeating the pathogen, you discovered a novel drug candidate scoring ${bestPct} percent. That's ${diff >= 0 ? 'better than' : 'close to'} the known drug!`);
        this.showPatientOutcome(true);
        const nbBtn = document.getElementById('btnNotebook');
        if (nbBtn) nbBtn.style.display = 'inline-block';
        if (this.outbreakTimer) clearInterval(this.outbreakTimer);
        this._schedulePostQuiz();
    }

    _schedulePostQuiz() {
        if (this.isOfflinePractice) return;
        if (typeof showQuizModal !== 'function') return;
        setTimeout(() => {
            showQuizModal({
                targetId: window.GAME_BOSS_ID || '',
                context: 'post',
                sessionId: this.sessionId || null,
                onComplete: null,
            });
        }, 2500);
    }

    async crossValidate() {
        if (!this.wonMolecule?.smiles) return;
        const btn = document.getElementById('btn-cross-validate');
        const results = document.getElementById('enrich-results');
        const status = document.getElementById('novelty-status');
        if (this.isOfflinePractice) {
            results.style.display = 'block';
            status.innerText = 'LOCAL ONLY';
            status.className = 'novelty-badge badge-existing';
            results.innerHTML = `
                <p style="color:#f6ad55;margin-bottom:10px;">Offline Practice never uploads molecules automatically.</p>
                <p style="color:#888">To verify this SMILES with official AI binding review, return to target select and start Online Verified Battle, then load the molecule manually.</p>
                <code style="word-break:break-all;color:#00f2ff;">${this.wonMolecule.smiles}</code>
            `;
            return;
        }
        btn.disabled = true; btn.innerText = "Querying ChEMBL...";
        results.style.display = 'block';
        results.innerHTML = `<p style="color:#888">Searching ChEMBL database for similar compounds...</p>`;
        try {
            const resp = await fetch('/api/v3/game/validate', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ smiles: this.wonMolecule.smiles })
            });
            const data = await resp.json();
            status.innerText = data.novel ? "NOVEL CANDIDATE" : "KNOWN ANALOG FOUND";
            status.className = `novelty-badge ${data.novel ? 'badge-novel' : 'badge-existing'}`;
            if (data.hits && data.hits.length) {
                results.innerHTML = `<p style="color:#888;margin-bottom:8px;">${data.reason}</p>` +
                    data.hits.map(h => `<div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);border-radius:6px;padding:8px 10px;margin-bottom:6px;font-size:0.82rem;">
                        <span style="color:#00f2ff;font-weight:700">${h.chembl_id}</span> — ${h.name} — <span style="color:#f6ad55">${h.similarity}% similar</span>
                    </div>`).join('');
            } else {
                results.innerHTML = `<p style="color:#3fb950">${data.reason}</p>`;
            }
        } catch(e) {
            results.innerHTML = `<p style="color:#888">ChEMBL query unavailable.</p>`;
        }
        btn.innerText = "Validated ✓";
    }

    launchPostQuiz() {
        if (this.isOfflinePractice) {
            const btn = document.getElementById('btn-post-quiz');
            if (btn) btn.textContent = 'Online mode only';
            return;
        }
        const targetId = window.GAME_BOSS_ID || '';
        const quizGroupId = localStorage.getItem(`gc_quiz_group_${targetId}`);
        const wins = window.WINS_COUNT ?? 0;
        const level = wins < 3 ? 'easy' : wins < 8 ? 'medium' : 'hard';
        const btn = document.getElementById('btn-post-quiz');
        if (btn) { btn.disabled = true; btn.textContent = '📚 Loading...'; }
        if (typeof showQuizModal === 'function') {
            showQuizModal({
                targetId,
                context: 'post',
                sessionId: quizGroupId || undefined,
                level,
                onComplete: () => {
                    if (btn) { btn.textContent = '📚 Done ✓'; }
                    // Clean up the group ID so a new run gets a fresh one
                    if (quizGroupId) localStorage.removeItem(`gc_quiz_group_${targetId}`);
                },
            });
        } else {
            if (btn) { btn.disabled = false; btn.textContent = '📚 Knowledge Check'; }
        }
    }

    updateBaselineStrip(composite) {
        const strip = document.getElementById('baselineStrip');
        if (!strip) return;
        const bestPct = Math.round(this.bestScore * 100);
        const knownPct = Math.round(this.knownScore * 100);
        const delta = bestPct - knownPct;
        const bestEl = document.getElementById('bs-best-pct');
        const deltaEl = document.getElementById('bs-delta');
        if (bestEl) bestEl.textContent = bestPct + '%';
        if (deltaEl) {
            if (bestPct > 0) {
                deltaEl.style.display = '';
                deltaEl.textContent = delta >= 0 ? `(+${delta}% ahead!)` : `(${delta}% to go)`;
                deltaEl.style.color = delta >= 0 ? '#3fb950' : '#f6ad55';
            } else {
                deltaEl.style.display = 'none';
            }
        }
    }

    addJourneyDot(composite, molName) {
        this.journeyDots.push({ composite, molName });
        const container = document.getElementById('journeyDots');
        if (!container) return;
        const dot = document.createElement('div');
        dot.className = 'journey-dot';
        const pct = composite * 100;
        dot.style.background = pct >= 65 ? '#3fb950' : pct >= 50 ? '#f6ad55' : '#ff4d4d';
        dot.title = `${molName}: ${Math.round(pct)}%`;
        // Scale dot slightly larger for new best
        if (composite >= this.bestScore) dot.style.transform = 'scale(1.4)';
        container.appendChild(dot);
        // Keep last 20 dots visible
        while (container.children.length > 20) container.firstChild.remove();
    }

    async liveNoveltyCheck(smiles) {
        if (!smiles) return;
        if (this.isOfflinePractice) return;
        const iconEl = document.getElementById('dgNoveltyIcon');
        const textEl = document.getElementById('dgNoveltyText');
        const checkEl = document.getElementById('dgNoveltyCheck');
        if (checkEl) checkEl.style.display = 'flex';
        if (iconEl) iconEl.textContent = '🔍';
        if (textEl) textEl.textContent = 'Checking ChEMBL for known analogs…';
        try {
            const resp = await fetch('/api/v3/game/validate', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ smiles })
            });
            const data = await resp.json();
            if (iconEl) iconEl.textContent = data.novel ? '✅' : '⚠️';
            if (textEl) textEl.textContent = data.novel ? 'Novel candidate — not in ChEMBL!' : 'Similar to known compound in ChEMBL';
        } catch (_) {
            if (checkEl) checkEl.style.display = 'none';
        }
    }

    checkAndShowHint() {
        if ((this.consecutiveLowScores || 0) < 3) return;
        const hints = [
            'Tip: Add a hydroxyl (-OH) group to improve QED drugability score.',
            'Tip: Try a piperidine ring — simpler to synthesize and often better binding.',
            'Tip: Keep molecular weight under 400 Da for better oral absorption.',
            'Tip: A pyrimidine core often fits kinase binding pockets well.',
            'Tip: Reduce rotatable bonds below 10 for better binding entropy.',
        ];
        const hint = hints[Math.floor(Math.random() * hints.length)];
        this.log(`💡 ${hint}`, '#a78bfa');
        this.consecutiveLowScores = 0;
    }

    animateBoss(t) {
        if (!this.monster) return;
        const p = this.bossProfile;
        this.monster.rotation.y += (p.rotY || 0.015) + (p._rotYBoost || 0);
        this.monster.rotation.x += (p.rotX || 0.005);

        // Random wandering + evasion movement
        if (this.gameStarted) {
            if (t * 1000 > this.bossMoveTimer && !this.bossEvasionMode) {
                this.bossMoveTimer = t * 1000 + 1500 + Math.random() * 2000;
                this.bossTargetX = (Math.random() - 0.5) * 30;
                this.bossTargetY = 2 + Math.random() * 10;
            }
            // Evasion uses much faster lerp; normal wandering is also snappier
            const lerpSpeed = this.bossEvasionMode ? 0.10 : 0.032;
            this.monster.position.x += (this.bossTargetX - this.monster.position.x) * lerpSpeed;
            this.monster.position.y += (this.bossTargetY - this.monster.position.y) * lerpSpeed;
        }

        switch (p.idleAnim) {
            case 'pulse': {
                const sc = 1 + Math.sin(t * 2) * 0.04;
                this.monster.scale.setScalar(sc);
                break;
            }
            case 'twitch':
                if (Math.random() < 0.03) {
                    this.monster.position.x += (Math.random()-.5) * 0.8;
                    this.monster.position.y += (Math.random()-.5) * 0.5;
                }
                break;
            case 'float':
                this.monster.position.y += Math.sin(t * 0.7) * 0.015;
                break;
            case 'timer':
                if (this.monster.userData.orbs) {
                    this.monster.userData.orbs.forEach(o => {
                        o.angle += o.speed;
                        o.mesh.position.x = Math.cos(o.angle) * 7;
                        o.mesh.position.z = Math.sin(o.angle) * 7;
                    });
                }
                break;
        }
        const hpPct = this.bossHP / (this.bossInitialHP || 300);
        if (hpPct < 0.25) this.monster.visible = Math.random() > 0.08;
    }

    animate() {
        if (this.isGameOver) { this.renderer.render(this.scene, this.camera); return; }
        requestAnimationFrame(() => this.animate());

        const now = Date.now();
        const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
        this.lastFrameTime = now;
        const t = now / 1000;

        // Safety: auto-unlock if attackLocked for > 35s (network/state hang)
        if (this.attackLocked && this._lockTimestamp && (now - this._lockTimestamp) > 35000) {
            this.attackLocked = false;
            this._lockTimestamp = null;
            this.hideAnalyzing();
            this.log('SYSTEM: attack lock expired — ready to fire', '#555');
            this.refreshOneCard(this.firedCardIdx ?? 0);
        }

        // Arrow key ship movement — full 2D (left/right + up/down)
        if (this.gameStarted && this.playerShip) {
            const shipSpeed = 22;
            if (this.keys['ArrowLeft'])  this.playerShipX = Math.max(-22, this.playerShipX - shipSpeed * dt);
            if (this.keys['ArrowRight']) this.playerShipX = Math.min(22,  this.playerShipX + shipSpeed * dt);
            if (this.keys['ArrowUp'])    this.playerShipY = Math.min(-2,  this.playerShipY + shipSpeed * dt);
            if (this.keys['ArrowDown'])  this.playerShipY = Math.max(-14, this.playerShipY - shipSpeed * dt);
            this.playerShip.position.x += (this.playerShipX - this.playerShip.position.x) * 0.18;
            this.playerShip.position.y += (this.playerShipY - this.playerShip.position.y) * 0.18;
            this.playerShip.rotation.z = -(this.playerShipX - this.playerShip.position.x) * 0.12;
            this.playerShip.rotation.x =  (this.playerShipY - this.playerShip.position.y) * 0.06;
            // Thruster pulse
            if (this.playerShip.userData.thruster) {
                const intensity = 0.4 + Math.sin(t * 12) * 0.3;
                this.playerShip.userData.thruster.material.emissiveIntensity = intensity;
            }
        }

        // Boss slowly advances toward camera when HP drops below 50% — pressure mechanic
        if (this.gameStarted && this.monster && this.bossInitialHP) {
            const hpRatio = this.bossHP / this.bossInitialHP;
            if (hpRatio < 0.5) {
                const advanceTarget = 5 + (0.5 - hpRatio) * 40; // z: 5 → 25 as HP drains
                this.monster.position.z += (advanceTarget - this.monster.position.z) * 0.005 * dt;
            }
        }

        this.animateBoss(t);

        // Safe object movement and pulsing
        for (let i = this.safeObjects.length - 1; i >= 0; i--) {
            const safe = this.safeObjects[i];
            safe.position.add(safe.userData.velocity);
            safe.userData.pulseT += 0.06;
            const pulse = 1 + Math.sin(safe.userData.pulseT) * 0.12;
            safe.scale.setScalar(pulse);
            safe.rotation.y += 0.025;
            safe.rotation.x += 0.012;
            // Gentle float side-to-side
            safe.userData.velocity.y = Math.sin(t * 1.2 + i) * 0.015;
            if (safe.position.z > this.camera.position.z + 5) {
                this.scene.remove(safe);
                this.safeObjects.splice(i, 1);
            }
        }

        // Projectile loop
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            if (p.parked) {
                const elapsed = Date.now() - p.hitTime;
                if (!p.apiStarted) this.startAttackScoring(p);
                p.mesh.position.x = this.monster.position.x + Math.cos(t * 4 + i) * 2;
                p.mesh.position.y = this.monster.position.y + Math.sin(t * 4 + i) * 2;

                if (!p.phase1 && elapsed > 400) {
                    p.phase1 = true;
                    this.setDockingGuideStep(0);
                }
                if (!p.phase2 && elapsed > 1200) {
                    p.phase2 = true;
                    this.setDockingGuideStep(1);
                }
                if (!p.phase3 && elapsed > 2200) {
                    p.phase3 = true;
                    this.setDockingGuideStep(2);
                    this.setAnalyzingPhase('DOCKING IN PROGRESS…', p.molName);
                }
                // Apply result as soon as phase3 done AND API responded
                if (p.phase3 && p.apiSettled) {
                    this.applyAttackResult(p.apiResult, p);
                } else if (elapsed > this.attackTimeoutMs) {
                    if (p.abortController) p.abortController.abort();
                    this.applyAttackResult({ error: 'Molecule scoring timed out. Try again.' }, p);
                }
                continue;
            }

            // Target is LOCKED at fire time — no homing
            p.t += 0.01 * p.speed;
            const tClamped = Math.min(p.t, 1);
            const nextPos = new THREE.Vector3().lerpVectors(p.startPos, p.targetPos, tClamped);
            if (p.isParabolic) nextPos.y += Math.sin(tClamped * Math.PI) * 12;
            p.mesh.lookAt(nextPos); p.mesh.position.copy(nextPos);

            // Trigger boss dodge when projectile gets close enough (one check per projectile)
            if (!p.dodgeChecked && p.mesh.position.distanceTo(this.monster.position) < 22) {
                p.dodgeChecked = true;
                const diff = document.getElementById('diff-select')?.value || 'normal';
                const dodgeChance = diff === 'hard' ? 0.38 : diff === 'easy' ? 0.05 : 0.18;
                const hpRatio = this.bossHP / (this.bossInitialHP || 300);
                const finalChance = dodgeChance + (hpRatio < 0.5 ? 0.07 : 0);
                if (!this.dodgeCooldown && Math.random() < finalChance) {
                    this.triggerDodge();
                }
            }

            // ── Collision checks run BEFORE t>=1.0 so they are never skipped ──

            // Friendly fire: safe green cell hit
            let hitSomething = false;
            for (let si = this.safeObjects.length - 1; si >= 0; si--) {
                const safe = this.safeObjects[si];
                if (p.mesh.position.distanceTo(safe.position) < 5) {
                    this.createExplosion(safe.position.clone(), 0x00ff88, 1.2);
                    this.scene.remove(safe);
                    this.safeObjects.splice(si, 1);
                    this.scene.remove(p.mesh);
                    this.projectiles.splice(i, 1);
                    this.friendlyFire();
                    hitSomething = true;
                    break;
                }
            }
            if (hitSomething) continue;

            // Enemy spore hit — molecule blocked, unlock attack so player can fire again
            for (let oi = this.obstacles.length - 1; oi >= 0; oi--) {
                const obs = this.obstacles[oi];
                if (p.mesh.position.distanceTo(obs.position) < (obs.isLarge ? 7 : 5)) {
                    obs.health--;
                    if (obs.health <= 0) { this.createExplosion(obs.position, 0x00f2ff, 1.5); this.scene.remove(obs); this.obstacles.splice(oi, 1); }
                    this.scene.remove(p.mesh); this.projectiles.splice(i, 1);
                    this.attackLocked = false;
                    // Molecule destroyed by spore — replace only that slot
                    setTimeout(() => this.refreshOneCard(this.firedCardIdx ?? 0), 300);
                    this.log('BLOCKED by enemy spore! Fire again.', '#ff6600');
                    hitSomething = true; break;
                }
            }
            if (hitSomething) continue;

            // Hit detection: projectile reached its locked target zone
            if (p.t >= 1.0) {
                const distToBoss = p.mesh.position.distanceTo(this.monster.position);
                if (distToBoss < 9) {
                    p.parked = true; p.hitTime = Date.now();
                    this.showAnalyzing(p.molName);
                } else {
                    this.onProjectileMiss(p, i);
                }
                continue;
            }

            // Park early if projectile drifts very close to boss mid-flight
            if (p.t < 0.95 && p.mesh.position.distanceTo(this.monster.position) < 6) {
                p.parked = true; p.hitTime = Date.now();
                this.showAnalyzing(p.molName);
                continue;
            }

            if (p.t > 1.8) { this.onProjectileMiss(p, i); }
        }

        // Enemy spores move toward player
        for (let i = this.obstacles.length - 1; i >= 0; i--) {
            const obs = this.obstacles[i];
            obs.position.add(obs.velocity);
            obs.rotation.x += 0.03;
            obs.rotation.y += 0.02;
            if (obs.position.z > this.camera.position.z - 5) {
                this.takeDamage(obs.damage); this.scene.remove(obs); this.obstacles.splice(i, 1);
            }
        }

        for (let i = this.explosions.length - 1; i >= 0; i--) {
            const ex = this.explosions[i];
            ex.life -= 0.03;
            ex.group.children.forEach(pp => pp.position.add(pp.velocity));
            if (ex.life <= 0) { this.scene.remove(ex.group); this.explosions.splice(i, 1); }
        }

        this.renderer.render(this.scene, this.camera);
    }
}

document.addEventListener('DOMContentLoaded', () => { window.pathoHunt3D = new PathoHunt3D(); });

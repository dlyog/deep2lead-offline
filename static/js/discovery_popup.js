/* ── Discovery Popup — molecule + protein 3D viewer ──────────────────── */

let _proteinRenderer = null;

const PROP_DEFS = {
  qed: {
    name: 'Drug Score (QED)',
    desc: 'How much this molecule looks like a known medicine. Closer to 1.0 is better.',
    good: v => v >= 0.6,
    warn: v => v >= 0.35,
    fmt:  v => v.toFixed(3),
  },
  sas: {
    name: 'Synthesis Ease',
    desc: 'How easy it would be to build this molecule in a chemistry lab. Lower = easier.',
    good: v => v <= 3.5,
    warn: v => v <= 5,
    fmt:  v => v.toFixed(2),
    invert: true,
  },
  logp: {
    name: 'Cell Entry (LogP)',
    desc: 'How easily the molecule can pass through cell walls. Best between 0 and 5.',
    good: v => v >= 0 && v <= 5,
    warn: v => v > -1 && v <= 6,
    fmt:  v => v.toFixed(2),
  },
  mw: {
    name: 'Size (MW)',
    desc: 'Molecular weight in g/mol. Most good drugs are under 500.',
    good: v => v <= 500,
    warn: v => v <= 600,
    fmt:  v => Math.round(v),
  },
};

function _propClass(key, val) {
  const def = PROP_DEFS[key];
  if (!def) return '';
  if (def.good(val)) return 'good';
  if (def.warn(val)) return 'warn';
  return 'bad';
}

function _buildPropsHtml(attack) {
  if (!attack) return '<div style="color:#484f58;font-size:.82rem;">No property data available.</div>';
  const keys = ['qed', 'sas', 'logp', 'mw'];
  let html = '<div class="dp-props-grid">';
  for (const key of keys) {
    const val = attack[key];
    if (val == null) continue;
    const def = PROP_DEFS[key];
    const cls = _propClass(key, val);
    html += `
      <div class="dp-prop-card ${cls}">
        <div class="dp-prop-value">${def.fmt(val)}</div>
        <div class="dp-prop-name">${def.name}</div>
        <div class="dp-prop-desc">${def.desc}</div>
      </div>`;
  }
  // Lipinski card
  const lp = attack.lipinski_pass;
  if (lp != null) {
    html += `
      <div class="dp-prop-card ${lp ? 'good' : 'warn'}">
        <div class="dp-prop-value">
          <span class="dp-lipinski-pass ${lp ? 'pass' : 'fail'}">${lp ? '✓ Pass' : '✗ Fail'}</span>
        </div>
        <div class="dp-prop-name">Lipinski Rule of 5</div>
        <div class="dp-prop-desc">5 basic rules all oral drugs must follow. Passing means it could survive being swallowed.</div>
      </div>`;
  }
  // Composite score
  const cs = attack.composite_score;
  if (cs != null) {
    html += `
      <div class="dp-prop-card ${cs >= 0.65 ? 'good' : cs >= 0.45 ? 'warn' : 'bad'}">
        <div class="dp-prop-value">${Math.round(cs * 100)}%</div>
        <div class="dp-prop-name">Battle Score</div>
        <div class="dp-prop-desc">Overall effectiveness score in the game — combines all properties above.</div>
      </div>`;
  }
  html += '</div>';
  return html;
}

function _eduText(session) {
  const bossName = session.boss_name || 'the pathogen';
  const score    = session.best_attack ? Math.round((session.best_attack.composite_score || 0) * 100) : 0;
  const won      = session.status === 'won';
  return `
    <strong>What happened in this battle?</strong><br>
    You attacked <strong>${bossName}</strong> ${session.attacks_count || 0} time(s) using AI-generated drug molecules.
    Your best molecule scored <strong>${score}%</strong> —
    ${won ? '🎉 enough to defeat the pathogen!' : 'keep experimenting to improve the score!'}<br><br>
    <strong>What is SMILES?</strong> The zigzag pattern on the left is a molecule drawn from a text code called
    <strong>SMILES</strong> (Simplified Molecular Input Line Entry System). Scientists use it to describe
    thousands of drugs — including aspirin, ibuprofen, and COVID vaccines.<br><br>
    <strong>What is the 3D structure on the right?</strong> That is the protein your molecule is trying to bind to.
    Drug molecules work by fitting into specific "pockets" on a protein — like a key in a lock.
    The AI tries to design keys that fit the lock perfectly.
  `;
}

/* ── Protein 3D viewer (Three.js Ca trace) ───────────────────────────── */
async function _loadProtein(targetId, uniprotId, pdbId) {
  const container = document.getElementById('dp-protein-wrap');
  if (!container) return;

  // Show loading
  container.innerHTML = `
    <div class="dp-protein-loading">
      <span style="font-size:1.2rem">🧬</span> Loading protein…
    </div>`;

  try {
    let url = `/api/v3/structure/best?target_id=${encodeURIComponent(targetId)}`;
    if (pdbId) url += `&pdb_id=${encodeURIComponent(pdbId)}`;
    if (uniprotId) url += `&uniprot_id=${encodeURIComponent(uniprotId)}`;

    const resp = await fetch(url);
    if (!resp.ok) throw new Error('No structure data');
    const info = await resp.json();
    if (!info.pdb_url) throw new Error('No PDB URL');

    const pdbResp = await fetch(info.pdb_url);
    if (!pdbResp.ok) throw new Error('PDB fetch failed');
    const pdbText = await pdbResp.text();

    _renderProtein(container, pdbText);
  } catch (e) {
    console.error('[PROTEIN] Load failed:', e.message);
    container.innerHTML = `
      <div class="dp-protein-loading" style="flex-direction:column;gap:8px;">
        <span style="font-size:1.5rem">🧬</span>
        <span style="font-size:0.85rem;">Structure not available</span>
        <button onclick="_loadProtein('${targetId}', '${uniprotId}', '${pdbId}');" style="background:#58a6ff;color:#fff;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;font-weight:600;font-size:0.85rem;">🔄 Refresh Protein</button>
      </div>`;
  }
}

function _parseCaAtoms(pdbText) {
  const coords = [];
  const chainColors = {};
  const palette = ['#58a6ff','#56d364','#ffa657','#d2a8ff','#ff7b72','#79c0ff','#f0883e'];
  let ci = 0;
  for (const line of pdbText.split('\n')) {
    if (!line.startsWith('ATOM') && !line.startsWith('HETATM')) continue;
    const name  = line.slice(12, 16).trim();
    const chain = line.slice(21, 22).trim();
    if (name !== 'CA') continue;
    const x = parseFloat(line.slice(30, 38));
    const y = parseFloat(line.slice(38, 46));
    const z = parseFloat(line.slice(46, 54));
    if (isNaN(x) || isNaN(y) || isNaN(z)) continue;
    if (!(chain in chainColors)) {
      chainColors[chain] = palette[ci++ % palette.length];
    }
    coords.push({ x, y, z, chain, color: chainColors[chain] });
  }
  return coords;
}

function _renderProtein(container, pdbText) {
  container.innerHTML = `<canvas id="dp-protein-canvas" style="display:block;width:100%;height:280px;"></canvas>
    <div class="dp-protein-hint">🖱 Drag to rotate</div>`;
  const canvas = document.getElementById('dp-protein-canvas');
  // Ensure container has a defined width for proper rendering
  const w = Math.min(container.offsetWidth || 340, 340);
  const h = 280;
  canvas.width  = w;
  canvas.height = h;

  const atoms = _parseCaAtoms(pdbText);
  if (!atoms.length) {
    container.innerHTML = `<div class="dp-protein-loading">No Cα atoms found in structure</div>`;
    return;
  }

  const W = THREE, scene = new W.Scene();
  scene.background = new W.Color(0x0a0f1a);

  const renderer = new W.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const camera = new W.PerspectiveCamera(45, w / h, 0.1, 2000);

  // Centre atoms
  let cx = 0, cy = 0, cz = 0;
  atoms.forEach(a => { cx += a.x; cy += a.y; cz += a.z; });
  cx /= atoms.length; cy /= atoms.length; cz /= atoms.length;
  let maxR = 0;
  atoms.forEach(a => {
    const d = Math.sqrt((a.x-cx)**2 + (a.y-cy)**2 + (a.z-cz)**2);
    if (d > maxR) maxR = d;
  });

  // Group atoms by chain and draw tube-like Ca trace
  const byChain = {};
  atoms.forEach(a => (byChain[a.chain] = byChain[a.chain] || []).push(a));

  for (const [chain, cas] of Object.entries(byChain)) {
    const color = new W.Color(cas[0].color);
    const mat = new W.LineBasicMaterial({ color, linewidth: 2, opacity: 0.9, transparent: true });
    const pts = cas.map(a => new W.Vector3(a.x - cx, a.y - cy, a.z - cz));
    const geom = new W.BufferGeometry().setFromPoints(pts);
    scene.add(new W.Line(geom, mat));

    // Sphere every 10th Ca
    const sMat = new W.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1 });
    cas.filter((_, i) => i % 10 === 0).forEach(a => {
      const mesh = new W.Mesh(new W.SphereGeometry(0.5, 8, 8), sMat);
      mesh.position.set(a.x - cx, a.y - cy, a.z - cz);
      scene.add(mesh);
    });
  }

  scene.add(new W.AmbientLight(0xffffff, 0.6));
  const dLight = new W.DirectionalLight(0xffffff, 0.8);
  dLight.position.set(1, 2, 3);
  scene.add(dLight);

  camera.position.z = maxR * 2.2;

  // Simple mouse-drag rotation
  let isDragging = false, prevX = 0, prevY = 0;
  const group = new W.Group();
  scene.children.filter(c => c !== scene.children[scene.children.length - 1]).forEach(c => group.add(c));
  atoms.forEach(() => {}); // already added directly to scene

  let rotX = 0, rotY = 0;
  canvas.addEventListener('mousedown',  e => { isDragging = true; prevX = e.clientX; prevY = e.clientY; });
  canvas.addEventListener('mousemove',  e => {
    if (!isDragging) return;
    rotY += (e.clientX - prevX) * 0.01;
    rotX += (e.clientY - prevY) * 0.01;
    prevX = e.clientX; prevY = e.clientY;
  });
  canvas.addEventListener('mouseup',   () => { isDragging = false; });
  canvas.addEventListener('mouseleave',() => { isDragging = false; });

  // Touch support
  let prevTX = 0, prevTY = 0;
  canvas.addEventListener('touchstart', e => { prevTX = e.touches[0].clientX; prevTY = e.touches[0].clientY; });
  canvas.addEventListener('touchmove',  e => {
    e.preventDefault();
    rotY += (e.touches[0].clientX - prevTX) * 0.012;
    rotX += (e.touches[0].clientY - prevTY) * 0.012;
    prevTX = e.touches[0].clientX; prevTY = e.touches[0].clientY;
  }, { passive: false });

  let animId;
  function animate() {
    animId = requestAnimationFrame(animate);
    if (!isDragging) rotY += 0.003; // auto-spin
    scene.rotation.set(rotX, rotY, 0);
    renderer.render(scene, camera);
  }
  animate();
  _proteinRenderer = { renderer, animId };
}

/* ── Open / close popup ───────────────────────────────────────────────── */
function openDiscoveryPopup(session) {
  // Cleanup previous renderer
  if (_proteinRenderer) {
    cancelAnimationFrame(_proteinRenderer.animId);
    _proteinRenderer.renderer.dispose();
    _proteinRenderer = null;
  }

  const overlay = document.getElementById('dp-overlay');
  const attack  = session.best_attack;
  const smiles  = attack ? attack.smiles : null;

  // Header
  overlay.querySelector('.dp-boss-emoji').textContent = session.boss_emoji || '🦠';
  overlay.querySelector('.dp-header-title').textContent =
    `${session.boss_name || 'Unknown Target'} — Battle Discovery`;
  overlay.querySelector('.dp-header-sub').textContent =
    `${session.attacks_count || 0} molecules tried · ${new Date(session.time_started).toLocaleDateString()}`;

  const badge = overlay.querySelector('.dp-status');
  badge.textContent = { won:'⚡ Won', lost:'💀 Lost', abandoned:'🚪 Abandoned' }[session.status] || session.status;
  badge.className = `dp-status ${session.status}`;

  // Properties
  overlay.querySelector('.dp-props-body').innerHTML = _buildPropsHtml(attack);

  // Educational text
  overlay.querySelector('.dp-edu-text').innerHTML = _eduText(session);

  // Save button — update session reference
  const saveBtn = overlay.querySelector('#dp-save-btn');
  saveBtn.textContent = '📂 Save Discovery';
  saveBtn.disabled = false;
  saveBtn.onclick = () => _saveFromPopup(session.id, saveBtn);

  // Expand button for molecule
  const expandBtn = overlay.querySelector('#dp-expand-btn');
  if (expandBtn && smiles) {
    expandBtn.onclick = () => openMolFullscreen(smiles, session.boss_name);
    expandBtn.style.display = 'block';
  } else if (expandBtn) {
    expandBtn.style.display = 'none';
  }

  // Store session info for refresh buttons
  window._currentSession = session;

  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  // Load molecule and protein after DOM is visible
  requestAnimationFrame(() => {
    initMolViewer('dp-mol-3d', smiles);
    if (session.target_id) _loadProtein(session.target_id, session.uniprot_id, session.pdb_id);
  });
}

function closeDiscoveryPopup() {
  document.getElementById('dp-overlay').classList.remove('open');
  document.body.style.overflow = '';
  if (_proteinRenderer) {
    cancelAnimationFrame(_proteinRenderer.animId);
    _proteinRenderer.renderer.dispose();
    _proteinRenderer = null;
  }
}

async function _saveFromPopup(sessionId, btn) {
  btn.textContent = '⏳ Saving…';
  btn.disabled = true;
  try {
    const resp = await fetch(`/api/v3/game/session/${sessionId}/save`, { method: 'POST' });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Save failed');
    btn.textContent = '✅ Saved!';
  } catch (e) {
    btn.textContent = '⚠ Retry';
    btn.disabled = false;
    alert(e.message);
  }
}

// Close on overlay click (outside modal)
document.getElementById('dp-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('dp-overlay')) closeDiscoveryPopup();
});

// Close on Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeDiscoveryPopup();
});

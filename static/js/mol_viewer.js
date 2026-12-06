// Cache buster - changes each load
const MOL_VIEWER_LOAD_TIME = Date.now();
console.log('[MOL-INIT] mol_viewer.js loaded at', new Date(MOL_VIEWER_LOAD_TIME).toISOString());

let _mol3dViewers = {}; // track 3D viewers for cleanup
let _currentMolView = {}; // track current view mode per container

async function initMolViewer(containerId, smiles) {
  console.log(`[MOL-${MOL_VIEWER_LOAD_TIME}] initMolViewer called`, { containerId, smiles: smiles?.substring(0, 30) });

  if (!smiles || smiles.trim() === '') {
    console.warn('[MOL] No SMILES provided');
    document.getElementById(containerId).innerHTML = '<div style="padding:20px;text-align:center;color:#64748b;">No molecule available</div>';
    return;
  }

  const container = document.getElementById(containerId);
  if (!container) {
    console.error('[MOL] Container not found:', containerId);
    return;
  }

  const w = container.offsetWidth || 340;
  const h = container.offsetHeight || 280;
  console.log('[MOL] Container dimensions:', { w, h });

  container.style.width = w + 'px';
  container.style.height = h + 'px';

  // Store SMILES for toggle
  _currentMolView[containerId] = { smiles, view: '3d' };

  // Container without toggle buttons (only 3D view)
  container.innerHTML = `
    <div id="${containerId}-viewer" style="width:${w}px;height:${h}px;position:relative;"></div>
  `;

  load3DMolecule(containerId, smiles);
}

async function load3DMolecule(containerId, smiles) {
  console.log('[MOL-3D] Loading 3D molecule', containerId);
  const viewerId = `${containerId}-viewer`;
  const viewer = document.getElementById(viewerId);
  if (!viewer) {
    console.error('[MOL-3D] Viewer element not found:', viewerId);
    return;
  }

  viewer.innerHTML = '<div style="padding:40px;text-align:center;color:#64748b;">Loading 3D structure...</div>';

  try {
    console.log('[MOL-3D] Fetching PDB from API...');
    const resp = await fetch('/api/v3/molecule/3d', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ smiles })
    });

    if (!resp.ok) throw new Error(`Server returned ${resp.status}`);
    const data = await resp.json();
    console.log('[MOL-3D] Got PDB data:', { pdbLength: data.pdb?.length });

    if (!data.pdb) throw new Error('No PDB data returned');
    if (typeof $3Dmol === 'undefined') throw new Error('3Dmol.js not loaded');

    console.log('[MOL-3D] Creating 3Dmol viewer...');
    console.log('[MOL-3D] Viewer element dimensions before:', { offsetWidth: viewer.offsetWidth, offsetHeight: viewer.offsetHeight });
    console.log('[MOL-3D] Viewer parent:', { display: window.getComputedStyle(viewer.parentElement).display, visibility: window.getComputedStyle(viewer.parentElement).visibility });

    viewer.innerHTML = '';
    const v = $3Dmol.createViewer(viewer, { backgroundColor: '#0a0f1a' });

    console.log('[MOL-3D] After 3Dmol.createViewer:');
    console.log('[MOL-3D]  - Viewer element children:', viewer.children.length);
    if (viewer.children.length > 0) {
      const canvas = viewer.children[0];
      console.log('[MOL-3D]  - First child tag:', canvas.tagName);
      console.log('[MOL-3D]  - Canvas dimensions:', { width: canvas.width, height: canvas.height, offsetWidth: canvas.offsetWidth, offsetHeight: canvas.offsetHeight });
      console.log('[MOL-3D]  - Canvas style display:', window.getComputedStyle(canvas).display);
      console.log('[MOL-3D]  - Canvas style visibility:', window.getComputedStyle(canvas).visibility);
    }

    console.log('[MOL-3D] Viewer element dimensions after:', { offsetWidth: viewer.offsetWidth, offsetHeight: viewer.offsetHeight });
    v.addModel(data.pdb, 'pdb');
    v.setStyle({}, { stick: { radius: 0.15 }, sphere: { scale: 0.3 } });
    v.zoomTo();
    v.render();

    _mol3dViewers[containerId] = v;
    _currentMolView[containerId].view = '3d';
    updateMolViewButtons(containerId);
    console.log('[MOL-3D] 3D molecule loaded successfully');
  } catch (e) {
    console.error('[MOL-3D] 3D viewer failed:', e.message, e);
    console.log('[MOL-3D] Falling back to 2D');
    load2DMolecule(containerId, smiles);
  }
}

function load2DMolecule(containerId, smiles) {
  console.log('[MOL-2D] Loading 2D molecule', { containerId, smiles: smiles?.substring(0, 30) });
  const viewerId = `${containerId}-viewer`;
  const viewer = document.getElementById(viewerId);
  if (!viewer) {
    console.error('[MOL-2D] Viewer element not found:', viewerId);
    return;
  }

  console.log('[MOL-2D] Creating canvas...');
  viewer.innerHTML = '<canvas id="' + viewerId + '-canvas" style="display:block;width:100%;height:100%;"></canvas>';
  const canvas = document.getElementById(viewerId + '-canvas');

  console.log('[MOL-2D] Canvas after innerHTML insert:');
  console.log('[MOL-2D]  - Canvas found:', canvas !== null);
  console.log('[MOL-2D]  - Canvas style display:', window.getComputedStyle(canvas).display);
  console.log('[MOL-2D]  - Canvas offsetWidth/Height:', { offsetWidth: canvas.offsetWidth, offsetHeight: canvas.offsetHeight });

  const w = viewer.offsetWidth || 340;
  const h = viewer.offsetHeight || 260;
  console.log('[MOL-2D] Canvas dimensions to set:', { w, h });
  canvas.width = w;
  canvas.height = h;

  console.log('[MOL-2D] Canvas after width/height set:');
  console.log('[MOL-2D]  - canvas.width:', canvas.width, '| canvas.height:', canvas.height);
  console.log('[MOL-2D]  - offsetWidth:', canvas.offsetWidth, '| offsetHeight:', canvas.offsetHeight);

  if (typeof SmilesDrawer === 'undefined') {
    console.error('[MOL-2D] SmilesDrawer not loaded');
    viewer.innerHTML = `<div style="padding:20px;text-align:center;color:#f85149;display:flex;flex-direction:column;align-items:center;gap:10px;">
      <div>SmilesDrawer library not loaded</div>
      <button onclick="load2DMolecule('${containerId}', '${smiles.replace(/'/g, "\\'")}');" style="background:#58a6ff;color:#fff;border:none;padding:8px 16px;border-radius:4px;cursor:pointer;font-weight:600;">🔄 Refresh 2D</button>
    </div>`;
    return;
  }

  try {
    console.log('[MOL-2D] Parsing SMILES...');
    const drawer = new SmilesDrawer.Drawer({
      width: w, height: h,
      explicitHydrogens: false,
      terminalCarbons: false
    });

    const colorScheme = {
      C: '#CCCCCC', O: '#FF0000', N: '#0000FF', F: '#00FF00',
      CL: '#00FF00', BR: '#FF8800', I: '#660099', P: '#FFA500', S: '#FFFF00', H: '#FFFFFF',
      BACKGROUND: '#0a0f1a'
    };

    SmilesDrawer.parse(smiles, tree => {
      console.log('[MOL-2D] Drawing SMILES tree...');
      drawer.draw(tree, viewerId + '-canvas', 'dark', colorScheme);
      console.log('[MOL-2D] 2D molecule drawn successfully');
    });
    _currentMolView[containerId].view = '2d';
    updateMolViewButtons(containerId);
  } catch (e) {
    console.error('[MOL-2D] Failed:', e.message, e);
    viewer.innerHTML = `<div style="padding:20px;text-align:center;color:#f85149;display:flex;flex-direction:column;align-items:center;gap:10px;">
      <div>Failed to render 2D structure</div>
      <button onclick="load2DMolecule('${containerId}', '${smiles.replace(/'/g, "\\'")}');" style="background:#58a6ff;color:#fff;border:none;padding:8px 16px;border-radius:4px;cursor:pointer;font-weight:600;">🔄 Refresh 2D</button>
    </div>`;
  }
}

function toggleMolView(containerId, view) {
  console.log('[MOL-TOGGLE] Switching view:', { containerId, newView: view });
  if (!_currentMolView[containerId]) {
    console.error('[MOL-TOGGLE] No molecule data for container:', containerId);
    return;
  }
  const smiles = _currentMolView[containerId].smiles;
  const currentView = _currentMolView[containerId].view;

  console.log('[MOL-TOGGLE] Current view:', currentView);
  if (view === currentView) {
    console.log('[MOL-TOGGLE] Already on this view, ignoring');
    return;
  }

  if (view === '2d') {
    load2DMolecule(containerId, smiles);
  } else {
    load3DMolecule(containerId, smiles);
  }
}

function updateMolViewButtons(containerId) {
  // Button styling removed - only 3D view is shown
}

function openMolFullscreen(smiles, moleculeName) {
  const overlay = document.getElementById('mol-fs-overlay');
  const viewer = document.getElementById('mol-fs-viewer');
  const edu = document.getElementById('mol-fs-edu');

  if (!overlay) {
    console.error('mol-fs-overlay not found in DOM');
    return;
  }

  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  // Load 3D viewer
  viewer.innerHTML = '';
  initMolViewerFullscreen('mol-fs-viewer', smiles);

  // Build atom education panel
  edu.innerHTML = _buildAtomEdu(smiles);
}

async function initMolViewerFullscreen(containerId, smiles) {
  try {
    const resp = await fetch('/api/v3/molecule/3d', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ smiles })
    });

    if (!resp.ok) throw new Error('Failed to load PDB');

    const data = await resp.json();
    if (!data.pdb) throw new Error('No PDB returned');

    if (typeof $3Dmol === 'undefined') throw new Error('3Dmol not loaded');

    const container = document.getElementById(containerId);
    container.style.width = '100%';
    container.style.height = '100%';
    const viewer = $3Dmol.createViewer(container, { backgroundColor: '#0a0f1a' });
    viewer.addModel(data.pdb, 'pdb');
    viewer.setStyle({}, { stick: { radius: 0.2 }, sphere: { scale: 0.35 } });
    viewer.zoomTo();
    viewer.render();

    _mol3dViewers[containerId] = viewer;
  } catch (e) {
    console.error('Fullscreen viewer failed:', e.message);
    const container = document.getElementById(containerId);
    container.innerHTML = '<div style="flex:1;display:flex;align-items:center;justify-content:center;color:#f85149;text-align:center;padding:20px;">Failed to load 3D structure</div>';
  }
}

function closeMolFullscreen() {
  const overlay = document.getElementById('mol-fs-overlay');
  if (overlay) {
    overlay.classList.remove('open');
    document.body.style.overflow = '';
  }

  // Dispose viewer
  if (_mol3dViewers['mol-fs-viewer']) {
    delete _mol3dViewers['mol-fs-viewer'];
  }
}

function _buildAtomEdu(smiles) {
  if (!smiles) return '<p style="color:#64748b;">No molecule data</p>';

  const atomLookup = {
    'C': { name: 'Carbon', symbol: 'C', num: 6, role: 'Backbone of all organic molecules. Forms the primary structure.' },
    'N': { name: 'Nitrogen', symbol: 'N', num: 7, role: 'Critical for protein & DNA synthesis. Involved in drug binding.' },
    'O': { name: 'Oxygen', symbol: 'O', num: 8, role: 'Essential for oxidation reactions. Increases polarity & solubility.' },
    'H': { name: 'Hydrogen', symbol: 'H', num: 1, role: 'Participates in hydrogen bonding. Affects molecular stability.' },
    'F': { name: 'Fluorine', symbol: 'F', num: 9, role: 'Increases metabolic stability. Makes drugs last longer in the body.' },
    'Cl': { name: 'Chlorine', symbol: 'Cl', num: 17, role: 'Increases lipophilicity & binding. Improves cell penetration.' },
    'Br': { name: 'Bromine', symbol: 'Br', num: 35, role: 'Similar to chlorine. Used to replace hydrogen in drug design.' },
    'S': { name: 'Sulfur', symbol: 'S', num: 16, role: 'Forms disulfide bonds. Critical for protein structure & stability.' },
    'P': { name: 'Phosphorus', symbol: 'P', num: 15, role: 'Key component of DNA/RNA. Used in prodrug design.' },
    'I': { name: 'Iodine', symbol: 'I', num: 53, role: 'Increases binding affinity. Used in radiopharmaceuticals.' }
  };

  // Extract unique atoms from SMILES (simple parser)
  const atomsInSmiles = new Set();
  let i = 0;
  while (i < smiles.length) {
    const c = smiles[i];
    if (/[A-Z]/.test(c)) {
      if (i + 1 < smiles.length && /[a-z]/.test(smiles[i + 1])) {
        atomsInSmiles.add(smiles[i] + smiles[i + 1]);
        i += 2;
      } else {
        atomsInSmiles.add(c);
        i += 1;
      }
    } else {
      i += 1;
    }
  }

  let html = '<div style="padding:0;"><h3 style="color:#58a6ff;margin-top:0;margin-bottom:12px;font-size:14px;">🧪 Atoms in This Molecule</h3>';
  html += '<table style="width:100%;font-size:12px;border-collapse:collapse;">';
  html += '<tr><th style="text-align:left;padding:6px;border-bottom:1px solid #21262d;color:#8b949e;">Element</th><th style="text-align:center;padding:6px;border-bottom:1px solid #21262d;color:#8b949e;">No.</th><th style="text-align:left;padding:6px;border-bottom:1px solid #21262d;color:#8b949e;">Role</th></tr>';

  atomsInSmiles.forEach(atom => {
    const info = atomLookup[atom];
    if (info) {
      html += `<tr style="border-bottom:1px solid #21262d;">`;
      html += `<td style="padding:6px;color:#e6edf3;"><strong>${info.symbol}</strong> ${info.name}</td>`;
      html += `<td style="padding:6px;text-align:center;color:#79c0ff;">${info.num}</td>`;
      html += `<td style="padding:6px;color:#8b949e;font-size:11px;">${info.role}</td>`;
      html += `</tr>`;
    }
  });

  html += '</table>';
  html += '<p style="margin-top:12px;padding-top:12px;border-top:1px solid #21262d;color:#8b949e;font-size:11px;">💡 <strong>Tip:</strong> Atoms like F and Cl make drugs more stable and help them cross cell membranes more easily. Discovering which atoms to add is what makes drug design challenging and fun!</p>';
  html += '</div>';

  return html;
}

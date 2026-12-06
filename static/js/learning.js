(function () {
  async function record(eventType, moduleId) {
    const response = await fetch('/api/v3/learning/events', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({event_type: eventType, module_id: moduleId})
    });
    if (!response.ok) throw new Error('Could not update learner log');
    return response.json();
  }
  document.querySelectorAll('[data-module-start]').forEach((link) => {
    link.addEventListener('click', () => record('module_started', link.dataset.moduleStart).catch(() => {}));
  });
  document.querySelectorAll('[data-module-complete]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try { await record('module_complete', button.dataset.moduleComplete); button.textContent = '✓ Completed'; button.classList.add('done'); }
      catch (_) { button.disabled = false; button.textContent = 'Try again'; }
    });
  });
})();

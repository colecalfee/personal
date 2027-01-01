(() => {
  const room = document.querySelector('.art-room');
  if (!room) return;
  const plates = [...room.querySelectorAll('.art-plate')];
  if (!plates.length) return;
  const controls = room.querySelector('.art-controls');
  const counter = room.querySelector('.art-count');
  const context = room.querySelector('.art-context');
  const ledger = room.querySelector('.art-index');
  const links = [...ledger.querySelectorAll('a')];
  const feedback = room.querySelector('.art-feedback');
  let current = 0, studio = false;
  const byHash = () => Math.max(0, plates.findIndex(p => '#' + p.id === location.hash));
  function show(n, write) {
    current = (n + plates.length) % plates.length;
    const plate = plates[current];
    plates.forEach((p, k) => { p.hidden = k !== current; });
    links.forEach((a, k) => k === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    const group = plate.dataset.group;
    counter.textContent = (group ? group + ' · ' : '') + String(current + 1).padStart(2, '0') + ' / ' + String(plates.length).padStart(2, '0');
    context.hidden = plate.dataset.detail !== 'true';
    context.setAttribute('aria-pressed', String(studio));
    room.classList.toggle('show-studio', studio);
    if (write && location.hash !== '#' + plate.id) history.pushState(null, '', '#' + plate.id);
    // The next work should be ready before the visitor turns the page.
    const following = plates[(current + 1) % plates.length];
    following.querySelector('.art-view img')?.setAttribute('loading', 'eager');
  }
  room.classList.add('art-enhanced');
  controls.hidden = false;
  room.querySelectorAll('.art-copy').forEach(button => {
    button.hidden = false;
    button.addEventListener('click', async () => {
      const plate = button.closest('.art-plate');
      const fallback = plate.querySelector('.art-share-fallback');
      try {
        await navigator.clipboard.writeText(button.dataset.url);
        fallback.hidden = true;
        button.textContent = 'Link copied';
        feedback.textContent = 'Link copied. You can paste it into a message.';
        setTimeout(() => { button.textContent = 'Copy link'; }, 2500);
      } catch {
        fallback.hidden = false;
        const input = fallback.querySelector('input');
        input.focus();
        input.select();
        input.setSelectionRange(0, input.value.length);
        feedback.textContent = 'Select and copy the link shown below the artwork.';
      }
    });
  });
  show(byHash(), false);
  controls.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => show(current + Number(button.dataset.step), true)));
  ledger.addEventListener('click', e => {
    const link = e.target.closest('a');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    ledger.open = false;
    show(links.indexOf(link), true);
    ledger.querySelector('summary').focus({preventScroll: true});
  });
  context.addEventListener('click', () => { studio = !studio; show(current, false); });
  addEventListener('hashchange', () => show(byHash(), false));
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented || ledger.open || e.target.closest('input, textarea, select, [contenteditable], .art-actions')) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    show(current + (e.key === 'ArrowLeft' ? -1 : 1), true);
  });
})();

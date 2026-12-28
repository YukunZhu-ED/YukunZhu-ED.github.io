// Small helps for narrow screens; everything it adds is hidden by the style sheet on a wide one.
(() => {
  // Below a demo: on to the next step, or to the next demo after the last one
  const box = document.getElementById('demos');
  if (box) {
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'demo-next';
    box.append(next);
    const cards = [...box.querySelectorAll('[data-parts]')], views = [...box.querySelectorAll('[data-view]')];
    let target = null;
    const look = () => {
      const card = cards.findIndex(item => item.getAttribute('aria-pressed') === 'true'), parts = cards[card].dataset.parts.split(' ');
      const at = parts.findIndex(part => !document.getElementById(part).hidden), step = views.find(view => view.dataset.view === parts[at + 1]);
      const other = cards[(card + 1) % cards.length];
      target = step ?? views.find(view => view.dataset.view === other.dataset.parts.split(' ')[0]);
      next.textContent = step ? `Next: ${step.textContent.replace(/^\d+\s*/, '')} →` : `Next demo: ${other.textContent} →`;
    };
    next.addEventListener('click', () => { target.click(); box.scrollIntoView(); });
    box.addEventListener('demo', look);
    addEventListener('hashchange', look);
    look();
  }
  // The patents start with the first four.
  const list = document.querySelector('#patents>ul');
  if (list && list.children.length > 5) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'phone-more';
    list.classList.add('phone-fold');
    const label = () => { const open = !list.classList.contains('phone-fold'); more.textContent = open ? 'Show fewer patents' : `Show all ${list.children.length} patents and software`; more.setAttribute('aria-expanded', String(open)); };
    more.addEventListener('click', () => { list.classList.toggle('phone-fold'); label(); if (list.classList.contains('phone-fold')) list.parentElement.scrollIntoView(); });
    list.after(more);
    label();
  }
})();

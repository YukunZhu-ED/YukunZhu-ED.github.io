// The demo chooser: one card for each paper, and below it the parts and settings of the chosen demo.
// A card names its parts in data-parts; a part is the id of a panel. Panels hear about it through the event "demo".
(() => {
  const box = document.getElementById('demos');
  if (!box) return;
  const cards = [...box.querySelectorAll('[data-parts]')], views = [...box.querySelectorAll('[data-view]')];
  const parts = new Map(cards.map(card => [card, card.dataset.parts.split(' ')])), lately = new Map(cards.map(card => [card, parts.get(card)[0]]));
  const names = [...parts.values()].flat(), strip = box.querySelector('.demo-cards');
  function show(name) {
    cards.forEach(card => {
      const on = parts.get(card).includes(name);
      card.setAttribute('aria-pressed', String(on));
      if (!on) return;
      lately.set(card, name);
      strip.scrollTo({left: card.offsetLeft - (strip.clientWidth - card.offsetWidth) / 2, behavior: 'smooth'});
    });
    views.forEach(view => view.setAttribute('aria-pressed', String(view.dataset.view === name)));
    names.forEach(item => { document.getElementById(item).hidden = item !== name; });
    box.querySelectorAll('[data-for]').forEach(row => { row.hidden = !row.dataset.for.split(' ').includes(name); });
  }
  const go = name => { show(name); box.dispatchEvent(new CustomEvent('demo', {detail: name})); };
  cards.forEach(card => card.addEventListener('click', () => go(lately.get(card))));
  views.forEach(view => view.addEventListener('click', () => go(view.dataset.view)));
  const follow = () => { const name = location.hash.slice(1); if (names.includes(name)) { show(name); box.scrollIntoView(); } };
  addEventListener('hashchange', follow);
  follow();
})();

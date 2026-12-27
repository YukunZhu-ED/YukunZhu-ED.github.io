// Small interactions of this page: tilting covers, a figure viewer that can be paged, and the citation card.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // Covers lean towards the pointer.
  document.querySelectorAll('a.cover').forEach(card => {
    card.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || still.matches) return;
      const box = card.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
      card.style.setProperty('--turn', ((x - .5) * 10).toFixed(2) + 'deg');
      card.style.setProperty('--lean', ((.5 - y) * 8).toFixed(2) + 'deg');
      card.style.setProperty('--x', (x * 100).toFixed(1) + '%');
      card.style.setProperty('--y', (y * 100).toFixed(1) + '%');
    });
    card.addEventListener('pointerleave', () => ['--turn', '--lean'].forEach(name => card.style.removeProperty(name)));
  });

  // Figure viewer: arrows, arrow keys and swipes move through the papers of the current filter.
  const view = document.querySelector('#figure-view');
  const picture = view.querySelector('img');
  const figures = () => [...document.querySelectorAll('#publications .zoom-figure')];
  const make = (tag, className, text = '') => Object.assign(document.createElement(tag), {className, textContent: text});
  const bar = make('div', 'figure-bar');
  const [back, next] = [['Previous figure', '‹'], ['Next figure', '›']].map(([label, sign]) => {
    const button = make('button', 'figure-step', sign);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    return button;
  });
  const text = make('div', 'figure-text');
  text.setAttribute('aria-live', 'polite');
  const title = make('a', 'figure-title');
  title.target = '_blank';
  title.rel = 'noopener noreferrer';
  const count = make('span', 'figure-count');
  text.append(title, count);
  bar.append(back, text, next);
  view.append(bar);

  let list = [], at = 0;
  const source = item => { const small = item.querySelector('img'); return small.dataset.full || small.src; };
  // The row of a paper in the list; a cover finds it by its link.
  const rowOf = item => item.closest('tr') || [...document.querySelectorAll('#publications tr[data-tags]')]
    .find(row => [...row.querySelectorAll('a')].some(link => link.href === item.href));
  function show(index) {
    at = (index + list.length) % list.length;
    const row = rowOf(list[at]), name = row.querySelector('papertitle').textContent.trim();
    picture.src = source(list[at]);
    picture.alt = 'Figure from: ' + name;
    title.textContent = name;
    title.href = row.querySelector('a[href^="http"]').href;
    count.textContent = `${at + 1} / ${list.length}`;
    back.hidden = next.hidden = list.length < 2;
    if (!still.matches) picture.animate([{opacity: .25}, {opacity: 1}], {duration: 220, easing: 'ease-out'});
    if (list.length > 1) new Image().src = source(list[(at + 1) % list.length]);
  }
  figures().forEach(button => {
    const open = button.onclick;
    button.onclick = event => {
      const filtered = document.querySelector('#tagFilter .tag-btn.active');
      list = figures().filter(item => !filtered || item.offsetParent);
      open.call(button, event);
      show(list.indexOf(button));
    };
  });
  // A click on a cover shows its figure; Ctrl, Shift or middle click still opens the paper.
  const covers = [...document.querySelectorAll('a.cover')];
  covers.forEach(card => card.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !rowOf(card)) return;
    event.preventDefault();
    list = covers;
    view.showModal();
    show(covers.indexOf(card));
  }));
  back.onclick = () => show(at - 1);
  next.onclick = () => show(at + 1);
  view.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(at - 1);
    else if (event.key === 'ArrowRight') show(at + 1);
    else return;
    event.preventDefault();
  });
  let from = null;
  picture.addEventListener('touchstart', event => { from = event.touches.length === 1 ? event.touches[0].clientX : null; }, {passive: true});
  picture.addEventListener('touchend', event => {
    if (from === null) return;
    const moved = event.changedTouches[0].clientX - from;
    from = null;
    if (Math.abs(moved) > 45) show(at + (moved < 0 ? 1 : -1));
  }, {passive: true});

  // Citation bars rise when the card comes into view.
  const chart = document.querySelector('.cite-chart');
  if (chart && !still.matches && 'IntersectionObserver' in window) {
    chart.classList.add('waiting');
    const watch = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      watch.disconnect();
      requestAnimationFrame(() => chart.classList.remove('waiting'));
    }, {threshold: .3});
    watch.observe(chart);
  }
})();

// Small interactions of this page: a shelf of representative papers, a figure viewer that can be paged, and the citation card.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // Representative papers: one at a time, chosen from a strip whose thumbnails can be dragged into another order.
  const shelf = document.querySelector('.covers');
  const covers = () => [...shelf.querySelectorAll('a.cover')];
  (() => {
    const panels = [...shelf.children], strip = document.createElement('div');
    const key = panel => panel.querySelector('a.cover').href;
    const read = () => { try { return JSON.parse(localStorage.getItem('yz-shelf')) || []; } catch { return []; } };
    strip.className = 'shelf';
    strip.setAttribute('role', 'tablist');
    strip.setAttribute('aria-label', 'Representative papers');
    const tabs = panels.map((panel, index) => {
      const tab = document.createElement('button'), small = panel.querySelector('img').cloneNode();
      tab.type = 'button';
      tab.id = 'shelf-tab-' + index;
      panel.id = 'shelf-panel-' + index;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      tab.setAttribute('aria-keyshortcuts', 'Alt+ArrowLeft Alt+ArrowRight');
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      tab.title = panel.querySelector('.cover-title').textContent;
      small.draggable = false;
      const label = document.createElement('span');
      label.textContent = panel.querySelector('.cover-venue').textContent + ' ' + panel.querySelector('time').textContent;
      tab.append(small, label);
      tab.panel = panel;
      return tab;
    });
    const order = () => [...strip.children];
    // The tab `fixed` stays where it is in the document and the others move around it, so a drag is not interrupted.
    function arrange(wanted, fixed) {
      const before = new Map(order().map(tab => [tab, tab.offsetLeft]));
      const at = wanted.indexOf(fixed);
      if (at < 0) strip.append(...wanted);
      else { fixed.before(...wanted.slice(0, at)); fixed.after(...wanted.slice(at + 1)); }
      if (!still.matches) wanted.forEach(tab => {
        const gap = before.has(tab) ? before.get(tab) - tab.offsetLeft : 0;
        if (gap && tab !== fixed) tab.animate([{transform: `translateX(${gap}px)`}, {transform: 'none'}], {duration: 220, easing: 'ease-out'});
      });
      shelf.append(...wanted.map(tab => tab.panel));
      reset.hidden = wanted.every((tab, index) => tab === tabs[index]);
    }
    const save = () => { try { localStorage.setItem('yz-shelf', JSON.stringify(order().map(tab => key(tab.panel)))); } catch {} };
    function choose(tab, focus) {
      tabs.forEach(item => {
        const on = item === tab;
        item.setAttribute('aria-selected', String(on));
        item.tabIndex = on ? 0 : -1;
        item.panel.classList.toggle('open', on);
      });
      const left = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
      strip.scrollTo({left, behavior: still.matches ? 'instant' : 'smooth'});
      if (focus) tab.focus({preventScroll: true});
    }
    const note = document.querySelector('.covers-note'), reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'shelf-reset';
    reset.textContent = 'Reset order';
    reset.onclick = () => { arrange(tabs); choose(tabs[0], true); try { localStorage.removeItem('yz-shelf'); } catch {} };
    note.prepend('Drag thumbnails to reorder. ');
    note.append(' ', reset);
    shelf.classList.add('ready');
    shelf.after(strip);
    const saved = read(), rank = tab => { const at = saved.indexOf(key(tab.panel)); return at < 0 ? saved.length : at; };
    arrange([...tabs].sort((a, b) => rank(a) - rank(b)));
    choose(strip.firstElementChild);

    strip.addEventListener('keydown', event => {
      const list = order(), at = list.indexOf(event.target.closest('[role=tab]'));
      const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
      if (at < 0 || !(step || event.key === 'Home' || event.key === 'End')) return;
      event.preventDefault();
      if (event.altKey && step) {
        const to = at + step;
        if (to < 0 || to >= list.length) return;
        const tab = list.splice(at, 1)[0];
        list.splice(to, 0, tab);
        arrange(list, tab);
        save();
        choose(tab, true);
      } else choose(step ? list[(at + step + list.length) % list.length] : list.at(event.key === 'Home' ? 0 : -1), true);
    });

    // The papers take turns until the visitor touches them; the line under the label is the clock, so a pause is a paused animation.
    if (!still.matches && tabs.length > 1 && 'IntersectionObserver' in window) {
      const block = [shelf, strip];
      const stop = () => { strip.classList.remove('auto'); block.forEach(part => ['pointerdown', 'keydown', 'touchstart'].forEach(kind => part.removeEventListener(kind, stop))); };
      block.forEach(part => {
        ['pointerdown', 'keydown', 'touchstart'].forEach(kind => part.addEventListener(kind, stop, {passive: true}));
        part.addEventListener('pointerenter', () => strip.classList.add('held'));
        part.addEventListener('pointerleave', () => strip.classList.remove('held'));
      });
      strip.addEventListener('animationend', event => {
        if (event.animationName !== 'shelf-clock' || !strip.classList.contains('auto')) return;
        const list = order();
        choose(list[(list.findIndex(tab => tab.tabIndex === 0) + 1) % list.length]);
      });
      strip.classList.add('auto', 'away');
      new IntersectionObserver(([entry]) => strip.classList.toggle('away', !entry.isIntersecting), {threshold: .6}).observe(shelf);
    }
    // The right edge fades while there is more to scroll to.
    const fade = () => strip.classList.toggle('more', strip.scrollWidth - strip.scrollLeft - strip.clientWidth > 4);
    strip.addEventListener('scroll', fade, {passive: true});
    addEventListener('resize', fade);
    fade();
    // On a phone, a swipe across the paper shows the next one.
    let start = null;
    shelf.addEventListener('touchstart', event => { const [touch] = event.touches; start = event.touches.length === 1 ? [touch.clientX, touch.clientY] : null; }, {passive: true});
    shelf.addEventListener('touchend', event => {
      if (!start) return;
      const [touch] = event.changedTouches, x = touch.clientX - start[0], y = touch.clientY - start[1];
      start = null;
      if (Math.abs(x) < 50 || Math.abs(x) < 2 * Math.abs(y)) return;
      const list = order(), at = list.findIndex(tab => tab.tabIndex === 0);
      choose(list[(at + (x < 0 ? 1 : -1) + list.length) % list.length]);
    }, {passive: true});

    let drag = null, moved = false;
    const begin = () => { drag.on = moved = true; drag.tab.classList.add('dragging'); strip.classList.add('sorting'); follow(); };
    // Near the ends of the strip a drag also scrolls it, frame by frame.
    function follow() {
      if (!drag || !drag.on) return;
      const box = strip.getBoundingClientRect(), edge = drag.x < box.left + 36 ? -8 : drag.x > box.right - 36 ? 8 : 0;
      if (edge) strip.scrollBy({left: edge, behavior: 'instant'});
      place();
      drag.frame = requestAnimationFrame(follow);
    }
    // The tab follows the pointer and the others make room.
    function place() {
      const {tab} = drag, box = strip.getBoundingClientRect();
      const left = Math.max(0, Math.min(strip.scrollWidth - tab.offsetWidth, drag.x - box.left + strip.scrollLeft - drag.grip));
      const list = order(), at = list.indexOf(tab), middle = left + tab.offsetWidth / 2;
      let to = at;
      while (to > 0 && middle < list[to - 1].offsetLeft + list[to - 1].offsetWidth / 2) to--;
      while (to < list.length - 1 && middle > list[to + 1].offsetLeft + list[to + 1].offsetWidth / 2) to++;
      if (to !== at) { list.splice(at, 1); list.splice(to, 0, tab); arrange(list, tab); }
      drag.shift = left - tab.offsetLeft;
      tab.style.transform = `translateX(${drag.shift}px) scale(1.04)`;
    }
    function end(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const {tab, on, shift, timer, frame} = drag;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      drag = null;
      if (!on) return;
      tab.style.transform = '';
      tab.classList.remove('dragging');
      strip.classList.remove('sorting');
      if (!still.matches) tab.animate([{transform: `translateX(${shift}px) scale(1.04)`}, {transform: 'none'}], {duration: 180, easing: 'ease-out'});
      save();
      choose(tab);
      setTimeout(() => { moved = false; });
    }
    strip.addEventListener('pointerdown', event => {
      const tab = event.target.closest('[role=tab]');
      if (!tab || event.button || drag) return;
      moved = false;
      drag = {tab, id: event.pointerId, x: event.clientX, from: event.clientX, on: false, shift: 0, grip: event.clientX - tab.getBoundingClientRect().left};
      // A finger scrolls the strip; holding it still for a moment picks the thumbnail up.
      if (event.pointerType === 'touch') drag.timer = setTimeout(begin, 320);
    });
    document.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      drag.x = event.clientX;
      if (drag.on) return place();
      if (Math.abs(drag.x - drag.from) < 6) return;
      if (event.pointerType === 'touch') { clearTimeout(drag.timer); drag = null; } else begin();
    });
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    strip.addEventListener('touchmove', event => { if (drag && drag.on) event.preventDefault(); }, {passive: false});
    strip.addEventListener('contextmenu', event => { if (drag) event.preventDefault(); });
    strip.addEventListener('click', event => {
      const tab = event.target.closest('[role=tab]');
      if (tab && !moved) choose(tab);
    });
  })();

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
  covers().forEach(card => card.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !rowOf(card)) return;
    event.preventDefault();
    list = covers();
    view.showModal();
    show(list.indexOf(card));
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

  // Chapter list: marks the section being read; on small screens it opens from a round button.
  const chapters = document.querySelector('.chapters');
  if (chapters) {
    const links = [...chapters.querySelectorAll('a')], button = chapters.querySelector('button');
    const open = on => { chapters.classList.toggle('open', on); button.setAttribute('aria-expanded', String(on)); };
    let waiting = false;
    const mark = () => {
      waiting = false;
      let now = links[0];
      links.forEach(link => { if (document.querySelector(link.hash).getBoundingClientRect().top <= innerHeight * .35) now = link; });
      links.forEach(link => link === now ? link.setAttribute('aria-current', 'location') : link.removeAttribute('aria-current'));
    };
    const later = () => { if (!waiting) { waiting = true; requestAnimationFrame(mark); } };
    addEventListener('scroll', later, {passive: true});
    addEventListener('resize', later);
    mark();
    button.addEventListener('click', () => open(!chapters.classList.contains('open')));
    links.forEach(link => link.addEventListener('click', () => open(false)));
    document.addEventListener('pointerdown', event => { if (!chapters.contains(event.target)) open(false); });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !chapters.classList.contains('open')) return;
      open(false);
      button.focus();
    });
  }

  if (still.matches || !('IntersectionObserver' in window)) return;
  // The citation totals count up once. If newer numbers arrive meanwhile, the count heads for those.
  document.querySelectorAll('[data-scholar-total]').forEach(place => {
    let goal = Number(place.textContent), last = place.textContent, begin = 0;
    if (!goal) return;
    const news = () => { if (place.textContent !== last && Number(place.textContent)) goal = Number(place.textContent); };
    const write = value => { place.textContent = last = String(value); };
    const step = now => {
      begin = begin || now;
      news();
      const part = Math.min(1, (now - begin) / 1000);
      write(Math.round(goal * (1 - (1 - part) ** 3)));
      if (part < 1) requestAnimationFrame(step);
    };
    new IntersectionObserver((entries, watch) => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      watch.disconnect();
      news();
      requestAnimationFrame(step);
      setTimeout(() => { news(); begin = -1e9; write(goal); }, 1600);
    }).observe(place);
  });
  // The drawings of the research areas move only while they are on screen.
  const live = new IntersectionObserver(entries => entries.forEach(entry => entry.target.classList.toggle('live', entry.isIntersecting)));
  document.querySelectorAll('.area-icon').forEach(icon => live.observe(icon));
})();

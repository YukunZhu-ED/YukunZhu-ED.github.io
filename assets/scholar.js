// Replace the built-in Google Scholar numbers with the latest saved ones.
(async () => {
  try {
    const response = await fetch('data/scholar.json', { cache: 'no-cache' });
    if (!response.ok) return;
    const data = await response.json();
    for (const key of ['citations', 'h_index', 'i10_index']) {
      const target = document.querySelector(`[data-scholar-total="${key}"]`);
      if (target && Number.isInteger(data[key])) target.textContent = data[key];
    }
    const box = document.querySelector('.scholar-stats');
    if (box) box.title = `Google Scholar, updated ${data.updated}`;
    const chart = document.querySelector('.cite-chart');
    const years = Object.entries(data.by_year || {}).filter(([year, n]) => /^\d{4}$/.test(year) && Number.isInteger(n)).slice(-6);
    if (chart && years.length) {
      const top = Math.max(...years.map(([, n]) => n), 1);
      chart.replaceChildren(...years.map(([year, n]) => {
        const item = document.createElement('li');
        item.title = `${n} citations in ${year}`;
        item.style.setProperty('--h', n / top);
        for (const [tag, text] of [['b', n], ['i', ''], ['span', year]]) item.append(Object.assign(document.createElement(tag), { textContent: text }));
        return item;
      }));
    }
    for (const link of document.querySelectorAll('[data-scholar]')) {
      const paper = data.papers[link.dataset.scholar];
      if (!paper) continue;
      link.hidden = !(paper.citations > 0);
      link.querySelector('b').textContent = paper.citations;
      if (paper.url.startsWith('https://scholar.google.com/')) link.href = paper.url;
    }
  } catch (_) { /* The numbers already in the page stay. */ }
})();

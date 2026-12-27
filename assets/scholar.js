// Replace the built-in Google Scholar numbers with the latest saved ones.
(async () => {
  try {
    const response = await fetch('data/scholar.json', { cache: 'no-cache' });
    if (!response.ok) return;
    const data = await response.json();
    for (const key of ['citations', 'h_index']) {
      const target = document.querySelector(`[data-scholar-total="${key}"]`);
      if (target && Number.isInteger(data[key])) target.textContent = data[key];
    }
    const box = document.querySelector('.scholar-stats');
    if (box) box.title = `Google Scholar, updated ${data.updated}`;
    for (const link of document.querySelectorAll('[data-scholar]')) {
      const paper = data.papers[link.dataset.scholar];
      if (!paper) continue;
      link.hidden = !(paper.citations > 0);
      link.querySelector('b').textContent = paper.citations;
      if (paper.url.startsWith('https://scholar.google.com/')) link.href = paper.url;
    }
  } catch (_) { /* The numbers already in the page stay. */ }
})();

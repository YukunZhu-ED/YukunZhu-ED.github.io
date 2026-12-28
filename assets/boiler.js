// The demo box: chooses between the two demos, and runs the boiler one.
// Boiler: the values are those reported in Figs. 14 and 15 and Table 4 of 10.1016/j.energy.2024.130432
// (660 MW boiler; q3 and q4 of the tests are read off Fig. 14b). Only the lines between them are interpolated.
(() => {
  const box = document.getElementById('demos');
  if (!box) return;
  const tabs = [...box.querySelectorAll('[data-demo]')];
  const names = tabs.map(tab => tab.dataset.demo);
  function show(name) {
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.demo === name)));
    names.forEach(item => { document.getElementById(item).hidden = item !== name; });
    box.querySelectorAll('[data-for]').forEach(row => { row.hidden = row.dataset.for !== name; });
  }
  tabs.forEach(tab => tab.addEventListener('click', () => show(tab.dataset.demo)));
  const follow = () => { const name = location.hash.slice(1); if (names.includes(name)) { show(name); box.scrollIntoView(); } };
  addEventListener('hashchange', follow);
  follow();

  const panel = document.getElementById('boiler');
  const [oven, chart, ...parts] = panel.querySelectorAll('canvas');
  const verdict = panel.querySelector('.boiler-verdict'), cells = [...panel.querySelectorAll('[data-cell]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // Heat losses in % of the heat input: q2 flue gas, q3 unburned gas (CO), q4 unburned carbon
  const MODEL = [2, 2.41, 2.84, 3.27, 3.7], TEST = [2.1, 2.6, 3.2, 3.7];
  const SETS = {
    test: {o: TEST, q2: [4.18, 4.3, 4.47, 4.66], q3: [.91, .48, .14, .03], q4: [2.09, 1.85, 1.51, 1.37], total: [7.18, 6.63, 6.12, 6.06], efficiency: [91.95, 92.49, 92.99, 93.05], nox: [275, 291, 315, 334]},
    fused: {o: MODEL, q2: [4.6, 4.71, 4.84, 4.95, 5.07], q3: [.68, .47, .23, .2, .14], q4: [1.6, 1.55, 1.48, 1.36, 1.25], total: [6.88, 6.73, 6.54, 6.5, 6.45]},
    data: {o: MODEL, q2: [4.63, 4.73, 4.84, 4.95, 5.06], q3: [.36, .3, .24, .17, .12], q4: [1.54, 1.51, 1.47, 1.42, 1.38], total: [6.54, 6.54, 6.54, 6.54, 6.56]}
  };
  const LOOK = {data: '--two', fused: '--one', test: '--ink'};
  const PICKS = [['data', 2.77], ['fused', 3.96]]; // oxygen at the highest efficiency found with each model, Table 4
  const LOW = 2, HIGH = 3.7;
  let mine = 2.1, visible = false, queued = false, last = 0;
  const cloud = [];

  // Monotone cubic interpolation, so that a curve never swings beyond its points
  function curve(xs, ys) {
    const n = xs.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
    for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    return x => {
      const at = Math.max(xs[0], Math.min(xs[n - 1], x));
      let i = 0;
      while (i < n - 2 && at > xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i], t = (at - xs[i]) / h, u = 1 - t;
      return ys[i] * (1 + 2 * t) * u * u + m[i] * h * t * u * u + ys[i + 1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u;
    };
  }
  const read = Object.fromEntries(Object.entries(SETS).map(([name, set]) => [name, Object.fromEntries(Object.keys(set).filter(key => key !== 'o').map(key => [key, curve(set.o, set[key])]))]));

  function fit(canvas) {
    const area = canvas.getBoundingClientRect(), scale = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(area.width * scale), height = Math.round(area.height * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const c = canvas.getContext('2d');
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, area.width, area.height);
    return [c, area.width, area.height];
  }

  const EDGE = {left: 34, right: 6, top: 10, bottom: 30};
  const view = [1.93, 4.05];
  function axes(canvas, [min, max], unit, ticks, style) {
    const [c, w, h] = fit(canvas), [from, to] = view;
    const x = o => EDGE.left + (o - from) / (to - from) * (w - EDGE.left - EDGE.right);
    const y = v => h - EDGE.bottom - (Math.max(min, Math.min(max, v)) - min) / (max - min) * (h - EDGE.top - EDGE.bottom);
    c.font = `400 11px ${style.fontFamily}`;
    c.textAlign = 'right';
    for (const tick of ticks) {
      c.fillStyle = style.getPropertyValue('--line');
      c.fillRect(EDGE.left, y(tick), w - EDGE.left - EDGE.right, 1);
      c.fillStyle = style.getPropertyValue('--muted');
      c.fillText(tick.toFixed(1), EDGE.left - 6, y(tick) + 4);
    }
    c.textAlign = 'center';
    for (let o = 2; o <= 4; o += .5) c.fillText(o.toFixed(1), x(o), h - EDGE.bottom + 14);
    c.fillText(unit, EDGE.left + (w - EDGE.left - EDGE.right) / 2, h - 3);
    const line = (f, colour, thick, start) => {
      c.save();
      c.beginPath();
      c.rect(EDGE.left, EDGE.top - 4, w - EDGE.left - EDGE.right, h - EDGE.top - EDGE.bottom + 5);
      c.clip();
      c.strokeStyle = colour;
      c.lineWidth = thick;
      c.beginPath();
      for (let i = 0; i <= 120; i++) {
        const o = start + (HIGH - start) * i / 120;
        i ? c.lineTo(x(o), y(f(o))) : c.moveTo(x(o), y(f(o)));
      }
      c.stroke();
      c.restore();
    };
    const dot = (o, v, colour, size) => { c.beginPath(); c.arc(x(o), y(v), size, 0, 2 * Math.PI); c.fillStyle = colour; c.fill(); };
    return {c, x, y, w, h, line, dot};
  }

  function plot(canvas, key, range, ticks, style, main) {
    const p = axes(canvas, range, main ? 'Oxygen, %' : '', ticks, style), ink = name => style.getPropertyValue(name).trim();
    p.c.fillStyle = ink('--pick');
    p.c.fillRect(p.x(mine) - (main ? 1.25 : .75), EDGE.top - 4, main ? 2.5 : 1.5, p.h - EDGE.top - EDGE.bottom + 4);
    for (const name of ['data', 'fused', 'test']) {
      const set = SETS[name], colour = ink(LOOK[name]);
      p.line(read[name][key], colour, main ? 2.4 : 2, set.o[0]);
      set.o.forEach((o, i) => p.dot(o, set[key][i], colour, main ? 3.4 : 2.6));
    }
    if (!main) return;
    ['data', 'fused', 'test'].forEach(name => {
      if (mine < SETS[name].o[0]) return;
      p.dot(mine, read[name][key](mine), ink(LOOK[name]), 6);
      p.dot(mine, read[name][key](mine), ink('--surface'), 2.6);
    });
    // Where the optimizer of the paper ends up with each model
    const floor = p.h - EDGE.bottom;
    PICKS.forEach(([name, o]) => {
      p.c.fillStyle = ink(LOOK[name]);
      p.c.beginPath();
      p.c.moveTo(p.x(o), floor - 11);
      p.c.lineTo(p.x(o) - 6, floor);
      p.c.lineTo(p.x(o) + 6, floor);
      p.c.fill();
      p.c.font = `600 11px ${style.fontFamily}`;
      p.c.textAlign = name === 'data' ? 'center' : 'right';
      p.c.fillText(`picks ${o}`, name === 'data' ? p.x(o) : p.x(o) + 8, floor - 16);
    });
  }

  const signed = value => `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(2)}`;
  function draw() {
    if (!panel.offsetWidth) return;
    const style = getComputedStyle(panel);
    plot(chart, 'total', [5.7, 7.3], [6, 6.5, 7], style, true);
    plot(parts[0], 'q2', [4, 5.2], [4, 4.5, 5], style);
    plot(parts[1], 'q3', [0, 1], [0, .5, 1], style);
    plot(parts[2], 'q4', [1, 2.2], [1, 1.5, 2], style);
    cells.forEach(cell => {
      const [key, name] = cell.dataset.cell.split('-');
      cell.textContent = mine < SETS[name].o[0] ? '–' : read[name][key](mine).toFixed(2);
    });
    const start = Math.max(mine, TEST[0]), gain = name => signed(read[name].total(HIGH) - read[name].total(start));
    verdict.textContent = start < 3.6
      ? `Raise oxygen from ${start.toFixed(1)}% to 3.7% and the tests show ${gain('test')} points of heat loss. Data + mechanism expects ${gain('fused')}; data alone expects ${gain('data')}.`
      : 'At the end of the tested range the heat loss is lowest. Drag the line to the left to see what the models expect.';
    chart.setAttribute('aria-valuenow', mine.toFixed(2));
    chart.setAttribute('aria-valuetext', `${mine.toFixed(1)}% oxygen. ${verdict.textContent}`);
    buttons.forEach(button => button.setAttribute('aria-pressed', String(Math.abs(Number(button.dataset.oxygen) - mine) < .03)));
    furnace(performance.now(), style);
  }

  // A schematic furnace at the chosen setting: less oxygen gives a longer, duller flame and more unburned CO.
  const wall = [[.2, .16], [.2, .8], [.31, .93], [.45, .93], [.56, .8], [.56, .44], [.5, .37], [.56, .3], [.84, .3], [.84, .86], [.96, .86], [.96, .16]];
  function furnace(now, style) {
    const [c, w, h] = fit(oven), short = read.test.q3(mine) / .91, at = ([x, y]) => [x * w, (y + .04) * h];
    const outline = () => { c.beginPath(); wall.forEach((p, i) => i ? c.lineTo(...at(p)) : c.moveTo(...at(p))); c.closePath(); };
    c.save();
    outline();
    c.fillStyle = '#0b0e15';
    c.fill();
    c.clip();
    const wave = i => still.matches ? 0 : Math.sin(now / (190 + 37 * i) + i * 2);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const y = .76 - i * (.055 + .035 * short), size = (.2 - i * .018) * (1 + .07 * wave(i)) * w;
      const g = c.createRadialGradient((.38 + .012 * wave(i + 3)) * w, y * h, 0, .38 * w, y * h, size);
      const hot = [Math.round(255 - 60 * short), Math.round(190 - 115 * short), Math.round(90 - 60 * short)];
      g.addColorStop(0, `rgba(${hot},${.5 - .16 * short})`);
      g.addColorStop(1, 'rgba(120,20,10,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    c.globalCompositeOperation = 'source-over';
    // Unburned CO, carried up the furnace, across the top and down the rear pass
    const route = t => t < .55 ? [.38, .7 - t / .55 * .47] : t < .8 ? [.38 + (t - .55) / .25 * .52, .23] : [.9, .23 + (t - .8) / .2 * .62];
    const wanted = Math.round(4 + 80 * short);
    while (cloud.length < 90) cloud.push({t: Math.random(), x: Math.random() - .5, y: Math.random() - .5});
    c.fillStyle = 'rgba(205,212,222,.8)';
    cloud.slice(0, wanted).forEach(p => {
      if (!still.matches) p.t = (p.t + .0045) % 1;
      const [x, y] = route(p.t);
      c.beginPath();
      c.arc((x + p.x * (p.t < .55 ? .26 : .1)) * w, (y + p.y * .11) * h, 1.7, 0, 2 * Math.PI);
      c.fill();
    });
    c.restore();
    outline();
    c.strokeStyle = 'rgba(149,170,190,.7)';
    c.lineWidth = 1.6;
    c.stroke();
    c.fillStyle = 'rgba(149,170,190,.9)';
    [.62, .7, .78].forEach(y => { c.fillRect(.155 * w, y * h, .05 * w, 3); c.fillRect(.555 * w, y * h, .05 * w, 3); });
  }
  function tick(now) {
    queued = false;
    if (!visible || still.matches || !panel.offsetWidth) return;
    if (now - last > 32) { last = now; furnace(now, getComputedStyle(panel)); }
    run();
  }
  function run() { if (!queued && visible && !still.matches && panel.offsetWidth) { queued = true; requestAnimationFrame(tick); } }

  function set(o) { mine = Math.max(LOW, Math.min(HIGH, o)); draw(); }
  const from = event => {
    const area = chart.getBoundingClientRect(), [a, b] = view;
    return a + (event.clientX - area.left - EDGE.left) / (area.width - EDGE.left - EDGE.right) * (b - a);
  };
  let dragging = false;
  chart.addEventListener('pointerdown', event => {
    if (event.button) return;
    dragging = true;
    try { chart.setPointerCapture(event.pointerId); } catch (_) {}
    set(from(event));
  });
  chart.addEventListener('pointermove', event => { if (dragging) set(from(event)); });
  ['pointerup', 'pointercancel'].forEach(kind => chart.addEventListener(kind, () => { dragging = false; }));
  chart.addEventListener('keydown', event => {
    const step = {ArrowLeft: -.1, ArrowDown: -.1, ArrowRight: .1, ArrowUp: .1}[event.key];
    if (!step) return;
    event.preventDefault();
    set(mine + step);
  });

  const buttons = [...box.querySelectorAll('[data-oxygen]')];
  buttons.forEach(button => button.addEventListener('click', () => set(Number(button.dataset.oxygen))));
  // The panel is measured and drawn whenever it appears or changes size.
  new ResizeObserver(() => { draw(); run(); }).observe(panel);
  new MutationObserver(draw).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new IntersectionObserver(entries => { visible = entries[entries.length - 1].isIntersecting; run(); }).observe(panel);
})();

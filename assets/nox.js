// How the NOx prediction model works, steps 2 and 3 of the demo of 10.1016/j.engappai.2026.116095, following its method figure:
// cut the signals into patches and link similar ones, then let three experts score the links and keep the best.
// The signals are simulated, and plain similarity scores stand in for the trained layers of the model.
(() => {
  const box = document.getElementById('demos');
  if (!box) return;
  const graphPanel = document.getElementById('graph'), expertPanel = document.getElementById('experts');
  const [signals, net, matrix, ego, match, mix] = graphPanel.querySelectorAll('canvas');
  const [bars, filtered, plan, ...masks] = expertPanel.querySelectorAll('canvas');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const NAMES = ['Load', 'Oxygen', 'NOx'], INKS = ['--c1', '--c2', '--c3'], TYPES = ['Temporal', 'Spatial', 'Spatio-temporal'], TINTS = ['--t', '--s', '--st'];
  const CHANNELS = 3, PATCHES = 6, SAMPLES = 16, N = CHANNELS * PATCHES;
  const channel = i => Math.floor(i / PATCHES), slot = i => i % PATCHES;
  const type = (i, j) => channel(i) === channel(j) ? 0 : slot(i) === slot(j) ? 1 : 2;
  let links = 5, theta = .6, picked = 14, time = 40, playing = !still.matches, seen = false, queued = false, before = 0, hop = 0;

  // A boiler that follows the grid: load moves, oxygen answers with a delay, NOx follows both.
  const load = t => .5 + .3 * Math.tanh(2.2 * Math.sin(t * .07)) + .1 * Math.sin(t * .19 + 1);
  const oxygen = t => .52 - .62 * (load(t - 5) - .5) + .11 * Math.sin(t * .37) + .04 * Math.sin(t * .9);
  const nox = t => .5 + .7 * (oxygen(t - 5) - .5) + .28 * (load(t - 2) - .5) + .07 * Math.sin(t * .52 + .4) + .035 * Math.sin(t * 1.3);
  const SIGNALS = [load, oxygen, nox];

  let patches = [], alike = [], near = [], shares = [], keep = [];
  const glow = Array.from({length: N}, () => new Float32Array(N));
  function compute() {
    patches = Array.from({length: N}, (_, i) => {
      const values = Array.from({length: SAMPLES}, (_, s) => SIGNALS[channel(i)](time + slot(i) * SAMPLES + s));
      const mean = values.reduce((a, b) => a + b) / SAMPLES, spread = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / SAMPLES);
      const shape = values.map(v => (v - mean) / (spread + .03));
      const size = Math.hypot(...shape) || 1;
      return {values, shape, code: [...shape.map(v => v / size), (mean - .5) * 1.4]};
    });
    const length = patches.map(p => Math.hypot(...p.code));
    alike = patches.map((p, i) => patches.map((q, j) => i === j ? 1 : Math.max(0, p.code.reduce((sum, v, n) => sum + v * q.code[n], 0) / length[i] / length[j])));
    near = alike.map((row, i) => row.map((v, j) => [v, j]).filter(([v, j]) => j !== i && v > .02).sort((a, b) => b[0] - a[0]).slice(0, links).map(([v, j]) => ({j, v, type: type(i, j)})));
    // Router: one score for each kind of link, then the best are kept until together they reach theta.
    shares = near.map(list => {
      const raw = TYPES.map((_, k) => { const own = list.filter(e => e.type === k).map(e => e.v); return own.length ? Math.exp((own.reduce((a, b) => a + b) / own.length + .12 * own.length) / .32) : .6; });
      const all = raw.reduce((a, b) => a + b);
      return raw.map(v => v / all);
    });
    keep = shares.map(row => {
      const order = [0, 1, 2].sort((a, b) => row[b] - row[a]), kept = [];
      let sum = 0;
      for (const k of order) { kept.push(k); sum += row[k]; if (sum >= theta - 1e-9) break; }
      return kept;
    });
  }

  function fit(canvas) {
    const area = canvas.getBoundingClientRect(), scale = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(area.width * scale), height = Math.round(area.height * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const c = canvas.getContext('2d');
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, area.width, area.height);
    return [c, area.width, area.height];
  }
  const inker = panel => { const style = getComputedStyle(panel), ink = name => style.getPropertyValue(name).trim(); ink.font = style.fontFamily; return ink; };
  const write = (c, ink, text, x, y, colour, align = 'left', weight = 400, size = 11) => { c.font = `${weight} ${size}px ${ink.font}`; c.textAlign = align; c.fillStyle = ink(colour); c.fillText(text, x, y); };
  const disc = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fillStyle = fill; c.fill(); };
  const title = i => `${NAMES[channel(i)]} ${slot(i) + 1}`;

  // ------------------------------------------------ drawings shared by both steps
  // The chosen patch in the middle, its links sorted into three sectors. `on` says which kinds of link survive.
  const SECTOR = [[-Math.PI / 2 - 2.05, -Math.PI / 2 - .06], [-Math.PI / 2 + .06, -Math.PI / 2 + 2.05], [Math.PI / 2 - 1.02, Math.PI / 2 + 1.02]];
  function egoDraw(canvas, ink, on, now) {
    const [c, w, h] = fit(canvas), x = w / 2, y = h / 2, R = Math.min(w, h) / 2 - 3;
    TYPES.forEach((_, k) => {
      const active = on.includes(k);
      c.beginPath();
      c.moveTo(x, y);
      c.arc(x, y, R, SECTOR[k][0], SECTOR[k][1]);
      c.closePath();
      c.globalAlpha = active ? .2 : .07;
      c.fillStyle = ink(active ? TINTS[k] : '--muted');
      c.fill();
      c.globalAlpha = 1;
      const list = near[picked].filter(e => e.type === k), [from, to] = SECTOR[k];
      list.forEach((e, n) => {
        const angle = from + (to - from) * (n + 1) / (list.length + 1), far = R * (.6 + .24 * (1 - e.v)), px = x + far * Math.cos(angle), py = y + far * Math.sin(angle);
        c.setLineDash(active ? [] : [3, 4]);
        c.strokeStyle = ink(active ? TINTS[k] : '--muted');
        c.lineWidth = active ? 1.2 + 2.2 * e.v : 1;
        c.globalAlpha = active ? 1 : .55;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(px, py);
        c.stroke();
        c.setLineDash([]);
        if (active && !still.matches) { const t = (now / 1100 + n * .37 + k * .2) % 1; disc(c, px + (x - px) * t, py + (y - py) * t, 2.4, ink('--ink')); }
        c.globalAlpha = active ? 1 : .35;
        disc(c, px, py, Math.max(7, R * .115), ink(INKS[channel(e.j)]));
        write(c, ink, String(slot(e.j) + 1), px, py + 4, '--surface', 'center', 700);
        c.globalAlpha = 1;
      });
    });
    disc(c, x, y, Math.max(10, R * .17), ink(INKS[channel(picked)]));
    c.strokeStyle = ink('--pick');
    c.lineWidth = 2.4;
    c.stroke();
    write(c, ink, String(slot(picked) + 1), x, y + 4, '--surface', 'center', 700, 12);
  }

  // ------------------------------------------------ step 1
  const place = {net: [], signals: null, matrix: null};
  function graphDraw(now) {
    if (!graphPanel.offsetWidth) return;
    const ink = inker(graphPanel), linked = new Map(near[picked].map(e => [e.j, e]));
    {
      const [c, w, h] = fit(signals), left = 48, row = h / CHANNELS, wide = (w - left - 2) / PATCHES;
      place.signals = {left, row, wide};
      for (let i = 0; i < N; i++) {
        const x = left + slot(i) * wide, y = channel(i) * row + 3, high = row - 9, link = linked.get(i), colour = ink(INKS[channel(i)]);
        c.beginPath();
        c.roundRect(x + 1.5, y, wide - 3, high, 5);
        c.globalAlpha = i === picked ? .3 : link ? .2 : .07;
        c.fillStyle = colour;
        c.fill();
        c.globalAlpha = 1;
        if (i === picked || link) { c.strokeStyle = i === picked ? ink('--pick') : ink(TINTS[link.type]); c.lineWidth = i === picked ? 2.4 : 1.6; c.stroke(); }
        c.beginPath();
        for (let s = 0; s <= SAMPLES; s++) {
          const v = SIGNALS[channel(i)](time + slot(i) * SAMPLES + s), px = x + s / SAMPLES * wide, py = y + high - 3 - Math.max(0, Math.min(1, v)) * (high - 6);
          s ? c.lineTo(px, py) : c.moveTo(px, py);
        }
        c.strokeStyle = colour;
        c.lineWidth = 1.8;
        c.stroke();
      }
      NAMES.forEach((name, k) => write(c, ink, name, 0, k * row + row / 2, INKS[k], 'left', 600, 12));
    }
    {
      const [c, w, h] = fit(net), R = Math.min(w / 2, h / 2) - 4, centres = [[-.5, -.42], [.52, -.32], [-.05, .54]];
      place.net = Array.from({length: N}, (_, i) => {
        const [a, b] = centres[channel(i)], angle = slot(i) / PATCHES * 2 * Math.PI - Math.PI / 2;
        return [w / 2 + (a * 1.12 + .3 * Math.cos(angle)) * R, h / 2 + (b * 1.02 + .3 * Math.sin(angle)) * R];
      });
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const strong = glow[i][j];
        if (strong < .03 || i === picked) continue;
        c.globalAlpha = .2 * strong;
        c.strokeStyle = ink(TINTS[type(i, j)]);
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(...place.net[i]);
        c.lineTo(...place.net[j]);
        c.stroke();
      }
      const [x, y] = place.net[picked];
      for (let j = 0; j < N; j++) {
        const strong = glow[picked][j];
        if (strong < .03) continue;
        const [px, py] = place.net[j];
        c.globalAlpha = strong;
        c.strokeStyle = ink(TINTS[type(picked, j)]);
        c.lineWidth = 2.6;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(px, py);
        c.stroke();
        if (!still.matches) { const t = (now / 1000 + j * .31) % 1; disc(c, px + (x - px) * t, py + (y - py) * t, 2.6, ink('--ink')); }
      }
      c.globalAlpha = 1;
      place.net.forEach(([a, b], i) => {
        disc(c, a, b, i === picked ? 10 : 8, ink(INKS[channel(i)]));
        if (i === picked) { c.strokeStyle = ink('--pick'); c.lineWidth = 2.6; c.stroke(); }
        write(c, ink, String(slot(i) + 1), a, b + 4, '--surface', 'center', 700);
      });
    }
    {
      const [c, w, h] = fit(matrix), size = Math.min(w, h) - 8, cell = size / N, left = w - size, top = 0;
      place.matrix = {left, top, cell};
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const kept = glow[i][j];
        c.globalAlpha = i === j ? .25 : .05 + .22 * alike[i][j] + .73 * kept * alike[i][j];
        c.fillStyle = ink(i === j ? '--muted' : TINTS[type(i, j)]);
        c.fillRect(left + j * cell + .5, top + i * cell + .5, cell - 1, cell - 1);
      }
      c.globalAlpha = 1;
      c.strokeStyle = ink('--pick');
      c.lineWidth = 1.8;
      c.strokeRect(left, top + picked * cell, size, cell);
      for (let i = 0; i < N; i++) { c.fillStyle = ink(INKS[channel(i)]); c.fillRect(left - 6, top + i * cell + .5, 3.5, cell - 1); c.fillRect(left + i * cell + .5, top + size + 2.5, cell - 1, 3.5); }
    }
    egoDraw(ego, ink, [0, 1, 2], now);
    {
      // The chosen patch over its closest relative, both scaled to the same size
      const [c, w, h] = fit(match), best = near[picked][0], curve = (i, thick) => {
        c.beginPath();
        patches[i].shape.forEach((v, s) => { const x = 6 + s / (SAMPLES - 1) * (w - 12), y = h / 2 + 8 - v * (h / 2 - 20) / 2.3; s ? c.lineTo(x, y) : c.moveTo(x, y); });
        c.strokeStyle = ink(INKS[channel(i)]);
        c.lineWidth = thick;
        c.stroke();
      };
      if (best) {
        c.setLineDash([5, 4]);
        curve(best.j, 2.2);
        c.setLineDash([]);
        curve(picked, 2.6);
        write(c, ink, title(picked), 0, 11, INKS[channel(picked)], 'left', 600);
        write(c, ink, title(best.j), w, 11, INKS[channel(best.j)], 'right', 600);
        write(c, ink, `similarity ${best.v.toFixed(2)}`, w / 2, h - 3, '--muted', 'center');
      }
    }
    {
      const [c, w, h] = fit(mix), count = [0, 0, 0], row = h / 3;
      near.forEach(list => list.forEach(e => { count[e.type]++; }));
      const all = count.reduce((a, b) => a + b);
      count.forEach((v, k) => {
        write(c, ink, TYPES[k], 0, k * row + 13, TINTS[k], 'left', 600);
        write(c, ink, `${v}`, w, k * row + 13, '--ink', 'right', 600);
        c.fillStyle = ink('--line');
        c.fillRect(0, k * row + 19, w, 7);
        c.fillStyle = ink(TINTS[k]);
        c.fillRect(0, k * row + 19, w * v / all, 7);
      });
    }
    const kinds = [0, 1, 2].map(k => near[picked].filter(e => e.type === k).length);
    say(graphPanel, `${title(picked)} is linked to ${near[picked].length} slices: ${kinds[0]} of its own signal, ${kinds[1]} at the same moment, ${kinds[2]} elsewhere.`);
  }

  // ------------------------------------------------ step 2
  function expertDraw(now) {
    if (!expertPanel.offsetWidth) return;
    const ink = inker(expertPanel), share = shares[picked], kept = keep[picked];
    {
      // Scores, and below them the kept ones laid end to end until they pass the bar
      const [c, w, h] = fit(bars), track = 13, floor = h - track - 44, top = 18, wide = w / 3;
      share.forEach((v, k) => {
        const on = kept.includes(k), tall = v * (floor - top) / Math.max(.6, ...share), x = k * wide + wide * .2;
        c.globalAlpha = on ? 1 : .3;
        c.fillStyle = ink(on ? TINTS[k] : '--muted');
        c.beginPath();
        c.roundRect(x, floor - tall, wide * .6, tall, [5, 5, 0, 0]);
        c.fill();
        c.globalAlpha = 1;
        write(c, ink, v.toFixed(2), x + wide * .3, floor - tall - 6, on ? '--ink' : '--muted', 'center', 600, 12);
        write(c, ink, ['Temporal', 'Spatial', 'Both'][k], x + wide * .3, floor + 14, on ? TINTS[k] : '--muted', 'center', 600);
        if (!on) { c.strokeStyle = '#e2574c'; c.lineWidth = 2.4; const a = x + wide * .3, b = floor - Math.min(tall, 26) / 2; c.beginPath(); c.moveTo(a - 5, b - 5); c.lineTo(a + 5, b + 5); c.moveTo(a + 5, b - 5); c.lineTo(a - 5, b + 5); c.stroke(); }
      });
      const y = h - track - 14;
      c.fillStyle = ink('--line');
      c.fillRect(0, y, w, track);
      let x = 0;
      kept.forEach(k => { c.fillStyle = ink(TINTS[k]); c.fillRect(x, y, Math.max(0, share[k] * w - 1.5), track); x += share[k] * w; });
      c.fillStyle = ink('--pick');
      c.fillRect(theta * w - 1.5, y - 5, 3, track + 10);
      write(c, ink, `θ = ${theta.toFixed(2)}`, Math.max(22, Math.min(w - 22, theta * w)), h - 1, '--pick', 'center', 600);
    }
    egoDraw(filtered, ink, kept, now);
    let before = 0, after = 0;
    near.forEach((list, i) => list.forEach(e => { before++; if (keep[i].includes(e.type)) after++; }));
    {
      // Which experts every patch keeps
      const [c, w, h] = fit(plan), left = 48, row = (h - 22) / CHANNELS, wide = (w - left) / PATCHES;
      place.plan = {left, row, wide};
      for (let i = 0; i < N; i++) {
        const x = left + slot(i) * wide, y = channel(i) * row;
        c.beginPath();
        c.roundRect(x + 1.5, y + 2, wide - 3, row - 5, 5);
        c.globalAlpha = .1;
        c.fillStyle = ink(INKS[channel(i)]);
        c.fill();
        c.globalAlpha = 1;
        if (i === picked) { c.strokeStyle = ink('--pick'); c.lineWidth = 2.4; c.stroke(); }
        TYPES.forEach((_, k) => {
          const on = keep[i].includes(k), py = y + 2 + (row - 5) * (k + 1) / 4;
          c.globalAlpha = on ? 1 : .18;
          disc(c, x + wide / 2, py, on ? 4.6 : 2.6, ink(on ? TINTS[k] : '--muted'));
          c.globalAlpha = 1;
        });
      }
      NAMES.forEach((name, k) => write(c, ink, name, 0, k * row + row / 2 + 3, INKS[k], 'left', 600, 12));
      write(c, ink, `links kept ${Math.round(after / before * 100)}%`, w, h - 4, '--ink', 'right', 600, 12);
    }
    masks.forEach((canvas, k) => {
      // What this expert lets the chosen patch read
      const [c, w, h] = fit(canvas), row = h / CHANNELS, wide = w / PATCHES, on = kept.includes(k), read = new Set(near[picked].filter(e => e.type === k).map(e => e.j));
      canvas.closest('figure').classList.toggle('is-off', !on);
      for (let i = 0; i < N; i++) {
        const x = slot(i) * wide + 1.5, y = channel(i) * row + 2, fits = i !== picked && type(picked, i) === k;
        c.beginPath();
        c.roundRect(x, y, wide - 3, row - 4, 4);
        c.globalAlpha = i === picked ? .9 : read.has(i) ? (on ? .85 : .3) : fits ? .2 : .06;
        c.fillStyle = ink(i === picked || fits ? INKS[channel(i)] : '--muted');
        c.fill();
        c.globalAlpha = 1;
        if (i === picked) { c.strokeStyle = ink('--pick'); c.lineWidth = 2.4; c.stroke(); }
      }
    });
    const parts = kept.map(k => share[k].toFixed(2)), total = parts.reduce((sum, part) => sum + Number(part), 0); // of the rounded values, so that the line adds up
    say(expertPanel, `${title(picked)}: ${parts.join(' + ')}${parts.length > 1 ? ` = ${total.toFixed(2)}` : ''} passes ${theta.toFixed(2)}, so ${parts.length} of 3 experts ${parts.length > 1 ? 'stay' : 'stays'}.`);
    bars.setAttribute('aria-valuenow', theta.toFixed(2));
  }

  function say(panel, text) {
    const line = panel.querySelector('.boiler-verdict');
    line.textContent = text;
    line.setAttribute('aria-live', playing ? 'off' : 'polite');
  }
  const panels = [graphPanel, expertPanel], players = [...box.querySelectorAll('[data-for=graph] [data-auto],[data-for=experts] [data-auto]')];
  const linkButtons = [...box.querySelectorAll('[data-links]')], thetaButtons = [...box.querySelectorAll('[data-theta]')];
  function draw(step = 1) {
    compute();
    // Links fade in and out instead of jumping.
    for (let i = 0; i < N; i++) { const on = new Set(near[i].map(e => e.j)); for (let j = 0; j < N; j++) glow[i][j] += ((on.has(j) ? 1 : 0) - glow[i][j]) * Math.min(1, step * 5); }
    const now = performance.now();
    graphDraw(now);
    expertDraw(now);
    players.forEach(button => button.setAttribute('aria-pressed', String(playing)));
    linkButtons.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.links) === links)));
    thetaButtons.forEach(button => button.setAttribute('aria-pressed', String(Math.abs(Number(button.dataset.theta) - theta) < .005)));
  }
  const shown = () => panels.some(panel => panel.offsetWidth);
  function tick(now) {
    queued = false;
    if (!seen || still.matches || !shown()) return;
    if (now - before > 30) {
      const step = Math.min(.1, (now - before) / 1000);
      before = now;
      if (playing) {
        time += step * 5;
        hop += step;
        if (hop > 3.2) { hop = 0; picked = (picked + 7) % N; }
      }
      draw(step);
    }
    run();
  }
  function run() { if (!queued && seen && !still.matches && shown()) { queued = true; requestAnimationFrame(tick); } }
  // Choosing a slice holds the signals still, so that its links can be studied.
  function pick(i) { if (i < 0 || i >= N) return; picked = i; playing = false; draw(); run(); }

  const at = (canvas, event) => { const area = canvas.getBoundingClientRect(); return [event.clientX - area.left, event.clientY - area.top]; };
  const inGrid = (canvas, grid) => event => {
    const [x, y] = at(canvas, event), {left, row, wide} = place[grid], q = Math.floor((x - left) / wide), r = Math.floor(y / row);
    if (q >= 0 && q < PATCHES && r >= 0 && r < CHANNELS) pick(r * PATCHES + q);
  };
  signals.addEventListener('click', inGrid(signals, 'signals'));
  plan.addEventListener('click', inGrid(plan, 'plan'));
  net.addEventListener('click', event => {
    const [x, y] = at(net, event), far = place.net.map(([a, b]) => Math.hypot(a - x, b - y)), best = far.indexOf(Math.min(...far));
    if (far[best] < 20) pick(best);
  });
  matrix.addEventListener('click', event => { const y = at(matrix, event)[1]; pick(Math.floor((y - place.matrix.top) / place.matrix.cell)); });
  [signals, plan].forEach(canvas => canvas.addEventListener('keydown', event => {
    const by = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -PATCHES, ArrowDown: PATCHES}[event.key];
    if (!by) return;
    event.preventDefault();
    pick((picked + by + N) % N);
  }));
  const setTheta = value => { theta = Math.max(.34, Math.min(.95, value)); draw(); run(); };
  let pulling = false;
  bars.addEventListener('pointerdown', event => { if (event.button) return; pulling = true; try { bars.setPointerCapture(event.pointerId); } catch (_) {} setTheta(at(bars, event)[0] / bars.clientWidth); });
  bars.addEventListener('pointermove', event => { if (pulling) setTheta(at(bars, event)[0] / bars.clientWidth); });
  ['pointerup', 'pointercancel'].forEach(kind => bars.addEventListener(kind, () => { pulling = false; }));
  bars.addEventListener('keydown', event => { const by = {ArrowLeft: -.05, ArrowDown: -.05, ArrowRight: .05, ArrowUp: .05}[event.key]; if (by) { event.preventDefault(); setTheta(theta + by); } });
  linkButtons.forEach(button => button.addEventListener('click', () => { links = Number(button.dataset.links); draw(); run(); }));
  thetaButtons.forEach(button => button.addEventListener('click', () => setTheta(Number(button.dataset.theta))));
  players.forEach(button => button.addEventListener('click', () => { playing = !playing; draw(); run(); }));
  panels.forEach(panel => {
    new ResizeObserver(() => { if (panel.offsetWidth) { draw(); run(); } }).observe(panel);
    new IntersectionObserver(() => { seen = panels.some(item => { const r = item.getBoundingClientRect(); return item.offsetWidth && r.bottom > 0 && r.top < innerHeight; }); run(); }, {threshold: [0, .1]}).observe(panel);
  });
  new MutationObserver(() => draw()).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
})();

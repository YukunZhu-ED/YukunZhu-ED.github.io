// Step 1 of the EAAI 2026 demo: why a NOx model should not listen to every signal. Everything here is simulated and computed
// in the page: 118 signals (the number in 10.1016/j.engappai.2026.116095), three of which really drive NOx. A linear model
// is fitted at 400-500 MW, one link after the other, always the one that helps the training data most (forward selection by
// Gram-Schmidt), and then used at 580-660 MW. It shows the idea of filtering; it is not TFN and gives none of its numbers.
(() => {
  const box = document.getElementById('demos'), panel = document.getElementById('filter');
  if (!box || !panel) return;
  const [ring, chart, curve, cloud] = panel.querySelectorAll('canvas'), verdict = panel.querySelector('.boiler-verdict');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const T = 480, TRAINED = 300, JUDGED = 320, M = 118, DRIVERS = new Set([1, 2, 3]); // oxygen, over-fire air, coal
  // It opens with a question; the answer shows once the visitor has picked, or by itself after PATIENCE seconds.
  const PATIENCE = 9;
  let model = null, asking = true, keep = 3, playing = false, clock = 0, seen = false, queued = false, before = 0, line = null;

  function build() {
    let seed = 19;
    const u = () => (seed = seed * 16807 % 2147483647) / 2147483647, n = () => { const a = Math.sqrt(-2 * Math.log(u())); return a * Math.cos(2 * Math.PI * u()); };
    const step = (t, c, w) => .5 + .5 * Math.tanh((t - c) / w), time = [...Array(T).keys()];
    const wander = (a, s) => { let v = 0; return time.map(() => (v = a * v + s * n())); };
    const load = time.map(t => 450 + 36 * Math.sin(t * .045) + 14 * Math.sin(t * .113 + 1) + 205 * step(t, 325, 7) - 70 * step(t, 410, 6) + 55 * step(t, 445, 5));
    const l = load.map(v => (v - 450) / 40), w1 = wander(.95, .3), w2 = wander(.96, .25), w3 = wander(.93, .3);
    const oxygen = l.map((v, t) => -.45 * Math.min(v, 2.2) + w1[t]), air = l.map((v, t) => .35 * Math.min(v, 2.5) + w2[t]), coal = l.map((v, t) => .8 * v + w3[t]);
    const nox = time.map(t => 335 + 9 * oxygen[t] - 8 * air[t] + 7 * coal[t] + 3 * n());
    const X = [load.map(v => v / 40), oxygen, air, coal];
    // The other signals follow the load in their own bent way and wander on top of it.
    for (let i = 4; i < M; i++) {
      const a = u() * 2 - 1, b = 1 + 3 * u(), slow = .6 + .38 * u(), own = wander(slow, .55 * (.3 + .7 * u()));
      X.push(l.map((v, t) => a * b * Math.tanh(v / b) + own[t] + .05 * v));
    }
    const dot = (p, q) => { let sum = 0; for (let t = 0; t < TRAINED; t++) sum += p[t] * q[t]; return sum; };
    const A = X.map(row => { let m = 0, s = 0; for (let t = 0; t < TRAINED; t++) m += row[t] / TRAINED; for (let t = 0; t < TRAINED; t++) s += (row[t] - m) ** 2 / TRAINED; return Float64Array.from(row, v => (v - m) / Math.sqrt(s)); });
    let mean = 0;
    for (let t = 0; t < TRAINED; t++) mean += nox[t] / TRAINED;
    const rest = Float64Array.from(nox, v => v - mean), guess = new Float64Array(T).fill(mean), left = new Set(time.slice(0, M));
    const order = [], lines = [], known = [], unseen = [];
    const error = (from, to) => { let sum = 0; for (let t = from; t < to; t++) sum += Math.abs(rest[t]); return sum / (to - from); };
    while (left.size) {
      let best = -1, top = -1;
      left.forEach(i => { const size = Math.sqrt(dot(A[i], A[i])), gain = size > 1e-6 ? Math.abs(dot(A[i], rest)) / size : 0; if (gain > top) { top = gain; best = i; } });
      const size = Math.sqrt(dot(A[best], A[best])), q = A[best].map(v => v / size), c = dot(q, rest);
      for (let t = 0; t < T; t++) { guess[t] += c * q[t]; rest[t] -= c * q[t]; }
      left.delete(best);
      left.forEach(i => { const d = dot(q, A[i]); for (let t = 0; t < T; t++) A[i][t] -= d * q[t]; });
      order.push(best);
      lines.push(Float64Array.from(guess));
      known.push(error(0, TRAINED));
      unseen.push(error(JUDGED, T));
    }
    model = {load, nox, order, lines, known, unseen};
    line = Float64Array.from(lines[keep - 1]);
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
  const FROM = 150, LEFT = 34, EDGE = 30, // the chart leaves out the first training samples
     along = k => Math.log(k) / Math.log(M);
  function draw(now = performance.now(), ease = 1) {
    if (!panel.offsetWidth) return;
    if (!model) build();
    const style = getComputedStyle(panel), ink = name => style.getPropertyValue(name).trim(), {load, nox, order, lines, known, unseen} = model;
    const write = (c, text, x, y, colour, align = 'left', weight = 400) => { c.font = `${weight} 11px ${style.fontFamily}`; c.textAlign = align; c.fillStyle = ink(colour); c.fillText(text, x, y); };
    const goal = lines[keep - 1];
    for (let t = 0; t < T; t++) line[t] += (goal[t] - line[t]) * ease;
    {
      // All signals around NOx; the kept ones are linked to it
      const [c, w, h] = fit(ring), x = w / 2, y = h / 2, R = Math.min(w, h) / 2 - 6, kept = new Map(order.slice(0, asking ? 0 : keep).map((i, n) => [i, n]));
      for (let i = 0; i < M; i++) {
        const angle = (i * 47 % M) / M * 2 * Math.PI, far = R * (i % 2 ? 1 : .88), px = x + far * Math.cos(angle), py = y + far * Math.sin(angle), on = kept.has(i), real = DRIVERS.has(i);
        if (on) {
          c.globalAlpha = real ? 1 : Math.max(.3, .8 - keep / 200);
          c.strokeStyle = ink(real ? '--one' : '--two');
          c.lineWidth = real ? 2.8 : 1;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(px, py);
          c.stroke();
          if (!still.matches && (real || i % 3 === 0)) { const t = (now / 1300 + i * .29) % 1; c.beginPath(); c.arc(px + (x - px) * t, py + (y - py) * t, real ? 2.6 : 1.5, 0, 2 * Math.PI); c.fillStyle = ink(real ? '--ink' : '--two'); c.fill(); }
        }
        const wink = asking && !still.matches ? Math.max(0, Math.sin(now / 520 + i * 2.4)) : 0;
        c.globalAlpha = on ? 1 : .4 + .5 * wink;
        c.beginPath();
        c.arc(px, py, on && real ? 5 : on ? 3 : 2.2 + 1.3 * wink, 0, 2 * Math.PI);
        c.fillStyle = ink(on ? real ? '--one' : '--two' : '--muted');
        c.fill();
      }
      c.globalAlpha = 1;
      c.beginPath();
      c.arc(x, y, 18, 0, 2 * Math.PI);
      c.fillStyle = ink('--ink');
      c.fill();
      write(c, asking ? 'NOx?' : 'NOx', x, y + 4, '--surface', 'center', 700);
    }
    {
      const [c, w, h] = fit(chart), floor = h - 6, strip = Math.max(18, h * .13), top = strip + 22, x = t => LEFT + (t - FROM) / (T - 1 - FROM) * (w - LEFT - 4), y = v => Math.max(top, Math.min(floor, floor - (v - 300) / 95 * (floor - top)));
      c.fillStyle = ink('--two');
      c.globalAlpha = .1;
      c.fillRect(x(TRAINED), 0, w - 4 - x(TRAINED), h);
      c.globalAlpha = 1;
      [310, 340, 370].forEach(v => { c.fillStyle = ink('--line'); c.fillRect(LEFT, y(v), w - LEFT - 4, 1); write(c, String(v), LEFT - 6, y(v) + 4, '--muted', 'right'); });
      if (asking) {
        // Only what the model was trained on; the rest is the riddle.
        c.beginPath();
        for (let t = FROM; t < TRAINED; t++) t > FROM ? c.lineTo(x(t), y(nox[t])) : c.moveTo(x(t), y(nox[t]));
        c.strokeStyle = ink('--ink');
        c.lineWidth = 1.3;
        c.stroke();
        c.font = `700 ${Math.round((floor - top) * .62)}px ${style.fontFamily}`;
        c.textAlign = 'center';
        c.fillStyle = ink('--two');
        c.fillText('?', (x(TRAINED) + w - 4) / 2, (floor + top) / 2 + (floor - top) * .22);
      } else {
      // The gap between prediction and measurement is the error.
      c.beginPath();
      for (let t = FROM; t < T; t++) t > FROM ? c.lineTo(x(t), y(nox[t])) : c.moveTo(x(t), y(nox[t]));
      for (let t = T - 1; t >= FROM; t--) c.lineTo(x(t), y(line[t]));
      c.closePath();
      c.globalAlpha = .75;
      c.fillStyle = ink('--two');
      c.fill();
      c.globalAlpha = 1;
      const path = (list, colour, thick) => { c.beginPath(); for (let t = FROM; t < T; t++) t > FROM ? c.lineTo(x(t), y(list[t])) : c.moveTo(x(t), y(list[t])); c.strokeStyle = ink(colour); c.lineWidth = thick; c.lineJoin = 'round'; c.stroke(); };
      path(line, '--one', 2.2);
      path(nox, '--ink', 1.1);
      }
      c.beginPath();
      load.forEach((v, t) => { if (t < FROM) return; const py = 3 + (1 - (v - 395) / 270) * (strip - 4); t > FROM ? c.lineTo(x(t), py) : c.moveTo(x(t), py); });
      c.strokeStyle = ink('--leaf');
      c.lineWidth = 1.8;
      c.stroke();
      write(c, 'load', LEFT - 6, strip - 1, '--leaf', 'right', 600);
      write(c, 'Trained, 400–500 MW', LEFT + 4, strip + 14, '--muted', 'left', 600);
      write(c, w < 420 ? 'Unseen' : 'Unseen, about 640 MW', x(TRAINED) + 6, strip + 14, '--two', 'left', 600);
    }
    {
      const [c, w, h] = fit(curve), floor = h - 17, x = k => EDGE + along(k) * (w - EDGE - 8), y = v => Math.max(5, floor - v / 14 * (floor - 5));
      [0, 5, 10].forEach(v => { c.fillStyle = ink('--line'); c.fillRect(EDGE, y(v), w - EDGE - 8, 1); write(c, String(v), EDGE - 6, y(v) + 4, '--muted', 'right'); });
      [1, 3, 10, 30, 118].forEach(k => write(c, String(k), Math.min(w - 11, x(k)), h - 4, '--muted', 'center'));
      if (asking) write(c, 'Pick first', (w + EDGE) / 2, floor / 2 + 4, '--muted', 'center', 600);
      else {
      [[known, '--one'], [unseen, '--two']].forEach(([list, colour]) => {
        c.beginPath();
        list.forEach((v, n) => n ? c.lineTo(x(n + 1), y(v)) : c.moveTo(x(1), y(v)));
        c.strokeStyle = ink(colour);
        c.lineWidth = 2.2;
        c.stroke();
      });
      write(c, `↑ ${unseen[0].toFixed(0)}`, x(1) + 3, 24, '--two', 'left', 600); // the first values lie above the frame
      write(c, 'unseen loads', x(9), y(7.6), '--two', 'center', 600);
      write(c, 'training', x(9), y(.3) - 2, '--one', 'center', 600);
      c.fillStyle = ink('--pick');
      c.fillRect(x(keep) - 1, 0, 2, floor);
      [[known, '--one'], [unseen, '--two']].forEach(([list, colour]) => { c.beginPath(); c.arc(x(keep), y(list[keep - 1]), 4.6, 0, 2 * Math.PI); c.fillStyle = ink(colour); c.fill(); });
      }
    }
    {
      // Predicted against measured, unseen loads only
      const [c, w, h] = fit(cloud), side = Math.min(h - 4, w - 20), left = (w - side) / 2, x = v => left + (v - 285) / 115 * side, y = v => 2 + side - (v - 285) / 115 * side;
      c.strokeStyle = ink('--line');
      c.lineWidth = 1;
      c.strokeRect(left, 2, side, side);
      c.setLineDash([4, 3]);
      c.beginPath();
      c.moveTo(x(285), y(285));
      c.lineTo(x(400), y(400));
      c.strokeStyle = ink('--muted');
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = .65;
      for (let t = JUDGED; t < T && !asking; t++) {
        c.beginPath();
        c.arc(x(nox[t]), Math.max(4, Math.min(side, y(line[t]))), 2.4, 0, 2 * Math.PI);
        c.fillStyle = ink(Math.abs(line[t] - nox[t]) > 6 ? '--two' : '--one');
        c.fill();
      }
      c.globalAlpha = 1;
    }
    const a = known[keep - 1].toFixed(1), b = unseen[keep - 1].toFixed(1);
    const word = keep < 3 ? 'Too few, it misses real causes.' : keep === 3 ? 'Best pick: these three really drive NOx.' : keep < 40 ? 'Chance matches creep in.' : 'Best at home, lost elsewhere.';
    verdict.textContent = asking ? 'Your guess: 1, 3, 30 or all of them?' : `${keep === M ? 'All 118' : keep} ${keep === 1 ? 'signal' : 'signals'}: error ${a} in training, ${b} at the new load. ${word}`;
    row.classList.toggle('is-asking', asking);
    panel.classList.toggle('is-asking', asking);
    verdict.setAttribute('aria-live', playing ? 'off' : 'polite');
    curve.setAttribute('aria-valuenow', String(keep));
    curve.setAttribute('aria-valuetext', verdict.textContent);
    player.setAttribute('aria-pressed', String(playing));
    buttons.forEach(button => button.setAttribute('aria-pressed', String(!asking && Number(button.dataset.keep) === keep)));
  }

  // Auto: one link, two, three with a pause, then ever more up to all of them.
  const PACE = [[1, 1.6], [2, 1.4], [3, 3.2]], CLIMB = 5.5, END = 3, OPENING = PACE.reduce((sum, [, s]) => sum + s, 0);
  function scene(s) {
    for (const [k, hold] of PACE) { if (s < hold) return k; s -= hold; }
    return Math.min(M, Math.round(3 * (M / 3) ** Math.min(1, s / CLIMB)));
  }
  function tick(now) {
    queued = false;
    if (!seen || still.matches || !panel.offsetWidth) return;
    if (now - before > 30) {
      const passed = Math.min(1, (now - before) / 1000), step = Math.min(.1, passed);
      before = now;
      if (asking && (clock += passed) > PATIENCE) { answer(); playing = true; clock = 0; }
      if (playing) { clock = (clock + step) % (OPENING + CLIMB + END); keep = scene(clock); }
      draw(now, Math.min(1, step * 7));
    }
    run();
  }
  function run() { if (!queued && seen && !still.matches && panel.offsetWidth) { queued = true; requestAnimationFrame(tick); } }
  // The first answer grows out of a flat line.
  function answer() { if (asking) { asking = false; if (!still.matches) line.fill(340); } }
  function go(k) { answer(); playing = false; keep = Math.max(1, Math.min(M, Math.round(k))); draw(performance.now(), still.matches ? 1 : .3); run(); }
  const player = box.querySelector('[data-for=filter] [data-auto]'), buttons = [...box.querySelectorAll('[data-keep]')], row = player.closest('[data-for]');
  player.addEventListener('click', () => { answer(); playing = !playing; if (playing) clock = 0; draw(); run(); });
  buttons.forEach(button => button.addEventListener('click', () => go(Number(button.dataset.keep))));
  let pulling = false;
  const place = event => { const area = curve.getBoundingClientRect(); return M ** Math.max(0, Math.min(1, (event.clientX - area.left - EDGE) / (area.width - EDGE - 8))); };
  curve.addEventListener('pointerdown', event => { if (event.button) return; pulling = true; try { curve.setPointerCapture(event.pointerId); } catch (_) {} go(place(event)); });
  curve.addEventListener('pointermove', event => { if (pulling) go(place(event)); });
  ['pointerup', 'pointercancel'].forEach(kind => curve.addEventListener(kind, () => { pulling = false; }));
  curve.addEventListener('keydown', event => { const by = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10}[event.key]; if (by) { event.preventDefault(); go(keep + by); } });
  box.addEventListener('demo', event => { if (event.detail === 'filter') { if (playing || asking) clock = 0; draw(); run(); } });
  new ResizeObserver(() => { draw(); run(); }).observe(panel);
  new MutationObserver(() => draw()).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new IntersectionObserver(entries => { seen = entries[entries.length - 1].isIntersecting; run(); }).observe(panel);
})();

// Steps 2 and 3 of the laser demo, after 10.1109/TIM.2026.3764622.
// Step 2, "spectrum": one pixel of gas, simulated. The same noisy absorption spectra (two H2O lines, 51 samples each) are read
// in two ways: as two areas whose ratio gives the temperature, and by one fit to all 102 samples, as the paper does.
// The picture is scaled to the left peak, so that only the right one seems to change with the temperature.
// Step 3, "apu": the start of a Honeywell 131-9A auxiliary power unit. Curves traced from Fig. 8h-i every half second, with the
// two values given in the text (614 K at 12.04 s, 912 K at 14.04 s); temperature maps read back from the colours of Figs. 8a-g
// and 9b, d on a grid of 24 x 24. Between the published maps the picture is interpolated.
(() => {
  'use strict';
  const box = document.getElementById('demos'), still = matchMedia('(prefers-reduced-motion: reduce)');
  if (!box) return;
  // Sizes, colours and still layers are kept until the panel is resized or the theme changes; looking them up in every
  // frame would make the browser lay out the page each time.
  let sizes = new Map(), inks = new Map(), layers = new Map();
  const forget = () => { sizes = new Map(); inks = new Map(); layers = new Map(); };
  const SCALE = Math.min(2, devicePixelRatio || 1);
  function size(canvas) {
    if (!sizes.has(canvas)) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      canvas.width = Math.round(w * SCALE);
      canvas.height = Math.round(h * SCALE);
      sizes.set(canvas, [canvas.getContext('2d'), w, h]);
    }
    return sizes.get(canvas);
  }
  function fit(canvas) {
    const [c, w, h] = size(canvas);
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    c.clearRect(0, 0, w, h);
    return [c, w, h];
  }
  // A drawing that does not move: made once, then copied
  function layer(canvas, name, make) {
    const key = canvas, kept = layers.get(key) ?? layers.set(key, {}).get(key), [, w, h] = size(canvas);
    if (!kept[name]) {
      const own = document.createElement('canvas');
      own.width = Math.max(1, Math.round(w * SCALE));
      own.height = Math.max(1, Math.round(h * SCALE));
      const c = own.getContext('2d');
      c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      make(c, w, h);
      kept[name] = own;
    }
    return kept[name];
  }
  const inker = panel => {
    if (!inks.has(panel)) {
      const style = getComputedStyle(panel), known = {}, ink = name => known[name] ??= style.getPropertyValue(name).trim();
      ink.font = style.fontFamily;
      inks.set(panel, ink);
    }
    return inks.get(panel);
  };
  // Words change a few times a second at most
  const spoken = new Map();
  function speak(now, items, hurry) {
    if (!hurry && now - (spoken.get(items[0][0]) ?? -1e9) < 220) return;
    spoken.set(items[0][0], now);
    items.forEach(([element, text]) => { if (element.textContent !== text) element.textContent = text; });
  }
  const write = (c, ink, text, x, y, colour, align = 'left', weight = 400, size = 11) => { c.font = `${weight} ${size}px ${ink.font}`; c.textAlign = align; c.fillStyle = ink(colour); c.fillText(text, x, y); };
  const path = (c, points, colour, thick, dash = []) => { c.beginPath(); points.forEach(([x, y], n) => n ? c.lineTo(x, y) : c.moveTo(x, y)); c.setLineDash(dash); c.strokeStyle = colour; c.lineWidth = thick; c.lineJoin = 'round'; c.stroke(); c.setLineDash([]); };
  const disc = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fillStyle = fill; c.fill(); };
  // Runs `frame(now, step)` while the panel is on screen
  function live(panel, frame) {
    let seen = false, queued = false, before = 0;
    const tick = now => {
      queued = false;
      if (!seen || still.matches || !panel.offsetWidth) return;
      const step = Math.min(.1, (now - before) / 1000);
      before = now;
      frame(now, step);
      run();
    };
    const run = () => { if (!queued && seen && !still.matches && panel.offsetWidth) { queued = true; requestAnimationFrame(tick); } };
    const redraw = () => { if (panel.offsetWidth) frame(performance.now(), 0); run(); };
    new ResizeObserver(() => { forget(); redraw(); }).observe(panel);
    new MutationObserver(() => { forget(); redraw(); }).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
    new IntersectionObserver(entries => { seen = entries[entries.length - 1].isIntersecting; run(); }).observe(panel);
    return redraw;
  }

  const SCALE_STOPS = [[52, 20, 82], [142, 36, 92], [222, 82, 48], [250, 168, 52], [255, 244, 194]];

  // ------------------------------------------------ two areas or the whole spectrum
  const spectrum = document.getElementById('spectrum');
  if (spectrum) {
    const [scene, light, gauge, trail, bars] = spectrum.querySelectorAll('canvas'), verdict = spectrum.querySelector('.boiler-verdict'), big = spectrum.querySelector('.big-number');
    const LINES = [{nu: 7185.6, strength: .0197, energy: 1045, wide: .045}, {nu: 7444.37, strength: .0011, energy: 1790, wide: .035}]; // rounded
    const P = 51, OFF = Array.from({length: P}, (_, i) => -.3 + .6 * i / (P - 1)), WATER = .035 * 25, WHITE = .01, FLOW = [0, .01, .02];
    const strength = (line, t) => line.strength * (296 / t) ** 2.5 * Math.exp(-1.4388 * line.energy * (1 / t - 1 / 296));
    // Pseudo-Voigt profile at 1 atm: collisions and heat both widen the line
    const profile = (line, t) => {
      const l = 2 * line.wide * (296 / t) ** .6, g = 7.16e-7 * line.nu * Math.sqrt(t / 18);
      const f = (g ** 5 + 2.69269 * g ** 4 * l + 2.42843 * g ** 3 * l ** 2 + 4.47163 * g ** 2 * l ** 3 + .07842 * g * l ** 4 + l ** 5) ** .2, q = l / f, mix = 1.36603 * q - .47719 * q * q + .11116 * q ** 3;
      return OFF.map(x => mix * f / 2 / Math.PI / (x * x + f * f / 4) + (1 - mix) * Math.sqrt(4 * Math.LN2 / Math.PI) / f * Math.exp(-4 * Math.LN2 * x * x / (f * f)));
    };
    const spectra = t => LINES.flatMap(line => { const s = strength(line, t); return profile(line, t).map(v => v * s); });
    const TEMPS = Array.from({length: 241}, (_, i) => 300 + 5 * i), BOOK = TEMPS.map(spectra), SIZE = BOOK.map(row => row.reduce((sum, v) => sum + v * v, 0));
    const RATIO = TEMPS.map(t => strength(LINES[1], t) / strength(LINES[0], t));
    let seed = 11;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    function shoot(t, flow) {
      const clean = spectra(t).map(v => v * WATER), top = Math.max(...clean);
      const sway = LINES.map(() => [normal(), normal()].map(v => v * FLOW[flow] * top));
      const seen = clean.map((v, n) => { const [a, b] = sway[n < P ? 0 : 1], u = (n % P) / (P - 1) * Math.PI / 2; return v + a * Math.cos(u) + b * Math.sin(u) + normal() * WHITE * top; });
      const area = [0, 1].map(i => seen.slice(i * P, i * P + P).reduce((a, b) => a + b) * .6 / (P - 1)), ratio = area[1] / area[0];
      let k = 0;
      if (area[0] > 0 && ratio > RATIO[0]) { k = RATIO.findIndex(v => v >= ratio); if (k < 0) k = TEMPS.length - 1; }
      const two = k > 0 && RATIO[k] >= ratio ? TEMPS[k - 1] + 5 * (ratio - RATIO[k - 1]) / (RATIO[k] - RATIO[k - 1]) : TEMPS[k];
      let best = 0, top2 = -Infinity, scale = 0;
      BOOK.forEach((row, n) => { let dot = 0; for (let i = 0; i < row.length; i++) dot += row[i] * seen[i]; const gain = dot > 0 ? dot * dot / SIZE[n] : 0; if (gain > top2) { top2 = gain; best = n; scale = dot / SIZE[n]; } });
      return {t, seen, area, two, whole: TEMPS[best], line: BOOK[best].map(v => v * scale)};
    }
    // Typical error at 780 K, from 300 shots for every kind of flow
    const cache = [], errors = flow => cache[flow] ??= (() => {
      const kept = seed, sums = [0, 0];
      seed = 5;
      for (let n = 0; n < 300; n++) { const s = shoot(780, flow); sums[0] += (s.two - 780) ** 2; sums[1] += (s.whole - 780) ** 2; }
      seed = kept;
      return sums.map(v => Math.sqrt(v / 300));
    })();
    const KEEP = 60, BEAT = .55, LOW = 400, HIGH = 1100, history = [];
    let flow = 1, clock = 0, wait = 0, shot = null, last = null, gas = 780, playing = !still.matches;
    const next = () => { last = shot; shot = shoot(gas, flow); history.push(shot); if (history.length > KEEP) history.shift(); };
    const wander = () => { gas = 760 + 270 * Math.sin(clock * .5); };
    const player = box.querySelector('[data-for=spectrum] [data-auto]'), buttons = [...box.querySelectorAll('[data-flow]')];
    const show = {two: 780, whole: 780}, told = {since: 9, list: []}; // one reading for bars, figures and sentence, renewed about once a second
    function drawSpectrum(now, step) {
      while (history.length < KEEP) { if (playing) { clock += BEAT; wander(); } next(); }
      if (playing) { clock += step; wander(); }
      wait += step;
      if (wait > BEAT) { wait = 0; next(); }
      const ink = inker(spectrum), [e2, e1] = errors(flow), soft = v => v * v * (3 - 2 * v), mix = still.matches || !last ? 1 : soft(Math.min(1, wait / BEAT)), ease = step ? 1 - Math.exp(-step * 3.5) : 1;
      told.since += step;
      if (!step || told.since > .9) { told.since = 0; told.list = [gas, shot.two, shot.whole]; }
      show.two += (told.list[1] - show.two) * ease;
      show.whole += (told.list[2] - show.whole) * ease;
      const between = (a, b) => a + (b - a) * mix, from = last ?? shot;
      {
        // The two peaks: dots are the light, orange the areas, blue the fitted curve
        const [c, w, h] = fit(light), base = h - 22, half = (w - 26) / 2, unit = s => Math.max(...s.line.slice(0, P)), one = unit(shot), other = unit(from);
        [0, 1].forEach(i => {
          const left = i * (half + 26), x = n => left + n / (P - 1) * half, y = v => base - Math.max(-.09, Math.min(1.16, v)) * (base - 26) / 1.16;
          const at = (list, n) => y(between(from[list][i * P + n] / other, shot[list][i * P + n] / one)), dots = OFF.map((_, n) => [x(n), at('seen', n)]);
          c.beginPath();
          c.moveTo(left, base);
          dots.forEach(([a, b]) => c.lineTo(a, b));
          c.lineTo(left + half, base);
          c.closePath();
          c.globalAlpha = .38;
          c.fillStyle = ink('--two');
          c.fill();
          c.globalAlpha = 1;
          c.fillStyle = ink('--line');
          c.fillRect(left, base, half, 1);
          path(c, OFF.map((_, n) => [x(n), at('line', n)]), ink('--one'), 3);
          c.beginPath();
          dots.forEach(([a, b]) => { c.moveTo(a + 1.9, b); c.arc(a, b, 1.9, 0, 2 * Math.PI); });
          c.fillStyle = ink('--ink');
          c.fill();
          if (i) {
            // An arrow for what the heat does to the right peak
            const top = at('line', (P - 1) / 2), px = left + half * .7;
            path(c, [[left + half / 2 + 10, top], [px + 34, top]], ink('--pick'), 1.6, [4, 3]);
            path(c, [[px + 14, base], [px + 14, top + 2]], ink('--pick'), 2);
            path(c, [[px + 9, top + 9], [px + 14, top + 2], [px + 19, top + 9]], ink('--pick'), 2);
            write(c, ink, 'hotter ↑', px + 14, top - 8, '--pick', 'center', 700, 12);
          }
          write(c, ink, i ? 'right peak' : 'left peak', left + half / 2, h - 5, '--muted', 'center', 600);
        });
      }
      {
        // A burner with a laser shining through its flame; the bar below sets the heat.
        const [c, w, h] = fit(scene), box = h - 34, warm = (gas - LOW) / (HIGH - LOW), time = still.matches ? 900 : now, wind = FLOW[flow] * 50, mid = box * .56, foot = box - 12;
        c.save();
        c.beginPath();
        c.roundRect(0, 0, w, box, 12);
        c.fillStyle = '#0b0e15';
        c.fill();
        c.clip();
        const sway = wind * (Flame.noise(time / 240, 21) - .5) * 1.5, tall = box * (1.05 + .25 * warm);
        [-1, 0, 1].forEach(n => Flame.draw(c, w / 2 + n * w * .045, foot, {length: tall * (n ? .72 : 1), width: w * (.1 + .05 * warm) * (1 + wind * .5), angle: -Math.PI / 2 + sway + n * .05, heat: .5 + .5 * warm, seed: n + 41, now: time, count: 26}));
        // Light that meets the flame is partly swallowed.
        const beam = (from, to, alpha) => { path(c, [[from, mid], [to, mid]], `rgba(120,195,255,${alpha * .3})`, 7); path(c, [[from, mid], [to, mid]], `rgba(190,228,255,${alpha})`, 2.2); };
        beam(24, w * .42, .95);
        beam(w * .42, w * .58, .7);
        beam(w * .58, w - 22, .45);
        for (let n = 0; n < 9; n++) { const t = (time / 1500 + n / 9) % 1, px = 24 + t * (w - 46); if (t < .5 || n % 3) disc(c, px, mid, 2.1, '#fff'); }
        c.fillStyle = '#7fb8ea';
        c.beginPath();
        c.roundRect(6, mid - 9, 20, 18, 4);
        c.roundRect(w - 24, mid - 12, 18, 24, 4);
        c.fill();
        c.fillStyle = '#8d959e';
        c.fillRect(w / 2 - w * .1, foot, w * .2, 14);
        c.font = `600 11px ${ink.font}`;
        c.fillStyle = '#cfd6dd';
        c.textAlign = 'left';
        c.fillText('laser', 7, mid - 16);
        c.textAlign = 'right';
        c.fillText('detector', w - 6, mid - 18);
        c.restore();
        const y = h - 13, x = 11 + warm * (w - 22), scale = c.createLinearGradient(11, 0, w - 11, 0);
        SCALE_STOPS.forEach(([r, g, b], n) => scale.addColorStop(n / (SCALE_STOPS.length - 1), `rgb(${r},${g},${b})`));
        c.fillStyle = scale;
        c.beginPath();
        c.roundRect(4, y - 5, w - 8, 10, 5);
        c.fill();
        disc(c, x, y, 10, ink('--pick'));
        c.strokeStyle = ink('--ink');
        c.lineWidth = 2;
        c.stroke();
      }
      {
        // One scale for the gas and for what each method makes of it
        const [c, w, h] = fit(gauge), row = h / 3, x = t => 2 + (Math.max(LOW - 60, Math.min(HIGH + 60, t)) - LOW + 60) / (HIGH - LOW + 120) * (w - 4), thick = Math.min(16, row * .28);
        [[gas, '--pick', 'Real gas'], [show.two, '--two', 'Two-colour'], [show.whole, '--one', 'Multi-line']].forEach(([t, colour, name], n) => {
          const base = row * n + row * .44, typical = [0, e2, e1][n];
          write(c, ink, name, 0, base - 6, '--ink', 'left', 600, 13);
          write(c, ink, `${Math.round((n ? told.list[n] : gas) / 5) * 5} K`, w, base - 6, colour, 'right', 700, 16);
          c.beginPath();
          c.roundRect(0, base + 1, w, thick, thick / 2);
          c.fillStyle = ink('--line');
          c.fill();
          c.save();
          c.clip();
          c.fillStyle = ink(colour);
          c.fillRect(0, base + 1, x(t), thick);
          c.restore();
          if (!n) return;
          // How far this method usually strays, around the true temperature
          write(c, ink, `± ${Math.round(typical)} K`, w * .52, base - 6, '--muted', 'center', 600, 12);
          c.globalAlpha = .55;
          c.fillStyle = ink(colour);
          c.fillRect(x(gas - typical), base + thick + 5, x(gas + typical) - x(gas - typical), 3);
          c.globalAlpha = 1;
        });
        // The true temperature, marked on both readings
        [1, 2].forEach(n => { c.fillStyle = ink('--pick'); c.fillRect(x(gas) - 1.5, row * n + row * .44 - 2, 3, thick + 13); });
      }
      {
        const [c, w, h] = fit(trail), left = 34, slide = still.matches ? 0 : Math.max(0, 1 - wait / BEAT), x = n => left + (n + slide) / (KEEP - 1) * (w - left - 6), y = t => 5 + (1200 - Math.max(400, Math.min(1200, t))) / 800 * (h - 11);
        c.drawImage(layer(trail, 'grid', c => [500, 800, 1100].forEach(t => { c.fillStyle = ink('--line'); c.fillRect(left, y(t), w - left, 1); write(c, ink, String(t), left - 6, y(t) + 4, '--muted', 'right'); })), 0, 0, w, h);
        c.save();
        c.beginPath();
        c.rect(left, 0, w - left, h);
        c.clip();
        path(c, history.map((s, n) => [x(n), y(s.two)]), ink('--two'), 1.5);
        path(c, history.map((s, n) => [x(n), y(s.whole)]), ink('--one'), 2.4);
        path(c, history.map((s, n) => [x(n), y(s.t)]), ink('--pick'), 1.6, [5, 4]);
        c.restore();
      }
      {
        const [c, w, h] = fit(bars), wide = Math.min(54, w * .26), floor = h - 16, tall = floor - 20, most = Math.max(...FLOW.map((_, n) => errors(n)[0]));
        [[e2, '--two', 'Two-colour'], [e1, '--one', 'Multi-line']].forEach(([e, colour, name], n) => {
          const x = w * (n ? .72 : .28), high = Math.max(2, e / most * tall);
          c.fillStyle = ink(colour);
          c.beginPath();
          c.roundRect(x - wide / 2, floor - high, wide, high, [5, 5, 0, 0]);
          c.fill();
          write(c, ink, `${Math.round(e)} K`, x, floor - high - 6, '--ink', 'center', 700, 13);
          write(c, ink, name, x, h - 2, colour, 'center', 600);
        });
      }
      const round = v => Math.round(v / 5) * 5;
      speak(now, [[verdict, `The gas is at ${round(gas)} K. Two-colour says ${round(told.list[1])} K, multi-line says ${round(told.list[2])} K.`], [big, `${(e2 / e1).toFixed(1)}×`]], !step);
      if (!step) {
        player.setAttribute('aria-pressed', String(playing));
        buttons.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.flow) === flow)));
        scene.setAttribute('aria-valuenow', String(round(gas)));
      }
    }
    const redraw = live(spectrum, drawSpectrum);
    const heat = t => { playing = false; gas = Math.max(LOW, Math.min(HIGH, t)); if (still.matches) next(); redraw(); };
    buttons.forEach(button => button.addEventListener('click', () => { flow = Number(button.dataset.flow); next(); redraw(); }));
    player.addEventListener('click', () => { playing = !playing; redraw(); });
    let pulling = false;
    const point = event => { const area = scene.getBoundingClientRect(); return LOW + (event.clientX - area.left - 11) / (area.width - 22) * (HIGH - LOW); };
    scene.addEventListener('pointerdown', event => { if (event.button) return; pulling = true; try { scene.setPointerCapture(event.pointerId); } catch (_) {} heat(point(event)); });
    scene.addEventListener('pointermove', event => { if (pulling) heat(point(event)); });
    ['pointerup', 'pointercancel'].forEach(kind => scene.addEventListener(kind, () => { pulling = false; }));
    scene.addEventListener('keydown', event => { const by = {ArrowLeft: -20, ArrowDown: -20, ArrowRight: 20, ArrowUp: 20}[event.key]; if (by) { event.preventDefault(); heat(gas + by); } });
  }

  // ------------------------------------------------ the engine
  const apu = document.getElementById('apu');
  if (!apu) return;
  const LASER = [343, 343, 345, 340, 336, 336, 339, 339, 340, 337, 340, 336, 339, 336, 340, 335, 334, 341, 340, 339, 442, 546, 588, 601, 614, 817, 842, 857, 912, 889, 916, 917, 922, 920, 890, 890, 897, 873, 866, 886, 884, 881, 880, 872, 873, 879, 858, 856, 844, 829, 816, 812, 796, 778, 769, 761, 754, 748, 737, 722, 720, 714, 710, 710, 703, 708, 746, 772, 759, 748, 737, 723, 720, 730, 738, 746, 726, 746, 749, 753, 737, 730, 720, 724, 710, 722, 715, 702, 707, 688, 685, 681, 678, 671, 675, 659, 659, 648, 649, 640, 642, 630, 618, 621, 612, 604, 610, 594, 598, 594, 596, 602, 603, 593, 591, 590, 593, 593, 596, 598, 596, 597, 597, 597, 597, 597, 596, 598, 594, 589, 593, 592, 590, 590, 591, 591, 586, 584, 584, 584, 584, 580, 585, 593, 590, 595, 590, 585, 591, 575, 579, 581, 593, 588, 591, 585, 584, 584, 584, 581, 585, 586, 584, 590, 585, 583, 585, 583, 589, 595, 603, 599, 588, 594, 588, 585, 598, 596, 594, 584, 583, 591, 595, 595, 592, 587, 581, 578, 592, 589, 584, 586, 589, 592, 590, 585, 583, 584, 583, 581, 581, 586, 584, 589, 591, 585, 591, 608, 596, 587, 596, 599, 593, 586, 607, 593, 582, 585, 583, 588, 586, 578, 583, 582, 588, 591, 593, 583, 584, 591, 588, 577, 582, 580, 591, 597, 592, 585, 594, 586, 586, 591, 589, 590, 604, 581, 584, 583, 588, 598, 585, 592, 594, 583, 580, 578, 590, 588, 581, 588, 582, 579, 580, 584, 583, 591, 591, 595, 592, 592, 591, 606, 628, 668, 686, 696, 708, 716, 719, 732, 733, 746, 745, 752, 756, 753, 748, 753, 759, 760, 763, 763, 769, 761, 761, 765, 767, 772, 772, 769, 767, 764, 771, 755, 771, 773, 772, 764, 763, 768, 769, 777, 775, 765, 773, 776, 781, 767, 765, 762, 771, 768, 768, 760, 763, 763, 781, 763, 769, 771, 772, 768, 767, 764, 772, 782, 776, 780], TC = [295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 295, 296, 308, 313, 314, 319, 355, 358, 372, 412, 415, 425, 466, 468, 507, 518, 519, 528, 566, 569, 572, 609, 617, 618, 624, 660, 665, 667, 672, 701, 704, 707, 710, 713, 715, 722, 728, 729, 729, 729, 730, 730, 730, 729, 727, 727, 727, 728, 728, 729, 729, 731, 733, 734, 734, 734, 734, 734, 734, 735, 736, 736, 736, 736, 736, 736, 735, 732, 729, 728, 727, 726, 724, 723, 722, 713, 704, 701, 699, 696, 693, 681, 669, 667, 664, 661, 657, 647, 637, 637, 635, 624, 623, 622, 620, 619, 618, 614, 610, 609, 609, 608, 608, 607, 606, 605, 604, 604, 604, 604, 603, 603, 603, 602, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 601, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 602, 603, 603, 603, 603, 602, 602, 602, 602, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 603, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 604, 609, 615, 621, 626, 632, 636, 638, 642, 646, 673, 676, 680, 682, 686, 701, 716, 717, 720, 723, 725, 727, 736, 745, 745, 747, 748, 750, 751, 752, 756, 760, 761, 762, 763, 763, 764, 764, 767, 769, 769, 769, 769, 771, 772, 772, 773, 773, 773, 773, 774, 774, 775, 775, 775, 775, 775, 775, 776, 776, 776, 776, 776, 776, 777, 777, 777], SPEED = [0.3, 0.3, 0.3, 0.3, 0.7, 1, 1.3, 1.7, 2, 2.2, 2.5, 2.8, 2.9, 3.2, 3.5, 3.6, 3.9, 4.1, 4.4, 4.7, 4.8, 5.1, 5.4, 5.7, 6, 6.3, 6.6, 6.1, 7.3, 7.6, 7.9, 8.3, 8.6, 9, 9.3, 9.8, 10.2, 10.5, 10.9, 11.4, 11.8, 12.2, 12.8, 13.3, 13.7, 14.1, 14.6, 15, 15.6, 16, 16.5, 17, 17.5, 17.8, 18.3, 18.6, 18.9, 19.4, 19.7, 20, 20.2, 20.7, 21, 21.3, 21.6, 21.8, 22.4, 22.9, 23.3, 23.7, 24.2, 24.6, 25, 25.3, 25.8, 26.4, 26.8, 27.2, 28, 28.4, 28.8, 29.7, 30, 30.9, 31.5, 32.3, 33.1, 33.6, 34.7, 35.2, 36.1, 37.1, 38, 38.9, 39.8, 41.1, 41.9, 43, 43.8, 44.9, 45.7, 46.6, 47.5, 47.9, 48.1, 48.5, 48.6, 48.6, 48.8, 48.8, 48.8, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.9, 48.1, 48.6, 48.5, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3, 48.3]; // K, K, 1000 rpm; every 0.5 s
  const CODE = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', GRID = 24; // a letter is 300 K + 10 K times its place
  const MAPS = [
    '000036897422233344456666000258986432233344566666002589865433222344467668015888644332111234346678248A9644432210112323468968A98654432211122222468989886666432211222212457898766666544322222212456886555666666543222222457854344445666643222211357A33322223566643211101358B23320002356642210000359B43320000234542210000468A54321000223433221002567864322000112233222223567944322000000111223322457A33432100000000235533468A3344321000000024864456893344421121000136864466664444443333222356766664214444444555566666887642004444455666799767887420005445555689ACB878A9620000545666678BEEC99AB9610000',
    '0000018EIKLIE9547840000200348DHKNOOMKHEEDB82000007DGJMOQSTSRQONLIGC720004CIMPRTVWWWUTSRPMJF930127GMPSUWYYYYWWVUSPMG810249JOSUWYZaaaYXWVURNH70014DLQUWYZaaaaYXXWVTPJ90015HOSVXYZaaaaYYXXWUQMD4027LQUWYYZaaaaYYYYWUSOIB66AOSWYYZZZZaZYYYYXWTQLGCCDQUWYYZZYYYYYYYYYWURNJGFFRUWXYYYXXXXXXYYYWURNJHGEQTVWXXXWWWWWWXYXWUQMIGEDOSVWXXXWWWWWWXYYWURNIFEEMRUWXXXXYXXWWXYYWURNIEDEKPTVWXYYYYYXXYYYWURMGDEGHNRUWXYYYZYYXXXXWTQKDAEGDKOSUWWXYYYXWWWVURNG87ADAHMPRTVWXXXWWVUUROKD868AAFJMOQSUVWWUUTSROLHC97779DGHJMPRTUTSRRQOLIEA864469AACGJMPQQPNMKHFDA41100230004AFKMMLHD97664000002410002AGJKIC60002100002',
    '031007FLPRSQMJFDA73127696CDDFJOSWZaYWUSPKE722000EJLMPTXbfijigfebVND52000EMQSWaeimoponnmjdUI70000FPUYbfjnqsssssrpkbPA0000ISYcgknqsuuuuttspiWH4011LVcgkoprsuuuttttsndQE533NXejnqqssuuutsstuqiXL822QaimprsstuvvuttuvtndRD44UdkoqssuuvvutttuwvqhVJA6ZgmqsstuvwvutstuwwsjZNEAcinqstuvwwwusstuwwrkaQGCdjorsuuuvwwusstuwuqjaQGBcjortuuuvwvutstuwupiZPGCbiortuuuvvvuuttuutogXOJHZinqsttuuvvvuuttusmdTMMOUelorssuvwwwuuutsogVLGJNOahmprsuvwxwvuuurkZMB9FJKVdimoqsuwwvuttsoeSF77EIGPVaeiloqrrqppomgWLA56CFCIMPUaehjkkihhgcVME7448C5AA9GOUXaaaYWVTQJC742258440029FKPQQMGCA976303478FAA2437CIKJD5001563006AF',
    '000002CLTWXUNF71022000540015BIOUZcdcXSMF8652000008GLQXaehjllifaUMGEA30000ENTZfimoqrsqnjdWQKE50012ISZfkoruvwwvtpkeYRI40008PYekqtwyyyyyxurnhaP9000FTdintwyyyyyyyxwtoiXI302LXgmqvyyyyyyyyyyxtneQ925SbjotxyyyyyyyyyyyxskYJ9AXfmrvyyyyyyyyyyyyyvoeSIEbipuxyyyyxxyyyyyyyxriYPJckrvyyyyywxyyyyyyyxslcUPckrvyyyyywwxxyyyyyvqjbURbjqvyyyyyyxxxyyyyxunfXSRYhotxyyyyyyyyyyyywskaQLNTemrwyyyyyyyyyyyxuqhUHCGMZjouyyyyyyyyyyxvsmdO947FTelqwyyyyyyyywusoiXJ400BPZgmswyyyyywuspmicSG400ALTZflpsuuutrpmjeZUOE4008GMQVchkmnnmkheaUQNI900008BCGOUZceecaWRLGEC60000220005CLSUUSNH92022000002000000CKOOMF70000000000',
    '000005DLRUUTME400420000000349GLQUXYXTNGB8970000007EHMSWYbcdcbYUOJHE700002EMQVadfhhhhgfcXSOKC20006JSWbgikllllkjheZUPF3000BOXcgkmopooonmkiebVK5000HTbfimnopppoonlkifaQC002NWehkmoooooonmmlkieWJ74ARZgjlnnnnnnnmmmmmkibSIEIVbgjlmmmlkkkllmmmljeYRNOXchjlmmkjihijlmmmlkgcXUTYdhjkmlkigggiklmmlkhdaXVXdhjklljhffgiklmmlkgcYVTWcgjkllkihghikllmljfZTPOSagikmlkkjjjkkllmljcTKGJOXeikmmmmmmmllmllkhYMB9EJUcgjlmooooonmmlkieUF44ADQZehlnoppooonmljgaPB1169NVafkmooooooomjgcWMB4458LRWagjkmmmmmmkgbYTLD7667IMPUadghiijigeZVSPIA6454CEFKQUXacdcbYTOMLJB200027504AFMRVWUQKC66CB200000590003DLQQPI90003400000',
    '000006DMSVVSMF82022000460279DJOTYabZVRMHDBA500000AIMQVZcfhiigdYUPMID50004HQVZehkmopqolhdYUPIA2059NXcgknqsuvvtrokgbWNC448FTchlpsuxyyywvsqmhaRE426KWejmrtwyyyywvusokeUI503PYgkosuwxxxwvutsqnhYNA15UbimqtuvwvvvutssrpkdUJACYejnquuuutsssssssqnhZRKIbglorutssrrrrrsssrpkeYRNdinpsttssqqqqrrsssqmicWQdimpqssrqpoopqrssspmicVQaglnpqqqqoooopqrrqokeYQLWdjmoqqqqppopqqrrqoiaQIGSahloqrrrrrsrssssrngWKBDLVejmqrssstuttsssqlcRE68EQagkoqrsstuutssqnhYMA227LVbgloprsssssrqnjcTJ8105IRWbgjmoppqppolhcXQH8203ELPTZcgjkklkjhdZVQKD50004ACGOSXbdeecZVQMKHA3000000007DLSWXWSLE7465000000000001DMQSQKB3000000000',
    '000019HNSVWUOHA66763125704BDEJOTXZaZVQKGECB731240CKOQUYbefgfdaWSOKHC62044IRWYcgikllljieaWSOIB4259MWaeilopqqqomkheZUME646EQYeiloqssssqpnlieYQG624KTbgknqrstssqqonlidVK836PXeiloqsssssqqooomiaQE7AUbhlnpqrssrrqpppqpmgXNGHYejmopqqqpooooopqqnicUOMaejmoooonmllmmopqqokeZSPafjmooonlkijkmopqqokgbVRaejmooonkjiikmopqqokgbWSYejmooonmkjkkmopqqokfYSPVbhkmooommllmnopqqnibTMKQYgjmnooooonnnooqpmgXNGGMVdikmopqqqqooooookcSHBDGQZeilnpqrrqpoonnlgYNB58AMVaeimopqqpoomlkgbTK9228JSWafilmnnnmmkifcXQJA318HOSVZdgijjkihfcZWSNG7007EIKMQVZceeecaXTRQMG810049AAADIOTWXWSOIEEFD600001344238GNQRQKD5005400000',
    '0000014AFJLKHD8667620142001347BGKMNMKIECAA850120029CFIMOQRRQPOMKIFDB731008GKNRTUVVUUTSRQNKHEA6333ENRUWYYYYXWWVUTROKGA7656JRVYabbbaZYXWVUTQMHB875AMVYbccccbZYXWWVUSOJD976GPXacdddcbZYWWWVUTQMGA88KSYbdeedcaYXWWWVVUSOJDAAOUZbdedcbZXWVVVWVUTQLGDBQUZcdddcaXVVUVWWWVTQNJFCRVZbddcbYWVUUVWWXWURNKGCQUYbcccZXWUUUVWXXWURNJFCPTYabcaZYWVUVWXYYXURMHECMSXZabaZYXWWXYZZZXUQLGEDJQWYaaaZZYXYYZaaZXUQKGFFFMTWYZZZZZZZZaaaZXTOJGHHBIPUWYYYZZZZZZZYXUQLIHII7FMQTVWXYYYYYYXWUQMJHHII6EJMPSUVWXXXXWVTQMKIHHHH5DHIKNQSUVVVUTROLJHGFFFF08BACGJNQRSSROLIGFECAA99111038BGLOPPMJFEDDC963210383027CIMNNKGEDCCB84000',
    '0000003CMTVUNE4002100265002349GOVYaZVPHA6662000006DHLRWcghhgebXSMIHD40003FNTYdilooonmkhdYTPJ80014LVbglorstsrqomkgaUL80116PbhmpsuvwvusrpolgZO9110ATflprtuwwwvtsqpnkeTD100HXjorstuuvuutsrqomiZJ304PclqstttuuutssrqqokeRC69WfnqsttsssrrrrrrrqniYNGEahorstssrqppqqrssqokdVPKbiorsssrqonooqrstsplfZVQbhnqssrqpnmnoprstsplfZWSZgnqrsrqponooqrstsqleXSPVempqrrqqpppqrsstspkbQKKPbkoqrrrrrrrsssssspjWJGIHWhmoqqrssstttsssqnePDEH7PbimopqsstuttssrojYH8BF3KVchknprsstssrqpkeTGACE3IRWagkmoqqqqqpnkfYQHCCE3GMPSYeilmnnnmlidYTNEAAB0499DKSYdghhgeaTOMKE52340000007JSYaZWPG85984000000000009LSUUNC3004410000'
  ].map(text => Float32Array.from(text, letter => 300 + 10 * CODE.indexOf(letter)));
  const KEYS = [[0, 0], [10, 0], [12.04, 1], [14.04, 2], [22.3, 3], [33, 4], [33.42, 5], [36.92, 6], [52.5, 7], [131.9, 7], [144, 8], [168.5, 8]]; // time, map
  const [map, chart, engine, ready, full, late] = apu.querySelectorAll('canvas'), line = apu.querySelector('.boiler-verdict'), END = 168;
  const STOPS = [[9, 13, 20], [52, 20, 82], [142, 36, 92], [222, 82, 48], [250, 168, 52], [255, 244, 194]];
  const SHADES = Array.from({length: 256}, (_, i) => { const at = i / 255.01 * (STOPS.length - 1), k = Math.floor(at); return STOPS[k].map((v, n) => Math.round(v + (STOPS[k + 1][n] - v) * (at - k))); });
  const WORDS = Uint32Array.from(SHADES, ([r, g, b]) => (255 << 24 | b << 16 | g << 8 | r) >>> 0), shade = t => Math.max(0, Math.min(255, Math.round((t - 300) / 600 * 255))), colour = t => SHADES[shade(t)];
  const small = document.createElement('canvas'), pen = small.getContext('2d');
  small.width = small.height = GRID;
  const pixels = pen.createImageData(GRID, GRID), cells = new Uint32Array(pixels.data.buffer);
  const read = (list, t) => { const at = Math.max(0, Math.min(list.length - 1.001, t * 2)), k = Math.floor(at); return list[k] + (list[k + 1] - list[k]) * (at - k); };
  const stage = t => t < 14.1 ? 'Ignition' : t < 52.5 ? 'Acceleration' : t < 132 ? 'Ready to load' : 'Full load';
  function picture(canvas, ink, field, probe) {
    const [c, w, h] = fit(canvas), side = Math.min(w, h), left = (w - side) / 2, top = (h - side) / 2;
    for (let p = 0; p < cells.length; p++) cells[p] = WORDS[shade(field[p])];
    pen.putImageData(pixels, 0, 0);
    c.save();
    c.beginPath();
    c.roundRect(left, top, side, side, 12);
    c.clip();
    c.imageSmoothingQuality = 'high';
    c.drawImage(small, left, top, side, side);
    if (probe !== undefined) {
      // The laser beams, and the thermocouple in the colour of what it reads
      c.drawImage(layer(canvas, 'beams', c => {
        c.strokeStyle = 'rgba(150,208,255,.16)';
        c.beginPath();
        for (let view = 0; view < 4; view++) for (let n = -7; n <= 7; n++) {
          const a = view * Math.PI / 4, s = n / 7 * side * .47, x = left + side / 2 - s * Math.sin(a), y = top + side / 2 + s * Math.cos(a);
          c.moveTo(x - side * Math.cos(a), y - side * Math.sin(a));
          c.lineTo(x + side * Math.cos(a), y + side * Math.sin(a));
        }
        c.stroke();
      }), 0, 0, w, h);
      const x = left + side * .46, y = top + side * .51;
      disc(c, x, y, Math.max(9, side * .07), `rgb(${colour(probe).join()})`);
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      c.stroke();
    }
    c.restore();
  }
  let at = 14, playing = !still.matches, clock = 0, spin = 0, calm = null;
  // The start is played slowly, slowest where the thermocouple is furthest behind, but it never stands still.
  const TOUR = [[0, 6], [1.2, 10], [3.6, 14], [6.4, 17], [10, 33], [13, 54], [15, 132], [18, 150], [19.5, END]];
  // The first minute takes most of the time axis, since everything happens there.
  const MINUTE = .66, share = t => t < 60 ? t / 60 * MINUTE : MINUTE + (t - 60) / (END - 60) * (1 - MINUTE), moment = u => u < MINUTE ? u / MINUTE * 60 : 60 + (u - MINUTE) / (1 - MINUTE) * (END - 60);
  const RETURN = 2.2; // s
  const tour = s => { const k = Math.max(1, TOUR.findIndex(([when]) => when >= s)), [a, from] = TOUR[k - 1], [b, to] = TOUR[k]; return from + (to - from) * (s - a) / (b - a); };
  const player = box.querySelector('[data-for=apu] [data-auto]'), jumps = [...box.querySelectorAll('[data-second]')];
  const blend = new Float32Array(GRID * GRID), LEFT = 34;
  function drawEngine(now, step) {
    // At the end the picture blends back to the cold engine instead of jumping there.
    let back = 0;
    if (playing) {
      const all = TOUR[TOUR.length - 1][0];
      clock = (clock + step) % (all + RETURN);
      at = tour(Math.min(clock, all));
      if (clock > all) { const u = (clock - all) / RETURN; back = u * u * (3 - 2 * u); }
    }
    const first = TOUR[0][1], homing = list => { const v = read(list, at); return v + (read(list, first) - v) * back; };
    const ink = inker(apu), laser = homing(LASER), tc = homing(TC), speed = homing(SPEED);
    spin += step * speed * .045;
    const k = Math.max(1, KEYS.findIndex(([t]) => t >= at)), [a, m] = KEYS[k - 1], [b, n] = KEYS[k], f = (at - a) / (b - a);
    for (let p = 0; p < blend.length; p++) { const t = MAPS[m][p] + (MAPS[n][p] - MAPS[m][p]) * f; blend[p] = t + (MAPS[0][p] - t) * back; }
    picture(map, ink, blend, tc);
    {
      // Both curves are drawn once; the moving part only uncovers them.
      const [c, w, h] = fit(chart), floor = h - 18, top = 18, x = t => LEFT + share(t) * (w - LEFT - 6), y = v => floor - (v - 270) / 670 * (floor - top), all = list => list.map((v, i) => [x(i / 2), y(v)]);
      const under = layer(chart, 'under', c => {
        [300, 500, 700, 900].forEach(v => { c.fillStyle = ink('--line'); c.fillRect(LEFT, y(v), w - LEFT - 6, 1); write(c, ink, String(v), LEFT - 6, y(v) + 4, '--muted', 'right'); });
        [[0, 14.1, 'Ignition'], [14.1, 52.5, 'Acceleration'], [52.5, 132, 'Ready to load'], [132, END, 'Full load']].forEach(([from, to, name]) => {
          if (from) path(c, [[x(from), top - 4], [x(from), floor]], ink('--line'), 1, [3, 4]);
          write(c, ink, name, x(from) + (x(to) - x(from)) / 2, 10, '--muted', 'center', 600);
        });
        [0, 20, 40, 60, 100, 150].forEach(t => write(c, ink, t ? String(t) : '0 s', Math.max(LEFT + 6, x(t)), h - 4, '--muted', 'center'));
        c.globalAlpha = .35;
        path(c, all(LASER), ink('--muted'), 1);
      });
      const over = layer(chart, 'over', c => {
        c.beginPath();
        LASER.forEach((v, i) => i ? c.lineTo(x(i / 2), y(v)) : c.moveTo(x(0), y(v)));
        for (let i = LASER.length - 1; i >= 0; i--) c.lineTo(x(i / 2), y(Math.min(LASER[i], TC[i])));
        c.closePath();
        c.globalAlpha = .3;
        c.fillStyle = ink('--pick');
        c.fill();
        c.globalAlpha = 1;
        path(c, all(LASER), ink('--one'), 2.2);
        path(c, all(TC), ink('--two'), 2.2, [6, 4]);
      });
      c.drawImage(under, 0, 0, w, h);
      c.save();
      c.beginPath();
      const here = x(at) + (x(first) - x(at)) * back;
      c.rect(0, 0, x(at), h);
      c.clip();
      c.globalAlpha = 1 - back;
      c.drawImage(over, 0, 0, w, h);
      if (back) {
        // The part that will be there again at the start stays.
        c.beginPath();
        c.rect(0, 0, x(first), h);
        c.clip();
        c.clearRect(0, 0, x(first), h);
        c.globalAlpha = 1;
        c.drawImage(under, 0, 0, w, h);
        c.drawImage(over, 0, 0, w, h);
      }
      c.restore();
      c.fillStyle = ink('--pick');
      c.fillRect(here - 1, top - 4, 2, floor - top + 4);
      disc(c, here, y(laser), 5, ink('--one'));
      disc(c, here, y(tc), 5, ink('--two'));
    }
    {
      // Side view of the engine: air in, two flames, turbine, guide tube, and the laser frame around the plume
      const [c, w, h] = fit(engine), x = u => u * w, y = v => h / 2 + (v - .5) * Math.min(h, w * .95), hot = colour(laser), burning = Math.max(0, Math.min(1, (laser - 340) / 420));
      const shape = (points, fill) => { c.beginPath(); points.forEach(([u, v], n) => n ? c.lineTo(x(u), y(v)) : c.moveTo(x(u), y(v))); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } c.strokeStyle = ink('--muted'); c.lineWidth = 1.4; c.stroke(); };
      const heat = alpha => `rgba(${hot.join()},${alpha})`, glow = c.createLinearGradient(x(.78), 0, x(1), 0);
      glow.addColorStop(0, heat(.75 * burning));
      glow.addColorStop(1, heat(.05));
      c.fillStyle = glow;
      c.fillRect(x(.78), y(.36), x(.22), y(.68) - y(.36));
      shape([[.02, .28], [.2, .38], [.2, .66], [.02, .76]], 'rgba(120,175,230,.28)');
      shape([[.2, .26], [.42, .26], [.5, .37], [.5, .67], [.42, .78], [.2, .78]], '#0b0e15');
      shape([[.5, .37], [.58, .36], [.58, .68], [.5, .67]], heat(.55 * burning));
      shape([[.58, .36], [.78, .36], [.78, .68], [.58, .68]], heat(.3 * burning));
      // Two flames of the ring of burners; they light at 10 s.
      c.save();
      c.beginPath();
      [[.2, .26], [.42, .26], [.5, .37], [.5, .67], [.42, .78], [.2, .78]].forEach(([u, v], n) => n ? c.lineTo(x(u), y(v)) : c.moveTo(x(u), y(v)));
      c.clip();
      [.355, .685].forEach((v, n) => Flame.draw(c, x(.215), y(v), {length: x(.25), width: x(.1), heat: burning, seed: n * 5 + 1, now: still.matches ? 900 : now, count: 40}));
      c.restore();
      path(c, [[x(.03), y(.52)], [x(.58), y(.52)]], '#8d959e', 2.4);
      // Blades seem to turn with the speed of the shaft.
      [.05, .1, .15, .53, .56].forEach((u, n) => { const reach = (u < .2 ? .2 - u * .4 : .13) * (.86 + .14 * Math.sin(spin + n * 1.7)); path(c, [[x(u), y(.52 - reach)], [x(u), y(.52 + reach)]], ink('--ink'), 2); });
      const flow = Math.min(1, speed / 48);
      for (let n = 0; n < 16; n++) {
        const t = ((still.matches ? 0 : now / 2600) + n * .618) % 1, v = .4 + .24 * ((n * .37) % 1);
        c.globalAlpha = .25 + .65 * flow;
        disc(c, x(.58 + .42 * t), y(v), 1.6, `rgb(${hot.join()})`);
      }
      c.globalAlpha = 1;
      c.strokeStyle = ink('--one');
      c.lineWidth = 2.2;
      c.strokeRect(x(.845), y(.16), x(.05), y(.88) - y(.16));
      for (let n = 0; n < 5; n++) path(c, [[x(.852 + n * .009), y(.17)], [x(.852 + n * .009), y(.87)]], `rgba(120,190,255,${.5 + .12 * Math.sin(now / 500 + n)})`, 1);
      write(c, ink, 'air', x(.02), y(.28) - 6, '--muted');
      write(c, ink, 'fuel burns', x(.31), y(.26) - 6, '--muted', 'center');
      write(c, ink, 'lasers', x(.87), y(.16) - 6, '--one', 'center', 600);
      write(c, ink, `${Math.round(speed)},000 rpm`, x(.3), y(.78) + 15, '--ink', 'center', 600);
    }
    if (calm !== layers) { calm = layers; picture(ready, ink, MAPS[7]); picture(full, ink, MAPS[8]); } // these two stand still
    {
      // How far the thermocouple is behind
      const [c, w, h] = fit(late), left = 30, floor = h - 16, x = t => left + t / 60 * (w - left - 4), y = v => floor - v / 600 * (floor - 6);
      c.drawImage(layer(late, 'gap', c => {
        const gap = LASER.slice(0, 121).map((v, i) => Math.max(0, v - TC[i]));
        [0, 250, 500].forEach(v => { c.fillStyle = ink('--line'); c.fillRect(left, y(v), w - left, 1); write(c, ink, String(v), left - 5, y(v) + 4, '--muted', 'right'); });
        c.beginPath();
        c.moveTo(x(0), floor);
        gap.forEach((v, i) => c.lineTo(x(i / 2), y(v)));
        c.lineTo(x(60), floor);
        c.globalAlpha = .4;
        c.fillStyle = ink('--pick');
        c.fill();
        c.globalAlpha = 1;
        path(c, gap.map((v, i) => [x(i / 2), y(v)]), ink('--pick'), 1.8);
        [0, 30, 60].forEach(t => write(c, ink, `${t} s`, Math.min(w - 12, Math.max(left + 6, x(t))), h - 3, '--muted', 'center'));
      }), 0, 0, w, h);
      if (at <= 60) disc(c, x(at), y(Math.max(0, laser - tc)), 4.6, ink('--ink'));
    }
    const behind = Math.round((laser - tc) / 10) * 10, near = Math.abs(behind) < 40;
    const words = back ? 'Back to the cold engine.' : `${stage(at)}, ${at.toFixed(0)} s: laser ${Math.round(laser)} K, thermocouple ${Math.round(tc)} K. ${at < 10 ? 'The fuel is not lit yet.' : near ? 'Now they agree.' : behind > 0 ? `The probe is ${behind} K behind.` : `The probe is still ${-behind} K too hot.`}`;
    speak(now, [[line, words]], !step);
    if (step) return;
    line.setAttribute('aria-live', playing ? 'off' : 'polite');
    chart.setAttribute('aria-valuenow', at.toFixed(0));
    chart.setAttribute('aria-valuetext', words);
    player.setAttribute('aria-pressed', String(playing));
    jumps.forEach(button => button.setAttribute('aria-pressed', String(!playing && Math.abs(Number(button.dataset.second) - at) < .3)));
  }
  const redraw = live(apu, drawEngine);
  const go = t => { playing = false; at = Math.max(0, Math.min(END, t)); redraw(); };
  player.addEventListener('click', () => { playing = !playing; if (playing) clock = 0; redraw(); });
  jumps.forEach(button => button.addEventListener('click', () => go(Number(button.dataset.second))));
  let pulling = false;
  const place = event => { const area = chart.getBoundingClientRect(); return moment(Math.max(0, Math.min(1, (event.clientX - area.left - LEFT) / (area.width - LEFT - 6)))); };
  chart.addEventListener('pointerdown', event => { if (event.button) return; pulling = true; try { chart.setPointerCapture(event.pointerId); } catch (_) {} go(place(event)); });
  chart.addEventListener('pointermove', event => { if (pulling) go(place(event)); });
  ['pointerup', 'pointercancel'].forEach(kind => chart.addEventListener(kind, () => { pulling = false; }));
  chart.addEventListener('keydown', event => { const by = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[event.key]; if (by) { event.preventDefault(); go(at + by); } });
  box.addEventListener('demo', event => { if (event.detail === 'apu') { if (playing) clock = 0; redraw(); } });
})();

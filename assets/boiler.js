// The demo box: chooses between the demos, and runs the two boiler ones.
// Boiler: the values are those reported in Figs. 14 and 15 and Table 4 of 10.1016/j.energy.2024.130432
// (660 MW boiler; q3 and q4 of the tests are read off Fig. 14b). Only the lines between them are interpolated.
(() => {
  const box = document.getElementById('demos');
  if (!box) return;
  const tabs = [...box.querySelectorAll('[data-demo]')];
  // The boiler demo has two parts, each a screen of its own.
  const views = [...box.querySelectorAll('[data-view]')], names = ['tomography', 'boiler', 'staging'];
  let part = 'boiler';
  const starters = {};
  function show(name) {
    if (name !== 'tomography') part = name;
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String((tab.dataset.demo === 'tomography') === (name === 'tomography'))));
    views.forEach(view => view.setAttribute('aria-pressed', String(view.dataset.view === name)));
    names.forEach(item => { document.getElementById(item).hidden = item !== name; });
    box.querySelectorAll('[data-for]').forEach(row => { row.hidden = !row.dataset.for.split(' ').includes(name); });
  }
  const go = name => { show(name); starters[name]?.(); };
  tabs.forEach(tab => tab.addEventListener('click', () => go(tab.dataset.demo === 'tomography' ? 'tomography' : part)));
  views.forEach(view => view.addEventListener('click', () => go(view.dataset.view)));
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
  // Until the visitor takes over, the oxygen sweeps up and down by itself; each sweep starts with a race of the two optimizers.
  const PERIOD = 14, RACE = 3200, GROW = 1100;
  let mine = 2.1, visible = false, queued = false, last = 0, auto = !still.matches, clock = 0, born = null, raced = null;
  const ease = t => t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2;
  const share = (since, length) => since === null || still.matches ? 1 : Math.max(0, Math.min(1, (performance.now() - since) / length));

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
        const o = start + (HIGH - start) * share(born, GROW) * i / 120;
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
      const drawn = set.o[0] + (HIGH - set.o[0]) * share(born, GROW) + .001;
      set.o.forEach((o, i) => { if (o <= drawn) p.dot(o, set[key][i], colour, main ? 3.4 : 2.6); });
      if (!main && drawn > HIGH && mine >= set.o[0]) p.dot(mine, read[name][key](mine), colour, 4.4);
    }
    if (!main || share(born, GROW) < 1) return;
    ['data', 'fused', 'test'].forEach(name => {
      if (mine < SETS[name].o[0]) return;
      p.dot(mine, read[name][key](mine), ink(LOOK[name]), 6);
      p.dot(mine, read[name][key](mine), ink('--surface'), 2.6);
    });
    // The race: both optimizers search upwards from 2% and stop where the paper's optimizer stopped.
    const floor = p.h - EDGE.bottom, reach = 2 + 1.96 * ease(share(raced, RACE));
    PICKS.forEach(([name, goal]) => {
      const o = Math.min(goal, reach), there = o >= goal - .001, colour = ink(LOOK[name]);
      p.c.fillStyle = colour;
      p.c.globalAlpha = .3;
      p.c.fillRect(p.x(2), floor - 2, p.x(o) - p.x(2), 2);
      p.c.globalAlpha = 1;
      p.c.beginPath();
      p.c.moveTo(p.x(o), floor - 12);
      p.c.lineTo(p.x(o) - 6.5, floor);
      p.c.lineTo(p.x(o) + 6.5, floor);
      p.c.fill();
      if (!there) return;
      p.c.font = `600 11px ${style.fontFamily}`;
      p.c.textAlign = name === 'fused' ? 'right' : 'center';
      p.c.fillText(`${name === 'data' ? 'stops at' : 'goes to'} ${goal}`, name === 'fused' ? p.x(o) + 8 : p.x(o), floor - 17);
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
      const [key, name] = cell.dataset.cell.split('-'), known = mine >= SETS[name].o[0], value = read[name][key](mine);
      cell.textContent = known ? value.toFixed(2) : '–';
      cell.style.setProperty('--w', known ? value / {q2: 5.2, q3: 1, q4: 2.2, total: 7.3}[key] : 0);
    });
    const start = Math.max(mine, TEST[0]), gain = name => signed(read[name].total(HIGH) - read[name].total(start));
    verdict.textContent = start < 3.6
      ? `From ${start.toFixed(1)}% to 3.7% oxygen, heat loss changes by ${gain('test')} in the tests, ${gain('fused')} with mechanism, ${gain('data')} with data alone.`
      : 'Near 3.7% oxygen the tests show the lowest heat loss, and almost no CO is left.';
    chart.setAttribute('aria-valuenow', mine.toFixed(2));
    chart.setAttribute('aria-valuetext', `${mine.toFixed(1)}% oxygen. ${verdict.textContent}`);
    buttons.forEach(button => button.setAttribute('aria-pressed', String(!auto && Math.abs(Number(button.dataset.oxygen) - mine) < .03)));
    player.setAttribute('aria-pressed', String(auto));
    verdict.setAttribute('aria-live', auto ? 'off' : 'polite');
    burn(performance.now(), style);
  }

  // A schematic furnace at the chosen setting: less oxygen gives a longer, duller flame and more unburned CO.
  const wall = [[.2, .16], [.2, .8], [.31, .93], [.45, .93], [.56, .8], [.56, .44], [.5, .37], [.56, .3], [.84, .3], [.84, .86], [.96, .86], [.96, .16]];
  const glow = (r, g, b) => {
    const sprite = document.createElement('canvas'), c = Object.assign(sprite, {width: 48, height: 48}).getContext('2d'), fade = c.createRadialGradient(24, 24, 0, 24, 24, 24);
    fade.addColorStop(0, `rgba(${r},${g},${b},1)`);
    fade.addColorStop(.45, `rgba(${r},${g},${b},.4)`);
    fade.addColorStop(1, `rgba(${r},${g},${b},0)`);
    c.fillStyle = fade;
    c.fillRect(0, 0, 48, 48);
    return sprite;
  };
  const FIRE = [[255, 240, 190], [255, 196, 96], [255, 130, 44], [214, 62, 22], [130, 26, 14]].map(colour => glow(...colour));
  const LEVELS = [.62, .7, .78];
  const crowd = () => ({
    burned: 0,
    flames: Array.from({length: 190}, (_, i) => ({t: Math.random(), angle: Math.random() * 6.28, level: LEVELS[i % 3], pace: .75 + Math.random() * .5, wide: Math.random()})),
    air: Array.from({length: 40}, (_, i) => ({t: Math.random(), side: i % 2 ? 1 : -1, level: LEVELS[i % 3] + (Math.random() - .5) * .03, drift: (Math.random() - .5) * .02})),
    cloud: Array.from({length: 90}, () => ({t: Math.random(), x: Math.random() - .5, y: Math.random() - .5}))
  });
  // short: lack of oxygen, 0 to 1. jets: air entering at a height, as a share of the most that is drawn.
  function furnace(canvas, crew, now, short, jets, style) {
    const [c, w, h] = fit(canvas), {flames, air, cloud} = crew, at = ([x, y]) => [x * w, (y + .04) * h];
    const step = still.matches ? 0 : Math.min(.08, (now - crew.burned) / 1000);
    crew.burned = now;
    const outline = () => { c.beginPath(); wall.forEach((p, i) => i ? c.lineTo(...at(p)) : c.moveTo(...at(p))); c.closePath(); };
    outline();
    c.strokeStyle = `rgba(255,160,80,${.32 * (1 - short)})`;
    c.lineWidth = 6;
    c.stroke();
    c.save();
    outline();
    c.fillStyle = '#0b0e15';
    c.fill();
    c.clip();
    // Fuel and air enter through the corner burners and swirl upwards, as in a tangentially fired boiler.
    c.globalCompositeOperation = 'lighter';
    for (const p of flames) {
      p.t += step * p.pace / (.85 + .75 * short);
      if (p.t > 1) { p.t %= 1; p.angle = Math.random() * 6.28; }
      const angle = p.angle + p.t * 7, radius = p.t < .25 ? .16 - .36 * p.t : .07 + .05 * p.wide * p.t, depth = Math.sin(angle);
      const x = (.38 + radius * Math.cos(angle)) * w, y = (p.level + .04 - p.t * (.27 + .25 * short)) * h;
      const size = w * (.05 + .11 * Math.sin(Math.PI * p.t)) * (1 + .22 * depth);
      c.globalAlpha = Math.sin(Math.PI * p.t) * (.155 - .085 * short) * (.8 + .2 * depth);
      c.drawImage(FIRE[Math.min(4, Math.floor(p.t * 2.7 + .5 + short * 2.2))], x - size, y - size, 2 * size, 2 * size);
    }
    c.globalCompositeOperation = 'source-over';
    c.lineWidth = 1.5;
    air.forEach(p => { p.t = (p.t + step * 1.7) % 1; });
    for (const jet of jets) air.slice(0, Math.round(jet.share * air.length)).forEach(p => {
      const x = .38 + p.side * (.18 - .13 * p.t), y = (jet.y ? jet.y + p.drift : p.level) + .04 - .03 * p.t;
      c.globalAlpha = .85 * (1 - p.t);
      c.strokeStyle = '#9fd4ff';
      c.beginPath();
      c.moveTo(x * w, y * h);
      c.lineTo((x + p.side * .035) * w, (y + .006) * h);
      c.stroke();
    });
    // Unburned CO, carried up the furnace, across the top and down the rear pass
    const route = t => t < .55 ? [.38, .7 - t / .55 * .47] : t < .8 ? [.38 + (t - .55) / .25 * .52, .23] : [.9, .23 + (t - .8) / .2 * .62];
    c.fillStyle = '#d3d9e2';
    cloud.slice(0, Math.round(2 + 86 * short)).forEach(p => {
      p.t = (p.t + step * .16) % 1;
      const [x, y] = route(p.t), sway = .03 * Math.sin(p.t * 40 + p.x * 9);
      c.globalAlpha = .85;
      c.beginPath();
      c.arc((x + sway * (p.t < .55) + p.x * (p.t < .55 ? .24 : .1)) * w, (y + p.y * .11) * h, 1.8, 0, 2 * Math.PI);
      c.fill();
    });
    c.restore();
    outline();
    c.strokeStyle = 'rgba(149,170,190,.8)';
    c.lineWidth = 1.6;
    c.stroke();
    c.fillStyle = 'rgba(149,170,190,.95)';
    [...LEVELS, ...jets.map(jet => jet.y).filter(Boolean)].forEach(y => { c.fillRect(.155 * w, (y + .04) * h, .05 * w, 3); c.fillRect(.555 * w, (y + .04) * h, .05 * w, 3); });
    c.font = `600 10px ${style.fontFamily}`;
    c.textAlign = 'left';
    c.fillStyle = style.getPropertyValue('--ink');
    jets.filter(jet => jet.name).forEach(jet => c.fillText(jet.name, .615 * w, ((jet.y ?? .7) + .04) * h + 5));
  }
  const mainCrew = crowd();
  const burn = (now, style) => furnace(oven, mainCrew, now, read.test.q3(mine) / .91, [{share: .15 + .85 * (mine - LOW) / (HIGH - LOW)}], style);
  function tick(now) {
    queued = false;
    if (!visible || still.matches || !panel.offsetWidth) return;
    if (now - last > 30) {
      const step = Math.min(.1, (now - last) / 1000);
      last = now;
      if (auto && !dragging && share(born, GROW) === 1) {
        const lap = Math.floor(clock / PERIOD);
        clock += step;
        if (Math.floor(clock / PERIOD) > lap) raced = now;
        mine = 2.1 + .8 * (1 - Math.cos(2 * Math.PI * clock / PERIOD));
      }
      if (auto || share(born, GROW + 100) < 1 || share(raced, RACE + 100) < 1) draw();
      else burn(now, getComputedStyle(panel));
    }
    run();
  }
  function run() { if (!queued && visible && !still.matches && panel.offsetWidth) { queued = true; requestAnimationFrame(tick); } }

  function restart() {
    born = performance.now();
    raced = born + GROW;
    clock = 0;
    if (auto) mine = 2.1;
    draw();
    run();
  }
  starters.boiler = restart;
  // Taking the line in hand stops the sweep.
  function set(o) { auto = false; mine = Math.max(LOW, Math.min(HIGH, o)); draw(); }
  let dragging = false;
  const from = event => {
    const area = chart.getBoundingClientRect(), [a, b] = view;
    return a + (event.clientX - area.left - EDGE.left) / (area.width - EDGE.left - EDGE.right) * (b - a);
  };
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

  const buttons = [...box.querySelectorAll('[data-oxygen]')], player = box.querySelector('[data-for=boiler] [data-auto]');
  buttons.forEach(button => button.addEventListener('click', () => set(Number(button.dataset.oxygen))));
  player.addEventListener('click', () => {
    auto = !auto;
    clock = PERIOD / (2 * Math.PI) * Math.acos(Math.max(-1, Math.min(1, 1 - (mine - 2.1) / .8)));
    draw();
    run();
  });
  // The panel is measured and drawn whenever it appears or changes size.
  new ResizeObserver(() => { draw(); run(); }).observe(panel);
  new MutationObserver(draw).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new IntersectionObserver(entries => { visible = entries[entries.length - 1].isIntersecting; if (visible && born === null) restart(); run(); }).observe(panel);

  // ---------------------------------------------------------------- staged combustion
  // How the solutions spread over the damper openings during the search, redrawn from Fig. 16: each curve is a sum of
  // bells [centre, width, height] at generations 0, 10, 50 and 200. The fronts are read off Fig. 13; the way there is schematic.
  const stage = document.getElementById('staging');
  const [stageOven, frontChart, ...spreads] = stage.querySelectorAll('canvas');
  const stageText = stage.querySelector('.boiler-verdict'), ranges = [...stage.querySelectorAll('[data-range]')];
  const GENERATIONS = [0, 10, 50, 200];
  const DAMPERS = {
    sofa: {from: 0, to: 110, top: .066, ticks: [0, 50, 100],
      fused: [[[59, 10.2, .039]], [[71.5, 5, .058], [62, 4, .022], [52, 4, .003]], [[60, 3, .043], [76, 3.3, .072], [91, 3, .002]], [[60, 3.2, .031], [76, 3.2, .0598], [92, 3.6, .017]]],
      data: [[[59, 10.5, .0365]], [[74, 8, .021], [41, 8, .0165], [57, 8, .0125]], [[34, 12, .0125], [54, 10, .003], [83, 9, .024]], [[37, 14, .0085], [94, 10, .0255], [70, 10, .002]]]},
    ccofa: {from: 0, to: 110, top: .082, ticks: [0, 50, 100],
      fused: [[[48, 24, .0165], [78, 14, .004]], [[43, 10, .0165], [61, 11, .017], [82, 9, .0065]], [[72, 4.3, .078], [85, 4, .011], [97, 3.3, .006]], [[72, 3.9, .071], [85, 6, .0165], [99, 3.6, .012]]],
      data: [[[58, 13, .0125], [45, 24, .0095]], [[22, 11, .0088], [47, 10, .0165], [62, 9, .007], [78, 9, .0125]], [[40, 7, .0045], [61, 8, .0195], [86, 8.5, .03]], [[53, 8, .0085], [66, 8, .007], [77, 7, .012], [89, 6.8, .036]]]},
    secondary: {from: 28, to: 50, top: .7, ticks: [30, 40, 50],
      fused: [[[35.2, 1.9, .205]], [[33, 1.6, .25], [30.5, 1, .03], [36.5, 1.2, .03]], [[32.4, .58, .475], [34, .42, .39]], [[32.1, .42, .65], [34, .38, .385]]],
      data: [[[35, 1.9, .2]], [[37.9, 1.75, .195], [35, 1.4, .04]], [[39.2, 1.5, .12], [43.2, 1.05, .23]], [[34.2, 2, .088], [37.5, 1.8, .04], [43.2, 1.7, .104]]]}
  };
  const FRONTS = {
    fused: [[171.07, 92.8], [172, 93.05], [175, 93.28], [177, 93.42], [180, 93.52], [185, 93.7], [192, 93.86], [200, 94.02], [207, 94.16], [215, 94.27], [225, 94.4], [235, 94.5], [245, 94.57], [255, 94.63], [265, 94.69], [275, 94.77], [285, 94.84], [295, 94.845], [306.26, 94.84]],
    data: [[253.48, 92.89], [255, 93], [259, 93.13], [263, 93.24], [268, 93.36], [275, 93.49], [281, 93.6], [287, 93.68], [292.25, 93.72]]
  };
  const bells = (list, x) => list.reduce((sum, [centre, wide, tall]) => sum + tall * Math.exp(-((x - centre) ** 2) / (2 * wide * wide)), 0);
  const between = (sets, s, x) => { const i = Math.min(2, Math.floor(s)), f = s - i; return (1 - f) * bells(sets[i], x) + f * bells(sets[i + 1], x); };
  // Mean opening and the band that holds the middle 90% of the solutions
  function band(damper, name, s) {
    const n = 160, xs = Array.from({length: n}, (_, i) => damper.from + (damper.to - damper.from) * (i + .5) / n), ys = xs.map(x => between(damper[name], s, x));
    const all = ys.reduce((a, b) => a + b);
    let run = 0, low = null, high = null;
    ys.forEach((y, i) => { run += y / all; if (low === null && run >= .05) low = xs[i]; if (high === null && run >= .95) high = xs[i]; });
    return {mean: xs.reduce((sum, x, i) => sum + x * ys[i], 0) / all, low, high: Math.min(100, high)};
  }
  const swarm = Object.fromEntries(Object.entries(FRONTS).map(([name, points]) => {
    const along = curve(points.map(p => p[0]), points.map(p => p[1])), [a, b] = [points[0][0], points[points.length - 1][0]];
    return [name, Array.from({length: 46}, (_, i) => { const nox = a + (b - a) * i / 45; return {nox, eff: along(nox), x: 262 + 34 * (Math.random() + Math.random() - 1), y: 92.55 + .5 * Math.random(), pace: .6 + .8 * Math.random()}; })];
  }));
  const stageCrew = crowd(), PLAY = 9, HOLD = 4;
  let s = 0, playing = !still.matches, time = 0, seen = false, waiting = false, before = 0;

  function stageDraw() {
    if (!stage.offsetWidth) return;
    const style = getComputedStyle(stage), ink = name => style.getPropertyValue(name).trim();
    // Efficiency against NOx: how far the solutions of each search reach
    {
      const [c, w, h] = fit(frontChart), left = 34, floor = h - 30, x = v => left + (v - 160) / 155 * (w - left - 8), y = v => floor - (v - 92.3) / 2.8 * (floor - 8);
      c.font = `400 11px ${style.fontFamily}`;
      [93, 94, 95].forEach(v => {
        c.fillStyle = ink('--line');
        c.fillRect(left, y(v), w - left - 8, 1);
        c.fillStyle = ink('--muted');
        c.textAlign = 'right';
        c.fillText(String(v), left - 6, y(v) + 4);
      });
      c.textAlign = 'center';
      [175, 200, 225, 250, 275, 300].forEach(v => c.fillText(String(v), x(v), floor + 14));
      c.fillText('NOx, mg/m³', left + (w - left) / 2, h - 3);
      ['data', 'fused'].forEach((name, row) => {
        const colour = ink(LOOK[name]);
        c.fillStyle = colour;
        let low = Infinity, high = -Infinity;
        swarm[name].forEach(p => {
          const t = ease(Math.min(1, s / 3 * (.75 + .5 * p.pace)));
          const nox = p.x + (p.nox - p.x) * t, eff = p.y + (p.eff - p.y) * t;
          low = Math.min(low, nox);
          high = Math.max(high, nox);
          c.globalAlpha = .85;
          c.beginPath();
          c.arc(x(nox), y(eff), 2.8, 0, 2 * Math.PI);
          c.fill();
        });
        const settled = Math.max(0, s - 2);
        c.globalAlpha = settled;
        const level = floor - 5 - row * 15;
        c.fillRect(x(low), level, x(high) - x(low), 2);
        c.fillRect(x(low), level - 4, 1.5, 10);
        c.fillRect(x(high) - 1.5, level - 4, 1.5, 10);
        c.font = `600 11px ${style.fontFamily}`;
        c.textAlign = 'right';
        c.fillText(name === 'data' ? 'range 39' : 'range 135', x(low) - 6 + (name === 'fused' ? 62 : 0), level + (name === 'fused' ? -5 : 4));
        c.globalAlpha = 1;
      });
    }
    const now = {};
    Object.entries(DAMPERS).forEach(([key, damper], n) => {
      const [c, w, h] = fit(spreads[n]), floor = h - 18, x = v => (v - damper.from) / (damper.to - damper.from) * w;
      ['data', 'fused'].forEach(name => {
        const colour = ink(LOOK[name]), points = Array.from({length: 111}, (_, i) => { const v = damper.from + (damper.to - damper.from) * i / 110; return [x(v), floor - Math.min(1, between(damper[name], s, v) / damper.top) * (floor - 6)]; });
        c.beginPath();
        c.moveTo(0, floor);
        points.forEach(p => c.lineTo(...p));
        c.lineTo(w, floor);
        c.globalAlpha = .3;
        c.fillStyle = colour;
        c.fill();
        c.globalAlpha = 1;
        c.beginPath();
        points.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p));
        c.strokeStyle = colour;
        c.lineWidth = 2;
        c.stroke();
        now[`${key}-${name}`] = band(damper, name, s);
      });
      c.fillStyle = ink('--line');
      c.fillRect(0, floor, w, 1);
      c.fillStyle = ink('--muted');
      c.font = `400 11px ${style.fontFamily}`;
      damper.ticks.forEach(v => { c.textAlign = v === damper.from ? 'left' : v === damper.to ? 'right' : 'center'; c.fillText(String(v), x(v), h - 4); });
    });
    ranges.forEach(cell => { const b = now[cell.dataset.range]; cell.textContent = `${Math.round(b.low)}–${Math.round(b.high)}`; });
    const i = Math.min(2, Math.floor(s)), generation = Math.round(GENERATIONS[i] + (GENERATIONS[i + 1] - GENERATIONS[i]) * (s - i));
    stageText.textContent = s < .15 ? 'Generation 0: both searches start from the same spread of settings.'
      : s < 2.9 ? `Generation ${generation}: with mechanism the dampers settle, with data alone they drift apart.`
      : 'Generation 200: solutions span 135 mg/m³ of NOx with mechanism, only 39 with data alone.';
    stageText.setAttribute('aria-live', playing ? 'off' : 'polite');
    stageButtons.forEach(button => button.setAttribute('aria-pressed', String(!playing && Math.abs(Number(button.dataset.generation) - s) < .02)));
    stagePlayer.setAttribute('aria-pressed', String(playing));
    stageBurn(performance.now(), style);
  }
  // The furnace runs with the mean openings found with mechanism.
  function stageBurn(now, style) {
    const open = key => band(DAMPERS[key], 'fused', s).mean;
    furnace(stageOven, stageCrew, now, .32, [
      {name: 'SOFA', y: .44, share: (open('sofa') - 45) / 40}, {name: 'CCOFA', y: .53, share: (open('ccofa') - 40) / 48}, {name: 'Burner', share: .2 + (open('secondary') - 32) / 5}
    ].map(jet => ({...jet, share: Math.max(.12, Math.min(1, jet.share))})), style);
  }
  function stageTick(now) {
    waiting = false;
    if (!seen || still.matches || !stage.offsetWidth) return;
    if (now - before > 30) {
      const step = Math.min(.1, (now - before) / 1000);
      before = now;
      if (playing) {
        time = (time + step) % (PLAY + HOLD);
        // Each stretch between two of the paper's generations eases in and out, so that those four can be seen.
        const t = Math.min(2.9999, time / PLAY * 3), whole = Math.floor(t);
        s = time >= PLAY ? 3 : whole + ease(t - whole);
        stageDraw();
      } else stageBurn(now, getComputedStyle(stage));
    }
    stageRun();
  }
  function stageRun() { if (!waiting && seen && !still.matches && stage.offsetWidth) { waiting = true; requestAnimationFrame(stageTick); } }
  const stageButtons = [...box.querySelectorAll('[data-generation]')], stagePlayer = box.querySelector('[data-for=staging] [data-auto]');
  stageButtons.forEach(button => button.addEventListener('click', () => { playing = false; s = Number(button.dataset.generation); stageDraw(); stageRun(); }));
  stagePlayer.addEventListener('click', () => { playing = !playing; if (playing && s > 2.9) time = 0; else if (playing) time = s / 3 * PLAY; stageDraw(); stageRun(); });
  starters.staging = () => { if (playing) { time = 0; s = 0; } stageDraw(); stageRun(); };
  if (still.matches) s = 3;
  new ResizeObserver(() => { stageDraw(); stageRun(); }).observe(stage);
  new MutationObserver(stageDraw).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new IntersectionObserver(entries => { seen = entries[entries.length - 1].isIntersecting; stageRun(); }).observe(stage);
})();

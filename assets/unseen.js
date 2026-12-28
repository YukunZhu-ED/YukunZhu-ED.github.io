// Step 4, the result, of the EAAI 2026 demo: NOx prediction at loads the models were hardly trained on (dataset D2).
// From 10.1016/j.engappai.2026.116095: measured NOx and load are traced from Fig. 17 (one value every ten samples),
// the errors are those of Fig. 16b, R2 those of Fig. 18, the load distributions follow Fig. 6d. Crossformer is traced
// roughly; the four models that stay flat in Fig. 17 are redrawn as noise around that level. TFN lies on the measured line.
(() => {
  const box = document.getElementById('demos'), panel = document.getElementById('unseen');
  if (!box || !panel) return;
  const [loads, race, ...clouds] = panel.querySelectorAll('canvas');
  const verdict = panel.querySelector('.boiler-verdict'), rows = [...panel.querySelectorAll('[data-model]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const NOX = [372, 365, 347, 335, 328, 328, 332, 332, 332, 334, 332, 330, 326, 329, 328, 328, 327, 328, 328, 331, 333, 334, 335, 336, 337, 338, 339, 339, 339, 338, 336, 337, 336, 338, 349, 353, 358, 375, 378, 377, 374, 377, 378, 378, 382, 379, 355, 365, 372, 374, 374, 373, 371, 371, 375, 373, 368, 356, 370, 363, 363, 363, 362, 362, 362, 363, 362, 361, 361, 361, 363, 362, 364, 363, 363, 364, 361, 360, 358, 362, 363, 361, 359, 357, 356, 357, 339, 328, 347, 347, 346, 344, 346, 344, 344, 344, 342, 327, 327, 326, 322, 322, 322, 324, 324, 306, 297, 298, 299, 296, 296, 296, 290, 287, 287, 290, 290, 287, 282, 287, 294, 295, 297, 293, 293, 293, 295, 292, 289, 285, 283, 285, 287, 305, 299, 296, 323, 339, 341, 334, 336, 324, 280, 280, 275, 262, 259, 268, 302, 303, 283, 273, 271, 271, 288, 285, 293, 291, 304, 320, 328, 289, 296, 306, 318, 327, 325, 320, 321, 321, 311, 310, 308, 310, 313, 312, 311, 311, 309, 311, 311];
  const LOAD = [...Array(136).fill(659), 658, 652, 637, 613, 584, 552, 522, 499, 489, 481, 478, 477, 477, 487, 497, 508, 514, 511, 504, 492, 480, 467, 454, 445, 443, 456, 477, 504, 523, 527, 519, 505, 487, 473, 460, 449, 443, 448, 459, 476, 487, 492, 488, 481, 478];
  const CROSS = [378, 371, 364, 357, 351, 344, 341, 339, 339, 340, 339, 339, 338, 337, 337, 336, 336, 337, 337, 338, 339, 340, 341, 341, 342, 342, 342, 342, 343, 344, 344, 348, 351, 356, 362, 367, 373, 379, 382, 385, 386, 387, 388, 388, 387, 386, 386, 386, 385, 383, 383, 384, 385, 385, 384, 384, 384, 383, 380, 377, 375, 374, 372, 370, 370, 370, 371, 371, 370, 370, 371, 371, 371, 372, 371, 371, 371, 371, 371, 371, 370, 371, 372, 372, 367, 366, 363, 361, 358, 355, 352, 354, 353, 352, 348, 345, 343, 340, 337, 334, 333, 334, 333, 329, 326, 322, 320, 319, 319, 320, 322, 324, 326, 325, 324, 323, 322, 320, 318, 316, 315, 315, 314, 313, 312, 312, 312, 311, 309, 308, 309, 310, 311, 318, 325, 331, 337, 340, 343, 348, 349, 349, 346, 342, 336, 333, 328, 321, 318, 318, 322, 330, 335, 337, 339, 338, 336, 335, 330, 324, 321, 320, 322, 324, 323, 324, 327, 329, 329, 328, 326, 325, 324, 323, 323, 322, 322, 321, 320, 319, 319];
  const LAST = NOX.length - 1;
  let seed = 5;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  const FLAT = NOX.map((_, i) => 345 - 20 * Math.max(0, Math.min(1, (i - 156) / 12)));
  // The four flat models, with the scatter they show in the figure
  const wobble = Array.from({length: 4}, (_, k) => FLAT.map(v => v + normal() * [13, 9, 17, 12][k]));
  const cross = CROSS.map(v => v + normal() * 6);
  // Load distributions of the training and the test data: [centre, width, height]
  const TRAIN = [[438, 13, .0165], [474, 11, .0105], [412, 14, .006]], TEST = [[660, 13, .0187], [490, 28, .0032]];
  const bells = (list, x) => list.reduce((sum, [c, w, h]) => sum + h * Math.exp(-((x - c) ** 2) / (2 * w * w)), 0);

  const RUN = 16, HOLD = 3.5;
  // The one number to remember: 27.278 against 0.386 mg/m3 in Fig. 16b. It counts up when the step opens.
  const big = panel.querySelector('.big-number'), RATIO = Math.floor(27.278 / .386);
  let opened = 0;
  let at = 0, playing = !still.matches, clock = 0, seen = false, queued = false, before = 0;

  function fit(canvas) {
    const area = canvas.getBoundingClientRect(), scale = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(area.width * scale), height = Math.round(area.height * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const c = canvas.getContext('2d');
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, area.width, area.height);
    return [c, area.width, area.height];
  }
  const LEFT = 34, value = (list, t) => { const i = Math.min(LAST - 1, Math.floor(t)); return list[i] + (list[i + 1] - list[i]) * (t - i); };
  function draw(now = performance.now()) {
    if (!panel.offsetWidth) return;
    const style = getComputedStyle(panel), ink = name => style.getPropertyValue(name).trim();
    const write = (c, text, x, y, colour, align = 'left', weight = 400) => { c.font = `${weight} 11px ${style.fontFamily}`; c.textAlign = align; c.fillStyle = ink(colour); c.fillText(text, x, y); };
    const load = value(LOAD, at), nox = value(NOX, at);
    {
      // Where the training data were, and where the boiler runs now
      const [c, w, h] = fit(loads), floor = h - 30, x = v => (v - 340) / 400 * w, y = v => floor - v / .0205 * (floor - 16);
      [[TRAIN, '--one'], [TEST, '--two']].forEach(([list, colour]) => {
        c.beginPath();
        c.moveTo(0, floor);
        for (let v = 340; v <= 740; v += 4) c.lineTo(x(v), y(bells(list, v)));
        c.lineTo(w, floor);
        c.globalAlpha = .28;
        c.fillStyle = ink(colour);
        c.fill();
        c.globalAlpha = 1;
        c.strokeStyle = ink(colour);
        c.lineWidth = 2;
        c.stroke();
      });
      c.fillStyle = ink('--line');
      c.fillRect(0, floor, w, 1);
      [400, 500, 600, 700].forEach(v => write(c, String(v), x(v), floor + 13, '--muted', 'center'));
      write(c, 'Load, MW', w / 2, h - 3, '--muted', 'center');
      write(c, 'Trained', x(448), 11, '--one', 'center', 600);
      write(c, 'Tested', x(660), 11, '--two', 'center', 600);
      c.fillStyle = ink('--pick');
      c.fillRect(x(load) - 1.25, 16, 2.5, floor - 16);
      c.beginPath();
      c.arc(x(load), floor, 5.5, 0, 2 * Math.PI);
      c.fill();
    }
    {
      const [c, w, h] = fit(race), floor = h - 18, strip = Math.max(20, h * .15), top = strip + 10;
      const x = i => LEFT + i / LAST * (w - LEFT - 6), y = v => floor - (v - 245) / 170 * (floor - top), end = Math.floor(at);
      [250, 300, 350, 400].forEach(v => { c.fillStyle = ink('--line'); c.fillRect(LEFT, y(v), w - LEFT - 6, 1); write(c, String(v), LEFT - 6, y(v) + 4, '--muted', 'right'); });
      const path = (list, colour, thick, alpha = 1, dash = [], upTo = at) => {
        const stop = Math.floor(upTo);
        c.beginPath();
        for (let i = 0; i <= stop; i++) i ? c.lineTo(x(i), y(list[i])) : c.moveTo(x(i), y(list[i]));
        if (upTo < LAST) c.lineTo(x(upTo), y(value(list, upTo)));
        c.globalAlpha = alpha;
        c.setLineDash(dash);
        c.strokeStyle = ink(colour);
        c.lineWidth = thick;
        c.lineJoin = 'round';
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 1;
      };
      path(NOX, '--muted', 1, .35, [], LAST);
      wobble.forEach(list => path(list, '--two', 1, .42));
      path(cross, '--s', 1.5, .75);
      path(NOX, '--one', 5, .55);
      path(NOX, '--ink', 1.8, 1, [5, 3]);
      // The load runs along the top on a scale of its own, without numbers; its value stands in the sentence below.
      c.beginPath();
      LOAD.forEach((v, i) => { const py = 4 + (1 - (v - 430) / 240) * (strip - 6); i ? c.lineTo(x(i), py) : c.moveTo(x(i), py); });
      c.strokeStyle = ink('--leaf');
      c.lineWidth = 1.8;
      c.stroke();
      write(c, 'load', LEFT - 6, 12, '--leaf', 'right', 600);
      c.fillStyle = ink('--pick');
      c.fillRect(x(at) - 1, 2, 2, floor - 2);
      [[wobble[0], '--two'], [cross, '--s'], [NOX, '--one']].forEach(([list, colour]) => { c.beginPath(); c.arc(x(at), y(value(list, at)), 4.6, 0, 2 * Math.PI); c.fillStyle = ink(colour); c.fill(); });
      [0, 450, 900, 1350, 1800].forEach(v => write(c, v ? String(v) : '0', Math.min(w - 12, x(v / 10)), h - 4, '--muted', 'center'));
    }
    [[wobble[0], '--two'], [cross, '--s'], [NOX, '--one']].forEach(([list, colour], n) => {
      // Predicted against measured, one point after the other
      const [c, w, h] = fit(clouds[n]), side = Math.min(h - 4, w - 30), left = (w - side) / 2, x = v => left + (v - 245) / 160 * side, y = v => 2 + side - (v - 245) / 160 * side;
      c.strokeStyle = ink('--line');
      c.lineWidth = 1;
      c.strokeRect(left, 2, side, side);
      c.setLineDash([4, 3]);
      c.beginPath();
      c.moveTo(x(245), y(245));
      c.lineTo(x(405), y(405));
      c.strokeStyle = ink('--muted');
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = ink(colour);
      for (let i = 0; i <= at; i++) {
        const fresh = at - i < 5;
        c.globalAlpha = fresh ? 1 : .55;
        c.beginPath();
        c.arc(x(NOX[i]), Math.max(4, Math.min(side, y(list[i]))), fresh ? 3.6 : 2.2, 0, 2 * Math.PI);
        c.fill();
      }
      c.globalAlpha = 1;
    });
    const grown = still.matches || !playing ? 1 : Math.min(1, (now - opened) / 1800);
    big.textContent = `${Math.max(1, Math.round(RATIO * (1 - (1 - grown) ** 3)))}×`;
    const flat = Math.round(value(FLAT, at)), high = load > 540;
    verdict.textContent = high
      ? `${Math.round(load)} MW, far above most training loads: NOx is ${Math.round(nox)}, and four of six models keep saying about ${flat}.`
      : `Load falls to ${Math.round(load)} MW and NOx moves to ${Math.round(nox)}: TFN follows, four of six models keep saying about ${flat}.`;
    verdict.setAttribute('aria-live', playing ? 'off' : 'polite');
    race.setAttribute('aria-valuenow', String(Math.round(at * 10)));
    race.setAttribute('aria-valuetext', verdict.textContent);
    player.setAttribute('aria-pressed', String(playing));
    jumps.forEach(button => button.setAttribute('aria-pressed', String(!playing && Math.abs(Number(button.dataset.sample) / 10 - at) < .5)));
  }

  function tick(now) {
    queued = false;
    if (!seen || still.matches || !panel.offsetWidth || !playing) return;
    if (now - before > 30) {
      clock = (clock + Math.min(.1, (now - before) / 1000)) % (RUN + HOLD);
      before = now;
      at = Math.min(LAST, clock / RUN * LAST);
      draw(now);
    }
    run();
  }
  function run() { if (!queued && seen && playing && !still.matches && panel.offsetWidth) { queued = true; requestAnimationFrame(tick); } }
  function go(sample) { playing = false; at = Math.max(0, Math.min(LAST, sample)); draw(); }
  const player = box.querySelector('[data-for=unseen] [data-auto]'), jumps = [...box.querySelectorAll('[data-sample]')];
  player.addEventListener('click', () => { playing = !playing; clock = at >= LAST ? 0 : at / LAST * RUN; draw(); run(); });
  jumps.forEach(button => button.addEventListener('click', () => go(Number(button.dataset.sample) / 10)));
  const place = event => { const area = race.getBoundingClientRect(); return (event.clientX - area.left - LEFT) / (area.width - LEFT - 6) * LAST; };
  let pulling = false;
  race.addEventListener('pointerdown', event => { if (event.button) return; pulling = true; try { race.setPointerCapture(event.pointerId); } catch (_) {} go(place(event)); });
  race.addEventListener('pointermove', event => { if (pulling) go(place(event)); });
  ['pointerup', 'pointercancel'].forEach(kind => race.addEventListener(kind, () => { pulling = false; }));
  race.addEventListener('keydown', event => { const by = {ArrowLeft: -3, ArrowDown: -3, ArrowRight: 3, ArrowUp: 3}[event.key]; if (by) { event.preventDefault(); go(at + by); } });
  // The bars of the score table grow once, when the step is first opened.
  rows.forEach(row => row.style.setProperty('--w', String(Number(row.dataset.model) / 31.366)));
  box.addEventListener('demo', event => { if (event.detail === 'unseen') { opened = performance.now(); if (playing) { clock = 0; at = 0; } draw(); run(); } });
  if (still.matches) at = LAST;
  new ResizeObserver(() => { draw(); run(); }).observe(panel);
  new MutationObserver(() => draw()).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new IntersectionObserver(entries => { seen = entries[entries.length - 1].isIntersecting; run(); }).observe(panel);
})();

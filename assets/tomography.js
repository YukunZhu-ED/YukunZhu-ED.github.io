// A small laser tomography demo. Everything is simulated in the browser:
// each beam records only the absorption summed along its path, and the image is
// computed from those numbers alone: a Gaussian-process estimate with a smoothness prior,
// then a few MLEM steps, which keep the absorption positive.
(() => {
  const section = document.getElementById('tomography');
  if (!section) return;
  const [scene, signal, image] = section.querySelectorAll('canvas');
  const readout = section.querySelector('.tomo-error b');
  const choices = [...section.querySelectorAll('[data-beams]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const GRID = 48, SPAN = .9, SMOOTH = .16, NOISE = .004, LIMIT = .66, PIXEL = .05;
  const flames = [{x: -.28, y: .12, size: .19, heat: 1}, {x: .36, y: -.26, size: .13, heat: .8}];
  let views = 4, beams = [], paths = null, reach = null, cover = null, factor = null, readings = null, truth = null, rebuilt = null;
  let ready = false, visible = false, drifting = !still.matches, held = null, clock = 0, last = 0, queued = false;

  // Abramowitz and Stegun 7.1.26
  const erf = x => {
    const t = 1 / (1 + .3275911 * Math.abs(x));
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x);
    return x < 0 ? -y : y;
  };
  // Integral of a round Gaussian spot along a beam, up to the distance `end` from the beam's middle.
  const along = (beam, x, y, size, end = beam.half) => {
    const off = x * beam.nx + y * beam.ny - beam.shift, at = x * beam.dx + y * beam.dy;
    if (Math.abs(off) > 5 * size) return 0;
    const k = Math.SQRT2 * size;
    return size * Math.sqrt(Math.PI / 2) * Math.exp(-off * off / (2 * size * size)) * (erf((end - at) / k) - erf((-beam.half - at) / k));
  };
  const spot = i => (i + .5) / GRID * 2 - 1;

  function setUp(count) {
    views = count > 64 ? 8 : 4;
    const each = count / views;
    beams = [];
    for (let view = 0; view < views; view++) {
      const angle = view * Math.PI / views;
      for (let i = 0; i < each; i++) {
        const shift = ((i + .5) / each * 2 - 1) * SPAN;
        beams.push({view, shift, half: Math.sqrt(1 - shift * shift), dx: Math.cos(angle), dy: Math.sin(angle), nx: -Math.sin(angle), ny: Math.cos(angle)});
      }
    }
    // How strongly every pixel is tied to every beam
    cover = beams.map(beam => {
      const row = new Float32Array(GRID * GRID);
      for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) row[j * GRID + i] = along(beam, spot(i), spot(j), SMOOTH);
      return row;
    });
    // The pixels each beam passes, with their share of its path
    reach = new Float32Array(GRID * GRID);
    paths = beams.map(beam => {
      const cells = [], parts = [], share = (2 / GRID) ** 2 / (2 * Math.PI * PIXEL * PIXEL);
      for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
        const x = spot(i), y = spot(j), part = x * x + y * y <= 1 ? along(beam, x, y, PIXEL) * share : 0;
        if (part > 1e-5) { cells.push(j * GRID + i); parts.push(part); reach[j * GRID + i] += part; }
      }
      return [Uint16Array.from(cells), Float32Array.from(parts)];
    });
    // How strongly the beams are tied to each other, then its Cholesky factor
    const n = beams.length, STEPS = 28, k = beams.map(() => new Float64Array(n));
    for (let a = 0; a < n; a++) for (let b = 0; b <= a; b++) {
      const one = beams[a], width = 2 * one.half / STEPS;
      let sum = 0;
      for (let s = 0; s < STEPS; s++) {
        const t = -one.half + (s + .5) * width;
        sum += along(beams[b], one.shift * one.nx + t * one.dx, one.shift * one.ny + t * one.dy, SMOOTH);
      }
      k[a][b] = sum * width + (a === b ? 4e-4 : 0);
    }
    for (let a = 0; a < n; a++) for (let b = 0; b <= a; b++) {
      let sum = k[a][b];
      for (let c = 0; c < b; c++) sum -= k[a][c] * k[b][c];
      k[a][b] = a === b ? Math.sqrt(Math.max(sum, 1e-9)) : sum / k[b][b];
    }
    factor = k;
    // Fixed detector noise, so that the picture does not flicker
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    beams.forEach(beam => { beam.noise = NOISE * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()); });
  }

  function measure() {
    const n = beams.length;
    readings = beams.map(beam => flames.reduce((sum, f) => sum + f.heat * along(beam, f.x, f.y, f.size), 0) + beam.noise);
    const w = Float64Array.from(readings);
    for (let a = 0; a < n; a++) { for (let c = 0; c < a; c++) w[a] -= factor[a][c] * w[c]; w[a] /= factor[a][a]; }
    for (let a = n - 1; a >= 0; a--) { for (let c = a + 1; c < n; c++) w[a] -= factor[c][a] * w[c]; w[a] /= factor[a][a]; }
    rebuilt = new Float32Array(GRID * GRID);
    for (let a = 0; a < n; a++) { const row = cover[a]; for (let p = 0; p < rebuilt.length; p++) rebuilt[p] += w[a] * row[p]; }
    for (let p = 0; p < rebuilt.length; p++) rebuilt[p] = Math.max(.01, rebuilt[p]);
    // With many beams the first estimate is already good; more steps would only fit the noise.
    const change = new Float32Array(GRID * GRID);
    for (let round = 0; round < (views > 4 ? 2 : 10); round++) {
      change.fill(0);
      paths.forEach(([cells, parts], a) => {
        let sum = 1e-6;
        for (let c = 0; c < cells.length; c++) sum += parts[c] * rebuilt[cells[c]];
        const ratio = Math.max(readings[a], 1e-5) / sum;
        for (let c = 0; c < cells.length; c++) change[cells[c]] += parts[c] * ratio;
      });
      for (let p = 0; p < rebuilt.length; p++) if (reach[p] > 0) rebuilt[p] *= change[p] / reach[p];
    }
    truth = new Float32Array(GRID * GRID);
    let wrong = 0, total = 0;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const p = j * GRID + i, x = spot(i), y = spot(j);
      truth[p] = flames.reduce((sum, f) => sum + f.heat * Math.exp(-((x - f.x) ** 2 + (y - f.y) ** 2) / (2 * f.size * f.size)), 0);
      if (x * x + y * y <= 1) { wrong += (truth[p] - rebuilt[p]) ** 2; total += truth[p] ** 2; }
    }
    return Math.sqrt(wrong / total);
  }

  const STOPS = [[9, 13, 20], [52, 20, 82], [142, 36, 92], [222, 82, 48], [250, 168, 52], [255, 244, 194]];
  const HEAT = Array.from({length: 256}, (_, i) => {
    const at = i / 255 * (STOPS.length - 1), low = Math.min(STOPS.length - 2, Math.floor(at));
    return STOPS[low].map((v, c) => Math.round(v + (STOPS[low + 1][c] - v) * (at - low)));
  });
  const small = document.createElement('canvas');
  small.width = small.height = GRID;
  const pen = small.getContext('2d'), pixels = pen.createImageData(GRID, GRID);

  function fit(canvas) {
    const box = canvas.getBoundingClientRect(), scale = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(box.width * scale), height = Math.round(box.height * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const c = canvas.getContext('2d');
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, box.width, box.height);
    return [c, box.width, box.height];
  }
  function disc(canvas, field) {
    const [c, width] = fit(canvas), middle = width / 2, radius = middle - 7;
    field.forEach((value, p) => {
      const colour = HEAT[Math.max(0, Math.min(255, Math.round(value * 235)))];
      pixels.data.set([colour[0], colour[1], colour[2], 255], p * 4);
    });
    pen.putImageData(pixels, 0, 0);
    c.save();
    c.beginPath();
    c.arc(middle, middle, radius, 0, 2 * Math.PI);
    c.clip();
    c.imageSmoothingQuality = 'high';
    c.drawImage(small, middle - radius, middle - radius, 2 * radius, 2 * radius);
    c.restore();
    c.beginPath();
    c.arc(middle, middle, radius, 0, 2 * Math.PI);
    c.strokeStyle = 'rgba(149,170,190,.55)';
    c.lineWidth = 1.5;
    c.stroke();
    return [c, middle, radius];
  }
  function draw() {
    if (!ready) return;
    const wrong = measure();
    // The gas with the beams on top; each beam fades as the gas absorbs its light.
    const [c, middle, radius] = disc(scene, truth);
    c.lineWidth = (beams.length > 64 ? .8 : 1.1) * Math.min(1, radius / 105);
    const glow = beams.length > 64 && radius < 95 ? .42 : .62;
    for (const beam of beams) {
      const point = t => [middle + radius * (beam.shift * beam.nx + t * beam.dx), middle + radius * (beam.shift * beam.ny + t * beam.dy)];
      const from = point(-beam.half), to = point(beam.half), light = c.createLinearGradient(...from, ...to);
      for (let s = 0; s <= 6; s++) {
        const passed = flames.reduce((sum, f) => sum + f.heat * along(beam, f.x, f.y, f.size, beam.half * (s / 3 - 1)), 0);
        light.addColorStop(s / 6, `rgba(150,208,255,${(glow * Math.exp(-4 * passed)).toFixed(3)})`);
      }
      c.strokeStyle = light;
      c.beginPath();
      c.moveTo(...from);
      c.lineTo(...to);
      c.stroke();
    }
    c.setLineDash([3, 3]);
    c.strokeStyle = 'rgba(255,255,255,.85)';
    c.lineWidth = 1.2;
    for (const f of flames) {
      c.beginPath();
      c.arc(middle + radius * f.x, middle + radius * f.y, radius * f.size * 1.35, 0, 2 * Math.PI);
      c.stroke();
    }
    c.setLineDash([]);
    disc(image, rebuilt);
    // One row of bars for each viewing direction
    const [s, width, height] = fit(signal), style = getComputedStyle(section);
    const row = height / views, left = 44, each = beams.length / views, step = (width - left) / each;
    s.font = `400 12px ${style.fontFamily}`;
    s.textBaseline = 'alphabetic';
    for (let view = 0; view < views; view++) {
      const base = (view + 1) * row - 5;
      s.fillStyle = style.getPropertyValue('--muted');
      s.fillText(`${view * 180 / views}°`, 0, base);
      s.fillStyle = style.getPropertyValue('--line');
      s.fillRect(left, base, width - left, 1);
      s.fillStyle = style.getPropertyValue('--accent');
      for (let i = 0; i < each; i++) {
        const tall = Math.max(0, Math.min(1, readings[view * each + i] / .62)) * (row - 10);
        s.fillRect(left + i * step + step * .12, base - tall, step * .76, tall);
      }
    }
    readout.textContent = `${Math.round(wrong * 100)}%`;
  }

  function tick(now) {
    queued = false;
    if (!visible || !drifting || held) return;
    if (now - last > 32) {
      clock += Math.min(60, now - last) / 1000;
      last = now;
      flames[0].x = -.2 + .2 * Math.cos(clock * .7);
      flames[0].y = .14 + .24 * Math.sin(clock * .9);
      flames[1].x = .3 + .16 * Math.sin(clock * .6);
      flames[1].y = -.22 + .2 * Math.cos(clock * .8);
      draw();
    }
    run();
  }
  function run() { if (!queued && visible && drifting && !held) { queued = true; requestAnimationFrame(tick); } }

  const place = event => {
    const box = scene.getBoundingClientRect(), radius = box.width / 2 - 7;
    return [(event.clientX - box.left - box.width / 2) / radius, (event.clientY - box.top - box.height / 2) / radius];
  };
  const nearest = ([x, y]) => {
    const list = flames.map(f => [Math.hypot(f.x - x, f.y - y), f]).sort((a, b) => a[0] - b[0]);
    return list[0][0] < .42 ? list[0][1] : null;
  };
  function move(flame, x, y) {
    const far = Math.hypot(x, y), keep = far > LIMIT ? LIMIT / far : 1;
    flame.x = x * keep;
    flame.y = y * keep;
    draw();
  }
  let grip = [0, 0];
  scene.addEventListener('pointerdown', event => {
    if (event.button) return;
    const at = place(event);
    held = nearest(at);
    if (!held) return;
    drifting = false;
    grip = [held.x - at[0], held.y - at[1]];
    try { scene.setPointerCapture(event.pointerId); } catch (_) {}
    scene.classList.add('held');
  });
  scene.addEventListener('pointermove', event => {
    const at = place(event);
    if (held) move(held, at[0] + grip[0], at[1] + grip[1]);
    else scene.classList.toggle('near', Boolean(nearest(at)));
  });
  const drop = () => { held = null; scene.classList.remove('held'); };
  scene.addEventListener('pointerup', drop);
  scene.addEventListener('pointercancel', drop);
  // On a phone a finger on a hot spot moves it; anywhere else it scrolls the page as usual.
  scene.addEventListener('touchstart', event => { if (event.touches.length === 1 && nearest(place(event.touches[0]))) event.preventDefault(); }, {passive: false});
  let picked = 0;
  scene.addEventListener('keydown', event => {
    const step = {ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05]}[event.key];
    if (event.key === ' ') picked = 1 - picked;
    else if (!step) return;
    event.preventDefault();
    drifting = false;
    if (step) move(flames[picked], flames[picked].x + step[0], flames[picked].y + step[1]);
  });
  choices.forEach(choice => choice.addEventListener('click', () => {
    choices.forEach(item => item.setAttribute('aria-pressed', String(item === choice)));
    if (!ready) return;
    setUp(Number(choice.dataset.beams));
    draw();
  }));

  // Nothing is computed until the visitor comes close to the demo.
  function begin() {
    if (ready) return;
    setUp(Number(choices.find(choice => choice.getAttribute('aria-pressed') === 'true').dataset.beams));
    ready = true;
    draw();
    new ResizeObserver(draw).observe(section);
    new MutationObserver(draw).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  }
  if (!('IntersectionObserver' in window)) { begin(); return; }
  new IntersectionObserver((entries, watch) => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    watch.disconnect();
    begin();
  }, {rootMargin: '500px'}).observe(section);
  new IntersectionObserver(entries => { visible = entries[entries.length - 1].isIntersecting; last = performance.now(); run(); }, {threshold: .2}).observe(section);
})();

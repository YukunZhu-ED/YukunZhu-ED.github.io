// A small demo of two-line laser tomography. Everything is simulated in the browser, following the
// chain of the aircraft turbine study (10.1109/TIM.2026.3764622) with approximate line constants:
// gas -> two modulated lasers -> transmitted light -> 2f/1f harmonics -> absorbance of each beam
// -> image of each H2O line -> temperature from the ratio of the two lines.
(() => {
  const section = document.getElementById('tomography');
  if (!section) return;
  const [scene, signal, image, drive, light, lock, peaks] = section.querySelectorAll('canvas');
  const readout = section.querySelector('.tomo-error b');
  const choices = [...document.querySelectorAll('[data-beams]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const GRID = 48, SPAN = .94, SMOOTH = .17, NOISE = .006, LIMIT = .66, PIXEL = .05, VIEWS = 4, ROUNDS = 8;
  const COLD = 420, LOW = 400, HIGH = 940, RADIUS = 16; // K, K, K, cm
  // Strength at 296 K (cm-2/atm) and lower-state energy (cm-1) of the two H2O lines, rounded
  const LINES = [{strength: .0197, energy: 1045}, {strength: .0011, energy: 1790}];
  const WIDTH = .05, DEPTH = .11, SWEEP = .3, RIPPLE = .3; // cm-1, cm-1, cm-1, relative
  const ALL = [{x: -.28, y: .12, size: .19, heat: 1}, {x: .36, y: -.26, size: .13, heat: .8}, {x: -.3, y: -.42, size: .14, heat: .9}];
  let flames = ALL.slice(0, 2), gas = [];
  // A flame never burns evenly: its core breathes and three licks of hot gas dance around it.
  function burn(now) {
    gas = flames.flatMap(f => {
      const k = ALL.indexOf(f) * 10, core = Flame.gust(now, k), list = [{x: f.x, y: f.y, size: f.size * (.76 + .12 * core), heat: f.heat * (.5 + .38 * core)}];
      for (let n = 0; n < 3; n++) {
        const turn = n * 2.09 + now / 900 + 2.6 * Flame.noise(now / 520, k + n + 1), far = f.size * (.55 + .75 * Flame.noise(now / 260, k + n + 4));
        list.push({x: f.x + far * Math.cos(turn), y: f.y + far * Math.sin(turn), size: f.size * .42, heat: f.heat * (.12 + .5 * Flame.noise(now / 190, k + n + 7))});
      }
      return list;
    });
  }
  let beams = [], paths = null, reach = null, cover = null, factor = null, readings = null, areas = null, truth = null, rebuilt = null, chosen = null;
  let ready = false, visible = false, drifting = !still.matches, held = null, clock = 0, last = 0, queued = false, told = 0, since = -1e9, cost = 6;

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

  // Gas model: hot spots carry both the temperature and the water vapour.
  const heatAt = (x, y) => gas.reduce((sum, f) => sum + f.heat * Math.exp(-((x - f.x) ** 2 + (y - f.y) ** 2) / (2 * f.size * f.size)), 0);
  const kelvin = heat => COLD + 480 * Math.min(heat, 1.08);
  const water = heat => .01 + .045 * heat;
  const strength = (line, t) => line.strength * (296 / t) ** 2.5 * Math.exp(-1.4388 * line.energy * (1 / t - 1 / 296));
  const ambient = LINES.map(line => strength(line, COLD) * water(0) * RADIUS);
  const ratioAt296 = LINES[1].strength / LINES[0].strength, gap = 1.4388 * (LINES[1].energy - LINES[0].energy);
  const thermometer = ratio => 1 / (1 / 296 - Math.log(ratio / ratioAt296) / gap);

  // Wavelength modulation: the first two harmonics of the light during one modulation period
  const shape = offset => WIDTH / Math.PI / (offset * offset + WIDTH * WIDTH);
  // The power of a diode laser follows its wavelength with about a quarter period of delay, hence the sine.
  const WAVE = Array.from({length: 24}, (_, i) => (i + .5) * Math.PI / 12).map(a => [Math.cos(a), Math.sin(a), Math.cos(2 * a), Math.sin(2 * a)]);
  function harmonic(area, offset) {
    let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
    for (const [cos, sin, cos2, sin2] of WAVE) {
      const passed = (1 + RIPPLE * sin) * Math.exp(-area * shape(offset + DEPTH * cos));
      x1 += passed * cos;
      y1 += passed * sin;
      x2 += passed * cos2;
      y2 += passed * sin2;
    }
    return Math.hypot(x2, y2) / Math.hypot(x1, y1);
  }
  // Peak of 2f/1f for a given absorbance area, and back again
  const TOP = .12, KNOTS = 60, curve = Array.from({length: KNOTS + 1}, (_, i) => harmonic(TOP * i / KNOTS, 0));
  function decode(peak) {
    let i = 0;
    while (i < KNOTS - 1 && curve[i + 1] < peak) i++;
    return Math.max(0, TOP / KNOTS * (i + (peak - curve[i]) / (curve[i + 1] - curve[i])));
  }

  function setUp(count) {
    const each = count / VIEWS;
    beams = [];
    for (let view = 0; view < VIEWS; view++) {
      const angle = view * Math.PI / VIEWS;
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
      k[a][b] = sum * width + (a === b ? 2e-2 : 0);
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
    const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    beams.forEach(beam => { beam.noise = LINES.map(normal); });
    chosen = null;
  }

  // The absorption field of one line from the readings of all beams, above the known cold background
  function rebuild(values, background) {
    const n = beams.length, extra = values.map((value, a) => value - background * 2 * beams[a].half);
    const top = Math.max(...extra, 1e-6), w = Float64Array.from(extra, value => value / top);
    for (let a = 0; a < n; a++) { for (let c = 0; c < a; c++) w[a] -= factor[a][c] * w[c]; w[a] /= factor[a][a]; }
    for (let a = n - 1; a >= 0; a--) { for (let c = a + 1; c < n; c++) w[a] -= factor[c][a] * w[c]; w[a] /= factor[a][a]; }
    const field = new Float32Array(GRID * GRID), change = new Float32Array(GRID * GRID);
    for (let a = 0; a < n; a++) { const row = cover[a]; for (let p = 0; p < field.length; p++) field[p] += w[a] * row[p]; }
    for (let p = 0; p < field.length; p++) field[p] = Math.max(.004, field[p]);
    for (let round = 0; round < ROUNDS; round++) {
      change.fill(0);
      paths.forEach(([cells, parts], a) => {
        let sum = 1e-6;
        for (let c = 0; c < cells.length; c++) sum += parts[c] * field[cells[c]];
        const ratio = Math.max(extra[a] / top, 1e-5) / sum;
        for (let c = 0; c < cells.length; c++) change[cells[c]] += parts[c] * ratio;
      });
      for (let p = 0; p < field.length; p++) if (reach[p] > 0) field[p] *= change[p] / reach[p];
    }
    return field.map(value => value * top + background);
  }

  function measure() {
    // What the gas does to each beam at the two lines
    const STEPS = 36;
    areas = beams.map(beam => {
      const sum = [0, 0], width = 2 * beam.half / STEPS;
      for (let s = 0; s < STEPS; s++) {
        const t = -beam.half + (s + .5) * width, heat = heatAt(beam.shift * beam.nx + t * beam.dx, beam.shift * beam.ny + t * beam.dy), k = kelvin(heat);
        LINES.forEach((line, i) => { sum[i] += strength(line, k) * water(heat) * RADIUS * width; });
      }
      return sum;
    });
    // What comes back out of the 2f/1f signals
    const noise = LINES.map((_, i) => NOISE * harmonic(Math.max(...areas.map(area => area[i])), 0));
    readings = areas.map((area, b) => area.map((value, i) => decode(harmonic(value, 0) + noise[i] * beams[b].noise[i])));
    const fields = LINES.map((_, i) => rebuild(readings.map(reading => reading[i]), ambient[i]));
    truth = new Float32Array(GRID * GRID);
    rebuilt = new Float32Array(GRID * GRID);
    let wrong = 0, cells = 0;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const p = j * GRID + i, x = spot(i), y = spot(j);
      truth[p] = kelvin(heatAt(x, y));
      rebuilt[p] = x * x + y * y > 1.1 ? COLD : Math.max(300, Math.min(1200, thermometer(fields[1][p] / fields[0][p])));
      if (x * x + y * y <= 1) { wrong += Math.abs(truth[p] - rebuilt[p]); cells++; }
    }
    return wrong / cells;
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
      const colour = HEAT[Math.max(0, Math.min(255, Math.round((value - LOW) / (HIGH - LOW) * 255)))];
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
  const LEFT = 36;
  function draw() {
    if (!ready || !section.offsetWidth) return;
    burn(still.matches ? 900 : performance.now());
    const wrong = measure(), time = performance.now();
    told = held || time - since > 330 ? 0 : 1;
    if (!told) since = time;
    // The gas with the beams on top; each beam fades as the gas absorbs its light.
    const [c, middle, radius] = disc(scene, truth);
    c.lineWidth = (beams.length > 64 ? .8 : 1.1) * Math.min(1, radius / 105);
    const glow = beams.length > 64 && radius < 95 ? .42 : .62;
    for (const beam of beams) {
      const point = t => [middle + radius * (beam.shift * beam.nx + t * beam.dx), middle + radius * (beam.shift * beam.ny + t * beam.dy)];
      const from = point(-beam.half), to = point(beam.half), ray = c.createLinearGradient(...from, ...to);
      for (let s = 0; s <= 6; s++) {
        const passed = gas.reduce((sum, f) => sum + f.heat * along(beam, f.x, f.y, f.size, beam.half * (s / 3 - 1)), 0);
        ray.addColorStop(s / 6, `rgba(150,208,255,${(glow * Math.exp(-4 * passed)).toFixed(3)})`);
      }
      c.strokeStyle = ray;
      c.beginPath();
      c.moveTo(...from);
      c.lineTo(...to);
      c.stroke();
    }
    // The beam whose signals are shown below; until the visitor picks one, it follows the larger hot spot.
    const each = beams.length / VIEWS;
    const pick = chosen ?? Math.max(0, Math.min(each - 1, Math.floor((flames[0].y / SPAN + 1) / 2 * each)));
    const main = beams[pick];
    c.strokeStyle = '#ffe27a';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(middle + radius * (main.shift * main.nx - main.half * main.dx), middle + radius * (main.shift * main.ny - main.half * main.dy));
    c.lineTo(middle + radius * (main.shift * main.nx + main.half * main.dx), middle + radius * (main.shift * main.ny + main.half * main.dy));
    c.stroke();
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
    // Every beam, one row for each viewing direction: first line upwards, second line downwards
    const [s, width, height] = fit(signal), style = getComputedStyle(section), ink = name => style.getPropertyValue(name);
    const row = height / VIEWS, step = (width - LEFT) / each, tallest = Math.max(.045, ...readings.map(reading => reading[0]));
    s.font = `400 12px ${style.fontFamily}`;
    for (let view = 0; view < VIEWS; view++) {
      const base = view * row + row * .7;
      s.fillStyle = ink('--muted');
      s.fillText(`${view * 180 / VIEWS}°`, 0, base + 4);
      s.fillStyle = ink('--line');
      s.fillRect(LEFT, base, width - LEFT, 1);
      for (let i = 0; i < each; i++) {
        const index = view * each + i, [up, down] = readings[index].map(value => value / tallest * (row * .7 - 6));
        const x = LEFT + i * step + step * .12;
        s.fillStyle = ink(index === pick ? '--pick' : '--one');
        s.fillRect(x, base - up, step * .76, up);
        s.fillStyle = ink(index === pick ? '--pick' : '--two');
        s.fillRect(x, base + 1, step * .76, Math.min(down, row * .28));
      }
    }
    chain(areas[pick], pick, ink, style.fontFamily);
    // The flames never rest, but figures that changed with every picture could not be read.
    if (told === 0) readout.textContent = `${Math.round(wrong)} K`;
  }

  // The four steps of the chosen beam. The modulation is drawn far slower than in the real system.
  function chain(area, pick, ink, font) {
    const colours = ['--one', '--two'].map(ink), SPEED = [12, 16], NAMES = ['7185.6', '7444.37'];
    const sweep = u => -SWEEP * Math.cos(Math.PI * u), turn = (i, u) => 2 * Math.PI * SPEED[i] * u;
    const steps = (count, make) => Array.from({length: count + 1}, (_, n) => make(n / count));
    const trace = (c, points, colour, thick, dash = []) => {
      c.strokeStyle = colour;
      c.lineWidth = thick;
      c.lineJoin = 'round';
      c.setLineDash(dash);
      c.beginPath();
      points.forEach(([x, y], n) => n ? c.lineTo(x, y) : c.moveTo(x, y));
      c.stroke();
      c.setLineDash([]);
    };
    const write = (c, text, x, y, colour, align = 'left', weight = 400) => {
      c.font = `${weight} 12px ${font}`;
      c.textAlign = align;
      c.fillStyle = colour;
      c.fillText(text, x, y);
    };
    const muted = ink('--muted'), strong = ink('--ink');
    // 1 Both lasers sweep slowly across their line and wobble quickly.
    {
      const [c, w, h] = fit(drive), high = h - 20;
      [0, 1].forEach(i => {
        const middle = high * (i ? .77 : .29);
        trace(c, [[0, middle], [w, middle]], muted, 1, [3, 4]);
        write(c, `H₂O line ${NAMES[i]}`, w, middle + 15, muted, 'right');
        trace(c, steps(600, u => [u * w, middle - (sweep(u) + .55 * DEPTH * Math.cos(turn(i, u))) / (SWEEP + DEPTH) * high * .24]), colours[i], 1.8);
        write(c, `Laser ${i + 1}, ${i ? 250 : 188} kHz`, 0, middle - 12, colours[i], 'left', 600);
      });
      write(c, 'time →', w, h - 3, muted, 'right');
    }
    // 2 One detector sees the sum of both; the gap to the dashed line is the light the gas took away.
    {
      const [c, w, h] = fit(light), box = 20, high = h - box - 24, tight = w < 260;
      const value = (u, gas) => [0, 1].reduce((sum, i) => sum + (1 + .16 * sweep(u) / SWEEP) * (1 + .035 * Math.sin(turn(i, u)))
        * Math.exp(-(gas ? 4 : 0) * area[i] * shape(sweep(u) + .5 * DEPTH * Math.cos(turn(i, u)))) / 2, 0);
      const line = gas => steps(700, u => [u * w, high - Math.max(0, value(u, gas) - .3) / .95 * (high - 8)]);
      const without = steps(60, u => [u * w, high - ((1 + .16 * sweep(u) / SWEEP) - .3) / .95 * (high - 8)]), got = line(true);
      c.globalAlpha = .16;
      c.fillStyle = ink('--pick');
      c.beginPath();
      without.forEach(([x, y], n) => n ? c.lineTo(x, y) : c.moveTo(x, y));
      got.slice().reverse().forEach(([x, y]) => c.lineTo(x, y));
      c.fill();
      c.globalAlpha = 1;
      trace(c, without, muted, 1.3, [4, 4]);
      trace(c, got, ink('--pick'), 1.8);
      write(c, 'without gas', 0, without[0][1] - 13, muted);
      write(c, 'time →', w, h - box - 8, muted, 'right');
      write(c, 'absorbed', w / 2, h - box - 8, ink('--pick'), 'center', 600);
      // The converter reads four neighbouring beams in turn.
      const first = pick - pick % 4, left = tight ? 30 : 100, wide = (w - left - 12) / 4;
      write(c, tight ? 'DAQ' : 'DAQ reads beam', 0, h - 6, muted);
      for (let n = 0; n < 4; n++) {
        const on = first + n === pick, x = left + 4 + n * (wide + 3);
        c.fillStyle = on ? ink('--pick') : ink('--line');
        c.beginPath();
        c.roundRect(x, h - box, wide - 1, box, 5);
        c.fill();
        write(c, String(first + n + 1), x + wide / 2, h - 6, on ? ink('--surface') : muted, 'center', on ? 700 : 400);
      }
    }
    // 3 and 4 The harmonics pull the two lines apart; the fit turns them into absorption peaks.
    const half = (canvas, make, top, filled) => {
      const [c, w, h] = fit(canvas), base = h - 22, wide = (w - 20) / 2;
      [0, 1].forEach(i => {
        const left = i * (wide + 20), y = v => base - Math.min(1, v / top) * (base - 26);
        const points = steps(160, u => [left + u * wide, y(make(i, (2 * u - 1) * SWEEP))]), peak = make(i, 0);
        trace(c, [[left, base], [left + wide, base]], ink('--line'), 1);
        if (filled) {
          c.globalAlpha = .25;
          c.fillStyle = colours[i];
          c.beginPath();
          c.moveTo(left, base);
          points.forEach(([px, py]) => c.lineTo(px, py));
          c.lineTo(left + wide, base);
          c.fill();
          c.globalAlpha = 1;
        }
        trace(c, points, colours[i], 2.4);
        c.fillStyle = colours[i];
        c.beginPath();
        c.arc(left + wide / 2, y(peak), 4, 0, 2 * Math.PI);
        c.fill();
        write(c, peak.toFixed(2), left + wide / 2, y(peak) - 10, strong, 'center', 600);
        write(c, w < 200 ? NAMES[i] : `${NAMES[i]} cm⁻¹`, left + wide / 2, h - 5, colours[i], 'center', 600);
      });
    };
    half(lock, (i, offset) => harmonic(area[i], offset), Math.max(harmonic(.02, 0), harmonic(area[0], 0)), false);
    half(peaks, (i, offset) => area[i] * shape(offset), Math.max(.02, area[0]) * shape(0), true);
    const ratio = area[1] / area[0];
    if (told === 0) section.querySelector('.tomo-ratio').textContent = `Ratio ${ratio.toFixed(2)}, so about ${Math.round(thermometer(ratio) / 10) * 10} K along the beam.`;
  }

  function tick(now) {
    queued = false;
    if (!visible || still.matches || !section.offsetWidth) return;
    // Slow devices get fewer pictures, so that scrolling stays smooth.
    if (now - last > Math.max(30, 3 * cost)) {
      if (drifting && !held) clock += Math.min(60, now - last) / 1000;
      last = now;
      if (drifting && !held) {
      const [first, second, third] = ALL;
      first.x = -.2 + .2 * Math.cos(clock * .7);
      first.y = .14 + .24 * Math.sin(clock * .9);
      second.x = .3 + .16 * Math.sin(clock * .6);
      second.y = -.22 + .2 * Math.cos(clock * .8);
      third.x = -.32 + .14 * Math.sin(clock * .5);
      third.y = -.42 + .1 * Math.cos(clock * .7);
      }
      const began = performance.now();
      draw();
      cost += (performance.now() - began - cost) * .2;
    }
    run();
  }
  function run() { if (!queued && visible && !still.matches && section.offsetWidth) { queued = true; requestAnimationFrame(tick); } }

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
    if (event.key === ' ') picked = (picked + 1) % flames.length;
    else if (!step) return;
    event.preventDefault();
    drifting = false;
    if (step) move(flames[picked], flames[picked].x + step[0], flames[picked].y + step[1]);
  });
  // A click on a beam or on its bar shows the signals of that beam.
  let pressed = null;
  scene.addEventListener('pointerdown', event => { pressed = held ? null : [event.clientX, event.clientY]; });
  scene.addEventListener('click', event => {
    if (!ready || !pressed || Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > 6) return;
    const [x, y] = place(event);
    const far = beams.map(beam => Math.abs(x * beam.nx + y * beam.ny - beam.shift));
    chosen = far.indexOf(Math.min(...far));
    draw();
  });
  signal.addEventListener('click', event => {
    if (!ready) return;
    const box = signal.getBoundingClientRect(), each = beams.length / VIEWS;
    const view = Math.min(VIEWS - 1, Math.floor((event.clientY - box.top) / box.height * VIEWS));
    chosen = view * each + Math.max(0, Math.min(each - 1, Math.floor((event.clientX - box.left - LEFT) / (box.width - LEFT) * each)));
    draw();
  });
  choices.forEach(choice => choice.addEventListener('click', () => {
    choices.forEach(item => item.setAttribute('aria-pressed', String(item === choice)));
    if (!ready) return;
    setUp(Number(choice.dataset.beams));
    draw();
  }));

  const counts = [...document.querySelectorAll('[data-flames]')];
  counts.forEach(choice => choice.addEventListener('click', () => {
    counts.forEach(item => item.setAttribute('aria-pressed', String(item === choice)));
    flames = ALL.slice(0, Number(choice.dataset.flames));
    picked = 0;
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

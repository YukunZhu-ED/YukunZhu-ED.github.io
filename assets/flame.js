// Fire for the demos. Flame.draw paints a burning jet: small glowing puffs leave the burner, sway, cool from white to red and
// break off, while uneven gusts make the whole flame leap and shrink. Everything follows from the time, so nothing is stored.
window.Flame = (() => {
  const hash = n => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  // Smooth random numbers from 0 to 1 along t
  const noise = (t, seed = 0) => { const k = Math.floor(t), f = t - k, s = f * f * (3 - 2 * f); return hash(k + seed * 57) * (1 - s) + hash(k + 1 + seed * 57) * s; };
  // Slow swell and quick leaps together, about 1 on average
  const gust = (now, seed = 0) => .55 + .45 * noise(now / 420, seed) + .45 * noise(now / 115, seed + 9);
  const puff = (r, g, b) => {
    const sprite = document.createElement('canvas'), c = Object.assign(sprite, {width: 48, height: 48}).getContext('2d'), fade = c.createRadialGradient(24, 24, 0, 24, 24, 24);
    fade.addColorStop(0, `rgba(${r},${g},${b},1)`);
    fade.addColorStop(.4, `rgba(${r},${g},${b},.5)`);
    fade.addColorStop(1, `rgba(${r},${g},${b},0)`);
    c.fillStyle = fade;
    c.fillRect(0, 0, 48, 48);
    return sprite;
  };
  const HUES = [[255, 246, 208], [255, 214, 110], [255, 158, 54], [240, 92, 30], [176, 40, 18]].map(hue => puff(...hue));
  // From (x, y) towards `angle`; `rise` bends the flame upwards, `heat` from 0 to 1 sets how strongly it burns
  function draw(c, x, y, {length, width, angle = 0, rise = 0, heat = 1, seed = 0, now = 0, count = 30}) {
    if (heat < .03) return;
    const leap = gust(now, seed), far = length * (.45 + .55 * heat) * (.62 + .42 * leap), cos = Math.cos(angle), sin = Math.sin(angle);
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let n = 0; n < count; n++) {
      const pace = 420 + 380 * hash(n + seed * 31), run = now / pace + hash(n * 7 + seed), t = run % 1, life = Math.floor(run), own = hash(life * 3.7 + n * 11 + seed);
      const reach = far * (.06 + t * (.72 + .5 * own)), sway = width * ((own - .5) * (.35 + .75 * t) + .55 * t * (noise(now / 170 + t * 2.2, seed + 3) - .5) * 2);
      const size = width * (.2 + .42 * Math.sin(Math.PI * Math.min(1, t * 1.15 + .1))) * (1.1 - .55 * t);
      const px = x + reach * cos - sway * sin, py = y + reach * sin + sway * cos - rise * t * t;
      c.globalAlpha = Math.max(0, Math.min(1, Math.min(1, t * 7 + .25) * (1 - t) ** .8 * (.3 + .5 * heat) * (.55 + .55 * leap) * .6));
      c.drawImage(HUES[Math.min(4, Math.floor(.55 + t * 3.7 + own * .9 + (1 - heat) * 1.2))], px - size, py - size, 2 * size, 2 * size);
    }
    c.restore();
  }
  return {noise, gust, draw};
})();

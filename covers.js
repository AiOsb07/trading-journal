// Generated cover art. Same style + seed + paint always draws the same cover.
const W = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/';
export const CARS = {
  blue: { name: 'Frozen blue', credit: 'OWS Photography, CC BY 4.0', pos: '50% 46%', url: W + 'b/b3/BMW_M4_Competition_%28G82%29_Washington_DC_Metro_Area%2C_USA_%281%29.jpg/1920px-BMW_M4_Competition_%28G82%29_Washington_DC_Metro_Area%2C_USA_%281%29.jpg' },
  black: { name: 'Matte black', credit: 'OWS Photography, CC BY 4.0', pos: '50% 62%', url: W + '0/01/BMW_M4_Competition_%28G82%29_Greater_Toronto_Area%2C_Canada_%281%29.jpg/1920px-BMW_M4_Competition_%28G82%29_Greater_Toronto_Area%2C_Canada_%281%29.jpg' },
  rear: { name: 'Night blue, rear', credit: 'OWS Photography, CC BY 4.0', pos: '50% 55%', url: W + '7/78/BMW_M4_Competition_%28G82%29_Washington_DC_Metro_Area%2C_USA_%282%29.jpg/1920px-BMW_M4_Competition_%28G82%29_Washington_DC_Metro_Area%2C_USA_%282%29.jpg' },
};
// [shadow, body, highlight, paper]
export const PAINTS = {
  'Portimao Blue': ['#081226', '#1d43a0', '#78a8ff', '#f3efe4'],
  'Sao Paulo Yellow': ['#17140a', '#927d0c', '#ffdc33', '#f8f4e2'],
  'Isle of Man Green': ['#041c18', '#0c6a5a', '#45d6b4', '#f1f0e2'],
  'Toronto Red': ['#1f0609', '#971523', '#ff5a50', '#f8ece2'],
  'Sepang Bronze': ['#1b1009', '#80491f', '#eba25a', '#f8eddf'],
  'Brooklyn Grey': ['#121418', '#4a515c', '#c0c7d1', '#f4f5f6'],
};
export const STYLES = { m4: 'M4', trails: 'Night run', candles: 'Candles', ridge: 'Ridgeline', grille: 'Grille', circuit: 'Circuit', sun: 'Halftone' };

const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const cache = {};
const loadCar = k => cache[k] ||= new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = CARS[k].url; });
const grad = (c, x0, y0, x1, y1, ...s) => { const g = c.createLinearGradient(x0, y0, x1, y1); s.forEach((v, i) => g.addColorStop(i / (s.length - 1), v)); return g; };

const art = {
  trails(c, r, [a, b, h, p]) {
    c.fillStyle = grad(c, 0, 0, 0, 800, a, b, a); c.fillRect(0, 0, 600, 800);
    const vx = 150 + r() * 300, vy = 250 + r() * 90, bend = (r() - .5) * 520;
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 90; i++) {
      const left = r() < .5, x = vx + (left ? -1 : 1) * (40 + r() * 620);
      c.strokeStyle = left ? h : (r() < .25 ? p : b); c.globalAlpha = .12 + r() * .5;
      c.lineWidth = .6 + r() * r() * 9; c.beginPath(); c.moveTo(vx, vy);
      c.quadraticCurveTo(vx + bend * (.5 + r() * .12), vy + 170, x, 830); c.stroke();
    }
    c.globalAlpha = 1;
  },
  candles(c, r, [a, b, h, p]) {
    c.fillStyle = grad(c, 0, 0, 0, 800, b, a); c.fillRect(0, 0, 600, 800);
    for (let layer = 0; layer < 3; layer++) {
      const w = 18 + layer * 17; let y = 340 + layer * 90 + r() * 70;
      c.globalAlpha = [.25, .5, 1][layer];
      for (let x = -10; x < 620; x += w * 1.45) {
        const d = (r() - .56) * (70 + layer * 45), y2 = Math.max(130, Math.min(640, y + d)), up = y2 < y;
        c.fillStyle = up ? h : (layer === 2 ? p : b);
        c.fillRect(x + w / 2 - 1.5, Math.min(y, y2) - 12 - r() * 40, 3, Math.abs(d) + 40 + r() * 50);
        c.fillRect(x, Math.min(y, y2), w, Math.max(8, Math.abs(y2 - y)));
        y = y2;
      }
    }
    c.globalAlpha = 1;
  },
  ridge(c, r, [a, b, h, p]) {
    c.fillStyle = grad(c, 0, 0, 0, 800, a, b); c.fillRect(0, 0, 600, 800);
    const peaks = Array.from({ length: 6 }, () => [80 + r() * 440, 25 + r() * 70, .3 + r()]), ph = r() * 9;
    for (let i = 0; i < 38; i++) {
      const y0 = 190 + i * 15; c.beginPath(); c.moveTo(-5, 810); c.lineTo(-5, y0);
      for (let x = 0; x <= 605; x += 5) {
        let z = 0; for (const [px, s, m] of peaks) z += m * Math.exp(-(((x - px - Math.sin(i / 5 + ph) * 45) / s) ** 2));
        c.lineTo(x, y0 - z * 105 * Math.sin((i + 4) / 42 * Math.PI) - Math.sin(x / 13 + i * 2) * 2);
      }
      c.lineTo(605, 810); c.closePath(); c.fillStyle = grad(c, 0, y0 - 120, 0, y0 + 60, b, a); c.fill();
      c.strokeStyle = i % 9 === 4 ? p : h; c.lineWidth = i % 9 === 4 ? 2.6 : 1.2; c.stroke();
    }
  },
  grille(c, r, [a, b, h, p]) {
    c.fillStyle = grad(c, 0, 0, 600, 800, b, a); c.fillRect(0, 0, 600, 800);
    const t = (r() - .5) * .5, n = 7 + Math.floor(r() * 5);
    c.translate(300, 380); c.rotate(t); c.scale(1.25, 1.25);
    for (const s of [-1, 1]) {
      c.save(); c.scale(s, 1); c.beginPath(); c.moveTo(14, -230); c.lineTo(190, -265); c.quadraticCurveTo(236, -262, 232, -210); c.lineTo(196, 210); c.quadraticCurveTo(188, 262, 140, 262); c.lineTo(50, 240); c.quadraticCurveTo(14, 232, 14, 190); c.closePath();
      c.fillStyle = a; c.fill(); c.save(); c.clip();
      for (let i = 0; i < n; i++) { const y = -270 + i * 550 / n; c.fillStyle = grad(c, 0, y, 0, y + 400 / n, i % 4 === 1 ? p : h, b); c.fillRect(0, y, 260, 250 / n); }
      c.restore(); c.strokeStyle = h; c.lineWidth = 5; c.stroke(); c.restore();
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  },
  circuit(c, r, [a, b, h, p]) {
    c.fillStyle = b; c.fillRect(0, 0, 600, 800);
    const n = 9, pts = Array.from({ length: n }, (_, i) => { const t = i / n * 6.283, q = 110 + r() * 190; return [300 + Math.cos(t) * q * .95, 360 + Math.sin(t) * q * 1.1]; });
    const path = () => { c.beginPath(); pts.forEach((q, i) => { const z = pts[(i + 1) % n], m = [(q[0] + z[0]) / 2, (q[1] + z[1]) / 2]; if (!i) { const l = pts[n - 1]; c.moveTo((l[0] + q[0]) / 2, (l[1] + q[1]) / 2); } c.quadraticCurveTo(q[0], q[1], m[0], m[1]); }); c.closePath(); };
    c.lineJoin = 'round';
    for (let w = 620; w > 60; w -= 40) { path(); c.lineWidth = w; c.strokeStyle = (w / 40 | 0) % 2 ? a : b; c.stroke(); }
    path(); c.lineWidth = 44; c.strokeStyle = h; c.stroke(); path(); c.lineWidth = 34; c.strokeStyle = a; c.stroke();
    path(); c.lineWidth = 4; c.strokeStyle = p; c.setLineDash([26, 18]); c.stroke(); c.setLineDash([]);
  },
  sun(c, r, [a, b, h, p]) {
    c.fillStyle = grad(c, 0, 0, 0, 800, b, a); c.fillRect(0, 0, 600, 800);
    const cx = 180 + r() * 240, cy = 270 + r() * 90, R = 190 + r() * 60, an = r() * 1.5;
    for (let i = -60; i < 60; i++) for (let j = -60; j < 60; j++) {
      const x = 300 + (i * Math.cos(an) - j * Math.sin(an)) * 13, y = 400 + (i * Math.sin(an) + j * Math.cos(an)) * 13;
      if (x < -9 || x > 609 || y < -9 || y > 809) continue;
      const d = Math.hypot(x - cx, y - cy), inn = d < R;
      const q = inn ? 1.5 + 6.5 * (1 - (y - cy + R) / (2 * R) * .85) : Math.max(0, 4.4 - (d - R) / 60);
      c.fillStyle = inn ? h : (j % 5 ? b : p); c.beginPath(); c.arc(x, y, q, 0, 7); c.fill();
    }
  },
};

export function drawCover(cv, cover) {
  const pal = PAINTS[cover.paint] || PAINTS['Portimao Blue'], r = rng(cover.seed || 1), c = cv.getContext('2d');
  cv.width = 600; cv.height = 800;
  const token = cv._t = {};
  const finish = () => {
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.fillStyle = grad(c, 0, 430, 0, 800, pal[0] + '00', pal[0] + 'ee'); c.fillRect(0, 430, 600, 370);
    c.fillStyle = grad(c, 0, 0, 0, 150, pal[0] + 'cc', pal[0] + '00'); c.fillRect(0, 0, 600, 150);
    for (let i = 0; i < 5000; i++) { c.fillStyle = r() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.08)'; c.fillRect(r() * 600, r() * 800, 1.6, 1.6); }
  };
  if (cover.style !== 'm4') { (art[cover.style] || art.trails)(c, r, pal); return finish(); }
  c.fillStyle = grad(c, 0, 0, 0, 800, pal[1], pal[0]); c.fillRect(0, 0, 600, 800);
  const keys = Object.keys(CARS), key = keys[Math.floor(r() * keys.length)], zoom = 1 + r() * .3, flip = r() < .5;
  loadCar(key).then(im => {
    if (cv._t !== token) return;
    const s = Math.max(600 / im.width, 800 / im.height) * zoom, w = im.width * s, hh = im.height * s;
    c.save(); if (flip) { c.translate(600, 0); c.scale(-1, 1); }
    c.filter = 'grayscale(1) contrast(1.35)'; c.drawImage(im, (600 - w) / 2, (800 - hh) * .5, w, hh); c.restore();
    c.globalCompositeOperation = 'multiply'; c.fillStyle = grad(c, 0, 0, 600, 800, pal[2], pal[1]); c.fillRect(0, 0, 600, 800);
    c.globalCompositeOperation = 'screen'; c.fillStyle = pal[0]; c.fillRect(0, 0, 600, 800);
    finish();
  }).catch(() => { if (cv._t === token) { art.trails(c, r, pal); finish(); } });
}
export const randomCover = () => {
  const pick = o => { const k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; };
  return { style: pick(STYLES), paint: pick(PAINTS), seed: 1 + Math.floor(Math.random() * 1e9) };
};

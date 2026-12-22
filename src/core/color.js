// Pull a luminous 4-colour palette out of album art so every element dresses in the record's colours.
import { PALETTES } from '../visual/palettes.js';

const hex = (r, g, b) =>
  '#' +
  [r, g, b]
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('');
function rgb2hsv(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn;
  let h = 0;
  if (d) {
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, mx ? d / mx : 0, mx];
}
function hsv2rgb(h, s, v) {
  const i = Math.floor(h * 6),
    f = h * 6 - i,
    p = v * (1 - s),
    q = v * (1 - f * s),
    t = v * (1 - (1 - f) * s);
  const m = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][i % 6];
  return m.map((x) => x * 255);
}

export function extractPalette(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve(null);
    const img = new Image();
    img.onload = () => {
      try {
        const N = 40,
          c = document.createElement('canvas');
        c.width = c.height = N;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, N, N);
        const px = g.getImageData(0, 0, N, N).data;
        const bins = new Map();
        for (let i = 0; i < px.length; i += 4) {
          const [h, s, v] = rgb2hsv(px[i], px[i + 1], px[i + 2]);
          const key = s < 0.18 ? 'n' + Math.floor(v * 4) : Math.floor(h * 18);
          const b = bins.get(key) || { n: 0, h: 0, s: 0, v: 0, sx: 0, sy: 0 };
          b.n++;
          b.s += s;
          b.v += v;
          b.sx += Math.cos(h * 6.283);
          b.sy += Math.sin(h * 6.283);
          bins.set(key, b);
        }
        const cand = [...bins.entries()]
          .filter(([k]) => typeof k === 'number')
          .map(([, b]) => {
            let h = Math.atan2(b.sy, b.sx) / 6.283;
            if (h < 0) h += 1;
            const s = b.s / b.n,
              v = b.v / b.n;
            return { h, s, v, score: b.n * (0.3 + s) * (0.3 + v) };
          })
          .sort((a, b) => b.score - a.score);
        // neon-ise: push saturation/value up so colours glow on a dark desktop
        const glow = (x, sMin = 0.55, v = 1) =>
          hex(...hsv2rgb(x.h, Math.max(sMin, Math.min(1, x.s * 1.25)), v));
        const picks = [];
        for (const x of cand)
          if (picks.every((p) => Math.min(Math.abs(p.h - x.h), 1 - Math.abs(p.h - x.h)) > 0.07))
            picks.push(x);
        if (!picks.length) return resolve(null); // greyscale cover → let caller fall back
        while (picks.length < 3) picks.push({ ...picks[0], h: (picks[0].h + 0.08 * picks.length) % 1 });
        const c0 = glow(picks[0], 0.5, 1),
          c1 = glow(picks[1], 0.6, 0.95),
          c2 = glow(picks[2], 0.6, 0.9);
        const ink = hex(...hsv2rgb(picks[0].h, 0.12, 1));
        const bg = hex(...hsv2rgb(picks[0].h, 0.6, 0.06));
        resolve({ name: 'Album art', bg, c: [c0, c1, c2, ink], ink });
      } catch (e) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export function resolvePalette(settings, track) {
  if (settings.colorMode === 'mono')
    return { name: 'Mono', bg: '#000000', c: ['#ffffff', '#dcdcdc', '#a9b4ff', '#ffffff'], ink: '#ffffff' };
  if (settings.colorMode === 'cover' && track?.palette) return track.palette;
  return PALETTES[settings.palette] || PALETTES.aurum;
}

// One-tap stage layouts. area = the usable screen rect {x, y, w, h}.
export const LAYOUTS = [
  { key: 'theatre', name: 'Theatre', desc: 'Halo centre stage, lyrics left, card right' },
  { key: 'minimal', name: 'Minimal', desc: 'Small card + one lyric line' },
  { key: 'lyricart', name: 'Lyric Art', desc: 'Big kinetic words, orb accent' },
  { key: 'booth', name: 'DJ Booth', desc: 'Halo, meters, karaoke line' },
  { key: 'chamber', name: 'Holo Chamber', desc: 'Whole screen becomes a 3D box with a hologram' },
  { key: 'fourd', name: '4D', desc: 'Hypercube centre stage, lyrics, edge lasers' },
  { key: 'gallery', name: 'Gallery', desc: 'Art-print poster, ferrofluid, hypercube' },
];
// Layouts replace the current rig mix so e.g. switching from 4D to
// Lyric Art doesn't leave the laser fan running behind the aurora.
function lightRig(rig) {
  return {
    enabled: true,
    preset: '',
    rigs: { neon: 0, laser: 0, heads: 0, spectrum: 0, aurora: 0, kick: 0, [rig]: 1 },
  };
}
const id = (k) => k + Math.random().toString(36).slice(2, 7);
export function layoutTemplate(key, A) {
  const R = (fx, fy, fw, fh) => ({
    x: Math.round(A.x + A.w * fx),
    y: Math.round(A.y + A.h * fy),
    w: Math.round(A.w * fw),
    h: Math.round(A.h * fh),
  });
  const sq = (cx, cy, s) => {
    const px = Math.round(A.h * s);
    return { x: Math.round(A.x + A.w * cx - px / 2), y: Math.round(A.y + A.h * cy - px / 2), w: px, h: px };
  };
  const L = (type, r) => ({ id: id(type), type, layer: 'desktop', ...r });
  switch (key) {
    case 'minimal':
      return {
        holos: [
          L('card', { x: Math.round(A.x + A.w * 0.04), y: Math.round(A.y + A.h * 0.08), w: 250, h: 320 }),
          L('lyrics', R(0.04, 0.74, 0.5, 0.16)),
        ],
        patch: {
          lyrics: { style: 'karaoke', align: 'left' },
          edge: { enabled: false },
          motion: { depth: 0.3, shake: 0.1 },
        },
      };
    case 'lyricart':
      return {
        holos: [L('lyrics', R(0.14, 0.24, 0.62, 0.46)), L('orb', sq(0.86, 0.2, 0.26))],
        patch: {
          lyrics: { style: 'stack', align: 'center', size: 1.2 },
          edge: lightRig('aurora'),
          motion: { depth: 0.6 },
        },
      };
    case 'booth':
      return {
        holos: [
          L('halo', sq(0.5, 0.48, 0.5)),
          L('vu', { x: Math.round(A.x + A.w * 0.04), y: Math.round(A.y + A.h - 300), w: 420, h: 240 }),
          L('monolith', { x: Math.round(A.x + A.w * 0.78), y: Math.round(A.y + A.h * 0.18), w: 320, h: 285 }),
          L('lyrics', R(0.25, 0.04, 0.5, 0.15)),
        ],
        patch: {
          lyrics: { style: 'karaoke', align: 'center' },
          edge: lightRig('neon'),
          motion: { depth: 0.7 },
        },
      };
    case 'chamber':
      return {
        holos: [
          L('chamber', R(0, 0, 1, 1)),
          L('lyrics', R(0.2, 0.06, 0.6, 0.2)),
          L('card', { x: Math.round(A.x + A.w * 0.82), y: Math.round(A.y + A.h * 0.62), w: 200, h: 260 }),
        ],
        patch: {
          lyrics: { style: 'karaoke', align: 'center' },
          edge: { enabled: false },
          motion: { depth: 0.8 },
          holoStyles: { chamber: 'room' },
        },
      };
    case 'fourd':
      return {
        holos: [
          L('tesseract', sq(0.5, 0.48, 0.66)),
          L('lyrics', R(0.03, 0.62, 0.34, 0.3)),
          L('card', { x: Math.round(A.x + A.w * 0.83), y: Math.round(A.y + A.h * 0.08), w: 220, h: 286 }),
        ],
        patch: {
          lyrics: { style: 'stack', align: 'left' },
          edge: lightRig('laser'),
          motion: { depth: 0.6 },
          holoStyles: { tesseract: 'neon' },
        },
      };
    case 'gallery': {
      const ph = Math.round(A.h * 0.8),
        pw = Math.round(ph / 1.414);
      return {
        holos: [
          L('poster', { x: Math.round(A.x + A.w * 0.05), y: Math.round(A.y + A.h * 0.1), w: pw, h: ph }),
          L('ferro', sq(0.55, 0.52, 0.5)),
          L('tesseract', sq(0.85, 0.5, 0.32)),
          L('lyrics', R(0.62, 0.05, 0.36, 0.2)),
        ],
        patch: {
          lyrics: { style: 'karaoke', align: 'left' },
          edge: { enabled: false },
          motion: { depth: 0.5 },
          holoStyles: { poster: 'swiss', ferro: 'chrome' },
        },
      };
    }
    default:
      return {
        holos: [
          L('halo', sq(0.52, 0.45, 0.56)),
          L('lyrics', R(0.03, 0.3, 0.3, 0.3)),
          L('card', {
            x: Math.round(A.x + A.w * 0.79),
            y: Math.round(A.y + A.h * 0.24),
            w: Math.round(A.w * 0.15),
            h: Math.round(A.w * 0.15 * 1.3),
          }),
        ],
        patch: {
          lyrics: { style: 'stack', align: 'left', size: 1 },
          edge: lightRig('spectrum'),
          motion: { depth: 0.8 },
        },
      };
  }
}

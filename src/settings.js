export const DEFAULTS = {
  version: 2,
  palette: 'ultraviolet',
  colorMode: 'cover', // cover | palette | mono
  quality: 'high',
  fps: 60,
  sensitivity: 1,
  motion: { reactivity: 1, speed: 1, glow: 0.9, holo: 0.5, shake: 0.25, depth: 0.6 },
  lyrics: { style: 'stack', font: 'grotesk', size: 1, align: 'left', offset: 0, outline: true },
  holoStyles: { halo: 'rays', card: 'tilt', orb: 'hologram' },
  holos: [], // [{ id, type, x, y, w, h, layer: 'desktop'|'float' }]
  edit: false,
  hidden: false,
  edgeAllDisplays: false,
  edge: {
    enabled: false,
    preset: 'club',
    rigs: { neon: 1, laser: 0.8, heads: 0, spectrum: 0, aurora: 0, kick: 0 },
    intensity: 0.9,
    reach: 0.15,
    speed: 1,
    sides: { top: true, bottom: true, left: true, right: true },
    strobe: false,
    cue: true,
  },
  sourceSpec: { type: 'demo' },
  auddToken: '',
  autoIdentify: false,
  deck: { expanded: false, tab: 'elements', x: null, y: null, visible: true, mode: 'float' },
  openAtLogin: false,
  batterySaver: true,
  firstRun: true,
};

// Objects merge recursively. A new layout always replaces the entire list of pieces.
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export function merge(base, patch) {
  const out = { ...base };
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    out[key] = isRecord(value) && isRecord(base[key]) ? merge(base[key], value) : value;
  }
  return out;
}

export const HOLO_TYPES = [
  {
    type: 'halo',
    name: 'Cover Halo',
    desc: 'Album art ringed by the spectrum',
    size: [520, 520],
    square: true,
  },
  { type: 'lyrics', name: 'Live Lyrics', desc: 'Kinetic, beat-synced words', size: [680, 380] },
  { type: 'card', name: 'Holo Card', desc: 'Album art as a hologram', size: [360, 460] },
  { type: 'orb', name: 'Holo Orb', desc: 'Wireframe light sculpture', size: [420, 420], square: true },
  { type: 'vu', name: 'Analog VU', desc: 'Onyx & brass needle', size: [440, 250] },
  { type: 'monolith', name: 'Monolith', desc: 'Poster tempo meter', size: [360, 320] },
  {
    type: 'tesseract',
    name: 'Hypercube',
    desc: 'A 4D cube folding through hyperspace',
    size: [520, 520],
    square: true,
  },
  { type: 'chamber', name: 'Holo Chamber', desc: 'Your screen as a deep 3D glass box', size: [1100, 700] },
  {
    type: 'ferro',
    name: 'Ferrofluid',
    desc: 'Liquid metal spikes, one per band',
    size: [480, 480],
    square: true,
  },
  { type: 'poster', name: 'The Single', desc: 'A live art-print poster of the song', size: [420, 594] },
];
export const HOLO_STYLES = {
  halo: ['rays', 'bars', 'dots', 'wave'],
  card: ['tilt', 'glitch', 'vinyl'],
  orb: ['hologram', 'prism', 'mono'],
  tesseract: ['neon', 'glass', 'mono'],
  chamber: ['room', 'glass', 'void'],
  ferro: ['chrome', 'obsidian', 'gold'],
  poster: ['swiss', 'duotone', 'brutal'],
};

import '../style.css';
import '../ui/deck.css';
import { AudioEngine } from '../audio/engine.js';
import { Brain } from '../core/brain.js';
import { Client, loop } from '../core/client.js';
import { mountHolo } from '../holo/host.js';
import { mountDeck } from '../ui/deck.js';
import { EdgeLights } from '../visual/edge.js';
import { DEFAULTS, merge, HOLO_TYPES } from '../settings.js';
import { layoutTemplate } from '../layouts.js';

// ---------- settings (per-browser convenience)
let S = DEFAULTS;
try {
  const saved = JSON.parse(localStorage.getItem('aurum.v2') || 'null');
  if (saved) S = merge(DEFAULTS, saved);
} catch (e) {}
const hp = new URLSearchParams(location.hash.slice(1));
if (hp.has('reset')) S = merge(DEFAULTS, {});
if (hp.get('style')) S = merge(S, { lyrics: { style: hp.get('style') } });
if (hp.get('font')) S = merge(S, { lyrics: { font: hp.get('font') } });
if (hp.get('halo')) S = merge(S, { holoStyles: { halo: hp.get('halo') } });
if (hp.get('tab')) S = merge(S, { deck: { expanded: true, tab: hp.get('tab') } });
if (hp.has('edit')) S = merge(S, { edit: hp.get('edit') === '1' });
if (hp.has('edge')) S = merge(S, { edge: { enabled: hp.get('edge') === '1' } });
if (hp.get('rigs')) {
  const r = { neon: 0, laser: 0, heads: 0, spectrum: 0, aurora: 0, kick: 0 };
  hp.get('rigs')
    .split(',')
    .forEach((k) => (r[k] = 1));
  S = merge(S, { edge: { enabled: true, rigs: r } });
}
if (hp.get('reach')) S = merge(S, { edge: { reach: +hp.get('reach') } });
if (hp.get('layout')) S = merge(S, { _layout: hp.get('layout') });
if (hp.get('quality')) S = merge(S, { quality: hp.get('quality') });

const L = { settings: [], features: [], track: [], clock: [], status: [], identify: [] };
const emit = (ch, d) => (L[ch] || []).forEach((f) => f(d));
const save = () => {
  try {
    localStorage.setItem('aurum.v2', JSON.stringify(S));
  } catch (e) {}
};
function patch(p) {
  S = merge(S, p);
  save();
  emit('settings', S);
}

// ---------- DOM
document.body.innerHTML = `<div class="web-wall"></div>
  <canvas class="web-edge"></canvas><div id="holos"></div><div class="web-deck" id="deck"></div>`;
const wall = document.querySelector('.web-wall');
const defaultWall =
  'radial-gradient(120% 90% at 85% 10%, #3b4fd8 0%, transparent 55%), radial-gradient(90% 80% at 10% 100%, #c2367a 0%, transparent 60%), radial-gradient(70% 60% at 50% 50%, #1a1036 0%, #07060d 100%)';
let wallpaperUrl;
wall.style.background = hp.get('wall') ? `url("${hp.get('wall')}") center/cover` : defaultWall;
// drop an image anywhere to preview on your own wallpaper
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (event) => {
  event.preventDefault();
  const file = event.dataTransfer.files[0];
  if (!file?.type.startsWith('image/')) return;
  if (wallpaperUrl) URL.revokeObjectURL(wallpaperUrl);
  wallpaperUrl = URL.createObjectURL(file);
  wall.style.background = `url("${wallpaperUrl}") center/cover`;
});

// ---------- engine + brain
const eng = new AudioEngine();
eng.sensitivity = S.sensitivity;
eng.onStatus = (status) => emit('status', status);
const brain = new Brain({ engine: eng, settings: S, emit });
L.settings.push((s) => {
  eng.sensitivity = s.sensitivity;
  brain.setSettings(s);
});

const bus = {
  isDesktop: false,
  platform: 'web',
  getSettings: async () => S,
  getTrack: async () => brain.track,
  patch,
  onSettings: (cb) => L.settings.push(cb),
  onFeatures: (cb) => L.features.push(cb),
  onTrack: (cb) => L.track.push(cb),
  onClock: (cb) => L.clock.push(cb),
  onStatus: (cb) => L.status.push(cb),
  onIdentify: (cb) => L.identify.push(cb),
  onNotice: () => {},
  async action(name, arg) {
    switch (name) {
      case 'setSource': {
        const status = await eng.setSource(arg);
        emit('status', status);
        return status;
      }
      case 'listInputs':
        return eng.listInputs();
      case 'pickFile':
        return new Promise((res) => {
          const i = document.createElement('input');
          i.type = 'file';
          i.accept = 'audio/*';
          i.oncancel = () => res(null);
          i.onchange = () => {
            const f = i.files[0];
            res(f ? { url: URL.createObjectURL(f), name: f.name } : null);
          };
          i.click();
        });
      case 'search':
        return brain.search(arg);
      case 'identify':
        return brain.identify();
      case 'tapSync':
        return brain.tapSync();
      case 'nudge':
        return brain.nudge(arg);
      case 'addHolo':
        return addHolo(arg);
      case 'removeHolo':
        return patch({ holos: S.holos.filter((h) => h.id !== arg) });
      case 'updateHolo':
        return patch({ holos: S.holos.map((h) => (h.id === arg.id ? { ...h, ...arg.patch } : h)) });
      case 'control':
        if (arg === 'playpause' && brain.track) {
          const t = brain.track;
          t.position = brain.now();
          t.at = Date.now();
          t.playing = !t.playing;
          emit('clock', { id: t.id, position: t.position, at: t.at, playing: t.playing });
        }
        return;
    }
  },
};

// ---------- holos as floating, draggable pieces
function addHolo(type, pos) {
  const info = HOLO_TYPES.find((x) => x.type === type) || HOLO_TYPES[0];
  const n = S.holos.length,
    [w, h] = info.size;
  const cfg = {
    id: 'h' + Date.now().toString(36) + n,
    type,
    x: pos?.x ?? Math.round(innerWidth / 2 - w / 2 + n * 28),
    y: pos?.y ?? Math.round(innerHeight / 2 - h / 2 + n * 28),
    w,
    h,
    layer: 'desktop',
  };
  patch({ holos: [...S.holos, cfg] });
}
if (!S.holos.length && (S.firstRun || hp.has('reset'))) {
  const W = innerWidth,
    H = innerHeight,
    hs = Math.min(560, H * 0.72);
  S = merge(S, {
    firstRun: false,
    holos: [
      {
        id: 'h-halo',
        type: 'halo',
        x: Math.round(W * 0.56 - hs / 2),
        y: Math.round(H * 0.47 - hs / 2),
        w: hs,
        h: hs,
        layer: 'desktop',
      },
      {
        id: 'h-ly',
        type: 'lyrics',
        x: Math.round(W * 0.03),
        y: Math.round(H * 0.3),
        w: Math.round(W * 0.36),
        h: Math.round(H * 0.34),
        layer: 'desktop',
      },
    ],
  });
  save();
}

const client = new Client(bus);
const mounted = new Map();
function syncHolos() {
  const host = document.querySelector('#holos');
  for (const [id, m] of mounted)
    if (!S.holos.find((h) => h.id === id)) {
      m.el.dispose();
      m.box.remove();
      mounted.delete(id);
    }
  for (const cfg of S.holos) {
    let m = mounted.get(cfg.id);
    if (!m) {
      const box = document.createElement('div');
      box.className = 'web-holo';
      host.appendChild(box);
      const inner = document.createElement('div');
      box.appendChild(inner);
      const el = mountHolo(inner, client, cfg, {
        isDesktop: false,
        patch,
        remove: (id) => bus.action('removeHolo', id),
        update: (id, p) => bus.action('updateHolo', { id, patch: p }),
        resize: (w, h) => {
          box.style.width = w + 'px';
          box.style.height = h + 'px';
          m.size = [w, h];
        },
        resizeEnd: () =>
          m.size && bus.action('updateHolo', { id: cfg.id, patch: { w: m.size[0], h: m.size[1] } }),
        centerNorm: () => [
          ((box.offsetLeft + box.offsetWidth / 2) / innerWidth) * 2 - 1,
          ((box.offsetTop + box.offsetHeight / 2) / innerHeight) * 2 - 1,
        ],
      });
      m = { box, el };
      mounted.set(cfg.id, m);
      // drag in arrange mode
      const chrome = inner.querySelector('.holo-chrome');
      chrome.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button, .hx-grip')) return;
        const sx = e.clientX - box.offsetLeft,
          sy = e.clientY - box.offsetTop;
        chrome.setPointerCapture(e.pointerId);
        const mv = (ev) => {
          box.style.left = ev.clientX - sx + 'px';
          box.style.top = ev.clientY - sy + 'px';
        };
        const up = () => {
          chrome.removeEventListener('pointermove', mv);
          chrome.removeEventListener('lostpointercapture', up);
          bus.action('updateHolo', { id: cfg.id, patch: { x: box.offsetLeft, y: box.offsetTop } });
        };
        chrome.addEventListener('pointermove', mv);
        chrome.addEventListener('lostpointercapture', up);
      });
    }
    Object.assign(m.box.style, {
      left: cfg.x + 'px',
      top: cfg.y + 'px',
      width: cfg.w + 'px',
      height: cfg.h + 'px',
    });
  }
}

// ---------- edge lights (inside the page)
const edgeCv = document.querySelector('.web-edge');
let edge;
function applyRoom() {
  const enabled = S.edge.enabled && !S.hidden;
  edgeCv.style.display = enabled ? '' : 'none';
  if (enabled) {
    edge ??= new EdgeLights(edgeCv);
    edge.setPaletteObj(client.palette);
    edge.setOptions(client.S.edge, client.S.quality);
  }
  document.querySelector('#holos').style.display = S.hidden ? 'none' : '';
}

client.ready().then(() => {
  if (S._layout) {
    const Lt = layoutTemplate(S._layout, { x: 0, y: 0, w: innerWidth, h: innerHeight });
    S = merge(S, { ...Lt.patch, holos: Lt.holos, _layout: null });
    client.S = merge(DEFAULTS, S);
  }
  syncHolos();
  applyRoom();
  client.on(() => {
    syncHolos();
    applyRoom();
  });
  mountDeck(document.querySelector('#deck'), client, bus).render();
  let lastLine = -2;
  loop(
    (dt, t) => {
      const f = eng.tick(dt);
      emit('features', f);
      if (edge && S.edge.enabled && !S.hidden) {
        edge.setFeatures(f);
        edge.frame(dt);
        const li = client.lineIndex();
        if (li !== lastLine) {
          if (lastLine !== -2 && li >= 0) edge.triggerCue();
          lastLine = li;
        }
      }
      if (!S.hidden) for (const m of mounted.values()) m.el.frame(dt, t);
    },
    () => S.fps
  );
});
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'e') patch({ edit: !S.edit });
  if (e.key === 'f')
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
});

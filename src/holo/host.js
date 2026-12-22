// Mounts one holo element + its "arrange mode" chrome (outline, toolbar, resize grip).
import { disposeScene } from './gl.js';
import { Halo } from './halo.js';
import { Lyrics } from './lyrics.js';
import { HoloCard } from './card.js';
import { HoloOrb } from './orb.js';
import { Hypercube } from './tesseract.js';
import { HoloChamber } from './chamber.js';
import { Ferrofluid } from './ferro.js';
import { Poster } from './poster.js';
import { VUMeter, MonolithMeter } from '../ui/widgets.js';
import { HOLO_TYPES, HOLO_STYLES } from '../settings.js';
import { ICON } from '../ui/icons.js';

class Meter {
  constructor(root, client, Kind) {
    this.c = client;
    const cv = document.createElement('canvas');
    cv.className = 'holo-canvas';
    root.appendChild(cv);
    this.m = new Kind(cv);
  }
  frame(dt) {
    this.m.setPalette(this.c.palette);
    this.m.frame(
      {
        ...this.c.f,
        ...this.c.a,
        level: this.c.a.level,
        beatCount: this.c.f?.beatCount ?? 0,
        bpm: this.c.a.bpm,
        spectrum: this.c.a.spectrum,
      },
      dt
    );
  }
}

export function mountHolo(container, client, cfg, api) {
  container.classList.add('holo', 'holo-' + cfg.type);
  const body = document.createElement('div');
  body.className = 'holo-body';
  container.appendChild(body);
  const Ctor = {
    halo: Halo,
    lyrics: Lyrics,
    card: HoloCard,
    orb: HoloOrb,
    tesseract: Hypercube,
    chamber: HoloChamber,
    ferro: Ferrofluid,
    poster: Poster,
  }[cfg.type];
  const el = Ctor
    ? new Ctor(body, client)
    : new Meter(body, client, cfg.type === 'monolith' ? MonolithMeter : VUMeter);

  const info = HOLO_TYPES.find((x) => x.type === cfg.type) || { name: cfg.type };
  const chrome = document.createElement('div');
  chrome.className = 'holo-chrome';
  const styles = HOLO_STYLES[cfg.type];
  chrome.innerHTML = `<div class="hx-bar">
      <span class="hx-name">${info.name}</span>
      ${styles ? `<button class="hx-style" title="Style">${ICON.sparkle}<span></span></button>` : ''}
      ${api.isDesktop ? `<button class="hx-layer" title="Where it lives"><span></span></button>` : ''}
      ${api.fill ? `<button class="hx-fill" title="Fill the whole screen / back to previous size"><span>⤢ Full screen</span></button>` : ''}
      <button class="hx-del" title="Remove">${ICON.close}</button></div>
    <div class="hx-grip" title="Resize">${ICON.grip}</div>`;
  container.appendChild(chrome);
  const styleBtn = chrome.querySelector('.hx-style'),
    layerBtn = chrome.querySelector('.hx-layer');
  const paint = () => {
    const S = client.S;
    container.classList.toggle('editing', !!S.edit);
    if (styleBtn) styleBtn.querySelector('span').textContent = S.holoStyles?.[cfg.type] || styles[0];
    if (layerBtn)
      layerBtn.querySelector('span').textContent =
        (cfg.layer || 'desktop') === 'desktop' ? 'On wallpaper' : 'Floating';
  };
  const unsubscribe = client.on(paint);
  paint();
  styleBtn?.addEventListener('click', () => {
    const cur = client.S.holoStyles?.[cfg.type] || styles[0];
    api.patch({ holoStyles: { [cfg.type]: styles[(styles.indexOf(cur) + 1) % styles.length] } });
  });
  layerBtn?.addEventListener('click', () => {
    cfg.layer = (cfg.layer || 'desktop') === 'desktop' ? 'float' : 'desktop';
    api.update(cfg.id, { layer: cfg.layer });
    paint();
  });
  chrome.querySelector('.hx-del').addEventListener('click', () => api.remove(cfg.id));
  const fillBtn = chrome.querySelector('.hx-fill');
  fillBtn?.addEventListener('click', async () => {
    const on = await api.fill();
    fillBtn.querySelector('span').textContent = on ? '⤡ Smaller' : '⤢ Full screen';
  });
  // resize grip (custom: transparent windows can't use native edges)
  const grip = chrome.querySelector('.hx-grip');
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    grip.setPointerCapture(e.pointerId);
    const sx = e.screenX,
      sy = e.screenY,
      w0 = container.clientWidth,
      h0 = container.clientHeight,
      square = info.square;
    const move = (ev) => {
      let w = Math.max(160, w0 + ev.screenX - sx),
        h = Math.max(120, h0 + ev.screenY - sy);
      if (square) w = h = Math.max(w, h);
      api.resize(w, h);
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('lostpointercapture', up);
      api.resizeEnd?.();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('lostpointercapture', up);
  });
  // Theatre depth: every piece turns slightly toward the centre of the screen, sways, and is pushed by the kick,
  // so the whole desktop reads like one curved stage rather than flat stickers.
  const phase = Math.random() * 6.28;
  return {
    dispose() {
      unsubscribe();
      disposeScene(el);
    },
    frame(dt, t) {
      const D = client.S.motion?.depth ?? 0;
      if (D > 0.01 && cfg.type !== 'chamber') {
        const [nx, ny] = api.centerNorm ? api.centerNorm() : [0, 0],
          p = client.a.pulse;
        const ry = -nx * 16 * D + Math.sin(t * 0.25 + phase) * 2.2 * D,
          rx = ny * 7 * D + Math.cos(t * 0.21 + phase) * 1.2 * D;
        body.style.transform = `perspective(1400px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) translateZ(${(p * 26 * D).toFixed(1)}px)`;
      } else if (body.style.transform) body.style.transform = '';
      el.frame(dt, t);
    },
  };
}

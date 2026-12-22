// Holo Card — the album art as a floating hologram: 3D tilt, scanlines, RGB split, glitch slices on drops.
export class HoloCard {
  constructor(root, client) {
    this.c = client;
    this.root = root;
    root.classList.add('hc');
    root.innerHTML = `<div class="hc-scene"><div class="hc-card">
        <div class="hc-img hc-base"></div><div class="hc-img hc-r"></div><div class="hc-img hc-b"></div>
        <div class="hc-slices"><i></i><i></i><i></i></div>
        <div class="hc-sheen"></div><div class="hc-scan"></div><div class="hc-edge"></div>
      </div><div class="hc-meta"><b></b><span></span></div></div>`;
    this.card = root.querySelector('.hc-card');
    this.imgs = [...root.querySelectorAll('.hc-img, .hc-slices i')];
    this.slices = [...root.querySelectorAll('.hc-slices i')];
    this.meta = root.querySelector('.hc-meta');
    this.art = null;
    this.glitch = 0;
    this.spin = 0;
  }
  frame(dt, t) {
    const a = this.c.a,
      S = this.c.S,
      M = S.motion,
      P = this.c.palette,
      tr = this.c.track,
      style = S.holoStyles?.card || 'tilt';
    const art = tr?.art || '';
    if (art !== this.art) {
      this.art = art;
      this.imgs.forEach(
        (e) =>
          (e.style.backgroundImage = art ? `url("${art}")` : `linear-gradient(135deg, ${P.c[0]}, ${P.c[2]})`)
      );
    }
    if (this.meta._k !== tr?.id) {
      this.meta._k = tr?.id;
      this.meta.querySelector('b').textContent = tr?.title || '';
      this.meta.querySelector('span').textContent = tr?.artist || '';
    }
    const sp = M.speed,
      p = a.pulse * M.reactivity;
    let rx = Math.sin(t * 0.6 * sp) * 9 - p * 5,
      ry = Math.cos(t * 0.45 * sp) * 14,
      rz = 0;
    if (style === 'vinyl') {
      this.spin += dt * (0.4 + a.bass) * sp;
      ry = 0;
      rx = 8;
      rz = (this.spin * 57.3) % 360;
      this.card.classList.add('round');
    } else this.card.classList.remove('round');
    this.card.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${(1 + p * 0.04).toFixed(4)})`;
    const split = (1 + p * 6) * M.holo;
    this.root.style.setProperty('--split', split.toFixed(2) + 'px');
    this.root.style.setProperty('--glow', P.c[0]);
    this.root.style.setProperty('--ink', P.ink);
    this.root.style.setProperty('--g', M.glow);
    this.root.style.setProperty('--sheen', (((t * 0.15 * sp) % 1) * 200 - 50).toFixed(1) + '%');
    // glitch slices on strong beats
    if ((style === 'glitch' && a.beat) || (a.beat && a.bass > 0.85 && M.holo > 0.4)) this.glitch = 1;
    this.glitch *= Math.exp(-dt * 9);
    this.slices.forEach((s, i) => {
      const on = this.glitch > 0.05;
      s.style.opacity = on ? 1 : 0;
      if (on) {
        const y = (Math.sin(t * 50 + i * 7) * 0.5 + 0.5) * 80;
        s.style.clipPath = `inset(${y.toFixed(1)}% 0 ${(100 - y - 4 - i * 3).toFixed(1)}% 0)`;
        s.style.transform = `translateX(${((Math.random() - 0.5) * 24 * this.glitch).toFixed(1)}px)`;
      }
    });
  }
}

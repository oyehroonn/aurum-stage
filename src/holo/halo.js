// Cover Halo — album art floating in a luminous ring of spectrum rays. Transparent, so it reads as a
// holographic cut-out sitting on your own wallpaper.
const TAU = Math.PI * 2;

export class Halo {
  constructor(root, client) {
    this.c = client;
    this.cv = document.createElement('canvas');
    this.cv.className = 'holo-canvas';
    root.appendChild(this.cv);
    this.g = this.cv.getContext('2d');
    this.glow = document.createElement('canvas');
    this.gg = this.glow.getContext('2d');
    this.img = null;
    this.artSrc = null;
    this.rot = 0;
    this.sparks = [];
    this.smooth = new Float32Array(160);
  }
  _art() {
    const src = this.c.track?.art;
    if (src === this.artSrc) return;
    this.artSrc = src;
    this.img = null;
    if (!src) return;
    const image = new Image();
    image.onload = () => {
      if (this.artSrc === src) this.img = image;
    };
    image.src = src;
  }
  frame(dt, t) {
    this._art();
    const a = this.c.a,
      S = this.c.S,
      M = S.motion,
      P = this.c.palette,
      style = S.holoStyles?.halo || 'rays';
    const dpr = Math.min(window.devicePixelRatio || 1, 2),
      W = this.cv.clientWidth,
      H = this.cv.clientHeight;
    if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) {
      this.cv.width = this.glow.width = Math.round(W * dpr);
      this.cv.height = this.glow.height = Math.round(H * dpr);
    }
    const g = this.g,
      gg = this.gg;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    gg.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    gg.clearRect(0, 0, W, H);
    const cx = W / 2,
      cy = H / 2,
      base = Math.min(W, H);
    const pulse = a.pulse * (0.6 + 0.4 * M.reactivity);
    const R = base * 0.2 * (1 + pulse * 0.035 + a.bass * 0.02);
    const gap = base * 0.018;
    const maxLen = base * 0.23;

    // luminous backlight (the soft bloom behind the record)
    const bl = g.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 2.4);
    bl.addColorStop(0, hexA(P.c[3], 0.55 * M.glow * (0.55 + a.level * 0.6)));
    bl.addColorStop(0.35, hexA(P.c[0], 0.18 * M.glow * (0.5 + a.level)));
    bl.addColorStop(1, hexA(P.c[0], 0));
    g.fillStyle = bl;
    g.beginPath();
    g.arc(cx, cy, R * 2.4, 0, TAU);
    g.fill();

    // ray geometry: mirrored so the ring is symmetric, bass at the top
    const N = style === 'bars' ? 72 : style === 'dots' ? 64 : 150;
    this.rot += dt * 0.05 * M.speed;
    for (let i = 0; i < N; i++) {
      const k = i / N,
        m = k < 0.5 ? k * 2 : (1 - k) * 2;
      const x = m * 56,
        i0 = Math.floor(x),
        fr = x - i0;
      const v = (a.spectrum[i0] || 0) * (1 - fr) + (a.spectrum[Math.min(63, i0 + 1)] || 0) * fr;
      this.smooth[i] += (v - this.smooth[i]) * Math.min(1, dt * 22);
    }
    const val = (i) => this.smooth[i];
    const ang = (i) => -Math.PI / 2 + (i / N) * TAU + this.rot * (style === 'rays' ? 0 : 1);
    const draw = (ctx, ox, color, alpha, widthMul) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineCap = 'round';
      if (style === 'rays' || style === 'bars') {
        ctx.lineWidth = (style === 'bars' ? base * 0.016 : base * 0.0042) * widthMul;
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          const v = val(i),
            th = ang(i),
            len = base * 0.012 + v * maxLen * (style === 'bars' ? 0.7 : 1);
          const r0 = R + gap + ox,
            r1 = r0 + len;
          ctx.moveTo(cx + Math.cos(th) * r0, cy + Math.sin(th) * r0);
          ctx.lineTo(cx + Math.cos(th) * r1, cy + Math.sin(th) * r1);
        }
        ctx.stroke();
      } else if (style === 'dots') {
        for (let i = 0; i < N; i++) {
          const v = val(i),
            th = ang(i),
            rings = 9;
          for (let j = 0; j < rings; j++) {
            const lit = v * rings > j;
            if (!lit && j > 0) continue;
            const rr = R + gap + ox + j * base * 0.024;
            ctx.globalAlpha = alpha * (lit ? 1 - j / (rings + 2) : 0.25);
            ctx.beginPath();
            ctx.arc(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr, base * 0.0042 * widthMul, 0, TAU);
            ctx.fill();
          }
        }
      } else {
        // wave
        for (let layer = 0; layer < 3; layer++) {
          ctx.lineWidth = base * 0.004 * widthMul * (layer === 0 ? 1.4 : 0.8);
          ctx.globalAlpha = alpha * (1 - layer * 0.28);
          ctx.beginPath();
          for (let i = 0; i <= N; i++) {
            const v = val(i % N),
              th = ang(i) + layer * 0.04;
            const r =
              R +
              gap +
              ox +
              v * maxLen * (0.8 - layer * 0.18) +
              Math.sin(th * 6 + t * 1.5 * M.speed + layer) * base * 0.006;
            const x = cx + Math.cos(th) * r,
              y = cy + Math.sin(th) * r;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
      ctx.restore();
    };
    // glow pass → blurred
    draw(gg, 0, P.c[3], 1, 2.2);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.filter = `blur(${Math.round(base * 0.018)}px)`;
    g.globalAlpha = 0.9 * M.glow;
    g.drawImage(this.glow, 0, 0, W, H);
    g.filter = 'none';
    g.restore();
    // holographic chromatic fringe
    const fr = (1 + pulse * 4) * M.holo * base * 0.004;
    g.save();
    g.globalCompositeOperation = 'lighter';
    draw(g, -fr, '#ff2a6d', 0.55 * M.holo, 1);
    draw(g, fr, '#2af5ff', 0.55 * M.holo, 1);
    g.restore();
    const grad = g.createRadialGradient(cx, cy, R, cx, cy, R + maxLen);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, P.c[3]);
    grad.addColorStop(1, P.c[0]);
    draw(g, 0, grad, 1, 1);

    // sparks thrown off on the beat
    if (a.beat)
      for (let i = 0; i < 14; i++) {
        const th = Math.random() * TAU;
        this.sparks.push({
          th,
          r: R + gap + maxLen * 0.3 * Math.random(),
          v: base * (0.25 + Math.random() * 0.5),
          life: 1,
        });
      }
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.sparks = this.sparks.filter((s) => (s.life -= dt * 1.4) > 0);
    for (const s of this.sparks) {
      s.r += s.v * dt;
      g.globalAlpha = s.life * 0.8;
      g.fillStyle = P.c[3];
      g.beginPath();
      g.arc(cx + Math.cos(s.th) * s.r, cy + Math.sin(s.th) * s.r, base * 0.003 * (0.5 + s.life), 0, TAU);
      g.fill();
    }
    g.restore();

    // the record
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, TAU);
    g.clip();
    if (this.img) {
      g.translate(cx, cy);
      if (S.holoStyles?.card === 'vinyl' || style === 'wave') g.rotate(t * 0.15 * M.speed);
      const s = R * 2 * (1.02 + pulse * 0.02);
      g.drawImage(this.img, -s / 2, -s / 2, s, s);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else {
      const f = g.createRadialGradient(cx, cy - R * 0.3, 0, cx, cy, R);
      f.addColorStop(0, P.c[3]);
      f.addColorStop(1, P.c[0]);
      g.fillStyle = f;
      g.fillRect(cx - R, cy - R, R * 2, R * 2);
    }
    // holographic sheen + scanlines
    g.globalCompositeOperation = 'screen';
    const sh = g.createLinearGradient(cx - R, cy - R + Math.sin(t * 0.7) * R, cx + R, cy + R);
    sh.addColorStop(0, 'rgba(255,255,255,0)');
    sh.addColorStop(0.45, hexA(P.c[2], 0.0));
    sh.addColorStop(0.5, hexA('#ffffff', 0.18 * M.holo + pulse * 0.1));
    sh.addColorStop(0.55, hexA(P.c[0], 0));
    sh.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sh;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `rgba(0,0,0,${0.12 * M.holo})`;
    for (let y = cy - R; y < cy + R; y += 3) g.fillRect(cx - R, y, R * 2, 1);
    const vg = g.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = vg;
    g.fillRect(cx - R, cy - R, R * 2, R * 2);
    g.restore();
    // rim light
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = base * 0.003;
    g.strokeStyle = hexA(P.c[3], 0.6 + pulse * 0.4);
    g.beginPath();
    g.arc(cx, cy, R, 0, TAU);
    g.stroke();
    g.restore();

    // title on an arc beneath
    const tr = this.c.track;
    if (tr?.title) {
      const txt = (tr.title + '  ·  ' + (tr.artist || '')).toUpperCase();
      g.save();
      g.fillStyle = hexA(P.ink, 0.75);
      g.font = `500 ${Math.max(9, base * 0.021)}px "JetBrains Mono", monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const rr = Math.min(base * 0.465, base * 0.49 - 6),
        spacing = (base * 0.024) / rr;
      const span = Math.min(Math.PI * 0.9, txt.length * spacing);
      for (let i = 0; i < txt.length; i++) {
        const th = Math.PI / 2 + span / 2 - (i + 0.5) * (span / txt.length);
        g.save();
        g.translate(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr);
        g.rotate(th - Math.PI / 2);
        g.fillText(txt[i], 0, 0);
        g.restore();
      }
      g.restore();
    }
  }
}

export function hexA(hex, a) {
  if (!hex || hex[0] !== '#') return `rgba(255,255,255,${a})`;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

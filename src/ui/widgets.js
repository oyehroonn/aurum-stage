// Canvas meter widgets: an analog VU in onyx & brass, and a Swiss-poster "Monolith" tempo meter.
import { PALETTES } from '../visual/palettes.js';

function setupCanvas(c) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = c.clientWidth,
    h = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}
const rr = (g, x, y, w, h, r) => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

export class VUMeter {
  constructor(canvas) {
    this.c = canvas;
    this.x = 0;
    this.v = 0;
    this.peak = 0;
    this.lamp = 0;
    this.lastBeat = -1;
    this.p = PALETTES.aurum;
  }
  setPalette(k) {
    this.p = typeof k === 'object' && k ? k : PALETTES[k] || PALETTES.aurum;
  }
  frame(f, dt) {
    const { g, w, h } = setupCanvas(this.c),
      p = this.p;
    // ballistics (spring-damper ≈ 300 ms VU integration)
    const target = Math.min(1.08, f.level * 0.75 + f.bass * 0.35);
    const acc = 140 * (target - this.x) - 20 * this.v;
    this.v += acc * dt;
    this.x += this.v * dt;
    this.x = Math.max(-0.02, Math.min(1.12, this.x));
    this.peak = Math.max(this.peak * Math.exp(-dt * 2.5), this.x > 0.93 ? 1 : 0);
    if (f.beatCount !== this.lastBeat) {
      this.lamp = 1;
      this.lastBeat = f.beatCount;
    }
    this.lamp *= Math.exp(-dt * 7);

    g.clearRect(0, 0, w, h);
    const pad = 6,
      R = Math.min(w, h) * 0.07;
    // bezel
    const bz = g.createLinearGradient(0, 0, 0, h);
    bz.addColorStop(0, '#3a3128');
    bz.addColorStop(0.5, '#15110d');
    bz.addColorStop(1, '#2b241d');
    rr(g, pad, pad, w - pad * 2, h - pad * 2, R);
    g.fillStyle = bz;
    g.fill();
    g.strokeStyle = p.c[0] + '88';
    g.lineWidth = 1;
    g.stroke();
    // face
    const fx = pad + 10,
      fy = pad + 10,
      fw = w - (pad + 10) * 2,
      fh = h - (pad + 10) * 2;
    const face = g.createRadialGradient(w / 2, fy + fh * 0.9, 10, w / 2, fy + fh * 0.6, fw * 0.8);
    face.addColorStop(0, '#1d1812');
    face.addColorStop(1, '#080706');
    rr(g, fx, fy, fw, fh, R * 0.6);
    g.fillStyle = face;
    g.fill();
    // backlight warmth that breathes with the beat
    const bl = g.createRadialGradient(w / 2, fy + fh * 0.75, 4, w / 2, fy + fh * 0.75, fw * 0.55);
    bl.addColorStop(
      0,
      p.c[1] +
        Math.round(30 + this.lamp * 40)
          .toString(16)
          .padStart(2, '0')
    );
    bl.addColorStop(1, '#00000000');
    g.fillStyle = bl;
    g.fill();

    // scale
    const cx = w / 2,
      cy = fy + fh * 1.02,
      rad = fh * 0.78;
    const a0 = -Math.PI / 2 - 0.82,
      a1 = -Math.PI / 2 + 0.82;
    const pos = (db) => (Math.pow(10, db / 20) - 0.1) / (Math.pow(10, 3 / 20) - 0.1);
    const ang = (t) => a0 + (a1 - a0) * t;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, rad, ang(0), ang(pos(0)));
    g.strokeStyle = p.c[0];
    g.lineWidth = 1.4;
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, rad, ang(pos(0)), ang(1));
    g.strokeStyle = '#ff3b2f';
    g.lineWidth = 5;
    g.stroke();
    const marks = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3];
    g.font = `500 ${Math.max(9, fh * 0.075)}px "JetBrains Mono", ui-monospace, monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let db = -20; db <= 3; db++) {
      const t = pos(db);
      if (t < 0) continue;
      const A = ang(t),
        major = marks.includes(db);
      const r1 = rad + 2,
        r2 = rad + (major ? fh * 0.075 : fh * 0.04);
      g.beginPath();
      g.moveTo(cx + Math.cos(A) * r1, cy + Math.sin(A) * r1);
      g.lineTo(cx + Math.cos(A) * r2, cy + Math.sin(A) * r2);
      g.strokeStyle = db > 0 ? '#ff3b2f' : p.c[0];
      g.lineWidth = major ? 1.6 : 0.8;
      g.stroke();
      if (major) {
        const r3 = rad + fh * 0.14;
        g.fillStyle = db > 0 ? '#ff5a4f' : p.ink;
        g.fillText(String(Math.abs(db)), cx + Math.cos(A) * r3, cy + Math.sin(A) * r3);
      }
    }
    // labels
    g.fillStyle = p.c[0];
    g.font = `italic 500 ${fh * 0.2}px "Bodoni Moda", "Didot", "Bodoni 72", Georgia, serif`;
    g.fillText('VU', cx, fy + fh * 0.62);
    g.font = `500 ${Math.max(8, fh * 0.055)}px "JetBrains Mono", monospace`;
    g.fillStyle = p.ink + 'aa';
    g.fillText(`AURUM  ·  ${Math.round(f.bpm || 0)} BPM`, cx, fy + fh * 0.78);
    // needle
    const A = ang(Math.max(-0.02, Math.min(1.1, this.x)));
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.7)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 3;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(A) * (rad + fh * 0.1), cy + Math.sin(A) * (rad + fh * 0.1));
    g.strokeStyle = '#f6efe2';
    g.lineWidth = 1.6;
    g.stroke();
    g.restore();
    // hub cover
    const hub = g.createLinearGradient(0, fy + fh * 0.84, 0, fy + fh);
    hub.addColorStop(0, '#2a241e');
    hub.addColorStop(1, '#0b0907');
    g.beginPath();
    g.rect(fx, fy + fh * 0.86, fw, fh * 0.14);
    g.fillStyle = hub;
    g.fill();
    // peak LED + beat lamp
    const led = (x, on, col) => {
      const r = Math.max(3, fh * 0.035);
      const gr = g.createRadialGradient(x, fy + fh * 0.93, 0, x, fy + fh * 0.93, r * 3);
      gr.addColorStop(0, on > 0.05 ? col : '#2a1a14');
      gr.addColorStop(0.35, on > 0.05 ? col + '88' : '#00000000');
      gr.addColorStop(1, '#00000000');
      g.fillStyle = gr;
      g.globalAlpha = 0.35 + on * 0.65;
      g.beginPath();
      g.arc(x, fy + fh * 0.93, r * 3, 0, 7);
      g.fill();
      g.globalAlpha = 1;
    };
    led(fx + fw * 0.88, this.peak, '#ff3b2f');
    led(fx + fw * 0.12, this.lamp, p.c[0]);
    // glass glare
    const gl = g.createLinearGradient(fx, fy, fx + fw * 0.6, fy + fh);
    gl.addColorStop(0, 'rgba(255,255,255,0.10)');
    gl.addColorStop(0.45, 'rgba(255,255,255,0.02)');
    gl.addColorStop(0.46, 'rgba(255,255,255,0)');
    rr(g, fx, fy, fw, fh, R * 0.6);
    g.fillStyle = gl;
    g.fill();
    // screws
    [
      [pad + 7, pad + 7],
      [w - pad - 7, pad + 7],
      [pad + 7, h - pad - 7],
      [w - pad - 7, h - pad - 7],
    ].forEach(([x, y], i) => {
      g.beginPath();
      g.arc(x, y, 3.2, 0, 7);
      g.fillStyle = '#6b5a45';
      g.fill();
      g.save();
      g.translate(x, y);
      g.rotate(0.6 + i);
      g.fillStyle = '#1a140f';
      g.fillRect(-2.6, -0.5, 5.2, 1);
      g.restore();
    });
  }
}

export class MonolithMeter {
  constructor(canvas) {
    this.c = canvas;
    this.caps = new Float32Array(32);
    this.pulse = 0;
    this.lastBeat = -1;
    this.p = PALETTES.aurum;
  }
  setPalette(k) {
    this.p = typeof k === 'object' && k ? k : PALETTES[k] || PALETTES.aurum;
  }
  frame(f, dt) {
    const { g, w, h } = setupCanvas(this.c),
      p = this.p;
    if (f.beatCount !== this.lastBeat) {
      this.pulse = 1;
      this.lastBeat = f.beatCount;
    }
    this.pulse *= Math.exp(-dt * 5);
    g.clearRect(0, 0, w, h);
    rr(g, 4, 4, w - 8, h - 8, 18);
    g.fillStyle = p.bg;
    g.fill();
    g.strokeStyle = p.ink + '22';
    g.lineWidth = 1;
    g.stroke();
    const m = Math.max(16, w * 0.06),
      ink = p.ink;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = `500 ${Math.max(9, w * 0.028)}px "JetBrains Mono", monospace`;
    g.fillStyle = ink + 'aa';
    g.fillText('TEMPO / BPM', m, m + 8);
    g.textAlign = 'right';
    g.fillText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), w - m, m + 8);
    // beat dot
    g.beginPath();
    g.arc(w - m - 4, m + 30, 5 + this.pulse * 5, 0, 7);
    g.fillStyle = p.c[0];
    g.globalAlpha = 0.4 + this.pulse * 0.6;
    g.fill();
    g.globalAlpha = 1;
    // giant numerals
    g.textAlign = 'left';
    const big = Math.min(h * 0.42, w * 0.36);
    g.font = `700 ${big}px "Space Grotesk", "Helvetica Neue", Arial, sans-serif`;
    g.fillStyle = ink;
    g.fillText(String(Math.round(f.bpm || 0)), m - big * 0.04, m + 14 + big * 0.86);
    // italic serif accent
    g.font = `italic 400 ${big * 0.26}px "Bodoni Moda", "Didot", Georgia, serif`;
    g.fillStyle = p.c[0];
    g.fillText(
      f.energy > 0.75 ? 'peak' : f.energy > 0.5 ? 'rising' : 'cool',
      m + 2,
      m + 14 + big * 0.86 + big * 0.3
    );
    // bars
    const bx = m,
      by = h - m,
      bw = w - m * 2,
      bh = h * 0.28,
      n = 32,
      gap = 3,
      cw = (bw - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const v = Math.min(1, f.spectrum?.[Math.floor(i * 1.9)] || 0);
      this.caps[i] = Math.max(v, this.caps[i] - dt * 0.6);
      const x = bx + i * (cw + gap),
        hh = Math.max(2, v * bh);
      const gr = g.createLinearGradient(0, by, 0, by - bh);
      gr.addColorStop(0, p.c[2]);
      gr.addColorStop(1, p.c[0]);
      g.fillStyle = gr;
      g.fillRect(x, by - hh, cw, hh);
      g.fillStyle = ink;
      g.fillRect(x, by - this.caps[i] * bh - 3, cw, 1.5);
    }
    // band rules
    const bands = [
      ['LOW', f.bass],
      ['MID', f.mid],
      ['HIGH', f.high],
    ];
    g.font = `500 ${Math.max(8, w * 0.022)}px "JetBrains Mono", monospace`;
    bands.forEach(([l, v], i) => {
      const y = by - bh - 22 - i * 13,
        x0 = w * 0.55,
        len = w - m - x0 - 34;
      g.fillStyle = ink + '88';
      g.textAlign = 'left';
      g.fillText(l, x0, y + 3);
      g.fillStyle = ink + '22';
      g.fillRect(x0 + 34, y, len, 1.5);
      g.fillStyle = p.c[i];
      g.fillRect(x0 + 34, y - 0.5, len * Math.min(1, v || 0), 2.5);
    });
  }
}

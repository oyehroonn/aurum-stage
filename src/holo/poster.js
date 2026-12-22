// The Single — a live gig poster for whatever is playing, designed like a limited art print:
//  swiss   · halftone cover in two palette inks, huge italic Bodoni title, mono metadata column, rotating type disc
//  duotone · full-bleed duotone cover, title knocked out of a colour block, barcode spectrum
//  brutal  · the title stacked as giant grotesk words that fill the sheet, tiny cover, heavy rules
// Every element breathes with the music: dots swell with the kick, letters ripple on the beat, the disc spins at tempo.

const fmt = (s) => {
  s = Math.max(0, s | 0);
  return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`;
};
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
}

export class Poster {
  constructor(root, client) {
    this.c = client;
    const cv = (this.cv = document.createElement('canvas'));
    cv.className = 'holo-canvas';
    root.appendChild(cv);
    this.g = cv.getContext('2d');
    this.art = null;
    this.artSrc = undefined;
    this.lum = null;
    this.disc = 0;
    this.ripple = 0;
    this.grain = document.createElement('canvas');
    this.grain.width = this.grain.height = 160;
    const gg = this.grain.getContext('2d'),
      id = gg.createImageData(160, 160);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = Math.random() * 255;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
      id.data[i + 3] = 22;
    }
    gg.putImageData(id, 0, 0);
  }
  _loadArt(src) {
    this.artSrc = src;
    this.art = null;
    this.lum = null;
    if (!src) return;
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (this.artSrc !== src) return;
      this.art = im;
      this._duoKey = null;
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const x = c.getContext('2d');
        x.drawImage(im, 0, 0, 64, 64);
        const d = x.getImageData(0, 0, 64, 64).data;
        this.lum = new Float32Array(64 * 64);
        for (let i = 0; i < 4096; i++)
          this.lum[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
      } catch (e) {
        this.lum = null;
      }
    };
    im.src = src;
  }
  _duo(w, h, P) {
    // cached duotone render of the cover (dark ink → light ink)
    const key = `${P.c[0]}|${P.c[2]}|${P.bg}|${w}x${h}`;
    if (this._duoKey === key) return this._duoCv;
    const c = this._duoCv || (this._duoCv = document.createElement('canvas'));
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    x.drawImage(this.art, 0, 0, w, h);
    try {
      const id = x.getImageData(0, 0, w, h),
        d = id.data,
        A = hex(P.bg),
        B = hex(P.c[2]),
        C = hex(P.c[0]);
      for (let i = 0; i < d.length; i += 4) {
        const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255,
          t = Math.min(1, Math.max(0, (l - 0.08) * 1.25));
        const [p, q, k] = t < 0.5 ? [A, B, t * 2] : [B, C, (t - 0.5) * 2];
        d[i] = p[0] + (q[0] - p[0]) * k;
        d[i + 1] = p[1] + (q[1] - p[1]) * k;
        d[i + 2] = p[2] + (q[2] - p[2]) * k;
      }
      x.putImageData(id, 0, 0);
    } catch (e) {}
    this._duoKey = key;
    return c;
  }
  frame(dt, t) {
    const cv = this.cv,
      w = cv.clientWidth || 1,
      h = cv.clientHeight || 1,
      pr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * pr) || cv.height !== Math.round(h * pr)) {
      cv.width = Math.round(w * pr);
      cv.height = Math.round(h * pr);
    }
    const g = this.g,
      a = this.c.a,
      S = this.c.S,
      P = this.c.palette,
      tr = this.c.track,
      style = S.holoStyles?.poster || 'swiss';
    if ((tr?.art || null) !== this.artSrc) this._loadArt(tr?.art || null);
    g.setTransform(pr, 0, 0, pr, 0, 0);
    g.clearRect(0, 0, w, h);
    this.disc += ((dt * (a.bpm || 120)) / 60) * Math.PI * 0.25 * (S.motion?.speed ?? 1);
    if (a.beat) this.ripple = 1;
    this.ripple *= Math.exp(-dt * 4);
    const title = (tr?.title || 'AURUM').trim(),
      artist = (tr?.artist || 'Live session').trim();
    const ink = P.ink,
      c0 = P.c[0],
      c1 = P.c[1],
      c2 = P.c[2],
      dark = lum(P.bg) < 0.5;
    const m = Math.round(Math.min(w, h) * 0.06);
    // paper
    g.fillStyle = P.bg;
    g.fillRect(0, 0, w, h);
    const glow = g.createRadialGradient(w * 0.7, h * 0.2, 0, w * 0.7, h * 0.2, Math.max(w, h));
    glow.addColorStop(0, hexA(c1, 0.12 + a.bass * 0.08));
    glow.addColorStop(1, hexA(c1, 0));
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
    if (style === 'duotone') this._duotone(g, w, h, m, P, a, t, title, artist);
    else if (style === 'brutal') this._brutal(g, w, h, m, P, a, t, title, artist);
    else this._swiss(g, w, h, m, P, a, t, title, artist);
    // paper grain + frame
    g.globalAlpha = dark ? 0.5 : 0.35;
    g.fillStyle = g.createPattern(this.grain, 'repeat');
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.strokeStyle = hexA(ink, 0.18);
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, w - 1, h - 1);
  }
  _meta(g, x, y, P, a, lineH, size) {
    const tr = this.c.track,
      pos = this.c.position?.() || 0;
    g.font = `500 ${size}px "JetBrains Mono", ui-monospace, monospace`;
    g.fillStyle = hexA(P.ink, 0.72);
    g.textBaseline = 'top';
    const rows = [
      `BPM  ${Math.round(a.bpm || 120)}`,
      `TIME ${fmt(pos)}${tr?.duration ? ' / ' + fmt(tr.duration) : ''}`,
      `SIDE A · ${new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()}`,
      `SRC  ${(tr?.source || 'live').toUpperCase()}`,
    ];
    rows.forEach((r, i) => g.fillText(r, x, y + i * lineH));
  }
  _disc(g, cx, cy, r, P, a, label) {
    g.save();
    g.translate(cx, cy);
    g.rotate(this.disc);
    g.strokeStyle = hexA(P.ink, 0.5);
    g.lineWidth = 1;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.stroke();
    g.fillStyle = P.c[0];
    g.beginPath();
    g.arc(0, 0, r * 0.18 * (1 + a.pulse * 0.25), 0, 7);
    g.fill();
    g.font = `600 ${Math.max(8, r * 0.17)}px "Space Grotesk", system-ui`;
    g.fillStyle = P.ink;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const txt = (label + ' · ').toUpperCase().repeat(3).slice(0, 64),
      n = txt.length;
    for (let i = 0; i < n; i++) {
      g.save();
      g.rotate((i / n) * Math.PI * 2);
      g.translate(0, -r * 0.78);
      g.fillText(txt[i], 0, 0);
      g.restore();
    }
    g.restore();
    g.textAlign = 'left';
  }
  _fitFont(g, text, maxW, maxH, weight, fam, italic = '') {
    let s = maxH;
    g.font = `${italic}${weight} ${s}px ${fam}`;
    const tw = g.measureText(text).width;
    if (tw > maxW) s = (s * maxW) / tw;
    return Math.max(10, s);
  }
  _rippleText(g, text, x, y, size, a, t, amp) {
    let cx = x;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i],
        wch = g.measureText(ch).width;
      const dy = Math.sin(i * 0.7 - t * 6) * amp * this.ripple + Math.sin(i * 0.4 + t) * amp * 0.08;
      g.fillText(ch, cx, y + dy);
      cx += wch;
    }
  }
  _swiss(g, w, h, m, P, a, t, title, artist) {
    const ink = P.ink,
      iw = w - m * 2,
      side = Math.min(iw, h * 0.52),
      ax = m,
      ay = m;
    // halftone cover
    const cell = Math.max(5, side / 46),
      cols = Math.floor(side / cell);
    for (let y = 0; y < cols; y++)
      for (let x = 0; x < cols; x++) {
        let l = 0.5;
        if (this.lum)
          l = this.lum[Math.min(63, ((y / cols) * 64) | 0) * 64 + Math.min(63, ((x / cols) * 64) | 0)];
        else l = 0.5 + 0.5 * Math.sin(x * 0.3 + t) * Math.cos(y * 0.25 - t * 0.7);
        const s = a.spectrum[Math.min(63, ((x / cols) * 48) | 0)] || 0;
        const r = cell * 0.5 * Math.min(1.15, l * (0.85 + a.bass * 0.35) + s * 0.15);
        if (r < 0.4) continue;
        g.fillStyle = l > 0.62 ? P.c[0] : l > 0.32 ? P.c[1] : P.c[2];
        g.beginPath();
        g.arc(ax + x * cell + cell / 2, ay + y * cell + cell / 2, r, 0, 7);
        g.fill();
      }
    // index number + rule
    const ty = ay + side + m * 0.6;
    g.fillStyle = hexA(ink, 0.9);
    g.fillRect(m, ty, iw, Math.max(1, m * 0.05));
    // title
    const tsize = this._fitFont(g, title, iw, h * 0.16, 500, '"Bodoni Moda", serif', 'italic ');
    g.font = `italic 500 ${tsize}px "Bodoni Moda", serif`;
    g.fillStyle = ink;
    g.textBaseline = 'top';
    this._rippleText(g, title, m, ty + m * 0.35, tsize, a, t, tsize * 0.12);
    // artist
    const asz = Math.max(10, Math.min(tsize * 0.32, h * 0.035));
    g.font = `600 ${asz}px "Space Grotesk", system-ui`;
    g.fillStyle = P.c[0];
    g.fillText(artist.toUpperCase().split('').join(' '), m, ty + m * 0.45 + tsize * 1.05);
    // metadata + disc
    const my = ty + m * 0.6 + tsize * 1.05 + asz * 1.6,
      msz = Math.max(8, Math.min(12, h * 0.018));
    this._meta(g, m, my, P, a, msz * 1.6, msz);
    const dr = Math.min(h - my - m * 0.4, iw * 0.2) * 0.5;
    if (dr > 18) this._disc(g, w - m - dr, my + dr, dr, P, a, 'AURUM · ' + artist);
    // spectrum rules down the right edge
    for (let i = 0; i < 32; i++) {
      const s = a.spectrum[i * 2] || 0;
      g.fillStyle = hexA(P.c[0], 0.25 + s * 0.75);
      g.fillRect(w - m * 0.55, ay + i * (side / 32), m * 0.35 * (0.2 + s), side / 32 - 2);
    }
  }
  _duotone(g, w, h, m, P, a, t, title, artist) {
    const ink = P.ink;
    if (this.art) {
      const zoom = 1 + a.bass * 0.03 + Math.sin(t * 0.1) * 0.01,
        s = Math.max(w, h) * zoom;
      g.drawImage(this._duo(256, 256, P), (w - s) / 2, (h - s) / 2, s, s);
    } else {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, P.c[2]);
      gr.addColorStop(1, P.bg);
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
    // colour block with knocked-out title
    const bh = h * 0.27,
      by = h - bh - m;
    g.fillStyle = P.c[0];
    g.fillRect(m, by, w - m * 2, bh);
    const tsize = this._fitFont(
      g,
      title.toUpperCase(),
      w - m * 3,
      bh * 0.62,
      800,
      '"Space Grotesk", system-ui'
    );
    g.globalCompositeOperation = 'destination-out';
    g.font = `800 ${tsize}px "Space Grotesk", system-ui`;
    g.textBaseline = 'top';
    this._rippleText(g, title.toUpperCase(), m * 1.5, by + bh * 0.12, tsize, a, t, tsize * 0.1);
    g.globalCompositeOperation = 'source-over';
    g.font = `500 ${Math.max(9, bh * 0.1)}px "JetBrains Mono", monospace`;
    g.fillStyle = P.bg;
    g.fillText(`${artist.toUpperCase()} — LIVE @ ${Math.round(a.bpm || 120)} BPM`, m * 1.5, by + bh * 0.8);
    // barcode spectrum top-left
    for (let i = 0; i < 48; i++) {
      const s = a.spectrum[i] || 0,
        bw = i % 3 === 0 ? 3 : 1.5;
      g.fillStyle = hexA(ink, 0.85);
      g.fillRect(m + i * 5, m, bw, 18 + s * h * 0.08);
    }
    g.font = `italic 500 ${Math.max(12, h * 0.03)}px "Bodoni Moda", serif`;
    g.fillStyle = ink;
    g.textBaseline = 'top';
    g.fillText('No.' + String((a.beatCount >> 2) % 1000).padStart(3, '0'), w - m - h * 0.12, m);
  }
  _brutal(g, w, h, m, P, a, t, title, artist) {
    const ink = P.ink,
      words = title.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 5);
    if (!words.length) words.push('AURUM');
    const lh = (h - m * 2.6) / Math.max(3, words.length + 0.6);
    g.textBaseline = 'top';
    let y = m;
    words.forEach((wd, i) => {
      const s = this._fitFont(g, wd, w - m * 2, lh * 1.12, 800, '"Space Grotesk", system-ui');
      g.font = `800 ${s}px "Space Grotesk", system-ui`;
      const hit = a.beatCount % words.length === i;
      g.fillStyle = hit ? P.c[0] : ink;
      const dx = hit ? Math.sin(t * 30) * a.pulse * 3 : 0;
      g.fillText(wd, m + dx, y - s * 0.08);
      y += Math.min(lh, s * 0.92);
      g.fillStyle = hexA(ink, 0.9);
      g.fillRect(m, y, w - m * 2, Math.max(2, m * 0.08));
      y += m * 0.25;
    });
    const sz = Math.min(h - y - m, w * 0.28);
    if (this.art && sz > 30) {
      g.drawImage(this._duo(128, 128, P), m, y + m * 0.2, sz, sz);
    }
    const mx = this.art && sz > 30 ? m * 1.5 + sz : m;
    g.font = `600 ${Math.max(10, h * 0.03)}px "Space Grotesk", system-ui`;
    g.fillStyle = P.c[0];
    g.fillText(artist.toUpperCase(), mx, y + m * 0.2);
    this._meta(g, mx, y + m * 0.4 + h * 0.04, P, a, Math.max(8, h * 0.018) * 1.6, Math.max(8, h * 0.018));
    // VU strip
    const vy = h - m * 0.6;
    for (let i = 0; i < 64; i++) {
      const s = a.spectrum[i] || 0;
      g.fillStyle = s > 0.75 ? P.c[0] : hexA(ink, 0.3 + s * 0.6);
      g.fillRect(m + i * ((w - m * 2) / 64), vy - s * m * 0.9, (w - m * 2) / 64 - 1, s * m * 0.9 + 2);
    }
  }
}
function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function hexA(h, a) {
  const [r, g, b] = hex(h);
  return `rgba(${r},${g},${b},${a})`;
}

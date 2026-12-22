// Live Lyrics — kinetic typography synced to the song clock, punched by the beat.
// Styles: stack (poster stack with outline words), karaoke (fill sweep), float (scrolling 3D list), type (typewriter).
import { hexA } from './halo.js';

const FONTS = {
  grotesk: {
    family: '"Space Grotesk","Helvetica Neue",Arial,sans-serif',
    weight: 700,
    upper: true,
    track: '-0.02em',
    w: 0.62,
  },
  bodoni: {
    family: '"Bodoni Moda","Didot","Bodoni 72",Georgia,serif',
    weight: 500,
    upper: false,
    track: '0',
    w: 0.5,
    italic: true,
  },
  mono: {
    family: '"JetBrains Mono",ui-monospace,Menlo,monospace',
    weight: 500,
    upper: true,
    track: '0.04em',
    w: 0.62,
  },
};
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

export class Lyrics {
  constructor(root, client) {
    this.c = client;
    this.root = root;
    root.classList.add('ly');
    this.stage = document.createElement('div');
    this.stage.className = 'ly-stage';
    root.appendChild(this.stage);
    this.cur = null;
    this.curKey = '';
    this.shake = { x: 0, y: 0 };
  }

  _which(pos) {
    const all = this.c.track?.lyrics?.synced ? this.c.track.lyrics.lines : [];
    const i = this.c.lineIndex(pos);
    if (i < 0) return { mode: 'intro', next: all[0] };
    const line = all[i],
      next = all[i + 1];
    if (!line.text) return { mode: next && next.t - pos < 1.2 ? 'gap' : 'title', next };
    const dur = Math.min(8, Math.max(0.8, (next ? next.t : line.t + 4) - line.t));
    return { mode: 'line', line, idx: i, dur, prog: (pos - line.t) / dur, next, prev: all[i - 1] };
  }

  _build(key, w) {
    const S = this.c.S,
      L = S.lyrics,
      F = FONTS[L.font] || FONTS.grotesk,
      W = this.root.clientWidth,
      H = this.root.clientHeight;
    const el = document.createElement('div');
    el.className = `ly-line ly-${L.style} ly-al-${L.align}`;
    el.style.fontFamily = F.family;
    el.style.fontWeight = F.weight;
    el.style.letterSpacing = F.track;
    if (F.italic) el.style.fontStyle = 'italic';
    const src = w.line.text,
      text = F.upper ? src.toUpperCase() : src;
    const words = text.split(/\s+/).filter(Boolean);
    const h = hash(src);
    const base = Math.min(W * 0.1, H * 0.2) * L.size;
    el._words = [];
    if (L.style === 'stack') {
      // break into 1–4 rows of roughly balanced length; shorter rows set bigger, poster-style
      const total = text.length,
        rowsN = total < 14 ? 1 : total < 30 ? 2 : total < 48 ? 3 : 4,
        target = total / rowsN;
      const rows = [];
      let row = [];
      for (const wd of words) {
        row.push(wd);
        if (row.join(' ').length >= target && rows.length < rowsN - 1) {
          rows.push(row);
          row = [];
        }
      }
      if (row.length) rows.push(row);
      const outlineRow = rows.length > 1 ? h % rows.length : -1;
      const outlineWord = words.length > 2 ? (h >> 3) % words.length : -1;
      let wi = 0;
      rows.forEach((r, ri) => {
        const rowEl = document.createElement('div');
        rowEl.className = 'ly-row';
        const chars = r.join(' ').length;
        const fs = Math.min(base * 1.9, (W * 0.9) / Math.max(4, chars * F.w), H / (rows.length * 1.05));
        rowEl.style.fontSize = fs + 'px';
        if (ri === outlineRow && L.outline) rowEl.classList.add('ly-outline-row');
        r.forEach((wd) => {
          const s = document.createElement('span');
          s.className = 'ly-w';
          s.textContent = wd;
          if (L.outline && wi === outlineWord && ri !== outlineRow) s.classList.add('ly-outline');
          rowEl.appendChild(s);
          rowEl.appendChild(document.createTextNode(' '));
          el._words.push(s);
          wi++;
        });
        el.appendChild(rowEl);
      });
    } else if (L.style === 'float') {
      const mk = (t, cls) => {
        const d = document.createElement('div');
        d.className = 'ly-fl ' + cls;
        d.textContent = t ? (F.upper ? t.toUpperCase() : t) : '';
        d.style.fontSize = base * 0.75 + 'px';
        return d;
      };
      el.appendChild(mk(w.prev?.text, 'prev'));
      const cur = document.createElement('div');
      cur.className = 'ly-fl cur';
      cur.style.fontSize = Math.min(base * 1.05, (W * 0.92) / Math.max(6, text.length * F.w * 0.55)) + 'px';
      words.forEach((wd) => {
        const s = document.createElement('span');
        s.className = 'ly-w';
        s.textContent = wd;
        cur.appendChild(s);
        cur.appendChild(document.createTextNode(' '));
        el._words.push(s);
      });
      el.appendChild(cur);
      el.appendChild(mk(w.next?.text, 'next'));
    } else {
      const fs = Math.min(
        base * 1.2,
        (W * 0.92) / Math.max(6, text.length * F.w * (L.style === 'type' ? 0.6 : 0.5))
      );
      el.style.fontSize = fs + 'px';
      const flow = document.createElement('div');
      flow.className = 'ly-flow';
      el.appendChild(flow);
      el._flow = flow;
      if (L.style === 'type') {
        el.style.fontFamily = FONTS.mono.family;
        el._full = text;
        const cur = document.createElement('i');
        cur.className = 'ly-cursor';
        el._cursor = cur;
      } else
        words.forEach((wd) => {
          const s = document.createElement('span');
          s.className = 'ly-w';
          s.textContent = wd;
          flow.appendChild(s);
          flow.appendChild(document.createTextNode(' '));
          el._words.push(s);
        });
    }
    // word timing: real stamps if the LRC has them, otherwise spread by length across the first ~60% of the line
    const stamps = w.line?.words;
    if (stamps && stamps.length === el._words.length) el._times = stamps.map((x) => (x.t - w.line.t) / w.dur);
    else {
      const lens = words.map((x) => x.length + 2),
        sum = lens.reduce((x, y) => x + y, 0);
      let acc = 0;
      el._times = lens.map((l) => {
        const v = (acc / sum) * 0.6;
        acc += l;
        return v;
      });
    }
    return el;
  }

  _titleCard(tr, msg) {
    const S = this.c.S,
      F = FONTS[S.lyrics.font] || FONTS.grotesk,
      W = this.root.clientWidth,
      H = this.root.clientHeight;
    const el = document.createElement('div');
    el.className = `ly-line ly-title ly-al-${S.lyrics.align}`;
    const t = document.createElement('div');
    t.className = 'ly-row';
    const title = tr?.title || 'Listening';
    t.textContent = F.upper ? title.toUpperCase() : title;
    t.style.cssText = `font-family:${F.family};font-weight:${F.weight};font-size:${Math.min(H * 0.32, (W * 0.9) / Math.max(4, title.length * F.w)) * S.lyrics.size}px;${F.italic ? 'font-style:italic;' : ''}`;
    const sub = document.createElement('div');
    sub.className = 'ly-sub';
    sub.textContent = msg || tr?.artist || '';
    el.appendChild(t);
    el.appendChild(sub);
    el._words = [t];
    el._times = [0];
    return el;
  }

  frame(dt, t) {
    const S = this.c.S,
      M = S.motion,
      a = this.c.a,
      P = this.c.palette,
      tr = this.c.track;
    const pos = this.c.position();
    let w = { mode: 'title' };
    if (tr?.lyrics?.synced) w = this._which(pos);
    const status = tr?.lyricsStatus;
    const key =
      w.mode === 'line'
        ? `${tr.id}:${w.idx}:${S.lyrics.style}:${S.lyrics.font}:${S.lyrics.size}:${S.lyrics.align}:${S.lyrics.outline}:${this.root.clientWidth}x${this.root.clientHeight}`
        : `${tr?.id}:title:${status}:${S.lyrics.font}:${S.lyrics.size}:${this.root.clientWidth}x${this.root.clientHeight}`;
    if (key !== this.curKey) {
      this.curKey = key;
      const old = this.cur;
      if (old) {
        old.classList.add('ly-out');
        old.style.opacity = '0';
        setTimeout(() => old.remove(), 260);
      }
      const msg =
        status === 'loading'
          ? 'finding lyrics…'
          : status === 'instrumental'
            ? 'instrumental'
            : status === 'none'
              ? (tr?.artist || '') + ' · no synced lyrics'
              : w.mode === 'intro'
                ? tr?.artist
                : null;
      this.cur = w.mode === 'line' ? this._build(key, w) : this._titleCard(tr, msg);
      this.stage.appendChild(this.cur);
    }
    const el = this.cur;
    if (!el) return;
    // colours + holographic shadow stack
    const glow = M.glow,
      holo = M.holo,
      p = a.pulse;
    const off = (0.6 + p * 3) * holo;
    this.root.style.setProperty('--ink', P.ink);
    this.root.style.setProperty('--acc', P.c[0]);
    this.root.style.setProperty(
      '--shadow',
      `${off}px 0 0 ${hexA('#ff2a6d', 0.55 * holo)}, ${-off}px 0 0 ${hexA('#2af5ff', 0.55 * holo)}, 0 0 ${18 * glow}px ${hexA(P.c[0], 0.55 * glow)}, 0 0 ${48 * glow}px ${hexA(P.c[0], 0.25 * glow)}`
    );
    // beat shake + breathing scale
    if (a.beat && M.shake > 0) {
      this.shake.x = (Math.random() - 0.5) * 10 * M.shake;
      this.shake.y = (Math.random() - 0.5) * 6 * M.shake;
    }
    this.shake.x *= Math.exp(-dt * 14);
    this.shake.y *= Math.exp(-dt * 14);
    const sc = 1 + p * 0.035 * M.reactivity;
    this.stage.style.transform = `translate(${this.shake.x.toFixed(2)}px,${this.shake.y.toFixed(2)}px) scale(${sc.toFixed(4)})`;
    // word reveal
    const prog = w.mode === 'line' ? w.prog : 1;
    const style = S.lyrics.style;
    if (style === 'type' && el._full) {
      const n = Math.min(el._full.length, Math.floor(el._full.length * Math.min(1, prog / 0.65)));
      if (el._n !== n) {
        el._n = n;
        el._flow.textContent = el._full.slice(0, n);
        el._flow.appendChild(el._cursor);
      }
      return;
    }
    const sp = M.speed;
    el._words.forEach((s, i) => {
      const tt = el._times[i] ?? 0;
      const k = Math.max(0, Math.min(1, (prog - tt) * (w.dur || 2) * 5 * sp - 0.75)); // waits ~150ms for the old line to clear, then ~200ms entrance
      const e = 1 - Math.pow(1 - k, 3);
      if (style === 'karaoke') {
        const fill = Math.max(0, Math.min(1, ((prog - tt) * (w.dur || 2)) / 0.35));
        s.style.setProperty('--fill', (fill * 100).toFixed(1) + '%');
        s.style.transform = `translateY(${(-(fill > 0 && fill < 1 ? 1 : 0) * p * 6).toFixed(2)}px)`;
      } else {
        s.style.opacity = e.toFixed(3);
        s.style.filter = k < 1 ? `blur(${((1 - e) * 10).toFixed(2)}px)` : '';
        const lift = (1 - e) * 0.45,
          scl = 1 + (1 - e) * 0.25;
        s.style.transform = `translateY(${(lift * 100).toFixed(1)}%) scale(${scl.toFixed(3)})`;
      }
      const active = prog >= tt && (i === el._words.length - 1 || prog < (el._times[i + 1] ?? 1));
      s.classList.toggle('on', active);
    });
  }
}

// Renderer-side view of the world: settings, smoothed audio, track and lyric clock.
import { resolvePalette } from './color.js';
import { DEFAULTS, merge } from '../settings.js';

export class Client {
  constructor(bus) {
    this.bus = bus;
    this.S = DEFAULTS;
    this.track = null;
    this.clock = null;
    this.f = null;
    this.a = {
      bass: 0,
      mid: 0,
      high: 0,
      level: 0,
      energy: 0.5,
      pulse: 0,
      beat: false,
      beatCount: 0,
      bpm: 120,
      spectrum: new Float32Array(64),
      wave: new Float32Array(128),
    };
    this._lb = -1;
    this.subs = new Set();
    bus.onSettings((s) => {
      this.S = merge(DEFAULTS, s);
      this._changed('settings');
    });
    bus.onFeatures((f) => (this.f = f));
    bus.onTrack((track) => {
      this.setTrack(track);
      this._changed('track');
    });
    bus.onClock((c) => {
      if (this.track && c.id === this.track.id) this.clock = c;
    });
  }
  setTrack(track) {
    this.track = track;
    this.clock = track && {
      id: track.id,
      position: track.position,
      at: track.at,
      playing: track.playing,
    };
  }
  async ready() {
    const [settings, track] = await Promise.all([this.bus.getSettings(), this.bus.getTrack()]);
    this.S = merge(DEFAULTS, settings);
    if (track) this.setTrack(track);
    this._changed('all');
  }
  on(fn) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
  _changed(what) {
    this.pal = resolvePalette(this.S, this.track);
    this.subs.forEach((fn) => fn(what));
  }
  get palette() {
    return this.pal || resolvePalette(this.S, this.track);
  }
  position() {
    const k = this.clock,
      t = this.track;
    if (!k) return 0;
    let p = k.position + (k.playing ? (Date.now() - k.at) / 1000 : 0);
    if (t?.id === 'demo' && t.duration) p %= t.duration;
    return p + (this.S.lyrics?.offset || 0);
  }
  lineIndex(position = this.position()) {
    const lyrics = this.track?.lyrics;
    if (!lyrics?.synced || !lyrics.lines?.length) return -1;
    // Last timestamp at or before the playhead, including after a seek.
    let lo = 0,
      hi = lyrics.lines.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lyrics.lines[mid].t <= position) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }
  step(dt) {
    const f = this.f,
      a = this.a,
      R = this.S.motion?.reactivity ?? 1,
      k = 1 - Math.exp(-dt * 28);
    if (!f) {
      a.pulse *= Math.exp(-dt * 5);
      return a;
    }
    for (const key of ['bass', 'mid', 'high', 'level', 'energy'])
      a[key] += (Math.min(1.4, (f[key] || 0) * (key === 'energy' ? 1 : R)) - a[key]) * k;
    for (let i = 0; i < 64; i++)
      a.spectrum[i] += (Math.min(1.3, (f.spectrum?.[i] || 0) * R) - a.spectrum[i]) * k;
    if (f.wave) a.wave.set(f.wave);
    a.beat = false;
    if (f.beatCount !== this._lb) {
      if (this._lb >= 0) {
        a.beat = true;
        a.pulse = Math.min(1.3, 1 * R);
        a.beatCount++;
      }
      this._lb = f.beatCount;
    }
    a.pulse *= Math.exp(-dt * 5.5);
    a.bpm = f.bpm || 120;
    return a;
  }
}

export function loop(fn, fpsGetter = () => 60) {
  let last = performance.now(),
    acc = 0;
  const tick = (now) => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    if (acc < 1 / fpsGetter() - 0.002) return;
    fn(acc, now / 1000);
    acc = 0;
  };
  requestAnimationFrame(tick);
}

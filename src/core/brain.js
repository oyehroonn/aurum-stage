// "Now playing" brain: merges the OS player (Spotify / Apple Music / Windows media), song recognition and
// manual search into one track with artwork, colour palette, synced lyrics and a running clock.
import { fetchLyrics, lookupTrack, toDataUrl, recognize } from './lyrics.js';
import { extractPalette } from './color.js';
import { DEMO_TRACK, demoCover } from './demo-track.js';

const key = (t) => (t ? (t.title || '') + '|' + (t.artist || '') : '');

export class Brain {
  constructor({ engine, emit, settings }) {
    this.engine = engine;
    this.emit = emit;
    this.S = settings || {};
    this.track = null;
    this.seq = 0;
    this.lastIdentify = 0;
    this.identifying = false;
    this.setTrack({ ...DEMO_TRACK, art: null, position: 0, at: Date.now(), playing: true });
    const demo = this.track;
    setTimeout(async () => {
      if (this.track !== demo) return;
      demo.art = demoCover();
      demo.palette = await extractPalette(demo.art);
      if (this.track === demo) this._emit();
    }, 50);
    setInterval(() => this._tick(), 1000);
  }
  setSettings(s) {
    this.S = s;
  }

  now() {
    const t = this.track;
    if (!t) return 0;
    let p = t.position + (t.playing ? (Date.now() - t.at) / 1000 : 0);
    if (t.id === 'demo' && t.duration) p %= t.duration;
    return p;
  }

  _emit() {
    this.emit('track', this.track);
  }
  _clock() {
    const t = this.track;
    if (t) this.emit('clock', { id: t.id, position: this.now(), at: Date.now(), playing: t.playing });
  }

  async setTrack(info) {
    const same = key(info) === key(this.track);
    if (same && this.track) {
      const previousSource = this.track.source;
      Object.assign(this.track, {
        position: info.position ?? this.track.position,
        at: info.at || Date.now(),
        playing: info.playing ?? this.track.playing,
        source: info.source || this.track.source,
      });
      const durationChanged = info.duration && info.duration !== this.track.duration;
      if (durationChanged) this.track.duration = info.duration;
      if (previousSource !== this.track.source || durationChanged) this._emit();
      this._clock();
      return;
    }
    const seq = ++this.seq;
    this.track = {
      id: info.id || 't' + seq,
      title: info.title || '',
      artist: info.artist || '',
      album: info.album || '',
      duration: info.duration || 0,
      position: info.position || 0,
      at: info.at || Date.now(),
      playing: info.playing ?? true,
      source: info.source || 'unknown',
      art: info.art || null,
      palette: null,
      lyrics: info.lyrics || null,
      lyricsStatus: info.lyrics ? 'ok' : 'loading',
    };
    this._emit();
    if (info.id === 'demo') return;
    // A slow cover download shouldn't hold up the lyrics. Capture the track
    // reference so a late response can never change the next song.
    const track = this.track;
    const artUrl = info.artData || info.artUrl;
    await Promise.all([this._loadCover(track, artUrl), this._loadLyrics(track)]);
  }

  async _loadCover(track, url) {
    if (!url) {
      const hit = await lookupTrack(`${track.artist} ${track.title}`);
      if (track !== this.track) return;
      if (!track.duration && hit?.duration) track.duration = hit.duration;
      url = hit?.artUrl;
    }
    track.art = await toDataUrl(url);
    if (track !== this.track) return;
    track.palette = await extractPalette(track.art);
    if (track === this.track) this._emit();
  }

  async _loadLyrics(track) {
    const lyrics = await fetchLyrics(track);
    if (track !== this.track) return;
    track.lyrics = lyrics;
    track.lyricsStatus = lyrics?.lines?.length ? 'ok' : lyrics?.instrumental ? 'instrumental' : 'none';
    this._emit();
  }

  // From the OS poller. Players outrank recognition/search whenever they are actually playing.
  onPlayer(p) {
    if (!p || !p.title) return;
    const cur = this.track;
    const fromPlayer = cur && ['spotify', 'music', 'system'].includes(cur.source);
    if (p.playing || fromPlayer || !cur || cur.id === 'demo') this.setTrack(p);
  }

  async search(query) {
    const hit = await lookupTrack(query);
    if (!hit) throw new Error('No match for “' + query + '”');
    await this.setTrack({ ...hit, position: 0, at: Date.now(), playing: true, source: 'search' });
    return this.track;
  }
  tapSync() {
    if (this.track) {
      this.track.position = 0;
      this.track.at = Date.now();
      this.track.playing = true;
      this._clock();
    }
  }
  nudge(sec) {
    if (this.track) {
      this.track.position = this.now() + sec;
      this.track.at = Date.now();
      this._clock();
    }
  }

  async identify() {
    const token = this.S.auddToken;
    if (!token) throw new Error('Add an AudD API token under Sound to identify songs.');
    if (this.identifying) return this.track;
    this.lastIdentify = Date.now();
    this.identifying = true;
    this.emit('identify', { state: 'listening' });
    try {
      const secs = 7;
      const blob = await this.engine.recordClip(secs * 1000);
      const t0 = Date.now();
      const res = await recognize(blob, token);
      this.lastIdentify = Date.now();
      if (!res) {
        this.emit('identify', { state: 'nomatch' });
        return null;
      }
      const position = res.position + secs + (Date.now() - t0) / 1000;
      await this.setTrack({ ...res, position, at: Date.now(), playing: true, source: 'recognized' });
      this.emit('identify', { state: 'done', title: res.title });
      return this.track;
    } catch (e) {
      this.emit('identify', { state: 'error', error: e.message });
      throw e;
    } finally {
      this.identifying = false;
    }
  }

  _tick() {
    this._clock();
    const t = this.track,
      S = this.S;
    // auto-identify: room/system audio, no player in charge, token present
    if (S.autoIdentify && S.auddToken && this.engine.mode !== 'demo' && !this.identifying) {
      const playerLed = t && ['spotify', 'music', 'system'].includes(t.source) && t.playing;
      const ended = t && t.duration && this.now() > t.duration + 2;
      const retryAfter = t?.source === 'recognized' && !ended ? 150000 : 45000;
      const stale = Date.now() - this.lastIdentify > retryAfter;
      if (!playerLed && stale && this.engine.f.level > 0.08) this.identify().catch(() => {});
    }
  }
}

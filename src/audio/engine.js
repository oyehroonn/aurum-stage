// AURUM audio engine — capture, spectral analysis, beat + BPM tracking.
// Produces a compact "features" frame ~60x/sec that every visual consumes.

const BARS = 64;
const WAVE = 128;

export function emptyFeatures() {
  return {
    t: 0,
    level: 0,
    bass: 0,
    lowMid: 0,
    mid: 0,
    high: 0,
    beatCount: 0,
    bpm: 120,
    beatPhase: 0,
    energy: 0,
    onset: 0,
    spectrum: new Float32Array(BARS),
    wave: new Float32Array(WAVE),
    source: 'none',
    live: false,
  };
}

// ---------- Synthetic "demo" set so the visuals perform with no audio at all ----------
class DemoSet {
  constructor() {
    this.t0 = performance.now();
    this.bpm = 124;
    this.lastBeat = -1;
  }
  frame(f, sens) {
    const t = (performance.now() - this.t0) / 1000;
    const spb = 60 / this.bpm;
    const beatF = t / spb;
    const beat = Math.floor(beatF);
    const ph = beatF - beat;
    const bar = Math.floor(beat / 4);
    const phrase = Math.floor(bar / 8) % 4; // 0 groove, 1 build, 2 drop, 3 break
    const isBreak = phrase === 3;
    const build = phrase === 1 ? (bar % 8) / 8 : 0;
    const drop = phrase === 2 ? 1 : 0;

    const kick = isBreak ? 0 : Math.exp(-ph * 9);
    const hat = Math.exp(-((beatF + 0.5) % 1) * 22) * (isBreak ? 0.3 : 1);
    const snare = beat % 2 === 1 ? Math.exp(-ph * 12) : 0;
    const roll = build > 0 ? Math.exp(-((beatF * (build > 0.5 ? 4 : 2)) % 1) * 10) * build : 0;
    const pad = 0.35 + 0.15 * Math.sin(t * 0.4);
    const bassline = (isBreak ? 0.1 : 0.55 + 0.25 * Math.sin(beatF * Math.PI)) * (1 - kick * 0.5);

    for (let i = 0; i < BARS; i++) {
      const x = i / (BARS - 1);
      let v = 0;
      v += kick * Math.exp(-x * 14) * (1.0 + drop * 0.3);
      v += bassline * Math.exp(-Math.pow((x - 0.12) * 9, 2)) * 0.8;
      v += pad * Math.exp(-Math.pow((x - 0.4) * 3.5, 2)) * (0.55 + 0.25 * Math.sin(t * 1.3 + x * 9));
      v += snare * Math.exp(-Math.pow((x - 0.55) * 4, 2)) * 0.9;
      v += hat * Math.exp(-Math.pow((x - 0.85) * 5, 2)) * 0.8;
      v += roll * Math.exp(-Math.pow((x - 0.6) * 3, 2));
      v += 0.04 * Math.random();
      v *= 0.85 + drop * 0.25;
      f.spectrum[i] = Math.min(1, v * sens);
    }
    for (let i = 0; i < WAVE; i++) {
      const p = i / WAVE;
      f.wave[i] =
        (Math.sin(p * Math.PI * 4 + t * 3) * (0.3 + kick * 0.6) +
          Math.sin(p * Math.PI * 23 + t * 11) * hat * 0.3) *
        0.8;
    }
    f.bass = Math.min(1, (kick * 0.9 + bassline * 0.4) * sens);
    f.lowMid = Math.min(1, (bassline * 0.5 + pad * 0.4) * sens);
    f.mid = Math.min(1, (pad * 0.6 + snare * 0.6 + roll * 0.5) * sens);
    f.high = Math.min(1, (hat * 0.7 + snare * 0.3 + roll * 0.4) * sens);
    f.level = Math.min(1, (f.bass * 0.5 + f.mid * 0.3 + f.high * 0.2) * 1.2);
    f.energy = isBreak ? 0.25 : drop ? 1 : 0.55 + build * 0.4;
    f.onset = kick;
    if (beat !== this.lastBeat && !isBreak) {
      f.beatCount++;
    }
    this.lastBeat = beat;
    f.bpm = this.bpm;
    f.beatPhase = ph;
  }
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.node = null;
    this.stream = null;
    this.media = null;
    this.mode = 'demo';
    this.sensitivity = 1;
    this.demo = new DemoSet();
    this.f = emptyFeatures();
    this.f.source = 'demo';
    this.prevSpec = null;
    this.fluxHist = [];
    this.lastBeatT = 0;
    this.beatTimes = [];
    this.bpm = 120;
    this.request = 0;
    this.peak = { bass: 0.2, lowMid: 0.2, mid: 0.2, high: 0.2, level: 0.2 };
    this.slowLevel = 0;
    this.fastLevel = 0;
    this.label = 'Demo set';
  }

  async _ctx() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.55;
      this.analyser.minDecibels = -92;
      this.analyser.maxDecibels = -18;
      this.freq = new Uint8Array(this.analyser.frequencyBinCount);
      this.time = new Uint8Array(this.analyser.fftSize);
      // Keep the graph pulled even when nothing goes to the speakers.
      const silent = this.ctx.createGain();
      silent.gain.value = 0;
      this.analyser.connect(silent);
      silent.connect(this.ctx.destination);
      this._buildBands();
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx;
  }

  _buildBands() {
    const sr = this.ctx.sampleRate,
      n = this.analyser.frequencyBinCount;
    const hz = (h) => Math.max(1, Math.min(n - 1, Math.round((h / (sr / 2)) * n)));
    this.bandIdx = {
      bass: [hz(25), hz(140)],
      lowMid: [hz(140), hz(500)],
      mid: [hz(500), hz(2400)],
      high: [hz(2400), hz(12000)],
    };
    // log-spaced bars 30Hz..16kHz
    this.barIdx = [];
    const lo = Math.log(30),
      hi = Math.log(16000);
    for (let i = 0; i <= BARS; i++) this.barIdx.push(hz(Math.exp(lo + ((hi - lo) * i) / BARS)));
    this.fluxRange = [hz(30), hz(220)];
  }

  _disconnect() {
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (this.media) {
      this.media.pause();
      if (this.media.src.startsWith('blob:')) URL.revokeObjectURL(this.media.src);
      this.media.removeAttribute('src');
      this.media = null;
    }
    this.prevSpec = null;
    this.fluxHist.length = 0;
    this.beatTimes.length = 0;
  }

  async setSource(spec) {
    const request = ++this.request;
    let stream, media;
    try {
      if (spec.type !== 'demo') await this._ctx();
      switch (spec.type) {
        case 'mic':
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: spec.deviceId ? { exact: spec.deviceId } : undefined,
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
          });
          break;
        case 'system':
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
          stream.getVideoTracks().forEach((track) => track.stop());
          if (!stream.getAudioTracks().length)
            throw new Error('No system audio track was shared. In a browser, enable “Share audio”.');
          break;
        case 'file':
          media = new Audio();
          media.crossOrigin = 'anonymous';
          media.src = spec.url;
          media.loop = true;
          await media.play();
          break;
        case 'demo':
          break;
        default:
          throw new Error('Unknown audio source');
      }

      // A permission prompt can outlive the user's next source selection.
      if (request !== this.request) return this.status();
      this._disconnect();
      this.mode = spec.type;
      this.label = 'Demo set';
      if (stream) {
        this.node = this.ctx.createMediaStreamSource(stream);
        this.stream = stream;
        const track = stream.getAudioTracks()[0];
        this.label = spec.type === 'system' ? 'System audio' : track.label || 'Microphone';
        track.addEventListener(
          'ended',
          async () => {
            if (this.stream === stream) this.onStatus?.(await this.setSource({ type: 'demo' }));
          },
          { once: true }
        );
      } else if (media) {
        this.node = this.ctx.createMediaElementSource(media);
        this.media = media;
        this.node.connect(this.ctx.destination);
        this.label = spec.name || 'Audio file';
      }
      this.node?.connect(this.analyser);
      return this.status();
    } catch (error) {
      if (request !== this.request) return this.status();
      this._disconnect();
      this.mode = 'demo';
      this.label = 'Demo set';
      return { ok: false, mode: 'demo', error: error.message || String(error) };
    } finally {
      if (stream && stream !== this.stream) stream.getTracks().forEach((track) => track.stop());
      if (media && media !== this.media) {
        media.pause();
        if (spec.url.startsWith('blob:')) URL.revokeObjectURL(spec.url);
      }
    }
  }

  status() {
    return { mode: this.mode, label: this.label, ok: true };
  }

  // Short clip of whatever we're listening to — used for song recognition.
  recordClip(ms) {
    let stream = this.stream;
    if (!stream && this.media && this.media.captureStream) stream = this.media.captureStream();
    if (!stream || !stream.getAudioTracks().length)
      return Promise.reject(
        new Error('Select a microphone, system audio or a file under Sound, then identify.')
      );
    const audio = new MediaStream(stream.getAudioTracks());
    const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    return new Promise((res, rej) => {
      const rec = new MediaRecorder(audio, type ? { mimeType: type } : undefined),
        chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => res(new Blob(chunks, { type: 'audio/webm' }));
      rec.onerror = (e) => rej(e.error || new Error('Recording failed'));
      rec.start();
      setTimeout(() => rec.state !== 'inactive' && rec.stop(), ms);
    });
  }

  async listInputs() {
    try {
      const d = await navigator.mediaDevices.enumerateDevices();
      return d
        .filter((x) => x.kind === 'audioinput')
        .map((x) => ({ id: x.deviceId, label: x.label || 'Input ' + x.deviceId.slice(0, 5) }));
    } catch (e) {
      return [];
    }
  }

  // Normalising gain-follower so quiet rooms and loud clubs both look alive.
  _norm(key, v) {
    const p = this.peak;
    p[key] = Math.max(v, p[key] * 0.9975, 0.06);
    return Math.min(1, (v / p[key]) * 0.92 * this.sensitivity);
  }

  tick(dt) {
    const f = this.f;
    f.t += dt;
    f.source = this.mode;
    f.live = this.mode !== 'demo';
    if (this.mode === 'demo' || !this.analyser) {
      this.demo.frame(f, this.sensitivity);
      return f;
    }
    const a = this.analyser;
    a.getByteFrequencyData(this.freq);
    a.getByteTimeDomainData(this.time);
    const fr = this.freq;

    const band = ([s, e]) => {
      let sum = 0;
      for (let i = s; i < e; i++) sum += fr[i];
      return sum / Math.max(1, e - s) / 255;
    };
    const raw = {
      bass: band(this.bandIdx.bass),
      lowMid: band(this.bandIdx.lowMid),
      mid: band(this.bandIdx.mid),
      high: band(this.bandIdx.high),
    };
    for (const k in raw) {
      const n = this._norm(k, raw[k]);
      f[k] += (n - f[k]) * (n > f[k] ? 0.6 : 0.18);
    }
    const lvl = raw.bass * 0.4 + raw.lowMid * 0.25 + raw.mid * 0.2 + raw.high * 0.15;
    f.level += (this._norm('level', lvl) - f.level) * 0.35;

    for (let i = 0; i < BARS; i++) {
      const s = this.barIdx[i],
        e = Math.max(s + 1, this.barIdx[i + 1]);
      let m = 0;
      for (let j = s; j < e; j++) m = Math.max(m, fr[j]);
      const tilt = 0.75 + 0.6 * (i / BARS); // lift highs a bit
      const v = Math.min(1, Math.pow(m / 255, 1.35) * tilt * 1.25 * this.sensitivity);
      f.spectrum[i] += (v - f.spectrum[i]) * (v > f.spectrum[i] ? 0.7 : 0.2);
    }
    const step = this.time.length / WAVE;
    for (let i = 0; i < WAVE; i++) f.wave[i] = (this.time[Math.floor(i * step)] - 128) / 128;

    // ---- onset / beat detection: spectral flux in the kick region, adaptive threshold
    let flux = 0;
    const [fs, fe] = this.fluxRange;
    if (this.prevSpec)
      for (let i = fs; i < fe; i++) {
        const d = fr[i] - this.prevSpec[i];
        if (d > 0) flux += d;
      }
    this.prevSpec ??= new Uint8Array(fe);
    for (let i = fs; i < fe; i++) this.prevSpec[i] = fr[i];
    flux /= (fe - fs) * 255;
    const h = this.fluxHist;
    h.push(flux);
    if (h.length > 50) h.shift();
    const mean = h.reduce((x, y) => x + y, 0) / h.length;
    const sd = Math.sqrt(h.reduce((x, y) => x + (y - mean) * (y - mean), 0) / h.length);
    const thr = mean + sd * 1.45 + 0.006;
    f.onset = Math.min(1, Math.max(0, (flux - mean) / (sd * 4 + 1e-4)));
    const now = performance.now() / 1000;
    if (flux > thr && now - this.lastBeatT > 0.27 && raw.bass > 0.12) {
      this.lastBeatT = now;
      f.beatCount++;
      this._bpm(now);
    }
    // energy: long-term vs short-term loudness (builds → drops)
    this.fastLevel += (lvl - this.fastLevel) * 0.08;
    this.slowLevel += (lvl - this.slowLevel) * 0.004;
    f.energy = Math.max(0, Math.min(1, 0.5 + (this.fastLevel - this.slowLevel) * 6));
    f.bpm = this.bpm;
    const spb = 60 / this.bpm;
    f.beatPhase = ((now - this.lastBeatT) / spb) % 1;
    return f;
  }

  _bpm(now) {
    const bt = this.beatTimes;
    bt.push(now);
    while (bt.length && now - bt[0] > 8) bt.shift();
    if (bt.length < 4) return;
    const hist = new Map();
    for (let i = 1; i < bt.length; i++)
      for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
        let ioi = bt[i] - bt[j];
        if (ioi < 0.25 || ioi > 2) continue;
        let bpm = 60 / ioi;
        while (bpm < 85) bpm *= 2;
        while (bpm > 175) bpm /= 2;
        const k = Math.round(bpm);
        for (let d = -2; d <= 2; d++)
          hist.set(k + d, (hist.get(k + d) || 0) + (d === 0 ? 2 : d * d === 1 ? 1 : 0.4));
      }
    let best = 0,
      bv = 0;
    hist.forEach((v, k) => {
      if (v > bv) {
        bv = v;
        best = k;
      }
    });
    if (best) this.bpm += (best - this.bpm) * 0.25;
  }
}

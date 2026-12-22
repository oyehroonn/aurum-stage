import { AudioEngine } from '../audio/engine.js';
import { Brain } from '../core/brain.js';
import { DEFAULTS, merge } from '../settings.js';

const A = window.aurum;
const eng = new AudioEngine();
eng.onStatus = (status) => A.emit('engine:status', status);
const brain = new Brain({ engine: eng, settings: DEFAULTS, emit: (ch, d) => A.emit(ch, d) });
const apply = (s) => {
  const S = merge(DEFAULTS, s);
  eng.sensitivity = S.sensitivity;
  brain.setSettings(S);
};
A.getSettings().then(apply);
A.on('settings', apply);
A.on('player', (p) => brain.onPlayer(p));

// Main process calls this with a user-gesture flag (needed for getDisplayMedia / getUserMedia).
window.__do = async (name, arg) => {
  switch (name) {
    case 'setSource':
      return eng.setSource(arg);
    case 'listInputs':
      return eng.listInputs();
    case 'search':
      return strip(await brain.search(arg));
    case 'identify':
      return strip(await brain.identify());
    case 'tapSync':
      return brain.tapSync();
    case 'nudge':
      return brain.nudge(arg);
  }
};
const strip = (t) => (t ? { title: t.title, artist: t.artist } : null);

let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const f = eng.tick(Math.min(0.1, (now - last) / 1000));
  last = now;
  A.sendFeatures(f);
}, 1000 / 60);

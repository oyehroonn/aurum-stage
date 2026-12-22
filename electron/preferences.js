const fs = require('node:fs');
const path = require('node:path');
const { DEFAULTS, HOLO_TYPES, merge } = require('../src/settings.js');

function readSettings(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    const source = ['mic', 'system'].includes(value?.sourceSpec?.type)
      ? value.sourceSpec
      : DEFAULTS.sourceSpec;
    if (value?.version !== DEFAULTS.version) return merge(DEFAULTS, { sourceSpec: source });
    const settings = merge(DEFAULTS, value);
    for (const key of ['deck', 'motion', 'edge', 'lyrics', 'holoStyles']) {
      if (!settings[key] || typeof settings[key] !== 'object' || Array.isArray(settings[key]))
        settings[key] = DEFAULTS[key];
    }
    settings.sourceSpec = source;
    settings.holos = Array.isArray(settings.holos)
      ? settings.holos.filter(
          (piece) =>
            piece &&
            typeof piece.id === 'string' &&
            HOLO_TYPES.some((h) => h.type === piece.type) &&
            [piece.x, piece.y, piece.w, piece.h].every(Number.isFinite)
        )
      : [];
    return settings;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Could not load settings', error.message);
    return merge(DEFAULTS, {});
  }
}

// Never leave a half-written settings file if the process exits during a save.
function writeSettings(file, settings) {
  const temp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(temp, JSON.stringify(settings, null, 2), { mode: 0o600 });
  fs.renameSync(temp, file);
}
module.exports = { readSettings, writeSettings };

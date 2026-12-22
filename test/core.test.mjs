import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULTS, merge, HOLO_TYPES } from '../src/settings.js';
import { LAYOUTS, layoutTemplate } from '../src/layouts.js';
import { parseLRC } from '../src/core/lyrics.js';
import { Client } from '../src/core/client.js';
import { AudioEngine } from '../src/audio/engine.js';
import { Brain } from '../src/core/brain.js';
import { readSettings, writeSettings } from '../electron/preferences.js';
import { NowPlaying } from '../electron/nowplaying.js';

test('partial updates preserve sibling settings and replace arrays', () => {
  const before = merge(DEFAULTS, { holos: [{ id: 'one' }] });
  const after = merge(before, { edge: { rigs: { neon: 0 } }, holos: [] });
  assert.equal(after.edge.rigs.laser, before.edge.rigs.laser);
  assert.equal(before.edge.rigs.neon, 1);
  assert.deepEqual(after.holos, []);
  assert.equal(before.holos.length, 1);
  assert.equal(
    Object.getPrototypeOf(merge({}, JSON.parse('{"__proto__":{"hidden":true}}'))),
    Object.prototype
  );
});

test('preferences recover from invalid JSON and never reopen an audio file', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'aurum-settings-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'settings.json');
  writeFileSync(file, '{');
  t.mock.method(console, 'warn', () => {});
  assert.equal(readSettings(file).firstRun, true);
  writeSettings(file, {
    version: 2,
    edge: null,
    holos: [null],
    sourceSpec: { type: 'file', url: 'file:///test.wav' },
    palette: 'glacier',
  });
  const loaded = readSettings(file);
  assert.deepEqual(loaded.holos, []);
  assert.equal(loaded.sourceSpec.type, 'demo');
  assert.equal(loaded.edge.enabled, false);
  assert.equal(loaded.palette, 'glacier');
});

test('all layouts use registered pieces and respect a second display origin', () => {
  const screen = { x: -1920, y: 90, w: 1920, h: 1080 };
  const types = new Set();
  for (const layout of LAYOUTS) {
    const { holos } = layoutTemplate(layout.key, screen);
    assert.equal(new Set(holos.map((piece) => piece.id)).size, holos.length);
    for (const piece of holos) {
      types.add(piece.type);
      assert.ok(piece.w > 0 && piece.h > 0);
      assert.ok(piece.x >= screen.x && piece.x < 0 && piece.y >= screen.y);
    }
  }
  assert.deepEqual(types, new Set(HOLO_TYPES.map((piece) => piece.type)));
});

test('switching layouts replaces incompatible light rigs', () => {
  const area = { x: 0, y: 0, w: 1440, h: 900 };
  const laser = merge(DEFAULTS, layoutTemplate('fourd', area).patch);
  const lyric = merge(laser, layoutTemplate('lyricart', area).patch);
  assert.equal(laser.edge.rigs.laser, 1);
  assert.equal(lyric.edge.rigs.laser, 0);
  assert.equal(lyric.edge.rigs.aurora, 1);
});

test('LRC supports repeated lines, enhanced timestamps and blank cues', () => {
  const lines = parseLRC(
    '[ar:Artist]\n[00:10.20][00:02.50]hello\r\n[00:05:10]<00:05.10>two <00:05.30>words\n[00:06.00]'
  );
  assert.deepEqual(
    lines.map((line) => line.t),
    [2.5, 5.1, 6, 10.2]
  );
  assert.deepEqual(lines[1].words, [
    { t: 5.1, w: 'two' },
    { t: 5.3, w: 'words' },
  ]);
  const client = new Client({ onTrack() {}, onSettings() {}, onFeatures() {}, onClock() {} });
  client.track = { lyrics: { synced: true, lines } };
  assert.equal(client.lineIndex(0), -1);
  assert.equal(client.lineIndex(999), 3);
  assert.equal(client.lineIndex(6), 2);
  assert.equal(client.lineIndex(5.1), 1);
});

test('stale microphone permission cannot replace a later selection', async (t) => {
  const engine = new AudioEngine();
  const pending = Promise.withResolvers();
  t.mock.method(engine, '_ctx', async () => {});
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: () => pending.promise } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  });
  let stopped = false;
  const mic = engine.setSource({ type: 'mic' });
  await engine.setSource({ type: 'demo' });
  pending.resolve({
    getTracks: () => [
      {
        stop: () => {
          stopped = true;
        },
      },
    ],
  });
  assert.equal((await mic).mode, 'demo');
  assert.equal(stopped, true);
  assert.equal(engine.stream, null);
});

test('automatic identification waits between attempts after the song ends', () => {
  const brain = Object.create(Brain.prototype);
  let attempts = 0;
  Object.assign(brain, {
    track: { duration: 4, position: 20, playing: false },
    S: { autoIdentify: true, auddToken: 'test' },
    engine: { mode: 'mic', f: { level: 0.7 } },
    emit() {},
    lastIdentify: Date.now(),
    identify: async () => attempts++,
  });
  brain._tick();
  assert.equal(attempts, 0);
  brain.lastIdentify -= 46000;
  brain._tick();
  assert.equal(attempts, 1);
});

test('closing a player pauses the last track once', () => {
  const player = new NowPlaying();
  const events = [];
  player.on('player', (p) => events.push(p.playing));
  player._update({ playing: true, position: 1, at: Date.now() });
  player._update(null);
  player._update(null);
  assert.deepEqual(events, [true, false]);
});

test('a slow lyrics response cannot overwrite the next track', async () => {
  const brain = Object.create(Brain.prototype);
  const slow = Promise.withResolvers();
  Object.assign(brain, { seq: 0, emit() {} });
  brain._loadCover = async () => {};
  const first = { title: 'First', artist: 'Band', duration: 180 };
  const second = { title: 'Second', artist: 'Band', duration: 210 };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (new URL(url).searchParams.get('track_name') === first.title) await slow.promise;
    return Response.json({ syncedLyrics: '[00:01.0]' + new URL(url).searchParams.get('track_name') });
  };
  try {
    const loading = brain.setTrack(first);
    await brain.setTrack(second);
    slow.resolve();
    await loading;
    assert.equal(brain.track.lyrics.lines[0].text, second.title);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the audio engine reuses its analysis buffers across frames', () => {
  const engine = new AudioEngine();
  const first = engine.tick(1 / 60);
  const second = engine.tick(1 / 60);
  assert.equal(first.spectrum, second.spectrum);
  assert.equal(second.spectrum.length, 64);
  assert.equal(second.wave.length, 128);
  assert.ok(second.spectrum.every((value) => value >= 0 && value <= 1));
});

// Integration checks run with disposable preferences and no access to real players.
const { app, BrowserWindow, screen, globalShortcut } = require('electron');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { NowPlaying } = require('../electron/nowplaying');

const profile = mkdtempSync(path.join(tmpdir(), 'aurum-test-'));
app.setPath('userData', profile);
NowPlaying.prototype.start = () => {};
const errors = [];
app.on('web-contents-created', (_, contents) => {
  contents.on('console-message', (event) => {
    if (event.level === 'error') errors.push(event.message);
  });
});
require('../electron/main');

const visible = () => BrowserWindow.getAllWindows().filter((w) => w.isVisible());
const pieces = () => visible().filter((w) => w.getTitle() === 'AURUM Holo');
const strips = () => visible().filter((w) => w.getTitle() === 'AURUM Edge Lights');
async function until(description, check) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  throw new Error('Timed out waiting for ' + description + '\n' + errors.join('\n'));
}

async function verifyDesktop() {
  const deck = await until('the deck', () => visible().find((w) => w.getTitle() === 'AURUM Deck'));
  const run = (code) => deck.webContents.executeJavaScript(code);
  const click = (selector) => run(`document.querySelector('${selector}').click()`);
  const patch = (value) => run(`window.aurum.patch(${JSON.stringify(value)})`);
  await until('the demo track', () =>
    run("document.querySelector('.dk-title')?.textContent === 'Velvet Encore'")
  );
  await click('[data-tab="audio"]');
  await click('[data-v="demo"]');
  await until('the audio source', () =>
    run("document.querySelector('[data-v=demo]').classList.contains('on')")
  );
  await click('[data-tab="elements"]');
  await click('[data-lay="booth"]');
  await until('DJ Booth and all four lights', () => pieces().length === 4 && strips().length === 4);
  await until(
    'live edge rendering',
    async () => (await run("window.aurum.action('edgeGetStatus')")).state === 'live'
  );
  const bounds = screen.getPrimaryDisplay().bounds;
  const maxDepth = Math.min(bounds.width, bounds.height) * 0.34 + 1;
  for (const strip of strips()) {
    const { width, height } = strip.getBounds();
    assert.ok(Math.min(width, height) <= maxDepth);
  }
  for (const win of visible()) {
    if (win !== deck) assert.equal(win.isFocusable(), false);
    const transparent = await win.webContents.executeJavaScript(
      "[document.documentElement, document.body].every(el => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)')"
    );
    assert.ok(transparent, win.getTitle() + ' should be transparent');
  }
  await patch({ auddToken: 'local-test-value' });
  await until('settings change', () =>
    run("window.aurum.getSettings().then(s => s.auddToken === 'local-test-value')")
  );
  const hasToken = await pieces()[0].webContents.executeJavaScript(
    "window.aurum.getSettings().then(s => 'auddToken' in s)"
  );
  assert.equal(hasToken, false);
  await patch({ auddToken: '' });
  console.log('Deck, audio, settings isolation, layout and edge strips passed');

  const victim = pieces()[0];
  victim.emit('unresponsive');
  assert.ok(victim.isDestroyed());
  await until('the watchdog to recreate a piece', () => pieces().length === 4);
  assert.ok(globalShortcut.isRegistered('CommandOrControl+Alt+Shift+X'), 'Panic shortcut unavailable');
  await patch({ hidden: true, edge: { enabled: false } });
  await until('only the deck', () => visible().length === 1 && deck.isVisible());
  console.log('Watchdog and hide-all passed');

  for (const name of ['chamber', 'fourd', 'gallery', 'lyricart']) {
    await click('[data-lay="' + name + '"]');
    await until(name, () =>
      pieces().some((w) =>
        w.webContents.getURL().includes(
          'type=' +
            {
              chamber: 'chamber',
              fourd: 'tesseract',
              gallery: 'ferro',
              lyricart: 'orb',
            }[name]
        )
      )
    );
    for (const win of pieces()) {
      await win.webContents.executeJavaScript(
        'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))'
      );
    }
  }
  await patch({ hidden: true, edge: { enabled: false } });
  console.log('3D layouts passed');
}

async function verifyWeb() {
  const web = new BrowserWindow({
    show: false,
    width: 1100,
    height: 720,
    webPreferences: { backgroundThrottling: false },
  });
  await web.loadFile(path.resolve(__dirname, '../dist-web/AURUM-Stage.html'));
  const run = (code) => web.webContents.executeJavaScript(code);
  await until('the web deck', () => run("!!document.querySelector('.dk-title')"));
  for (const [layout, piece] of [
    ['chamber', 'chamber'],
    ['gallery', 'poster'],
    ['fourd', 'tesseract'],
    ['minimal', 'card'],
  ]) {
    await run(`document.querySelector('[data-lay="${layout}"]').click()`);
    await until(layout, () => run(`!!document.querySelector('.holo-${piece}')`));
    await run('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
  }
  assert.equal(await run("document.querySelectorAll('#holos .holo').length"), 2);
  web.destroy();
  console.log('Single-file web build and layout changes passed');
}

const timeout = setTimeout(() => {
  console.error('Desktop test timeout');
  app.exit(1);
}, 60000);
app
  .whenReady()
  .then(async () => {
    await verifyDesktop();
    await verifyWeb();
    assert.deepEqual(errors, []);
    clearTimeout(timeout);
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
app.on('quit', () => {
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch (error) {
    console.warn(error.message);
  }
});

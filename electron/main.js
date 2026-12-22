const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  dialog,
  session,
  desktopCapturer,
  powerMonitor,
  systemPreferences,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { NowPlaying } = require('./nowplaying');
const macwin = require('./macwin');

const IS_MAC = process.platform === 'darwin',
  IS_WIN = process.platform === 'win32';
const winWall = IS_WIN ? require('./wallpaper-win') : null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (IS_WIN) app.setAppUserModelId('com.aurum.stage');

// ------------------------------------------------------------------ settings
const { DEFAULTS, HOLO_TYPES, merge } = require('../src/settings.js');
const { PALETTE_KEYS } = require('../src/visual/palettes.js');
const { readSettings, writeSettings } = require('./preferences');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const lockFile = () => path.join(app.getPath('userData'), 'running.lock');
let S = DEFAULTS;
let saveTimer;
function flushSettings() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    writeSettings(settingsFile(), S);
  } catch (error) {
    console.error('Could not save settings', error.message);
  }
}
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSettings, 300);
}
let onBattery = false;
const effective = () => ({ ...S, _eco: !!(S.batterySaver && onBattery) });

// ------------------------------------------------------------------ windows
const page = (name, q = '') => pathToFileURL(path.join(__dirname, '..', 'app', name + '.html')).href + q;
const webPrefs = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  backgroundThrottling: false,
  sandbox: true,
};
let engine = null,
  deck = null,
  tray = null,
  lastTrack = null,
  lastStatus = { mode: 'demo', label: 'Demo set', ok: true };
const holos = new Map(),
  overlays = new Map();
let transparencyOK = true;
const np = new NowPlaying();

const allWindows = () =>
  [deck, ...holos.values(), ...[...overlays.values()].flatMap((o) => o.wins)].filter(
    (w) => w && !w.isDestroyed()
  );
function broadcast(channel, data) {
  for (const win of allWindows()) win.webContents.send(channel, data);
}

function settingsFor(contents) {
  const settings = effective();
  if (contents !== engine?.webContents && contents !== deck?.webContents) {
    delete settings.auddToken;
    delete settings.sourceSpec;
  }
  return settings;
}

function sendSettings() {
  for (const win of [...allWindows(), engine]) {
    if (win && !win.isDestroyed()) win.webContents.send('settings', settingsFor(win.webContents));
  }
}
const engineDo = (name, arg) =>
  engine && !engine.isDestroyed()
    ? engine.webContents.executeJavaScript(
        `window.__do(${JSON.stringify(name)}, ${JSON.stringify(arg ?? null)})`,
        true
      )
    : Promise.reject(new Error('engine not ready'));

function createEngine() {
  engine = new BrowserWindow({ show: false, width: 200, height: 200, webPreferences: webPrefs });
  engine.loadURL(page('engine'));
  engine.webContents.once('did-finish-load', () => {
    if (S.sourceSpec.type !== 'demo') applySource(S.sourceSpec, true);
  });
  engine.webContents.once('render-process-gone', () => {
    lastStatus = { mode: 'demo', label: 'Demo set', ok: true };
    broadcast('engine:status', lastStatus);
    engine.destroy();
    engine = null;
    setTimeout(() => {
      if (!app.isQuitting) createEngine();
    }, 1500);
  });
}
async function applySource(spec, silent) {
  if (spec.type === 'mic' && IS_MAC) {
    try {
      await systemPreferences.askForMediaAccess('microphone');
    } catch (e) {}
  }
  const st = await engineDo('setSource', spec).catch((e) => ({
    ok: false,
    mode: 'demo',
    error: String(e.message || e),
  }));
  lastStatus = st;
  if (st?.ok && st.mode === spec.type) {
    S = merge(S, { sourceSpec: spec.type === 'file' ? { type: 'demo' } : spec });
    saveSettings();
  } else if (!st?.ok && !silent && IS_MAC && spec.type === 'system')
    st.error +=
      ' — allow AURUM Stage under System Settings › Privacy & Security › Screen & System Audio Recording.';
  broadcast('engine:status', st);
  return st;
}

// ---- The Deck. Three ways to live:
//   float   — a card you can drag anywhere
//   tucked  — slid into the right edge of the screen; only a slim arrow tab shows. Click it to slide back out.
//   menubar — not on screen at all; click AURUM's menu-bar icon and it drops down under it, click away and it goes.
const DECK_W = 400,
  DECK_H = { small: 200, big: 640 },
  TAB_W = 26;
const deckMode = () => S.deck.mode || 'float';
function deckHeight() {
  return S.deck.expanded ? DECK_H.big : DECK_H.small;
}
function deckBounds() {
  const mode = deckMode(),
    h = deckHeight();
  if (mode === 'menubar' && tray) {
    const tb = tray.getBounds(),
      d = screen.getDisplayNearestPoint({ x: tb.x, y: tb.y }),
      wa = d.workArea;
    const x = Math.round(
      Math.max(wa.x + 8, Math.min(tb.x + tb.width / 2 - DECK_W / 2, wa.x + wa.width - DECK_W - 8))
    );
    return { x, y: wa.y + 6, width: DECK_W, height: h };
  }
  const d =
      S.deck.x != null
        ? screen.getDisplayNearestPoint({ x: S.deck.x, y: S.deck.y ?? 0 })
        : screen.getPrimaryDisplay(),
    wa = d.workArea;
  let y = S.deck.y ?? wa.y + wa.height - h - 24;
  y = Math.max(wa.y + 4, Math.min(y, wa.y + wa.height - h - 4));
  if (mode === 'tucked') return { x: wa.x + wa.width - TAB_W, y, width: DECK_W + TAB_W, height: h };
  const x = Math.max(wa.x, Math.min(S.deck.x ?? wa.x + wa.width - DECK_W - 24, wa.x + wa.width - DECK_W));
  return { x, y, width: DECK_W, height: h };
}
function createDeck() {
  if (deck && !deck.isDestroyed()) {
    if (deckMode() !== 'menubar') deck.showInactive();
    return;
  }
  const b = deckBounds();
  deck = new BrowserWindow({
    ...b,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    title: 'AURUM',
    webPreferences: webPrefs,
  });
  deck.setAlwaysOnTop(true, 'screen-saver', 2); // always above the light strips
  if (IS_MAC) deck.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  deck.loadURL(page('deck'));
  deck.once('ready-to-show', () => {
    macwin.pin(deck);
    if (S.deck.visible !== false && deckMode() !== 'menubar') deck.showInactive();
  });
  deck.on('moved', () => {
    if (deckMode() !== 'float' || deck._placing) return;
    const b = deck.getBounds();
    S = { ...S, deck: { ...S.deck, x: b.x, y: b.y } };
    saveSettings();
  });
  deck.on('blur', () => {
    if (deckMode() === 'menubar' && !deck._keep) deck.hide();
  });
  deck.on('closed', () => (deck = null));
  guard(deck, 'deck');
}
function placeDeck(animate = true) {
  if (!deck || deck.isDestroyed()) return;
  const b = deckBounds();
  deck._placing = true;
  deck.setBounds(b, animate && IS_MAC);
  setTimeout(() => {
    if (deck && !deck.isDestroyed()) deck._placing = false;
  }, 400);
}
function deckSize() {
  if (!deck || deck.isDestroyed()) return;
  const want = deckBounds(),
    b = deck.getBounds();
  if (
    b.width === want.width &&
    b.height === want.height &&
    (deckMode() === 'float' || (b.x === want.x && b.y === want.y))
  )
    return;
  if (deckMode() !== 'float') return placeDeck(false);
  // floating: grow/shrink from whichever edge keeps it on screen (bottom-anchored in the lower half)
  const wa = screen.getDisplayMatching(b).workArea,
    anchorBottom = b.y + b.height / 2 > wa.y + wa.height / 2;
  let y = anchorBottom ? b.y + b.height - want.height : b.y;
  y = Math.max(wa.y, Math.min(y, wa.y + wa.height - want.height));
  deck._placing = true;
  deck.setBounds({ x: b.x, y, width: want.width, height: want.height }, false);
  setTimeout(() => deck && !deck.isDestroyed() && (deck._placing = false), 300);
}
function setDeckMode(mode) {
  if (deckMode() === 'float' && deck && !deck.isDestroyed()) {
    const b = deck.getBounds();
    S = merge(S, { deck: { x: b.x, y: b.y } });
  }
  patch({ deck: { mode, visible: true, expanded: mode === 'tucked' ? false : S.deck.expanded } });
  if (!deck) createDeck();
  if (mode === 'menubar') {
    deck.hide();
    notice('AURUM now lives in your menu bar — click its icon to open.');
  } else {
    placeDeck(true);
    deck.showInactive();
  }
}
function popDeck() {
  // menu-bar mode: drop down under the icon
  if (!deck) createDeck();
  if (deck.isVisible()) {
    deck.hide();
    return;
  }
  if (!S.deck.expanded) patch({ deck: { expanded: true } });
  placeDeck(false);
  deck.show();
  deck.focus();
}
function toggleDeck() {
  if (deckMode() === 'menubar') return popDeck();
  if (!deck) return createDeck();
  if (deck.isVisible()) {
    deck.hide();
    S = merge(S, { deck: { visible: false } });
  } else {
    placeDeck(false);
    deck.showInactive();
    S = merge(S, { deck: { visible: true } });
  }
  saveSettings();
  refreshTray();
}

// ---- Holo elements: transparent pieces pinned to the wallpaper (or floating), editable in Arrange mode
// A piece can be as large as the usable screen (it's transparent and click-through), and always stays at least partly on it.
function clampHolo(cfg, wa) {
  const w = Math.max(140, Math.min(cfg.w || 400, wa.width)),
    h = Math.max(100, Math.min(cfg.h || 400, wa.height));
  const x = Math.max(wa.x - w * 0.5, Math.min(cfg.x, wa.x + wa.width - w * 0.5)),
    y = Math.max(wa.y, Math.min(cfg.y, wa.y + wa.height - h * 0.5));
  return { x, y, w, h };
}
function holoMode(cfg) {
  return S.edit ? 'edit' : cfg.layer || 'desktop';
}
function createHolo(cfg) {
  const mode = holoMode(cfg),
    desktopLayer = mode === 'desktop',
    edit = mode === 'edit';
  const piece = HOLO_TYPES.find((h) => h.type === cfg.type);
  if (!piece) return;
  const wa = screen.getDisplayMatching({
    x: Math.round(cfg.x),
    y: Math.round(cfg.y),
    width: 10,
    height: 10,
  }).workArea;
  cfg = { ...cfg, ...clampHolo(cfg, wa) };
  const opts = {
    x: Math.round(cfg.x),
    y: Math.round(cfg.y),
    width: Math.round(cfg.w),
    height: Math.round(cfg.h),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    focusable: edit,
    movable: edit,
    enableLargerThanScreen: true,
    title: 'AURUM ' + piece.name,
    webPreferences: webPrefs,
  };
  if (desktopLayer && !IS_WIN) opts.type = 'desktop'; // macOS/Linux: desktop level, under the icons
  if (!desktopLayer) opts.alwaysOnTop = true;
  const w = new BrowserWindow(opts);
  w._mode = mode;
  if (!edit) w.setIgnoreMouseEvents(true);
  if (!desktopLayer) w.setAlwaysOnTop(true, 'floating');
  if (IS_MAC) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: !desktopLayer });
  w.loadURL(page('holo', `?id=${encodeURIComponent(cfg.id)}&type=${cfg.type}`));
  w.once('ready-to-show', async () => {
    macwin.pin(w);
    w.showInactive();
    if (IS_MAC && desktopLayer)
      w.setBounds({ x: Math.round(cfg.x), y: Math.round(cfg.y), width: opts.width, height: opts.height });
    if (IS_WIN && desktopLayer) winWall.bottom(w); // sits just above the wallpaper, below every app
  });
  if (edit) {
    let t = null;
    w.on('moved', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (w.isDestroyed()) return;
        const b = w.getBounds();
        updateHolo(cfg.id, { x: b.x, y: b.y }, true);
      }, 250);
    });
  }
  w.on('closed', () => {
    if (holos.get(cfg.id) === w) holos.delete(cfg.id);
  });
  guard(w, 'holo');
  holos.set(cfg.id, w);
}
function updateHolo(id, p, quiet) {
  S = merge(S, { holos: S.holos.map((h) => (h.id === id ? { ...h, ...p } : h)) });
  saveSettings();
  if (!quiet) {
    sendSettings();
    syncHolos();
  }
}
function addHolo(type) {
  const piece = HOLO_TYPES.find((h) => h.type === type);
  if (!piece) return;
  const [w, h] = piece.size,
    wa = screen.getPrimaryDisplay().workArea,
    n = S.holos.length;
  const cfg = {
    id: 'h' + Date.now().toString(36),
    type,
    x: wa.x + Math.round(wa.width / 2 - w / 2) + n * 30,
    y: wa.y + Math.round(wa.height / 2 - h / 2) + n * 30,
    w,
    h,
    layer: 'desktop',
  };
  patch({ holos: [...S.holos, cfg], edit: true, hidden: false }); // drop it in Arrange mode so it can be placed
}
function defaultLayout() {
  const wa = screen.getPrimaryDisplay().workArea,
    hs = Math.round(Math.min(560, wa.height * 0.62));
  return [
    {
      id: 'h-halo',
      type: 'halo',
      x: wa.x + Math.round(wa.width * 0.58 - hs / 2),
      y: wa.y + Math.round(wa.height * 0.45 - hs / 2),
      w: hs,
      h: hs,
      layer: 'desktop',
    },
    {
      id: 'h-lyrics',
      type: 'lyrics',
      x: wa.x + Math.round(wa.width * 0.04),
      y: wa.y + Math.round(wa.height * 0.3),
      w: Math.round(wa.width * 0.36),
      h: Math.round(wa.height * 0.32),
      layer: 'desktop',
    },
  ];
}
function syncHolos() {
  for (const [id, w] of holos) {
    const cfg = S.holos.find((h) => h.id === id);
    if (!cfg || w._mode !== holoMode(cfg)) {
      holos.delete(id);
      w.destroy();
    }
  }
  if (S.hidden) {
    for (const w of holos.values()) w.destroy();
    holos.clear();
    return;
  }
  for (const cfg of S.holos) if (!holos.has(cfg.id)) createHolo(cfg);
}

// ---- Edge lights: FOUR thin strip windows per display (never one full-screen window).
// Even if a GPU driver failed to composite transparency, only the screen edges could be affected.
const displaysFor = (all) => (all ? screen.getAllDisplays() : [screen.getPrimaryDisplay()]);
const stripThickness = (display = screen.getPrimaryDisplay()) => {
  const m = Math.min(display.bounds.width, display.bounds.height);
  return Math.round(Math.max(40, Math.min(m * 0.34, m * (S.edge.reach || 0.15))));
};
function createStrips(display) {
  const b = display.bounds,
    T = stripThickness(display),
    wins = [];
  const rects = [
    { x: 0, y: 0, w: b.width, h: T }, // top
    { x: 0, y: b.height - T, w: b.width, h: T }, // bottom
    { x: 0, y: T, w: T, h: b.height - 2 * T }, // left
    { x: b.width - T, y: T, w: T, h: b.height - 2 * T }, // right
  ];
  for (const r of rects) {
    const w = new BrowserWindow({
      x: b.x + r.x,
      y: b.y + r.y,
      width: r.w,
      height: r.h,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      focusable: false,
      hasShadow: false,
      enableLargerThanScreen: true,
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      title: 'AURUM Edge Lights',
      webPreferences: webPrefs,
    });
    w.setIgnoreMouseEvents(true);
    w.setAlwaysOnTop(true, 'screen-saver', 1);
    if (IS_MAC) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    w.loadURL(page('overlay', `?W=${b.width}&H=${b.height}&x=${r.x}&y=${r.y}&h=${r.h}`));
    w.once('ready-to-show', () => {
      w.setBounds({ x: b.x + r.x, y: b.y + r.y, width: r.w, height: r.h });
      macwin.pin(w);
      w.showInactive();
    });
    guard(w, 'edge');
    wins.push(w);
  }
  overlays.set(display.id, { wins, T });
}
function destroyStrips(id) {
  const o = overlays.get(id);
  if (o) o.wins.forEach((w) => !w.isDestroyed() && w.destroy());
  overlays.delete(id);
}
let edgeAlive = false,
  edgeCheckT = null;
function edgeStatus(state, reason) {
  broadcast('edgeStatus', { state, reason });
}
function syncRoom() {
  const wantOn = S.edge.enabled && !S.hidden;
  const want = wantOn && transparencyOK ? displaysFor(S.edgeAllDisplays) : [];
  for (const [id, o] of overlays) {
    const d = screen.getAllDisplays().find((x) => x.id === id);
    if (!want.find((x) => x.id === id) || !d || o.T !== stripThickness(d)) destroyStrips(id);
  }
  const fresh = want.filter((d) => !overlays.has(d.id));
  for (const d of fresh) createStrips(d);
  if (!wantOn || !transparencyOK) clearTimeout(edgeCheckT);
  if (!wantOn) {
    edgeAlive = false;
    edgeStatus('off');
  } else if (!transparencyOK) edgeStatus('blocked', 'This graphics setup cannot draw see-through windows.');
  else if (fresh.length) {
    edgeAlive = false;
    edgeStatus('starting');
    clearTimeout(edgeCheckT);
    edgeCheckT = setTimeout(() => {
      if (S.edge.enabled && !S.hidden && !edgeAlive) {
        edgeStatus('error', 'Lights did not start rendering.');
        notice('Edge lights did not start — try toggling them off and on, or lower Quality to Eco.');
      }
    }, 7000);
  }
}

// ---- Crash / hang watchdog: a broken renderer is closed immediately instead of leaving a dead window on screen.
function guard(w, kind) {
  const kill = (why) => {
    if (w.isDestroyed()) return;
    w.destroy();
    if (kind === 'edge') {
      S = merge(S, { edge: { enabled: false } });
      saveSettings();
      sendSettings();
      notice(`Edge lights were switched off (${why}).`);
      for (const id of [...overlays.keys()]) destroyStrips(id);
    } else if (kind === 'deck') {
      setTimeout(createDeck, 1500);
    } else {
      notice(`A wallpaper piece stopped responding and was closed (${why}).`);
      setTimeout(syncHolos, 2000);
    }
  };
  w.webContents.on('render-process-gone', (_e, d) => kill(d.reason || 'crashed'));
  w.on('unresponsive', () => kill('not responding'));
}
function notice(text) {
  broadcast('notice', { text, at: Date.now() });
}

// ---- Panic switch: hides every effect instantly. Same key brings the pieces back.
function panic() {
  if (!S.hidden) {
    patch({ hidden: true, edge: { enabled: false }, edit: false });
    notice('All effects hidden. Press the same keys again to bring your pieces back.');
  } else patch({ hidden: false });
  createDeck();
  deck?.show();
}

function patch(p) {
  const before = S;
  S = merge(S, p);
  saveSettings();
  sendSettings();
  if (before.openAtLogin !== S.openAtLogin)
    app.setLoginItemSettings({ openAtLogin: S.openAtLogin, openAsHidden: true });
  if (before.holos !== S.holos || before.hidden !== S.hidden || before.edit !== S.edit) syncHolos();
  if (before.edge !== S.edge || before.hidden !== S.hidden || before.edgeAllDisplays !== S.edgeAllDisplays)
    syncRoom();
  if (
    before.deck !== S.deck ||
    before.edit !== S.edit ||
    before.edge.enabled !== S.edge.enabled ||
    before.hidden !== S.hidden
  )
    refreshTray();
}

// ------------------------------------------------------------------ tray
function refreshTray() {
  if (!tray) return;
  tray.setToolTip(lastTrack?.title ? `AURUM · ${lastTrack.title}` : 'AURUM');
  if (!IS_MAC) tray.setContextMenu(trayMenu());
}
function trayMenu() {
  const m = deckMode();
  return Menu.buildFromTemplate([
    {
      label: lastTrack?.title ? `♪ ${lastTrack.title} — ${lastTrack.artist || ''}`.slice(0, 60) : 'AURUM',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: m === 'menubar' ? 'Open AURUM' : 'Show / hide the deck',
      accelerator: 'CommandOrControl+Alt+A',
      click: toggleDeck,
    },
    {
      label: 'Where the deck lives',
      submenu: [
        {
          label: 'Floating on screen',
          type: 'radio',
          checked: m === 'float',
          click: () => setDeckMode('float'),
        },
        {
          label: 'Tucked into the right edge',
          type: 'radio',
          checked: m === 'tucked',
          click: () => setDeckMode('tucked'),
        },
        {
          label: 'Only in the menu bar',
          type: 'radio',
          checked: m === 'menubar',
          click: () => setDeckMode('menubar'),
        },
      ],
    },
    {
      label: 'Arrange elements',
      type: 'checkbox',
      checked: !!S.edit,
      accelerator: 'CommandOrControl+Alt+E',
      click: (m) => patch({ edit: m.checked }),
    },
    {
      label: 'Add to wallpaper',
      submenu: HOLO_TYPES.map(({ name, type }) => ({ label: name, click: () => addHolo(type) })),
    },
    { type: 'separator' },
    {
      label: 'Concert edge lights',
      type: 'checkbox',
      checked: S.edge.enabled,
      accelerator: 'CommandOrControl+Alt+L',
      click: (m) => patch({ edge: { enabled: m.checked } }),
    },
    {
      label: 'Hide all effects',
      type: 'checkbox',
      checked: !!S.hidden,
      accelerator: 'CommandOrControl+Alt+Shift+X',
      click: panic,
    },
    {
      label: 'Identify song',
      accelerator: 'CommandOrControl+Alt+I',
      click: () => engineDo('identify').catch(() => {}),
    },
    { type: 'separator' },
    {
      label: 'Quit AURUM',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);
}
function trayImage() {
  const img = nativeImage.createFromPath(
    path.join(__dirname, '..', 'build', IS_MAC ? 'trayTemplate.png' : 'tray.png')
  );
  if (IS_MAC) img.setTemplateImage(true);
  return img;
}

// ------------------------------------------------------------------ IPC
ipcMain.handle('settings:get', (event) => settingsFor(event.sender));
ipcMain.handle('track:get', () => lastTrack);
ipcMain.on('settings:patch', (event, changes) => {
  if (event.sender === deck?.webContents) patch(changes);
  else if (changes?.holoStyles && isHolo(event.sender)) patch({ holoStyles: changes.holoStyles });
});

function isHolo(contents) {
  return [...holos.values()].some((win) => !win.isDestroyed() && win.webContents === contents);
}
ipcMain.on('emit', (event, ch, data) => {
  if (event.sender !== engine?.webContents || !['track', 'clock', 'identify', 'engine:status'].includes(ch))
    return;
  if (ch === 'track') {
    const changed = data?.id !== lastTrack?.id;
    lastTrack = data;
    if (changed) refreshTray();
  }
  if (ch === 'engine:status') {
    lastStatus = data;
    if (data.mode === 'demo') {
      S = merge(S, { sourceSpec: { type: 'demo' } });
      saveSettings();
    }
  }
  broadcast(ch, data);
});
ipcMain.on('features', (event, f) => {
  if (event.sender !== engine?.webContents) return;
  for (const w of allWindows()) if (w.isVisible()) w.webContents.send('features', f);
});
ipcMain.handle('action', async (e, name, arg) => {
  if (name === 'edgeAlive') {
    const strip = [...overlays.values()].some((group) =>
      group.wins.some((win) => !win.isDestroyed() && win.webContents === e.sender)
    );
    if (strip && !edgeAlive) {
      edgeAlive = true;
      edgeStatus('live');
    }
    return;
  }
  const pieceAction = ['removeHolo', 'updateHolo', 'resizeSelf', 'fillSelf'].includes(name);
  if (e.sender !== deck?.webContents && !(pieceAction && isHolo(e.sender))) return;
  switch (name) {
    case 'getStatus':
      return lastStatus;
    case 'control':
      return np.control(arg);
    case 'setSource':
      return applySource(arg);
    case 'listInputs':
      return engineDo('listInputs').catch(() => []);
    case 'search':
    case 'identify':
    case 'tapSync':
    case 'nudge':
      try {
        return await engineDo(name, arg);
      } catch (err) {
        throw new Error(String(err.message || err).replace(/^.*Error: /, ''));
      }
    case 'pickFile': {
      const r = await dialog.showOpenDialog({
        title: 'Play an audio file',
        properties: ['openFile'],
        filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'webm'] }],
      });
      return r.canceled || !r.filePaths[0]
        ? null
        : { url: pathToFileURL(r.filePaths[0]).href, name: path.basename(r.filePaths[0]) };
    }
    case 'addHolo':
      return addHolo(arg);
    case 'edgeGetStatus':
      return !S.edge.enabled || S.hidden
        ? { state: 'off' }
        : !transparencyOK
          ? { state: 'blocked', reason: 'This graphics setup cannot draw see-through windows.' }
          : { state: edgeAlive ? 'live' : 'starting' };
    case 'removeHolo':
      return patch({ holos: S.holos.filter((h) => h.id !== arg) });
    case 'updateHolo':
      return updateHolo(arg.id, arg.patch);
    case 'resizeSelf': {
      const w = BrowserWindow.fromWebContents(e.sender);
      if (!w || !isHolo(e.sender)) return;
      const b = w.getBounds(),
        wa = screen.getDisplayMatching(b).workArea;
      // up to the whole usable screen; if it would spill off the right/bottom, slide it back so it all stays visible
      const nw = Math.round(Math.min(arg.w, wa.width)),
        nh = Math.round(Math.min(arg.h, wa.height));
      const nx = Math.max(wa.x, Math.min(b.x, wa.x + wa.width - nw)),
        ny = Math.max(wa.y, Math.min(b.y, wa.y + wa.height - nh));
      w.setBounds({ x: nx, y: ny, width: nw, height: nh });
      const id = [...holos.entries()].find(([, x]) => x === w)?.[0];
      if (id) {
        clearTimeout(w._rt);
        w._rt = setTimeout(() => updateHolo(id, { x: nx, y: ny, w: nw, h: nh }, true), 300);
      }
      return;
    }
    case 'fillSelf': {
      // toggle: fill the whole usable screen ⇄ back to the previous size
      const w = BrowserWindow.fromWebContents(e.sender);
      if (!w) return;
      const id = [...holos.entries()].find(([, x]) => x === w)?.[0],
        cfg = S.holos.find((h) => h.id === id);
      if (!cfg) return;
      const b = w.getBounds(),
        wa = screen.getDisplayMatching(b).workArea;
      const full = Math.abs(b.width - wa.width) < 4 && Math.abs(b.height - wa.height) < 4;
      const nb = full && cfg.prev ? cfg.prev : { x: wa.x, y: wa.y, w: wa.width, h: wa.height };
      w.setBounds({
        x: Math.round(nb.x),
        y: Math.round(nb.y),
        width: Math.round(nb.w),
        height: Math.round(nb.h),
      });
      updateHolo(
        id,
        {
          x: nb.x,
          y: nb.y,
          w: nb.w,
          h: nb.h,
          prev: full ? null : { x: b.x, y: b.y, w: b.width, h: b.height },
        },
        true
      );
      return !full;
    }
    case 'deckSize':
      return deckSize();
    case 'deckMode':
      return setDeckMode(arg);
    case 'deckKeep':
      if (deck) deck._keep = !!arg;
      return;
    case 'quit':
      app.isQuitting = true;
      return app.quit();
  }
});

// ------------------------------------------------------------------ lifecycle
app.on('second-instance', () => createDeck());
app.on('activate', () => createDeck());
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  app.isQuitting = true;
  globalShortcut.unregisterAll();
  np.stop();
  flushSettings();
});
app.on('will-quit', () => {
  try {
    fs.unlinkSync(lockFile());
  } catch (e) {}
});
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

app.whenReady().then(() => {
  S = readSettings(settingsFile());
  if (IS_MAC) app.dock?.hide(); // lives in the menu bar
  const allowed = (wc, permission) =>
    wc === engine?.webContents && ['media', 'audioCapture', 'display-capture'].includes(permission);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(allowed(wc, permission)));
  session.defaultSession.setPermissionCheckHandler(allowed);
  session.defaultSession.setDisplayMediaRequestHandler((request, cb) => {
    if (request.frame !== engine?.webContents.mainFrame || !request.audioRequested) return cb({});
    desktopCapturer
      .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then((sources) => cb(sources.length ? { video: sources[0], audio: 'loopback' } : {}))
      .catch(() => cb({}));
  });
  if (S.firstRun) {
    S = merge(S, { firstRun: false, holos: defaultLayout() });
    saveSettings();
  }
  // Safe mode: if the last session didn't quit cleanly, start with edge lights off and editing disabled.
  let safeMode = false;
  if (fs.existsSync(lockFile())) {
    safeMode = true;
    S = merge(S, { edge: { enabled: false }, edit: false, hidden: false });
    saveSettings();
  }
  try {
    fs.mkdirSync(path.dirname(lockFile()), { recursive: true });
    fs.writeFileSync(lockFile(), String(Date.now()));
  } catch (e) {}
  // Transparent overlays need GPU compositing. Without it, we refuse to draw edge lights at all.
  // GPU status is only meaningful after 'gpu-info-update'. macOS always composites windows, so it's never gated there.
  transparencyOK = true;
  if (!IS_MAC)
    app.on('gpu-info-update', () => {
      const g = app.getGPUFeatureStatus?.() || {},
        ok = !String(g.gpu_compositing || 'enabled').startsWith('disabled');
      if (ok !== transparencyOK) {
        transparencyOK = ok;
        syncRoom();
        if (!ok) notice('Your graphics setup cannot draw see-through windows, so edge lights are disabled.');
      }
    });
  app.on('child-process-gone', (_e, d) => {
    if (d.type === 'GPU') {
      for (const id of [...overlays.keys()]) destroyStrips(id);
      S = merge(S, { edge: { enabled: false } });
      saveSettings();
      sendSettings();
      notice('Graphics restarted — edge lights switched off for safety.');
    }
  });
  setTimeout(() => {
    if (safeMode) notice('Started in safe mode after an unexpected exit — edge lights are off.');
  }, 2500);

  tray = new Tray(trayImage());
  // left-click: the deck (drops down in menu-bar mode) · right-click: the menu
  tray.on('click', () => toggleDeck());
  tray.on('right-click', () => tray.popUpContextMenu(trayMenu()));
  createEngine();
  createDeck();
  syncHolos();
  syncRoom();
  refreshTray();

  np.on('player', (p) => engine && !engine.isDestroyed() && engine.webContents.send('player', p));
  np.on('permission', (appName) =>
    broadcast('identify', {
      state: 'error',
      error: `Allow AURUM to read ${appName}: System Settings › Privacy & Security › Automation.`,
    })
  );
  np.start();

  const reg = (acc, fn) => {
    try {
      globalShortcut.register(acc, fn);
    } catch (e) {}
  };
  reg('CommandOrControl+Alt+Shift+X', panic);
  reg('CommandOrControl+Alt+A', toggleDeck);
  reg('CommandOrControl+Alt+E', () => patch({ edit: !S.edit }));
  reg('CommandOrControl+Alt+L', () => patch({ edge: { enabled: !S.edge.enabled } }));
  reg('CommandOrControl+Alt+I', () => engineDo('identify').catch(() => {}));
  reg('CommandOrControl+Alt+P', () =>
    patch({
      colorMode: 'palette',
      palette: PALETTE_KEYS[(PALETTE_KEYS.indexOf(S.palette) + 1) % PALETTE_KEYS.length],
    })
  );

  onBattery = powerMonitor.isOnBatteryPower?.() || false;
  powerMonitor.on('on-battery', () => {
    onBattery = true;
    sendSettings();
  });
  powerMonitor.on('on-ac', () => {
    onBattery = false;
    sendSettings();
  });
  let reflowTimer;
  const reflow = () => {
    clearTimeout(reflowTimer);
    for (const id of [...overlays.keys()]) destroyStrips(id);
    reflowTimer = setTimeout(syncRoom, 500);
  };
  screen.on('display-metrics-changed', reflow);
  screen.on('display-added', reflow);
  screen.on('display-removed', reflow);
});

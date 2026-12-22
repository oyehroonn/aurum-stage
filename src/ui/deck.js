// The Deck — a compact, glassy now-playing controller. Collapsed it's a pill; tap a chip to open one sheet.
import { ICON } from './icons.js';
import { PALETTES, PALETTE_KEYS } from '../visual/palettes.js';
import { HOLO_TYPES, HOLO_STYLES } from '../settings.js';
import { LAYOUTS, layoutTemplate } from '../layouts.js';
import { RIGS, RIG_PRESETS } from '../visual/edge.js';

const SRC_LABEL = {
  spotify: 'Spotify',
  music: 'Apple Music',
  system: 'Now playing',
  recognized: 'Identified',
  search: 'Searched',
  demo: 'Demo',
  unknown: '',
};
const seg = (key, opts) =>
  `<div class="dk-seg" data-seg="${key}">${opts.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>`;
const slider = (key, label, min, max, step) =>
  `<label class="dk-sl"><span>${label}</span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}"></label>`;
const toggle = (key, label, hint = '') =>
  `<label class="dk-tg"><span>${label}${hint ? `<em>${hint}</em>` : ''}</span><input type="checkbox" data-k="${key}"></label>`;

export function mountDeck(root, client, bus) {
  const desk = bus.isDesktop;
  const systemLabel = bus.platform === 'darwin' ? 'This Mac' : 'System';
  const playerHint =
    bus.platform === 'darwin'
      ? 'Spotify and Apple Music supply the current track and position.'
      : bus.platform === 'win32'
        ? 'Track details come from the Windows media session.'
        : 'Use Words to look up the track or identify it with AudD.';
  const intro = (t) => `<p class="dk-intro">${t}</p>`;
  root.innerHTML = `
  <button class="dk-handle" data-act="untuck" title="Bring AURUM back"><span class="hd-arrow">‹</span><span class="hd-dot"></span><span class="hd-word">AURUM</span></button>
  <div class="dk">
    <header class="dk-head">
      <span class="dk-mark">Aurum</span>
      <span class="dk-headr">
        <button class="dk-arr" data-act="arrange"><span>Arrange</span></button>
        ${
          desk
            ? `<button class="dk-ic" data-mode="tucked" title="Tuck into the side">${ICON.tuck}</button>
        <button class="dk-ic" data-mode="menubar" title="Keep only in the menu bar">${ICON.menubar}</button>`
            : ''
        }
      </span>
    </header>
    <div class="dk-top">
      <div class="dk-art"><img alt=""><i></i></div>
      <div class="dk-meta"><div class="dk-title">—</div><div class="dk-artist"></div><div class="dk-chip"></div></div>
    </div>
    <div class="dk-play">
      <div class="dk-prog"><canvas></canvas><s><i></i></s><span class="dk-t0">0:00</span><span class="dk-t1"></span></div>
      <div class="dk-tx">
        <button data-c="prev" title="Previous">${ICON.prev}</button><button data-c="playpause" class="dk-pp" title="Play / pause">${ICON.pause}</button><button data-c="next" title="Next">${ICON.next}</button>
      </div>
    </div>
    <nav class="dk-tabs">
      <button data-tab="elements">Scenes</button>
      <button data-tab="lights">Light</button>
      <button data-tab="look">Colour</button>
      <button data-tab="motion">Motion</button>
      <button data-tab="lyrics">Words</button>
      <button data-tab="audio">Sound</button>
    </nav>
    <div class="dk-sheet">
      <section data-pane="elements">
        ${intro('Set the stage. Pick a layout to start from, then add or remove pieces.')}
        <h4>Layouts</h4>
        <div class="dk-lay">${LAYOUTS.map((l) => `<button data-lay="${l.key}"><i class="lay-${l.key}"><s></s><s></s><s></s><s></s></i><b>${l.name}</b><small>${l.desc}</small></button>`).join('')}</div>
        <h4>Pieces</h4>
        <div class="dk-add">${HOLO_TYPES.map((h) => `<button data-add="${h.type}"><b>${h.name}</b><small>${h.desc}</small></button>`).join('')}</div>
        <h4>On your screen now</h4>
        <div class="dk-onscreen"></div>
      </section>
      <section data-pane="lights">
        ${intro('Light the edges of your screen, like a room at a show.')}
        <div class="dk-lhead">${toggle('edge.enabled', 'Edge lights', '')}<span class="dk-lstat" data-state="off"><i></i><b>Off</b></span></div>
        <h4>Moods</h4>
        <div class="dk-presets">${RIG_PRESETS.map((p) => `<button data-preset="${p.key}">${p.name}</button>`).join('')}</div>
        <h4>Rigs <em>mix as many as you like</em></h4>
        <div class="dk-rigs">${RIGS.map((r) => `<div class="dk-rig" data-rig="${r.key}"><button class="rg-t"><i class="rg-prev rg-${r.key}"><u></u><u></u><u></u></i><span><b>${r.name}</b><small>${r.desc}</small></span></button><input type="range" min="0" max="1.5" step="0.05" aria-label="${r.name} intensity" data-rigk="${r.key}"></div>`).join('')}</div>
        <h4>Shape</h4>
        ${slider('edge.intensity', 'Brightness', 0.1, 1.6, 0.05)}
        <label class="dk-sl"><span>How far the light reaches in</span><input type="range" data-k="edge.reach" data-commit="1" min="0.06" max="0.32" step="0.01"></label>
        ${slider('edge.speed', 'Speed', 0.3, 2.5, 0.05)}
        <div class="dk-sides"><span>Sides</span>${['top', 'bottom', 'left', 'right'].map((x) => `<button data-side="${x}">${x}</button>`).join('')}</div>
        ${toggle('edge.cue', 'A light cue on every new lyric line')}
        ${toggle('edge.strobe', 'White strobe on big drops', 'intense')}
      </section>
      <section data-pane="look">
        ${intro('Let the record choose the colours, or pick a mood yourself.')}
        ${seg('colorMode', [
          ['cover', 'From the cover'],
          ['palette', 'A palette'],
          ['mono', 'Black & white'],
        ])}
        <div class="dk-pals">${PALETTE_KEYS.map((k) => `<button data-pal="${k}" title="${PALETTES[k].name}" style="--a:${PALETTES[k].c[0]};--b:${PALETTES[k].c[2]}"><span>${PALETTES[k].name}</span></button>`).join('')}</div>
        <h4>Performance</h4>
        ${seg('quality', [
          ['eco', 'Light'],
          ['high', 'Balanced'],
          ['ultra', 'Best'],
        ])}
        ${seg('fps', [
          ['30', '30 fps'],
          ['60', '60 fps'],
          ['120', '120 fps'],
        ])}
        ${desk ? toggle('batterySaver', 'Go easy on battery') + toggle('openAtLogin', 'Open at login') : ''}
      </section>
      <section data-pane="motion">
        ${intro('How much everything breathes with the beat.')}
        ${slider('motion.reactivity', 'Reacts to the beat', 0.2, 2, 0.05)}
        ${slider('motion.speed', 'Speed', 0.2, 2.5, 0.05)}
        ${slider('motion.glow', 'Glow', 0, 2, 0.05)}
        ${slider('motion.holo', 'Hologram shimmer', 0, 1.5, 0.05)}
        ${slider('motion.shake', 'Kick shake', 0, 1.5, 0.05)}
        ${slider('motion.depth', 'Stage depth', 0, 1.5, 0.05)}
        <h4>Piece styles</h4>
        ${Object.keys(HOLO_STYLES)
          .map(
            (k) =>
              `<div class="dk-kv"><span>${HOLO_TYPES.find((h) => h.type === k)?.name || k}</span>${seg(
                'holoStyles.' + k,
                HOLO_STYLES[k].map((x) => [x, x])
              )}</div>`
          )
          .join('')}
      </section>
      <section data-pane="lyrics">
        ${intro('Lyrics, set in type that moves with the song.')}
        <h4>Style</h4>
        ${seg('lyrics.style', [
          ['stack', 'Stack'],
          ['karaoke', 'Karaoke'],
          ['float', 'Float'],
          ['type', 'Typewriter'],
        ])}
        <h4>Typeface</h4>
        ${seg('lyrics.font', [
          ['grotesk', 'Grotesk'],
          ['bodoni', 'Bodoni'],
          ['mono', 'Mono'],
        ])}
        ${seg('lyrics.align', [
          ['left', 'Left'],
          ['center', 'Centre'],
          ['right', 'Right'],
        ])}
        ${slider('lyrics.size', 'Size', 0.5, 1.8, 0.05)}
        ${toggle('lyrics.outline', 'Outline the accent words')}
        <h4>Timing</h4>
        <div class="dk-sync"><span>Words early or late?</span><button data-nudge="-0.5">−½s</button><b class="dk-off">0.0s</b><button data-nudge="0.5">+½s</button><button data-act="tap" title="Song starts now">It starts now</button></div>
        <h4>Look up a song</h4>
        <form class="dk-search"><input aria-label="Artist and title" placeholder="Artist – title" spellcheck="false"><button aria-label="Search">${ICON.search}</button></form>
        <div class="dk-msg" data-msg="search"></div>
      </section>
      <section data-pane="audio">
        ${intro('Where the music comes from, and what it is.')}
        ${seg('src', [
          ['demo', 'Demo'],
          ['mic', 'Microphone'],
          ['system', systemLabel],
          ['file', 'A file'],
        ])}
        <select aria-label="Microphone input" class="dk-dev" hidden></select>
        <div class="dk-msg" data-msg="src"></div>
        ${slider('sensitivity', 'Sensitivity', 0.3, 2.5, 0.05)}
        <h4>Name that song</h4>
        <button class="dk-id" data-act="identify">${ICON.ear}<span>Listen and identify</span></button>
        <div class="dk-msg" data-msg="id"></div>
        <label class="dk-in"><span>AudD token (for identifying)</span><input type="password" data-k="auddToken" placeholder="from audd.io" spellcheck="false"></label>
        ${toggle('autoIdentify', 'Keep listening', 'names new songs automatically')}
        <p class="dk-note">${playerHint} Identification sends a seven-second audio clip to AudD. Your token is saved on this device.</p>
        ${desk ? `<p class="dk-note"><b>${bus.platform === 'darwin' ? '⌥⌘⇧X' : 'Ctrl+Alt+Shift+X'}</b> hides every effect at once. Press it again to bring them back.</p><button class="dk-quit" data-act="quit">Quit AURUM</button>` : ''}
      </section>
    </div>
  </div>`;

  const $ = (s) => root.querySelector(s),
    $$ = (s) => [...root.querySelectorAll(s)];
  const get = (k) => k.split('.').reduce((o, x) => o?.[x], client.S);
  const patchKey = (key, value) => {
    const patch = key.split('.').reduceRight((child, parent) => ({ [parent]: child }), value);
    bus.patch(patch);
  };
  const msg = (k, text, err) => {
    const m = $(`[data-msg="${k}"]`);
    if (m) {
      m.textContent = text || '';
      m.classList.toggle('err', !!err);
    }
  };
  let srcMode = 'demo';

  // tabs → sheet
  const open = (tab) => {
    const expanded = tab && !(client.S.deck.expanded && client.S.deck.tab === tab);
    bus.patch({ deck: { expanded, tab: tab || client.S.deck.tab } });
  };
  $$('[data-tab]').forEach((b) => (b.onclick = () => open(b.dataset.tab)));
  $$('[data-c]').forEach((b) => (b.onclick = () => bus.action('control', b.dataset.c)));
  $('[data-act="arrange"]').onclick = () => bus.patch({ edit: !client.S.edit });
  $$('[data-mode]').forEach((b) => (b.onclick = () => bus.action('deckMode', b.dataset.mode)));
  $('[data-act="untuck"]').onclick = () => bus.action('deckMode', 'float');
  // keep the menu-bar dropdown open while a system dialog (file picker) is up
  const keep = (v) => bus.action('deckKeep', v);
  $('[data-act="quit"]')?.addEventListener('click', () => bus.action('quit'));
  $('[data-act="tap"]').onclick = () => bus.action('tapSync');
  $$('[data-nudge]').forEach(
    (b) =>
      (b.onclick = () =>
        patchKey('lyrics.offset', Math.round(((client.S.lyrics.offset || 0) + +b.dataset.nudge) * 10) / 10))
  );
  $$('[data-add]').forEach((b) => (b.onclick = () => bus.action('addHolo', b.dataset.add)));
  $$('[data-lay]').forEach(
    (b) =>
      (b.onclick = () => {
        const sc = window.screen;
        const area = desk
          ? { x: sc.availLeft || 0, y: sc.availTop || 0, w: sc.availWidth, h: sc.availHeight }
          : { x: 0, y: 0, w: innerWidth, h: innerHeight };
        const L = layoutTemplate(b.dataset.lay, area);
        bus.patch({ ...L.patch, holos: L.holos, hidden: false, edit: false });
      })
  );
  // notices (safety messages, permissions) take over the chip line for a few seconds
  let noticeT = null;
  bus.onNotice?.((n) => {
    const c = $('.dk-chip');
    c.textContent = n.text;
    c.classList.add('warn');
    c.title = n.text;
    clearTimeout(noticeT);
    noticeT = setTimeout(() => {
      c.classList.remove('warn');
      paintTrack();
    }, 9000);
  });
  $$('[data-pal]').forEach(
    (b) => (b.onclick = () => bus.patch({ palette: b.dataset.pal, colorMode: 'palette' }))
  );
  $$('[data-seg]').forEach((s) =>
    s.querySelectorAll('button').forEach(
      (b) =>
        (b.onclick = async () => {
          const k = s.dataset.seg,
            v = b.dataset.v;
          if (k === 'src') return setSource(v);
          patchKey(k, k === 'fps' ? +v : v);
        })
    )
  );
  $$('input[type=range][data-k]').forEach(
    (el) =>
      (el[el.dataset.commit ? 'onchange' : 'oninput'] = () => patchKey(el.dataset.k, parseFloat(el.value)))
  );
  $$('[data-preset]').forEach(
    (b) =>
      (b.onclick = () => {
        const p = RIG_PRESETS.find((x) => x.key === b.dataset.preset);
        const rigs = Object.fromEntries(RIGS.map((r) => [r.key, p.rigs[r.key] || 0]));
        bus.patch({ edge: { enabled: true, preset: p.key, rigs, reach: p.reach, intensity: p.intensity } });
      })
  );
  $$('.dk-rig .rg-t').forEach(
    (b) =>
      (b.onclick = () => {
        const k = b.parentElement.dataset.rig,
          cur = +client.S.edge.rigs?.[k] || 0;
        bus.patch({ edge: { enabled: true, preset: '', rigs: { [k]: cur > 0 ? 0 : 1 } } });
      })
  );
  $$('[data-rigk]').forEach(
    (el) =>
      (el.oninput = () =>
        bus.patch({ edge: { preset: '', rigs: { [el.dataset.rigk]: parseFloat(el.value) } } }))
  );
  $$('[data-side]').forEach(
    (b) =>
      (b.onclick = () => {
        const k = b.dataset.side;
        bus.patch({ edge: { sides: { [k]: client.S.edge.sides?.[k] === false } } });
      })
  );
  const lstat = $('.dk-lstat');
  const paintStatus = (st) => {
    const map = {
      off: 'Off',
      starting: 'Starting…',
      live: 'Live',
      blocked: 'Unavailable',
      error: 'Not rendering',
    };
    lstat.dataset.state = st.state;
    lstat.querySelector('b').textContent = map[st.state] || st.state;
    lstat.title = st.reason || '';
  };
  bus.onEdgeStatus?.(paintStatus);
  if (desk) bus.action('edgeGetStatus').then((st) => st && paintStatus(st));
  else lstat.style.display = 'none';
  $$('input[type=checkbox][data-k]').forEach(
    (el) => (el.onchange = () => patchKey(el.dataset.k, el.checked))
  );
  $$('input[type=password][data-k], input[type=text][data-k]').forEach(
    (el) => (el.onchange = () => patchKey(el.dataset.k, el.value.trim()))
  );
  $('.dk-search').onsubmit = async (e) => {
    e.preventDefault();
    const q = $('.dk-search input').value.trim();
    if (!q) return;
    msg('search', 'Searching…');
    try {
      const t = await bus.action('search', q);
      msg('search', t ? `Loaded “${t.title}”. Click “It starts now” when the song begins.` : 'No match');
    } catch (err) {
      msg('search', err.message, true);
    }
  };
  $('[data-act="identify"]').onclick = async () => {
    msg('id', 'Listening for 7 seconds…');
    try {
      const t = await bus.action('identify');
      msg('id', t ? `It's “${t.title}” — ${t.artist}` : 'No match — try when the chorus hits.');
    } catch (err) {
      msg('id', err.message, true);
    }
  };
  const dev = $('.dk-dev');
  const sourceButtons = $$('[data-seg="src"] button');
  function showSource(status) {
    if (!status) return;
    srcMode = status.mode;
    for (const button of sourceButtons) button.classList.toggle('on', button.dataset.v === srcMode);
    dev.hidden = srcMode !== 'mic' || dev.options.length < 2;
    msg('src', status.error || status.label, !status.ok);
  }
  async function setSource(type, deviceId) {
    if (sourceButtons.some((button) => button.disabled)) return;
    sourceButtons.forEach((button) => (button.disabled = true));
    msg('src', type === 'system' ? 'Allow audio capture if asked…' : 'Connecting…');
    try {
      let spec = { type, deviceId };
      if (type === 'file') {
        keep(true);
        const file = await bus.action('pickFile');
        if (!file) return msg('src', '');
        spec = { type, ...file };
      }
      const status = await bus.action('setSource', spec);
      showSource(status);
      if (status.mode === 'mic') {
        const devices = await bus.action('listInputs');
        dev.replaceChildren(
          ...devices.map((device) => new Option(device.label, device.id, false, device.id === deviceId))
        );
        dev.hidden = devices.length < 2;
      }
    } catch (error) {
      msg('src', error.message, true);
    } finally {
      if (type === 'file') keep(false);
      sourceButtons.forEach((button) => (button.disabled = false));
    }
  }
  dev.onchange = () => setSource('mic', dev.value);
  bus.onStatus?.(showSource);
  if (desk) bus.action('getStatus').then(showSource);
  else showSource({ mode: 'demo', ok: true });
  bus.onIdentify?.((e) => {
    if (e.state === 'listening') msg('id', 'Listening…');
    else if (e.state === 'done') msg('id', `It's “${e.title}”`);
    else if (e.state === 'error') msg('id', e.error, true);
  });

  let previousPieces;
  let expanded;
  function renderPieces(pieces) {
    const list = $('.dk-onscreen');
    const key = pieces.map((piece) => piece.id).join(',');
    if (key === previousPieces) return;
    previousPieces = key;
    list.replaceChildren();
    if (!pieces.length) {
      list.innerHTML = '<em>Nothing yet. Pick a layout or a piece above.</em>';
      return;
    }
    for (const piece of pieces) {
      const item = document.createElement('span');
      item.textContent = HOLO_TYPES.find((type) => type.type === piece.type)?.name || piece.type;
      const button = document.createElement('button');
      button.title = 'Remove ' + item.textContent;
      button.innerHTML = ICON.close;
      button.onclick = () => bus.action('removeHolo', piece.id);
      item.append(button);
      list.append(item);
    }
  }

  function render() {
    const S = client.S;
    root.classList.toggle('expanded', !!S.deck.expanded);
    root.dataset.mode = S.deck.mode || 'float';
    $$('[data-tab]').forEach((b) =>
      b.classList.toggle('on', S.deck.expanded && S.deck.tab === b.dataset.tab)
    );
    $$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== S.deck.tab));
    $('[data-act="arrange"]').classList.toggle('on', !!S.edit);
    $('[data-act="arrange"] span').textContent = S.edit ? 'Done' : 'Arrange';
    $$('[data-seg]').forEach((s) => {
      if (s.dataset.seg === 'src') return;
      const v = String(get(s.dataset.seg));
      s.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    });
    $$('[data-k]').forEach((el) => {
      const v = get(el.dataset.k);
      if (el.type === 'checkbox') el.checked = !!v;
      else if (document.activeElement !== el && v !== undefined) el.value = v;
    });
    $$('[data-pal]').forEach((b) =>
      b.classList.toggle('on', S.colorMode === 'palette' && S.palette === b.dataset.pal)
    );
    $$('.dk-rig').forEach((r) => {
      const v = +S.edge.rigs?.[r.dataset.rig] || 0;
      r.classList.toggle('on', v > 0);
      const inp = r.querySelector('input');
      if (document.activeElement !== inp) inp.value = v || 1;
    });
    $$('[data-preset]').forEach((b) => b.classList.toggle('on', S.edge.preset === b.dataset.preset));
    $$('[data-side]').forEach((b) => b.classList.toggle('on', S.edge.sides?.[b.dataset.side] !== false));
    $('.dk-off').textContent = (S.lyrics.offset > 0 ? '+' : '') + (S.lyrics.offset || 0).toFixed(1) + 's';
    renderPieces(S.holos);
    paintTrack();
    if (expanded !== S.deck.expanded) {
      expanded = S.deck.expanded;
      if (desk) bus.action('deckSize');
    }
  }
  function paintTrack() {
    const P = client.palette;
    root.style.setProperty('--acc', P.c[0]);
    root.style.setProperty('--acc2', P.c[2]);
    root.style.setProperty('--ink', P.ink);
    const t = client.track;
    $('.dk-title').textContent = t?.title || 'Nothing playing';
    $('.dk-artist').textContent = t?.artist || 'Play something in Spotify or Apple Music';
    const ly =
      t?.lyricsStatus === 'ok'
        ? 'synced lyrics'
        : t?.lyricsStatus === 'loading'
          ? 'finding lyrics'
          : t?.lyricsStatus === 'instrumental'
            ? 'instrumental'
            : t
              ? 'no lyrics'
              : '';
    if (!$('.dk-chip').classList.contains('warn'))
      $('.dk-chip').textContent = client.S.hidden
        ? 'Effects hidden'
        : [SRC_LABEL[t?.source] || '', ly].filter(Boolean).join(' · ');
    const img = $('.dk-art img');
    if (t?.art && img.src !== t.art) img.src = t.art;
    img.style.opacity = t?.art ? 1 : 0;
    const playing = client.clock?.playing ?? t?.playing;
    $('.dk-pp').innerHTML = playing ? ICON.pause : ICON.play;
    $('.dk-tx').classList.toggle('off', !['spotify', 'music', 'system'].includes(t?.source));
  }
  client.on((change) => (change === 'track' ? paintTrack() : render()));

  // live strip: spectrum + progress, cheap
  const cv = $('.dk-prog canvas'),
    bar = $('.dk-prog i'),
    t0 = $('.dk-t0'),
    t1 = $('.dk-t1'),
    ring = $('.dk-art i');
  const fmt = (s) => (s > 0 ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '');
  const g = cv.getContext('2d');
  let lastT = performance.now(),
    lastPP = null;
  (function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    const a = client.step(dt);
    const dpr = window.devicePixelRatio || 1,
      w = cv.clientWidth,
      h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // a quiet line drawing of the sound, mirrored like a waveform
    g.strokeStyle = client.palette.c[0];
    g.globalAlpha = 0.7;
    g.lineWidth = 1.2;
    g.lineJoin = 'round';
    g.beginPath();
    const n = 48,
      mid = h / 2;
    for (let i = 0; i <= n; i++) {
      const k = i / n,
        v = a.spectrum[Math.min(63, Math.round((k < 0.5 ? k : 1 - k) * 2 * 40) + 2)] || 0,
        y = mid - v * mid * 0.9 * Math.sin(k * Math.PI * 18 + now / 400);
      i ? g.lineTo(k * w, y) : g.moveTo(0, y);
    }
    g.stroke();
    g.globalAlpha = 1;
    const tr = client.track,
      pos = client.position() - (client.S.lyrics.offset || 0),
      dur = tr?.duration || 0;
    bar.style.transform = `scaleX(${dur ? Math.min(1, pos / dur).toFixed(4) : 0})`;
    const elapsed = fmt(pos) || '0:00',
      total = fmt(dur);
    if (t0.textContent !== elapsed) t0.textContent = elapsed;
    if (t1.textContent !== total) t1.textContent = total;
    ring.style.opacity = (0.25 + a.pulse * 0.75).toFixed(3);
    const pp = client.clock?.playing;
    if (pp !== lastPP) {
      lastPP = pp;
      paintTrack();
    }
  })(lastT);
  return { render };
}

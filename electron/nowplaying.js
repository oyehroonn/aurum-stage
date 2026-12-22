// Reads what's playing from the OS — no logins.
//  macOS: Spotify + Apple Music via AppleScript (asks once for Automation permission).
//  Windows: the system media session (SMTC) — Spotify, browsers, Apple Music, anything in the media flyout.
const { execFile, spawn } = require('child_process');
const { EventEmitter } = require('events');

const num = (s) => parseFloat(String(s || '0').replace(',', '.')) || 0;

class NowPlaying extends EventEmitter {
  constructor() {
    super();
    this.active = null;
    this.timer = null;
    this.denied = {};
  }
  start() {
    this.stopped = false;
    if (process.platform === 'darwin') this._mac();
    else if (process.platform === 'win32') this._win();
  }
  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.ps?.kill();
    this.ps = null;
  }

  // ---------------- macOS
  _osa(script) {
    return new Promise((res) =>
      execFile('osascript', ['-e', script], { timeout: 4000 }, (err, out, errout) =>
        res(err ? { err: String(errout || err.message) } : { out: String(out).trim() })
      )
    );
  }
  _running() {
    return new Promise((res) =>
      execFile('ps', ['-axo', 'comm'], (e, out) =>
        res({
          spotify: /Spotify\.app\/Contents\/MacOS\/Spotify$/m.test(out || ''),
          music: /Music\.app\/Contents\/MacOS\/Music$/m.test(out || ''),
        })
      )
    );
  }
  async _macPoll() {
    if (this.polling || this.stopped) return;
    this.polling = true;
    try {
      await this._readPlayers();
    } finally {
      this.polling = false;
    }
  }
  async _readPlayers() {
    const run = await this._running(),
      got = [];
    const script = (app, art) => `tell application "${app}"
      if player state is stopped then return "STOPPED"
      set t to current track
      return (name of t) & tab & (artist of t) & tab & (album of t) & tab & ((duration of t) as text) & tab & ((player position) as text) & tab & ((player state) as text) & tab & ${art}
    end tell`;
    for (const [key, app, art, msDur] of [
      ['spotify', 'Spotify', '(artwork url of t)', true],
      ['music', 'Music', '""', false],
    ]) {
      if (!run[key] || this.denied[key]) continue;
      const r = await this._osa(script(app, art));
      if (r.err) {
        if (/-1743|not allowed|Not authorized/i.test(r.err)) {
          this.denied[key] = true;
          this.emit('permission', app);
        }
        continue;
      }
      if (!r.out || r.out === 'STOPPED') continue;
      const [title, artist, album, dur, pos, state, artUrl] = r.out.split('\t');
      got.push({
        source: key,
        app,
        title,
        artist,
        album,
        duration: msDur ? num(dur) / 1000 : num(dur),
        position: num(pos),
        playing: state === 'playing',
        artUrl: artUrl || null,
        at: Date.now(),
      });
    }
    const pick = got.find((x) => x.playing) || got[0] || null;
    this._update(pick);
  }
  _update(player) {
    const previous = this.active;
    this.active = player;
    if (player) this.emit('player', player);
    else if (previous?.playing) {
      const now = Date.now();
      this.emit('player', {
        ...previous,
        playing: false,
        position: previous.position + (now - previous.at) / 1000,
        at: now,
      });
    }
  }
  _mac() {
    this._macPoll();
    this.timer = setInterval(() => this._macPoll(), 1000);
  }

  // ---------------- Windows (persistent PowerShell reading SMTC)
  _win() {
    const ps =
      String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` +
      '`' +
      String.raw`1' })[0]
function Await($op, $type) { $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$lastKey = ''
while ($true) {
  try {
    $s = $mgr.GetCurrentSession()
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $tl = $s.GetTimelineProperties(); $pb = $s.GetPlaybackInfo()
      $key = "$($p.Title)|$($p.Artist)"; $art = ''
      if ($key -ne $lastKey) {
        $lastKey = $key
        if ($p.Thumbnail) { try { $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]); $ns = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st); $ms = New-Object System.IO.MemoryStream; $ns.CopyTo($ms); $art = [Convert]::ToBase64String($ms.ToArray()) } catch {} }
      }
      @{ title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; position = $tl.Position.TotalSeconds; duration = $tl.EndTime.TotalSeconds; status = [string]$pb.PlaybackStatus; app = $s.SourceAppUserModelId; art = $art; updated = $tl.LastUpdatedTime.ToUnixTimeMilliseconds() } | ConvertTo-Json -Compress
    } else { '{}' }
  } catch { '{}' }
  Start-Sleep -Milliseconds 1000
}`;
    const start = () => {
      this.ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        windowsHide: true,
      });
      let buf = '';
      this.ps.stdout.setEncoding('utf8');
      this.ps.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith('{')) continue;
          try {
            const j = JSON.parse(line);
            if (!j.title) {
              this._update(null);
              continue;
            }
            const art = j.art ? 'data:image/jpeg;base64,' + j.art : null;
            const playing = j.status === 'Playing';
            const drift = playing && j.updated > 0 ? (Date.now() - j.updated) / 1000 : 0;
            const src = /spotify/i.test(j.app || '') ? 'spotify' : 'system';
            const p = {
              source: src,
              app: j.app,
              title: j.title,
              artist: j.artist,
              album: j.album,
              duration: j.duration || 0,
              position: (j.position || 0) + Math.max(0, Math.min(drift, 3600)),
              playing,
              artData: art,
              at: Date.now(),
            };
            this._update(p);
          } catch (e) {}
        }
      });
      this.ps.on('error', (error) => console.warn('Media session unavailable', error.message));
      this.ps.once('close', () => {
        this.ps = null;
        if (!this.stopped) this.timer = setTimeout(start, 5000);
      });
    };
    start();
  }

  control(cmd) {
    if (process.platform === 'darwin') {
      const app = this.active?.app;
      if (!app) return;
      const verb = { playpause: 'playpause', next: 'next track', prev: 'previous track' }[cmd];
      if (verb)
        this._osa(`tell application "${app}" to ${verb}`).then(() => setTimeout(() => this._macPoll(), 250));
    } else if (process.platform === 'win32') {
      const m = {
        playpause: 'TryTogglePlayPauseAsync',
        next: 'TrySkipNextAsync',
        prev: 'TrySkipPreviousAsync',
      }[cmd];
      if (!m) return;
      const ps = `[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null; Add-Type -AssemblyName System.Runtime.WindowsRuntime; $g = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]; $t = $g.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]).Invoke($null, @([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync())); $t.Wait(-1) | Out-Null; $s = $t.Result.GetCurrentSession(); if ($s) { $null = $s.${m}() }`;
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', ps],
        { windowsHide: true, timeout: 8000 },
        () => {}
      );
    }
  }
}
module.exports = { NowPlaying };

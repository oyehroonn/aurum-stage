// Lyrics + artwork lookups. LRCLIB (open synced-lyrics database) and the iTunes Search API.
const UA = { 'Lrclib-Client': 'AURUM Stage (https://github.com/oyehroonn/aurum-stage)' };
const request = (url, options) => fetch(url, { signal: AbortSignal.timeout(10000), ...options });

export function parseLRC(lrc) {
  if (!lrc) return [];
  const out = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
    if (!tags.length) continue;
    let text = raw.replace(/\[[^\]]*\]/g, '').trim();
    // enhanced LRC word stamps: <mm:ss.xx>word
    let words = null;
    if (/<\d+:\d+/.test(text)) {
      words = [...text.matchAll(/<(\d+):(\d+(?:\.\d+)?)>\s*([^<]*)/g)]
        .map((m) => ({ t: +m[1] * 60 + parseFloat(m[2]), w: m[3].trim() }))
        .filter((x) => x.w);
      text = text
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }
    for (const t of tags) out.push({ t: +t[1] * 60 + parseFloat(t[2].replace(':', '.')), text, words });
  }
  return out.sort((a, b) => a.t - b.t);
}

const clean = (s) =>
  (s || '')
    .replace(/\s*[\(\[](feat|ft|with|remaster|live|radio edit|explicit)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s+-\s+(remaster|single|radio).*$/i, '')
    .trim();

export async function fetchLyrics({ title, artist, album, duration }) {
  if (!title) return null;
  const q = new URLSearchParams({ track_name: clean(title), artist_name: clean(artist || '') });
  if (album) q.set('album_name', album);
  if (duration) q.set('duration', Math.round(duration));
  let hit = null;
  try {
    const r = await request('https://lrclib.net/api/get?' + q, { headers: UA });
    if (r.ok) hit = await r.json();
  } catch (e) {}
  if (!hit || (!hit.syncedLyrics && !hit.instrumental)) {
    try {
      const r = await request(
        'https://lrclib.net/api/search?' +
          new URLSearchParams({ track_name: clean(title), artist_name: clean(artist || '') }),
        { headers: UA }
      );
      if (r.ok) {
        const list = await r.json();
        const near = (x) => (duration ? Math.abs((x.duration || 0) - duration) : 0);
        hit = list.filter((x) => x.syncedLyrics).sort((a, b) => near(a) - near(b))[0] || list[0] || hit;
      }
    } catch (e) {}
  }
  if (!hit) return { synced: false, lines: [], plain: '', instrumental: false };
  return {
    synced: !!hit.syncedLyrics,
    lines: parseLRC(hit.syncedLyrics),
    plain: hit.plainLyrics || '',
    instrumental: !!hit.instrumental,
  };
}

export async function lookupTrack(query) {
  try {
    const r = await request(
      'https://itunes.apple.com/search?' + new URLSearchParams({ term: query, entity: 'song', limit: '1' })
    );
    const x = (await r.json()).results?.[0];
    if (!x) return null;
    return {
      title: x.trackName,
      artist: x.artistName,
      album: x.collectionName,
      duration: (x.trackTimeMillis || 0) / 1000,
      artUrl: (x.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
    };
  } catch (e) {
    return null;
  }
}

export async function toDataUrl(url) {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  try {
    if (new URL(url).protocol !== 'https:') return null;
    const response = await request(url);
    if (!response.ok) return null;
    const b = await response.blob();
    return await new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => res(null);
      fr.readAsDataURL(b);
    });
  } catch (e) {
    return null;
  }
}

// AudD music recognition — the user brings their own API token.
export async function recognize(blob, token) {
  const fd = new FormData();
  fd.append('api_token', token);
  fd.append('return', 'apple_music,spotify');
  fd.append('file', blob, 'clip.webm');
  const r = await request('https://api.audd.io/', { method: 'POST', body: fd });
  const j = await r.json();
  if (j.status !== 'success') throw new Error(j.error?.error_message || 'Recognition failed');
  if (!j.result) return null;
  const x = j.result;
  const tc = (x.timecode || '0:00').split(':').map(Number);
  const art =
    x.apple_music?.artwork?.url?.replace('{w}', '600').replace('{h}', '600') ||
    x.spotify?.album?.images?.[0]?.url ||
    null;
  const duration = (x.apple_music?.durationInMillis || x.spotify?.duration_ms || 0) / 1000;
  return {
    title: x.title,
    artist: x.artist,
    album: x.album,
    duration,
    artUrl: art,
    position: tc.reduce((a, v) => a * 60 + v, 0),
  };
}

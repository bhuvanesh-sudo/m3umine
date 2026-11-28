import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import sax from 'sax';

const DAY = 24 * 3600e3;

/** "20261129203000 +0530" → epoch ms */
export function parseXmltvTime(s) {
  const m = String(s).trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/);
  if (!m) return NaN;
  const [, y, mo, d, h, mi, se = '00', tz] = m;
  let t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  if (tz) {
    const sign = tz[0] === '-' ? -1 : 1;
    t -= sign * (+tz.slice(1, 3) * 60 + +tz.slice(3, 5)) * 60e3;
  }
  return t;
}

/** Stream-parse XMLTV, keeping programmes that overlap [now, now + 24h). */
export function parseXMLTV(stream, now = Date.now()) {
  return new Promise((resolve, reject) => {
    const channels = new Map();
    const get = (id) => { if (!channels.has(id)) channels.set(id, { names: [], programmes: [] }); return channels.get(id); };
    const parser = sax.createStream(true, { trim: true });
    let cur = null; let text = ''; let inName = false; let inTitle = false; let channelId = null;

    parser.on('opentag', (n) => {
      if (n.name === 'channel') channelId = n.attributes.id;
      else if (n.name === 'display-name' && channelId) { inName = true; text = ''; }
      else if (n.name === 'programme') {
        cur = { channel: n.attributes.channel, start: parseXmltvTime(n.attributes.start), stop: parseXmltvTime(n.attributes.stop), title: '' };
      } else if (n.name === 'title' && cur && !cur.title) { inTitle = true; text = ''; }
    });
    parser.on('text', (t) => { if (inName || inTitle) text += t; });
    parser.on('cdata', (t) => { if (inName || inTitle) text += t; });
    parser.on('closetag', (name) => {
      if (name === 'display-name' && inName) { get(channelId).names.push(text.trim()); inName = false; }
      else if (name === 'channel') channelId = null;
      else if (name === 'title' && inTitle) { cur.title = text.trim(); inTitle = false; }
      else if (name === 'programme' && cur) {
        if (cur.stop > now && cur.start < now + DAY && cur.title && cur.channel) {
          get(cur.channel).programmes.push({ title: cur.title, start: cur.start, stop: cur.stop });
        }
        cur = null;
      }
    });
    parser.on('error', reject);
    parser.on('end', () => {
      for (const c of channels.values()) c.programmes.sort((a, b) => a.start - b.start);
      resolve(channels);
    });
    stream.on('error', reject);
    stream.pipe(parser);
  });
}

const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Now/Next lookup with a per-URL cache. fetchUpstream(url, headers) → Response. */
export function createGuide({ fetchUpstream, refreshMs = 6 * 3600e3, log = () => {} }) {
  const cache = new Map(); // url -> { at, promise }

  async function load(url, headers, now) {
    const res = await fetchUpstream(url, headers);
    if (!res.ok) throw new Error(`guide returned ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    let stream = Readable.from([buf]);
    if (buf[0] === 0x1f && buf[1] === 0x8b) stream = stream.pipe(createGunzip());
    const map = await parseXMLTV(stream, now);
    const byId = new Map(); const byName = new Map();
    for (const [id, c] of map) {
      byId.set(id.toLowerCase(), c);
      for (const n of c.names) { const k = norm(n); if (k && !byName.has(k)) byName.set(k, c); }
    }
    return { byId, byName };
  }

  function getIndex(pl, now) {
    const hit = cache.get(pl.guideUrl);
    if (hit && now - hit.at < refreshMs) return hit.promise;
    const promise = load(pl.guideUrl, pl.headers || {}, now).catch((e) => { log(`Guide unavailable: ${e.message}`); return null; });
    cache.set(pl.guideUrl, { at: now, promise });
    return promise;
  }

  async function nowNext(pl, channels, now = Date.now()) {
    if (!pl?.guideUrl) return {};
    const index = await getIndex(pl, now);
    if (!index) return {};
    const out = {};
    for (const ch of channels) {
      const key = norm(ch.name);
      const c = (ch.tvgId && index.byId.get(ch.tvgId.toLowerCase())) || (key ? index.byName.get(key) : undefined);
      if (!c) continue;
      const list = c.programmes.filter((p) => p.stop > now);
      const nowP = list.find((p) => p.start <= now) || null;
      const next = list.find((p) => p.start >= (nowP ? nowP.stop : now)) || null;
      if (nowP || next) out[ch.id] = { now: nowP, next };
    }
    return out;
  }

  return { nowNext };
}

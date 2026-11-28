import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseM3U } from './m3u.js';
import { channelId } from './ids.js';
import { fetchUpstream, probeType, streamUrl, handleStream } from './proxy.js';

const CACHE_MS = 10 * 60 * 1000;
export const FAILED_TTL_MS = 7 * 24 * 3600e3;
const newId = () => randomBytes(4).toString('hex');

export function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export async function readBody(req, limit = 50 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('too large'), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}

const cleanHeaders = (h) => {
  const out = {};
  for (const k of ['Referer', 'User-Agent']) if (h && typeof h[k] === 'string' && h[k].trim()) out[k] = h[k].trim();
  return out;
};

/** All API state + routes. deps: { store, allowlist, dataDir, timeoutMs, guide } */
export function createApi(deps) {
  const { store, allowlist, dataDir, timeoutMs } = deps;
  const cache = new Map();          // playlistId -> { at, channels }
  const byId = new Map();           // channelId -> channel
  const keyHeaders = new Map();     // k -> headers
  let oneoffN = 0;

  const playlist = (id) => store.get().playlists.find((p) => p.id === id);

  async function channelsFor(pl, refresh = false) {
    const hit = cache.get(pl.id);
    if (hit && !refresh && Date.now() - hit.at < CACHE_MS) return hit.channels;
    let text;
    if (pl.file) text = readFileSync(join(dataDir, 'playlists', pl.file), 'utf8');
    else {
      allowlist.addUrl(pl.url);
      const { res, timer } = await fetchUpstream(pl.url, pl.headers, { timeoutMs });
      clearTimeout(timer);
      if (!res.ok) throw Object.assign(new Error(`Playlist returned ${res.status}`), { status: 502 });
      text = await res.text();
    }
    const { tvgUrl, channels } = parseM3U(text, pl.id, channelId);
    for (const ch of channels) {
      allowlist.addUrl(ch.url);
      byId.set(ch.id, ch);
      keyHeaders.set(ch.id, { ...pl.headers, ...ch.headers });
    }
    if (tvgUrl && !pl.guideUrl) { pl.guideUrl = tvgUrl; if (playlist(pl.id)) await store.update(() => {}); }
    if (pl.guideUrl || tvgUrl) allowlist.addUrl(pl.guideUrl || tvgUrl);
    cache.set(pl.id, { at: Date.now(), channels });
    return channels;
  }

  async function findChannel(id) {
    if (byId.has(id)) return byId.get(id);
    const pl = playlist(id.split(':')[0]);
    if (pl) { try { await channelsFor(pl); } catch { /* fall through */ } }
    return byId.get(id) || null;
  }

  const headersFor = (k) => keyHeaders.get(k) || {};

  async function route(req, res) {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname; const m = req.method;
    const body = async () => { const t = await readBody(req); return t ? JSON.parse(t) : {}; };

    if (m === 'GET' && path === '/api/state') {
      const { playlists, favorites, lastChannel, failed = {} } = store.get();
      const fresh = Object.entries(failed).filter(([, t]) => Date.now() - t < FAILED_TTL_MS).map(([id]) => id);
      return json(res, 200, { playlists, favorites, lastChannel, failed: fresh });
    }
    if (m === 'PUT' && path === '/api/failed') {
      const { channelId: id, failed } = await body();
      if (!id) return json(res, 400, { error: 'Missing channel.' });
      await store.update((s) => {
        s.failed ||= {};
        if (failed) s.failed[id] = Date.now(); else delete s.failed[id];
        for (const [k, t] of Object.entries(s.failed)) if (Date.now() - t >= FAILED_TTL_MS) delete s.failed[k];
      });
      return json(res, 200, { ok: true });
    }
    if (m === 'DELETE' && path === '/api/failed') {
      await store.update((s) => { s.failed = {}; });
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && path === '/api/playlists') {
      const b = await body();
      if (!b.url && !b.text) return json(res, 400, { error: 'Add a playlist link or file.' });
      const pl = { id: newId(), name: String(b.name || 'Playlist').slice(0, 80), url: b.url || null, file: null,
        guideUrl: b.guideUrl || null, headers: cleanHeaders(b.headers) };
      if (b.text) {
        mkdirSync(join(dataDir, 'playlists'), { recursive: true });
        pl.file = `${pl.id}.m3u`;
        writeFileSync(join(dataDir, 'playlists', pl.file), b.text);
      }
      if (pl.guideUrl) allowlist.addUrl(pl.guideUrl);
      try { await channelsFor(pl); }
      catch { cache.delete(pl.id); return json(res, 502, { error: "Couldn't load this playlist. Check the link and try again." }); }
      await store.update((s) => { s.playlists.push(pl); });
      return json(res, 200, pl);
    }
    let pm = path.match(/^\/api\/playlists\/([\w-]+)$/);
    if (pm && m === 'PATCH') {
      const b = await body(); const id = pm[1];
      if (!playlist(id)) return json(res, 404, { error: 'Playlist not found.' });
      await store.update((s) => {
        const p = s.playlists.find((x) => x.id === id);
        if ('name' in b) p.name = String(b.name).slice(0, 80);
        if ('url' in b && !p.file) p.url = b.url;
        if ('guideUrl' in b) p.guideUrl = b.guideUrl || null;
        if ('headers' in b) p.headers = cleanHeaders(b.headers);
      });
      cache.delete(id);
      const p = playlist(id); if (p.guideUrl) allowlist.addUrl(p.guideUrl);
      return json(res, 200, p);
    }
    if (pm && m === 'DELETE') {
      const id = pm[1]; const p = playlist(id);
      if (p?.file) rmSync(join(dataDir, 'playlists', p.file), { force: true });
      await store.update((s) => {
        s.playlists = s.playlists.filter((x) => x.id !== id);
        s.favorites = s.favorites.filter((f) => !f.startsWith(`${id}:`));
        if (s.lastChannel?.startsWith(`${id}:`)) s.lastChannel = null;
      });
      cache.delete(id);
      return json(res, 200, { ok: true });
    }
    pm = path.match(/^\/api\/playlists\/([\w-]+)\/channels$/);
    if (pm && m === 'GET') {
      const pl = playlist(pm[1]);
      if (!pl) return json(res, 404, { error: 'Playlist not found.' });
      try { return json(res, 200, await channelsFor(pl, url.searchParams.get('refresh') === '1')); }
      catch (e) { return json(res, 502, { error: "Couldn't load this playlist. Check the link and try again." }); }
    }
    if (m === 'GET' && path === '/api/guide') {
      const pl = playlist(url.searchParams.get('playlist') || '');
      if (!pl || !deps.guide) return json(res, 200, {});
      let chs = []; try { chs = await channelsFor(pl); } catch { /* empty */ }
      return json(res, 200, await deps.guide.nowNext(playlist(pl.id), chs));
    }
    if (m === 'PUT' && path === '/api/favorites') {
      const { channelId: id, on } = await body();
      await store.update((s) => {
        s.favorites = s.favorites.filter((f) => f !== id);
        if (on && id) s.favorites.push(id);
      });
      return json(res, 200, { favorites: store.get().favorites });
    }
    if (m === 'PUT' && path === '/api/last') {
      const { channelId: id } = await body();
      await store.update((s) => { s.lastChannel = id || null; });
      return json(res, 200, { ok: true });
    }
    if (m === 'GET' && path === '/api/probe') {
      const c = url.searchParams.get('c');
      const ch = c ? await findChannel(c) : null;
      if (!ch) return json(res, 404, { error: 'Channel not found.' });
      const type = await probeType(ch.url, headersFor(ch.id), { timeoutMs, allowlist });
      return json(res, 200, { type, src: streamUrl(ch.url, ch.id) });
    }
    if (m === 'POST' && path === '/api/oneoff') {
      const b = await body();
      let u; try { u = new URL(b.url); } catch { return json(res, 400, { error: "That doesn't look like a link." }); }
      if (!/^https?:$/.test(u.protocol)) return json(res, 400, { error: "That doesn't look like a link." });
      const k = `oneoff:${++oneoffN}`;
      keyHeaders.set(k, cleanHeaders(b.headers));
      allowlist.addUrl(u.href);
      const type = await probeType(u.href, headersFor(k), { timeoutMs, allowlist });
      return json(res, 200, { type, src: streamUrl(u.href, k) });
    }
    if (m === 'GET' && path === '/api/stream') return handleStream(req, res, { allowlist, headersFor, timeoutMs });
    return json(res, 404, { error: 'Not found.' });
  }

  return { route, channelsFor, playlist };
}

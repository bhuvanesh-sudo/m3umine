import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, UPSTREAM_TIMEOUT_MS } from '../../server/index.js';

let up, upServer, app, base, lanApp, lanBase;
const listen = (srv) => new Promise(r => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));

beforeAll(async () => {
  upServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/list.m3u') {
      res.end(`#EXTM3U\n#EXTINF:-1 tvg-id="Redir.x",Redirecting\n${up}/redir.m3u8\n#EXTINF:-1 tvg-id="Ref.x",Needs referer\n#EXTVLCOPT:http-referrer=https://ref.example/\n${up}/needs-referer.m3u8\n#EXTINF:-1 tvg-id="TS.x",Raw TS\n${up}/raw/1234\n`);
    } else if (u.pathname === '/redir.m3u8') {
      res.writeHead(302, { location: '/live/index.m3u8' }); res.end();
    } else if (u.pathname === '/live/index.m3u8') {
      res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' });
      res.end('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nseg1.ts\n');
    } else if (u.pathname === '/live/seg1.ts') {
      const b = Buffer.alloc(376); b[0] = 0x47; b[188] = 0x47; res.end(b);
    } else if (u.pathname === '/needs-referer.m3u8') {
      if (req.headers.referer !== 'https://ref.example/') { res.writeHead(403); return res.end(); }
      res.end('#EXTM3U\n#EXTINF:6,\na.ts\n');
    } else if (u.pathname === '/raw/1234') {
      const b = Buffer.alloc(376); b[0] = 0x47; b[188] = 0x47;
      res.writeHead(200, { 'content-type': 'application/octet-stream' }); res.end(b);
    } else if (u.pathname === '/slow') {
      /* never respond */
    } else { res.writeHead(404); res.end(); }
  });
  up = await listen(upServer);
  app = createApp({ dataDir: mkdtempSync(join(tmpdir(), 'spa-')), distDir: '/nonexistent', upstreamTimeoutMs: 500 });
  base = await listen(app.server);
  lanApp = createApp({ dataDir: mkdtempSync(join(tmpdir(), 'spb-')), distDir: '/nonexistent', trustLoopback: false });
  lanBase = await listen(lanApp.server);
});
afterAll(() => { upServer.closeAllConnections(); upServer.close(); app.server.close(); lanApp.server.close(); });

const j = async (r) => { expect(r.ok).toBe(true); return r.json(); };
const get = (p) => fetch(base + p).then(j);
const send = (method, p, body) => fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(j);

test('default upstream timeout is 15 s', () => { expect(UPSTREAM_TIMEOUT_MS).toBe(15000); });

test('add playlist, list channels, probe and play through redirect', async () => {
  const pl = await send('POST', '/api/playlists', { name: 'Up', url: `${up}/list.m3u` });
  expect(pl).toMatchObject({ name: 'Up', url: `${up}/list.m3u`, file: null });
  const chs = await get(`/api/playlists/${pl.id}/channels`);
  expect(chs.map(c => c.name)).toEqual(['Redirecting', 'Needs referer', 'Raw TS']);
  const probe = await get(`/api/probe?c=${encodeURIComponent(chs[0].id)}`);
  expect(probe.type).toBe('hls');
  const body = await (await fetch(base + probe.src)).text();
  const uris = body.split('\n').filter(l => l && !l.startsWith('#'));
  expect(uris.length).toBe(1);
  expect(uris.every(l => l.startsWith('/api/stream?'))).toBe(true);
  expect(decodeURIComponent(body)).toContain(`${up}/live/seg1.ts`);
  const seg = new Uint8Array(await (await fetch(base + uris[0])).arrayBuffer());
  expect(seg[0]).toBe(0x47);
});

test('raw TS is detected by sniffing', async () => {
  const [pl] = (await get('/api/state')).playlists;
  const chs = await get(`/api/playlists/${pl.id}/channels`);
  expect((await get(`/api/probe?c=${encodeURIComponent(chs[2].id)}`)).type).toBe('ts');
});

test('per-channel referer is sent upstream', async () => {
  const [pl] = (await get('/api/state')).playlists;
  const chs = await get(`/api/playlists/${pl.id}/channels`);
  const probe = await get(`/api/probe?c=${encodeURIComponent(chs[1].id)}`);
  const r = await fetch(base + probe.src);
  expect(r.status).toBe(200);
  expect(await r.text()).toContain('/api/stream?');
});

test('uploaded playlist text is stored as a file', async () => {
  const pl = await send('POST', '/api/playlists', { name: 'File', text: `#EXTINF:-1,One\n${up}/live/index.m3u8\n` });
  expect(pl.file).toBeTruthy(); expect(pl.url).toBe(null);
  expect((await get(`/api/playlists/${pl.id}/channels`)).map(c => c.name)).toEqual(['One']);
  await send('DELETE', `/api/playlists/${pl.id}`);
  expect((await get('/api/state')).playlists.map(p => p.name)).toEqual(['Up']);
});

test('favorites and last channel persist', async () => {
  await send('PUT', '/api/favorites', { channelId: 'x:1', on: true });
  await send('PUT', '/api/favorites', { channelId: 'x:2', on: true });
  await send('PUT', '/api/favorites', { channelId: 'x:1', on: false });
  await send('PUT', '/api/last', { channelId: 'x:2' });
  expect(await get('/api/state')).toMatchObject({ favorites: ['x:2'], lastChannel: 'x:2' });
});

test('non-allowlisted host is refused with 403', async () => {
  expect((await fetch(`${base}/api/stream?u=${encodeURIComponent('http://evil.example/x')}&k=x`)).status).toBe(403);
});

test('state never exposes pin', async () => {
  expect(await get('/api/state')).not.toHaveProperty('pin');
});

test('LAN client without PIN gets 401; with x-pin passes; page shows PIN form', async () => {
  expect((await fetch(`${lanBase}/api/state`)).status).toBe(401);
  const ok = await fetch(`${lanBase}/api/state`, { headers: { 'x-pin': lanApp.store.get().pin } });
  expect(ok.status).toBe(200);
  const page = await (await fetch(`${lanBase}/`)).text();
  expect(page).toContain('name="pin"');
  const r = await fetch(`${lanBase}/pin`, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `pin=${lanApp.store.get().pin}` });
  expect(r.status).toBe(303);
  expect(r.headers.get('set-cookie')).toContain('sp_pin=');
});

test('one-off link is allowlisted; upstream timeout returns 504', async () => {
  const one = await send('POST', '/api/oneoff', { url: `${up}/slow` });
  expect(one.type).toBe('unknown');
  const t0 = Date.now();
  expect((await fetch(base + one.src)).status).toBe(504);
  expect(Date.now() - t0).toBeLessThan(5000);
});

test('guide route returns {} when no guide is configured', async () => {
  const [pl] = (await get('/api/state')).playlists;
  expect(await get(`/api/guide?playlist=${pl.id}`)).toEqual({});
});

test('channels that did not play are remembered, cleared, and expire after 7 days', async () => {
  await send('PUT', '/api/failed', { channelId: 'x:dead', failed: true });
  await send('PUT', '/api/failed', { channelId: 'x:flaky', failed: true });
  await send('PUT', '/api/failed', { channelId: 'x:flaky', failed: false });
  expect((await get('/api/state')).failed).toEqual(['x:dead']);
  await app.store.update((s) => { s.failed['x:old'] = Date.now() - 8 * 24 * 3600e3; });
  expect((await get('/api/state')).failed).toEqual(['x:dead']);
  await send('DELETE', '/api/failed', {});
  expect((await get('/api/state')).failed).toEqual([]);
});

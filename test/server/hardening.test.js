import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../server/index.js';

let up, upServer, app, base, upSockets = { opened: 0, closed: 0 };
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const port = (u) => new URL(u).port;

beforeAll(async () => {
  upServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/late-headers') {
      setTimeout(() => { if (!res.destroyed) { res.writeHead(200, { 'content-type': 'video/mp2t' }); res.write(Buffer.alloc(400, 0x47)); } }, 1000);
    } else if (u.pathname === '/html') {
      res.writeHead(200, { 'content-type': 'text/html' }); res.end('<script>alert(1)</script>'.padEnd(600, ' '));
    } else if (u.pathname === '/gone.m3u8') { res.writeHead(404); res.end(); }
    else if (u.pathname === '/get.php') {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end('#EXTM3U\n#EXTINF:-1 tvg-id="a" group-title="X",A\nhttp://h/a.ts\n');
    } else if (u.pathname === '/missing.m3u') { res.writeHead(404); res.end(); }
    else { res.writeHead(404); res.end(); }
  });
  upServer.on('connection', (s) => { upSockets.opened++; s.on('close', () => upSockets.closed++); });
  up = await listen(upServer);
  app = createApp({ dataDir: mkdtempSync(join(tmpdir(), 'sph-')), distDir: '/nonexistent', upstreamTimeoutMs: 3000 });
  base = await listen(app.server);
});
afterAll(() => { upServer.closeAllConnections(); upServer.close(); app.server.close(); });

const send = (method, p, body, headers = {}) => fetch(base + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
const raw = (path, headers, method = 'GET', body) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port: port(base), path, method, headers }, (res) => { res.resume(); res.on('end', () => resolve(res)); });
  r.on('error', reject); if (body) r.write(body); r.end();
});

test('client disconnecting before upstream headers closes the upstream connection', async () => {
  const one = await (await send('POST', '/api/oneoff', { url: `${up}/html` })).json();
  void one;
  const before = { ...upSockets };
  const ctrl = new AbortController();
  const p = fetch(`${base}/api/stream?u=${encodeURIComponent(`${up}/late-headers`)}&k=x`, { signal: ctrl.signal }).catch(() => {});
  await new Promise((r) => setTimeout(r, 300)); ctrl.abort(); await p;
  await new Promise((r) => setTimeout(r, 1800));
  expect(upSockets.opened - before.opened).toBeGreaterThan(0);
  expect(upSockets.closed - before.closed).toBe(upSockets.opened - before.opened);
});

test('stream responses never carry an executable content type', async () => {
  await send('POST', '/api/oneoff', { url: `${up}/html` });
  const r = await fetch(`${base}/api/stream?u=${encodeURIComponent(`${up}/html`)}&k=x`);
  expect(r.headers.get('content-type')).toBe('application/octet-stream');
  expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  expect(r.headers.get('content-security-policy')).toContain('sandbox');
});

test('probe of a stream that answers 404 reports none, quickly', async () => {
  const t0 = Date.now();
  const one = await (await send('POST', '/api/oneoff', { url: `${up}/gone.m3u8` })).json();
  expect(one.type).toBe('none');
  expect(Date.now() - t0).toBeLessThan(2000);
});

test('a playlist pasted as a one-off link is recognised as a playlist', async () => {
  const one = await (await send('POST', '/api/oneoff', { url: `${up}/get.php?username=u&password=p&type=m3u_plus` })).json();
  expect(one.type).toBe('playlist');
});

test('adding a playlist that cannot be loaded fails and is not saved', async () => {
  const r = await send('POST', '/api/playlists', { name: 'Bad', url: `${up}/missing.m3u` });
  expect(r.status).toBe(502);
  expect((await r.json()).error).toMatch(/couldn't load/i);
  expect((await (await fetch(base + '/api/state')).json()).playlists).toEqual([]);
});

test('requests with a foreign Host header are refused (DNS rebinding)', async () => {
  expect((await raw('/api/state', { Host: 'evil.example:8787' })).statusCode).toBe(403);
  expect((await raw('/api/state', { Host: `localhost:${port(base)}` })).statusCode).toBe(200);
});

test('state-changing API calls need JSON and a same-origin Origin', async () => {
  const body = JSON.stringify({ name: 'X', url: `${up}/get.php` });
  expect((await raw('/api/playlists', { 'content-type': 'text/plain' }, 'POST', body)).statusCode).toBe(415);
  expect((await raw('/api/playlists', { 'content-type': 'application/json', Origin: 'http://evil.example' }, 'POST', body)).statusCode).toBe(403);
});

test('PIN guessing is locked out after 5 wrong tries', async () => {
  const lan = createApp({ dataDir: mkdtempSync(join(tmpdir(), 'spp-')), distDir: '/nonexistent', trustLoopback: false });
  const lanBase = await listen(lan.server);
  const post = (pin) => fetch(`${lanBase}/pin`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `pin=${pin}` });
  const wrong = lan.store.get().pin === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) expect((await post(wrong)).status).toBe(401);
  expect((await post(lan.store.get().pin)).status).toBe(429);
  lan.server.close();
});

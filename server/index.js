import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve, sep } from 'node:path';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createStore } from './config-store.js';
import { createAllowlist } from './allowlist.js';
import { isLoopback, checkPin, pinCookie, pinPage, pinMatches, presentedPin, createPinLimiter } from './auth.js';
import { createApi, json, readBody } from './api.js';
import { createGuide } from './guide.js';
import { fetchUpstream } from './proxy.js';

export const UPSTREAM_TIMEOUT_MS = 15000;
export const PORT = 8787;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

async function serveStatic(req, res, distDir) {
  const root = resolve(distDir);
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = resolve(join(root, p));
  if (!file.startsWith(root + sep) && file !== root) { res.writeHead(403); return res.end(); }
  try {
    if (p.endsWith('/')) file = join(file, 'index.html');
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    return res.end(data);
  } catch {
    try {
      const data = await readFile(join(root, 'index.html'));
      res.writeHead(200, { 'content-type': MIME['.html'] }); return res.end(data);
    } catch {
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end('The player has not been built yet. Run `npm start`.');
    }
  }
}

export function createApp({ dataDir = './data', distDir = './dist', upstreamTimeoutMs = UPSTREAM_TIMEOUT_MS, trustLoopback = true, guide = null } = {}) {
  const store = createStore(join(dataDir, 'settings.json'));
  const allowlist = createAllowlist();
  const deps = { store, allowlist, dataDir, timeoutMs: upstreamTimeoutMs, guide };
  const api = createApi(deps);
  const limiter = createPinLimiter();
  const okHosts = allowedHostnames();

  const server = http.createServer(async (req, res) => {
    try {
      // DNS-rebinding guard: only answer to names that really are this machine.
      if (!okHosts.has(hostnameOf(req.headers.host))) { res.writeHead(403, { 'content-type': 'text/plain' }); return res.end('Forbidden'); }
      const path = new URL(req.url, 'http://x').pathname;
      // CSRF guard: other websites can't make state-changing calls.
      if (!['GET', 'HEAD'].includes(req.method)) {
        const origin = req.headers.origin;
        if (origin && origin !== 'null') {
          let oh = null; try { oh = new URL(origin).host; } catch { /* bad origin */ }
          if (oh !== req.headers.host) { res.writeHead(403, { 'content-type': 'text/plain' }); return res.end('Forbidden'); }
        } else if (origin === 'null') { res.writeHead(403, { 'content-type': 'text/plain' }); return res.end('Forbidden'); }
        if (path.startsWith('/api/') && !/^application\/json\b/i.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'Send JSON.' });
      }
      const local = trustLoopback && isLoopback(req);
      const ip = req.socket.remoteAddress;
      if (!local && req.method === 'POST' && path === '/pin') {
        if (limiter.locked(ip)) { res.writeHead(429, { 'content-type': MIME['.html'] }); return res.end(pinPage('locked')); }
        const pin = new URLSearchParams(await readBody(req, 1024)).get('pin');
        if (pinMatches(pin, store.get().pin)) {
          limiter.reset(ip);
          res.writeHead(303, { location: '/', 'set-cookie': pinCookie(pin) }); return res.end();
        }
        limiter.fail(ip);
        res.writeHead(401, { 'content-type': MIME['.html'] }); return res.end(pinPage(true));
      }
      if (!local && limiter.locked(ip)) {
        if (path.startsWith('/api/')) return json(res, 429, { error: 'Too many PIN tries. Wait a few minutes.' });
        res.writeHead(429, { 'content-type': MIME['.html'] }); return res.end(pinPage('locked'));
      }
      if (!local && !checkPin(req, store.get().pin)) {
        if (presentedPin(req) !== null) limiter.fail(ip);
        if (path.startsWith('/api/')) return json(res, 401, { error: 'PIN required.' });
        res.writeHead(200, { 'content-type': MIME['.html'] }); return res.end(pinPage());
      }
      if (path.startsWith('/api/')) return await api.route(req, res);
      return await serveStatic(req, res, distDir);
    } catch (e) {
      if (!res.headersSent) json(res, e.status || 500, { error: e.status === 413 ? 'That file is too large.' : 'Something went wrong.' });
      else res.destroy();
    }
  });
  return { server, store, allowlist, api, deps };
}

const hostnameOf = (host) => {
  if (!host) return '';
  const h = host.trim().toLowerCase();
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1);
  return h.replace(/:\d+$/, '');
};

function allowedHostnames() {
  const set = new Set(['localhost', '127.0.0.1', '[::1]']);
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) set.add(a.family === 'IPv6' ? `[${a.address.toLowerCase()}]` : a.address);
  }
  return set;
}

function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return null;
}

export async function start({ port = PORT, dataDir = './data', distDir = './dist' } = {}) {
  const guide = createGuide({
    fetchUpstream: async (url, headers) => { const { res, timer } = await fetchUpstream(url, headers, { timeoutMs: 60000 }); clearTimeout(timer); return res; },
    log: (m) => console.warn(m),
  });
  const app = createApp({ dataDir, distDir, guide });
  await new Promise((r) => app.server.listen(port, '0.0.0.0', r));
  const url = `http://localhost:${port}`;
  const ip = lanAddress();
  const lanUrl = ip ? `http://${ip}:${port}` : null;
  const pin = app.store.get().pin;
  console.log(`\n  Stream player is running\n\n  This computer:  ${url}\n  Other devices:  ${lanUrl ?? '(no network found)'}\n  PIN for other devices: ${pin}\n`);
  return { ...app, url, lanUrl, pin };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch((e) => { console.error(e.message); process.exit(1); });
}

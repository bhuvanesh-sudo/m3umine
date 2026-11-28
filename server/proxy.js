import { Readable } from 'node:stream';
import { rewriteM3U8 } from './hls-rewrite.js';
import { sniffType } from './sniff.js';

// Proxied bytes come from third-party hosts: never let them run as a page on the player's origin.
const SAFE_HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "sandbox; default-src 'none'" };
const MEDIA_TYPE = /^(video\/|audio\/|application\/(octet-stream|vnd\.apple\.mpegurl|x-mpegurl|mp4|mp2t)\b)/i;
export const safeType = (ct) => (ct && MEDIA_TYPE.test(ct.trim()) ? ct : 'application/octet-stream');

export const streamUrl = (url, k) => `/api/stream?u=${encodeURIComponent(url)}&k=${encodeURIComponent(k || '')}`;

/**
 * fetch with a timeout that only covers connect + response headers (live streams run forever).
 * Returns { res, cancel } — call cancel() to abort the body.
 */
export async function fetchUpstream(url, headers = {}, { timeoutMs, extraHeaders = {}, signal } = {}) {
  const ctrl = new AbortController();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', () => ctrl.abort(), { once: true }); }
  const timer = setTimeout(() => ctrl.abort(new Error('timeout')), timeoutMs);
  try {
    const res = await fetch(url, { headers: { ...headers, ...extraHeaders }, redirect: 'follow', signal: ctrl.signal });
    return { res, cancel: () => ctrl.abort(), timer };
  } catch (e) {
    clearTimeout(timer);
    const err = new Error(ctrl.signal.aborted ? 'timeout' : (e.cause?.code || e.message));
    err.timeout = ctrl.signal.aborted && !signal?.aborted;
    err.cancelled = !!signal?.aborted;
    throw err;
  }
}

/** Read the first ~512 bytes of a body without consuming the rest. */
async function peek(reader) {
  const chunks = []; let size = 0;
  while (size < 512) {
    const { value, done } = await reader.read();
    if (done) return { head: concat(chunks, size), done: true };
    chunks.push(value); size += value.length;
  }
  return { head: concat(chunks, size), done: false };
}
const concat = (chunks, size) => { const out = new Uint8Array(size); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; };

export const PROBE_TIMEOUT_MS = 8000;

/** Probe a URL: what kind of stream is it? 'none' when it plainly failed. Never throws. */
export async function probeType(url, headers, { timeoutMs, allowlist }) {
  try {
    const { res, cancel, timer } = await fetchUpstream(url, headers, { timeoutMs: Math.min(timeoutMs, PROBE_TIMEOUT_MS) });
    allowlist.addUrl(res.url);
    if (!res.ok || !res.body) { clearTimeout(timer); cancel(); return 'none'; }
    const reader = res.body.getReader();
    const { head } = await peek(reader);
    clearTimeout(timer); cancel();
    return sniffType(res.headers.get('content-type'), head, res.url || url);
  } catch (e) {
    return e.timeout ? sniffType(null, new Uint8Array(0), url) : 'none';
  }
}

/** GET /api/stream?u=&k= */
export async function handleStream(req, res, { allowlist, headersFor, timeoutMs }) {
  const q = new URL(req.url, 'http://x').searchParams;
  const target = q.get('u'); const k = q.get('k') || '';
  let host;
  try { host = new URL(target).host; } catch { res.writeHead(400); return res.end(); }
  if (!allowlist.has(host)) { res.writeHead(403); return res.end(); }

  const extraHeaders = req.headers.range ? { Range: req.headers.range } : {};
  // Register before awaiting: a browser that leaves while we wait for upstream headers must close upstream too.
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  let up;
  try {
    up = await fetchUpstream(target, headersFor(k), { timeoutMs, extraHeaders, signal: gone.signal });
  } catch (e) {
    if (e.cancelled || res.destroyed) return;
    res.writeHead(e.timeout ? 504 : 502, SAFE_HEADERS); return res.end();
  }
  const { res: upRes, cancel, timer } = up;
  if (res.destroyed) { clearTimeout(timer); cancel(); return; }
  gone.signal.addEventListener('abort', () => cancel(), { once: true });
  allowlist.addUrl(upRes.url);
  if (!upRes.body) { clearTimeout(timer); res.writeHead(upRes.status, SAFE_HEADERS); return res.end(); }

  const reader = upRes.body.getReader();
  let first;
  try { first = await peek(reader); } catch (e) { clearTimeout(timer); if (res.destroyed) return; res.writeHead(504, SAFE_HEADERS); return res.end(); }
  clearTimeout(timer);
  const type = sniffType(upRes.headers.get('content-type'), first.head, upRes.url || target);

  if (type === 'hls' && upRes.ok) {
    const dec = new TextDecoder();
    let text = dec.decode(first.head, { stream: true });
    if (!first.done) { for (;;) { const { value, done } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); } }
    text += dec.decode();
    const { text: out, hosts } = rewriteM3U8(text, upRes.url || target, (u) => streamUrl(u, k));
    hosts.forEach((h) => allowlist.add(h));
    res.writeHead(upRes.status, { ...SAFE_HEADERS, 'content-type': 'application/vnd.apple.mpegurl' });
    return res.end(out);
  }

  const headers = { ...SAFE_HEADERS, 'content-type': safeType(upRes.headers.get('content-type')) };
  for (const h of ['content-length', 'content-range', 'accept-ranges']) {
    const v = upRes.headers.get(h); if (v) headers[h] = v;
  }
  res.writeHead(upRes.status, headers);
  res.write(first.head);
  if (first.done) return res.end();
  const rest = Readable.fromWeb(new ReadableStream({
    async pull(c) { try { const { value, done } = await reader.read(); done ? c.close() : c.enqueue(value); } catch (e) { c.error(e); } },
    cancel() { cancel(); },
  }));
  rest.on('error', () => res.destroy());
  rest.pipe(res);
}

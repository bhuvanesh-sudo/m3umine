const IFRAME_SRC = /<iframe\b[^>]*\ssrc\s*=\s*["']([^"']+)["']/i;

/** Work out what the owner pasted: a playlist link, a stream link, or iframe embed code. */
export function classifyInput(text) {
  const t = String(text || '').trim();
  if (/^<iframe/i.test(t)) {
    const m = t.match(IFRAME_SRC);
    return m ? { kind: 'embed', src: m[1] } : { kind: 'invalid' };
  }
  let u;
  try { u = new URL(t); } catch { return { kind: 'invalid' }; }
  if (!/^https?:$/.test(u.protocol)) return { kind: 'invalid' };
  if (/\.m3u$/i.test(u.pathname)) return { kind: 'playlist', url: t };
  // Provider (Xtream-style) links: get.php?…&type=m3u_plus, or any ?type=m3u…
  if (/^m3u/i.test(u.searchParams.get('type') || '') || /\/get\.php$/i.test(u.pathname)) return { kind: 'playlist', url: t };
  return { kind: 'stream', url: t };
}

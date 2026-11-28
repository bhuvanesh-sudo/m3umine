const URI_ATTR = /URI="([^"]*)"/g;
const PASSTHROUGH = /^(skd|data):/i;

/**
 * Rewrite every URI in an HLS playlist so it goes through the proxy.
 * @returns {{ text: string, hosts: string[] }}
 */
export function rewriteM3U8(text, baseUrl, toProxy) {
  const hosts = new Set();
  const map = (ref) => {
    if (PASSTHROUGH.test(ref)) return ref;
    let abs;
    try { abs = new URL(ref, baseUrl); } catch { return ref; }
    hosts.add(abs.host);
    return toProxy(abs.href);
  };
  const out = String(text).split(/\r?\n/).map((line) => {
    const t = line.trim();
    if (!t) return line;
    if (t.startsWith('#')) return line.replace(URI_ATTR, (_, ref) => `URI="${map(ref)}"`);
    return map(t);
  });
  return { text: out.join('\n'), hosts: [...hosts] };
}

/** Hosts the proxy may fetch from: only ones from the owner's own playlists, guides and links. */
export function createAllowlist() {
  const hosts = new Set();
  return {
    add(host) { if (host) hosts.add(host.toLowerCase()); },
    addUrl(url) { try { hosts.add(new URL(url).host.toLowerCase()); } catch { /* ignore */ } },
    has(host) { return hosts.has(String(host).toLowerCase()); },
  };
}

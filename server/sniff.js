const headText = (head) => new TextDecoder().decode(head.slice(0, 1024)).replace(/^\uFEFF/, '').trimStart();
const startsWithM3U = (head) => headText(head).startsWith('#EXTM3U');
// A channel list (IPTV playlist) rather than an HLS stream: live entries (#EXTINF:-1 or tvg-/group-title
// attributes) and no #EXT-X- tags. HLS segments always have a positive duration.
const isChannelList = (head) => {
  const t = headText(head);
  return t.startsWith('#EXTM3U') && !t.includes('#EXT-X-') && /#EXTINF:\s*-1|#EXTINF[^\n]*(tvg-|group-title=)/.test(t);
};

/** Work out what an upstream response really is. */
export function sniffType(contentType, head, url) {
  const ct = (contentType || '').toLowerCase();
  if (isChannelList(head)) return 'playlist';
  if (startsWithM3U(head) || ct.includes('mpegurl')) return 'hls';
  if (head.length > 188 && head[0] === 0x47 && head[188] === 0x47) return 'ts';
  const ftyp = head.length >= 8 && String.fromCharCode(...head.slice(4, 8)) === 'ftyp';
  if (ftyp || ct.includes('video/mp4')) return 'mp4';
  if (ct.includes('video/mp2t')) return 'ts';
  let path = '';
  try { path = new URL(url).pathname.toLowerCase(); } catch { /* ignore */ }
  if (path.endsWith('.m3u8')) return 'hls';
  if (path.endsWith('.ts')) return 'ts';
  if (path.endsWith('.mp4') || path.endsWith('.m4v')) return 'mp4';
  return 'unknown';
}

import { createHash } from 'node:crypto';

export const shortHash = s => createHash('sha1').update(s).digest('hex').slice(0, 12);

/** Stable channel id: tvg-id when present, else a hash of name + url. */
export function channelId(playlistId, ch) {
  if (ch.tvgId) return `${playlistId}:${ch.tvgId}`;
  return `${playlistId}:${shortHash(`${ch.name}|${ch.url}`)}`;
}

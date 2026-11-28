/**
 * Hold a live connection to the helper while this window is open. When the player was started
 * from the launcher, the helper stops shortly after the last window closes.
 */
export function keepAlive(ES = typeof EventSource !== 'undefined' ? EventSource : undefined) {
  if (!ES) return null;
  return new ES('/api/alive');
}

/**
 * Tracks open player windows (live /api/alive connections). Calls onIdle once no window has been
 * connected for graceMs (long enough for a page reload), or if none connects within firstClientMs.
 */
export function createPresence({ graceMs = 10000, firstClientMs = 120000, onIdle }) {
  let count = 0; let timer = setTimeout(fire, firstClientMs); let done = false;
  function fire() { if (!done && count === 0) { done = true; onIdle(); } }
  return {
    connect() {
      count += 1; clearTimeout(timer); timer = null;
      let released = false;
      return () => {
        if (released) return; released = true;
        count -= 1;
        if (count === 0) { clearTimeout(timer); timer = setTimeout(fire, graceMs); }
      };
    },
    count: () => count,
  };
}

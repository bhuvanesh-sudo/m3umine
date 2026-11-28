const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const ALWAYS_IN_FIELDS = new Set(['Escape', 'ArrowUp', 'ArrowDown', 'Enter']);

/** Map a key press to a player action, or null to leave it to the browser. */
export function keyToAction(e, { drawerOpen, panelOpen }) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const key = e.key;
  const tag = e.target?.tagName;
  if (key === 'Escape') return 'escape';
  if (panelOpen) return null;
  if (tag && TYPING.has(tag) && !ALWAYS_IN_FIELDS.has(key)) return null;
  if (tag === 'BUTTON' && (key === ' ' || key === 'Enter')) return null;

  switch (key) {
    case 'ArrowDown': return drawerOpen ? 'drawerDown' : 'nextChannel';
    case 'ArrowUp': return drawerOpen ? 'drawerUp' : 'prevChannel';
    case 'Enter': return drawerOpen ? 'drawerActivate' : null;
    case ' ': return 'togglePlay';
    case 'ArrowRight': return 'volUp';
    case 'ArrowLeft': return 'volDown';
    case '/': return 'focusSearch';
  }
  switch (key.toLowerCase()) {
    case 'c': return 'toggleDrawer';
    case 'f': return 'fullscreen';
    case 'm': return 'mute';
    case 's': return 'favorite';
  }
  return null;
}

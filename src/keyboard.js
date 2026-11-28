const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const NON_TEXT_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file']);
const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** A focused element that takes typed text (letters must not trigger shortcuts there). */
const takesText = (el) => !!el && TYPING.has(el.tagName) && !(el.tagName === 'INPUT' && NON_TEXT_INPUTS.has(el.type));
const ALWAYS_IN_FIELDS = new Set(['Escape', 'ArrowUp', 'ArrowDown', 'Enter']);

/** Map a key press to a player action, or null to leave it to the browser. */
export function keyToAction(e, { drawerOpen, panelOpen }) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const key = e.key;
  const tag = e.target?.tagName;
  if (key === 'Escape') return 'escape';
  if (panelOpen) return null;
  if (takesText(e.target) && !ALWAYS_IN_FIELDS.has(key)) return null;
  // Sliders keep their arrow keys (that's how they move), but letters still work.
  if (tag === 'INPUT' && e.target.type === 'range' && ARROWS.has(key)) return null;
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

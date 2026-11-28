import { createAddForm } from './add-form.js';
import { animate } from '../motion.js';

/** First-run panel: shown when there are no playlists and nothing is playing. */
export function mountOnboarding(host, { api, onPlaylistsChanged, onStream, onEmbed }) {
  const wrap = document.createElement('div'); wrap.className = 'onboarding';
  const card = document.createElement('div'); card.className = 'panel-card';
  const h = Object.assign(document.createElement('h2'), { textContent: 'Add a playlist' });
  const p = Object.assign(document.createElement('p'), { className: 'muted lead', textContent: 'Paste a playlist link to get your channels. A single stream link or embed code plays right away.' });
  let open = true;
  const close = () => {
    if (!open) return; open = false;
    const a = animate(wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 });
    typeof wrap.animate === 'function' ? a.finished.then(() => wrap.remove(), () => wrap.remove()) : wrap.remove();
  };
  const form = createAddForm({ api, onPlaylistsChanged, onStream, onEmbed, onDone: close });
  card.append(h, p, form.el);
  wrap.append(card);
  host.append(wrap);
  animate(card, [{ opacity: 0, transform: 'translateY(12px) scale(0.98)' }, { opacity: 1, transform: 'none' }], { duration: 350 });
  setTimeout(() => form.focus(), 0);
  return { close, isOpen: () => open };
}

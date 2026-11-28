import { animate } from '../motion.js';

export const CARD_MS = 2000;
let current = null;

const fmt = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Brief card in the bottom-left: logo, name, tags and Now/Next. Replaces any card already showing. */
export function showChannelCard(container, ch, nowNext) {
  if (current) { clearTimeout(current.timer); current.el.remove(); }
  const el = document.createElement('div'); el.className = 'channel-card';
  const logo = document.createElement('div'); logo.className = 'logo';
  if (ch.logo) {
    const img = Object.assign(document.createElement('img'), { src: ch.logo, alt: '', referrerPolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove()); logo.append(img);
  } else { logo.innerHTML = `<span class="monogram"></span>`; logo.firstChild.textContent = (ch.name.match(/[A-Za-z0-9]/g) || ['·']).slice(0, 2).join('').toUpperCase(); }
  const body = document.createElement('div'); body.className = 'card-body';
  const name = document.createElement('div'); name.className = 'card-name'; name.textContent = ch.name;
  for (const t of ch.tags || []) name.append(Object.assign(document.createElement('span'), { className: 'tag', textContent: t }));
  body.append(name);
  if (nowNext?.now) body.append(Object.assign(document.createElement('div'), { className: 'card-line', textContent: `Now: ${nowNext.now.title}` }));
  if (nowNext?.next) body.append(Object.assign(document.createElement('div'), { className: 'card-line muted', textContent: `${fmt(nowNext.next.start)} · ${nowNext.next.title}` }));
  el.append(logo, body);
  container.append(el);
  animate(el, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300 });
  const entry = { el };
  entry.timer = setTimeout(() => {
    const out = animate(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(6px)' }], { duration: 250 });
    if (typeof el.animate === 'function') out.finished.then(() => el.remove(), () => el.remove()); else el.remove();
    if (current === entry) current = null;
  }, CARD_MS);
  current = entry;
  return el;
}

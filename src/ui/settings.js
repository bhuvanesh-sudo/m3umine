import { createAddForm } from './add-form.js';
import { icon } from '../icons/icons.js';
import { animate } from '../motion.js';

const SHORTCUTS = [
  ['Space', 'Play or pause'], ['↑ ↓', 'Previous / next channel'], ['C', 'Channels'], ['/', 'Search channels'],
  ['Enter', 'Play the highlighted channel'], ['S', 'Favorite the highlighted channel'], ['F', 'Fullscreen'],
  ['M', 'Mute'], ['← →', 'Volume'], ['Esc', 'Close'],
];
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const input = (name, value, placeholder, label) => { const i = el('input', { className: 'field', name, value: value || '', placeholder }); i.setAttribute('aria-label', label); return i; };

/** Settings sheet: playlists, add, quality, shortcuts. */
export function mountSettings(host, { api, store, engine, onPlaylistsChanged, onStream, onEmbed, onClearFailed }) {
  const root = el('div', { className: 'settings', hidden: true });
  const scrim = el('div', { className: 'settings-scrim' });
  const sheet = el('section', { className: 'settings-sheet' });
  sheet.setAttribute('aria-label', 'Settings');
  root.append(scrim, sheet);
  host.append(root);
  let opened = false;

  function playlistCard(p) {
    const card = el('div', { className: 'pl-card' }); card.dataset.playlist = p.id;
    const name = input('name', p.name, 'Name', 'Playlist name');
    const source = el('p', { className: 'pl-source muted', textContent: p.url || 'Uploaded file' });
    const guide = input('guideUrl', p.guideUrl, 'Program guide link (optional)', 'Program guide link');
    const referer = input('referer', p.headers?.Referer, 'https://provider.example/', 'Referer');
    const ua = input('userAgent', p.headers?.['User-Agent'], 'Browser ID the provider expects', 'User-Agent');
    const adv = el('details', { className: 'adv' }, el('summary', { textContent: 'Advanced' }),
      el('label', { className: 'lbl', textContent: 'Referer' }), referer, el('label', { className: 'lbl', textContent: 'User-Agent' }), ua);
    const err = store.get().playlistErrors?.[p.id];
    const errEl = el('p', { className: 'form-error', textContent: err || '', hidden: !err });
    const save = el('button', { className: 'btn primary', textContent: 'Save' }); save.dataset.act = 'save';
    const refresh = el('button', { className: 'btn', textContent: 'Refresh' }); refresh.dataset.act = 'refresh';
    const remove = el('button', { className: 'btn ghost', textContent: 'Remove' }); remove.dataset.act = 'remove';
    const actions = el('div', { className: 'pl-actions' }, save, refresh, remove);
    const confirm = el('div', { className: 'pl-confirm', hidden: true },
      el('span', { textContent: 'Remove this playlist and its favorites?' }));
    const yes = el('button', { className: 'btn primary', textContent: 'Remove' }); yes.dataset.act = 'confirm-remove';
    const no = el('button', { className: 'btn', textContent: 'Keep' }); no.dataset.act = 'cancel-remove';
    confirm.append(yes, no);
    card.append(name, source, guide, adv, errEl, actions, confirm);

    save.addEventListener('click', async () => {
      const headers = {};
      if (referer.value.trim()) headers.Referer = referer.value.trim();
      if (ua.value.trim()) headers['User-Agent'] = ua.value.trim();
      save.textContent = 'Saving…';
      try {
        await api.updatePlaylist(p.id, { name: name.value.trim() || p.name, guideUrl: guide.value.trim() || null, headers });
        await onPlaylistsChanged({ refresh: true });
        save.textContent = 'Saved';
      } catch (e) { errEl.textContent = e.message; errEl.hidden = false; save.textContent = 'Save'; }
    });
    refresh.addEventListener('click', async () => { refresh.textContent = 'Refreshing…'; await onPlaylistsChanged({ refresh: true }); refresh.textContent = 'Refresh'; });
    remove.addEventListener('click', () => { actions.hidden = true; confirm.hidden = false; });
    no.addEventListener('click', () => { actions.hidden = false; confirm.hidden = true; });
    yes.addEventListener('click', async () => { await api.deletePlaylist(p.id); await onPlaylistsChanged(); render(); });
    return card;
  }

  function render() {
    sheet.innerHTML = '';
    const close = el('button', { className: 'btn-icon' }, icon('close')); close.setAttribute('aria-label', 'Close settings (Esc)');
    close.addEventListener('click', () => api_.close());
    sheet.append(el('header', { className: 'sheet-head' }, el('h2', { textContent: 'Settings' }), close));

    const lists = el('section', { className: 'sheet-section' }, el('h3', { textContent: 'Playlists' }));
    const pls = store.get().playlists || [];
    if (!pls.length) lists.append(el('p', { className: 'muted', textContent: 'No playlists yet.' }));
    for (const p of pls) lists.append(playlistCard(p));
    const failedCount = (store.get().failed || []).length;
    if (failedCount && onClearFailed) {
      const note = el('p', { className: 'muted small', textContent: "Channels that didn't play for you are kept at the bottom of the channel list." });
      const forget = el('button', { className: 'btn', textContent: `Show all channels again (${failedCount} hidden)` });
      forget.addEventListener('click', async () => { await onClearFailed(); render(); });
      lists.append(note, forget);
    }
    sheet.append(lists);

    const addSec = el('section', { className: 'sheet-section' }, el('h3', { textContent: 'Add' }));
    addSec.append(createAddForm({ api, onPlaylistsChanged, onStream, onEmbed, onDone: (kind) => (kind === 'playlist' ? render() : api_.close()) }).el);
    sheet.append(addSec);

    const levels = engine.levels();
    const q = el('section', { className: 'sheet-section quality', hidden: levels.length <= 1 }, el('h3', { textContent: 'Quality' }));
    const sel = el('select', { className: 'field' }); sel.setAttribute('aria-label', 'Quality');
    sel.append(el('option', { value: '-1', textContent: 'Auto' }));
    for (const l of [...levels].sort((a, b) => b.height - a.height)) sel.append(el('option', { value: String(l.index), textContent: `${l.height}p` }));
    sel.value = String(engine.currentLevel());
    sel.addEventListener('change', () => engine.setLevel(Number(sel.value)));
    q.append(sel); sheet.append(q);

    const keys = el('section', { className: 'sheet-section' }, el('h3', { textContent: 'Keyboard' }));
    const dl = el('dl', { className: 'keys' });
    for (const [k, v] of SHORTCUTS) dl.append(el('dt', {}, el('kbd', { textContent: k })), el('dd', { className: 'muted', textContent: v }));
    keys.append(dl); sheet.append(keys);
  }

  scrim.addEventListener('click', () => api_.close());

  const api_ = {
    open() {
      if (opened) return; opened = true;
      render(); root.hidden = false; store.set({ panelOpen: true });
      animate(sheet, [{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 250 });
      animate(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
    },
    close() {
      if (!opened) return; opened = false; store.set({ panelOpen: false });
      const a = animate(sheet, [{ transform: 'none' }, { transform: 'translateX(100%)' }], { duration: 220 });
      animate(scrim, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
      const done = () => { if (!opened) root.hidden = true; };
      typeof sheet.animate === 'function' ? a.finished.then(done, done) : done();
    },
    toggle() { opened ? api_.close() : api_.open(); },
    isOpen: () => opened,
  };
  return api_;
}

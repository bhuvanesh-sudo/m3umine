import { buildRows } from './tree.js';
import { icon, morph } from '../icons/icons.js';
import { animate } from '../motion.js';

export const ROW_H = { channel: 56, section: 36 };
const BUFFER = 10;

const monogram = (name) => {
  const el = document.createElement('span'); el.className = 'monogram';
  el.textContent = (name.match(/[A-Za-z0-9]/g) || ['·']).slice(0, 2).join('').toUpperCase();
  return el;
};

/** Virtualised channel drawer with favorites, groups, playlist sections and search. */
export function mountDrawer(root, { store, actions }) {
  root.innerHTML = '';
  const scrim = document.createElement('div'); scrim.className = 'drawer-scrim';
  const panel = document.createElement('div'); panel.className = 'drawer-panel';
  const head = document.createElement('div'); head.className = 'drawer-head';
  const search = document.createElement('label'); search.className = 'search';
  const input = document.createElement('input');
  Object.assign(input, { type: 'search', placeholder: 'Search channels', autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', 'Search channels');
  search.append(icon('search'), input);
  const closeBtn = document.createElement('button'); closeBtn.className = 'btn-icon'; closeBtn.setAttribute('aria-label', 'Close channels (Esc)');
  closeBtn.append(icon('close'));
  head.append(search, closeBtn);
  const list = document.createElement('div'); list.className = 'drawer-list'; list.setAttribute('role', 'listbox');
  const spacer = document.createElement('div'); spacer.className = 'drawer-spacer';
  const empty = document.createElement('p'); empty.className = 'drawer-empty muted'; empty.textContent = 'No channels match.'; empty.hidden = true;
  list.append(spacer);
  panel.append(head, list, empty);
  root.append(scrim, panel);

  let rows = []; let offsets = []; let total = 0;
  let focus = -1; let opened = false;
  const nodes = new Map(); // key -> el
  let fadeNew = false;

  function rebuild() {
    const s = store.get();
    rows = buildRows({ playlists: s.playlists || [], channelsByPlaylist: s.channelsByPlaylist || {}, favorites: s.favorites || [],
      query: s.query || '', collapsed: s.collapsed || new Set(), failed: s.failed || [] });
    offsets = new Array(rows.length); total = 0;
    for (let i = 0; i < rows.length; i++) { offsets[i] = total; total += ROW_H[rows[i].type]; }
    spacer.style.height = `${total}px`;
    empty.hidden = rows.length > 0;
    if (!rows.length) {
      const errs = Object.values(s.playlistErrors || {}).filter(Boolean);
      empty.textContent = (s.query || '').trim() ? 'No channels match.'
        : errs.length ? errs[0]
        : !(s.playlists || []).length ? 'No playlists yet. Add one in Settings.'
        : 'No channels in this playlist.';
    }
    if (focus >= rows.length) focus = rows.length - 1;
    for (const el of nodes.values()) el.remove();
    nodes.clear();
    render();
  }

  const viewportH = () => list.clientHeight || root.clientHeight || 800;
  function firstIndexAt(y) {
    let lo = 0; let hi = rows.length - 1; let ans = 0;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (offsets[mid] <= y) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans;
  }

  function makeRow(r, i) {
    const el = document.createElement('div');
    el.className = `row ${r.type}`; el.dataset.key = r.key; el.dataset.index = String(i);
    el.style.setProperty('--depth', r.depth);
    if (r.type === 'section') {
      const chev = icon('chevron', { state: r.collapsed ? 'closed' : 'open' });
      const label = document.createElement('span'); label.className = 'label'; label.textContent = r.label;
      el.append(chev, label);
      el.setAttribute('role', 'button'); el.setAttribute('aria-expanded', String(!r.collapsed));
      el.addEventListener('click', () => toggleSection(r.key));
      return el;
    }
    const c = r.channel; el.dataset.id = c.id; el.setAttribute('role', 'option');
    const logo = document.createElement('div'); logo.className = 'logo';
    if (c.logo) {
      const img = document.createElement('img');
      Object.assign(img, { src: c.logo, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' });
      img.addEventListener('error', () => img.replaceWith(monogram(c.name)));
      logo.append(img);
    } else logo.append(monogram(c.name));
    const meta = document.createElement('div'); meta.className = 'meta';
    const name = document.createElement('div'); name.className = 'name';
    const nameText = document.createElement('span'); nameText.className = 'name-text'; nameText.textContent = c.name;
    name.append(nameText);
    for (const t of c.tags || []) { const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = t; name.append(tag); }
    if (r.failed) { el.classList.add('is-failed'); const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = "Didn't play"; name.append(tag); }
    const sub = document.createElement('div'); sub.className = 'sub muted';
    meta.append(name, sub);
    const star = document.createElement('button'); star.className = 'btn-icon star-btn';
    star.append(icon('star', { state: r.favorite ? 'on' : 'off' }));
    star.addEventListener('click', (e) => { e.stopPropagation(); actions.toggleFavorite(c.id); });
    el.append(logo, meta, star);
    el.addEventListener('click', () => actions.play(c.id));
    return el;
  }

  function decorate(el, r, i) {
    el.style.top = `${offsets[i]}px`;
    el.classList.toggle('is-focused', i === focus);
    if (r.type !== 'channel') return;
    const s = store.get(); const c = r.channel;
    el.classList.toggle('is-current', s.current === c.id);
    el.setAttribute('aria-selected', String(s.current === c.id));
    const nn = s.nowNext?.[c.id];
    el.querySelector('.sub').textContent = nn?.now ? `Now: ${nn.now.title}` : '';
    el.classList.toggle('has-sub', !!nn?.now);
    const star = el.querySelector('.star-btn');
    star.setAttribute('aria-label', r.favorite ? 'Remove from favorites (S)' : 'Add to favorites (S)');
    star.classList.toggle('is-on', r.favorite);
  }

  function render() {
    if (!rows.length) return;
    const top = list.scrollTop; const h = viewportH();
    const start = Math.max(0, firstIndexAt(top) - BUFFER);
    let end = firstIndexAt(top + h);
    end = Math.min(rows.length - 1, end + BUFFER);
    const keep = new Set();
    const created = [];
    for (let i = start; i <= end; i++) {
      const r = rows[i]; keep.add(r.key);
      let el = nodes.get(r.key);
      if (!el) { el = makeRow(r, i); nodes.set(r.key, el); list.append(el); created.push(el); }
      el.dataset.index = String(i);
      decorate(el, r, i);
    }
    for (const [k, el] of nodes) if (!keep.has(k)) { el.remove(); nodes.delete(k); }
    if (fadeNew) { fadeNew = false; created.forEach((el) => animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 })); }
    return created;
  }

  function scrollToIndex(i, center = false) {
    if (i < 0 || i >= rows.length) return;
    const h = viewportH(); const y = offsets[i]; const rh = ROW_H[rows[i].type];
    if (center) list.scrollTop = Math.max(0, y - h / 2 + rh / 2);
    else if (y < list.scrollTop) list.scrollTop = y;
    else if (y + rh > list.scrollTop + h) list.scrollTop = y + rh - h;
  }

  function toggleSection(key) {
    const next = new Set(store.get().collapsed || []);
    next.has(key) ? next.delete(key) : next.add(key);
    fadeNew = true;
    store.set({ collapsed: next });
  }

  list.addEventListener('scroll', () => requestAnimationFrame(render), { passive: true });
  input.addEventListener('input', () => {
    list.scrollTop = 0;
    store.set({ query: input.value });
    focus = input.value.trim() ? rows.findIndex((r) => r.type === 'channel') : -1;
    render();
  });
  closeBtn.addEventListener('click', () => api.close());
  scrim.addEventListener('click', () => api.close());
  for (const k of ['playlists', 'channelsByPlaylist', 'favorites', 'query', 'collapsed', 'playlistErrors', 'failed']) store.on(k, rebuild);
  store.on('current', render); store.on('nowNext', render);
  rebuild();

  const api = {
    open() {
      if (opened) return;
      opened = true; root.classList.add('is-open'); store.set({ drawerOpen: true });
      const cur = store.get().current;
      const idx = rows.findIndex((r) => r.type === 'channel' && r.channel.id === cur && !r.key.startsWith('fav:'));
      focus = idx;
      if (idx >= 0) scrollToIndex(idx, true);
      render();
      animate(panel, [{ transform: 'translateX(-100%)' }, { transform: 'translateX(0)' }], { duration: 300 });
      animate(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      [...nodes.values()]
        .sort((a, b) => a.dataset.index - b.dataset.index)
        .filter((el) => offsets[el.dataset.index] >= list.scrollTop - 1).slice(0, 12)
        .forEach((el, i) => animate(el, [{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 80 + i * 18 }));
    },
    close() {
      if (!opened) return;
      opened = false; store.set({ drawerOpen: false });
      if (input.value) { input.value = ''; store.set({ query: '' }); }
      if (root.contains(document.activeElement)) document.activeElement.blur();
      const a = animate(panel, [{ transform: 'translateX(0)' }, { transform: 'translateX(-100%)' }], { duration: 250 });
      animate(scrim, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 });
      const finish = () => { if (!opened) root.classList.remove('is-open'); };
      typeof panel.animate === 'function' ? a.finished.then(finish, finish) : finish();
    },
    toggle() { opened ? api.close() : api.open(); },
    isOpen: () => opened,
    moveFocus(delta) {
      if (!rows.length) return;
      focus = Math.max(0, Math.min(rows.length - 1, (focus < 0 ? (delta > 0 ? -1 : rows.length) : focus) + delta));
      scrollToIndex(focus); render();
    },
    activateFocused() {
      const r = rows[focus]; if (!r) return;
      if (r.type === 'section') toggleSection(r.key); else actions.play(r.channel.id);
    },
    focusedChannelId: () => (rows[focus]?.type === 'channel' ? rows[focus].channel.id : null),
    focusSearch() { input.focus(); input.select(); },
    rows: () => rows,
  };
  return api;
}

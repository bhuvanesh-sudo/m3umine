// @vitest-environment jsdom
import { mountDrawer } from '../../src/drawer/drawer.js';
import { createStore } from '../../src/store.js';

const ch = (p, name, group = 'Sports') => ({ id: `${p}:${name}`, playlistId: p, name, group, tags: [], logo: null });
let root, store, actions;
beforeEach(() => {
  document.body.innerHTML = '<aside id="drawer"></aside>';
  root = document.getElementById('drawer');
  Object.defineProperty(root, 'clientHeight', { value: 800, configurable: true });
  const chs = Array.from({ length: 10000 }, (_, i) => ch('a', `C${i}`, `G${i % 40}`));
  store = createStore({ playlists: [{ id: 'a', name: 'A' }], channelsByPlaylist: { a: chs }, favorites: [], query: '',
    collapsed: new Set(), current: 'a:C0', nowNext: {}, drawerOpen: false });
  actions = { play: vi.fn(), toggleFavorite: vi.fn() };
});

test('drawer renders at most visible+20 rows for 10 000 channels', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  expect(root.querySelectorAll('.row').length).toBeLessThanOrEqual(Math.ceil(800 / 36) + 20);
  expect(root.querySelectorAll('.row').length).toBeGreaterThan(5);
});

test('open/close/toggle sync store and class', () => {
  const d = mountDrawer(root, { store, actions });
  d.toggle(); expect(d.isOpen()).toBe(true); expect(store.get().drawerOpen).toBe(true); expect(root.classList.contains('is-open')).toBe(true);
  d.close(); expect(store.get().drawerOpen).toBe(false);
});

test('clicking a channel plays it; star toggles favorite without playing', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  const row = root.querySelector('.row.channel[data-key="a:C40"]') || root.querySelectorAll('.row.channel')[1];
  row.querySelector('.star-btn').click();
  expect(actions.toggleFavorite).toHaveBeenCalledWith(row.dataset.id);
  expect(actions.play).not.toHaveBeenCalled();
  row.click();
  expect(actions.play).toHaveBeenCalledWith(row.dataset.id);
});

test('current channel row is marked', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  expect(root.querySelector('.row.is-current').dataset.id).toBe('a:C0');
});

test('typing in search filters via store.query', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  const input = root.querySelector('input[type="search"]');
  input.value = 'C9999'; input.dispatchEvent(new Event('input'));
  expect(store.get().query).toBe('C9999');
  expect([...root.querySelectorAll('.row.channel')].map((r) => r.dataset.id)).toEqual(['a:C9999']);
});

test('focus starts on the current channel; activateFocused plays it; on a section toggles it', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  // row 0 is section G0, row 1 is the current channel C0
  d.activateFocused();
  expect(actions.play).toHaveBeenCalledWith('a:C0');
  d.moveFocus(-1);
  d.activateFocused();
  expect(store.get().collapsed.has('g:a:G0')).toBe(true);
});

test('drawer shows Now line when guide data exists', () => {
  store.set({ nowNext: { 'a:C0': { now: { title: 'Kick-off', start: 0, stop: 1 }, next: null } } });
  const d = mountDrawer(root, { store, actions }); d.open();
  expect(root.querySelector('.row.channel[data-id="a:C0"] .sub').textContent).toBe('Now: Kick-off');
});

test('opening the drawer does not move focus into search (shortcuts keep working)', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  expect(document.activeElement).not.toBe(root.querySelector('input[type="search"]'));
  d.focusSearch();
  expect(document.activeElement).toBe(root.querySelector('input[type="search"]'));
});

test('searching highlights the first matching channel so Enter plays it', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  const input = root.querySelector('input[type="search"]');
  input.value = 'C9999'; input.dispatchEvent(new Event('input'));
  d.activateFocused();
  expect(actions.play).toHaveBeenCalledWith('a:C9999');
});

test('an empty drawer explains why when a playlist failed to load', () => {
  store.set({ channelsByPlaylist: { a: [] }, playlistErrors: { a: "Couldn't load this playlist." } });
  const d = mountDrawer(root, { store, actions }); d.open();
  const empty = root.querySelector('.drawer-empty');
  expect(empty.hidden).toBe(false);
  expect(empty.textContent).toContain("Couldn't load this playlist.");
});

test('an empty drawer with no playlists points to Settings', () => {
  store.set({ playlists: [], channelsByPlaylist: {} });
  const d = mountDrawer(root, { store, actions }); d.open();
  expect(root.querySelector('.drawer-empty').textContent).toContain('Settings');
});

test("channels that didn't play are dimmed and tagged when shown", () => {
  store.set({ failed: ['a:C0'], collapsed: new Set(['failed']), query: 'C0' });
  const d = mountDrawer(root, { store, actions }); d.open();
  const row = root.querySelector('.row.channel[data-id="a:C0"]');
  expect(row.classList.contains('is-failed')).toBe(true);
  expect(row.textContent).toContain("Didn't play");
});

test('closing the drawer clears the search so it reopens with every channel', () => {
  const d = mountDrawer(root, { store, actions }); d.open();
  const input = root.querySelector('input[type="search"]');
  input.value = 'C9999'; input.dispatchEvent(new Event('input'));
  d.close();
  expect(store.get().query).toBe('');
  expect(input.value).toBe('');
});

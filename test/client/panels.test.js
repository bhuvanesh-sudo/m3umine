// @vitest-environment jsdom
import { mountOnboarding } from '../../src/ui/onboarding.js';
import { mountSettings } from '../../src/ui/settings.js';
import { mountEmbed } from '../../src/ui/embed-frame.js';
import { createStore } from '../../src/store.js';

const byText = (t) => [...document.querySelectorAll('button, p, span, label, h2, summary')].find((el) => el.textContent.trim() === t);
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
const flush = () => new Promise((r) => setTimeout(r, 0));

let host, store, api, handlers;
beforeEach(() => {
  document.body.innerHTML = '<main class="stage"><div id="embed" hidden></div><div id="controls"></div><div id="panels"></div></main>';
  host = document.getElementById('panels');
  store = createStore({ playlists: [], playlistErrors: {} });
  api = {
    addPlaylist: vi.fn(async (p) => ({ id: 'n1', name: p.name, url: p.url || null, file: p.text ? 'n1.m3u' : null, guideUrl: p.guideUrl || null, headers: {} })),
    updatePlaylist: vi.fn(async (id, p) => ({ id, ...p })),
    deletePlaylist: vi.fn(async () => ({})),
    oneoff: vi.fn(async () => ({ type: 'hls', src: '/api/stream?u=x&k=oneoff:1' })),
  };
  handlers = { onPlaylistsChanged: vi.fn(async () => {}), onStream: vi.fn(), onEmbed: vi.fn() };
});

test('invalid input shows inline error and does not call api', async () => {
  mountOnboarding(host, { api, ...handlers });
  type(host.querySelector('textarea, input'), 'hello');
  byText('Add').click(); await flush();
  expect(byText("That doesn't look like a link or embed code.")).toBeTruthy();
  expect(api.addPlaylist).not.toHaveBeenCalled();
});

test('error clears as soon as the field is edited', async () => {
  mountOnboarding(host, { api, ...handlers });
  const f = host.querySelector('textarea, input');
  type(f, 'hello'); byText('Add').click(); await flush();
  type(f, 'hello!');
  expect(byText("That doesn't look like a link or embed code.")).toBeFalsy();
});

test('playlist URL adds playlist (named by host) then closes onboarding', async () => {
  const ob = mountOnboarding(host, { api, ...handlers });
  type(host.querySelector('textarea, input'), 'https://iptv-org.github.io/iptv/categories/sports.m3u');
  byText('Add').click(); await flush(); await flush();
  expect(api.addPlaylist).toHaveBeenCalledWith({ name: 'iptv-org.github.io', url: 'https://iptv-org.github.io/iptv/categories/sports.m3u', guideUrl: null });
  expect(handlers.onPlaylistsChanged).toHaveBeenCalled();
  expect(ob.isOpen()).toBe(false);
});

test('optional guide link is sent with the playlist', async () => {
  mountOnboarding(host, { api, ...handlers });
  type(host.querySelector('textarea, input'), 'http://h/list.m3u');
  type(host.querySelector('input[name="guide"]'), 'http://h/epg.xml.gz');
  byText('Add').click(); await flush();
  expect(api.addPlaylist).toHaveBeenCalledWith(expect.objectContaining({ guideUrl: 'http://h/epg.xml.gz' }));
});

test('stream link plays as a one-off', async () => {
  mountOnboarding(host, { api, ...handlers });
  type(host.querySelector('textarea, input'), 'http://h/live/index.m3u8');
  byText('Add').click(); await flush();
  expect(api.oneoff).toHaveBeenCalledWith('http://h/live/index.m3u8');
  expect(handlers.onStream).toHaveBeenCalledWith({ type: 'hls', src: '/api/stream?u=x&k=oneoff:1' }, 'http://h/live/index.m3u8');
});

test('embed code mounts iframe and hides control bar', () => {
  mountEmbed('https://e.example/p');
  const frame = document.querySelector('#embed iframe');
  expect(frame.src).toBe('https://e.example/p');
  expect(frame.getAttribute('allowfullscreen')).not.toBeNull();
  expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer');
  expect(document.getElementById('embed').hidden).toBe(false);
  expect(document.querySelector('#controls').classList.contains('is-hidden')).toBe(true);
  mountEmbed(null);
  expect(document.querySelector('#embed iframe')).toBeNull();
  expect(document.querySelector('#controls').classList.contains('is-hidden')).toBe(false);
});

test('embed code in onboarding goes to onEmbed', async () => {
  mountOnboarding(host, { api, ...handlers });
  type(host.querySelector('textarea, input'), '<iframe src="https://e.example/p"></iframe>');
  byText('Add').click(); await flush();
  expect(handlers.onEmbed).toHaveBeenCalledWith('https://e.example/p');
});

test('uploaded file becomes a playlist', async () => {
  mountOnboarding(host, { api, ...handlers });
  const file = new File(['#EXTINF:-1,A\nhttp://h/a\n'], 'mine.m3u');
  const input = host.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new Event('change')); await flush(); await flush();
  expect(api.addPlaylist).toHaveBeenCalledWith({ name: 'mine', text: '#EXTINF:-1,A\nhttp://h/a\n' });
});

test('quality picker hidden with one level, shown with several', () => {
  const engine = { levels: () => [{ height: 720, index: 0 }], currentLevel: () => -1, setLevel: vi.fn() };
  const s = mountSettings(host, { api, store, engine, ...handlers }); s.open();
  expect(host.querySelector('.quality').hidden).toBe(true);
  s.close();
  engine.levels = () => [{ height: 720, index: 0 }, { height: 1080, index: 1 }];
  s.open();
  const sel = host.querySelector('.quality select');
  expect(host.querySelector('.quality').hidden).toBe(false);
  expect([...sel.options].map((o) => o.textContent)).toEqual(['Auto', '1080p', '720p']);
  sel.value = '1'; sel.dispatchEvent(new Event('change'));
  expect(engine.setLevel).toHaveBeenCalledWith(1);
});

test('advanced headers saved via updatePlaylist', async () => {
  store.set({ playlists: [{ id: 'p1', name: 'One', url: 'http://h/l.m3u', file: null, guideUrl: null, headers: {} }] });
  const engine = { levels: () => [], currentLevel: () => -1, setLevel: vi.fn() };
  const s = mountSettings(host, { api, store, engine, ...handlers }); s.open();
  const card = host.querySelector('[data-playlist="p1"]');
  type(card.querySelector('input[name="referer"]'), 'https://ref.example/');
  type(card.querySelector('input[name="userAgent"]'), 'UA/1');
  card.querySelector('button[data-act="save"]').click(); await flush();
  expect(api.updatePlaylist).toHaveBeenCalledWith('p1', expect.objectContaining({ headers: { Referer: 'https://ref.example/', 'User-Agent': 'UA/1' } }));
  expect(handlers.onPlaylistsChanged).toHaveBeenCalled();
});

test('remove asks inline before deleting', async () => {
  store.set({ playlists: [{ id: 'p1', name: 'One', url: 'http://h/l.m3u', file: null, guideUrl: null, headers: {} }] });
  const engine = { levels: () => [], currentLevel: () => -1, setLevel: vi.fn() };
  const s = mountSettings(host, { api, store, engine, ...handlers }); s.open();
  const card = host.querySelector('[data-playlist="p1"]');
  card.querySelector('button[data-act="remove"]').click(); await flush();
  expect(api.deletePlaylist).not.toHaveBeenCalled();
  card.querySelector('button[data-act="confirm-remove"]').click(); await flush();
  expect(api.deletePlaylist).toHaveBeenCalledWith('p1');
});

test('settings open/close sync panelOpen', () => {
  const engine = { levels: () => [], currentLevel: () => -1, setLevel: vi.fn() };
  const s = mountSettings(host, { api, store, engine, ...handlers });
  s.open(); expect(store.get().panelOpen).toBe(true);
  s.close(); expect(store.get().panelOpen).toBe(false);
});

test('a link the helper recognises as a channel list is added as a playlist', async () => {
  api.oneoff.mockResolvedValueOnce({ type: 'playlist', src: '/api/stream?u=x' });
  const ob = mountOnboarding(host, { api, ...handlers });
  type(host.querySelector('textarea, input'), 'http://h/list');
  byText('Add').click(); await flush(); await flush();
  expect(api.addPlaylist).toHaveBeenCalledWith({ name: 'h', url: 'http://h/list', guideUrl: null });
  expect(handlers.onStream).not.toHaveBeenCalled();
  expect(ob.isOpen()).toBe(false);
});

test('a playlist the helper cannot load shows the reason inline and keeps the form open', async () => {
  api.addPlaylist.mockRejectedValueOnce(new Error("Couldn't load this playlist. Check the link and try again."));
  const ob = mountOnboarding(host, { api, ...handlers });
  type(host.querySelector('textarea, input'), 'http://h/bad.m3u');
  byText('Add').click(); await flush(); await flush();
  expect(byText("Couldn't load this playlist. Check the link and try again.")).toBeTruthy();
  expect(ob.isOpen()).toBe(true);
});

test("settings can forget the channels that didn't play", async () => {
  store.set({ failed: ['a', 'b'] });
  const onClearFailed = vi.fn(async () => store.set({ failed: [] }));
  const engine = { levels: () => [], currentLevel: () => -1, setLevel: vi.fn() };
  const s = mountSettings(host, { api, store, engine, ...handlers, onClearFailed }); s.open();
  const btn = byText("Show all channels again (2 hidden)");
  expect(btn).toBeTruthy();
  btn.click(); await flush();
  expect(onClearFailed).toHaveBeenCalled();
  expect(byText("Show all channels again (2 hidden)")).toBeFalsy();
});

test('the forget button is absent when nothing failed', () => {
  store.set({ failed: [] });
  const engine = { levels: () => [], currentLevel: () => -1, setLevel: vi.fn() };
  mountSettings(host, { api, store, engine, ...handlers, onClearFailed: vi.fn() }).open();
  expect(host.textContent).not.toContain('Show all channels again');
});

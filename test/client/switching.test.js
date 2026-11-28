// @vitest-environment jsdom
import { createController } from '../../src/controller.js';
import { createStore } from '../../src/store.js';
import { showChannelCard, CARD_MS } from '../../src/ui/channel-card.js';

const ch = (name) => ({ id: `p:${name}`, playlistId: 'p', name, group: 'G', tags: [], logo: null });

function setup(state = {}) {
  const api = {
    getState: vi.fn(async () => ({ playlists: [{ id: 'p', name: 'P' }], favorites: [], lastChannel: null, ...state })),
    getChannels: vi.fn(async () => [ch('A'), ch('B'), ch('C')]),
    getGuide: vi.fn(async () => ({})),
    probe: vi.fn(async (id) => ({ type: 'hls', src: `/s/${id}` })),
    setLast: vi.fn(async () => ({})),
    setFavorite: vi.fn(async () => ({})),
  };
  const calls = [];
  const engine = { load: vi.fn((x) => calls.push(['load', x])), begin: vi.fn(() => calls.push(['begin'])) };
  api.probe.mockImplementation(async (id) => { calls.push(['probe', id]); return { type: 'hls', src: `/s/${id}` }; });
  const store = createStore({ query: '', collapsed: new Set(), nowNext: {} });
  const onSwitch = vi.fn();
  return { api, engine, store, onSwitch, calls, c: createController({ api, engine, store, onSwitch }) };
}

test('boot loads channels and resumes last channel', async () => {
  const { c, engine, store } = setup({ lastChannel: 'p:B' });
  await c.boot();
  expect(store.get().channelsByPlaylist.p).toHaveLength(3);
  expect(engine.load).toHaveBeenCalledWith({ type: 'hls', src: '/s/p:B' });
  expect(store.get().currentChannel.name).toBe('B');
});

test('boot without a last channel plays nothing', async () => {
  const { c, engine } = setup();
  await c.boot();
  expect(engine.load).not.toHaveBeenCalled();
});

test('nextChannel wraps and persists last channel', async () => {
  const { c, api, store } = setup({ lastChannel: 'p:C' });
  await c.boot();
  await c.nextChannel();
  expect(api.probe).toHaveBeenLastCalledWith('p:A');
  expect(api.setLast).toHaveBeenLastCalledWith('p:A');
  await c.prevChannel();
  expect(store.get().current).toBe('p:C');
});

test('a stale probe does not override a newer switch', async () => {
  const { c, api, engine } = setup();
  await c.boot();
  let release; api.probe.mockImplementationOnce(() => new Promise((r) => { release = () => r({ type: 'hls', src: '/old' }); }));
  const first = c.playChannel('p:A');
  await c.playChannel('p:B');
  release(); await first;
  expect(engine.load).toHaveBeenCalledTimes(1);
  expect(engine.load).toHaveBeenCalledWith({ type: 'hls', src: '/s/p:B' });
});

test('failed probe still lands in the error state through the engine', async () => {
  const { c, api, engine } = setup();
  await c.boot();
  api.probe.mockRejectedValueOnce(new Error('x'));
  await c.playChannel('p:A');
  expect(engine.load).toHaveBeenCalledWith({ type: 'none', src: '' });
});

test('switch triggers channel card callback', async () => {
  const { c, onSwitch } = setup();
  await c.boot(); await c.playChannel('p:A');
  expect(onSwitch).toHaveBeenCalledWith(expect.objectContaining({ id: 'p:A' }));
});

test('toggleFavorite updates the store optimistically', async () => {
  const { c, api, store } = setup();
  await c.boot(); await c.toggleFavorite('p:B');
  expect(store.get().favorites).toEqual(['p:B']);
  expect(api.setFavorite).toHaveBeenCalledWith('p:B', true);
  await c.toggleFavorite('p:B');
  expect(store.get().favorites).toEqual([]);
});

test('guide data from every playlist is merged into nowNext', async () => {
  const { c, api, store } = setup();
  api.getGuide.mockResolvedValue({ 'p:A': { now: { title: 'X', start: 0, stop: 1 }, next: null } });
  await c.boot();
  await c.whenGuideLoaded();
  expect(store.get().nowNext['p:A'].now.title).toBe('X');
});

test('a playlist that fails to load does not break boot', async () => {
  const { c, api, store } = setup();
  api.getChannels.mockRejectedValueOnce(new Error('down'));
  await c.boot();
  expect(store.get().channelsByPlaylist.p).toEqual([]);
  expect(store.get().playlistErrors.p).toBeTruthy();
});

test('channel card shows name and Now/Next, then hides after 2 s', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="o"></div>';
  const o = document.getElementById('o');
  showChannelCard(o, ch('A'), { now: { title: 'Live match', start: 0, stop: 1 }, next: { title: 'Studio', start: 1, stop: 2 } });
  expect(o.textContent).toContain('A');
  expect(o.textContent).toContain('Live match');
  expect(o.textContent).toContain('Studio');
  expect(CARD_MS).toBe(2000);
  await vi.advanceTimersByTimeAsync(2100);
  expect(o.querySelector('.channel-card')).toBeNull();
  vi.useRealTimers();
});

test('no guide data → card shows only the channel', () => {
  document.body.innerHTML = '<div id="o"></div>';
  const o = document.getElementById('o');
  showChannelCard(o, ch('A'), undefined);
  expect(o.textContent).not.toContain('Now');
});

test('switching tears down and shows loading before the probe runs', async () => {
  const { c, calls } = setup();
  await c.boot(); calls.length = 0;
  await c.playChannel('p:A');
  expect(calls.map((x) => x[0])).toEqual(['begin', 'probe', 'load']);
});

test("a channel that ends in error is remembered as didn't play; playing again forgets it", async () => {
  const { c, api, store } = setup();
  api.setFailed = vi.fn(async () => ({}));
  await c.boot(); await c.playChannel('p:B');
  c.onPlayerState('error');
  expect(store.get().failed).toEqual(['p:B']);
  expect(api.setFailed).toHaveBeenCalledWith('p:B', true);
  c.onPlayerState('playing');
  expect(store.get().failed).toEqual([]);
  expect(api.setFailed).toHaveBeenLastCalledWith('p:B', false);
});

test('next/previous skip channels that did not play', async () => {
  const { c, api, store } = setup({ failed: ['p:B'] });
  await c.boot();
  expect(store.get().failed).toEqual(['p:B']);
  await c.playChannel('p:A');
  await c.nextChannel();
  expect(api.probe).toHaveBeenLastCalledWith('p:C');
  await c.prevChannel();
  expect(api.probe).toHaveBeenLastCalledWith('p:A');
});

test('next from a channel that just failed goes to the one after it', async () => {
  const { c, api } = setup();
  api.setFailed = vi.fn(async () => ({}));
  await c.boot(); await c.playChannel('p:B');
  c.onPlayerState('error');
  await c.nextChannel();
  expect(api.probe).toHaveBeenLastCalledWith('p:C');
});

test('one-off streams are never marked', async () => {
  const { c, api, store } = setup();
  api.setFailed = vi.fn(async () => ({}));
  await c.boot();
  store.set({ current: null });
  c.onPlayerState('error');
  expect(api.setFailed).not.toHaveBeenCalled();
});

test('forgetting the list clears it', async () => {
  const { c, api, store } = setup({ failed: ['p:B'] });
  api.clearFailed = vi.fn(async () => ({}));
  await c.boot(); await c.clearFailed();
  expect(store.get().failed).toEqual([]);
  expect(api.clearFailed).toHaveBeenCalled();
});

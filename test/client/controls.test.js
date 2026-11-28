// @vitest-environment jsdom
import { mountControls } from '../../src/player/controls.js';
import { createStore } from '../../src/store.js';

const byText = (t) => [...document.querySelectorAll('button, span, p, div')].find((el) => el.textContent.trim() === t);
let root, overlay, video, store, actions, engineEmit, deps;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<main class="stage"><video></video><div class="overlay"></div><div id="controls"></div></main>';
  root = document.getElementById('controls'); overlay = document.querySelector('.overlay'); video = document.querySelector('video');
  store = createStore({ currentChannel: { id: 'p:a', name: 'Channel A', tags: [] }, nowNext: {}, drawerOpen: false, panelOpen: false });
  actions = { toggleDrawer: vi.fn(), nextChannel: vi.fn(), retry: vi.fn(), openSettings: vi.fn() };
  const fns = {};
  const engine = { on: (e, f) => { (fns[e] ||= []).push(f); }, levels: () => [],
    audioTracks: () => [], subtitleTracks: () => [], currentAudio: () => 0, setAudio: vi.fn(), setSubtitle: vi.fn() };
  engineEmit = (e, s, info) => (fns[e] || []).forEach((f) => f(s, info));
  deps = { engine, video, store, actions, overlay };
  localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

test('bars hide after 3000 ms idle and reappear on mousemove', async () => {
  const c = mountControls(root, deps); c.show();
  await vi.advanceTimersByTimeAsync(2900);
  expect(root.classList.contains('is-idle')).toBe(false);
  await vi.advanceTimersByTimeAsync(200);
  expect(root.classList.contains('is-idle')).toBe(true);
  root.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
  expect(root.classList.contains('is-idle')).toBe(false);
});

test('bars stay while a control has focus', async () => {
  const c = mountControls(root, deps); c.show();
  root.querySelector('button').focus();
  await vi.advanceTimersByTimeAsync(5000);
  expect(root.classList.contains('is-idle')).toBe(false);
});

test('bars stay while the drawer is open', async () => {
  const c = mountControls(root, deps); c.show();
  store.set({ drawerOpen: true });
  await vi.advanceTimersByTimeAsync(5000);
  expect(root.classList.contains('is-idle')).toBe(false);
});

test('top bar shows channel name and Now only when guide data exists', () => {
  mountControls(root, deps);
  expect(root.querySelector('.title').textContent).toBe('Channel A');
  expect(root.querySelector('.now').textContent).toBe('');
  store.set({ nowNext: { 'p:a': { now: { title: 'Final', start: 0, stop: 1 }, next: null } } });
  expect(root.querySelector('.now').textContent).toBe('Now: Final');
});

test('loader shows while loading and says Reconnecting while retrying', () => {
  mountControls(root, deps);
  engineEmit('state', 'loading');
  expect(overlay.querySelector('.loader')).toBeTruthy();
  engineEmit('state', 'retrying', { attempt: 1 });
  expect(overlay.textContent).toContain('Reconnecting…');
  engineEmit('state', 'playing');
  expect(overlay.querySelector('.loader')).toBeNull();
});

test('error state offers Retry and Next channel and calls actions', () => {
  mountControls(root, deps);
  engineEmit('state', 'error');
  expect(byText("This channel isn't responding")).toBeTruthy();
  byText('Next channel').click(); expect(actions.nextChannel).toHaveBeenCalled();
  byText('Retry').click(); expect(actions.retry).toHaveBeenCalled();
});

test('play button morphs to pause on playing', () => {
  mountControls(root, deps);
  const playIcon = root.querySelector('[data-action="play"] svg');
  engineEmit('state', 'playing');
  video.dispatchEvent(new Event('play'));
  expect(playIcon.dataset.state).toBe('pause');
  video.dispatchEvent(new Event('pause'));
  expect(playIcon.dataset.state).toBe('play');
});

test('volume icon follows mute', () => {
  mountControls(root, deps);
  const vol = root.querySelector('[data-action="mute"] svg');
  video.muted = true; video.dispatchEvent(new Event('volumechange'));
  expect(vol.dataset.state).toBe('muted');
  video.muted = false; video.volume = 0.3; video.dispatchEvent(new Event('volumechange'));
  expect(vol.dataset.state).toBe('1');
});

test('channels and settings buttons call actions; every button has a label', () => {
  mountControls(root, deps);
  root.querySelector('[data-action="channels"]').click();
  root.querySelector('[data-action="settings"]').click();
  expect(actions.toggleDrawer).toHaveBeenCalled(); expect(actions.openSettings).toHaveBeenCalled();
  for (const b of root.querySelectorAll('button')) expect(b.getAttribute('aria-label')).toBeTruthy();
});

test('error state shows the play icon, not pause', () => {
  mountControls(root, deps);
  const playIcon = root.querySelector('[data-action="play"] svg');
  video.dispatchEvent(new Event('play'));
  engineEmit('state', 'error');
  expect(playIcon.dataset.state).toBe('play');
});

test('volume and mute are remembered on this device', () => {
  localStorage.setItem('sp.volume', JSON.stringify({ volume: 0.3, muted: true }));
  mountControls(root, deps);
  expect(video.volume).toBeCloseTo(0.3);
  expect(video.muted).toBe(true);
  video.muted = false; video.volume = 0.8; video.dispatchEvent(new Event('volumechange'));
  expect(JSON.parse(localStorage.getItem('sp.volume'))).toEqual({ volume: 0.8, muted: false });
  localStorage.clear();
});

test('broken saved volume is ignored', () => {
  localStorage.setItem('sp.volume', '{nope');
  expect(() => mountControls(root, deps)).not.toThrow();
  expect(video.volume).toBe(1);
  localStorage.clear();
});

test('CC button is hidden until the stream has captions, then toggles them and remembers', () => {
  const tracks = []; const handlers = {};
  Object.defineProperty(video, 'textTracks', { configurable: true, value: Object.assign(tracks, { addEventListener: (e, f) => { (handlers[e] ||= []).push(f); } }) });
  mountControls(root, deps);
  const cc = root.querySelector('[data-action="captions"]');
  expect(cc.hidden).toBe(true);
  const subs = { kind: 'subtitles', label: 'English', language: 'en', mode: 'showing' };
  const embedded = { kind: 'captions', label: 'English', language: 'en', mode: 'showing' };
  tracks.push(subs, embedded); handlers.addtrack.forEach((f) => f());
  expect(cc.hidden).toBe(false);
  expect([subs.mode, embedded.mode]).toEqual(['disabled', 'disabled']);   // off by default
  cc.click();
  expect([subs.mode, embedded.mode]).toEqual(['showing', 'disabled']);    // one track only
  expect(cc.getAttribute('aria-pressed')).toBe('true');
  expect(localStorage.getItem('sp.captions')).toBe('on');
  cc.click();
  expect(subs.mode).toBe('disabled');
  localStorage.clear();
});

test('language button only appears when a stream offers more than one language', () => {
  mountControls(root, deps);
  const btn = root.querySelector('[data-action="language"]');
  expect(btn.hidden).toBe(true);
  deps.engine.audioTracks = () => [{ index: 0, lang: 'en', name: 'English' }, { index: 1, lang: 'hi', name: 'Hindi' }];
  engineEmit('tracks');
  expect(btn.hidden).toBe(false);
});

test('picking an audio language switches track and is remembered', () => {
  deps.engine.audioTracks = () => [{ index: 0, lang: 'en', name: 'English' }, { index: 1, lang: 'hi', name: 'Hindi' }];
  mountControls(root, deps); engineEmit('tracks');
  root.querySelector('[data-action="language"]').click();
  const menu = root.querySelector('.lang-menu');
  expect(menu.hidden).toBe(false);
  [...menu.querySelectorAll('button')].find((b) => b.textContent === 'Hindi').click();
  expect(deps.engine.setAudio).toHaveBeenCalledWith(1);
  expect(localStorage.getItem('sp.audioLang')).toBe('hi');
});

test('a remembered audio language is applied when a new channel offers it', () => {
  localStorage.setItem('sp.audioLang', 'hi');
  mountControls(root, deps);
  deps.engine.audioTracks = () => [{ index: 0, lang: 'en', name: 'English' }, { index: 1, lang: 'hi', name: 'Hindi' }];
  engineEmit('tracks');
  expect(deps.engine.setAudio).toHaveBeenCalledWith(1);
});

test('picking a subtitle language selects it and turns subtitles on; Off turns them off', () => {
  deps.engine.subtitleTracks = () => [{ index: 0, lang: 'en', name: 'English' }, { index: 1, lang: 'hi', name: 'Hindi' }];
  mountControls(root, deps); engineEmit('tracks');
  root.querySelector('[data-action="language"]').click();
  const menu = root.querySelector('.lang-menu');
  const sub = (t) => [...menu.querySelectorAll('.lang-subs button')].find((b) => b.textContent === t);
  sub('Hindi').click();
  expect(deps.engine.setSubtitle).toHaveBeenCalledWith(1);
  expect(localStorage.getItem('sp.captions')).toBe('on');
  expect(localStorage.getItem('sp.subLang')).toBe('hi');
  sub('Off').click();
  expect(localStorage.getItem('sp.captions')).toBe('off');
});

test('Escape-free close: clicking the language button again closes the menu', () => {
  deps.engine.audioTracks = () => [{ index: 0, lang: 'en', name: 'English' }, { index: 1, lang: 'hi', name: 'Hindi' }];
  mountControls(root, deps); engineEmit('tracks');
  const btn = root.querySelector('[data-action="language"]');
  btn.click(); btn.click();
  expect(root.querySelector('.lang-menu').hidden).toBe(true);
});

test('closeMenus() closes the language menu (used by Escape)', () => {
  deps.engine.audioTracks = () => [{ index: 0, lang: 'en', name: 'English' }, { index: 1, lang: 'hi', name: 'Hindi' }];
  const c = mountControls(root, deps); engineEmit('tracks');
  root.querySelector('[data-action="language"]').click();
  expect(c.closeMenus()).toBe(true);
  expect(root.querySelector('.lang-menu').hidden).toBe(true);
  expect(c.closeMenus()).toBe(false);
});

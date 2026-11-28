// @vitest-environment jsdom
import { decideEngine, createEngine } from '../../src/player/engine.js';

function fakeLibs({ alwaysFatal = false, fatalTimes = 0 } = {}) {
  const made = [];
  let fatals = 0;
  class Hls {
    static isSupported() { return true; }
    static Events = { ERROR: 'hlsError', MANIFEST_PARSED: 'manifestParsed' };
    constructor(cfg) { this.cfg = cfg; this.handlers = {}; this.destroyed = 0; this.levels = []; made.push(this); }
    on(e, fn) { this.handlers[e] = fn; }
    loadSource(src) { this.src = src; }
    attachMedia() {
      if (alwaysFatal || fatals < fatalTimes) { fatals++; setTimeout(() => this.handlers.hlsError?.('hlsError', { fatal: true, type: 'networkError' }), 10); }
    }
    destroy() { this.destroyed++; }
  }
  return { libs: { Hls, mpegts: null }, made };
}

let video;
beforeEach(() => {
  vi.useFakeTimers();
  video = document.createElement('video');
  video.play = () => Promise.resolve();
});
afterEach(() => vi.useRealTimers());

test('decideEngine table', () => {
  expect(decideEngine('hls', { mse: true, nativeHls: false })).toBe('hlsjs');
  expect(decideEngine('hls', { mse: false, nativeHls: true })).toBe('native');
  expect(decideEngine('hls', { mse: false, nativeHls: false })).toBe('none');
  expect(decideEngine('ts', { mse: true, nativeHls: false })).toBe('mpegts');
  expect(decideEngine('ts', { mse: false, nativeHls: true })).toBe('none');
  expect(decideEngine('mp4', { mse: true, nativeHls: false })).toBe('native');
  expect(decideEngine('unknown', { mse: true, nativeHls: false })).toBe('hlsjs');
  expect(decideEngine('unknown', { mse: false, nativeHls: true })).toBe('native');
  expect(decideEngine('none', { mse: true, nativeHls: true })).toBe('none');
  expect(decideEngine('playlist', { mse: true, nativeHls: true })).toBe('none');
});

test('fast-failing stream: 3 retries at 1/2/4 s then error by ~7 s', async () => {
  const { libs } = fakeLibs({ alwaysFatal: true });
  const states = []; const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.on('state', (s) => states.push(s)); e.load({ type: 'hls', src: '/x' });
  await vi.advanceTimersByTimeAsync(900);
  expect(states.filter((s) => s === 'retrying')).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(6600);
  expect(states.filter((s) => s === 'retrying')).toHaveLength(3);
  expect(states.at(-1)).toBe('error');
});

test('silent stream (no playing event) times out at 15 s, retries, hard-caps at 30 s', async () => {
  const { libs } = fakeLibs();
  const states = []; const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.on('state', (s) => states.push(s)); e.load({ type: 'hls', src: '/x' });
  await vi.advanceTimersByTimeAsync(14900);
  expect(states).toEqual(['loading']);
  await vi.advanceTimersByTimeAsync(200);
  expect(states.at(-1)).toBe('retrying');
  await vi.advanceTimersByTimeAsync(15000);
  expect(states.at(-1)).toBe('error');
});

test('playing resets retry count', async () => {
  const { libs } = fakeLibs({ fatalTimes: 1 });
  const states = []; const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.on('state', (s) => states.push(s)); e.load({ type: 'hls', src: '/x' });
  await vi.advanceTimersByTimeAsync(1100);
  video.dispatchEvent(new Event('playing'));
  expect(states.at(-1)).toBe('playing');
  expect(e.attempt()).toBe(0);
});

test('load() destroys previous instance', () => {
  const { libs, made } = fakeLibs();
  const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.load({ type: 'hls', src: '/a' }); e.load({ type: 'hls', src: '/b' });
  expect(made[0].destroyed).toBe(1);
  expect(made[1].src).toBe('/b');
});

test('unsupported type goes straight to error', () => {
  const { libs } = fakeLibs();
  const states = []; const e = createEngine(video, libs, { caps: { mse: false, nativeHls: false } });
  e.on('state', (s) => states.push(s)); e.load({ type: 'ts', src: '/x' });
  expect(states.at(-1)).toBe('error');
});

test('native controls never enabled', () => {
  const { libs } = fakeLibs();
  const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.load({ type: 'mp4', src: '/v.mp4' });
  expect(video.controls).toBe(false);
  expect(video.getAttribute('src')).toBe('/v.mp4');
});

test('blocked autoplay retries muted instead of failing', async () => {
  const { libs } = fakeLibs();
  let calls = 0;
  video.play = () => { calls++; return calls === 1 ? Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })) : Promise.resolve(); };
  const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.load({ type: 'mp4', src: '/v.mp4' });
  await vi.advanceTimersByTimeAsync(10);
  expect(video.muted).toBe(true);
  expect(calls).toBe(2);
});

test('begin() tears down the old channel at once and shows loading', () => {
  const { libs, made } = fakeLibs();
  const states = []; const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.on('state', (s) => states.push(s));
  e.load({ type: 'hls', src: '/old' });
  e.begin();
  expect(made[0].destroyed).toBe(1);
  expect(states.at(-1)).toBe('loading');
});

test('hard cap counts from begin(), not from load()', async () => {
  const { libs } = fakeLibs();
  const states = []; const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.on('state', (s) => states.push(s));
  e.begin();
  await vi.advanceTimersByTimeAsync(8000);        // slow probe
  e.load({ type: 'hls', src: '/x' });             // stream never plays
  await vi.advanceTimersByTimeAsync(22100);
  expect(states.at(-1)).toBe('error');
});

test('begin() with no load() still ends in error at the cap', async () => {
  const { libs } = fakeLibs();
  const states = []; const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.on('state', (s) => states.push(s));
  e.begin();
  await vi.advanceTimersByTimeAsync(30100);
  expect(states.at(-1)).toBe('error');
});

function hlsWithTracks() {
  const { libs, made } = fakeLibs();
  const Base = libs.Hls;
  class Hls extends Base {
    static Events = { ...Base.Events, AUDIO_TRACKS_UPDATED: 'audioTracksUpdated', SUBTITLE_TRACKS_UPDATED: 'subtitleTracksUpdated', AUDIO_TRACK_SWITCHED: 'audioTrackSwitched' };
    constructor(c) {
      super(c);
      this.audioTracks = [{ name: 'English', lang: 'en' }, { name: 'Hindi', lang: 'hi' }];
      this.subtitleTracks = [{ name: 'English', lang: 'en' }];
      this.audioTrack = 0; this.subtitleTrack = -1;
    }
  }
  return { libs: { ...libs, Hls }, made };
}

test('engine exposes audio and subtitle tracks and announces changes', () => {
  const { libs, made } = hlsWithTracks();
  const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  const seen = []; e.on('tracks', () => seen.push('tracks'));
  e.load({ type: 'hls', src: '/x' });
  made[0].handlers.audioTracksUpdated();
  expect(seen).toEqual(['tracks']);
  expect(e.audioTracks()).toEqual([{ index: 0, lang: 'en', name: 'English' }, { index: 1, lang: 'hi', name: 'Hindi' }]);
  expect(e.subtitleTracks()).toEqual([{ index: 0, lang: 'en', name: 'English' }]);
  e.setAudio(1); expect(made[0].audioTrack).toBe(1); expect(e.currentAudio()).toBe(1);
  e.setSubtitle(0); expect(made[0].subtitleTrack).toBe(0);
});

test('without hls.js there are no switchable tracks', () => {
  const { libs } = fakeLibs();
  const e = createEngine(video, libs, { caps: { mse: true, nativeHls: false } });
  e.load({ type: 'mp4', src: '/v.mp4' });
  expect(e.audioTracks()).toEqual([]);
  expect(e.subtitleTracks()).toEqual([]);
});

/** Pick a playback engine for a probed stream type. */
export function decideEngine(type, { mse, nativeHls }) {
  if (type === 'none' || type === 'playlist') return 'none';
  if (type === 'hls') return mse ? 'hlsjs' : nativeHls ? 'native' : 'none';
  if (type === 'ts') return mse ? 'mpegts' : 'none';
  if (type === 'mp4') return 'native';
  return mse ? 'hlsjs' : 'native';
}

export const detectCaps = (video) => ({
  mse: typeof window !== 'undefined' && ('MediaSource' in window || 'ManagedMediaSource' in window),
  nativeHls: !!video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl') !== '',
});

const DEFAULTS = { startTimeoutMs: 15000, retryDelays: [1000, 2000, 4000], hardCapMs: 30000 };

/**
 * One <video>, many sources. Handles HLS (hls.js / native), raw MPEG-TS (mpegts.js) and MP4,
 * with retries, a per-attempt start timeout and a hard cap before giving up.
 */
export function createEngine(video, libs, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const caps = opts.caps || detectCaps(video);
  const listeners = new Set();
  const trackListeners = new Set();
  const emitTracks = () => trackListeners.forEach((fn) => fn());
  let source = null; let instance = null; let kind = null;
  let attempt = 0; let startTimer = null; let retryTimer = null; let capTimer = null; let pending = false;
  let detach = () => {};

  video.controls = false;
  video.removeAttribute('controls');

  const emit = (s, info) => listeners.forEach((fn) => fn(s, info));
  const clear = (t) => t && clearTimeout(t);

  function teardown() {
    clear(startTimer); clear(retryTimer); startTimer = retryTimer = null;
    detach(); detach = () => {};
    if (instance) {
      try { kind === 'mpegts' ? (instance.unload?.(), instance.detachMediaElement?.(), instance.destroy()) : instance.destroy(); } catch { /* ignore */ }
      instance = null;
    }
    if (kind === 'native') { video.removeAttribute('src'); try { video.load(); } catch { /* jsdom */ } }
    kind = null;
  }

  function play() {
    const p = video.play?.();
    if (p && p.catch) p.catch((err) => {
      if (err?.name === 'NotAllowedError' && !video.muted) { video.muted = true; video.play?.()?.catch?.(() => {}); }
    });
  }

  function giveUp(info) {
    teardown(); clear(capTimer); capTimer = null; pending = false;
    emit('error', info);
  }

  function fail(info) {
    if (!source) return;
    teardown();
    if (!capTimer) capTimer = setTimeout(() => giveUp({ reason: 'timeout' }), opts.hardCapMs);
    if (attempt < opts.retryDelays.length) {
      const delay = opts.retryDelays[attempt];
      attempt += 1;
      emit('retrying', { attempt, ...info });
      retryTimer = setTimeout(start, delay);
    } else giveUp(info);
  }

  function onPlaying() {
    clear(startTimer); clear(capTimer); startTimer = capTimer = null;
    attempt = 0;
    emit('playing');
  }

  function start() {
    const which = decideEngine(source.type, caps);
    if (which === 'none') return giveUp({ reason: 'unsupported' });
    kind = which;
    const onErr = () => fail({ reason: 'media' });
    video.addEventListener('playing', onPlaying);
    if (which === 'native') video.addEventListener('error', onErr);
    detach = () => { video.removeEventListener('playing', onPlaying); video.removeEventListener('error', onErr); };

    if (which === 'hlsjs') {
      const { Hls } = libs;
      instance = new Hls({ lowLatencyMode: false, backBufferLength: 30, enableWorker: true, subtitleDisplay: false });
      instance.on(Hls.Events.ERROR, (_e, d) => { if (d?.fatal) fail({ reason: d.type || 'hls' }); });
      instance.on(Hls.Events.MANIFEST_PARSED, () => { play(); emitTracks(); });
      for (const ev of ['AUDIO_TRACKS_UPDATED', 'SUBTITLE_TRACKS_UPDATED', 'AUDIO_TRACK_SWITCHED']) {
        if (Hls.Events[ev]) instance.on(Hls.Events[ev], emitTracks);
      }
      instance.loadSource(source.src);
      instance.attachMedia(video);
    } else if (which === 'mpegts') {
      const { mpegts } = libs;
      instance = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: source.src },
        { enableWorker: true, liveBufferLatencyChasing: true, lazyLoad: false });
      instance.on(mpegts.Events.ERROR, () => fail({ reason: 'ts' }));
      instance.attachMediaElement(video);
      instance.load();
      play();
    } else {
      video.setAttribute('src', source.src);
      play();
    }
    startTimer = setTimeout(() => fail({ reason: 'timeout' }), opts.startTimeoutMs);
  }

  const startCap = () => { clear(capTimer); capTimer = setTimeout(() => giveUp({ reason: 'timeout' }), opts.hardCapMs); };

  const tracksOf = (prop) => (kind === 'hlsjs' && Array.isArray(instance?.[prop])
    ? instance[prop].map((t, index) => ({ index, lang: t.lang || '', name: t.name || t.lang || `Track ${index + 1}` }))
    : []);

  return {
    /** A channel switch has started: stop the old one now, show loading, and start the clock. */
    begin() {
      teardown(); source = null; attempt = 0; pending = true;
      startCap();
      emit('loading');
    },
    load(src) {
      teardown();
      const wasPending = pending; pending = false;
      source = src; attempt = 0;
      if (!wasPending) { startCap(); emit('loading'); }
      start();
    },
    retry() { if (source) this.load(source); },
    destroy() { teardown(); clear(capTimer); capTimer = null; source = null; pending = false; },
    levels: () => (kind === 'hlsjs' && instance?.levels ? instance.levels.map((l, index) => ({ height: l.height, index })) : []),
    currentLevel: () => (kind === 'hlsjs' && instance ? instance.currentLevel : -1),
    setLevel(i) { if (kind === 'hlsjs' && instance) instance.currentLevel = i; },
    attempt: () => attempt,
    audioTracks: () => tracksOf('audioTracks'),
    subtitleTracks: () => tracksOf('subtitleTracks'),
    currentAudio: () => (kind === 'hlsjs' && instance ? instance.audioTrack : -1),
    setAudio(i) { if (kind === 'hlsjs' && instance) instance.audioTrack = i; },
    setSubtitle(i) { if (kind === 'hlsjs' && instance) instance.subtitleTrack = i; },
    on(evt, fn) {
      const set = evt === 'state' ? listeners : evt === 'tracks' ? trackListeners : null;
      if (!set) return () => {};
      set.add(fn); return () => set.delete(fn);
    },
  };
}

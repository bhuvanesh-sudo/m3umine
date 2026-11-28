import { icon, morph } from '../icons/icons.js';
import { animate } from '../motion.js';
import { createLoader } from '../ui/loader.js';
import { createErrorPanel } from '../ui/error.js';
import { applyCaptions, hasCaptions } from './captions.js';
import { createLanguageMenu } from './language-menu.js';

export const IDLE_MS = 3000;

function button(action, label, name, opts) {
  const b = document.createElement('button');
  b.className = 'btn-icon'; b.dataset.action = action; b.setAttribute('aria-label', label); b.title = label;
  b.append(icon(name, opts));
  return b;
}

const VOLUME_KEY = 'sp.volume';
function restoreVolume(video) {
  try {
    const v = JSON.parse(localStorage.getItem(VOLUME_KEY) || 'null');
    if (v && typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1) { video.volume = v.volume; video.muted = !!v.muted; }
  } catch { /* storage unavailable or corrupt */ }
}
function saveVolume(video) {
  try { localStorage.setItem(VOLUME_KEY, JSON.stringify({ volume: Math.round(video.volume * 100) / 100, muted: video.muted })); } catch { /* ignore */ }
}

const volumeState = (v) => (v.muted || v.volume === 0 ? 'muted' : v.volume < 0.5 ? '1' : '2');

/** Top bar + bottom control bar + loader/error overlay for the player. */
export function mountControls(root, { engine, video, store, actions, overlay }) {
  const doc = root.ownerDocument;
  const stage = root.closest('.stage') || root.parentElement;
  overlay = overlay || stage.querySelector('.overlay');

  root.innerHTML = '';
  const top = document.createElement('div'); top.className = 'bar bar-top';
  const title = document.createElement('div'); title.className = 'title';
  const now = document.createElement('div'); now.className = 'now muted';
  const titleWrap = document.createElement('div'); titleWrap.className = 'title-wrap';
  titleWrap.append(title, now); top.append(titleWrap);

  const bottom = document.createElement('div'); bottom.className = 'bar bar-bottom';
  const playBtn = button('play', 'Play or pause (Space)', 'play-pause');
  const muteBtn = button('mute', 'Mute (M)', 'volume');
  const slider = document.createElement('input');
  Object.assign(slider, { type: 'range', min: '0', max: '1', step: '0.01', className: 'volume-slider' });
  slider.setAttribute('aria-label', 'Volume');
  const volGroup = document.createElement('div'); volGroup.className = 'volume'; volGroup.append(muteBtn, slider);
  const spacer = document.createElement('div'); spacer.className = 'spacer';
  const live = document.createElement('div'); live.className = 'live';
  live.append(icon('live'), Object.assign(document.createElement('span'), { textContent: 'Live' }));
  const ccBtn = button('captions', 'Subtitles', 'captions');
  ccBtn.hidden = true; ccBtn.setAttribute('aria-pressed', 'false');
  const langBtn = button('language', 'Language', 'language');
  const chBtn = button('channels', 'Channels (C)', 'channels');
  const pipBtn = button('pip', 'Picture in picture', 'pip');
  const setBtn = button('settings', 'Settings', 'settings');
  const fsBtn = button('fullscreen', 'Fullscreen (F)', 'fullscreen');
  if (!doc.pictureInPictureEnabled) pipBtn.hidden = true;
  bottom.append(playBtn, volGroup, spacer, live, ccBtn, langBtn, chBtn, pipBtn, setBtn, fsBtn);
  root.append(top, bottom);

  const playIcon = playBtn.querySelector('svg');
  const volIcon = muteBtn.querySelector('svg');
  const fsIcon = fsBtn.querySelector('svg');

  // ---- idle fade ----
  let idleTimer = null; let hovering = false; let userPaused = false; let state = 'idle';
  const mustStay = () => hovering || langMenu?.isOpen() || root.contains(doc.activeElement) || store.get().drawerOpen || store.get().panelOpen
    || state === 'error' || userPaused;
  const scheduleIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (mustStay()) return scheduleIdle();
      root.classList.add('is-idle'); stage?.classList.add('hide-cursor');
    }, IDLE_MS);
  };
  const show = () => { root.classList.remove('is-idle'); stage?.classList.remove('hide-cursor'); scheduleIdle(); };
  for (const evt of ['mousemove', 'pointerdown', 'keydown', 'touchstart']) doc.addEventListener(evt, show, { passive: true });
  for (const bar of [top, bottom]) {
    bar.addEventListener('pointerenter', () => { hovering = true; });
    bar.addEventListener('pointerleave', () => { hovering = false; });
  }
  store.on('drawerOpen', show); store.on('panelOpen', show);

  // ---- top bar ----
  const renderTitle = () => {
    const { currentChannel: ch, nowNext } = store.get();
    title.textContent = ch?.name || '';
    const nn = ch && nowNext?.[ch.id];
    now.textContent = nn?.now ? `Now: ${nn.now.title}` : '';
  };
  store.on('currentChannel', renderTitle); store.on('nowNext', renderTitle); renderTitle();

  // ---- playback ----
  playBtn.addEventListener('click', () => { video.paused ? video.play()?.catch?.(() => {}) : video.pause(); });
  video.addEventListener('play', () => { userPaused = false; morph(playIcon, 'pause'); });
  video.addEventListener('pause', () => { if (state === 'playing') userPaused = true; morph(playIcon, 'play'); show(); });

  // ---- volume ----
  const syncVolume = () => { morph(volIcon, volumeState(video)); slider.value = String(video.muted ? 0 : video.volume); slider.style.setProperty('--v', slider.value); };
  muteBtn.addEventListener('click', () => { video.muted = !video.muted; if (!video.muted && video.volume === 0) video.volume = 0.5; });
  slider.addEventListener('input', () => { video.volume = Number(slider.value); video.muted = video.volume === 0; });
  volGroup.addEventListener('wheel', (e) => { e.preventDefault(); video.volume = Math.min(1, Math.max(0, video.volume - Math.sign(e.deltaY) * 0.05)); video.muted = false; }, { passive: false });
  restoreVolume(video);
  video.addEventListener('volumechange', () => { syncVolume(); saveVolume(video); }); syncVolume();

  // ---- captions: off by default, one track at most, remembered per device ----
  let captionsOn = false; let captionLang = null;
  try { captionsOn = localStorage.getItem('sp.captions') === 'on'; captionLang = localStorage.getItem('sp.subLang'); } catch { /* ignore */ }
  const syncCaptions = () => {
    const tracks = video.textTracks;
    if (!tracks) return;
    applyCaptions(video, captionsOn, captionLang);
    ccBtn.hidden = !hasCaptions(video);
    ccBtn.setAttribute('aria-pressed', String(captionsOn));
    ccBtn.classList.toggle('is-on', captionsOn);
  };
  const setCaptions = (on, lang) => {
    captionsOn = on; if (lang) captionLang = lang;
    try { localStorage.setItem('sp.captions', captionsOn ? 'on' : 'off'); } catch { /* ignore */ }
    syncCaptions();
  };
  ccBtn.addEventListener('click', () => setCaptions(!captionsOn));
  const langMenu = createLanguageMenu({ engine, button: langBtn, captions: { isOn: () => captionsOn, set: setCaptions } });
  bottom.append(langMenu.el);
  if (video.textTracks?.addEventListener) {
    for (const evt of ['addtrack', 'removetrack', 'change']) video.textTracks.addEventListener(evt, syncCaptions);
  }
  syncCaptions();

  // ---- other buttons ----
  chBtn.addEventListener('click', () => actions.toggleDrawer());
  setBtn.addEventListener('click', () => actions.openSettings());
  pipBtn.addEventListener('click', async () => {
    try { doc.pictureInPictureElement ? await doc.exitPictureInPicture() : await video.requestPictureInPicture(); } catch { /* not available */ }
  });
  fsBtn.addEventListener('click', () => toggleFullscreen(doc, stage));
  doc.addEventListener('fullscreenchange', () => morph(fsIcon, doc.fullscreenElement ? 'exit' : 'enter'));

  // ---- loader / error overlay ----
  let overlayEl = null;
  const setOverlay = (el) => {
    if (overlayEl === el) return;
    const old = overlayEl; overlayEl = el;
    if (old) {
      if (typeof old.animate !== 'function') old.remove();
      else animate(old, [{ opacity: 1 }, { opacity: 0 }], { duration: 150 }).finished.then(() => old.remove(), () => old.remove());
    }
    if (el) { overlay.append(el); animate(el, [{ opacity: 0, transform: 'scale(0.98)' }, { opacity: 1, transform: 'none' }], { duration: 250 }); }
  };
  engine.on('state', (s, info) => {
    state = s;
    store.set({ playerState: s });
    if (s === 'loading') setOverlay(overlayEl?.classList.contains('loader') ? overlayEl : createLoader());
    else if (s === 'retrying') {
      const l = overlayEl?.classList.contains('loader') ? overlayEl : createLoader();
      l.setText('Reconnecting…'); setOverlay(l);
    } else if (s === 'playing') setOverlay(null);
    else if (s === 'error') {
      morph(playIcon, 'play');
      setOverlay(createErrorPanel({ onRetry: () => actions.retry(), onNext: () => actions.nextChannel() }));
      show();
    }
  });

  return {
    show,
    /** Close any open popover; true if one was open. */
    closeMenus() { if (!langMenu.isOpen()) return false; langMenu.close(); return true; },
    destroy() { clearTimeout(idleTimer); for (const evt of ['mousemove', 'pointerdown', 'keydown', 'touchstart']) doc.removeEventListener(evt, show); },
  };
}

export function toggleFullscreen(doc, stage) {
  if (doc.fullscreenElement) doc.exitFullscreen?.(); else stage.requestFullscreen?.().catch?.(() => {});
}

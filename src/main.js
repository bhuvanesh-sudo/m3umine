import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/base.css';
import './styles/player.css';
import './styles/drawer.css';
import './styles/panels.css';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import { api } from './api.js';
import { createStore } from './store.js';
import { createEngine } from './player/engine.js';
import { mountControls, toggleFullscreen } from './player/controls.js';
import { mountDrawer } from './drawer/drawer.js';
import { createController } from './controller.js';
import { keyToAction } from './keyboard.js';
import { showChannelCard } from './ui/channel-card.js';
import { mountOnboarding } from './ui/onboarding.js';
import { mountSettings } from './ui/settings.js';
import { mountEmbed } from './ui/embed-frame.js';
import { keepAlive } from './alive.js';

keepAlive();

const GUIDE_REFRESH_MS = 5 * 60 * 1000;
const $ = (id) => document.getElementById(id);
const stage = $('stage'); const video = $('video');
const cardHost = Object.assign(document.createElement('div'), { className: 'card-host' });
stage.append(cardHost);

const store = createStore({
  playlists: [], channelsByPlaylist: {}, favorites: [], query: '', collapsed: new Set(), current: null, currentChannel: null,
  nowNext: {}, drawerOpen: false, panelOpen: false, playerState: 'idle', playlistErrors: {},
});
const engine = createEngine(video, { Hls, mpegts });

const controller = createController({
  api, engine, store,
  onSwitch(ch) {
    mountEmbed(null);
    video.classList.add('is-dipped');
    showChannelCard(cardHost, ch, store.get().nowNext[ch.id]);
  },
});
engine.on('state', (s) => {
  if (s === 'playing' || s === 'error') video.classList.remove('is-dipped');
  controller.onPlayerState(s);
});

const drawer = mountDrawer($('drawer'), {
  store,
  actions: {
    play: (id) => { drawer.close(); controller.playChannel(id); },
    toggleFavorite: (id) => controller.toggleFavorite(id),
  },
});

async function onPlaylistsChanged(opts) {
  const s = await api.getState();
  store.set({ playlists: s.playlists, favorites: s.favorites });
  await controller.loadPlaylists(opts);
  controller.refreshGuide();
  if (!store.get().current && s.playlists.length && !store.get().panelOpen) drawer.open();
}
function onStream(src, url) {
  mountEmbed(null);
  let name = 'Stream'; try { name = new URL(url).hostname; } catch { /* keep */ }
  store.set({ current: null, currentChannel: { id: 'oneoff', name, tags: [] } });
  engine.load(src);
}
function onEmbed(src) {
  engine.destroy(); video.pause(); video.removeAttribute('src');
  store.set({ current: null, currentChannel: { id: 'embed', name: 'Embedded player', tags: [] }, playerState: 'idle' });
  $('overlay').innerHTML = '';
  mountEmbed(src);
}
const handlers = { api, onPlaylistsChanged, onStream, onEmbed };
const settings = mountSettings($('panels'), { ...handlers, store, engine, onClearFailed: () => controller.clearFailed() });

const controls = mountControls($('controls'), {
  engine, video, store,
  actions: {
    toggleDrawer: () => drawer.toggle(),
    nextChannel: () => controller.nextChannel(),
    retry: () => controller.retry() ?? engine.retry(),
    openSettings: () => settings.open(),
  },
});

// ---- keyboard ----
document.addEventListener('keydown', (e) => {
  const { drawerOpen, panelOpen } = store.get();
  const action = keyToAction(e, { drawerOpen, panelOpen });
  if (!action) return;
  e.preventDefault();
  const vol = (d) => { video.muted = false; video.volume = Math.min(1, Math.max(0, Math.round((video.volume + d) * 100) / 100)); };
  switch (action) {
    case 'togglePlay': video.paused ? video.play().catch(() => {}) : video.pause(); break;
    case 'nextChannel': controller.nextChannel(); break;
    case 'prevChannel': controller.prevChannel(); break;
    case 'drawerDown': drawer.moveFocus(1); break;
    case 'drawerUp': drawer.moveFocus(-1); break;
    case 'drawerActivate': drawer.activateFocused(); break;
    case 'toggleDrawer': drawer.toggle(); break;
    case 'fullscreen': toggleFullscreen(document, stage); break;
    case 'mute': video.muted = !video.muted; break;
    case 'volUp': vol(0.05); break;
    case 'volDown': vol(-0.05); break;
    case 'focusSearch': drawer.open(); drawer.focusSearch(); break;
    case 'favorite': {
      const id = drawerOpen ? drawer.focusedChannelId() : store.get().current;
      if (id) controller.toggleFavorite(id);
      break;
    }
    case 'escape':
      if (controls.closeMenus()) break;
      if (panelOpen) settings.close();
      else if (drawerOpen) drawer.close();
      break;
  }
});

// ---- boot ----
(async () => {
  try {
    const state = await controller.boot();
    if (!state.playlists.length) mountOnboarding($('panels'), handlers);
    else if (!state.lastChannel) drawer.open();
  } catch {
    mountOnboarding($('panels'), handlers);
  }
  setInterval(() => controller.refreshGuide(), GUIDE_REFRESH_MS);
})();

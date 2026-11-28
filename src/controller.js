import { buildRows, channelOrder } from './drawer/tree.js';

/** App logic without DOM: playlists, switching, favorites, guide. */
export function createController({ api, engine, store, onSwitch = () => {} }) {
  let token = 0;
  let guidePromise = Promise.resolve();

  const allChannels = () => Object.values(store.get().channelsByPlaylist || {}).flat();
  const findChannel = (id) => allChannels().find((c) => c.id === id) || null;
  // Full order (failed channels included, so a just-failed channel keeps its place).
  const order = () => {
    const s = store.get();
    return channelOrder(buildRows({ playlists: s.playlists || [], channelsByPlaylist: s.channelsByPlaylist || {},
      favorites: [], query: '', collapsed: new Set() }));
  };
  const isFailed = (id) => (store.get().failed || []).includes(id);
  function setFailed(id, on) {
    const list = store.get().failed || [];
    if (on === list.includes(id)) return;
    store.set({ failed: on ? [...list, id] : list.filter((x) => x !== id) });
    api.setFailed?.(id, on).catch?.(() => {});
  }

  async function loadPlaylists({ refresh = false } = {}) {
    const { playlists = [] } = store.get();
    const channelsByPlaylist = {}; const playlistErrors = {};
    await Promise.all(playlists.map(async (p) => {
      try { channelsByPlaylist[p.id] = await api.getChannels(p.id, refresh); }
      catch (e) { channelsByPlaylist[p.id] = []; playlistErrors[p.id] = e.message || 'Couldn’t load this playlist.'; }
    }));
    store.set({ channelsByPlaylist, playlistErrors });
  }

  async function refreshGuide() {
    const { playlists = [] } = store.get();
    const parts = await Promise.all(playlists.map((p) => api.getGuide(p.id).catch(() => ({}))));
    store.set({ nowNext: Object.assign({}, ...parts) });
  }

  async function playChannel(id) {
    const ch = findChannel(id);
    if (!ch) return;
    const my = ++token;
    store.set({ current: id, currentChannel: ch, embed: null });
    engine.begin();
    onSwitch(ch);
    let src;
    try { src = await api.probe(id); } catch { src = { type: 'none', src: '' }; }
    if (my !== token) return;
    engine.load(src);
    api.setLast(id).catch(() => {});
  }

  function step(delta) {
    const ids = order(); if (!ids.length) return Promise.resolve();
    const start = ids.indexOf(store.get().current);
    let i = start < 0 ? (delta > 0 ? -1 : 0) : start;
    for (let n = 0; n < ids.length; n++) {
      i = (i + delta + ids.length) % ids.length;
      if (!isFailed(ids[i])) return playChannel(ids[i]);
    }
    return playChannel(ids[(Math.max(start, 0) + delta + ids.length) % ids.length]); // everything failed: just move on
  }

  return {
    async boot() {
      const state = await api.getState();
      store.set({ playlists: state.playlists, favorites: state.favorites, lastChannel: state.lastChannel, failed: state.failed || [] });
      await loadPlaylists();
      guidePromise = refreshGuide(); // don't block playback on a big guide download
      if (state.lastChannel && findChannel(state.lastChannel)) await playChannel(state.lastChannel);
      return state;
    },
    loadPlaylists, refreshGuide, playChannel, findChannel,
    whenGuideLoaded: () => guidePromise,
    nextChannel: () => step(1),
    prevChannel: () => step(-1),
    /** Engine state for the current channel: remember channels that end in error, forget them once they play. */
    onPlayerState(s) {
      const id = store.get().current;
      if (!id) return;
      if (s === 'error') setFailed(id, true);
      else if (s === 'playing') setFailed(id, false);
    },
    async clearFailed() {
      store.set({ failed: [] });
      await api.clearFailed?.().catch?.(() => {});
    },
    retry() { const id = store.get().current; if (id) return playChannel(id); },
    async toggleFavorite(id) {
      const favs = store.get().favorites || [];
      const on = !favs.includes(id);
      store.set({ favorites: on ? [...favs, id] : favs.filter((f) => f !== id) });
      try { await api.setFavorite(id, on); } catch { store.set({ favorites: favs }); }
    },
  };
}

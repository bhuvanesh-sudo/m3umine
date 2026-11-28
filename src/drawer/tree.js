const byGroup = (a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b, undefined, { sensitivity: 'base' });

/**
 * Flatten playlists → (favorites) → playlist sections → groups → channels into display rows.
 * Row = { type: 'section', key, label, depth, collapsed } | { type: 'channel', key, channel, depth, favorite }
 */
export function buildRows({ playlists, channelsByPlaylist, favorites, query, collapsed, failed = [] }) {
  const q = (query || '').trim().toLowerCase();
  const failedSet = failed instanceof Set ? failed : new Set(failed);
  const parked = [];
  const matches = q ? (c) => c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q) : () => true;
  const isCollapsed = (key) => !q && collapsed.has(key);
  const favSet = new Set(favorites);
  const rows = [];

  const byId = new Map();
  for (const p of playlists) for (const c of channelsByPlaylist[p.id] || []) byId.set(c.id, c);

  const favs = favorites.map((id) => byId.get(id)).filter((c) => c && matches(c));
  if (favs.length) {
    const col = isCollapsed('fav');
    rows.push({ type: 'section', key: 'fav', label: 'Favorites', depth: 0, collapsed: col });
    if (!col) for (const c of favs) rows.push({ type: 'channel', key: `fav:${c.id}`, channel: c, depth: 1, favorite: true, failed: failedSet.has(c.id) });
  }

  const multi = playlists.length > 1;
  for (const p of playlists) {
    const groups = new Map();
    for (const c of channelsByPlaylist[p.id] || []) {
      if (!matches(c)) continue;
      if (!q && failedSet.has(c.id)) { parked.push(c); continue; }
      let list = groups.get(c.group);
      if (!list) groups.set(c.group, (list = []));
      list.push(c);
    }
    if (!groups.size) continue;
    const base = multi ? 1 : 0;
    if (multi) {
      const col = isCollapsed(`pl:${p.id}`);
      rows.push({ type: 'section', key: `pl:${p.id}`, label: p.name, depth: 0, collapsed: col });
      if (col) continue;
    }
    for (const g of [...groups.keys()].sort(byGroup)) {
      const key = `g:${p.id}:${g}`; const col = isCollapsed(key);
      rows.push({ type: 'section', key, label: g, depth: base, collapsed: col });
      if (col) continue;
      for (const c of groups.get(g)) rows.push({ type: 'channel', key: c.id, channel: c, depth: base + 1, favorite: favSet.has(c.id), failed: failedSet.has(c.id) });
    }
  }
  if (parked.length) {
    // Collapsed by default: toggling adds 'failed' to the collapsed set, which here means "opened".
    const open = collapsed.has('failed');
    rows.push({ type: 'section', key: 'failed', label: `Didn't play here (${parked.length})`, depth: 0, collapsed: !open });
    if (open) for (const c of parked) rows.push({ type: 'channel', key: `failed:${c.id}`, channel: c, depth: 1, favorite: favSet.has(c.id), failed: true });
  }
  return rows;
}

/** Channel ids in drawer order, once each (favorites duplicates and channels that didn't play skipped). */
export const channelOrder = (rows) => rows
  .filter((r) => r.type === 'channel' && !r.key.startsWith('fav:') && !r.key.startsWith('failed:')).map((r) => r.channel.id);

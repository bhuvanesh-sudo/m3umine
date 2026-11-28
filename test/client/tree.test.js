import { buildRows, channelOrder } from '../../src/drawer/tree.js';

const pl = (id) => ({ id, name: `List ${id}` });
const ch = (p, name, group = 'Sports') => ({ id: `${p}:${name}`, playlistId: p, name, group, tags: [] });
const base = { favorites: [], query: '', collapsed: new Set() };

test('single playlist hides playlist level', () => {
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: [ch('a', 'X')] } });
  expect(rows.map((r) => r.key)).toEqual(['g:a:Sports', 'a:X']);
  expect(rows[0]).toMatchObject({ type: 'section', depth: 0, label: 'Sports' });
  expect(rows[1]).toMatchObject({ type: 'channel', depth: 1, favorite: false });
});

test('two playlists nest groups; favorites first; vanished favorite skipped', () => {
  const rows = buildRows({ ...base, playlists: [pl('a'), pl('b')],
    channelsByPlaylist: { a: [ch('a', 'X')], b: [ch('b', 'Y', 'News')] }, favorites: ['b:Y', 'a:GONE'] });
  expect(rows[0]).toMatchObject({ type: 'section', key: 'fav', label: 'Favorites' });
  expect(rows[1]).toMatchObject({ type: 'channel', key: 'fav:b:Y', favorite: true });
  expect(rows.filter((r) => r.key.startsWith('fav:'))).toHaveLength(1);
  expect(rows.find((r) => r.key === 'pl:a')).toMatchObject({ depth: 0, label: 'List a' });
  expect(rows.find((r) => r.key === 'g:a:Sports').depth).toBe(1);
  expect(rows.find((r) => r.key === 'a:X').depth).toBe(2);
  expect(rows.find((r) => r.key === 'b:Y').favorite).toBe(true);
});

test('no favorites section when none resolve', () => {
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: [ch('a', 'X')] }, favorites: ['a:GONE'] });
  expect(rows.find((r) => r.key === 'fav')).toBeUndefined();
});

test('"Other" group sorts last; groups alphabetical; collapsed hides children', () => {
  const chs = [ch('a', '1', 'Other'), ch('a', '2', 'News'), ch('a', '3', 'Docs')];
  let rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: chs } });
  expect(rows.filter((r) => r.type === 'section').map((r) => r.label)).toEqual(['Docs', 'News', 'Other']);
  rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: chs }, collapsed: new Set(['g:a:News']) });
  expect(rows.map((r) => r.key)).toEqual(['g:a:Docs', 'a:3', 'g:a:News', 'g:a:Other', 'a:1']);
  expect(rows.find((r) => r.key === 'g:a:News').collapsed).toBe(true);
});

test('query filters by name or group, expands everything and drops empty sections', () => {
  const chs = [ch('a', 'Sky Sports', 'UK'), ch('a', 'BBC One', 'UK'), ch('a', 'ESPN', 'Sports')];
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: chs }, query: 'SPO', collapsed: new Set(['g:a:UK']) });
  expect(rows.map((r) => r.key)).toEqual(['g:a:Sports', 'a:ESPN', 'g:a:UK', 'a:Sky Sports']);
});

test('channelOrder lists each channel once, skipping favorites duplicates', () => {
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: [ch('a', 'X'), ch('a', 'Y')] }, favorites: ['a:Y'] });
  expect(channelOrder(rows)).toEqual(['a:X', 'a:Y']);
});

test('10 000 channels build in < 50 ms', () => {
  const chs = Array.from({ length: 10000 }, (_, i) => ch('a', `C${i}`, `G${i % 40}`));
  buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: chs } }); // warm-up
  const t0 = performance.now();
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: chs }, favorites: ['a:C5'] });
  expect(performance.now() - t0).toBeLessThan(50);
  expect(rows.length).toBe(10000 + 40 + 2);
});

test("channels that didn't play move to a collapsed section at the end", () => {
  const chs = [ch('a', 'X'), ch('a', 'Dead'), ch('a', 'Y')];
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: chs }, failed: ['a:Dead'] });
  expect(rows.map((r) => r.key)).toEqual(['g:a:Sports', 'a:X', 'a:Y', 'failed']);
  expect(rows.at(-1)).toMatchObject({ type: 'section', label: "Didn't play here (1)", collapsed: true });
});

test('the failed section opens when toggled, and its rows are marked', () => {
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: [ch('a', 'X'), ch('a', 'Dead')] },
    failed: ['a:Dead'], collapsed: new Set(['failed']) });
  expect(rows.at(-1)).toMatchObject({ type: 'channel', key: 'failed:a:Dead', failed: true, depth: 1 });
});

test('search still finds failed channels, marked as failed', () => {
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: [ch('a', 'Dead')] }, failed: ['a:Dead'], query: 'dea' });
  expect(rows.map((r) => r.key)).toEqual(['g:a:Sports', 'a:Dead']);
  expect(rows[1].failed).toBe(true);
});

test('favorites keep failed channels (marked) and channelOrder skips the failed section', () => {
  const rows = buildRows({ ...base, playlists: [pl('a')], channelsByPlaylist: { a: [ch('a', 'X'), ch('a', 'Dead')] },
    failed: ['a:Dead'], favorites: ['a:Dead'], collapsed: new Set(['failed']) });
  expect(rows[1]).toMatchObject({ key: 'fav:a:Dead', failed: true });
  expect(channelOrder(rows)).toEqual(['a:X']);
});

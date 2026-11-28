import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { channelId } from '../../server/ids.js';
import { createStore } from '../../server/config-store.js';
import { parseM3U } from '../../server/m3u.js';

const dir = mkdtempSync(join(tmpdir(), 'sp-'));

test('id prefers tvg-id and is stable when URL changes', () => {
  expect(channelId('p', { tvgId: 'A.us', name: 'A', url: 'u1' })).toBe('p:A.us');
  expect(channelId('p', { tvgId: 'A.us', name: 'A', url: 'u2' })).toBe('p:A.us');
});
test('id falls back to name+url hash, 12 hex chars', () => {
  expect(channelId('p', { tvgId: null, name: 'A', url: 'u' })).toMatch(/^p:[0-9a-f]{12}$/);
  expect(channelId('p', { tvgId: null, name: 'A', url: 'u' })).toBe(channelId('p', { tvgId: null, name: 'A', url: 'u' }));
});
test('store creates defaults with 6-digit pin and persists updates', async () => {
  const f = join(dir, 'a', 'settings.json');
  const s = createStore(f);
  expect(s.get().pin).toMatch(/^\d{6}$/);
  expect(s.get()).toMatchObject({ playlists: [], favorites: [], lastChannel: null });
  await s.update(x => { x.favorites.push('p:A.us'); });
  expect(JSON.parse(readFileSync(f, 'utf8')).favorites).toEqual(['p:A.us']);
  expect(createStore(f).get().pin).toBe(s.get().pin);
});
test('corrupt file is backed up and replaced with defaults', () => {
  const f2 = join(dir, 'bad.json');
  writeFileSync(f2, '{nope');
  const s = createStore(f2);
  expect(s.get().playlists).toEqual([]);
  expect(existsSync(f2 + '.bak')).toBe(true);
});
test('parsed channels get unique ids', () => {
  const t = '#EXTINF:-1 tvg-id="A",A\nhttp://h/a\n#EXTINF:-1,B\nhttp://h/b\n';
  const ids = parseM3U(t, 'p', channelId).channels.map(c => c.id);
  expect(ids[0]).toBe('p:A');
  expect(new Set(ids).size).toBe(2);
});
test('duplicate tvg-ids within a playlist still get unique, stable ids', () => {
  const t = '#EXTINF:-1 tvg-id="A",A (720p)\nhttp://h/a1\n#EXTINF:-1 tvg-id="A",A (1080p)\nhttp://h/a2\n';
  const ids = parseM3U(t, 'p', channelId).channels.map(c => c.id);
  expect(ids[0]).toBe('p:A');
  expect(ids[1]).toMatch(/^p:A~[0-9a-f]{12}$/);
  expect(parseM3U(t, 'p', channelId).channels[1].id).toBe(ids[1]);
});

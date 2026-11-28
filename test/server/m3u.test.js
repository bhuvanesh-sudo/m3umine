import { readFileSync } from 'node:fs';
import { parseM3U } from '../../server/m3u.js';
import { cleanName } from '../../server/names.js';

test('reads header guide url (url-tvg or x-tvg-url)', () => {
  expect(parseM3U('#EXTM3U x-tvg-url="http://g/epg.xml.gz"\n', 'p').tvgUrl).toBe('http://g/epg.xml.gz');
  expect(parseM3U('#EXTM3U url-tvg="http://g/a.xml"\n', 'p').tvgUrl).toBe('http://g/a.xml');
  expect(parseM3U('#EXTM3U\n', 'p').tvgUrl).toBe(null);
});

test('parses attributes, group, logo, per-channel headers', () => {
  const t = '#EXTM3U\n#EXTINF:-1 tvg-id="ABC.us" tvg-logo="http://l/a.png" group-title="Sports",ABC Sports (1080p) [Geo-blocked]\n#EXTVLCOPT:http-referrer=https://ref.example/\n#EXTVLCOPT:http-user-agent=Mozilla/5.0 X\nhttps://s.example/live.m3u8\n';
  const [c] = parseM3U(t, 'p1').channels;
  expect(c).toMatchObject({ playlistId: 'p1', name: 'ABC Sports', tags: ['1080p', 'Geo-blocked'],
    logo: 'http://l/a.png', group: 'Sports', tvgId: 'ABC.us', url: 'https://s.example/live.m3u8',
    headers: { Referer: 'https://ref.example/', 'User-Agent': 'Mozilla/5.0 X' } });
});

test('messy input: BOM, CRLF, no #EXTM3U, comma in name, #EXTGRP, blank lines', () => {
  const chs = parseM3U(readFileSync('test/fixtures/messy.m3u', 'utf8'), 'p').channels;
  expect(chs.map(c => c.name)).toEqual(['News, Weather and More', 'Plain', 'Grouped']);
  expect(chs[2].group).toBe('Docs');
  expect(chs[1].group).toBe('Other');
  expect(chs[0].group).toBe('Other');
  expect(chs[0].tvgId).toBe(null);
  expect(chs[1].url).toBe('http://h/2.m3u8');
});

test('#EXTHTTP JSON headers are honoured', () => {
  const t = '#EXTINF:-1,X\n#EXTHTTP:{"referer":"https://r/","user-agent":"UA"}\nhttp://h/x\n';
  expect(parseM3U(t, 'p').channels[0].headers).toEqual({ Referer: 'https://r/', 'User-Agent': 'UA' });
});

test('iptv-org style sample parses with referrer', () => {
  const chs = parseM3U(readFileSync('test/fixtures/iptv-org-sample.m3u', 'utf8'), 'p').channels;
  expect(chs).toHaveLength(5);
  expect(chs[2].headers).toEqual({ Referer: 'https://www.redbull.com/' });
  expect(chs[3]).toMatchObject({ name: 'Local Cricket', tags: ['Not 24/7'], logo: null, tvgId: null });
});

test('cleanName strips trailing () and [] tags', () => {
  expect(cleanName('Foo TV (720p) [Not 24/7]')).toEqual({ name: 'Foo TV', tags: ['720p', 'Not 24/7'] });
  expect(cleanName('Bar')).toEqual({ name: 'Bar', tags: [] });
  expect(cleanName('  Baz  ')).toEqual({ name: 'Baz', tags: [] });
});

test('10 000 channels parse in under 1 s', () => {
  const t = '#EXTM3U\n' + Array.from({ length: 10000 }, (_, i) =>
    `#EXTINF:-1 tvg-id="c${i}" group-title="G${i % 40}",Channel ${i} (720p)\nhttp://h/${i}.m3u8`).join('\n');
  const t0 = performance.now(); const r = parseM3U(t, 'p');
  expect(r.channels).toHaveLength(10000); expect(performance.now() - t0).toBeLessThan(1000);
});

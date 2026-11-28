import { readFileSync } from 'node:fs';
import { rewriteM3U8 } from '../../server/hls-rewrite.js';
import { sniffType } from '../../server/sniff.js';

const P = u => `/api/stream?u=${encodeURIComponent(u)}&k=K`;
const enc = s => new TextEncoder().encode(s);

test('relative, absolute and attribute URIs are proxied against the final base', () => {
  const src = '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin",IV=0x1\n#EXT-X-MAP:URI="/init.mp4"\n#EXTINF:6,\nseg1.ts?t=9\n#EXTINF:6,\nhttps://cdn2.example/seg2.ts\n';
  const { text, hosts } = rewriteM3U8(src, 'https://final.example/live/index.m3u8', P);
  expect(text).toContain(`URI="${P('https://final.example/live/key.bin')}",IV=0x1`);
  expect(text).toContain(`URI="${P('https://final.example/init.mp4')}"`);
  expect(text).toContain(P('https://final.example/live/seg1.ts?t=9'));
  expect(text).toContain(P('https://cdn2.example/seg2.ts'));
  expect(hosts.sort()).toEqual(['cdn2.example', 'final.example']);
});
test('master playlist variant and EXT-X-MEDIA URIs are proxied', () => {
  const { text } = rewriteM3U8(readFileSync('test/fixtures/master.m3u8', 'utf8'), 'http://a.example/m/master.m3u8', P);
  const uriLines = text.split('\n').filter(l => l && !l.startsWith('#'));
  expect(uriLines).toHaveLength(2);
  expect(uriLines.every(l => l.startsWith('/api/stream?'))).toBe(true);
  expect(text).toContain(`URI="${P('http://a.example/m/audio/en.m3u8')}"`);
  expect(text).toContain(`URI="${P('http://a.example/m/iframes.m3u8')}"`);
  expect(text).toContain(P('https://other.example/720p/index.m3u8?token=abc'));
});
test('skd:// and data: URIs untouched', () => {
  expect(rewriteM3U8('#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://x"\n', 'https://a/', P).text).toContain('URI="skd://x"');
  expect(rewriteM3U8('#EXT-X-KEY:METHOD=AES-128,URI="data:text/plain;base64,AA=="\n', 'https://a/', P).text).toContain('URI="data:text/plain;base64,AA=="');
});
test('CRLF playlists are handled', () => {
  const { text } = rewriteM3U8('#EXTM3U\r\n#EXTINF:6,\r\na.ts\r\n', 'http://h/x/i.m3u8', P);
  expect(text).toContain(P('http://h/x/a.ts'));
});
test('sniff', () => {
  expect(sniffType(null, enc('#EXTM3U\n'), 'http://h/x')).toBe('hls');
  expect(sniffType(null, enc('﻿  #EXTM3U\n'), 'http://h/x')).toBe('hls');
  expect(sniffType('application/vnd.apple.mpegurl', new Uint8Array(0), 'http://h/x')).toBe('hls');
  const ts = new Uint8Array(376); ts[0] = 0x47; ts[188] = 0x47;
  expect(sniffType('application/octet-stream', ts, 'http://h/1234')).toBe('ts');
  expect(sniffType(null, enc('\0\0\0\x18ftypisom'), 'http://h/v')).toBe('mp4');
  expect(sniffType('video/mp4', new Uint8Array(4), 'http://h/v')).toBe('mp4');
  expect(sniffType(null, new Uint8Array(4), 'http://h/a.m3u8')).toBe('hls');
  expect(sniffType(null, new Uint8Array(4), 'http://h/a.ts?x=1')).toBe('ts');
  expect(sniffType(null, new Uint8Array(4), 'http://h/a')).toBe('unknown');
});

test('sniff tells an IPTV channel list apart from an HLS media playlist', () => {
  expect(sniffType(null, enc('#EXTM3U\n#EXTINF:-1 tvg-id="a",A\nhttp://h/a\n'), 'http://h/get.php')).toBe('playlist');
  expect(sniffType(null, enc('#EXTM3U\n#EXTINF:6,\na.ts\n'), 'http://h/x')).toBe('hls');
  expect(sniffType(null, enc('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:-1,\na.ts\n'), 'http://h/x')).toBe('hls');
});

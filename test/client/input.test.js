import { classifyInput } from '../../src/input.js';

test('classify', () => {
  expect(classifyInput('<iframe src="https://e.example/p" width="100%"></iframe>')).toEqual({ kind: 'embed', src: 'https://e.example/p' });
  expect(classifyInput(" <iframe width='100%' src='https://e.example/q'></iframe>")).toEqual({ kind: 'embed', src: 'https://e.example/q' });
  expect(classifyInput(' https://iptv-org.github.io/iptv/categories/sports.m3u ')).toEqual({ kind: 'playlist', url: 'https://iptv-org.github.io/iptv/categories/sports.m3u' });
  expect(classifyInput('http://h/get.m3u?type=m3u_plus')).toEqual({ kind: 'playlist', url: 'http://h/get.m3u?type=m3u_plus' });
  expect(classifyInput('http://h/live/index.m3u8')).toEqual({ kind: 'stream', url: 'http://h/live/index.m3u8' });
  expect(classifyInput('http://h/user/pass/1234')).toEqual({ kind: 'stream', url: 'http://h/user/pass/1234' });
  expect(classifyInput('hello')).toEqual({ kind: 'invalid' });
  expect(classifyInput('ftp://h/x.m3u')).toEqual({ kind: 'invalid' });
  expect(classifyInput('<iframe></iframe>')).toEqual({ kind: 'invalid' });
});

test('provider (Xtream-style) playlist links are playlists', () => {
  const u = 'http://prov.example:8080/get.php?username=u&password=p&type=m3u_plus&output=ts';
  expect(classifyInput(u)).toEqual({ kind: 'playlist', url: u });
  expect(classifyInput('http://h/playlist?type=m3u')).toEqual({ kind: 'playlist', url: 'http://h/playlist?type=m3u' });
});

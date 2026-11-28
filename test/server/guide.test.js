import { readFileSync, createReadStream } from 'node:fs';
import { createGuide, parseXMLTV, parseXmltvTime } from '../../server/guide.js';

const NOW = Date.UTC(2026, 10, 29, 20, 0);
const fixtureResponse = (name) => new Response(readFileSync(`test/fixtures/${name}`));

test('now/next by tvg-id from gz', async () => {
  const g = createGuide({ fetchUpstream: async () => fixtureResponse('xmltv.xml.gz') });
  const r = await g.nowNext({ id: 'p', guideUrl: 'http://g/e.xml.gz' }, [{ id: 'p:abc.us', tvgId: 'ABC.us', name: 'ABC' }], NOW);
  expect(r['p:abc.us'].now.title).toBe('Evening Match');
  expect(r['p:abc.us'].next.title).toBe('Highlights');
});

test('tvg-id match is case-insensitive', async () => {
  const g = createGuide({ fetchUpstream: async () => fixtureResponse('xmltv.xml') });
  const r = await g.nowNext({ id: 'p', guideUrl: 'http://g/e.xml' }, [{ id: 'p:x', tvgId: 'abc.US', name: 'whatever' }], NOW);
  expect(r['p:x'].now.title).toBe('Evening Match');
});

test('falls back to display-name match', async () => {
  const g = createGuide({ fetchUpstream: async () => fixtureResponse('xmltv.xml') });
  const r = await g.nowNext({ id: 'p', guideUrl: 'http://g/e.xml' }, [{ id: 'p:s1', tvgId: null, name: 'Sport One HD' }], NOW);
  expect(r['p:s1'].now.title).toBe('Late Cricket');
  expect(r['p:s1'].next.title).toBe('Cricket Recap');
});

test('unmatched channels are absent', async () => {
  const g = createGuide({ fetchUpstream: async () => fixtureResponse('xmltv.xml') });
  const r = await g.nowNext({ id: 'p', guideUrl: 'http://g/e.xml' }, [{ id: 'p:n', tvgId: 'Nope', name: 'Nope' }], NOW);
  expect(r).toEqual({});
});

test('timezone offsets parsed', () => {
  expect(parseXmltvTime('20261129203000 +0530')).toBe(Date.UTC(2026, 10, 29, 15, 0));
  expect(parseXmltvTime('20261129203000')).toBe(Date.UTC(2026, 10, 29, 20, 30));
});

test('parseXMLTV keeps only the next 24 h window', async () => {
  const map = await parseXMLTV(createReadStream('test/fixtures/xmltv.xml'), NOW);
  expect(map.get('ABC.us').programmes.map(p => p.title)).toEqual(['Evening Match', 'Highlights']);
  expect(map.get('sport1').names).toEqual(['Sport One HD']);
});

test('broken guide returns {} not an error', async () => {
  const g = createGuide({ fetchUpstream: async () => new Response('<tv><programme') });
  expect(await g.nowNext({ id: 'p', guideUrl: 'http://g/x' }, [{ id: 'p:a', tvgId: 'A', name: 'A' }], NOW)).toEqual({});
});

test('failing fetch returns {}', async () => {
  const g = createGuide({ fetchUpstream: async () => { throw new Error('down'); } });
  expect(await g.nowNext({ id: 'p', guideUrl: 'http://g/x' }, [], NOW)).toEqual({});
});

test('playlist without guide url → {}', async () => {
  const g = createGuide({ fetchUpstream: async () => { throw new Error('should not fetch'); } });
  expect(await g.nowNext({ id: 'p', guideUrl: null }, [], NOW)).toEqual({});
});

test('guide is cached per url', async () => {
  let calls = 0;
  const g = createGuide({ fetchUpstream: async () => { calls++; return fixtureResponse('xmltv.xml'); } });
  const pl = { id: 'p', guideUrl: 'http://g/e.xml' };
  await g.nowNext(pl, [], NOW); await g.nowNext(pl, [], NOW);
  expect(calls).toBe(1);
});

test('non-Latin names never collapse onto each other', async () => {
  const xml = `<tv><channel id="ar"><display-name>قناة</display-name></channel><channel id="ru"><display-name>Канал Россия</display-name></channel>
<programme start="20261129190000 +0000" stop="20261129210000 +0000" channel="ar"><title>Arabic Show</title></programme>
<programme start="20261129190000 +0000" stop="20261129210000 +0000" channel="ru"><title>Russian Show</title></programme></tv>`;
  const g = createGuide({ fetchUpstream: async () => new Response(xml) });
  const r = await g.nowNext({ id: 'p', guideUrl: 'http://g/u' }, [
    { id: 'p:ru', tvgId: null, name: 'Канал Россия' },
    { id: 'p:jp', tvgId: null, name: '日本テレビ' },
    { id: 'p:sym', tvgId: null, name: '★★' },
  ], NOW);
  expect(r['p:ru'].now.title).toBe('Russian Show');
  expect(r['p:jp']).toBeUndefined();
  expect(r['p:sym']).toBeUndefined();
});

import { languageLabels } from '../../src/player/language-menu.js';

test('labels come from the language code, not generic stream names', () => {
  expect(languageLabels([{ index: 0, lang: 'en', name: 'audio_1' }, { index: 1, lang: 'hi', name: 'audio_2' }])).toEqual(['English', 'Hindi']);
});
test('two tracks in one language keep their own names to tell them apart', () => {
  expect(languageLabels([{ index: 0, lang: 'en', name: 'Main' }, { index: 1, lang: 'en', name: 'Commentary' }])).toEqual(['English · Main', 'English · Commentary']);
});
test('no language code falls back to the stream name', () => {
  expect(languageLabels([{ index: 0, lang: '', name: 'Stadium' }, { index: 1, lang: 'xx-invalid-@', name: 'Other' }])).toEqual(['Stadium', 'Other']);
});

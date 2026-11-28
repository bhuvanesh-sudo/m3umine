// @vitest-environment jsdom
import { pickTrack, applyCaptions } from '../../src/player/captions.js';

const track = (kind, label = 'English') => ({ kind, label, language: 'en', mode: 'showing' });
const fakeVideo = (tracks) => ({ textTracks: Object.assign([...tracks], { addEventListener() {} }) });

test('prefers a real subtitle track over embedded captions', () => {
  const subs = track('subtitles'); const cc = track('captions');
  expect(pickTrack([cc, subs])).toBe(subs);
  expect(pickTrack([cc])).toBe(cc);
  expect(pickTrack([track('metadata')])).toBe(null);
  expect(pickTrack([])).toBe(null);
});

test('captions on: exactly one track is shown (no duplicates)', () => {
  const subs = track('subtitles'); const cc = track('captions');
  applyCaptions(fakeVideo([subs, cc]), true);
  expect(subs.mode).toBe('showing');
  expect(cc.mode).toBe('disabled');
});

test('captions off: nothing is shown', () => {
  const subs = track('subtitles'); const cc = track('captions');
  applyCaptions(fakeVideo([subs, cc]), false);
  expect([subs.mode, cc.mode]).toEqual(['disabled', 'disabled']);
});

test('metadata tracks are left alone', () => {
  const meta = { kind: 'metadata', mode: 'hidden' };
  applyCaptions(fakeVideo([meta, track('captions')]), false);
  expect(meta.mode).toBe('hidden');
});

test('a preferred language wins, subtitles before captions', () => {
  const en = { kind: 'subtitles', language: 'en', mode: 'disabled' };
  const hi = { kind: 'subtitles', language: 'hi', mode: 'disabled' };
  const ccHi = { kind: 'captions', language: 'hi', mode: 'disabled' };
  expect(pickTrack([en, ccHi, hi], 'hi')).toBe(hi);
  expect(pickTrack([en, ccHi], 'hi')).toBe(ccHi);
  expect(pickTrack([en], 'fr')).toBe(en);
  applyCaptions(fakeVideo([en, hi]), true, 'hi');
  expect([en.mode, hi.mode]).toEqual(['disabled', 'showing']);
});

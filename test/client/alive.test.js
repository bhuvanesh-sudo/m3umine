import { keepAlive } from '../../src/alive.js';

test('each player window holds a live connection to the helper', () => {
  const opened = [];
  class FakeES { constructor(url) { opened.push(url); } }
  keepAlive(FakeES);
  expect(opened).toEqual(['/api/alive']);
});

test('no EventSource support is harmless', () => {
  expect(keepAlive(undefined)).toBe(null);
});

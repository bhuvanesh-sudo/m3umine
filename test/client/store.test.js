// @vitest-environment jsdom
import { createStore } from '../../src/store.js';
import { animate } from '../../src/motion.js';

test('store notifies only listeners of changed keys', () => {
  const s = createStore({ a: 1, b: 2 });
  const seen = [];
  s.on('a', (v) => seen.push(['a', v])); s.on('b', (v) => seen.push(['b', v]));
  s.set({ a: 5 }); s.set({ b: 2 });
  expect(seen).toEqual([['a', 5]]);
  expect(s.get()).toEqual({ a: 5, b: 2 });
});

test('animate without WAAPI applies the final frame and resolves', async () => {
  const el = document.createElement('div');
  const a = animate(el, [{ opacity: 0 }, { opacity: 1, transform: 'translateX(0px)' }], { duration: 200 });
  await a.finished;
  expect(el.style.opacity).toBe('1');
});

test('animate under reduced motion strips movement and caps duration', () => {
  window.matchMedia = () => ({ matches: true });
  const el = document.createElement('div'); let got;
  el.animate = (k, o) => { got = { k, o }; return { finished: Promise.resolve(), cancel() {} }; };
  animate(el, [{ opacity: 0, transform: 'translateX(-100%)' }, { opacity: 1, transform: 'none' }], { duration: 300 });
  expect(got.k).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  expect(got.o.duration).toBeLessThanOrEqual(150);
  delete window.matchMedia;
});

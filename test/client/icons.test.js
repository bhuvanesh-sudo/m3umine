// @vitest-environment jsdom
import { icon, morph, ICON_NAMES, PATHS } from '../../src/icons/icons.js';

test('every icon uses the shared grid and stroke', () => {
  expect(ICON_NAMES.length).toBeGreaterThanOrEqual(13);
  for (const n of ICON_NAMES) {
    const s = icon(n);
    expect(s.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(s.getAttribute('stroke-width')).toBe('1.5');
    expect(s.getAttribute('stroke-linecap')).toBe('round');
    expect(s.getAttribute('stroke-linejoin')).toBe('round');
    expect(s.getAttribute('fill')).toBe('none');
    expect(s.getAttribute('aria-hidden')).toBe('true');
    expect(s.querySelectorAll('path,circle,rect,line').length).toBeGreaterThan(0);
  }
});

test('play-pause states share path command structure (morphable)', () => {
  const cmds = d => d.replace(/[^A-Za-z]/g, '');
  expect(cmds(PATHS['play-pause'].play)).toBe(cmds(PATHS['play-pause'].pause));
});

test('morph sets state and swaps the play-pause path', () => {
  const s = icon('play-pause', { state: 'play' });
  expect(s.dataset.state).toBe('play');
  morph(s, 'pause');
  expect(s.dataset.state).toBe('pause');
  expect(s.querySelector('path').getAttribute('d')).toBe(PATHS['play-pause'].pause);
});

test('unknown icon throws', () => { expect(() => icon('nope')).toThrow(); });

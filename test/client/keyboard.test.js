// @vitest-environment jsdom
import { keyToAction } from '../../src/keyboard.js';

const closed = { drawerOpen: false, panelOpen: false };
const open = { drawerOpen: true, panelOpen: false };

test('arrow keys change channel when drawer closed, move focus when open', () => {
  expect(keyToAction({ key: 'ArrowDown' }, closed)).toBe('nextChannel');
  expect(keyToAction({ key: 'ArrowUp' }, closed)).toBe('prevChannel');
  expect(keyToAction({ key: 'ArrowDown' }, open)).toBe('drawerDown');
  expect(keyToAction({ key: 'ArrowUp' }, open)).toBe('drawerUp');
  expect(keyToAction({ key: 'Enter' }, open)).toBe('drawerActivate');
  expect(keyToAction({ key: 'Enter' }, closed)).toBe(null);
});

test('single keys', () => {
  expect(keyToAction({ key: ' ' }, closed)).toBe('togglePlay');
  expect(keyToAction({ key: 'c' }, closed)).toBe('toggleDrawer');
  expect(keyToAction({ key: 'C' }, closed)).toBe('toggleDrawer');
  expect(keyToAction({ key: 'f' }, closed)).toBe('fullscreen');
  expect(keyToAction({ key: 'm' }, closed)).toBe('mute');
  expect(keyToAction({ key: 'ArrowRight' }, closed)).toBe('volUp');
  expect(keyToAction({ key: 'ArrowLeft' }, closed)).toBe('volDown');
  expect(keyToAction({ key: '/' }, closed)).toBe('focusSearch');
  expect(keyToAction({ key: 'Escape' }, closed)).toBe('escape');
  expect(keyToAction({ key: 's' }, closed)).toBe('favorite');
  expect(keyToAction({ key: 'x' }, closed)).toBe(null);
});

test('modifier combos are left to the browser', () => {
  expect(keyToAction({ key: 'f', ctrlKey: true }, closed)).toBe(null);
  expect(keyToAction({ key: 'c', metaKey: true }, closed)).toBe(null);
});

test('typing in search is not hijacked', () => {
  const input = document.createElement('input');
  expect(keyToAction({ key: 'f', target: input }, open)).toBeNull();
  expect(keyToAction({ key: ' ', target: input }, open)).toBeNull();
  expect(keyToAction({ key: 'Escape', target: input }, open)).toBe('escape');
  expect(keyToAction({ key: 'ArrowDown', target: input }, open)).toBe('drawerDown');
  expect(keyToAction({ key: 'Enter', target: input }, open)).toBe('drawerActivate');
});

test('while a settings panel is open only Escape is handled', () => {
  const p = { drawerOpen: false, panelOpen: true };
  expect(keyToAction({ key: 'f' }, p)).toBe(null);
  expect(keyToAction({ key: 'Escape' }, p)).toBe('escape');
});

test('buttons keep Space/Enter for themselves', () => {
  const b = document.createElement('button');
  expect(keyToAction({ key: ' ', target: b }, closed)).toBe(null);
  expect(keyToAction({ key: 'f', target: b }, closed)).toBe('fullscreen');
});

test('after using the volume slider, letter shortcuts still work; arrows stay with the slider', () => {
  const slider = document.createElement('input'); slider.type = 'range';
  expect(keyToAction({ key: 'c', target: slider }, closed)).toBe('toggleDrawer');
  expect(keyToAction({ key: 'f', target: slider }, closed)).toBe('fullscreen');
  expect(keyToAction({ key: ' ', target: slider }, closed)).toBe('togglePlay');
  expect(keyToAction({ key: 'ArrowLeft', target: slider }, closed)).toBe(null);
  expect(keyToAction({ key: 'ArrowUp', target: slider }, closed)).toBe(null);
});

test('text fields still keep their keys', () => {
  for (const type of ['text', 'search', 'url']) {
    const input = document.createElement('input'); input.type = type;
    expect(keyToAction({ key: 'c', target: input }, closed)).toBe(null);
  }
  expect(keyToAction({ key: 'c', target: document.createElement('textarea') }, closed)).toBe(null);
});

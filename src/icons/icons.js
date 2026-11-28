// Hand-drawn icon set: 24×24 grid, 1.5 stroke, round caps and joins, no fills (except "on" states).
const NS = 'http://www.w3.org/2000/svg';

export const PATHS = {
  'play-pause': {
    // Both states: two closed quads (M L L L Z ×2) so the path can morph smoothly.
    play: 'M7.5 5.2 L12.75 8.6 L12.75 15.4 L7.5 18.8 Z M12.75 8.6 L18 12 L18 12 L12.75 15.4 Z',
    pause: 'M7 5.5 L10 5.5 L10 18.5 L7 18.5 Z M14 5.5 L17 5.5 L17 18.5 L14 18.5 Z',
  },
};

const SHAPES = {
  'play-pause': () => [['path', { d: PATHS['play-pause'].play, class: 'pp' }]],
  volume: () => [
    ['path', { d: 'M4 9.5 H7 L11.5 5.5 V18.5 L7 14.5 H4 Z' }],
    ['path', { class: 'wave w1', d: 'M14.5 9.5 C15.6 10.9 15.6 13.1 14.5 14.5' }],
    ['path', { class: 'wave w2', d: 'M17 7 C19.4 9.8 19.4 14.2 17 17' }],
    ['path', { class: 'mute', d: 'M15 9.5 L20 14.5 M20 9.5 L15 14.5' }],
  ],
  live: () => [
    ['circle', { cx: 12, cy: 12, r: 2.2, class: 'dot' }],
    ['path', { class: 'ring', d: 'M8.1 8.1 A5.5 5.5 0 0 0 8.1 15.9 M15.9 8.1 A5.5 5.5 0 0 1 15.9 15.9' }],
  ],
  channels: () => [
    ['path', { d: 'M9 7 H20 M9 12 H20 M9 17 H20' }],
    ['circle', { cx: 5, cy: 7, r: 0.6 }], ['circle', { cx: 5, cy: 12, r: 0.6 }], ['circle', { cx: 5, cy: 17, r: 0.6 }],
  ],
  fullscreen: () => [
    ['path', { class: 'corner tl', d: 'M4 9 V4 H9' }],
    ['path', { class: 'corner tr', d: 'M15 4 H20 V9' }],
    ['path', { class: 'corner br', d: 'M20 15 V20 H15' }],
    ['path', { class: 'corner bl', d: 'M9 20 H4 V15' }],
  ],
  pip: () => [
    ['rect', { x: 3, y: 5, width: 18, height: 14, rx: 2 }],
    ['rect', { x: 12, y: 11.5, width: 6, height: 4.5, rx: 1, class: 'inner' }],
  ],
  settings: () => [
    ['path', { d: 'M4 7 H11 M15 7 H20 M4 17 H8 M12 17 H20' }],
    ['circle', { cx: 13, cy: 7, r: 2 }],
    ['circle', { cx: 10, cy: 17, r: 2 }],
  ],
  search: () => [['circle', { cx: 10.5, cy: 10.5, r: 6 }], ['path', { d: 'M15 15 L20 20' }]],
  star: () => [['path', { class: 'star', d: 'M12 4 L14.35 8.9 L19.6 9.5 L15.7 13.1 L16.75 18.4 L12 15.75 L7.25 18.4 L8.3 13.1 L4.4 9.5 L9.65 8.9 Z' }]],
  retry: () => [['path', { d: 'M19 12 A7 7 0 1 1 16.95 7.05' }], ['path', { d: 'M17.5 3.5 V7.5 H13.5' }]],
  close: () => [['path', { d: 'M6 6 L18 18 M18 6 L6 18' }]],
  language: () => [
    ['circle', { cx: 12, cy: 12, r: 8.5 }],
    ['path', { d: 'M3.5 12 H20.5 M12 3.5 C9.4 6.2 9.4 17.8 12 20.5 M12 3.5 C14.6 6.2 14.6 17.8 12 20.5' }],
  ],
  captions: () => [
    ['rect', { x: 3, y: 5, width: 18, height: 14, rx: 2.5 }],
    ['path', { d: 'M10.5 10.2 A2.3 2.3 0 1 0 10.5 13.8 M16.5 10.2 A2.3 2.3 0 1 0 16.5 13.8' }],
  ],
  chevron: () => [['path', { class: 'chev', d: 'M8 10 L12 14 L16 10' }]],
  next: () => [['path', { d: 'M6 6 L14 12 L6 18 Z' }], ['path', { d: 'M18 6 V18' }]],
};

export const ICON_NAMES = Object.keys(SHAPES);

const DEFAULT_STATE = { 'play-pause': 'play', volume: '2', fullscreen: 'enter', star: 'off' };

/** Create an icon. Decorative by default (the button carries the label). */
export function icon(name, { state } = {}) {
  const make = SHAPES[name];
  if (!make) throw new Error(`Unknown icon: ${name}`);
  const svg = document.createElementNS(NS, 'svg');
  const attrs = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: `icon icon-${name}` };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const [tag, a] of make()) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(a)) el.setAttribute(k, String(v));
    svg.appendChild(el);
  }
  const s = state ?? DEFAULT_STATE[name];
  if (s) morph(svg, s, { instant: true });
  return svg;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Move an icon to a new state. Play/pause morphs its path; others animate through CSS on [data-state]. */
export function morph(svg, state, { instant = false } = {}) {
  const prev = svg.dataset.state;
  svg.dataset.state = state;
  const paths = PATHS[svg.classList.contains('icon-play-pause') ? 'play-pause' : ''];
  if (!paths) return;
  const el = svg.querySelector('path');
  const to = paths[state];
  if (!to) return;
  if (!instant && prev && prev !== state && el.animate && !reduced()) {
    el.animate([{ d: `path("${paths[prev]}")` }, { d: `path("${to}")` }], { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }
  el.setAttribute('d', to);
}

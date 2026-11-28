export const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const done = { finished: Promise.resolve(), cancel() {}, onfinish: null };

/** Web Animations wrapper. Under reduced motion only opacity animates, for at most 150 ms. */
export function animate(el, keyframes, { duration = 250, easing = EASE, delay = 0, fill = 'both' } = {}) {
  let frames = keyframes; let dur = duration; let del = delay;
  if (prefersReducedMotion()) {
    frames = keyframes.map((f) => ('opacity' in f ? { opacity: f.opacity } : {}));
    if (frames.every((f) => !('opacity' in f))) frames = [];
    dur = Math.min(duration, 150); del = 0;
  }
  if (!el || typeof el.animate !== 'function' || frames.length === 0) {
    const last = keyframes[keyframes.length - 1] || {};
    if (el) for (const [k, v] of Object.entries(last)) if (!prefersReducedMotion() || k === 'opacity') el.style[k] = v;
    return done;
  }
  return el.animate(frames, { duration: dur, easing, delay: del, fill });
}

import { icon } from '../icons/icons.js';

/** Calm, in-style error panel. */
export function createErrorPanel({ onRetry, onNext, title = "This channel isn't responding", body = 'It may be offline or not available where you are.' }) {
  const el = document.createElement('div');
  el.className = 'error-panel';
  el.setAttribute('role', 'alert');
  const h = document.createElement('p'); h.className = 'error-title'; h.textContent = title;
  const b = document.createElement('p'); b.className = 'error-body muted'; b.textContent = body;
  const row = document.createElement('div'); row.className = 'error-actions';
  const retry = document.createElement('button'); retry.className = 'btn';
  retry.append(icon('retry'), Object.assign(document.createElement('span'), { textContent: 'Retry' }));
  const next = document.createElement('button'); next.className = 'btn primary';
  next.append(Object.assign(document.createElement('span'), { textContent: 'Next channel' }), icon('next'));
  retry.addEventListener('click', onRetry); next.addEventListener('click', onNext);
  row.append(retry, next);
  el.append(h, b, row);
  return el;
}

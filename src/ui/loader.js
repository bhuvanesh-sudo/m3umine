/** Thin-line loader: a ring with a travelling arc, plus an optional caption. */
export function createLoader(text = '') {
  const el = document.createElement('div');
  el.className = 'loader';
  el.setAttribute('role', 'status');
  el.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true" class="loader-ring">
      <circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.18"/>
      <circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
        stroke-dasharray="28 85.1" class="loader-arc"/></svg>
    <p class="loader-text"></p>`;
  el.querySelector('.loader-text').textContent = text;
  el.setText = (t) => { el.querySelector('.loader-text').textContent = t; };
  return el;
}

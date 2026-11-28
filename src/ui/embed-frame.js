/** Show (src) or remove (null) the iframe fallback. Our bottom bar can't control an iframe, so it hides. */
export function mountEmbed(src) {
  const host = document.getElementById('embed');
  const controls = document.getElementById('controls');
  host.innerHTML = '';
  if (!src) { host.hidden = true; controls?.classList.remove('is-hidden'); return null; }
  const f = document.createElement('iframe');
  f.src = src;
  f.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; encrypted-media');
  f.setAttribute('allowfullscreen', '');
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.title = 'Embedded player';
  host.append(f); host.hidden = false;
  controls?.classList.add('is-hidden');
  return f;
}

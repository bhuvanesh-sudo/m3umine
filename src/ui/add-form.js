import { classifyInput } from '../input.js';

const INVALID = "That doesn't look like a link or embed code.";
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const nameFromFile = (f) => f.name.replace(/\.(m3u8?|txt)$/i, '') || 'Playlist';
const hostName = (u) => { try { return new URL(u).hostname; } catch { return 'Playlist'; } };

/**
 * One field that takes a playlist link, a stream link or iframe embed code, plus file upload
 * and an optional guide link. handlers: onPlaylistsChanged(), onStream(src, url), onEmbed(src); onDone(kind).
 */
export function createAddForm({ api, onPlaylistsChanged, onStream, onEmbed, onDone = () => {} }) {
  const form = el('form', { className: 'add-form', noValidate: true });
  const field = el('textarea', { className: 'field field-area', rows: 1, placeholder: 'https://example.com/playlist.m3u', spellcheck: false });
  field.setAttribute('aria-label', 'Playlist link, stream link or embed code');
  const hint = el('p', { className: 'hint muted', textContent: 'Playlist link, stream link or embed code' });
  const guide = el('input', { className: 'field', name: 'guide', type: 'url', placeholder: 'https://example.com/guide.xml.gz' });
  guide.setAttribute('aria-label', 'Program guide link');
  const guideBox = el('details', { className: 'guide-box' }, el('summary', { textContent: 'Program guide (optional)' }), guide);
  const file = el('input', { type: 'file', accept: '.m3u,.m3u8,audio/x-mpegurl,application/x-mpegurl,text/plain', hidden: true });
  const upload = el('button', { type: 'button', className: 'link-btn', textContent: 'or upload a file' });
  const error = el('p', { className: 'form-error', hidden: true });
  const add = el('button', { type: 'submit', className: 'btn primary', textContent: 'Add' });
  const row = el('div', { className: 'form-row' }, upload, add);
  form.append(field, hint, guideBox, error, row, file);

  const showError = (msg) => { error.textContent = msg; error.hidden = false; };
  const clearError = () => { error.hidden = true; error.textContent = ''; };
  const busy = (on) => { add.disabled = on; add.textContent = on ? 'Adding…' : 'Add'; };

  field.addEventListener('input', () => {
    clearError();
    field.style.height = 'auto'; field.style.height = `${Math.min(field.scrollHeight, 140)}px`;
  });
  field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit?.() ?? submit(); } });
  upload.addEventListener('click', () => file.click());

  file.addEventListener('change', async () => {
    const f = file.files?.[0]; if (!f) return;
    busy(true);
    try {
      await api.addPlaylist({ name: nameFromFile(f), text: await f.text() });
      await onPlaylistsChanged();
      onDone('playlist');
    } catch (e) { showError(e.message || 'Couldn’t add that file.'); }
    finally { busy(false); file.value = ''; }
  });

  async function submit(e) {
    e?.preventDefault?.();
    const input = classifyInput(field.value);
    if (input.kind === 'invalid') return showError(INVALID);
    busy(true);
    try {
      let kind = input.kind;
      const addList = async (url) => {
        await api.addPlaylist({ name: hostName(url), url, guideUrl: guide.value.trim() || null });
        await onPlaylistsChanged();
      };
      if (kind === 'playlist') await addList(input.url);
      else if (kind === 'stream') {
        const src = await api.oneoff(input.url);
        // The helper looked inside: it's a channel list, not a stream.
        if (src.type === 'playlist') { kind = 'playlist'; await addList(input.url); } else onStream(src, input.url);
      } else onEmbed(input.src);
      field.value = ''; guide.value = '';
      onDone(kind);
    } catch (err) { showError(err.message || 'Something went wrong.'); }
    finally { busy(false); }
  }
  form.addEventListener('submit', submit);
  add.addEventListener('click', (e) => { if (!form.isConnected || !form.requestSubmit) submit(e); });

  return { el: form, focus: () => field.focus() };
}

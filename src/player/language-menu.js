import { sameLang } from './captions.js';

const names = typeof Intl !== 'undefined' && Intl.DisplayNames ? new Intl.DisplayNames(['en'], { type: 'language' }) : null;
const langName = (code) => {
  if (!code) return null;
  try { const n = names?.of(code); return n && n !== code ? n : null; } catch { return null; }
};

/** Labels for a track list: "hi" → "Hindi"; same language twice → "English · Commentary". */
export function languageLabels(tracks) {
  const base = tracks.map((t) => langName(t.lang));
  return tracks.map((t, i) => {
    if (!base[i]) return t.name || t.lang || `Track ${i + 1}`;
    const dup = base.filter((b) => b === base[i]).length > 1;
    return dup && t.name ? `${base[i]} · ${t.name}` : base[i];
  });
}

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

/**
 * Language popover for the control bar. Shows only when the stream offers more than one
 * audio or subtitle language. Remembers choices per device and re-applies them on new channels.
 * captions: { isOn(), set(on, lang) } — owned by the control bar.
 */
export function createLanguageMenu({ engine, button, captions }) {
  const menu = document.createElement('div');
  menu.className = 'lang-menu'; menu.hidden = true; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Language');
  const audioSec = document.createElement('div'); audioSec.className = 'lang-sec lang-audio';
  const subsSec = document.createElement('div'); subsSec.className = 'lang-sec lang-subs';
  menu.append(audioSec, subsSec);

  const option = (label, selected, onPick) => {
    const b = document.createElement('button');
    b.className = 'lang-opt'; b.textContent = label; b.setAttribute('aria-pressed', String(selected));
    b.classList.toggle('is-on', selected);
    b.addEventListener('click', () => { onPick(); render(); });
    return b;
  };
  const heading = (t) => Object.assign(document.createElement('p'), { className: 'lang-head', textContent: t });

  function render() {
    const audio = engine.audioTracks(); const subs = engine.subtitleTracks();
    audioSec.innerHTML = ''; subsSec.innerHTML = '';
    audioSec.hidden = audio.length < 2; subsSec.hidden = subs.length < 2;
    if (audio.length > 1) {
      audioSec.append(heading('Audio'));
      const cur = engine.currentAudio(); const labels = languageLabels(audio);
      for (const [i, t] of audio.entries()) audioSec.append(option(labels[i], t.index === cur, () => { engine.setAudio(t.index); if (t.lang) write('sp.audioLang', t.lang); }));
    }
    if (subs.length > 1) {
      subsSec.append(heading('Subtitles'));
      const subLang = read('sp.subLang');
      subsSec.append(option('Off', !captions.isOn(), () => captions.set(false)));
      const labels = languageLabels(subs);
      for (const [i, t] of subs.entries()) {
        subsSec.append(option(labels[i], captions.isOn() && sameLang(t.lang, subLang), () => {
          engine.setSubtitle(t.index);
          if (t.lang) write('sp.subLang', t.lang);
          captions.set(true, t.lang || null);
        }));
      }
    }
  }

  function onTracks() {
    const audio = engine.audioTracks(); const subs = engine.subtitleTracks();
    button.hidden = audio.length < 2 && subs.length < 2;
    if (button.hidden) menu.hidden = true;
    const audioLang = read('sp.audioLang');
    const want = audioLang && audio.find((t) => sameLang(t.lang, audioLang));
    if (want && want.index !== engine.currentAudio()) engine.setAudio(want.index);
    const subLang = read('sp.subLang');
    const wantSub = subLang && subs.find((t) => sameLang(t.lang, subLang));
    if (wantSub) engine.setSubtitle(wantSub.index);
    if (!menu.hidden) render();
  }

  button.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    button.setAttribute('aria-expanded', String(!menu.hidden));
    if (!menu.hidden) render();
  });
  engine.on('tracks', onTracks);

  return { el: menu, isOpen: () => !menu.hidden, close() { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); } };
}

const TEXT_KINDS = new Set(['subtitles', 'captions']);

/** One track to show: a real subtitle track beats captions embedded in the video. */
export function pickTrack(tracks, lang = null) {
  const list = [...tracks].filter((t) => TEXT_KINDS.has(t.kind));
  const inLang = lang ? list.filter((t) => sameLang(t.language, lang)) : [];
  return inLang.find((t) => t.kind === 'subtitles') || inLang[0]
    || list.find((t) => t.kind === 'subtitles') || list[0] || null;
}

const base = (l) => String(l || '').toLowerCase().split(/[-_]/)[0];
export const sameLang = (a, b) => !!a && !!b && base(a) === base(b);

/**
 * Show at most one text track. Streams often carry the same captions twice (a subtitle
 * track and captions embedded in the video); showing both repeats every line.
 */
export function applyCaptions(video, enabled, lang = null) {
  const chosen = enabled ? pickTrack(video.textTracks, lang) : null;
  for (const t of video.textTracks) {
    if (!TEXT_KINDS.has(t.kind)) continue;
    const mode = t === chosen ? 'showing' : 'disabled';
    if (t.mode !== mode) t.mode = mode;
  }
  return chosen;
}

export const hasCaptions = (video) => !!pickTrack(video.textTracks || []);

const TRAILING_TAG = /\s*(\(([^()]*)\)|\[([^\[\]]*)\])\s*$/;

/** Split trailing "(1080p)" / "[Geo-blocked]" tags off a channel display name. */
export function cleanName(raw) {
  let name = String(raw).trim();
  const tags = [];
  let m;
  while (name && (m = name.match(TRAILING_TAG)) && m.index > 0) {
    tags.unshift((m[2] ?? m[3]).trim());
    name = name.slice(0, m.index).trim();
  }
  return { name, tags: tags.filter(Boolean) };
}

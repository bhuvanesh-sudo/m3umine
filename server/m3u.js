import { cleanName } from './names.js';
import { shortHash } from './ids.js';

/** @typedef {{ id: string, playlistId: string, name: string, tags: string[],
 *   logo: string|null, group: string, tvgId: string|null, url: string,
 *   headers: Record<string,string> }} Channel */
/** @typedef {{ id: string, name: string, url: string|null, file: string|null,
 *   guideUrl: string|null, headers: Record<string,string> }} Playlist */
/** @typedef {{ title: string, start: number, stop: number }} Programme */
/** @typedef {{ now: Programme|null, next: Programme|null }} NowNext */

const ATTR = /([\w-]+)="([^"]*)"/g;
const HEADER_NAMES = {
  'http-referrer': 'Referer', 'http-referer': 'Referer', referrer: 'Referer', referer: 'Referer',
  'http-user-agent': 'User-Agent', 'user-agent': 'User-Agent',
  'http-origin': 'Origin', origin: 'Origin',
};

function attrs(s) {
  const out = {};
  for (const m of s.matchAll(ATTR)) out[m[1].toLowerCase()] = m[2];
  return out;
}

function splitExtinf(body) {
  // body = everything after "#EXTINF:". Name follows the first comma after the last closing quote.
  const lastQuote = body.lastIndexOf('"');
  const comma = body.indexOf(',', lastQuote + 1);
  if (comma === -1) return { meta: body, name: '' };
  return { meta: body.slice(0, comma), name: body.slice(comma + 1) };
}

function setHeader(headers, key, value) {
  const name = HEADER_NAMES[key.trim().toLowerCase()];
  if (name && value) headers[name] = value.trim();
}

/** @returns {{ tvgUrl: string|null, channels: Channel[] }} */
export function parseM3U(text, playlistId, makeId = () => '') {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);
  let tvgUrl = null;
  const channels = [];
  const seen = new Set();
  let pending = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTM3U')) {
      const a = attrs(line);
      tvgUrl = a['x-tvg-url'] || a['url-tvg'] || null;
      if (tvgUrl) tvgUrl = tvgUrl.split(',')[0].trim() || null;
    } else if (line.startsWith('#EXTINF:')) {
      const { meta, name } = splitExtinf(line.slice(8));
      const a = attrs(meta);
      const cleaned = cleanName(name || a['tvg-name'] || '');
      pending = {
        id: '', playlistId, name: cleaned.name, tags: cleaned.tags,
        logo: a['tvg-logo'] || null, group: a['group-title'] || '', tvgId: a['tvg-id'] || null,
        url: '', headers: {},
      };
    } else if (line.startsWith('#EXTGRP:')) {
      if (pending && !pending.group) pending.group = line.slice(8).trim();
    } else if (line.startsWith('#EXTVLCOPT:')) {
      if (!pending) continue;
      const kv = line.slice(11); const eq = kv.indexOf('=');
      if (eq > 0) setHeader(pending.headers, kv.slice(0, eq), kv.slice(eq + 1));
    } else if (line.startsWith('#EXTHTTP:')) {
      if (!pending) continue;
      try {
        const obj = JSON.parse(line.slice(9));
        for (const [k, v] of Object.entries(obj)) setHeader(pending.headers, k, String(v));
      } catch { /* ignore malformed */ }
    } else if (line.startsWith('#')) {
      continue;
    } else if (pending) {
      pending.url = line;
      if (!pending.group) pending.group = 'Other';
      if (!pending.name) pending.name = line;
      let id = makeId(playlistId, pending);
      if (id && seen.has(id)) id = `${id}~${shortHash(`${pending.name}|${pending.url}`)}`;
      if (id) seen.add(id);
      pending.id = id;
      channels.push(pending);
      pending = null;
    }
  }
  return { tvgUrl, channels };
}

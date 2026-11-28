const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export const isLoopback = (req) => LOOPBACK.has(req.socket.remoteAddress);

export function readCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) { try { return decodeURIComponent(v.join('=')); } catch { return null; } }
  }
  return null;
}

import { timingSafeEqual } from 'node:crypto';

export function pinMatches(given, pin) {
  const a = Buffer.from(String(given ?? '').padEnd(16).slice(0, 16));
  const b = Buffer.from(String(pin).padEnd(16).slice(0, 16));
  return timingSafeEqual(a, b) && String(given) === String(pin);
}

/** The PIN presented by a request (cookie or x-pin header), or null. */
export const presentedPin = (req) => readCookie(req, 'sp_pin') ?? req.headers['x-pin'] ?? null;

export const checkPin = (req, pin) => { const p = presentedPin(req); return p !== null && pinMatches(p, pin); };

/** Lock an address out for lockMs after maxFails wrong PINs. */
export function createPinLimiter({ maxFails = 5, lockMs = 5 * 60 * 1000 } = {}) {
  const seen = new Map();
  return {
    locked(ip, now = Date.now()) { const e = seen.get(ip); return !!e && e.until > now; },
    fail(ip, now = Date.now()) {
      const e = seen.get(ip) || { fails: 0, until: 0 };
      e.fails += 1;
      if (e.fails >= maxFails) { e.until = now + lockMs; e.fails = 0; }
      seen.set(ip, e);
    },
    reset(ip) { seen.delete(ip); },
  };
}

export const pinCookie = (pin) => `sp_pin=${pin}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`;

export const pinPage = (error = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Enter PIN</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a0a;color:#f5f5f5;font:16px system-ui,sans-serif}
form{display:grid;gap:12px;width:240px}p{margin:0;color:#a3a3a3;font-size:14px}
input,button{font:inherit;padding:10px 12px;border-radius:8px;border:1px solid #2a2a2a;background:#161616;color:#f5f5f5;letter-spacing:.3em;text-align:center}
button{letter-spacing:normal;cursor:pointer}</style></head>
<body><form method="post" action="/pin"><p>Enter the PIN shown on the computer running the player.</p>
<input name="pin" inputmode="numeric" maxlength="6" autofocus aria-label="PIN">
${error === 'locked' ? '<p>Too many tries. Wait a few minutes, then try again.</p>' : error ? '<p>That PIN didn\'t match. Try again.</p>' : ''}<button>Continue</button></form></body></html>`;

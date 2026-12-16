// Protects the public AI / fetch endpoints: same-site only, optional access code, per-visitor rate limits, size caps.
import crypto from 'node:crypto';
import { load } from './config.js';
const win = new Map(); let sweep = 0;
export const ipOf = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function hit(key, limit, ms) { const now = Date.now(); let w = win.get(key); if (!w || now - w.t > ms) { w = { t: now, n: 0 }; win.set(key, w); } w.n++; if (now - sweep > 120000) { sweep = now; for (const [k, v] of win) if (now - v.t > 86400000 * 1.1) win.delete(k); } return w.n <= limit; }
/** Returns null when the request may proceed, else {status, error, code}. kind: 'ai' | 'fetch' */
export function check(req, kind = 'ai') {
  const cfg = load(); const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return { status: 403, error: 'Cross-site requests are not allowed.', code: 'origin' }; } catch { return { status: 403, error: 'Bad origin.', code: 'origin' }; } }
  if (cfg.accessCode && !eq(req.headers['x-qx-code'] || '', cfg.accessCode)) return { status: 401, error: 'Access code required.', code: 'code' };
  const ip = ipOf(req);
  if (!hit(`m:${kind}:${ip}`, kind === 'fetch' ? cfg.fetchPerMinute : cfg.perMinute, 60000)) return { status: 429, error: 'Too many requests — slow down a little.', code: 'rate' };
  if (kind === 'ai' && !hit(`d:${ip}`, cfg.perDay, 86400000)) return { status: 429, error: 'Daily request limit reached for this visitor.', code: 'rate' };
  return null;
}

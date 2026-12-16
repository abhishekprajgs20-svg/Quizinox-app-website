// Framework-neutral request handlers (work with Vercel functions and with server/index.js).
import { load, providersWithKeys } from './config.js';
import { PROVIDERS } from './providers.js';
import { chat, transcribe, usageSnapshot } from './rotate.js';
import { check } from './guard.js';
import { safeFetch } from './proxy.js';
const send = (res, status, obj, headers = {}) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); for (const [k, v] of Object.entries(headers)) res.setHeader(k, v); res.end(JSON.stringify(obj)); };
async function body(req, limit) {
  if (req.body !== undefined && req.body !== null && typeof req.body !== 'string' && !Buffer.isBuffer(req.body)) return req.body; // Vercel already parsed it
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error('Request too large.'), { status: 413 }); parts.push(c); } raw = Buffer.concat(parts).toString('utf8'); }
  if (raw.length > limit) throw Object.assign(new Error('Request too large.'), { status: 413 });
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Bad JSON.'), { status: 400 }); }
}
const fail = (res, e) => send(res, e.status && e.status >= 400 && e.status < 600 ? e.status : 500, { error: String(e.message || e), code: e.code || 'error', notes: e.notes });
export async function status(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  const cfg = load(); const have = providersWithKeys(cfg); const snap = usageSnapshot();
  return send(res, 200, { ok: true, server: true, ready: have.length > 0, needsCode: !!cfg.accessCode, allowUserChoice: cfg.allowUserChoice, mode: cfg.mode,
    providers: Object.keys(PROVIDERS).filter(p => cfg.keys[p].length).map(p => ({ id: p, name: PROVIDERS[p].name, keys: cfg.keys[p].length, ready: (snap[p] || []).filter(x => x.ready).length, model: cfg.models[p], chain: PROVIDERS[p].chain })) });
}
export async function aiChat(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const g = check(req, 'ai'); if (g) return send(res, g.status, { error: g.error, code: g.code });
  const ctl = new AbortController(); res.on?.('close', () => { if (!res.writableFinished) ctl.abort(); }); // visitor left before the answer was ready
  try { const b = await body(req, 2_500_000); if (!b.prompt || String(b.prompt).length > 400_000) return send(res, 400, { error: 'Missing or too long prompt.' }); const r = await chat(b, ctl.signal); return send(res, 200, r); } catch (e) { return fail(res, e); }
}
export async function aiTranscribe(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const g = check(req, 'ai'); if (g) return send(res, g.status, { error: g.error, code: g.code });
  try { const b = await body(req, 7_000_000); if (!b.audio || b.audio.length < 1000) return send(res, 400, { error: 'The recording was too short.' }); return send(res, 200, await transcribe(b)); } catch (e) { return fail(res, e); }
}
export async function fetchProxy(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  const g = check(req, 'fetch'); if (g) return send(res, g.status, { error: g.error, code: g.code });
  try { const url = new URL(req.url, 'http://x').searchParams.get('url') || ''; const r = await safeFetch(url); res.statusCode = r.status >= 400 ? r.status : 200; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Final-Url', encodeURIComponent(r.finalUrl)); return res.end(r.text); } catch (e) { return fail(res, e); }
}
export const health = (req, res) => send(res, 200, { ok: true, time: Date.now() });

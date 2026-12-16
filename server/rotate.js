// Key rotation + provider rotation + fallback. State is kept in memory (per server instance), reset daily.
import { PROVIDERS, baseOf, cleanModel } from './providers.js';
import { load, providersWithKeys } from './config.js';
const S = new Map(), BADMODEL = new Map(); let tick = 0;
const today = () => new Date().toISOString().slice(0, 10);
const st = k => { let s = S.get(k.id); const d = today(); if (!s) { s = { used: 0, day: d, cool: 0, bad: 0, ok: 0, fail: 0 }; S.set(k.id, s); } if (s.day !== d) { s.day = d; s.used = 0; } return s; };
const ready = (k, now) => { const s = st(k); return s.cool <= now && s.bad <= now; };
const pick = (keys, skip) => { const now = Date.now(); const c = keys.filter(k => !skip.has(k.id) && ready(k, now)); if (!c.length) return null; c.sort((a, b) => st(a).used - st(b).used || Math.random() - 0.5); st(c[0]).used++; return c[0]; };
const avgLoad = (keys) => { const now = Date.now(); const r = keys.filter(k => ready(k, now)); return r.length ? r.reduce((n, k) => n + st(k).used, 0) / r.length : Infinity; };
export function usageSnapshot() { const c = load(); const out = {}; for (const p of providersWithKeys(c)) out[p] = c.keys[p].map(k => ({ label: k.label, used: st(k).used, ready: ready(k, Date.now()) })); return out; }
export function resetState() { S.clear(); BADMODEL.clear(); tick = 0; }
class UpErr extends Error { constructor(m, status, o = {}) { super(m); this.status = status; Object.assign(this, o); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Which (provider, model) pairs to try, in order. Mode 'multi' alternates between all providers that have keys, lightest-loaded first. */
export function buildRoutes(cfg, prefs = {}) {
  const have = providersWithKeys(cfg); if (!have.length) return [];
  const mode = cfg.allowUserChoice && prefs.mode ? String(prefs.mode) : cfg.mode; tick++;
  let order;
  if ((mode === 'multi' || mode === 'auto' || !have.includes(mode))) { order = have.map((p, i) => ({ p, l: avgLoad(cfg.keys[p]), t: (i + tick) % have.length })).sort((a, b) => (a.l === b.l ? a.t - b.t : a.l - b.l)).map(x => x.p); }
  else order = cfg.fallback ? [mode, ...have.filter(p => p !== mode)] : [mode];
  const modelFor = p => (cfg.allowUserChoice ? cleanModel(prefs.models?.[p]) : '') || cfg.models[p] || PROVIDERS[p].default;
  const routes = [], seen = new Set(), add = (p, m) => { const k = p + '|' + m; if (!m || seen.has(k)) return; seen.add(k); routes.push({ p, m }); };
  order.forEach(p => add(p, modelFor(p)));
  order.forEach(p => PROVIDERS[p].chain.forEach(m => add(p, m)));
  return routes;
}
const wait = async (ms, signal) => { await sleep(ms); if (signal?.aborted) throw new UpErr('aborted', 499); };
async function http(url, init, timeout, signal) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout); const onAbort = () => ctl.abort(); signal?.addEventListener?.('abort', onAbort);
  try { const r = await fetch(url, { ...init, signal: ctl.signal }); const text = await r.text(); let body = null; try { body = JSON.parse(text); } catch { /* not json */ } return { r, body, text }; }
  catch (e) { throw new UpErr(ctl.signal.aborted ? 'timeout' : 'network: ' + (e.cause?.code || e.message), 0); }
  finally { clearTimeout(t); signal?.removeEventListener?.('abort', onAbort); }
}
const errText = (b, t) => String(b?.error?.message || b?.error || b?.message || (typeof t === 'string' ? t.slice(0, 200) : '') || '').slice(0, 300);
async function callGemini(k, model, o, timeout, signal) {
  const gen = { temperature: o.temperature, maxOutputTokens: o.maxTokens + 1500 }; if (o.json) gen.responseMimeType = 'application/json'; if (/gemini-2\.5/.test(model)) gen.thinkingConfig = { thinkingBudget: 0 };
  const body = { contents: [{ role: 'user', parts: [{ text: o.prompt }] }], generationConfig: gen, ...(o.system ? { systemInstruction: { parts: [{ text: o.system }] } } : {}) };
  const { r, body: b, text } = await http(`${baseOf('gemini')}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k.key }, body: JSON.stringify(body) }, timeout, signal);
  if (!r.ok) throw new UpErr(errText(b, text) || `HTTP ${r.status}`, r.status, { retryAfter: Number(r.headers.get('retry-after')) || 0 });
  const c = b?.candidates?.[0]; const out = (c?.content?.parts || []).map(p => p.text || '').join('').trim();
  if (!out) throw new UpErr(b?.promptFeedback?.blockReason ? 'blocked: ' + b.promptFeedback.blockReason : 'empty reply', 422);
  return { text: out, truncated: c?.finishReason === 'MAX_TOKENS' };
}
async function callOpenAI(p, k, model, o, timeout, signal) {
  const msgs = []; if (o.system) msgs.push({ role: 'system', content: o.system }); msgs.push({ role: 'user', content: o.prompt });
  const base = { model, messages: msgs, temperature: o.temperature, max_tokens: o.maxTokens + (/gpt-oss|reason/i.test(model) ? 1500 : 0) };
  const extras = {}; if (o.json && PROVIDERS[p].json) extras.response_format = { type: 'json_object' }; if (p === 'groq' && /gpt-oss/i.test(model)) extras.reasoning_effort = 'low';
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${k.key}` };
  let res = await http(`${baseOf(p)}/chat/completions`, { method: 'POST', headers, body: JSON.stringify({ ...base, ...extras }) }, timeout, signal);
  if (res.r.status === 400 && Object.keys(extras).length) res = await http(`${baseOf(p)}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(base) }, timeout, signal); // optional parameters not supported → plain request
  const { r, body: b, text } = res; if (!r.ok) throw new UpErr(errText(b, text) || `HTTP ${r.status}`, r.status, { retryAfter: Number(r.headers.get('retry-after')) || 0 });
  const ch = b?.choices?.[0]; const out = String(ch?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); if (!out) throw new UpErr('empty reply', 422);
  return { text: out, truncated: ch?.finish_reason === 'length' };
}
async function callAnthropic(k, model, o, timeout, signal) {
  const { r, body: b, text } = await http(`${baseOf('anthropic')}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': k.key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model, max_tokens: o.maxTokens, temperature: o.temperature, ...(o.system ? { system: o.system } : {}), messages: [{ role: 'user', content: o.prompt }] }) }, timeout, signal);
  if (!r.ok) throw new UpErr(errText(b, text) || `HTTP ${r.status}`, r.status, { retryAfter: Number(r.headers.get('retry-after')) || 0 });
  const out = (b?.content || []).map(c => c.text || '').join('').trim(); if (!out) throw new UpErr('empty reply', 422); return { text: out, truncated: b?.stop_reason === 'max_tokens' };
}
const call = (p, k, m, o, timeout, signal) => (PROVIDERS[p].kind === 'gemini' ? callGemini(k, m, o, timeout, signal) : PROVIDERS[p].kind === 'anthropic' ? callAnthropic(k, m, o, timeout, signal) : callOpenAI(p, k, m, o, timeout, signal));
/** One AI request with rotation across keys and providers. Returns {text, provider, model, keyLabel, ms, attempts, notes, truncated}. */
export async function chat(input, signal) {
  const cfg = load(); const o = { prompt: String(input.prompt || ''), system: input.system ? String(input.system) : '', json: !!input.json, maxTokens: Math.max(64, Math.min(16000, Number(input.maxTokens) || 2000)), temperature: Math.max(0, Math.min(2, Number(input.temperature ?? 0.4))) };
  const routes = buildRoutes(cfg, input.prefs || {}); if (!routes.length) throw new UpErr('No AI keys are configured on the server yet.', 503, { code: 'nokeys' });
  const t0 = Date.now(), notes = []; let attempts = 0, sawLimit = false, last = null; const tried = new Set();
  for (const { p, m } of routes) {
    if (BADMODEL.get(p + '|' + m) > Date.now()) continue; const skip = new Set(); const keys = cfg.keys[p]; let modelDead = false;
    for (let i = 0; i < Math.min(keys.length, 4) && !modelDead; i++) {
      const left = cfg.budgetMs - (Date.now() - t0); if (left < 4000) { last = last || new UpErr('time budget used up', 504); break; }
      const k = pick(keys, skip); if (!k) break; skip.add(k.id); attempts++; const s = st(k);
      try { const r = await call(p, k, m, o, Math.min(left, 48000), signal); s.ok++; return { ...r, provider: p, providerName: PROVIDERS[p].name, model: m, keyLabel: k.label, ms: Date.now() - t0, attempts, notes }; }
      catch (e) {
        if (e.status === 499 || signal?.aborted) throw e; s.fail++; last = e; const msg = String(e.message || '');
        if (e.status === 429 || /quota|rate.?limit|resource.?exhausted|too many/i.test(msg)) { sawLimit = true; const daily = /per.?day|daily|exceeded your current quota|billing/i.test(msg); const ms = daily ? 3600e3 : Math.min(Math.max((e.retryAfter || 20) * 1000, 8000), 600e3); s.cool = Date.now() + ms; notes.push(`${k.label}: ${daily ? 'daily' : 'rate'} limit`); }
        else if (e.status === 401 || e.status === 403 || /api key not valid|invalid api key|unauthorized|permission/i.test(msg)) { s.bad = Date.now() + 6 * 3600e3; notes.push(`${k.label}: key rejected`); }
        else if (e.status === 404 || (e.status === 400 && /model/i.test(msg) && /not found|not exist|unsupported|decommission|not available/i.test(msg))) { BADMODEL.set(p + '|' + m, Date.now() + 30 * 60e3); notes.push(`${p}/${m}: model unavailable`); modelDead = true; }
        else if (e.status >= 500 || e.status === 0 || e.status === 408 || e.status === 504) { s.cool = Date.now() + 10e3; notes.push(`${k.label}: ${e.message}`.slice(0, 80)); }
        else { notes.push(`${k.label}: ${msg.slice(0, 60)}`); if (e.status === 422 || e.status === 400) { /* content problem: try the next route */ } }
      }
    }
  }
  const err = new UpErr(sawLimit ? 'All AI keys are at their rate/daily limit right now. Try again in a minute.' : (last?.message || 'AI request failed'), sawLimit ? 429 : (last?.status && last.status >= 400 && last.status < 600 ? 502 : 502), { code: sawLimit ? 'limit' : 'failed', notes, attempts }); throw err;
}
/** Speech → text: Gemini audio understanding first (rotating keys), then Groq Whisper. */
export async function transcribe({ audio, mime, lang }, signal) {
  const cfg = load(); const notes = []; let last = null; const lg = /hindi/i.test(lang || '') ? 'Hindi' : 'English';
  for (const k of cfg.keys.gemini || []) {
    const s = st(k); if (!ready(k, Date.now())) continue; s.used++;
    for (const m of [cfg.models.gemini, 'gemini-2.5-flash']) {
      try { const { r, body: b, text } = await http(`${baseOf('gemini')}/models/${encodeURIComponent(m)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k.key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime || 'audio/webm', data: audio } }, { text: `Transcribe this speech exactly as spoken (${lg}). Output ONLY the transcript text. If Hindi is spoken, write Devanagari unless English words are clearly mixed in.` }] }], generationConfig: { temperature: 0, maxOutputTokens: 1500 } }) }, 40000, signal);
        if (r.ok) { const t = (b?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim(); if (t) return { text: t, provider: 'gemini', keyLabel: k.label }; last = new UpErr('No speech detected', 422); break; }
        last = new UpErr(errText(b, text) || `HTTP ${r.status}`, r.status); if (r.status === 429) { s.cool = Date.now() + 20e3; break; } if (r.status === 401 || r.status === 403) { s.bad = Date.now() + 6 * 3600e3; break; }
      } catch (e) { last = e; }
    }
  }
  for (const k of cfg.keys.groq || []) {
    if (!ready(k, Date.now())) continue; st(k).used++;
    try { const fd = new FormData(); fd.append('file', new Blob([Buffer.from(audio, 'base64')], { type: mime || 'audio/webm' }), 'speech.webm'); fd.append('model', 'whisper-large-v3-turbo'); fd.append('response_format', 'json'); if (lg === 'Hindi') fd.append('language', 'hi');
      const r = await fetch(`${baseOf('groq')}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${k.key}` }, body: fd, signal }); const b = await r.json().catch(() => null); if (r.ok && b?.text?.trim()) return { text: b.text.trim(), provider: 'groq', keyLabel: k.label }; last = new UpErr(errText(b, '') || `HTTP ${r.status}`, r.status); if (r.status === 429) st(k).cool = Date.now() + 20e3;
    } catch (e) { last = e; }
  }
  throw last || new UpErr('Voice typing needs a Gemini or Groq key on the server.', 503, { code: 'nokeys' });
}
export { UpErr };

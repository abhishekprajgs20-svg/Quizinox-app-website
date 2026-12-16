// Fetch text from a URL so that it works on Android (native HTTP), Windows (Electron main process) and browsers (CORS permitting).
// v3.4: browser-like headers (many news sites reject unknown clients), no caching (so feeds always show the NEWEST items), one retry.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
const UA_MOBILE = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const native = () => { try { return Capacitor.isNativePlatform(); } catch { return false; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function once(url, timeout) {
  if (native()) {
    const res = await CapacitorHttp.get({ url, responseType: 'text', readTimeout: timeout, connectTimeout: 15000, headers: { 'User-Agent': UA_MOBILE, Accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5', 'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.6', 'Cache-Control': 'no-cache', Pragma: 'no-cache' } });
    if (res.status >= 400) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
    return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
  }
  if (window.quizinoxNet?.fetchText) { const r = await window.quizinoxNet.fetchText(url); if (!r.ok) { const e = new Error(r.error || `HTTP ${r.status}`); e.status = r.status; throw e; } return r.text; }
  if (window.__QX_SERVER__) { // website: the server fetches the page for us (browsers cannot read other sites directly)
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout + 8000); const code = (() => { try { return localStorage.getItem('qx_access_code') || ''; } catch { return ''; } })();
    try { const res = await fetch('/api/fetch?url=' + encodeURIComponent(url), { signal: ctl.signal, cache: 'no-store', headers: code ? { 'x-qx-code': code } : {} }); if (!res.ok) { let m = `HTTP ${res.status}`; try { const j = await res.json(); if (j?.error) m = j.error; } catch { /* */ } const e = new Error(m); e.status = res.status; throw e; } return await res.text(); } finally { clearTimeout(t); }
  }
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try { const res = await fetch(url, { signal: ctl.signal, cache: 'no-store', headers: { Accept: 'application/rss+xml, application/xml, text/xml, text/html, */*' } }); if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; } return await res.text(); }
  finally { clearTimeout(t); }
}
export async function fetchText(url, { timeout = 25000, retries = 1 } = {}) {
  if (!/^https?:\/\//i.test(url)) throw new Error('Only http(s) addresses are supported.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You are offline. Downloaded articles stay available; fetching needs internet.');
  let last;
  for (let i = 0; i <= retries; i++) {
    try { return await once(url, timeout); }
    catch (e) { last = e; if (e.status && e.status < 500 && e.status !== 429 && e.status !== 403) break; await sleep(700 * (i + 1)); }
  }
  const m = String(last?.message || '');
  throw new Error(last?.name === 'AbortError' ? 'The source took too long to respond.' : /Failed to fetch|NetworkError|Load failed/i.test(m) ? 'The source blocked the request (browser CORS) or is unreachable. The Android and Windows apps can fetch it; in a plain browser use “Paste article”.' : m || 'Could not fetch');
}

// Background scheduler for the CURRENT AFFAIRS section: while the app is open it checks PIB for new releases (on start, every ~3 h, and when the app comes back to the foreground).
export function initCaAuto(getCtx, getDb, toast) {
  let running = false;
  const badge = () => { const b = document.getElementById('caBadge'); if (!b) return; const ca = getDb().upsc?.ca; const seen = ca?.pib?.seen || 0; const n = (ca?.articles || []).filter(x => (x.fetched || 0) > seen && !ca.state?.[x.id]?.read).length; b.hidden = !n; b.textContent = n > 99 ? '99+' : n; };
  const tick = async (force = false) => {
    badge(); if (running) return; const db = getDb(); const c = db.upsc?.ca?.pib || {}; if (c.auto === false && !force) return; if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!force && Date.now() - (c.lastFetch || 0) < 5 * 3600e3) return; running = true;
    try { const m = await import('./studio/pib.js'); const before = m.unseenCount?.() || 0; const r = await m.autoFetch(getCtx()); badge(); if (r.added) toast(`📰 ${r.added} new PIB article${r.added > 1 ? 's' : ''} in Current Affairs`); } catch { /* silent: offline or site unreachable — retried later */ } finally { running = false; }
  };
  setTimeout(() => tick(), 7000); setInterval(() => tick(), 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  return { tick };
}

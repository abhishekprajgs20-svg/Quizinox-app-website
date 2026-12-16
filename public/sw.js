// QUIZINOX service worker: fast repeat visits + offline shell. Never touches /api/. Hashed assets are cache-first; pages are network-first.
const V = 'qx-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== V) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url); if (u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === '/healthz') return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put('/', c)); return res; }).catch(() => caches.match('/').then(x => x || new Response('Offline', { status: 503 })))); return; }
  if (/^\/(assets|fonts)\//.test(u.pathname)) { e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }))); return; }
  e.respondWith(caches.open(V).then(async c => { const hit = await c.match(r); const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit); return hit || net; }));
});

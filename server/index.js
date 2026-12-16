// Node server for Render / any VPS / local use: serves the built website (dist/) + the same API as the Vercel functions.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { status, aiChat, aiTranscribe, fetchProxy, health } from './handlers.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const DIST = path.join(ROOT, 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json', '.wasm': 'application/wasm' };
const API = { '/api/ai/status': status, '/api/ai/chat': aiChat, '/api/ai/transcribe': aiTranscribe, '/api/fetch': fetchProxy, '/api/health': health, '/healthz': health };
const cache = new Map();
function serveFile(req, res, file) {
  const ext = path.extname(file).toLowerCase(); const ct = TYPES[ext] || 'application/octet-stream'; const rel = path.relative(DIST, file).split(path.sep).join('/');
  const hashed = rel.startsWith('assets/'); const cc = hashed ? 'public, max-age=31536000, immutable' : (ext === '.html' || rel === 'sw.js') ? 'no-cache' : 'public, max-age=86400';
  const enc = String(req.headers['accept-encoding'] || ''); const compressible = /^(text|application\/(json|javascript|manifest)|image\/svg)/.test(ct) || /json|javascript|svg|xml/.test(ct);
  const headers = { 'Content-Type': ct, 'Cache-Control': cc, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', Vary: 'Accept-Encoding' };
  const st = fs.statSync(file); const key = file + ':' + st.mtimeMs; let item = cache.get(key);
  if (!item) { const raw = fs.readFileSync(file); item = { raw, br: null, gz: null }; if (compressible && raw.length > 800 && raw.length < 6e6) { item.br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }); item.gz = zlib.gzipSync(raw, { level: 8 }); } if (cache.size > 400) cache.clear(); cache.set(key, item); }
  let data = item.raw; if (item.br && /\bbr\b/.test(enc)) { data = item.br; headers['Content-Encoding'] = 'br'; } else if (item.gz && /\bgzip\b/.test(enc)) { data = item.gz; headers['Content-Encoding'] = 'gzip'; }
  headers['Content-Length'] = data.length; res.writeHead(200, headers); if (req.method === 'HEAD') return res.end(); res.end(data);
}
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x'); const p = decodeURIComponent(u.pathname);
    if (API[p]) return await API[p](req, res);
    if (p.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"error":"Not found"}'); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    let file = path.join(DIST, path.normalize(p)); if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { if (path.extname(p)) { res.writeHead(404); return res.end('Not found'); } file = path.join(DIST, 'index.html'); }
    if (!fs.existsSync(file)) { res.writeHead(503, { 'Content-Type': 'text/plain' }); return res.end('The site is not built yet. Run: npm run build'); }
    return serveFile(req, res, file);
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"Server error"}'); }
});
const port = Number(process.env.PORT) || 3000; server.keepAliveTimeout = 65000;
server.listen(port, '0.0.0.0', () => console.log(`QUIZINOX web server on http://localhost:${port}`));

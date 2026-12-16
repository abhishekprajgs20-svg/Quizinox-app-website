// Self-test of the server (no real API keys needed): spins up fake Gemini/Groq servers and the real QUIZINOX server, then checks rotation, fallback, security.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ✓ ' : '  ✗ FAIL: ') + m); };
const listen = (h) => new Promise(r => { const s = http.createServer(h); s.listen(0, '127.0.0.1', () => r(s)); });
const body = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c).toString())); });
const gemHits = [], groqHits = [];
const gem = await listen(async (req, res) => { const b = await body(req); const key = req.headers['x-goog-api-key']; const j = JSON.parse(b || '{}'); gemHits.push({ key, model: decodeURIComponent(req.url.split('/models/')[1].split(':')[0]), json: j.generationConfig?.responseMimeType, audio: !!j.contents?.[0]?.parts?.[0]?.inlineData });
  if (key === 'GKEY-RATELIMITED-0003') { res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '30' }); return res.end(JSON.stringify({ error: { message: 'Resource has been exhausted (e.g. check quota).' } })); }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: j.contents[0].parts.length > 1 ? 'hello from speech' : 'gemini says hi' }] }, finishReason: 'STOP' }] })); });
const groq = await listen(async (req, res) => { const b = await body(req); const j = JSON.parse(b || '{}'); const key = (req.headers.authorization || '').replace('Bearer ', ''); groqHits.push({ key, model: j.model, json: j.response_format?.type, effort: j.reasoning_effort });
  if (key === 'gsk_BADKEY_0000000002') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'Invalid API Key' } })); }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'groq says hi' }, finish_reason: 'stop' }] })); });
const feed = await listen((req, res) => { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end('<rss><channel><item><title>Hello feed</title></item></channel></rss>'); });
const mkRoot = (cfg = {}, extra = {}) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'qx-')); fs.mkdirSync(path.join(d, 'ai-keys')); fs.writeFileSync(path.join(d, 'ai-keys/gemini.txt'), '# keys\nGKEY-OK-000000000001\nGKEY-OK-000000000002\nAccount 3 = GKEY-RATELIMITED-0003\n'); fs.writeFileSync(path.join(d, 'ai-keys/groq.txt'), 'gsk_OK_000000000001\ngsk_BADKEY_0000000002\n'); fs.writeFileSync(path.join(d, 'ai-keys/config.json'), JSON.stringify(cfg)); return d; };
const start = (root, env = {}) => new Promise((resolve, reject) => { const port = 20000 + Math.floor(Math.random() * 20000); const p = spawn('node', ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), QX_ROOT: root, QX_KEYS_DIR: path.join(root, 'ai-keys'), QX_BASE_GEMINI: `http://127.0.0.1:${gem.address().port}/v1beta`, QX_BASE_GROQ: `http://127.0.0.1:${groq.address().port}/openai/v1`, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', d => { if (String(d).includes('QUIZINOX web server')) resolve({ p, url: `http://127.0.0.1:${port}` }); }); p.on('error', reject); setTimeout(() => reject(new Error('server did not start')), 8000); });
const post = (url, obj, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(obj) });
const stop = s => s.p.kill();

console.log('1. status, defaults, secrecy');
let s = await start(mkRoot({ mode: 'multi' }));
let r = await fetch(s.url + '/api/ai/status'); let txt = await r.text(); let st = JSON.parse(txt);
ok(st.server && st.ready, 'status says server mode with keys ready');
ok(st.providers.find(p => p.id === 'gemini')?.keys === 3 && st.providers.find(p => p.id === 'groq')?.keys === 2, 'counts keys per provider (3 Gemini, 2 Groq)');
ok(st.providers.find(p => p.id === 'gemini').model === 'gemini-3.5-flash' && st.providers.find(p => p.id === 'groq').model === 'openai/gpt-oss-20b', 'default models: gemini-3.5-flash and openai/gpt-oss-20b');
ok(!/GKEY|gsk_/.test(txt), 'no key material is ever sent to the browser');
console.log('2. rotation across keys AND providers');
const used = []; for (let i = 0; i < 14; i++) { const x = await post(s.url + '/api/ai/chat', { prompt: 'hi ' + i, maxTokens: 50 }); const j = await x.json(); used.push(x.status === 200 ? j.provider : 'ERR:' + x.status + j.error); }
ok(used.every(u => u === 'gemini' || u === 'groq'), 'all 14 requests answered (' + [...new Set(used)].join(',') + ')');
ok(used.filter(u => u === 'gemini').length >= 4 && used.filter(u => u === 'groq').length >= 4, `both providers share the load (gemini ${used.filter(u => u === 'gemini').length}, groq ${used.filter(u => u === 'groq').length})`);
const gk = new Set(gemHits.map(h => h.key)); ok(gk.has('GKEY-OK-000000000001') && gk.has('GKEY-OK-000000000002'), 'Gemini keys rotate (key 1 and key 2 both used)');
const limitedCalls = gemHits.filter(h => h.key === 'GKEY-RATELIMITED-0003').length; ok(limitedCalls <= 1, `rate-limited key is paused after one 429 (called ${limitedCalls}×)`);
const badCalls = groqHits.filter(h => h.key === 'gsk_BADKEY_0000000002').length; ok(badCalls <= 1, `rejected Groq key is disabled after one 401 (called ${badCalls}×)`);
ok(gemHits.every(h => h.model === 'gemini-3.5-flash') && groqHits.every(h => h.model === 'openai/gpt-oss-20b'), 'default models were used');
ok(groqHits.every(h => h.effort === 'low'), 'gpt-oss-20b is called with low reasoning effort (fast)');
console.log('3. json mode, user model choice, mode choice');
gemHits.length = groqHits.length = 0; await post(s.url + '/api/ai/chat', { prompt: 'x', json: true, prefs: { mode: 'groq' } }); ok(groqHits[0]?.json === 'json_object', 'Groq first when chosen + JSON mode sent');
gemHits.length = groqHits.length = 0; await post(s.url + '/api/ai/chat', { prompt: 'x', json: true, prefs: { mode: 'gemini', models: { gemini: 'gemini-2.5-flash-lite' } } }); ok(gemHits[0]?.model === 'gemini-2.5-flash-lite' && gemHits[0]?.json === 'application/json', 'user-chosen model + Gemini JSON mode');
console.log('4. transcribe');
const tr = await post(s.url + '/api/ai/transcribe', { audio: Buffer.alloc(4000, 1).toString('base64'), mime: 'audio/webm', lang: 'English' }); const tj = await tr.json(); ok(tr.status === 200 && tj.text === 'hello from speech', 'voice → text through the server');
console.log('5. security');
r = await post(s.url + '/api/ai/chat', { prompt: 'x' }, { origin: 'http://evil.example' }); ok(r.status === 403, 'cross-site request rejected');
r = await fetch(s.url + '/api/fetch?url=' + encodeURIComponent('http://127.0.0.1:1/')); ok(r.status === 403 || r.status === 400, 'fetch proxy blocks private addresses (' + r.status + ')');
r = await fetch(s.url + '/api/fetch?url=' + encodeURIComponent('http://169.254.169.254/latest/meta-data/')); ok(r.status === 403, 'fetch proxy blocks cloud-metadata address');
if (fs.existsSync(path.join(ROOT, 'dist/index.html'))) { r = await fetch(s.url + '/'); ok(r.status === 200 && /<div id="app"|<body/.test(await r.text()), 'website home page is served'); const asset = fs.readdirSync(path.join(ROOT, 'dist/assets')).filter(f => f.endsWith('.js')).sort((a, b) => fs.statSync(path.join(ROOT, 'dist/assets', b)).size - fs.statSync(path.join(ROOT, 'dist/assets', a)).size)[0]; r = await fetch(s.url + '/assets/' + asset, { headers: { 'accept-encoding': 'br' } }); ok(r.headers.get('content-encoding') === 'br', 'big script served with brotli compression'); r = await fetch(s.url + '/assets/' + asset); ok(/immutable/.test(r.headers.get('cache-control')), 'hashed assets are cached for a year'); }
stop(s);
console.log('6. fallback when one provider is down');
{ const root = mkRoot({}); fs.writeFileSync(path.join(root, 'ai-keys/groq.txt'), 'gsk_BADKEY_0000000002\n'); const t = await start(root); let g = 0; for (let i = 0; i < 6; i++) { const x = await post(t.url + '/api/ai/chat', { prompt: 'p' + i }); const j = await x.json(); if (x.status === 200 && j.provider === 'gemini') g++; } ok(g === 6, 'all 6 answered by Gemini although Groq has only a bad key'); stop(t); }
console.log('7. access code + rate limit + proxy allowed in test mode');
{ const t = await start(mkRoot({ accessCode: 'letmein', perMinute: 3 }), { QX_ALLOW_PRIVATE: '1' }); let x = await post(t.url + '/api/ai/chat', { prompt: 'x' }); ok(x.status === 401, 'AI refuses requests without the access code'); const h = { 'x-qx-code': 'letmein' }; x = await post(t.url + '/api/ai/chat', { prompt: 'x' }, h); ok(x.status === 200, 'AI works with the access code'); await post(t.url + '/api/ai/chat', { prompt: 'x' }, h); await post(t.url + '/api/ai/chat', { prompt: 'x' }, h); x = await post(t.url + '/api/ai/chat', { prompt: 'x' }, h); ok(x.status === 429, 'per-minute rate limit kicks in'); x = await fetch(t.url + '/api/fetch?url=' + encodeURIComponent(`http://127.0.0.1:${feed.address().port}/f.xml`), { headers: h }); const ft = await x.text(); ok(x.status === 200 && ft.includes('Hello feed'), 'fetch proxy returns a feed (private hosts allowed only in test mode)'); stop(t); }

console.log('8. Vercel-style invocation (serverless handlers, body already parsed)');
{ const root = mkRoot({}); const code = `
process.env.QX_ROOT=${JSON.stringify(root)}; process.env.QX_KEYS_DIR=${JSON.stringify(path.join(root, 'ai-keys'))}; process.env.QX_BASE_GEMINI='http://127.0.0.1:${gem.address().port}/v1beta'; process.env.QX_BASE_GROQ='http://127.0.0.1:${groq.address().port}/openai/v1';
const { default: chat } = await import(${JSON.stringify(ROOT + '/api/ai/chat.js')}); const { default: status } = await import(${JSON.stringify(ROOT + '/api/ai/status.js')});
const mk = (method, body) => { const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, on() {}, writableFinished: false, end(t) { this.body = t; this.writableFinished = true; } }; return [{ method, headers: { host: 'site.vercel.app' }, body, url: '/x', socket: {}, on() {} }, res]; };
let [rq, rs] = mk('POST', { prompt: 'hello', maxTokens: 30 }); await chat(rq, rs); const j = JSON.parse(rs.body);
let [r2, s2] = mk('GET'); await status(r2, s2); const st = JSON.parse(s2.body);
console.log(JSON.stringify({ code: rs.statusCode, text: j.text, provider: j.provider, ready: st.ready }));`;
  const out = await new Promise(r => { const c = spawn('node', ['--input-type=module', '-e', code], { cwd: ROOT }); let o = ''; c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); c.on('close', () => r(o.trim().split('\n').pop())); });
  let v = {}; try { v = JSON.parse(out); } catch { /* */ } ok(v.code === 200 && /says hi/.test(v.text || '') && v.ready === true, 'api/ai/chat + api/ai/status work as Vercel functions (' + out.slice(0, 120) + ')'); }
[gem, groq, feed].forEach(x => x.close());
console.log(`\n${fail ? '✗' : '✓'} ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

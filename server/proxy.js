// Safe "fetch this public web page / RSS feed for me" — lets the website read news feeds that browsers block (CORS).
import dns from 'node:dns/promises';
import net from 'node:net';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const allowPrivate = () => process.env.QX_ALLOW_PRIVATE === '1'; // tests only
function privateIp(ip) {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224; }
  const l = ip.toLowerCase(); if (l.startsWith('::ffff:')) return privateIp(l.slice(7)); return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe8') || l.startsWith('fe9') || l.startsWith('fea') || l.startsWith('feb');
}
async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('Only http(s) addresses are allowed.'), { status: 400 });
  if (allowPrivate()) return;
  if (u.port && !['80', '443'].includes(u.port)) throw Object.assign(new Error('That port is not allowed.'), { status: 400 });
  const h = u.hostname.replace(/^\[|\]$/g, ''); if (/^localhost$|\.local$|\.internal$/i.test(h)) throw Object.assign(new Error('That address is not allowed.'), { status: 403 });
  const ips = net.isIP(h) ? [h] : (await dns.lookup(h, { all: true }).catch(() => { throw Object.assign(new Error('Could not find that website.'), { status: 502 }); })).map(x => x.address);
  if (!ips.length || ips.some(privateIp)) throw Object.assign(new Error('That address is not allowed.'), { status: 403 });
}
export async function safeFetch(url, { maxBytes = 3_000_000, timeout = 15000, redirects = 4 } = {}) {
  let u; try { u = new URL(url); } catch { throw Object.assign(new Error('Invalid address.'), { status: 400 }); }
  for (let i = 0; i <= redirects; i++) {
    await assertPublic(u); const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(u, { redirect: 'manual', signal: ctl.signal, headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5', 'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.6', 'Cache-Control': 'no-cache' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = new URL(r.headers.get('location'), u); continue; }
      const reader = r.body.getReader(); const chunks = []; let n = 0; for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > maxBytes) { ctl.abort(); throw Object.assign(new Error('The page is too large.'), { status: 413 }); } chunks.push(value); }
      const buf = Buffer.concat(chunks); const ct = r.headers.get('content-type') || ''; const cs = (ct.match(/charset=([\w-]+)/i) || [])[1] || (buf.slice(0, 600).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8'; let text; try { text = new TextDecoder(cs).decode(buf); } catch { text = buf.toString('utf8'); }
      return { status: r.status, contentType: ct, text, finalUrl: u.href };
    } catch (e) { if (e.status) throw e; throw Object.assign(new Error(ctl.signal.aborted ? 'The website took too long to respond.' : 'Could not reach the website.'), { status: 504 }); }
    finally { clearTimeout(t); }
  }
  throw Object.assign(new Error('Too many redirects.'), { status: 508 });
}

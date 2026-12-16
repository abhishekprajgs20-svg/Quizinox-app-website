// Loads API keys + settings: the ai-keys/ folder first, then environment variables. Nothing here is ever sent to the browser.
import fs from 'node:fs';
import path from 'node:path';
import { PROVIDERS, cleanModel } from './providers.js';
const ROOT = process.env.QX_ROOT || process.cwd();
const DIR = process.env.QX_KEYS_DIR || path.join(ROOT, 'ai-keys');
let cache = null, at = 0;
const looksReal = k => k.length >= 12 && !/^(paste|your|put|xxx|example|<)/i.test(k) && !/[<>]/.test(k);
export function load(force = false) {
  if (cache && !force && Date.now() - at < 60000) return cache;
  const keys = Object.fromEntries(Object.keys(PROVIDERS).map(p => [p, []])); const seen = new Set();
  const add = (p, key, label) => { key = String(key || '').trim().replace(/^["']|["']$/g, ''); if (!PROVIDERS[p] || !looksReal(key) || seen.has(p + key)) return; seen.add(p + key); const n = keys[p].length + 1; keys[p].push({ id: `${p}#${n}`, label: label || `${p} key ${n}`, key }); };
  try {
    for (const f of fs.readdirSync(DIR).sort()) {
      if (!/\.txt$/i.test(f)) continue; const p = (f.toLowerCase().match(/^[a-z]+/) || [''])[0]; if (!PROVIDERS[p]) continue;
      for (const raw of fs.readFileSync(path.join(DIR, f), 'utf8').split(/\r?\n/)) { const l = raw.trim(); if (!l || l.startsWith('#') || l.startsWith('//')) continue; const m = l.match(/^(.{1,40}?)\s*[|=]\s*(\S{12,})$/); if (m) add(p, m[2], m[1].trim()); else for (const part of l.split(/[\s,;]+/)) add(p, part); }
    }
  } catch { /* the folder may not exist */ }
  for (const p of Object.keys(PROVIDERS)) { const e = (process.env[p.toUpperCase() + '_API_KEYS'] || '') + ',' + (process.env[p.toUpperCase() + '_API_KEY'] || ''); e.split(/[\s,;]+/).forEach(k => add(p, k)); }
  let conf = {}; try { conf = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8')); } catch { /* optional */ }
  const models = {}; for (const p of Object.keys(PROVIDERS)) models[p] = cleanModel(process.env['QX_MODEL_' + p.toUpperCase()]) || cleanModel(conf.models?.[p]) || PROVIDERS[p].default;
  cache = { keys, models, mode: process.env.QX_MODE || conf.mode || 'multi', accessCode: String(process.env.QX_ACCESS_CODE || conf.accessCode || ''), perMinute: Number(conf.perMinute) || 40, perDay: Number(conf.perDay) || 2000, fetchPerMinute: Number(conf.fetchPerMinute) || 90, allowUserChoice: conf.allowUserChoice !== false, fallback: conf.fallback !== false, budgetMs: Number(process.env.QX_BUDGET_MS) || (process.env.VERCEL ? 55000 : 110000) };
  at = Date.now(); return cache;
}
export const providersWithKeys = c => Object.keys(c.keys).filter(p => c.keys[p].length);

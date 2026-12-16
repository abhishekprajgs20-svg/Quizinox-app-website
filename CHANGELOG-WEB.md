# 4.0.0 — website edition
New: server/ (key loader for ai-keys/ + env vars, per-key and per-provider rotation with cooldowns/fallback, Gemini + OpenAI-compatible + Anthropic callers,
speech→text, SSRF-safe page fetcher, access code, rate limits, same-origin check), api/ (Vercel functions), Node server with brotli/gzip + immutable caching,
service worker + manifest (PWA), vercel.json, render.yaml, ai-keys/ templates, scripts/selftest.mjs.
Client: ai.js server mode (no personal key needed, prefs per device, access code, usage log), Settings "Quizinox AI server" panel, /api/fetch proxy in net.js,
Gemini 3.5 models added to the model list, progressive loading of Current Affairs providers.
Removed (website repo only): Electron, Capacitor/Android build files, Windows build scripts.

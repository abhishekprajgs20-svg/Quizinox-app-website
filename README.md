# QUIZINOX — website edition

The full QUIZINOX app (quizzes, mock tests, OMR, analytics, UPSC Preparation Centre, Study Suite, Current Affairs, translator, AI tools…) as a **website**,
with a small server that holds your **AI API keys** — so visitors never need a key. Deploy on **Vercel** or **Render**.

```
ai-keys/      ← paste your Gemini / Groq (etc.) API keys here   (see ai-keys/README.md)
api/          ← Vercel serverless functions (AI chat, speech→text, page fetcher)
server/       ← the same code as a Node server (Render / VPS / local) + key rotation engine
src/, public/ ← the QUIZINOX web app (all features unchanged)
```

## 1) Add your keys
Open `ai-keys/gemini.txt` and `ai-keys/groq.txt`, paste **one key per line** (as many as you have).
Defaults are already set: Gemini → **gemini-3.5-flash**, Groq → **openai/gpt-oss-20b** (fast, low reasoning effort).
Rotation works like the app: every request goes to the least-used key; with Gemini **and** Groq present the server also alternates between the two
providers; rate-limited keys pause automatically and the next key/provider answers.

> ⚠ Keep the GitHub repo **private** if you commit the key files. Or don't commit keys at all: set the environment variables
> `GEMINI_API_KEYS=key1,key2` and `GROQ_API_KEYS=key1,key2` on Vercel/Render instead. For a public site also set `QX_ACCESS_CODE`
> (a password visitors enter once under Settings → AI) so strangers cannot use up your free quota.

## 2a) Deploy on Vercel
1. Push this folder to a (private) GitHub repo.
2. vercel.com → *Add New → Project* → import the repo. Framework is detected (Vite); nothing else to change. Deploy.
3. (Optional) *Settings → Environment Variables*: `GEMINI_API_KEYS`, `GROQ_API_KEYS`, `QX_ACCESS_CODE`.
   `vercel.json` already bundles `ai-keys/` into the functions and allows AI calls up to 60 s.

## 2b) Deploy on Render
1. Push to GitHub. render.com → *New + → Blueprint* → pick the repo (uses `render.yaml`), or *New + → Web Service* with
   Build `npm install && npm run build`, Start `npm start`.
2. Free instances sleep when idle (first visit after a pause takes ~30 s) — upgrade the plan for always-on.

## 3) In the website
* **Settings → AI → "Quizinox AI server"**: shows how many keys are ready, lets each visitor choose *Rotate across all AIs* or *Gemini first / Groq first*,
  pick a model per provider (or type a custom model), enter the access code, and **Test AI**. Nothing there reveals a key.
* **Settings → AI response log**: which AI/key/model answered each response (last 7 days, then auto-deleted).
* Visitors can still switch on *"Use my own API keys"* (advanced) — then the original per-device key system is used.

## Run locally
```
npm install
npm run build
npm start            # http://localhost:3000  (website + API)
npm test             # self-test of the server with fake Gemini/Groq (26 checks)
```
(`npm run dev` runs only the front end with hot reload and forwards `/api` to `npm start`.)

## Good to know
* **Data stays in each visitor's browser** (quizzes, notes, progress) — like the app. Use Settings → Backup to move data between devices.
* **Current Affairs / article reader:** browsers cannot read other news sites directly, so the server fetches feeds and articles for visitors
  (`/api/fetch`, SSRF-protected, rate-limited). The Hindu/PIB may still block some hosting IPs or change their pages.
* **Voice typing:** uses the browser speech API where available, otherwise records and transcribes through the server (Gemini / Groq Whisper).
* **Translator:** runs in the visitor's browser (no server involved) — same fast process as the app.
* Rotation state lives in server memory: on Vercel each warm instance rotates independently; on Render (one process) it is exact.
* It installs as an app (PWA: “Add to Home screen”) and caches its files for fast repeat visits.
* Windows/Android app packaging was removed from this repo on purpose — it is the website version. All feature docs: `docs/APP-FEATURES.md`.

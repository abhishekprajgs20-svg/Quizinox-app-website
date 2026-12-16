# ai-keys/ — where the AI API keys live

Put your keys in plain text files in this folder. They stay on the **server** and are never sent to the browser,
so visitors never need an API key.

| File | Provider |
|---|---|
| `gemini.txt` | Google Gemini |
| `groq.txt` | Groq |
| `openrouter.txt`, `mistral.txt`, `cerebras.txt`, `huggingface.txt`, `openai.txt`, `anthropic.txt`, `deepseek.txt` | optional extra providers |

* One key per line. `#` starts a comment. Optional label: `Account 2 = <key>`.
* You may also split keys over several files (`gemini-2.txt`, `gemini_backup.txt`) — any `.txt` file that starts with a provider name is read.
* **Rotation:** every request goes to the lightest-used key; with Gemini **and** Groq present the server alternates between the two
  providers too. Rate-limited or rejected keys are paused automatically, and the next key/provider answers instead.
* `config.json`: default mode (`multi` = rotate everything), default models (`gemini-3.5-flash`, `openai/gpt-oss-20b`),
  optional `accessCode` (a password visitors must enter) and rate limits. Visitors can still pick another model in the site's Settings → AI
  (`allowUserChoice`: false locks it).

## ⚠ Security
* Keep your GitHub repository **private** if the key files are committed (Vercel/Render deploy from git).
* Safer alternative: do not commit keys — set environment variables on the host instead:
  `GEMINI_API_KEYS=key1,key2` and `GROQ_API_KEYS=key1,key2` (works on both Vercel and Render).
* For a public website set `QX_ACCESS_CODE` (or `accessCode` in config.json) so strangers cannot spend your free quota.

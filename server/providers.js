// AI providers the server can talk to. Add keys for any of them in the ai-keys/ folder (see ai-keys/README.md).
export const PROVIDERS = {
  gemini: { name: 'Google Gemini', kind: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', default: 'gemini-3.5-flash', chain: ['gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'] },
  groq: { name: 'Groq', kind: 'openai', base: 'https://api.groq.com/openai/v1', json: true, default: 'openai/gpt-oss-20b', chain: ['openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b'] },
  openrouter: { name: 'OpenRouter', kind: 'openai', base: 'https://openrouter.ai/api/v1', default: 'meta-llama/llama-3.3-70b-instruct:free', chain: ['meta-llama/llama-3.3-70b-instruct:free', 'openai/gpt-oss-20b:free'] },
  mistral: { name: 'Mistral', kind: 'openai', base: 'https://api.mistral.ai/v1', json: true, default: 'mistral-small-latest', chain: ['mistral-small-latest', 'open-mistral-nemo'] },
  cerebras: { name: 'Cerebras', kind: 'openai', base: 'https://api.cerebras.ai/v1', json: true, default: 'llama-3.3-70b', chain: ['llama-3.3-70b', 'gpt-oss-120b', 'llama3.1-8b'] },
  huggingface: { name: 'Hugging Face', kind: 'openai', base: 'https://router.huggingface.co/v1', default: 'meta-llama/Llama-3.3-70B-Instruct', chain: ['meta-llama/Llama-3.3-70B-Instruct'] },
  openai: { name: 'OpenAI', kind: 'openai', base: 'https://api.openai.com/v1', json: true, default: 'gpt-4o-mini', chain: ['gpt-4o-mini'] },
  anthropic: { name: 'Anthropic', kind: 'anthropic', base: 'https://api.anthropic.com/v1', default: 'claude-haiku-4-5', chain: ['claude-haiku-4-5'] },
  deepseek: { name: 'DeepSeek', kind: 'openai', base: 'https://api.deepseek.com/v1', json: true, default: 'deepseek-chat', chain: ['deepseek-chat'] },
};
/** Base URL (can be overridden with QX_BASE_<PROVIDER> — used by the self-test). */
export const baseOf = id => process.env['QX_BASE_' + id.toUpperCase()] || PROVIDERS[id].base;
export const cleanModel = m => (typeof m === 'string' && /^[A-Za-z0-9._:/\-]{1,90}$/.test(m.trim()) ? m.trim() : '');

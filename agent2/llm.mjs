// Free LLM endpoint (pollinations). Returns parsed JSON or throws; callers log a fallback honestly, never silently.
import { capBytes } from './lib.mjs'; import fs from 'fs';
export async function askJson(model, system, user) {
  const url = process.env.LLM_URL || 'https://text.pollinations.ai/openai';
  let r;
  for (let a = 0; a < 2; a++) {
    r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(process.env.LLM_KEY_FILE ? { authorization: 'Bearer ' + fs.readFileSync(process.env.LLM_KEY_FILE, 'utf8').trim() } : {}) }, signal: AbortSignal.timeout(60000), body: JSON.stringify({ model, temperature: 0, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
    if (r.status !== 402 && r.status !== 429) break; await new Promise((x) => setTimeout(x, 47000));
  }
  if (!r.ok) throw new Error('llm http ' + r.status);
  const j = await r.json(); const txt = j.choices[0].message.content;
  const o = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
  return { o, model: String(j.model || model).replace(/[^\w.:\/-]/g, '').slice(0, 40) };
}
export { capBytes };

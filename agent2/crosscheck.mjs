// Third, advisory cross-check of the V4 quorum swap by a different model family (glm-5.3-flash via a third-party API endpoint).
// Not a signer, not required by the guard. Same system prompt as the analysts. Logged to the analyst HCS topic as t:'crosscheck'.
// KEYS=... KLT_KEY_FILE=... node agent2/crosscheck.mjs
import fs from 'fs';
import { provider, loadKeys, hcsWrite, topics, capBytes } from './lib.mjs';
import { riskB } from './analyst.mjs';
const MODEL = 'glm-5.3-flash'; const q = JSON.parse(fs.readFileSync(new URL('../evidence/quorum-v4.json', import.meta.url)));
const keys = loadKeys(); const p = provider(); const AMOUNT = 10_000_000n, RISK_A = 30; const why = 'operator-initiated demo swap, small size, within mandate limits';
const rb = await riskB(p, AMOUNT);
const sysPrompt = 'You are an independent risk analyst for a DeFi vault guard (testnet demo). Mandate: risk scores must be below 70, executor and analyst risk within 15 of each other, price impact small. Approve when the swap is within that mandate; reject only for a concrete safety problem you can name. Reply ONLY JSON {"approve":boolean,"why":string(<120 chars)}.';
const usr = `Swap ${AMOUNT} base units of WHBAR (8 decimals, that is 0.1 WHBAR) to SAUCE on SaucerSwap V2, testnet. Pool price impact ${rb.impact}. Executor risk ${RISK_A}, own risk ${rb.score}. Executor reasoning: ${why}`;
const key = fs.readFileSync(process.env.KLT_KEY_FILE, 'utf8').trim();
const r = await fetch('https://api.kelontongai.id/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(90000), body: JSON.stringify({ model: MODEL, temperature: 0, max_tokens: 1500, messages: [{ role: 'system', content: sysPrompt }, { role: 'user', content: usr }] }) });
const raw = await r.text(); if (!r.ok) { console.log('http', r.status, raw.slice(0, 200)); process.exit(1); }
const j = JSON.parse(raw); const t = j.choices[0].message.content || ''; const o = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
const A = (b) => hcsWrite({ topic: topics.topicAnalyst, payerId: '0.0.11725140', payerKeyHex: keys.analyst.privateKey, logKeyHex: keys.logA.privateKey }, b);
const log = await A({ t: 'crosscheck', v: 4, by: 'crosscheck-glm', advisory: true, guard: q.guard, decisionHash: q.decisionHash, swapTx: q.tx, verdict: o.approve ? 'approve' : 'reject', llm: { model: j.model || MODEL, via: 'KelontongAI reseller API', why: capBytes(String(o.why || ''), 100) } });
const out = { model: j.model || MODEL, requested: MODEL, via: 'api.kelontongai.id (reseller; upstream operator not independently verified)', verdict: o.approve ? 'approve' : 'reject', why: o.why, usage: j.usage, hcsSeq: log.seq, hcsTx: log.tx || log.txId, decisionHash: q.decisionHash, swapTx: q.tx, note: 'Advisory third reviewer run after the swap on the same inputs; not a signer. Same operator and script.' };
fs.writeFileSync(new URL('../evidence/crosscheck-glm.json', import.meta.url), JSON.stringify(out, null, 2)); console.log(JSON.stringify(out));

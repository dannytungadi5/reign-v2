// One unforced scheduled decision cycle (testnet only, agent testnet key only, never forces amount or risk).
// KEYS=... node agent2/scheduled.mjs [--log-hold-seq N]   Appends to evidence/scheduler-log.json
import fs from 'fs'; import { execFileSync } from 'child_process';
import { cycle } from './cycle.mjs';
const F = new URL('../evidence/scheduler-log.json', import.meta.url);
const log = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : { note: 'Unforced decisions of the scheduled agent (no --force-amount, no --force-risk). Testnet only.', runs: [] };
const i = process.argv.indexOf('--attach-seq'); let r;
if (i >= 0) r = { result: 'hold', log: { seq: Number(process.argv[i + 1]) }, riskA: null, why: 'attached from a manual run of the same unforced script' };
else r = await cycle({ dry: false, forceAmount: null });
const e = { at: new Date().toISOString(), result: r.result, riskA: r.riskA ?? null, why: String(r.why || r.failed || '').slice(0, 160), seqE: r.log?.seq ?? r.seqE?.proposal ?? null, tx: r.tx || null, forced: false };
if (r.result === 'hold' && e.seqE) { try { const o = execFileSync('node', [new URL('./review-hold.mjs', import.meta.url).pathname, String(e.seqE)], { env: process.env, encoding: 'utf8' }); e.review = o.trim().slice(-200); } catch (x) { e.review = 'review failed: ' + String(x.message).slice(0, 80); } }
if (r.result === 'hold-analyst-rejected') e.review = 'analyst rejected';
if (r.result === 'executed') { e.seqA = r.seqA; e.seqEResult = r.seqE?.result; e.amountOut = r.amountOut; }
log.runs.push(e); fs.writeFileSync(F, JSON.stringify(log, null, 2)); console.log(JSON.stringify(e)); process.exit(0);

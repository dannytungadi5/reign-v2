// Analyst review of an executor HOLD. node agent2/review-hold.mjs <seqE> [--dry]
// The analyst re-derives its own risk from on-chain pool quotes, recomputes the reasoningHash from the HCS record, and logs agree/disagree on topic A.
// A HOLD moves no funds, so there is no EIP-712 signature: the log message is authored by the analyst account and topic key.
import { provider, loadKeys, hcsWrite, topics, readTopic, capBytes } from './lib.mjs';
import { riskB } from './analyst.mjs'; import { traceHash } from './trace.mjs';
const seqE = Number(process.argv[2]); const dry = process.argv.includes('--dry');
const E = await readTopic(topics.topicExecutor); const m = E.find((x) => x.seq === seqE); if (!m) throw new Error('no such seq on topic E');
const h = JSON.parse(m.raw); if (h.t !== 'hold' || !h.reasoningHash) throw new Error('seq ' + seqE + ' is not a traced hold');
const rh = traceHash({ why: h.why, model: h.model, riskA: h.riskA, dataA: h.dataA });
const rb = await riskB(provider(), 10_000_000n);
const reasons = []; if (rh !== h.reasoningHash) reasons.push('reasoningHash does not match the published record');
if (Math.abs(rb.score - Number(h.riskA)) > 40) reasons.push('own risk differs strongly from executor risk (informational)');
const body = { t: 'hold-review', v: 2, crossRef: { topic: topics.topicExecutor, seq: seqE }, reasoningHash: h.reasoningHash, verdict: rh === h.reasoningHash ? 'agree' : 'disagree', riskB: rb.score, riskA: h.riskA, why: capBytes(reasons.join('; ') || 'hold is within mandate; reasoning record matches its hash; no funds moved', 100) };
console.log(JSON.stringify(body)); if (dry) process.exit(0);
const keys = loadKeys(); const log = await hcsWrite({ topic: topics.topicAnalyst, payerId: '0.0.11725140', payerKeyHex: keys.analyst.privateKey, logKeyHex: keys.logA.privateKey }, body); console.log(JSON.stringify(log)); process.exit(0);

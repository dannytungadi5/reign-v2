// 2-of-2 analyst quorum demo, run B: analyst 1 = deepseek-v4.1-flash (third-party API endpoint), analyst 2 = nemotron (NVIDIA). KLT_KEY_FILE needed.
// 2-of-2 analyst quorum demo on ReignGuardV4 (Hedera testnet). Operator-triggered, honest labels.
// KEYS=... NVIDIA_KEY_FILE=... node agent2/quorum.mjs
// executor risk is forced (30) and amount fixed: this shows the quorum, not market judgement.
import { ethers } from 'ethers'; import fs from 'fs';
import { provider, loadKeys, quote, hcsWrite, topics, capBytes, T, GP } from './lib.mjs';
import { riskB } from './analyst.mjs'; import { askJson } from './llm.mjs'; import { traceHash } from './trace.mjs';
const dq = JSON.parse(fs.readFileSync(new URL('../deployment-quorum.json', import.meta.url))); const GUARD = dq.guard;
const abi = JSON.parse(fs.readFileSync(new URL('../artifacts/contracts/ReignGuardV4.sol/ReignGuardV4.json', import.meta.url))).abi;
const NV_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
async function klt(system, user) {
  const key = fs.readFileSync(process.env.KLT_KEY_FILE, 'utf8').trim();
  const r = await fetch('https://api.kelontongai.id/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(90000), body: JSON.stringify({ model: 'deepseek-v4.1-flash', temperature: 0, max_tokens: 1500, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
  if (!r.ok) throw new Error('klt http ' + r.status); const j = await r.json(); const t = j.choices[0].message.content || '';
  return { o: JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)), model: j.model };
}
async function nvidia(system, user) {
  const key = fs.readFileSync(process.env.NVIDIA_KEY_FILE, 'utf8').trim();
  const r = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(90000), body: JSON.stringify({ model: NV_MODEL, temperature: 0, max_tokens: 2500, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
  if (!r.ok) throw new Error('nvidia http ' + r.status); const j = await r.json(); const t = j.choices[0].message.content || '';
  return { o: JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)), model: j.model };
}
const keys = loadKeys(); const p = provider(); const agent = new ethers.Wallet(keys.agent.privateKey, p);
const w1 = new ethers.Wallet(keys.analyst.privateKey), w2 = new ethers.Wallet(keys.analyst2.privateKey);
const g = new ethers.Contract(GUARD, abi, agent); const out = { guard: GUARD };
const AMOUNT = 10_000_000n, RISK_A = 30; const why = 'operator-initiated demo swap, small size, within mandate limits'; const model = 'operator';
const nonce = await g.nextNonce(); const qt = await quote(p, AMOUNT); const minOut = qt * 985n / 1000n; const now = BigInt((await p.getBlock('latest')).timestamp);
const action = { router: T.ROUTER, tokenIn: T.WHBAR, tokenOut: T.SAUCE, fee: 3000, amountIn: AMOUNT, minOut, riskScore: BigInt(RISK_A), reasoningHash: traceHash({ why, model, riskA: RISK_A, dataA: 'operator' }), nonce, deadline: now + 900n };
const dh = await g.decisionHash(action);
const E = (b) => hcsWrite({ topic: topics.topicExecutor, payerId: '0.0.11725082', payerKeyHex: keys.agent.privateKey, logKeyHex: keys.logE.privateKey }, b);
const A = (b) => hcsWrite({ topic: topics.topicAnalyst, payerId: '0.0.11725140', payerKeyHex: keys.analyst.privateKey, logKeyHex: keys.logA.privateKey }, b);
const prop = await E({ t: 'proposal', v: 4, guard: GUARD, nonce: Number(nonce), decisionHash: dh, amountIn: AMOUNT.toString(), minOut: minOut.toString(), riskA: RISK_A, dataA: 'operator', model, why }); out.proposalSeq = prop.seq;
const rb = await riskB(p, AMOUNT); const expiry = BigInt((await p.getBlock('latest')).timestamp) + 600n;
const sysPrompt = 'You are an independent risk analyst for a DeFi vault guard (testnet demo). Mandate: risk scores must be below 70, executor and analyst risk within 15 of each other, price impact small. Approve when the swap is within that mandate; reject only for a concrete safety problem you can name. Reply ONLY JSON {"approve":boolean,"why":string(<120 chars)}.';
const usr = `Swap ${AMOUNT} base units of WHBAR (8 decimals, that is 0.1 WHBAR) to SAUCE on SaucerSwap V2, testnet. Pool price impact ${rb.impact}. Executor risk ${RISK_A}, own risk ${rb.score}. Executor reasoning: ${why}`;
const dom = { name: 'ReignGuardV4', version: '4', chainId: 296, verifyingContract: GUARD }; const TY = { AnalystApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'riskScore', type: 'uint256' }, { name: 'expiry', type: 'uint256' }] };
const checks = (floorOk) => { const r = []; if (!floorOk) r.push('minOut too loose'); if (rb.score >= 70) r.push('risk>=70'); if (Math.abs(rb.score - RISK_A) > 15) r.push('divergence>15'); return r; };
const floorOk = minOut >= (rb.quote * 985n / 1000n) * 99n / 100n;
const ap = {}; const logs = {};
for (const [id, w, ask, provName] of [['analyst1', w1, () => klt(sysPrompt, usr), 'api.kelontongai.id (reseller; upstream operator not independently verified)'], ['analyst2', w2, () => nvidia(sysPrompt, usr), 'integrate.api.nvidia.com (NVIDIA API)']]) {
  let llm; try { const r = await ask(); llm = { model: r.model, provider: provName, verdict: r.o.approve ? 'approve' : 'reject', why: capBytes(String(r.o.why || ''), 100) }; } catch (e) { llm = { model: 'unavailable', provider: provName, verdict: 'n/a', why: String(e.message).slice(0, 40) }; }
  const reasons = checks(floorOk); if (llm.verdict !== 'approve') reasons.push('llm ' + llm.verdict);
  const okk = reasons.length === 0; const sig = okk ? await w.signTypedData(dom, TY, { decisionHash: dh, riskScore: rb.score, expiry }) : null;
  const body = { t: 'analysis', v: 4, by: id, signer: w.address, guard: GUARD, crossRef: { topic: topics.topicExecutor, seq: prop.seq }, decisionHash: dh, verdict: okk ? 'approve' : 'reject', riskB: rb.score, expiry: Number(expiry), why: reasons.join('; ').slice(0, 80), llm, sig };
  logs[id] = await A(body); ap[id] = { risk: BigInt(rb.score), expiry, sig }; out[id] = { verdict: body.verdict, llm, seqA: logs[id].seq, signer: w.address };
  if (!okk) { out.result = 'rejected-by-' + id; console.log(JSON.stringify(out, null, 1)); process.exit(0); }
}
// 1-of-2: the second slot carries the FIRST analyst's key again (one key cannot be two analysts). Sent for real with a fixed gas limit.
const bad = { risk: BigInt(rb.score), expiry, sig: await w1.signTypedData(dom, TY, { decisionHash: dh, riskScore: rb.score, expiry }) };
const refTx = await g.execute(action, ap.analyst1, bad, 0, '0x', { gasLimit: 600000n, gasPrice: GP }).catch((e) => e); const refHash = refTx.hash || refTx.transaction?.hash || null;
let refRc = null; try { refRc = refTx.wait ? await refTx.wait() : null; } catch (e) { refRc = e.receipt || null; }
out.oneOfTwo = { tx: refHash, status: refRc ? refRc.status : 'n/a', gasUsed: refRc ? refRc.gasUsed.toString() : null, expected: 'revert analyst2 sig' };
// 2-of-2 for real
const est = await g.execute.estimateGas(action, ap.analyst1, ap.analyst2, 0, '0x', { gasPrice: GP });
const tx = await g.execute(action, ap.analyst1, ap.analyst2, 0, '0x', { gasLimit: est * 115n / 100n, gasPrice: GP }); const rc = await tx.wait();
const ev = rc.logs.map((l) => { try { return g.interface.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
const res = await E({ t: 'result', v: 4, guard: GUARD, nonce: Number(nonce), decisionHash: dh, crossRef: { topic: topics.topicAnalyst, seqs: [logs.analyst1.seq, logs.analyst2.seq] }, tx: tx.hash, amountOut: ev?.args.amountOut.toString(), status: rc.status });
out.result = 'executed'; out.tx = tx.hash; out.amountOut = ev?.args.amountOut.toString(); out.resultSeq = res.seq; out.decisionHash = dh; out.effectiveRisk = ev?.args.effectiveRisk.toString();
console.log(JSON.stringify(out, null, 1)); process.exit(0);

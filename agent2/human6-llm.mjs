// V6 LLM-decided variant of human6.mjs (same contract code as V5; analyst 2 is run by a second party with their own key, code, model and HCS topic). Operator-triggered, honest labels.
//  node agent2/human6.mjs propose | collect | execute. KEYS=... NVIDIA_KEY_FILE=... node agent2/human5.mjs request   -> evidence/pending-human-v6-llm.json (public data; the owner signs it on the sign page)
//  KEYS=... node agent2/human5.mjs execute <humanSignature>      <sig1> <sig2> -> one real refusal with only human 1, then the real execute with both humans
import { ethers } from 'ethers'; import fs from 'fs';
import { provider, loadKeys, hcsWrite, topics, capBytes, T, GP, quote } from './lib.mjs';
import { riskBMarket as riskB } from './analyst.mjs'; import { fetchLiveData } from './data.mjs'; import { computeRisk } from './risk.mjs'; import { askJson } from './llm.mjs'; import { traceHash } from './trace.mjs';
const dq = JSON.parse(fs.readFileSync(new URL('../deployment-v6.json', import.meta.url))); const GUARD = dq.guard;
const abi = JSON.parse(fs.readFileSync(new URL('../artifacts/contracts/ReignGuardV5.sol/ReignGuardV5.json', import.meta.url))).abi;
const F = new URL('../evidence/pending-human-v6-llm.json', import.meta.url); const [cmd, arg] = process.argv.slice(2);
const keys = loadKeys(); const p = provider(); const agent = new ethers.Wallet(keys.agent.privateKey, p); const g = new ethers.Contract(GUARD, abi, agent);
const E = (b) => hcsWrite({ topic: topics.topicExecutor, payerId: '0.0.11725082', payerKeyHex: keys.agent.privateKey, logKeyHex: keys.logE.privateKey }, b);
const A = (b) => hcsWrite({ topic: topics.topicAnalyst, payerId: '0.0.11725140', payerKeyHex: keys.analyst.privateKey, logKeyHex: keys.logA.privateKey }, b);
const dom = { name: 'ReignGuardV5', version: '5', chainId: 296, verifyingContract: GUARD };
const TY = { AnalystApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'riskScore', type: 'uint256' }, { name: 'expiry', type: 'uint256' }] };
const HTY = { HumanApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'expiry', type: 'uint256' }] };
const NV_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
async function nvidia(system, user) {
  const key = fs.readFileSync(process.env.NVIDIA_KEY_FILE, 'utf8').trim();
  const r = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(90000), body: JSON.stringify({ model: NV_MODEL, temperature: 0, max_tokens: 2500, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
  if (!r.ok) throw new Error('nvidia http ' + r.status); const j = await r.json(); const t = j.choices[0].message.content || '';
  return { o: JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)), model: j.model };
}
if (cmd === 'propose') {
  // Publishes the proposal and the full action (so an outside analyst can recompute the hash), then analyst 1 (ours) signs.
  // LLM-decided variant: the executor LLM chooses the amount under the written mandate; the market risk score is NOT forced. Humans are available for amounts above the autonomous threshold.
  const DL_MIN = Number(process.env.DEADLINE_MIN || 25), HU_MIN = Number(process.env.HUMAN_MIN || 20); const thr = await g.approvalThreshold(); const maxPer = await g.maxPerAction(); const riskMax = await g.riskThreshold();
  const a2 = await g.analyst2(); if (!process.env.ANALYST2_TOPIC && !process.env.DRY) throw new Error('set ANALYST2_TOPIC (the second party topic id)');
  const wbal = await new ethers.Contract(T.WHBAR, ['function balanceOf(address) view returns (uint256)'], p).balanceOf(GUARD); const sbal = await new ethers.Contract(T.SAUCE, ['function balanceOf(address) view returns (uint256)'], p).balanceOf(GUARD);
  const mkt = computeRisk(await fetchLiveData()); const RISK_A = mkt.score;
  const q1 = await quote(p, 100000000n); const sauceVal = q1 > 0n ? sbal * 100000000n / q1 : 0n; const pct = Number(sauceVal * 10000n / (wbal + sauceVal)) / 100;
  const MANDATE = 'Mandate: keep a small SAUCE position (target about 60% of the vault by value, never more) and otherwise hold WHBAR. Buy toward the target in steps, smaller as the risk score rises. Hold if risk is at or above the risk limit or the position is at target. Up to the autonomous cap the agent may act alone; above it a human approval is available now, so the cap per action applies.';
  const dec = await askJson(process.env.EXEC_MODEL || 'openai', 'You size a guarded WHBAR->SAUCE swap for a vault under a written mandate. ' + MANDATE + ' Reply ONLY JSON {"amount":integer tinybar,"reasoning":string}. amount 0 means hold.', `Market risk score ${RISK_A}/100 (flags ${mkt.flags}). Cap per action ${maxPer}, autonomous cap ${thr}, risk limit ${riskMax}. Guard WHBAR balance ${wbal} tinybar. Guard SAUCE worth about ${sauceVal} tinybar. Current SAUCE allocation ${pct}% of vault value (target 60%).`);
  let AMOUNT = BigInt(Math.floor(Number(dec.o.amount))); const why = capBytes(String(dec.o.reasoning || ''), 160); const model = dec.model;
  console.log('LLM decision: amount ' + AMOUNT + ' model ' + model + ' riskA ' + RISK_A + ' why: ' + why);
  if (AMOUNT <= 0n) { console.log('LLM chose HOLD: stop, nothing sent'); process.exit(4); } if (AMOUNT > maxPer) AMOUNT = maxPer; if (AMOUNT > wbal) { console.log('amount above guard balance: stop'); process.exit(4); }
  const needsHuman = AMOUNT > thr;
  if (process.env.DRY) { const rb0 = await riskB(p, AMOUNT); console.log('DRY: riskB ' + rb0.score + ' impact ' + rb0.impact + ' divergence ' + Math.abs(rb0.score - RISK_A) + ' pool ' + rb0.poolScore + ' market ' + rb0.marketScore + ' (guard limit 15); nothing sent'); process.exit(0); }
  const nonce = await g.nextNonce(); const now = BigInt((await p.getBlock('latest')).timestamp);
  { const wb = new ethers.Contract(T.WHBAR, ['function balanceOf(address) view returns (uint256)'], p); const gb = await wb.balanceOf(GUARD); const sp = await g.spentInWindow(); const md = await g.maxPerDay(); const ah = await p.getBalance(agent.address); console.log('pre-flight: guard WHBAR ' + gb + ' needs ' + AMOUNT + '; spent in window ' + sp + ' of ' + md + '; agent HBAR ' + ethers.formatEther(ah));
    if (gb < AMOUNT) throw new Error('pre-flight: guard WHBAR balance below amount, top up first'); if (sp + AMOUNT > md) throw new Error('pre-flight: daily limit would be exceeded'); if (ah < ethers.parseEther('6')) throw new Error('pre-flight: agent HBAR below 6 (gas limit for the swap needs about 4.3 HBAR free)'); }
  { const mj = await (await fetch('https://testnet.mirrornode.hedera.com/api/v1/blocks?limit=1&order=desc')).json(); const mt = Number(String(mj.blocks[0].timestamp.to).split('.')[0]); const skew = Math.abs(mt - Number(now)); console.log('clock check: rpc block ' + now + ' vs mirror ' + mt + ' skew ' + skew + 's'); if (skew > 60) throw new Error('rpc time and mirror time differ by more than 60 s'); if (DL_MIN > 30) throw new Error('DEADLINE_MIN must be <= 30 (second party refuses longer deadlines)'); } const qt = await quote(p, AMOUNT); const minOut = qt * 985n / 1000n;
  const action = { router: T.ROUTER, tokenIn: T.WHBAR, tokenOut: T.SAUCE, fee: 3000, amountIn: AMOUNT, minOut, riskScore: BigInt(RISK_A), reasoningHash: traceHash({ why, model, riskA: RISK_A, dataA: 'live' }), nonce, deadline: now + BigInt(DL_MIN) * 60n };
  const dh = await g.decisionHash(action); const act = Object.fromEntries(Object.entries(action).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v]));
  const prop = await E({ t: 'proposal', v: 6, guard: GUARD, nonce: Number(nonce), decisionHash: dh, amountIn: AMOUNT.toString(), minOut: minOut.toString(), riskA: RISK_A, dataA: 'live', model, why, needsHuman, forced: false, decidedBy: 'executor LLM' });
  const actMsg = await E({ t: 'action', v: 6, guard: GUARD, decisionHash: dh, crossRef: { topic: topics.topicExecutor, seq: prop.seq }, action: act });
  const rb = await riskB(p, AMOUNT); const expiry = now + BigInt(DL_MIN) * 60n; const humanExpiry = Number(now) + HU_MIN * 60;
  const sysPrompt = 'You are a risk analyst for a DeFi vault guard (testnet demo). Mandate: risk scores must be below 70, executor and analyst risk within 15 of each other, price impact small. Approve when the swap is within that mandate; reject only for a concrete safety problem you can name. Reply ONLY JSON {"approve":boolean,"why":string(<120 chars)}.';
  const usr = `Swap ${AMOUNT} base units of WHBAR (8 decimals, that is ${Number(AMOUNT) / 1e8} WHBAR) to SAUCE on SaucerSwap V2, testnet. Pool price impact ${rb.impact}. Executor risk ${RISK_A}, own risk ${rb.score}. Executor reasoning: ${why}. ${needsHuman ? 'This amount is above the autonomous threshold, so a human must also sign.' : 'This amount is within the autonomous threshold, no human signature is needed.'}`;
  const floorOk = minOut >= (rb.quote * 985n / 1000n) * 99n / 100n; const w = new ethers.Wallet(keys.analyst.privateKey); let llm;
  try { const r = await askJson(process.env.ANALYST_MODEL || 'openai-fast', sysPrompt, usr); llm = { model: r.model, verdict: r.o.approve ? 'approve' : 'reject', why: capBytes(String(r.o.why || ''), 100) }; } catch (e) { llm = { model: 'unavailable', verdict: 'n/a', why: String(e.message).slice(0, 40) }; }
  const reasons = []; if (!floorOk) reasons.push('minOut too loose'); if (rb.score >= 70) reasons.push('risk>=70'); if (Math.abs(rb.score - RISK_A) > 15) reasons.push('divergence>15'); if (llm.verdict !== 'approve') reasons.push('llm ' + llm.verdict);
  const okk = reasons.length === 0; const sig = okk ? await w.signTypedData(dom, TY, { decisionHash: dh, riskScore: rb.score, expiry }) : null;
  const l1 = await A({ t: 'analysis', v: 6, by: 'analyst1', signer: w.address, guard: GUARD, crossRef: { topic: topics.topicExecutor, seq: prop.seq }, decisionHash: dh, verdict: okk ? 'approve' : 'reject', riskB: rb.score, expiry: Number(expiry), why: reasons.join('; ').slice(0, 80), llm, sig });
  if (!okk) { console.log('analyst 1 rejected', reasons, llm); process.exit(1); }
  const P = { guard: GUARD, chainId: 296, action: act, decisionHash: dh, analystRisk: rb.score, analyst1: { risk: rb.score, expiry: Number(expiry), sig, seq: l1.seq, model: llm.model }, humanExpiry, seqE: prop.seq, seqAction: actMsg.seq, analyst2Address: a2, analyst2Topic: process.env.ANALYST2_TOPIC, threshold: thr.toString() };
  fs.writeFileSync(F, JSON.stringify(P, null, 2)); console.log(JSON.stringify({ dh, seqE: prop.seq, seqAction: actMsg.seq, seqA1: l1.seq, analyst2Needs: { address: a2, topic: P.analyst2Topic } }));
} else if (cmd === 'collect') {
  // Reads the second party's verdict from THEIR topic (public mirror node), checks the signature recovers to guard.analyst2(), then the real no-human refusal and the request file for the humans.
  const P = JSON.parse(fs.readFileSync(F)); const a2 = ethers.getAddress(await g.analyst2()); const M = 'https://testnet.mirrornode.hedera.com/api/v1';
  const j = await (await fetch(`${M}/topics/${P.analyst2Topic}/messages?limit=100&order=desc`)).json(); let m2 = null;
  for (const m of j.messages || []) { try { const o = JSON.parse(Buffer.from(m.message, 'base64').toString()); if (o.t === 'analysis' && o.decisionHash === P.decisionHash) { m2 = { o, seq: Number(m.sequence_number) }; break; } } catch {} }
  if (!m2) { console.log('no analysis for this decision hash on topic ' + P.analyst2Topic + ' yet'); process.exit(3); }
  if (m2.o.verdict !== 'approve') { console.log('analyst 2 REJECTED: ' + String(m2.o.why).slice(0, 120) + ' (this is a valid outcome: the guard cannot run this swap)'); fs.writeFileSync(new URL('../evidence/analyst2-reject-v6.json', import.meta.url), JSON.stringify({ decisionHash: P.decisionHash, topic: P.analyst2Topic, seq: m2.seq, verdict: m2.o }, null, 2)); process.exit(4); }
  const rec = ethers.verifyTypedData(dom, TY, { decisionHash: P.decisionHash, riskScore: m2.o.riskB, expiry: m2.o.expiry }, m2.o.sig);
  if (rec !== a2) { console.log('analyst 2 signature does not recover to guard.analyst2()', rec, a2); process.exit(1); }
  if (Math.abs(m2.o.riskB - Number(P.action.riskScore)) > 15) { console.log('divergence > 15'); process.exit(1); }
  const ap2 = { risk: m2.o.riskB, expiry: m2.o.expiry, sig: m2.o.sig, seq: m2.seq, model: m2.o.model || null, topic: P.analyst2Topic };
  const action = { ...P.action, amountIn: BigInt(P.action.amountIn), minOut: BigInt(P.action.minOut), riskScore: BigInt(P.action.riskScore), nonce: BigInt(P.action.nonce), deadline: BigInt(P.action.deadline) };
  if (BigInt(P.action.amountIn) <= BigInt(P.threshold)) { fs.writeFileSync(F, JSON.stringify({ ...P, analyst2: ap2, models: [P.analyst1.model, ap2.model || 'not stated by analyst 2'], auto: true }, null, 2)); console.log(JSON.stringify({ dh: P.decisionHash, analyst2Seq: m2.seq, auto: true, note: 'amount within the autonomous cap: both analysts approved, no human needed' })); process.exit(0); }
  const noH = await g.execute(action, { risk: BigInt(P.analyst1.risk), expiry: BigInt(P.analyst1.expiry), sig: P.analyst1.sig }, { risk: BigInt(ap2.risk), expiry: BigInt(ap2.expiry), sig: ap2.sig }, 0, '0x', '0x', { gasLimit: 700000n, gasPrice: GP }).catch((e) => e);
  let rc0 = null; try { rc0 = noH.wait ? await noH.wait() : null; } catch (e) { rc0 = e.receipt || null; }
  const req = { ...P, models: [P.analyst1.model, ap2.model || 'not stated by analyst 2'], humanSigner: await g.humanSigner(), humanSigner2: await g.humanSigner2(), analyst2: ap2, noHumanRefusal: { tx: noH.hash || noH.transaction?.hash || null, status: rc0 ? rc0.status : 'n/a', gasUsed: rc0 ? rc0.gasUsed.toString() : null } };
  fs.writeFileSync(F, JSON.stringify(req, null, 2)); console.log(JSON.stringify({ dh: P.decisionHash, analyst2Seq: m2.seq, noHuman: req.noHumanRefusal }));
} else if (cmd === 'execute') {
  const sig1 = process.argv[3], sig2 = process.argv[4];
  const req = JSON.parse(fs.readFileSync(F)); const a = req.action; const act = { ...a, amountIn: BigInt(a.amountIn), minOut: BigInt(a.minOut), riskScore: BigInt(a.riskScore), nonce: BigInt(a.nonce), deadline: BigInt(a.deadline) };
  const r1 = ethers.verifyTypedData(dom, HTY, { decisionHash: req.decisionHash, expiry: req.humanExpiry }, sig1), r2 = ethers.verifyTypedData(dom, HTY, { decisionHash: req.decisionHash, expiry: req.humanExpiry }, sig2);
  if (r1.toLowerCase() !== req.humanSigner.toLowerCase()) { console.log('signature 1 does not recover to human 1', r1); process.exit(1); }
  if (r2.toLowerCase() !== req.humanSigner2.toLowerCase()) { console.log('signature 2 does not recover to human 2', r2); process.exit(1); }
  const ap = (x) => ({ risk: BigInt(x.risk), expiry: BigInt(x.expiry), sig: x.sig });
  // real refusal: only human 1 signed
  const PRE = process.env.ONE_HUMAN_TX; const one = PRE ? { hash: PRE } : await g.execute(act, ap(req.analyst1), ap(req.analyst2), req.humanExpiry, sig1, '0x', { gasLimit: 800000n, gasPrice: GP }).catch((e) => e); let rc1 = null; try { rc1 = PRE ? await p.getTransactionReceipt(PRE) : (one.wait ? await one.wait() : null); } catch (e) { rc1 = e.receipt || null; }
  const oneHuman = { tx: one.hash || one.transaction?.hash || null, status: rc1 ? rc1.status : 'n/a', gasUsed: rc1 ? rc1.gasUsed.toString() : null, expected: 'revert human2 sig' };
  const args = [act, ap(req.analyst1), ap(req.analyst2), req.humanExpiry, sig1, sig2];
  const est = await g.execute.estimateGas(...args, { gasPrice: GP }); const tx = await g.execute(...args, { gasLimit: est * BigInt(process.env.GAS_PCT || 115) / 100n, gasPrice: GP }); const rc = await tx.wait();
  const ev = rc.logs.map((l) => { try { return g.interface.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
  const res = await E({ t: 'result', v: 6, guard: GUARD, nonce: a.nonce, decisionHash: req.decisionHash, crossRef: { topics: [topics.topicAnalyst, req.analyst2.topic], seqs: [req.analyst1.seq, req.analyst2.seq] }, tx: tx.hash, amountOut: ev?.args.amountOut.toString(), status: rc.status, humanApproved: ev?.args.humanApproved, humans: [req.humanSigner, req.humanSigner2] });
  const out = { guard: GUARD, tx: tx.hash, status: rc.status, gasUsed: rc.gasUsed.toString(), amountOut: ev?.args.amountOut.toString(), humanApproved: ev?.args.humanApproved, humanSigner: req.humanSigner, humanSigner2: req.humanSigner2, signaturesRecovered: [r1, r2], decisionHash: req.decisionHash, noHumanRefusal: req.noHumanRefusal, oneHumanRefusal: oneHuman, resultSeq: res.seq, proposalSeq: req.seqE, approvalSeqs: [req.analyst1.seq, req.analyst2.seq], note: 'Operator chose the action and amount (0.3 WHBAR, above the 0.2 WHBAR threshold) and forced executor risk 30. Both human signatures were made in a wallet by the humans named. Analyst 1 is run by the project operator; analyst 2 is run by a second party with their own key, code, model and HCS topic.' };
  fs.writeFileSync(new URL('../evidence/human-v6.json', import.meta.url), JSON.stringify(out, null, 2)); console.log(JSON.stringify(out));
} else if (cmd === 'execute-auto') {
  // Amount within the autonomous threshold: the guard needs the executor and both analyst signatures, no human.
  const req = JSON.parse(fs.readFileSync(F)); if (!req.auto) throw new Error('not an auto request'); const a = req.action; const act = { ...a, amountIn: BigInt(a.amountIn), minOut: BigInt(a.minOut), riskScore: BigInt(a.riskScore), nonce: BigInt(a.nonce), deadline: BigInt(a.deadline) };
  const ap = (x) => ({ risk: BigInt(x.risk), expiry: BigInt(x.expiry), sig: x.sig }); const args = [act, ap(req.analyst1), ap(req.analyst2), 0, '0x', '0x'];
  const est = await g.execute.estimateGas(...args, { gasPrice: GP }); console.log('estimateGas ok', String(est));
  const tx = await g.execute(...args, { gasLimit: est * 115n / 100n, gasPrice: GP }); const rc = await tx.wait();
  const ev = rc.logs.map((l) => { try { return g.interface.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
  const res = await E({ t: 'result', v: 6, guard: GUARD, nonce: a.nonce, decisionHash: req.decisionHash, crossRef: { topics: [topics.topicAnalyst, req.analyst2.topic], seqs: [req.analyst1.seq, req.analyst2.seq] }, tx: tx.hash, amountOut: ev?.args.amountOut.toString(), status: rc.status, humanApproved: false });
  const out = { guard: GUARD, tx: tx.hash, status: rc.status, gasUsed: rc.gasUsed.toString(), amountOut: ev?.args.amountOut.toString(), humanApproved: ev?.args.humanApproved, decisionHash: req.decisionHash, resultSeq: res.seq, proposalSeq: req.seqE, approvalSeqs: [req.analyst1.seq, req.analyst2.seq], note: 'The executor LLM chose the amount; executor risk was computed, not forced; no human signature (amount within the autonomous cap). Analyst 1 is run by the project operator; analyst 2 by a second party. The operator ran the script (a human-started run), so this is not a claim of fully autonomous scheduling.' };
  fs.writeFileSync(new URL('../evidence/llm-decided-v6.json', import.meta.url), JSON.stringify(out, null, 2)); console.log(JSON.stringify(out));
}
process.exit(0);

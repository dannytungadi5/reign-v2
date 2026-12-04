// Human-approved swap above the threshold on the V5 guard (two humans + two analysts) (Hedera testnet). Operator-triggered, honest labels.
//  KEYS=... NVIDIA_KEY_FILE=... node agent2/human5.mjs request   -> evidence/pending-human-v5.json (public data; the owner signs it on the sign page)
//  KEYS=... node agent2/human5.mjs execute <humanSignature>      <sig1> <sig2> -> one real refusal with only human 1, then the real execute with both humans
import { ethers } from 'ethers'; import fs from 'fs';
import { provider, loadKeys, hcsWrite, topics, capBytes, T, GP, quote } from './lib.mjs';
import { riskB } from './analyst.mjs'; import { askJson } from './llm.mjs'; import { traceHash } from './trace.mjs';
const dq = JSON.parse(fs.readFileSync(new URL('../deployment-v5.json', import.meta.url))); const GUARD = dq.guard;
const abi = JSON.parse(fs.readFileSync(new URL('../artifacts/contracts/ReignGuardV5.sol/ReignGuardV5.json', import.meta.url))).abi;
const F = new URL('../evidence/pending-human-v5.json', import.meta.url); const [cmd, arg] = process.argv.slice(2);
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
if (cmd === 'request') {
  const AMOUNT = 30_000_000n, RISK_A = 30; const thr = await g.approvalThreshold(); if (AMOUNT <= thr) throw new Error('amount not above threshold');
  const why = 'operator-initiated demo swap above the human threshold: needs the human signature'; const model = 'operator';
  const nonce = await g.nextNonce(); const now = BigInt((await p.getBlock('latest')).timestamp); const qt = await quote(p, AMOUNT); const minOut = qt * 985n / 1000n;
  const action = { router: T.ROUTER, tokenIn: T.WHBAR, tokenOut: T.SAUCE, fee: 3000, amountIn: AMOUNT, minOut, riskScore: BigInt(RISK_A), reasoningHash: traceHash({ why, model, riskA: RISK_A, dataA: 'operator' }), nonce, deadline: now + 10800n };
  const dh = await g.decisionHash(action);
  const prop = await E({ t: 'proposal', v: 5, guard: GUARD, nonce: Number(nonce), decisionHash: dh, amountIn: AMOUNT.toString(), minOut: minOut.toString(), riskA: RISK_A, dataA: 'operator', model, why, needsHuman: true });
  const rb = await riskB(p, AMOUNT); const expiry = now + 10000n; const humanExpiry = Number(now) + 10000;
  const sysPrompt = 'You are an independent risk analyst for a DeFi vault guard (testnet demo). Mandate: risk scores must be below 70, executor and analyst risk within 15 of each other, price impact small. Approve when the swap is within that mandate; reject only for a concrete safety problem you can name. Reply ONLY JSON {"approve":boolean,"why":string(<120 chars)}.';
  const usr = `Swap ${AMOUNT} base units of WHBAR (8 decimals, that is 0.3 WHBAR) to SAUCE on SaucerSwap V2, testnet. Pool price impact ${rb.impact}. Executor risk ${RISK_A}, own risk ${rb.score}. Executor reasoning: ${why}. This amount is above the autonomous threshold, so a human must also sign.`;
  const floorOk = minOut >= (rb.quote * 985n / 1000n) * 99n / 100n; const ap = {}; const logs = {};
  for (const [id, wk, ask] of [['analyst1', keys.analyst, () => askJson('openai-fast', sysPrompt, usr)], ['analyst2', keys.analyst2, () => nvidia(sysPrompt, usr)]]) {
    const w = new ethers.Wallet(wk.privateKey); let llm; try { const r = await ask(); llm = { model: r.model, verdict: r.o.approve ? 'approve' : 'reject', why: capBytes(String(r.o.why || ''), 100) }; } catch (e) { llm = { model: 'unavailable', verdict: 'n/a', why: String(e.message).slice(0, 40) }; }
    const reasons = []; if (!floorOk) reasons.push('minOut too loose'); if (rb.score >= 70) reasons.push('risk>=70'); if (Math.abs(rb.score - RISK_A) > 15) reasons.push('divergence>15'); if (llm.verdict !== 'approve') reasons.push('llm ' + llm.verdict);
    const okk = reasons.length === 0; const sig = okk ? await w.signTypedData(dom, TY, { decisionHash: dh, riskScore: rb.score, expiry }) : null;
    logs[id] = await A({ t: 'analysis', v: 5, by: id, signer: w.address, guard: GUARD, crossRef: { topic: topics.topicExecutor, seq: prop.seq }, decisionHash: dh, verdict: okk ? 'approve' : 'reject', riskB: rb.score, expiry: Number(expiry), why: reasons.join('; ').slice(0, 80), llm, sig });
    if (!okk) { console.log('rejected by', id, reasons, llm); process.exit(1); }
    ap[id] = { risk: rb.score, expiry: Number(expiry), sig, seq: logs[id].seq, model: llm.model };
  }
  // Same action without the human signature: refused on chain (real failed tx)
  const noH = await g.execute(action, { risk: BigInt(rb.score), expiry, sig: ap.analyst1.sig }, { risk: BigInt(rb.score), expiry, sig: ap.analyst2.sig }, 0, '0x', '0x', { gasLimit: 700000n, gasPrice: GP }).catch((e) => e);
  let rc0 = null; try { rc0 = noH.wait ? await noH.wait() : null; } catch (e) { rc0 = e.receipt || null; }
  const req = { guard: GUARD, chainId: 296, humanSigner: await g.humanSigner(), humanSigner2: await g.humanSigner2(), action: Object.fromEntries(Object.entries(action).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])), decisionHash: dh, analystRisk: rb.score, analyst1: ap.analyst1, analyst2: ap.analyst2, humanExpiry, seqE: prop.seq, noHumanRefusal: { tx: noH.hash || noH.transaction?.hash || null, status: rc0 ? rc0.status : 'n/a', gasUsed: rc0 ? rc0.gasUsed.toString() : null }, threshold: thr.toString() };
  fs.writeFileSync(F, JSON.stringify(req, null, 2)); console.log(JSON.stringify({ dh, humanExpiry, noHuman: req.noHumanRefusal, seqE: prop.seq, seqA: [ap.analyst1.seq, ap.analyst2.seq], models: [ap.analyst1.model, ap.analyst2.model] }));
} else if (cmd === 'execute') {
  const sig1 = process.argv[3], sig2 = process.argv[4];
  const req = JSON.parse(fs.readFileSync(F)); const a = req.action; const act = { ...a, amountIn: BigInt(a.amountIn), minOut: BigInt(a.minOut), riskScore: BigInt(a.riskScore), nonce: BigInt(a.nonce), deadline: BigInt(a.deadline) };
  const r1 = ethers.verifyTypedData(dom, HTY, { decisionHash: req.decisionHash, expiry: req.humanExpiry }, sig1), r2 = ethers.verifyTypedData(dom, HTY, { decisionHash: req.decisionHash, expiry: req.humanExpiry }, sig2);
  if (r1.toLowerCase() !== req.humanSigner.toLowerCase()) { console.log('signature 1 does not recover to human 1', r1); process.exit(1); }
  if (r2.toLowerCase() !== req.humanSigner2.toLowerCase()) { console.log('signature 2 does not recover to human 2', r2); process.exit(1); }
  const ap = (x) => ({ risk: BigInt(x.risk), expiry: BigInt(x.expiry), sig: x.sig });
  // real refusal: only human 1 signed
  const one = await g.execute(act, ap(req.analyst1), ap(req.analyst2), req.humanExpiry, sig1, '0x', { gasLimit: 800000n, gasPrice: GP }).catch((e) => e); let rc1 = null; try { rc1 = one.wait ? await one.wait() : null; } catch (e) { rc1 = e.receipt || null; }
  const oneHuman = { tx: one.hash || one.transaction?.hash || null, status: rc1 ? rc1.status : 'n/a', gasUsed: rc1 ? rc1.gasUsed.toString() : null, expected: 'revert human2 sig' };
  const args = [act, ap(req.analyst1), ap(req.analyst2), req.humanExpiry, sig1, sig2];
  const est = await g.execute.estimateGas(...args, { gasPrice: GP }); const tx = await g.execute(...args, { gasLimit: est * 115n / 100n, gasPrice: GP }); const rc = await tx.wait();
  const ev = rc.logs.map((l) => { try { return g.interface.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
  const res = await E({ t: 'result', v: 5, guard: GUARD, nonce: a.nonce, decisionHash: req.decisionHash, crossRef: { topic: topics.topicAnalyst, seqs: [req.analyst1.seq, req.analyst2.seq] }, tx: tx.hash, amountOut: ev?.args.amountOut.toString(), status: rc.status, humanApproved: ev?.args.humanApproved, humans: [req.humanSigner, req.humanSigner2] });
  const out = { guard: GUARD, tx: tx.hash, status: rc.status, gasUsed: rc.gasUsed.toString(), amountOut: ev?.args.amountOut.toString(), humanApproved: ev?.args.humanApproved, humanSigner: req.humanSigner, humanSigner2: req.humanSigner2, signaturesRecovered: [r1, r2], decisionHash: req.decisionHash, noHumanRefusal: req.noHumanRefusal, oneHumanRefusal: oneHuman, resultSeq: res.seq, proposalSeq: req.seqE, approvalSeqs: [req.analyst1.seq, req.analyst2.seq], note: 'Operator chose the action and amount (0.3 WHBAR, above the 0.2 WHBAR threshold) and forced executor risk 30. Both human signatures were made in a wallet by the humans named; analysts are two models run by one operator.' };
  fs.writeFileSync(new URL('../evidence/human-v5.json', import.meta.url), JSON.stringify(out, null, 2)); console.log(JSON.stringify(out));
}
process.exit(0);

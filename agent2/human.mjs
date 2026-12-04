// Human approval above the autonomous threshold.
//  node agent2/human.mjs request <amountInTinybar>   -> evidence/pending-human.json (public data; the owner signs it on docs/sign.html)
//  node agent2/human.mjs execute <humanSignature>    -> sends the guard call with the analyst + human signatures
import { ethers } from 'ethers'; import fs from 'fs';
import { provider, loadKeys, guardAbi, dep, T, GP, quote, hcsWrite, topics, domain } from './lib.mjs';
import { analyze } from './analyst.mjs'; import { gate } from './gate.mjs';
const [cmd, arg] = process.argv.slice(2); const F = new URL('../evidence/pending-human.json', import.meta.url);
const keys = loadKeys(); const p = provider(); const agent = new ethers.Wallet(keys.agent.privateKey, p); const g = new ethers.Contract(dep.guard, guardAbi, agent);
const E = (b) => hcsWrite({ topic: topics.topicExecutor, payerId: '0.0.11725082', payerKeyHex: keys.agent.privateKey, logKeyHex: keys.logE.privateKey }, b);
if (cmd === 'request') {
  const gt = await gate(); if (!gt.ok) { console.log('gate refused', gt.checks.filter((c) => !c.ok).map((c) => c.name)); process.exit(1); }
  const amount = BigInt(arg); const thr = await g.approvalThreshold(); if (amount <= thr) { console.log('amount is within the autonomous threshold; no human needed'); process.exit(1); }
  const nonce = await g.nextNonce(); const now = BigInt((await p.getBlock('latest')).timestamp); const qt = await quote(p, amount);
  const why = 'amount above the autonomous threshold: requires the human signature'; const risk = 30;
  const action = { router: T.ROUTER, tokenIn: T.WHBAR, tokenOut: T.SAUCE, fee: 3000, amountIn: amount, minOut: qt * 985n / 1000n, riskScore: BigInt(risk), reasoningHash: ethers.keccak256(ethers.toUtf8Bytes(why)), nonce, deadline: now + 7200n };
  const dh = await g.decisionHash(action);
  const prop = await E({ t: 'proposal', v: 2, nonce: Number(nonce), decisionHash: dh, amountIn: amount.toString(), minOut: action.minOut.toString(), riskA: risk, why, needsHuman: true });
  const an = await analyze({ action: { ...action, amountIn: amount.toString(), minOut: action.minOut.toString(), riskScore: risk }, decisionHash: dh, reasoning: why, crossRef: { seq: prop.seq } }, { ttl: 7000 });
  if (!an.approve) { await E({ t: 'hold', v: 2, decisionHash: dh, why: 'analyst rejected: ' + an.reasons.join('; ').slice(0, 100) }); console.log('analyst rejected', an.reasons); process.exit(1); }
  const humanExpiry = Number(now) + 6800;
  const req = { guard: dep.guard, chainId: 296, humanSigner: await g.humanSigner(), action: Object.fromEntries(Object.entries(action).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])), decisionHash: dh, analystRisk: an.riskB, analystExpiry: Number(an.expiry), analystSig: an.sig, humanExpiry, seqE: prop.seq, seqA: an.log.seq };
  fs.writeFileSync(F, JSON.stringify(req, null, 2)); console.log('request written: evidence/pending-human.json  dh', dh, 'humanExpiry', humanExpiry);
} else if (cmd === 'execute') {
  const req = JSON.parse(fs.readFileSync(F)); const a = req.action; const act = { ...a, amountIn: BigInt(a.amountIn), minOut: BigInt(a.minOut), riskScore: BigInt(a.riskScore), nonce: BigInt(a.nonce), deadline: BigInt(a.deadline) };
  const rec = ethers.verifyTypedData(domain(), { HumanApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'expiry', type: 'uint256' }] }, { decisionHash: req.decisionHash, expiry: req.humanExpiry }, arg);
  if (rec.toLowerCase() !== req.humanSigner.toLowerCase()) { console.log('signature does not recover to the human signer', rec); process.exit(1); }
  const args = [act, req.analystRisk, req.analystExpiry, req.analystSig, req.humanExpiry, arg];
  const est = await g.execute.estimateGas(...args, { gasPrice: GP }); const tx = await g.execute(...args, { gasLimit: est * 115n / 100n, gasPrice: GP }); const rc = await tx.wait();
  const ev = rc.logs.map((l) => { try { return g.interface.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
  const res = await E({ t: 'result', v: 2, nonce: a.nonce, decisionHash: req.decisionHash, crossRef: { topic: topics.topicAnalyst, seq: req.seqA }, tx: tx.hash, amountOut: ev?.args.amountOut.toString(), status: rc.status, humanApproved: ev?.args.humanApproved });
  console.log('executed', tx.hash, 'amountOut', ev?.args.amountOut.toString(), 'humanApproved', ev?.args.humanApproved, 'seqE', res.seq);
}
process.exit(0);

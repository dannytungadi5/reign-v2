// One Regent cycle: gate -> data A -> risk A -> decide -> propose (HCS E) -> analyst (HCS A, EIP-712) -> execute via guard -> result (HCS E).
// KEYS=... node agent2/cycle.mjs [--dry] [--force-amount N]   (--dry: nothing is sent or logged)
import { ethers } from 'ethers';
import { provider, loadKeys, guardAbi, dep, T, GP, quote, hcsWrite, topics, capBytes, domain, HUMAN_T } from './lib.mjs';
import { traceHash } from './trace.mjs';
import { execContext } from './context.mjs'; import { gate } from './gate.mjs'; import { fetchLiveData } from './data.mjs'; import { computeRisk } from './risk.mjs'; import { askJson } from './llm.mjs'; import { analyze } from './analyst.mjs';
const argv = process.argv.slice(2); const fr = argv.indexOf('--force-risk'); const FORCE_RISK = fr >= 0 ? Number(argv[fr + 1]) : null; const DRY = argv.includes('--dry'); const fi = argv.indexOf('--force-amount');
export async function cycle({ dry = DRY, forceAmount = fi >= 0 ? BigInt(argv[fi + 1]) : null, humanSigFile = process.env.HUMAN_SIG_FILE } = {}) {
  // --dry without KEYS reads public data through the provider only (no wallet, no key)
  const keys = dry && !process.env.KEYS ? { agent: {} } : loadKeys(); const p = provider(); const agent = keys.agent.privateKey ? new ethers.Wallet(keys.agent.privateKey, p) : p;
  const g = new ethers.Contract(dep.guard, guardAbi, agent); const out = { steps: [] };
  const E = (b) => dry ? Promise.resolve({ seq: null, dry: true }) : hcsWrite({ topic: topics.topicExecutor, payerId: '0.0.11725082', payerKeyHex: keys.agent.privateKey, logKeyHex: keys.logE.privateKey }, b);
  const gt = await gate(); out.gate = gt.ok;
  if (!gt.ok) { out.result = 'refused-by-gate'; out.failed = gt.checks.filter((c) => !c.ok).map((c) => c.name); return out; }
  const [maxPer, thr, riskMax, nonce, whbar] = await Promise.all([g.maxPerAction(), g.approvalThreshold(), g.riskThreshold(), g.nextNonce(), new ethers.Contract(T.WHBAR, ['function balanceOf(address) view returns (uint256)'], p).balanceOf(dep.guard)]);
  let data, risk; try { data = await fetchLiveData(); risk = computeRisk(data); if (FORCE_RISK !== null) { risk = { ...risk, score: FORCE_RISK }; } } catch (e) { const r = await E({ t: 'hold', v: 2, why: 'data-unavailable ' + String(e.message).slice(0, 60) }); return { ...out, result: 'hold', why: 'data-unavailable', log: r }; }
  let amount, why, model;
  if (forceAmount !== null) { amount = forceAmount; why = 'forced by operator'; model = 'operator'; }
  else {
    try {
      const sauce = await new ethers.Contract(T.SAUCE, ['function balanceOf(address) view returns (uint256)'], p).balanceOf(dep.guard);
      const q1 = await quote(p, 100000000n); const sauceVal = q1 > 0n ? sauce * 100000000n / q1 : 0n; const pct = (whbar + sauceVal) > 0n ? Number(sauceVal * 10000n / (whbar + sauceVal)) / 100 : 0;
      const MANDATE = 'Mandate: keep a small SAUCE position (target about 60% of the vault by value, never more) and otherwise hold WHBAR. Buy toward the target in steps no larger than the autonomous cap, scaled down as the risk score rises. Hold only if risk is at or above the risk limit or the position is already at target.';
      const ctx = process.env.NO_CONTEXT ? { text: '' } : await execContext(p); out.context = ctx.fields;
      const r = await askJson(process.env.EXEC_MODEL || 'openai', 'You size a guarded WHBAR->SAUCE swap for a vault under a written mandate. ' + MANDATE + ' Reply ONLY JSON {"amount":integer tinybar,"reasoning":string}. amount 0 means hold. Never exceed the autonomous cap.', `Market risk score ${risk.score}/100 (flags ${risk.flags}). Cap per action ${maxPer}, autonomous cap ${thr}, risk limit ${riskMax}. Guard WHBAR balance ${whbar} tinybar. Guard SAUCE balance ${sauce} raw units, worth about ${sauceVal} tinybar of WHBAR at the quoted rate. Current SAUCE allocation: ${pct}% of vault value (target 60%). ${ctx.text}`);
      amount = BigInt(Math.floor(Number(r.o.amount))); why = capBytes(String(r.o.reasoning || ''), 160); model = r.model; }
    catch (e) { amount = BigInt(Math.floor(Number(thr) * Math.max(0.05, 1 - risk.score / 100))); why = 'rule-fallback (' + String(e.message).slice(0, 30) + '): size scales with 1 - risk/100'; model = 'rule-fallback'; }
    if (risk.score >= Number(riskMax)) { amount = 0n; why = 'risk ' + risk.score + ' >= limit; hold'; }
    if (amount > thr) amount = thr; if (amount > whbar) amount = 0n;
  }
  if (amount <= 0n) { const r = await E({ t: 'hold', v: 2, riskA: risk.score, why, model, dataA: data.source, reasoningHash: traceHash({ why, model, riskA: risk.score, dataA: data.source }) }); return { ...out, result: 'hold', riskA: risk.score, why, log: r }; }
  const qt = await quote(p, amount); const minOut = qt * 985n / 1000n;
  const now = BigInt((await p.getBlock('latest')).timestamp);
  const action = { router: T.ROUTER, tokenIn: T.WHBAR, tokenOut: T.SAUCE, fee: 3000, amountIn: amount, minOut, riskScore: BigInt(risk.score), reasoningHash: traceHash({ why, model, riskA: risk.score, dataA: data.source }), nonce, deadline: now + 900n };
  const dh = await g.decisionHash(action);
  const prop = await E({ t: 'proposal', v: 2, nonce: Number(nonce), decisionHash: dh, amountIn: amount.toString(), minOut: minOut.toString(), riskA: risk.score, dataA: data.source, model, why });
  const proposal = { action: { ...action, amountIn: amount.toString(), minOut: minOut.toString(), riskScore: risk.score }, decisionHash: dh, reasoning: why, crossRef: { seq: prop.seq } };
  const an = await analyze(proposal, { write: !dry });
  out.analysis = { approve: an.approve, riskB: an.riskB, reasons: an.reasons, seqA: an.log?.seq };
  if (!an.approve) { const r = await E({ t: 'hold', v: 2, nonce: Number(nonce), decisionHash: dh, crossRef: { topic: topics.topicAnalyst, seq: an.log?.seq }, why: 'analyst rejected: ' + an.reasons.join('; ').slice(0, 120) }); return { ...out, result: 'hold-analyst-rejected', riskA: risk.score, log: r }; }
  if (dry) return { ...out, result: 'dry-run-approved', decisionHash: dh, riskA: risk.score, riskB: an.riskB };
  const est = await g.execute.estimateGas(action, an.riskB, an.expiry, an.sig, 0, '0x', { gasPrice: GP });
  const tx = await g.execute(action, an.riskB, an.expiry, an.sig, 0, '0x', { gasLimit: est * 115n / 100n, gasPrice: GP }); const rc = await tx.wait();
  const ev = rc.logs.map((l) => { try { return g.interface.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
  const res = await E({ t: 'result', v: 2, nonce: Number(nonce), decisionHash: dh, crossRef: { topic: topics.topicAnalyst, seq: an.log.seq }, tx: tx.hash, amountOut: ev?.args.amountOut.toString(), status: rc.status });
  return { ...out, result: 'executed', tx: tx.hash, amountOut: ev?.args.amountOut.toString(), seqE: { proposal: prop.seq, result: res.seq }, seqA: an.log.seq };
}
if (process.argv[1].endsWith('cycle.mjs')) { const r = await cycle(); console.log(JSON.stringify(r, (k, v) => typeof v === 'bigint' ? v.toString() : v, 1)); process.exit(0); }

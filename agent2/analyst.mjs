// Analyst: its own key, its own on-chain pool quote, optional LLM check (default alias openai-fast on the default endpoint; the endpoint reports the model name, logged in the HCS record). Same operator as the executor.
// It never trusts the executor's numbers: it re-quotes the pool itself, and only its EIP-712 signature lets the guard act.
import { ethers } from 'ethers';
import { provider, quote, loadKeys, domain, ANALYST_T, hcsWrite, topics, capBytes, T } from './lib.mjs';
import { askJson } from './llm.mjs';
import { discoverExecutor } from './ens.mjs';
import { dep, guardAbi } from './lib.mjs';
const clamp = (x) => Math.max(0, Math.min(100, x));
export async function riskB(p, amountIn) {
  const probe = 1_000_000n; // 0.01 WHBAR reference
  const [qProbe, qAmt] = await Promise.all([quote(p, probe), quote(p, amountIn)]);
  const rateProbe = Number(qProbe) / Number(probe), rateAmt = Number(qAmt) / Number(amountIn);
  const impact = Math.max(0, 1 - rateAmt / rateProbe);
  const score = Math.round(clamp(25 + 1200 * impact));
  return { score, impact: +impact.toFixed(5), quote: qAmt, source: 'saucerswap-v2-quoter' };
}
// Added 5 Dec 15:45 WITA, AFTER the analyst veto of 5 Dec 07:14 UTC (a design change, see README): analyst 1's score is the larger of the pool price-impact score above and a market score computed from a SECOND provider (Coinbase Exchange public daily candles, no key) with its own volatility-only formula (7-day over 30-day volatility). The executor, the guard limit of 15 and analyst 2 are unchanged. Fails closed: if the second provider is unreachable this throws and the analyst does not sign.
export async function riskBMarket(p, amountIn) {
  const pool = await riskB(p, amountIn);
  const r = await fetch('https://api.exchange.coinbase.com/products/HBAR-USD/candles?granularity=86400', { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('coinbase candles http ' + r.status);
  const rows = (await r.json()).sort((a, b) => a[0] - b[0]).slice(-31); const px = rows.map((x) => x[4]); const rets = px.slice(1).map((x, i) => Math.log(x / px[i]));
  const mean = (a) => a.reduce((t, x) => t + x, 0) / a.length; const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
  // Formula fixed before the first run of this variant: 50 + 25 x (7-day volatility / 30-day volatility - 1), clamped 0..100. Volatility only: no momentum, no volume, no z-score, so it can disagree with the executor.
  const volRatio = sd(rets.slice(-7)) / Math.max(sd(rets), 1e-6); const m = { score: Math.round(clamp(50 + 25 * (volRatio - 1))), flags: volRatio > 1.5 ? ['vol-up'] : [] };
  return { ...pool, poolScore: pool.score, marketScore: m.score, marketFlags: m.flags, marketSource: 'coinbase-exchange-candles', score: Math.max(pool.score, m.score) };
}
// proposal: { action, decisionHash, riskA, reasoning, crossRef:{seq} }.  Returns the analysis and, if approved, the signature.
export async function analyze(proposal, opts = {}) { const write = opts.write ?? true;
  const keys = !process.env.KEYS ? { analyst: { privateKey: ethers.Wallet.createRandom().privateKey } } : loadKeys(); const p = provider(); const wallet = new ethers.Wallet(keys.analyst.privateKey, p); // no KEYS: throwaway wallet, dry mode only (cycle refuses to write without KEYS)
  const a = proposal.action; const amountIn = BigInt(a.amountIn);
  const rb = await riskB(p, amountIn);
  const reasons = [];
  let disc = null; try { const gd = new ethers.Contract(dep.guard, guardAbi, p); disc = await discoverExecutor(await gd.agent(), dep.guard); if (!disc.ok) reasons.push('executor not confirmed via ENS'); } catch (e) { reasons.push('ENS discovery failed'); }
  // Added 5 Dec 21:2x WITA (fail-closed checks, no change to thresholds): the analyst no longer signs a hash it did not check.
  if (String(a.router).toLowerCase() !== T.ROUTER.toLowerCase() || String(a.tokenIn).toLowerCase() !== T.WHBAR.toLowerCase() || String(a.tokenOut).toLowerCase() !== T.SAUCE.toLowerCase() || Number(a.fee) !== 3000) reasons.push('router, token pair or fee is not the expected one');
  try { const gd2 = new ethers.Contract(dep.guard, guardAbi, p); const h2 = await gd2.decisionHash(a); if (String(h2).toLowerCase() !== String(proposal.decisionHash).toLowerCase()) reasons.push('decision hash does not match the action'); } catch (e) { reasons.push('could not recompute the decision hash'); }
  const claimed = BigInt(a.minOut); const floor = rb.quote * 985n / 1000n;
  if (claimed < floor * 99n / 100n) reasons.push('minOut too loose vs own quote');
  if (rb.score >= 70) reasons.push('riskB >= 70');
  if (Math.abs(rb.score - Number(a.riskScore)) > 15) reasons.push('score divergence > 15');
  let llm = { model: 'none', verdict: 'n/a' };
  try {
    const r = await askJson(process.env.ANALYST_MODEL || 'openai-fast', 'You are an independent risk analyst for a DeFi vault guard. Reply ONLY JSON {"approve":boolean,"why":string(<120 chars)}. Reject if anything looks unsafe.', `Swap ${amountIn} tinybar WHBAR to SAUCE on SaucerSwap V2. Pool price impact ${rb.impact}. Executor risk ${a.riskScore}, own risk ${rb.score}. Executor reasoning: ${capBytes(proposal.reasoning, 200)}`);
    llm = { model: r.model, verdict: r.o.approve ? 'approve' : 'reject', why: capBytes(String(r.o.why || ''), 100) };
    if (!r.o.approve) reasons.push('llm rejected');
  } catch (e) { llm = { model: 'llm-unavailable', verdict: 'n/a', why: String(e.message).slice(0, 40) }; }
  const approve = reasons.length === 0;
  const expiry = BigInt((await p.getBlock('latest')).timestamp) + BigInt(opts.ttl || 600);
  let sig = null;
  if (approve) sig = await wallet.signTypedData(domain(), ANALYST_T, { decisionHash: proposal.decisionHash, riskScore: rb.score, expiry });
  const body = { t: 'analysis', v: 2, crossRef: { topic: topics.topicExecutor, seq: proposal.crossRef?.seq }, decisionHash: proposal.decisionHash, verdict: approve ? 'approve' : 'reject', riskB: rb.score, impact: rb.impact, expiry: Number(expiry), why: reasons.join('; ').slice(0, 100), llm, ens: disc ? disc.name : null, sig };
  let log = null;
  if (write) log = await hcsWrite({ topic: topics.topicAnalyst, payerId: '0.0.11725140', payerKeyHex: keys.analyst.privateKey, logKeyHex: keys.logA.privateKey }, body);
  return { approve, riskB: rb.score, expiry, sig, body, log, reasons };
}

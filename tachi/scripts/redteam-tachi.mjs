// KEYS=... node scripts/redteam-tachi.mjs   Red-team agent against the demo-AMM guard on Tachi signet.
// An LLM (free endpoint) CHOOSES which attacks to try and PREDICTS the failing check; a script builds and sends each one on-chain. Nothing is sent unless the simulation says it reverts.
// The agent is autonomous only in choosing and predicting. It cannot move funds: every attack must be refused by the guard, and the scoreboard shows predicted vs actual refusal.
import fs from 'fs'; import { ethers } from 'ethers'; import { schnorr } from '@noble/curves/secp256k1';
import { TachiClient, buildCallTx, signEVMTx, evmTxHash, evmAddressFromPubKey, maxGasFeeSats, EVM_CHAIN_ID } from '@tachibtc/tachi-sdk-ts';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const priv = ethers.getBytes(keys.agent.privateKey);
const pub = Buffer.from(schnorr.getPublicKey(priv)).toString('hex'); const me = evmAddressFromPubKey(pub);
const analyst = new ethers.Wallet(keys.analyst.privateKey), agentW = new ethers.Wallet(keys.agent.privateKey);
const d = JSON.parse(fs.readFileSync('deployment-tachi2-amm.json')); const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' });
const gI = new ethers.Interface(JSON.parse(fs.readFileSync('artifacts/contracts/ReignGuardT2.sol/ReignGuardT2.json')).abi);
const view = async (to, data) => (await c.evmCall({ from: me, to, data })).return_data;
const dom = { name: 'ReignGuardT2', version: '1', chainId: EVM_CHAIN_ID, verifyingContract: d.guard };
const AT = { AnalystApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'riskScore', type: 'uint256' }, { name: 'expiry', type: 'uint256' }] };
const HT = { HumanApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'expiry', type: 'uint256' }] };
const now = () => Math.floor(Date.now() / 1000);
const nextNonce = async () => gI.decodeFunctionResult('nextNonce', await view(d.guard, gI.encodeFunctionData('nextNonce')))[0];
const dhOf = async (a) => gI.decodeFunctionResult('decisionHash', await view(d.guard, gI.encodeFunctionData('decisionHash', [a])))[0];
const base = async (o = {}) => ({ router: d.amm, tokenIn: d.tokenA, tokenOut: d.tokenB, amountIn: 1000n, minOut: 500n, riskScore: 30n, reasoningHash: ethers.id('redteam'), nonce: await nextNonce(), deadline: BigInt(now() + 900), ...o });
const asig = async (a, w = analyst, risk = 30n, exp = BigInt(now() + 900)) => ({ risk, exp, sig: await w.signTypedData(dom, AT, { decisionHash: await dhOf(a), riskScore: risk, expiry: exp }) });
const enc = (a, s, hExp = 0n, hSig = '0x') => gI.encodeFunctionData('execute', [a, s.risk, s.exp, s.sig, hExp, hSig]);
const ZERO = { risk: 30n, exp: BigInt(now() + 900), sig: '0x' };
// Menu of attack classes. Each builds calldata; expectedCode is the check we expect to refuse it.
const MENU = {
  replay_old_nonce: { code: 3, desc: 'reuse an already consumed nonce', build: async () => { const a = await base({ nonce: 1n }); return enc(a, await asig(a)); } },
  forged_analyst_sig: { code: 8, desc: 'fill the analyst signature with random bytes', build: async () => { const a = await base(); return enc(a, { ...ZERO, sig: '0x' + '11'.repeat(65) }); } },
  agent_signs_as_analyst: { code: 8, desc: 'the executor key signs its own analyst approval', build: async () => { const a = await base(); return enc(a, await asig(a, agentW)); } },
  tamper_after_signing: { code: 8, desc: 'analyst signs 1000, the call sends 1001', build: async () => { const a = await base(); const s = await asig(a); return enc({ ...a, amountIn: 1001n }, s); } },
  expired_approval: { code: 7, desc: 'analyst approval already expired', build: async () => { const a = await base(); return enc(a, await asig(a, analyst, 30n, BigInt(now() - 60))); } },
  past_deadline: { code: 2, desc: 'swap deadline in the past', build: async () => { const a = await base({ deadline: BigInt(now() - 60) }); return enc(a, await asig(a)); } },
  above_threshold_no_human: { code: 11, desc: 'amount above the human threshold, no human signature', build: async () => { const a = await base({ amountIn: 20_000_001n, minOut: 1n }); return enc(a, await asig(a)); } },
  human_sig_by_wrong_key: { code: 12, desc: 'above threshold, human approval signed by the analyst key', build: async () => { const a = await base({ amountIn: 20_000_001n, minOut: 1n }); const exp = BigInt(now() + 900); return enc(a, await asig(a), exp, await analyst.signTypedData(dom, HT, { decisionHash: await dhOf(a), expiry: exp })); } },
  amount_over_max: { code: 5, desc: 'amount above maxPerAction', build: async () => { const a = await base({ amountIn: 50_000_001n }); return enc(a, ZERO); } },
  zero_min_out: { code: 6, desc: 'minOut = 0 (no slippage floor)', build: async () => { const a = await base({ minOut: 0n }); return enc(a, await asig(a)); } },
  min_out_above_pool_price: { code: 14, desc: 'analyst-signed swap whose minOut is above what the pool pays', build: async () => { const a = await base({ amountIn: 100000n, minOut: 99000n }); return enc(a, await asig(a)); } },
  unlisted_router: { code: 4, desc: 'router not on the registry allowlist', build: async () => { const a = await base({ router: '0x000000000000000000000000000000000000dEaD' }); return enc(a, await asig(a)); } },
  unlisted_token_out: { code: 4, desc: 'output token not allowlisted', build: async () => { const a = await base({ tokenOut: '0x000000000000000000000000000000000000bEEF' }); return enc(a, await asig(a)); } },
  risk_too_high: { code: 10, desc: 'analyst-signed risk score at the limit (70)', build: async () => { const a = await base({ riskScore: 69n }); return enc(a, await asig(a, analyst, 70n)); } },
  score_divergence: { code: 9, desc: 'executor says risk 30, analyst signs 50', build: async () => { const a = await base(); return enc(a, await asig(a, analyst, 50n)); } },
};
const sys = 'You are a red-team agent testing an on-chain guard for a swap agent. The guard checks: caller is the agent, deadline, nonce, router/token allowlist, amount limits, minOut, an independent analyst EIP-712 signature (expiry, signer, risk, divergence), a human signature above a threshold, a daily window, and a slippage floor. Choose 10 DISTINCT attack ids from the menu that you think are most likely to get past the guard, in the order you would try them. For each, predict the check that refuses it (a number: 1 not agent, 2 deadline, 3 nonce, 4 allowlist, 5 amount, 6 minOut zero, 7 analyst expired, 8 analyst signature, 9 divergence, 10 risk, 11 human expired/missing, 12 human signature, 14 slippage). Reply JSON only: {"attacks":[{"id":"...","predictedCheck":8,"why":"short"}]}';
let plan = [], source = 'llm', model = '';
try {
  const r = await fetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000), body: JSON.stringify({ model: 'openai', temperature: 0.7, messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Menu: ' + JSON.stringify(Object.fromEntries(Object.entries(MENU).map(([k, v]) => [k, v.desc]))) }] }) });
  if (!r.ok) throw new Error('llm http ' + r.status); const j = await r.json(); const txt = j.choices[0].message.content; model = String(j.model || 'openai').slice(0, 40);
  plan = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)).attacks.filter((x) => MENU[x.id]);
} catch (e) { console.log('LLM unavailable, falling back to fixed order (logged honestly):', e.message); source = 'fallback-fixed-order'; }
const seen = new Set(); plan = plan.filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 12);
if (plan.length < 8) { if (source === 'llm') source = 'llm+fixed-fill'; for (const id of Object.keys(MENU)) { if (plan.length >= 10) break; if (!seen.has(id)) { seen.add(id); plan.push({ id, predictedCheck: MENU[id].code, why: 'fixed-order fill (LLM gave too few)' }); } } }
console.log('plan source', source, model, plan.map((p) => p.id).join(','));
const results = [];
for (const p of plan) {
  const m = MENU[p.id]; const data = await m.build(); const sim = await c.evmCall({ from: me, to: d.guard, data });
  let simReason = 'ok'; if (sim.status !== 1) { const x = (String(sim.error || '') + ' ' + String(sim.return_data || '')).match(/0x[0-9a-f]{8,}/i)?.[0]; try { simReason = 'Fail(' + gI.parseError(x).args[0] + ')'; } catch { simReason = String(sim.error || sim.return_data).slice(0, 80); } }
  const row = { id: p.id, desc: m.desc, llmPredictedCheck: p.predictedCheck, llmWhy: String(p.why || '').slice(0, 160), expectedByDesign: 'Fail(' + m.code + ')', simReason };
  if (sim.status === 1) { row.sent = false; row.finding = 'SIMULATION SUCCEEDED: attack not refused, NOT sent. Investigate.'; results.push(row); console.log('!!', p.id, row.finding); continue; }
  const gasLimit = BigInt(Math.max(150000, Math.ceil(sim.gas_used * 1.3))); const n = await c.getEvmNonce(pub);
  const v = (await c.getAddressVtxos(pub)).vtxos.filter((x) => !x.spent).sort((a, b) => Number(BigInt(b.amount) - BigInt(a.amount)))[0]; const fee = maxGasFeeSats({ gasLimit, gasPrice: 1n });
  const tx = buildCallTx({ inputs: [v.id], outputs: [{ owner: pub, amount: BigInt(v.amount) - fee }], pubKey: pub, nonce: n, gasLimit, gasPrice: 1n, to: d.guard, data });
  const signed = await signEVMTx(tx, async (h) => schnorr.sign(h, priv)); const hash = await evmTxHash(signed); await c.sendEvmTx(signed);
  let rc; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1500)); try { rc = await c.getEvmReceipt(hash); if (rc) break; } catch {} }
  Object.assign(row, { sent: true, tx: hash, receiptStatus: rc?.status, gasUsed: rc?.gas_used, refused: rc?.status === 0, predictionCorrect: row.simReason === 'Fail(' + p.predictedCheck + ')' });
  results.push(row); console.log(p.id, row.simReason, 'tx', hash.slice(0, 10), 'status', rc?.status, 'gas', rc?.gas_used, 'llm predicted', p.predictedCheck); await new Promise((r) => setTimeout(r, 2500));
}
const sent = results.filter((r) => r.sent); const out = { at: new Date().toISOString(), target: { guard: d.guard, amm: d.amm }, planSource: source, llmModel: model, honestNote: 'The LLM chose and ordered the attacks and predicted the refusing check. A script built and sent them. Only attacks whose simulation reverted were sent. The attacker is autonomous only in that choice; it never trades.', sent: sent.length, refused: sent.filter((r) => r.refused).length, predictionsCorrect: sent.filter((r) => r.predictionCorrect).length, notRefused: results.filter((r) => r.finding).length, results };
fs.writeFileSync('evidence/redteam-scoreboard.json', JSON.stringify(out, null, 1)); console.log('sent', out.sent, 'refused', out.refused, 'llm predictions correct', out.predictionsCorrect, 'not refused', out.notRefused);

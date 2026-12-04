// KEYS=... node scripts/live-tachi2-amm.mjs   DEMO AMM (constant product, testnet only) behind its own ReignGuardT2 instance: seed pool, two swaps with real price impact, one slippage attack refused by the guard.
import fs from 'fs'; import { ethers } from 'ethers'; import { schnorr } from '@noble/curves/secp256k1';
import { TachiClient, buildCallTx, signEVMTx, evmTxHash, evmAddressFromPubKey, maxGasFeeSats, EVM_CHAIN_ID } from '@tachibtc/tachi-sdk-ts';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys;
const priv = ethers.getBytes(keys.agent.privateKey);
const pub = Buffer.from(schnorr.getPublicKey(priv)).toString('hex'); const me = evmAddressFromPubKey(pub);
const analyst = new ethers.Wallet(keys.analyst.privateKey), agentW = new ethers.Wallet(keys.agent.privateKey);
const d = JSON.parse(fs.readFileSync('deployment-tachi2-amm.json'));
const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' });
const art = (f, n) => new ethers.Interface(JSON.parse(fs.readFileSync(`artifacts/contracts/${f}.sol/${n}.json`, 'utf8')).abi);
const tok = art('Mocks', 'MockToken'), gI = art('ReignGuardT2', 'ReignGuardT2'), wI = art('SpendWindowT', 'SpendWindowT');
const view = async (to, data) => (await c.evmCall({ from: me, to, data })).return_data;
d.live = d.live || {};
const reason = (sim) => { const m = String(sim.error || '') + ' ' + String(sim.return_data || ''); const x = m.match(/0x[0-9a-f]{8,}/i)?.[0]; if (x) { try { return 'Fail(' + gI.parseError(x).args[0] + ')'; } catch {} } return m.trim().slice(0, 140); };
const send = async (name, to, data, expect) => {
  const sim = await c.evmCall({ from: me, to, data }); const rs = sim.status === 1 ? 'ok' : reason(sim);
  console.log(name, 'sim', sim.status, sim.gas_used, rs);
  const gasLimit = BigInt(Math.max(150000, Math.ceil((sim.gas_used || 100000) * 1.3))); const n = await c.getEvmNonce(pub);
  const v = (await c.getAddressVtxos(pub)).vtxos.filter((x) => !x.spent).sort((a, b) => Number(BigInt(b.amount) - BigInt(a.amount)))[0];
  const fee = maxGasFeeSats({ gasLimit, gasPrice: 1n });
  const tx = buildCallTx({ inputs: [v.id], outputs: [{ owner: pub, amount: BigInt(v.amount) - fee }], pubKey: pub, nonce: n, gasLimit, gasPrice: 1n, to, data });
  const signed = await signEVMTx(tx, async (h) => schnorr.sign(h, priv)); const hash = await evmTxHash(signed);
  const sr = await c.sendEvmTx(signed); let rc; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1500)); try { rc = await c.getEvmReceipt(hash); if (rc) break; } catch {} }
  console.log(name, 'tx', hash, 'receipt status', rc?.status, 'gas', rc?.gas_used, 'expected', expect, rc?.error || '', JSON.stringify(sr).slice(0, 100));
  d.live[name] = { hash, expected: expect, simReason: rs, receiptStatus: rc?.status, gasUsed: rc?.gas_used }; fs.writeFileSync('deployment-tachi2-amm.json', JSON.stringify(d, null, 2));
  await new Promise((r) => setTimeout(r, 2500)); return rc;
};
const bal = async (t, a) => tok.decodeFunctionResult('balanceOf', await view(t, tok.encodeFunctionData('balanceOf', [a])))[0];
if ((await bal(d.tokenA, d.guard.toLowerCase?.() ? d.guard : d.guard)) < 100_000_000n) await send('mintTokenAToGuard', d.tokenA, tok.encodeFunctionData('mint', [d.guard, 100_000_000n]), 'ok');
const dom = { name: 'ReignGuardT2', version: '1', chainId: EVM_CHAIN_ID, verifyingContract: d.guard };
const AT = { AnalystApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'riskScore', type: 'uint256' }, { name: 'expiry', type: 'uint256' }] };
const now = () => Math.floor(Date.now() / 1000);
const nextNonce = async () => gI.decodeFunctionResult('nextNonce', await view(d.guard, gI.encodeFunctionData('nextNonce')))[0];
const mk = async (o = {}) => ({ router: d.venue, tokenIn: d.tokenA, tokenOut: d.tokenB, amountIn: 1000n, minOut: 900n, riskScore: 30n, reasoningHash: ethers.id('tachi v2 live'), nonce: await nextNonce(), deadline: BigInt(now() + 900), ...o });
const sign = async (a, w = analyst, exp = BigInt(now() + 900), risk = 30n) => {
  const dh = gI.decodeFunctionResult('decisionHash', await view(d.guard, gI.encodeFunctionData('decisionHash', [a])))[0];
  return { exp, risk, sig: await w.signTypedData(dom, AT, { decisionHash: dh, riskScore: risk, expiry: exp }) };
};
const call = (a, s, hExp = 0n, hSig = '0x') => gI.encodeFunctionData('execute', [a, s.risk, s.exp, s.sig, hExp, hSig]);
const ammI = art('DemoAmmT', 'DemoAmmT');
if ((await view(d.amm, ammI.encodeFunctionData('reserveA'))) === '0x' + '0'.repeat(64)) {
  await send('seedAmmTokenA', d.tokenA, tok.encodeFunctionData('mint', [d.amm, 1_000_000n]), 'ok');
  await send('seedAmmTokenB', d.tokenB, tok.encodeFunctionData('mint', [d.amm, 1_000_000n]), 'ok');
  await send('ammSync', d.amm, ammI.encodeFunctionData('sync'), 'ok');
}
const quote = async (n) => ammI.decodeFunctionResult('quote', await view(d.amm, ammI.encodeFunctionData('quote', [d.tokenA, n])))[0];
const q1 = await quote(1000n); d.quotes = d.quotes || {};
if (!d.live['1_ammSwapSmall']) { const a1 = await mk({ router: d.amm, minOut: q1 }); await send('1_ammSwapSmall', d.guard, call(a1, await sign(a1)), 'ok'); }
if (!d.live['2_ammSwapLargePriceImpact']) { const q2 = await quote(100000n); console.log('fresh quote 100000 ->', q2.toString(), 'vs 100 x small', (q1 * 100n).toString()); d.quotes.in100000 = q2.toString();
  const a2 = await mk({ router: d.amm, amountIn: 100000n, minOut: q2 }); await send('2_ammSwapLargePriceImpact', d.guard, call(a2, await sign(a2)), 'ok'); }
if (!d.live['3_ammSlippageAttackMinOutAboveQuote']) { const a3 = await mk({ router: d.amm, amountIn: 100000n, minOut: 99000n }); await send('3_ammSlippageAttackMinOutAboveQuote', d.guard, call(a3, await sign(a3)), 'Fail(14)'); }
const r = async (f) => ammI.decodeFunctionResult(f, await view(d.amm, ammI.encodeFunctionData(f)))[0];
console.log('reserves', (await r('reserveA')).toString(), (await r('reserveB')).toString(), 'tokenB at guard', (await bal(d.tokenB, d.guard)).toString());

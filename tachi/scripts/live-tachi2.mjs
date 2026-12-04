// KEYS=... node scripts/live-tachi2.mjs go   Live proof on Tachi signet against ReignGuardT2: 1 allowed swap, then refused attacks sent on-chain (each pays gas, receipt kept).
import fs from 'fs'; import { ethers } from 'ethers'; import { schnorr } from '@noble/curves/secp256k1';
import { TachiClient, buildCallTx, signEVMTx, evmTxHash, evmAddressFromPubKey, maxGasFeeSats, EVM_CHAIN_ID } from '@tachibtc/tachi-sdk-ts';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys;
const priv = ethers.getBytes(keys.agent.privateKey);
const pub = Buffer.from(schnorr.getPublicKey(priv)).toString('hex'); const me = evmAddressFromPubKey(pub);
const analyst = new ethers.Wallet(keys.analyst.privateKey), agentW = new ethers.Wallet(keys.agent.privateKey);
const d = JSON.parse(fs.readFileSync('deployment-tachi2.json'));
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
  d.live[name] = { hash, expected: expect, simReason: rs, receiptStatus: rc?.status, gasUsed: rc?.gas_used }; fs.writeFileSync('deployment-tachi2.json', JSON.stringify(d, null, 2));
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
// 1 control: valid swap
const a1 = await mk(); const s1 = await sign(a1);
await send('1_allowedSwap', d.guard, call(a1, s1), 'ok');
// 2 replay of the same signed action (nonce already used)
await send('2_replaySameAction', d.guard, call(a1, s1), 'Fail(3)');
const a2 = await mk();
// 3 garbage analyst signature
await send('3_noValidAnalystSig', d.guard, call(a2, { ...(await sign(a2)), sig: '0x' + '11'.repeat(65) }), 'Fail(8)');
// 4 the agent key signs the approval itself
await send('4_agentSignsAsAnalyst', d.guard, call(a2, await sign(a2, agentW)), 'Fail(8)');
// 5 minOut above what the venue pays (analyst-signed)
const a5 = await mk({ minOut: 5000n }); await send('5_minOutTooHigh', d.guard, call(a5, await sign(a5)), 'Fail(14)');
// 6 expired approval
const a6 = await mk(); await send('6_expiredApproval', d.guard, call(a6, await sign(a6, analyst, BigInt(now() - 60))), 'Fail(7)');
// 7 above the human threshold with analyst signature only
const a7 = await mk({ amountIn: 20_000_001n, minOut: 1n }); await send('7_aboveThresholdNoHuman', d.guard, call(a7, await sign(a7)), 'Fail(11)');
console.log('nextNonce', (await nextNonce()).toString(), 'spentInWindow', wI.decodeFunctionResult('spentInWindow', await view(d.window, wI.encodeFunctionData('spentInWindow')))[0].toString());
console.log('tokenB at guard', (await bal(d.tokenB, d.guard)).toString());

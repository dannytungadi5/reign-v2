// KEYS=... node scripts/live-tachi2-human.mjs prepare | execute 0x<humanSig>   Human-approved swap above the threshold on the human-chain guard instance (human signs under Sepolia chainId).
import fs from 'fs'; import { ethers } from 'ethers'; import { schnorr } from '@noble/curves/secp256k1';
import { TachiClient, buildCallTx, signEVMTx, evmTxHash, evmAddressFromPubKey, maxGasFeeSats, EVM_CHAIN_ID } from '@tachibtc/tachi-sdk-ts';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys;
const priv = ethers.getBytes(keys.agent.privateKey);
const pub = Buffer.from(schnorr.getPublicKey(priv)).toString('hex'); const me = evmAddressFromPubKey(pub);
const analyst = new ethers.Wallet(keys.analyst.privateKey), agentW = new ethers.Wallet(keys.agent.privateKey);
const d = JSON.parse(fs.readFileSync('deployment-tachi2-human.json'));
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
  d.live[name] = { hash, expected: expect, simReason: rs, receiptStatus: rc?.status, gasUsed: rc?.gas_used }; fs.writeFileSync('deployment-tachi2-human.json', JSON.stringify(d, null, 2));
  await new Promise((r) => setTimeout(r, 2500)); return rc;
};
const bal = async (t, a) => tok.decodeFunctionResult('balanceOf', await view(t, tok.encodeFunctionData('balanceOf', [a])))[0];
if ((await bal(d.tokenA, d.guard)) < 100_000_000n) await send('mintTokenAToGuard', d.tokenA, tok.encodeFunctionData('mint', [d.guard, 100_000_000n]), 'ok');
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
const mode = process.argv[2]; const HUMAN = JSON.parse(fs.readFileSync('../specs/mandate-v2.json')).roles.humanSigner;
const reqPath = 'evidence/pending-human-tachi.json';
if (mode === 'prepare') {
  const t = now(); const a = await mk({ amountIn: 25_000_000n, minOut: 24_000_000n, riskScore: 30n, reasoningHash: ethers.id('tachi v2 human-approval demo: 25,000,000 units, above the 20,000,000 human threshold'), deadline: BigInt(t + 6 * 3600) });
  const an = await sign(a, analyst, BigInt(t + 6 * 3600)); const dh = gI.decodeFunctionResult('decisionHash', await view(d.guard, gI.encodeFunctionData('decisionHash', [a])))[0];
  const humanExpiry = t + 6 * 3600;
  const req = { network: 'Tachi signet', tachiChainId: String(EVM_CHAIN_ID), signingChainId: 11155111, guard: d.guard, approvals: d.approvals, humanSigner: HUMAN, action: Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])), analystRisk: '30', analystExpiry: String(an.exp), analystSig: an.sig, decisionHash: dh, humanExpiry };
  fs.writeFileSync(reqPath, JSON.stringify(req, null, 1)); console.log('request saved', reqPath, 'decisionHash', dh, 'expires', new Date(humanExpiry * 1000).toISOString());
} else if (mode === 'execute') {
  const hs = process.argv[3]; const r = JSON.parse(fs.readFileSync(reqPath)); const a = Object.fromEntries(Object.entries(r.action).map(([k, v]) => [k, /^0x/.test(String(v)) ? v : BigInt(v)]));
  const recovered = ethers.verifyTypedData({ name: 'ReignGuardT2', version: '1', chainId: r.signingChainId, verifyingContract: r.guard }, { HumanApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'expiry', type: 'uint256' }] }, { decisionHash: r.decisionHash, expiry: BigInt(r.humanExpiry) }, hs);
  console.log('human signature recovers to', recovered, 'required', r.humanSigner); if (recovered.toLowerCase() !== r.humanSigner.toLowerCase()) throw new Error('wrong signer');
  const an = { risk: 30n, exp: BigInt(r.analystExpiry), sig: r.analystSig };
  if (!d.live['1_aboveThresholdNoHumanRefused']) await send('1_aboveThresholdNoHumanRefused', d.guard, call(a, an), 'Fail(11)');
  await send('2_humanApprovedSwap', d.guard, call(a, an, BigInt(r.humanExpiry), hs), 'ok');
  console.log('tokenB at guard', (await bal(d.tokenB, d.guard)).toString());
}

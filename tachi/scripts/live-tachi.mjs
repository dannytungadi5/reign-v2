// KEYS=... node scripts/live-tachi.mjs [sim|go]   mint demo tokenA to the guard, then one analyst-approved swap through ReignGuardT on Tachi signet.
import fs from 'fs'; import { ethers } from 'ethers'; import { schnorr } from '@noble/curves/secp256k1';
import { TachiClient, buildCallTx, signEVMTx, evmTxHash, evmAddressFromPubKey, maxGasFeeSats, EVM_CHAIN_ID } from '@tachibtc/tachi-sdk-ts';
const GO = process.argv[2] === 'go';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys;
const priv = ethers.getBytes(keys.agent.privateKey);
const pub = Buffer.from(schnorr.getPublicKey(priv)).toString('hex'); const me = evmAddressFromPubKey(pub);
const analyst = new ethers.Wallet(keys.analyst.privateKey);
const d = JSON.parse(fs.readFileSync('deployment-tachi.json'));
const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' });
const art = (f, n) => new ethers.Interface(JSON.parse(fs.readFileSync(`artifacts/contracts/${f}.sol/${n}.json`, 'utf8')).abi);
const tok = art('Mocks', 'MockToken'), gI = art('ReignGuardT', 'ReignGuardT');
const code = await c.getEvmCode(d.guard); console.log('guard code bytes', (code.code.length - 2) / 2);
const view = async (to, data) => (await c.evmCall({ from: me, to, data })).return_data;
console.log('guard.agent', gI.decodeFunctionResult('agent', await view(d.guard, gI.encodeFunctionData('agent')))[0], 'me', me);
const send = async (name, to, data, gas) => {
  const sim = await c.evmCall({ from: me, to, data }); console.log(name, 'sim', sim.status, sim.gas_used, sim.error || sim.return_data?.slice(0, 80));
  if (sim.status !== 1 || !GO) return sim;
  const gasLimit = BigInt(Math.ceil(sim.gas_used * 1.3)); const n = await c.getEvmNonce(pub);
  const v = (await c.getAddressVtxos(pub)).vtxos.filter((x) => !x.spent).sort((a, b) => Number(BigInt(b.amount) - BigInt(a.amount)))[0];
  const fee = maxGasFeeSats({ gasLimit, gasPrice: 1n }); const change = BigInt(v.amount) - fee;
  const tx = buildCallTx({ inputs: [v.id], outputs: [{ owner: pub, amount: change }], pubKey: pub, nonce: n, gasLimit, gasPrice: 1n, to, data });
  const signed = await signEVMTx(tx, async (h) => schnorr.sign(h, priv)); const hash = await evmTxHash(signed);
  await c.sendEvmTx(signed); let rc; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1500)); try { rc = await c.getEvmReceipt(hash); if (rc) break; } catch {} }
  console.log(name, 'tx', hash, 'status', rc?.status, 'gas', rc?.gas_used, rc?.error || ''); await new Promise((r) => setTimeout(r, 2500));
  d.live = d.live || {}; d.live[name] = { hash, status: rc?.status, gasUsed: rc?.gas_used }; fs.writeFileSync('deployment-tachi.json', JSON.stringify(d, null, 2)); return rc;
};
const bal = async (t, a) => tok.decodeFunctionResult('balanceOf', await view(t, tok.encodeFunctionData('balanceOf', [a])))[0];
if (GO && (await bal(d.tokenA, d.guard)) === 0n) await send('mintTokenAToGuard', d.tokenA, tok.encodeFunctionData('mint', [d.guard, 1_000_000n]));
const nextNonce = gI.decodeFunctionResult('nextNonce', await view(d.guard, gI.encodeFunctionData('nextNonce')))[0];
const now = Math.floor(Date.now() / 1000);
const a = { router: d.venue, tokenIn: d.tokenA, tokenOut: d.tokenB, amountIn: 1000n, minOut: 900n, riskScore: 30n, reasoningHash: ethers.id('tachi live demo: small swap under the human threshold'), nonce: nextNonce, deadline: BigInt(now + 900) };
const dh = gI.decodeFunctionResult('decisionHash', await view(d.guard, gI.encodeFunctionData('decisionHash', [a])))[0];
const exp = BigInt(now + 900);
const sig = await analyst.signTypedData({ name: 'ReignGuardT', version: '1', chainId: EVM_CHAIN_ID, verifyingContract: d.guard }, { AnalystApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'riskScore', type: 'uint256' }, { name: 'expiry', type: 'uint256' }] }, { decisionHash: dh, riskScore: 30n, expiry: exp });
const rc = await send('executeSwap', d.guard, gI.encodeFunctionData('execute', [a, 30n, exp, sig, 0n, '0x']));
if (GO) console.log('tokenB at guard', (await bal(d.tokenB, d.guard)).toString(), 'tokenA at guard', (await bal(d.tokenA, d.guard)).toString());

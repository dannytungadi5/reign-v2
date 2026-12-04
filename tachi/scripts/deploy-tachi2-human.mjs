// KEYS=/path/<keyfile> node scripts/deploy-tachi.mjs [sim|go]
// Deploys ApprovalsHumanChainT, SpendWindowT, TachiRegistry2, ReignGuardT2 (split Regent-Tachi v2; reuses tokens and venue) on Tachi signet from the agent v2 account.
import fs from 'fs'; import { ethers } from 'ethers'; import { schnorr } from '@noble/curves/secp256k1';
import { TachiClient, buildDeployTx, signEVMTx, evmTxHash, refundVtxoId, evmAddressFromPubKey, contractAddress, maxGasFeeSats } from '@tachibtc/tachi-sdk-ts';
const GO = process.argv[2] === 'go';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys;
const priv = ethers.getBytes(keys.agent.privateKey);
const pub = Buffer.from(schnorr.getPublicKey(priv)).toString('hex');
if (pub !== '773b8e53589f9f6f2fa6d74773516f1fc57dd6351004a3cc937a6cd5ef72f09f') throw new Error('unexpected agent pubkey');
const me = evmAddressFromPubKey(pub);
const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' });
const art = (f, n) => JSON.parse(fs.readFileSync(`artifacts/contracts/${f}.sol/${n}.json`, 'utf8'));
const enc = (t, v) => ethers.AbiCoder.defaultAbiCoder().encode(t, v).slice(2);
const mandate = JSON.parse(fs.readFileSync('../specs/mandate-v2.json', 'utf8'));
const L = mandate.limits, R = mandate.roles;
const mandateHash = ethers.keccak256(fs.readFileSync('../specs/mandate-v2.json'));
const old = JSON.parse(fs.readFileSync('deployment-tachi.json')); const HUMAN_CHAIN_ID = 11155111n; // Sepolia: a network every wallet has built in
const out = fs.existsSync('deployment-tachi2-human.json') ? JSON.parse(fs.readFileSync('deployment-tachi2-human.json')) : { deployer: me, pubKey: pub, tokenA: old.tokenA, tokenB: old.tokenB, venue: old.venue, txs: {} };
const save = () => fs.writeFileSync('deployment-tachi2-human.json', JSON.stringify(out, null, 2));
let nonce = await c.getEvmNonce(pub);
const addr = (k) => contractAddress(me, nonce + BigInt(order.indexOf(k)));
const order = ['approvals', 'window', 'registry', 'guard'];
const base = out.baseNonce !== undefined ? BigInt(out.baseNonce) : nonce; out.baseNonce = String(base);
const A = Object.fromEntries(order.map((k) => [k, contractAddress(me, base + BigInt(order.indexOf(k)))]));
const init = {
  approvals: () => art('ApprovalsHumanChainT', 'ApprovalsHumanChainT').bytecode + enc(['address', 'address', 'uint256', 'uint256', 'uint256'], [R.analyst, R.humanSigner, L.riskThreshold, L.maxScoreDivergence, HUMAN_CHAIN_ID]),
  window: () => art('SpendWindowT', 'SpendWindowT').bytecode + enc(['address', 'uint256'], [A.guard, L.maxPerDay]),
  registry: () => art('TachiRegistry2', 'TachiRegistry2').bytecode + enc(['address', 'address', 'address', 'uint256', 'address[]', 'address[]'], [R.admin, R.guardian, A.guard, L.minDelaySeconds, [out.tokenA, out.tokenB], [out.venue]]),
  guard: () => art('ReignGuardT2', 'ReignGuardT2').bytecode + enc(['address', 'address', 'address', 'address', 'bytes32', 'uint256', 'uint256'], [me, A.registry, A.approvals, A.window, mandateHash, L.maxPerAction, L.approvalThreshold].map((x, i) => i > 4 ? BigInt(x) : x)),
};
console.log('deployer', me, 'nonce', nonce, 'base', base, 'mode', GO ? 'GO' : 'sim');
console.log('planned', JSON.stringify(A));
for (const k of order) {
  if (out.txs[k]?.status === 1) { console.log(k, 'already deployed', out[k]); continue; }
  const d = init[k]();
  const sim = await c.evmCall({ from: me, data: d });
  console.log(k, 'sim status', sim.status, 'gas', sim.gas_used, sim.error || '');
  if (sim.status !== 1) throw new Error(k + ' sim failed');
  const gasLimit = BigInt(Math.min(1_000_000, Math.ceil(sim.gas_used * 1.2)));
  if (!GO) continue;
  const n = await c.getEvmNonce(pub); if (n !== base + BigInt(order.indexOf(k))) throw new Error('nonce drift ' + n);
  const v = (await c.getAddressVtxos(pub)).vtxos.filter((x) => !x.spent).sort((a, b) => Number(BigInt(b.amount) - BigInt(a.amount)))[0];
  if (!v) throw new Error('no VTXO');
  const tx0 = { inputs: [v.id], pubKey: pub, nonce: n, gasLimit, gasPrice: 1n, initCode: d };
  const fee = maxGasFeeSats({ gasLimit, gasPrice: 1n });
  const change = BigInt(v.amount) - fee;
  if (change < 0n) throw new Error('VTXO too small');
  const tx = buildDeployTx({ ...tx0, outputs: change > 0n ? [{ owner: pub, amount: change }] : [] });
  const signed = await signEVMTx(tx, async (h) => schnorr.sign(h, priv));
  const hash = await evmTxHash(signed);
  const res = await c.sendEvmTx(signed);
  console.log(k, 'sent', hash, JSON.stringify(res).slice(0, 160));
  let rc; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1500)); try { rc = await c.getEvmReceipt(hash); if (rc) break; } catch {} }
  if (!rc) throw new Error(k + ' no receipt yet: ' + hash);
  out.txs[k] = { hash, status: rc.status, gasUsed: rc.gas_used, address: rc.contract_address, maxFeeSats: String(fee) };
  out[k] = rc.contract_address; save();
  console.log(k, 'receipt status', rc.status, 'gas', rc.gas_used, rc.contract_address, rc.error || '');
  if (rc.status !== 1) throw new Error(k + ' deploy failed on chain');
  if (rc.contract_address?.toLowerCase() !== A[k].toLowerCase()) throw new Error('address mismatch');
  await new Promise((r) => setTimeout(r, 2500)); // let the refund VTXO index
}
console.log(JSON.stringify(out, null, 2));

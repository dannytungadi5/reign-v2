// Cross-chain policy parity check. Reads the SAME limits, roles and mandate hash from the Hedera guard and every Tachi guard,
// compares them to specs/mandate-v2.json, and (if present) to the ENS records. Read-only. node scripts/verify-parity.mjs
// What it proves: same mandate hash, same numeric limits, same roles. What it does NOT prove: identical code (the Tachi guards are smaller variants).
import fs from 'fs'; import { ethers } from 'ethers'; import { TachiClient } from '@tachibtc/tachi-sdk-ts';
const root = new URL('..', import.meta.url).pathname; const J = (p) => JSON.parse(fs.readFileSync(root + p, 'utf8'));
const mandate = J('specs/mandate-v2.json'); const L = mandate.limits, R = mandate.roles; const mHash = ethers.keccak256(fs.readFileSync(root + 'specs/mandate-v2.json'));
const exp = { mandateHash: mHash.toLowerCase(), maxPerAction: String(L.maxPerAction), maxPerDay: String(L.maxPerDay), approvalThreshold: String(L.approvalThreshold), riskThreshold: String(L.riskThreshold), maxScoreDivergence: String(L.maxScoreDivergence), minDelay: String(L.minDelaySeconds), analyst: R.analyst.toLowerCase(), humanSigner: R.humanSigner.toLowerCase(), admin: R.admin.toLowerCase(), guardian: R.guardian.toLowerCase() };
const pubDep = J('deployment-public.json'), t1 = J('tachi/deployment-tachi.json'), t2 = J('tachi/deployment-tachi2.json'), t2a = J('tachi/deployment-tachi2-amm.json'), t2h = J('tachi/deployment-tachi2-human.json');
const art = (f, n) => new ethers.Interface(J(`${f.startsWith('Reign') && (n === 'ReignGuardV3' || n === 'ReignGuardV4' || n === 'ReignGuardV5') ? '' : 'tachi/'}artifacts/contracts/${f}.sol/${n}.json`).abi);
const norm = (v) => (typeof v === 'string' ? v.toLowerCase() : v.toString());
// Hedera (JSON-RPC)
const hp = new ethers.JsonRpcProvider('https://testnet.hashio.io/api');
const hI = art('ReignGuardV3', 'ReignGuardV3'); const hg = new ethers.Contract(pubDep.guard, hI, hp);
const rows = [];
const hed = {}; for (const k of ['mandateHash', 'maxPerAction', 'maxPerDay', 'approvalThreshold', 'riskThreshold', 'maxScoreDivergence', 'minDelay', 'analyst', 'humanSigner', 'admin', 'guardian']) hed[k] = norm(await hg[k]());
rows.push({ chain: 'Hedera testnet', name: 'ReignGuardV3', address: pubDep.guard, values: hed });
// Hedera quorum guard V4 (own mandate file: v2 plus analyst2)
const m4 = J('specs/mandate-v4.json'); const q = J('deployment-quorum.json'); const exp4 = { ...exp, mandateHash: ethers.keccak256(fs.readFileSync(root + 'specs/mandate-v4.json')).toLowerCase(), analyst2: m4.roles.analyst2.toLowerCase() };
const h4 = new ethers.Contract(q.guard, art('ReignGuardV4', 'ReignGuardV4'), hp); const v4 = {}; for (const k of ['mandateHash', 'maxPerAction', 'maxPerDay', 'approvalThreshold', 'riskThreshold', 'maxScoreDivergence', 'minDelay', 'analyst', 'analyst2', 'humanSigner', 'admin', 'guardian']) v4[k] = norm(await h4[k]());
rows.push({ chain: 'Hedera testnet', name: 'ReignGuardV4 (2-of-2 quorum, mandate-v4)', address: q.guard, values: v4, exp: exp4 });
// Hedera V5 (two analysts, two humans; own mandate file)
const m5 = J('specs/mandate-v5.json'); const d5 = J('deployment-v5.json'); const exp5 = { ...exp, mandateHash: ethers.keccak256(fs.readFileSync(root + 'specs/mandate-v5.json')).toLowerCase(), analyst2: m5.roles.analyst2.toLowerCase(), humanSigner2: m5.roles.humanSigner2.toLowerCase() };
const h5 = new ethers.Contract(d5.guard, art('ReignGuardV5', 'ReignGuardV5'), hp); const v5 = {}; for (const k of ['mandateHash', 'maxPerAction', 'maxPerDay', 'approvalThreshold', 'riskThreshold', 'maxScoreDivergence', 'minDelay', 'analyst', 'analyst2', 'humanSigner', 'humanSigner2', 'admin', 'guardian']) v5[k] = norm(await h5[k]());
rows.push({ chain: 'Hedera testnet', name: 'ReignGuardV5 (2 analysts + 2 humans, mandate-v5)', address: d5.guard, values: v5, exp: exp5 });
// Hedera V6 (same contract code as V5, new instance; analyst 2 is a second party; own mandate file)
const m6 = J('specs/mandate-v6.json'); const d6 = J('deployment-v6.json'); const exp6 = { ...exp, mandateHash: ethers.keccak256(fs.readFileSync(root + 'specs/mandate-v6.json')).toLowerCase(), analyst2: m6.roles.analyst2.toLowerCase(), humanSigner2: m6.roles.humanSigner2.toLowerCase() };
const h6 = new ethers.Contract(d6.guard, art('ReignGuardV5', 'ReignGuardV5'), hp); const v6 = {}; for (const k of ['mandateHash', 'maxPerAction', 'maxPerDay', 'approvalThreshold', 'riskThreshold', 'maxScoreDivergence', 'minDelay', 'analyst', 'analyst2', 'humanSigner', 'humanSigner2', 'admin', 'guardian']) v6[k] = norm(await h6[k]());
rows.push({ chain: 'Hedera testnet', name: 'V6: ReignGuardV5 code, analyst 2 run by a second party (mandate-v6)', address: d6.guard, values: v6, exp: exp6 });
// Tachi (SDK evmCall, no JSON-RPC)
const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' }); const me = '0x2e563894754afead65febe2d970e4f4e72552826';
const call = async (iface, to, fn) => iface.decodeFunctionResult(fn, (await c.evmCall({ from: me, to, data: iface.encodeFunctionData(fn) })).return_data)[0];
const tachiGuard = async (label, guard, gArt, v2) => {
  const gi = art(gArt[0], gArt[1]); const v = {};
  for (const k of ['mandateHash', 'maxPerAction', 'approvalThreshold']) v[k] = norm(await call(gi, guard, k));
  if (v2) {
    const ap = art('ApprovalsT', 'ApprovalsT'); const aa = await call(gi, guard, 'approvals'); const apI = (label.includes('human-chain') ? art('ApprovalsHumanChainT', 'ApprovalsHumanChainT') : ap);
    for (const k of ['analyst', 'humanSigner', 'riskThreshold']) v[k] = norm(await call(apI, aa, k)); v.maxScoreDivergence = norm(await call(apI, aa, 'maxDivergence'));
    const reg = await call(gi, guard, 'registry'); const ri = art('TachiRegistry2', 'TachiRegistry2'); for (const k of ['admin', 'guardian', 'minDelay']) v[k] = norm(await call(ri, reg, k));
    const win = await call(gi, guard, 'window'); v.maxPerDay = norm(await call(art('SpendWindowT', 'SpendWindowT'), win, 'maxPerDay'));
  } else {
    for (const k of ['analyst', 'humanSigner', 'riskThreshold', 'maxPerDay']) v[k] = norm(await call(gi, guard, k)); v.maxScoreDivergence = norm(await call(gi, guard, 'maxDivergence'));
    const reg = await call(gi, guard, 'registry'); const ri = art('TachiRegistry', 'TachiRegistry'); for (const k of ['admin', 'guardian', 'minDelay']) v[k] = norm(await call(ri, reg, k));
  }
  rows.push({ chain: 'Tachi signet', name: label, address: guard, values: v });
};
await tachiGuard('ReignGuardT (first variant)', t1.guard, ['ReignGuardT', 'ReignGuardT'], false);
await tachiGuard('ReignGuardT2 (split)', t2.guard, ['ReignGuardT2', 'ReignGuardT2'], true);
await tachiGuard('ReignGuardT2 (demo AMM instance)', t2a.guard, ['ReignGuardT2', 'ReignGuardT2'], true);
await tachiGuard('ReignGuardT2 (human-chain instance)', t2h.guard, ['ReignGuardT2', 'ReignGuardT2'], true);
let fails = 0;
for (const r of rows) { r.checks = {}; for (const [k, e] of Object.entries(r.exp ?? exp)) { const ok = r.values[k] === e; r.checks[k] = ok; if (!ok) fails++; } }
// ENS (Sepolia, via public RPC). Records are optional until written.
let ens = null;
try {
  const { createPublicClient, http, parseAbi, namehash, toHex, encodeFunctionData, decodeAbiParameters } = await import('viem'); const { packetToBytes } = await import('viem/ens'); const { sepolia } = await import('viem/chains');
  const pub = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') }); const UR = '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe';
  const ur = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']); const t = parseAbi(['function text(bytes32,string) view returns (string)']);
  const name = J('ens/ens-public.json').name; ens = { name };
  for (const k of ['reign.mandateHash', 'reign.guard', 'reign.guard.hedera', 'reign.guard.tachi', 'reign.guard.tachi.split', 'reign.guard.tachi.amm', 'reign.guard.tachi.first', 'reign.parity', 'reign.guard.hedera.quorum']) {
    const raw = (await pub.readContract({ address: UR, abi: ur, functionName: 'resolve', args: [toHex(packetToBytes(name)), encodeFunctionData({ abi: t, functionName: 'text', args: [namehash(name), k] })] }))[0];
    ens[k] = decodeAbiParameters([{ type: 'string' }], raw)[0];
  }
} catch (e) { ens = { error: String(e.message).slice(0, 120) }; }
const out = { at: new Date().toISOString(), mandateHash: mHash, expected: exp, note: 'Parity of mandate hash, limits and roles. Units differ: Hedera amounts are WHBAR tinybar, Tachi amounts are demo-token units. Tachi guards are variants, not identical code.', guards: rows, ens, failures: fails };
fs.writeFileSync(root + 'tachi/evidence/parity.json', JSON.stringify(out, null, 1));
for (const r of rows) console.log((Object.values(r.checks).every(Boolean) ? 'PASS' : 'FAIL'), r.chain, r.name, r.address, Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k).join(','));
console.log('ENS', JSON.stringify(ens)); console.log('failures', fails);

// Read-only ENS + ERC-8004 re-audit on Sepolia; writes evidence/ens-audit.json. node ens/audit.mjs
import { createPublicClient, http, parseAbi, namehash, toHex, encodeFunctionData, decodeAbiParameters, keccak256 } from 'viem'; import { packetToBytes } from 'viem/ens'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const root = new URL('..', import.meta.url); const J = (p) => JSON.parse(fs.readFileSync(new URL(p, root)));
const E = J('ens/ens-public.json'), dep = J('deployment-public.json'), a8 = J('ens/erc8004-public.json'), rec = J('ens/tachi-records-public.json');
const pub = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') }); const UR = '0x85edf8b6b7d4211e2b07aa687506b746357b92cf';
const ur = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']); const T = parseAbi(['function text(bytes32,string) view returns (string)']), A = parseAbi(['function addr(bytes32) view returns (address)']);
const q = async (name, data) => (await pub.readContract({ address: UR, abi: ur, functionName: 'resolve', args: [toHex(packetToBytes(name)), data] }))[0];
const text = async (name, k) => decodeAbiParameters([{ type: 'string' }], await q(name, encodeFunctionData({ abi: T, functionName: 'text', args: [namehash(name), k] })))[0];
const addr = async (name) => decodeAbiParameters([{ type: 'address' }], await q(name, encodeFunctionData({ abi: A, functionName: 'addr', args: [namehash(name)] })))[0];
const mandate = '0x' + Buffer.from(keccak256(fs.readFileSync(new URL('specs/mandate-v2.json', root)))).toString('hex').replace(/^0x/, '');
const out = { at: new Date().toISOString(), network: 'Ethereum Sepolia (ENSv2)', checks: [] }; const chk = (name, ok, detail) => { out.checks.push({ name, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, detail ?? ''); };
const name = E.name;
chk('root addr resolves to the executor agent', (await addr(name)).toLowerCase() === a8.owner.toLowerCase(), await addr(name));
chk('reign.mandateHash equals keccak256(specs/mandate-v2.json)', (await text(name, 'reign.mandateHash')).toLowerCase() === keccak256(fs.readFileSync(new URL('specs/mandate-v2.json', root))).toLowerCase(), await text(name, 'reign.mandateHash'));
chk('reign.guard equals the Hedera guard in deployment-public.json', (await text(name, 'reign.guard')).toLowerCase() === dep.guard.toLowerCase());
for (const [k, v] of Object.entries(rec.records)) chk(`${k} readback equals what was written`, (await text(name, k)) === v.value, v.tx);
for (const sub of ['executor', 'analyst']) { const n = `${sub}.${name}`; out[n] = { addr: await addr(n), 'reign.status': await text(n, 'reign.status'), 'reign.guard': await text(n, 'reign.guard') }; chk(`${n} resolves`, !!out[n].addr, JSON.stringify(out[n])); }
const abi8 = parseAbi(['function ownerOf(uint256) view returns (address)', 'function tokenURI(uint256) view returns (string)']);
const own = await pub.readContract({ address: a8.registry, abi: abi8, functionName: 'ownerOf', args: [BigInt(a8.agentId)] }); chk('ERC-8004 agentId owner is the executor agent', own.toLowerCase() === a8.owner.toLowerCase(), own);
const uri = await pub.readContract({ address: a8.registry, abi: abi8, functionName: 'tokenURI', args: [BigInt(a8.agentId)] }); const card = JSON.parse(uri.startsWith('data:') ? Buffer.from(uri.split(',')[1], uri.includes('base64') ? 'base64' : 'utf8').toString() : '{}');
chk('8004 card mentions the Hedera guard and the ENS name', JSON.stringify(card).toLowerCase().includes(dep.guard.toLowerCase()) && JSON.stringify(card).includes(name));
for (const [n, h] of [['ENS register', E.registerTx], ['set resolver', E.setResolverTx], ['ERC-8004 register', a8.tx], ...Object.entries(rec.records).map(([k, v]) => [`record ${k}`, v.tx])]) { const r = await pub.getTransactionReceipt({ hash: h }); chk(`tx ${n} status success`, r.status === 'success', `${h} block ${r.blockNumber}`); }
out.notChecked = ['Whether the executor key is REFUSED when it tries to write reign.guard (a write attempt; not re-run in this read-only audit). The reign.guard values on executor. and analyst. were written by the owner key in ens/fleet.mjs, which is why they are set.', 'ENS mainnet: skipped on purpose; everything is Sepolia.'];
out.failures = out.checks.filter((c) => !c.ok).length; fs.writeFileSync(new URL('tachi/evidence/ens-audit.json', root), JSON.stringify(out, null, 1)); console.log('failures', out.failures);

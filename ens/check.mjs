// Read the name back the way an app would: through the official ENSv2 UniversalResolver. node ens/check.mjs [name]
import { createPublicClient, http, parseAbi, namehash, toHex, encodeFunctionData, decodeAbiParameters } from 'viem'; import { packetToBytes } from 'viem/ens'; import { sepolia } from 'viem/chains';
const name = process.argv[2] || 'reign-regent.eth'; const UR = '0x85edf8b6b7d4211e2b07aa687506b746357b92cf';
const pub = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') });
const ur = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']); const t = parseAbi(['function text(bytes32,string) view returns (string)']), a = parseAbi(['function addr(bytes32) view returns (address)']);
const q = async (data) => (await pub.readContract({ address: UR, abi: ur, functionName: 'resolve', args: [toHex(packetToBytes(name)), data] }))[0];
const node = namehash(name); const out = { name };
out.addr = decodeAbiParameters([{ type: 'address' }], await q(encodeFunctionData({ abi: a, functionName: 'addr', args: [node] })))[0];
for (const k of ['description', 'reign.mandateHash', 'reign.guard', 'reign.hcs.executor', 'reign.hcs.analyst']) out[k] = decodeAbiParameters([{ type: 'string' }], await q(encodeFunctionData({ abi: t, functionName: 'text', args: [node, k] })))[0];
console.log(JSON.stringify(out, null, 1));

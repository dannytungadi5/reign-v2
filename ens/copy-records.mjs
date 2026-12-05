// Copy the records of reign-regent.eth from the superseded ENSv2 Sepolia deployment to the resolver on the current deployment.
// KEYS=... RESOLVER=0x... [NAME=sub.reign-regent.eth TEXT_KEYS=k1,k2 SKIP_ADDR=1] node ens/copy-records.mjs
import { createPublicClient, createWalletClient, http, parseAbi, toHex, encodeFunctionData, decodeAbiParameters } from 'viem';
import { privateKeyToAccount } from 'viem/accounts'; import { packetToBytes } from 'viem/ens'; import { sepolia } from 'viem/chains'; import fs from 'fs'; import { namehash } from 'viem';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const name = process.env.NAME || 'reign-regent.eth'; const KEYS_LIST = (process.env.TEXT_KEYS || 'description,agent-context,reign.mandateHash,reign.guard,reign.hcs.executor,reign.hcs.analyst').split(','); const P = process.env.RESOLVER; const OLD_UR = '0x85edf8b6b7d4211e2b07aa687506b746357b92cf';
const transport = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport });
const acct = privateKeyToAccount(keys.ensOwner.privateKey); const w = createWalletClient({ account: acct, chain: sepolia, transport });
const dn = toHex(packetToBytes(name)); const ur = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']); const t = parseAbi(['function text(bytes32,string) view returns (string)']);
const old = async (k) => decodeAbiParameters([{ type: 'string' }], (await pub.readContract({ address: OLD_UR, abi: ur, functionName: 'resolve', args: [dn, encodeFunctionData({ abi: t, functionName: 'text', args: [namehash(name), k] })] }))[0])[0];
const rabi = parseAbi(['function setAddress(bytes name, uint256 coinType, bytes addressBytes)', 'function setText(bytes name, string key, string value)']);
const send = async (n, req) => { const h = await w.writeContract(req); const rc = await pub.waitForTransactionReceipt({ hash: h }); console.log(n, h, rc.status); if (rc.status !== 'success') throw new Error(n + ' failed'); };
const addrOld = decodeAbiParameters([{ type: 'address' }], (await pub.readContract({ address: OLD_UR, abi: ur, functionName: 'resolve', args: [dn, encodeFunctionData({ abi: parseAbi(['function addr(bytes32) view returns (address)']), functionName: 'addr', args: [namehash(name)] })] }))[0])[0];
if (!process.env.SKIP_ADDR && addrOld !== '0x0000000000000000000000000000000000000000') await send('setAddress', { address: P, abi: rabi, functionName: 'setAddress', args: [dn, 60n, addrOld] });
for (const k of KEYS_LIST) await send('setText ' + k, { address: P, abi: rabi, functionName: 'setText', args: [dn, k, await old(k)] });

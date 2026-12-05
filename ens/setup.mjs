// Stage 3: own PermissionedResolver (ENSv2 needs it), point the name at it, write the Regent records.
// KEYS=... node ens/setup.mjs <label> <registerTxHash>
import { createPublicClient, createWalletClient, http, parseAbi, namehash, toHex, hexToBigInt, keccak256, encodeFunctionData } from 'viem';
import { privateKeyToAccount } from 'viem/accounts'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const label = process.argv[2]; const regTx = process.argv[3];
const dep = JSON.parse(fs.readFileSync(new URL('../deployment-public.json', import.meta.url))); const topics = JSON.parse(fs.readFileSync(new URL('../topics.json', import.meta.url)));
const REG = '0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4', FACTORY = '0xda70306c98e97ece36f997a21368e53298572991', IMPL = '0x115eb53f0c60696633855f90b138178fb40b2b2c'; // current ENSv2 Sepolia deployment
const transport = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport });
const acct = privateKeyToAccount(keys.ensOwner.privateKey); const w = createWalletClient({ account: acct, chain: sepolia, transport });
const send = async (name, req) => { const h = await w.writeContract(req); const rc = await pub.waitForTransactionReceipt({ hash: h }); console.log(name, h, rc.status); if (rc.status !== 'success') throw new Error(name + ' failed'); return h; };
const rc = await pub.getTransactionReceipt({ hash: regTx }); const tokenId = hexToBigInt(rc.logs.find((l) => l.address.toLowerCase() === REG && l.topics[0].startsWith('0x2fe09391')).topics[1]); console.log('tokenId', tokenId);
const rabi = parseAbi(['function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)', 'function setAddr(bytes32,address)', 'function setText(bytes32,string,string)', 'function text(bytes32,string) view returns (string)', 'function addr(bytes32) view returns (address)']);
const salt = BigInt(keccak256(toHex(label + Date.now())));
const init = encodeFunctionData({ abi: rabi, functionName: 'initialize', args: [[{ account: acct.address, roleBitmap: BigInt('0x' + '1'.repeat(64)) }], []] });
const fabi = parseAbi(['function deployProxy(address,uint256,bytes) returns (address)']);
const { result: proxy } = await pub.simulateContract({ account: acct, address: FACTORY, abi: fabi, functionName: 'deployProxy', args: [IMPL, salt, init] });
await send('deployProxy', { address: FACTORY, abi: fabi, functionName: 'deployProxy', args: [IMPL, salt, init] }); console.log('resolver', proxy);
await send('setResolver', { address: REG, abi: parseAbi(['function setResolver(uint256,address)']), functionName: 'setResolver', args: [tokenId, proxy] });
const node = namehash(label + '.eth');
const ctx = `# reign-regent (Regent, v2)\nmandateHash: ${dep.mandateHash}\nhedera-guard: ${dep.guard} (chain 296, ReignGuardV3)\nhcs-executor: ${topics.topicExecutor}\nhcs-analyst: ${topics.topicAnalyst}\nrule: the guard builds the call and checks an independent analyst signature. Verify: node agent2/verify.mjs`;
await send('setAddr', { address: proxy, abi: rabi, functionName: 'setAddr', args: [node, '0x37a94cF1A3aD7B18Ff0BE02318186dE2F03e1CaB'] });
for (const [k, v] of [['description', 'Regent: an agent whose every swap is built by its guard contract and signed off by an independent analyst. Do not trust the agent. Re-check it.'], ['agent-context', ctx], ['reign.mandateHash', dep.mandateHash], ['reign.guard', dep.guard], ['reign.hcs.executor', topics.topicExecutor], ['reign.hcs.analyst', topics.topicAnalyst]]) await send('setText ' + k, { address: proxy, abi: rabi, functionName: 'setText', args: [node, k, v] });
fs.writeFileSync(new URL('./ens-public.json', import.meta.url), JSON.stringify({ name: label + '.eth', chain: 'sepolia (ENSv2)', registerTx: regTx, tokenId: tokenId.toString(), resolver: proxy, owner: acct.address }, null, 2));
console.log('readback addr', await pub.readContract({ address: proxy, abi: rabi, functionName: 'addr', args: [node] }));
process.exit(0);

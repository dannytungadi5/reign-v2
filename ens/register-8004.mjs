// ERC-8004 identity for Regent on Sepolia. The registration JSON is a data: URI (the repo is private until submission; nothing here is secret).
import { createPublicClient, createWalletClient, http, parseAbi, decodeEventLog } from 'viem'; import { sepolia } from 'viem/chains'; import { privateKeyToAccount } from 'viem/accounts'; import fs from 'fs';
const REG = '0x8004A818BFB912233c491871b3d84c89A494BD9e';
const dep = JSON.parse(fs.readFileSync(new URL('../deployment-public.json', import.meta.url))); const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const acct = privateKeyToAccount(keys.agent.privateKey);
const card = { type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1', name: 'Regent (reign-regent.eth)', description: 'Executor agent whose every swap is built by its guard contract and signed off by an independent analyst. Hedera testnet guard ' + dep.guard + '. Verify with agent2/verify.mjs.', services: [{ name: 'ENS', endpoint: 'reign-regent.eth', version: 'v2' }, { name: 'HCS-executor', endpoint: '0.0.11725231' }, { name: 'HCS-analyst', endpoint: '0.0.11725233' }], active: true, mandateHash: dep.mandateHash };
const URI = 'data:application/json;base64,' + Buffer.from(JSON.stringify(card)).toString('base64');
const t = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport: t }); const wal = createWalletClient({ account: acct, chain: sepolia, transport: t });
const abi = parseAbi(['function register(string agentURI) returns (uint256)', 'function tokenURI(uint256) view returns (string)', 'function ownerOf(uint256) view returns (address)', 'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)']);
const hash = await wal.writeContract({ address: REG, abi, functionName: 'register', args: [URI] }); const rc = await pub.waitForTransactionReceipt({ hash });
let id = null; for (const l of rc.logs) { try { const e = decodeEventLog({ abi, data: l.data, topics: l.topics }); if (e.eventName === 'Transfer') id = e.args.tokenId; } catch {} }
const owner = await pub.readContract({ address: REG, abi, functionName: 'ownerOf', args: [id] });
fs.writeFileSync(new URL('./erc8004-public.json', import.meta.url), JSON.stringify({ registry: REG, agentId: id.toString(), owner, tx: hash, uriKind: 'data-uri', card }, null, 2));
console.log('tx', hash, rc.status, 'agentId', id.toString(), 'owner', owner); process.exit(0);

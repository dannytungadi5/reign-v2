// 5 Dec 2026: replace the word "independent" in three Sepolia ENS text records (accuracy fix). Owner key from KEYS (never committed).
// KEYS=... node ens/update-wording.mjs [go]    without "go" it only simulates.
import { createPublicClient, createWalletClient, http, parseAbi, namehash } from 'viem'; import { privateKeyToAccount } from 'viem/accounts'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const go = process.argv[2] === 'go';
const RES = '0x437500D6d0B6Ea7184C9a9F7940B87B6c7aF6221'; const transport = http('https://ethereum-sepolia-rpc.publicnode.com');
const pub = createPublicClient({ chain: sepolia, transport }); const acct = privateKeyToAccount(keys.ensOwner.privateKey); const w = createWalletClient({ account: acct, chain: sepolia, transport });
const abi = parseAbi(['function setText(bytes32,string,string)', 'function text(bytes32,string) view returns (string)']);
const root = 'reign-regent.eth';
const old = await pub.readContract({ address: RES, abi, functionName: 'text', args: [namehash(root), 'agent-context'] });
const edits = [
  [root, 'description', 'Regent: an agent whose every swap is built by its guard contract and needs a signature from a separate analyst key (same operator). Do not trust the agent. Re-check it.'],
  [root, 'agent-context', old.replace('checks an independent analyst signature', 'checks a signature from a separate analyst key (same operator)')],
  ['analyst.' + root, 'reign.role', 'separate-key-analyst'],
];
for (const [n, k, v] of edits) {
  const req = { account: acct, address: RES, abi, functionName: 'setText', args: [namehash(n), k, v] };
  try { await pub.simulateContract(req); console.log('sim ok', n, k); } catch (e) { console.log('sim FAIL', n, k, String(e.shortMessage || e.message).slice(0, 160)); continue; }
  if (go) { const h = await w.writeContract(req); const rc = await pub.waitForTransactionReceipt({ hash: h }); console.log('tx', n, k, h, rc.status); }
}
process.exit(0);

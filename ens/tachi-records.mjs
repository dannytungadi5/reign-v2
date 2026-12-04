// Owner-only: write the Tachi contract records and the parity statement on reign-regent.eth (Sepolia). KEYS=... node ens/tachi-records.mjs
import { createPublicClient, createWalletClient, http, parseAbi, namehash } from 'viem'; import { privateKeyToAccount } from 'viem/accounts'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const J = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const E = J('./ens-public.json'), dep = J('../deployment-public.json'), t1 = J('../tachi/deployment-tachi.json'), t2 = J('../tachi/deployment-tachi2.json'), ta = J('../tachi/deployment-tachi2-amm.json'), th = J('../tachi/deployment-tachi2-human.json');
const transport = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport });
const owner = privateKeyToAccount(keys.ensOwner.privateKey); const w = createWalletClient({ account: owner, chain: sepolia, transport });
const abi = parseAbi(['function setText(bytes32,string,string)', 'function text(bytes32,string) view returns (string)']); const node = namehash(E.name);
const recs = [
  ['reign.guard.hedera', dep.guard],
  ['reign.guard.tachi', th.guard],
  ['reign.guard.tachi.split', t2.guard],
  ['reign.guard.tachi.amm', ta.guard],
  ['reign.guard.tachi.first', t1.guard],
  ['reign.parity', `Same mandate hash ${dep.mandateHash}, limits and roles on Hedera testnet and Tachi signet guards (Tachi guards are smaller variants, not identical code). Check: node scripts/verify-parity.mjs`],
];
const out = { name: E.name, records: {} };
for (const [k, v] of recs) {
  const cur = await pub.readContract({ address: E.resolverProxy, abi, functionName: 'text', args: [node, k] }).catch(() => '');
  if (cur === v) { console.log(k, 'already set'); out.records[k] = { value: v, tx: 'already set' }; continue; }
  const h = await w.writeContract({ address: E.resolverProxy, abi, functionName: 'setText', args: [node, k, v] }); const rc = await pub.waitForTransactionReceipt({ hash: h });
  console.log(k, h, rc.status); out.records[k] = { value: v, tx: h, status: rc.status };
}
fs.writeFileSync(new URL('./tachi-records-public.json', import.meta.url), JSON.stringify(out, null, 1));

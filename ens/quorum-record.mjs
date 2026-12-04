// Owner-only: write the V4 quorum guard record on reign-regent.eth (Sepolia). KEYS=... node ens/quorum-record.mjs
import { createPublicClient, createWalletClient, http, parseAbi, namehash } from 'viem'; import { privateKeyToAccount } from 'viem/accounts'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const J = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const E = J('./ens-public.json'), q = J('../deployment-quorum.json');
const transport = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport });
const w = createWalletClient({ account: privateKeyToAccount(keys.ensOwner.privateKey), chain: sepolia, transport });
const abi = parseAbi(['function setText(bytes32,string,string)', 'function text(bytes32,string) view returns (string)']); const node = namehash(E.name);
const recs = [['reign.guard.hedera.quorum', q.guard], ['reign.quorum', `2-of-2 analyst quorum guard on Hedera testnet (two analyst keys, two LLM providers, same operator). mandateHash ${q.mandateHash}. 1-of-2 refused on chain tx 0xa519d9f9284ec700fdce45b0e1d65469b76dbaee7219731d673d81ea38934e8a, 2-of-2 swap tx 0x30c62c84713e73ca9a019e8712e6700cbce83b720f7c99551bb5a895ecfe5468.`]];
const out = { name: E.name, records: {} };
for (const [k, v] of recs) {
  const cur = await pub.readContract({ address: E.resolverProxy, abi, functionName: 'text', args: [node, k] }).catch(() => '');
  if (cur === v) { out.records[k] = { value: v, tx: 'already set' }; continue; }
  const h = await w.writeContract({ address: E.resolverProxy, abi, functionName: 'setText', args: [node, k, v] }); const rc = await pub.waitForTransactionReceipt({ hash: h });
  const back = await pub.readContract({ address: E.resolverProxy, abi, functionName: 'text', args: [node, k] });
  console.log(k, h, rc.status, 'readback', back === v); out.records[k] = { value: v, tx: h, status: rc.status, readbackEqual: back === v };
}
fs.writeFileSync(new URL('./quorum-record-public.json', import.meta.url), JSON.stringify(out, null, 1));

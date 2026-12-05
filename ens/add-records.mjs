// KEYS=... node ens/add-records.mjs   Adds NEW text records to reign-regent.eth (Sepolia ENSv2). Existing records, incl. reign.guard (V3), are not changed.
import { createPublicClient, createWalletClient, http, parseAbi, toHex } from 'viem'; import { packetToBytes } from 'viem/ens';
import { privateKeyToAccount } from 'viem/accounts'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys;
const info = JSON.parse(fs.readFileSync(new URL('./ens-public.json', import.meta.url)));
const v6 = JSON.parse(fs.readFileSync(new URL('../deployment-v6.json', import.meta.url)));
const transport = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport });
const acct = privateKeyToAccount(keys.ensOwner.privateKey); const w = createWalletClient({ account: acct, chain: sepolia, transport });
const abi = parseAbi(['function setText(bytes name, string key, string value)']);
const node = toHex(packetToBytes(info.name)); // this resolver takes the DNS-encoded name
// ERC-7930 interoperable address of the ERC-8004 registry on Sepolia (chain 11155111 = 0xaa36a7), ENSIP-25 key format
const REG8004 = '0x8004A818BFB912233c491871b3d84c89A494BD9e'.toLowerCase().slice(2);
const reg7930 = '0x' + '0001' + '0000' + '03' + 'aa36a7' + '14' + REG8004;
const recs = [
  ['agent-endpoint[web]', 'https://dannytungadi5.github.io/regent-sign/verify.html'],
  [`agent-registration[${reg7930}][11606]`, '1'],
  ['reign.guard.hedera.v6', v6.guard],
  ['reign.mandateHash.v6', v6.mandateHash],
];
const done = {};
for (const [k, v] of recs) {
  const h = await w.writeContract({ address: info.resolver, abi, functionName: 'setText', args: [node, k, v] });
  const r = await pub.waitForTransactionReceipt({ hash: h }); console.log(k, h, r.status); done[k] = { value: v, tx: h, status: r.status };
}
fs.writeFileSync(new URL('./records-added-public.json', import.meta.url), JSON.stringify(done, null, 2));
process.exit(0);

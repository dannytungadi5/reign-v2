// Read reign-regent.eth the way an app does: stock viem, Sepolia, no custom addresses. node ens/check.mjs [name]
import { createPublicClient, http } from 'viem'; import { sepolia } from 'viem/chains'; import { normalize } from 'viem/ens';
const name = normalize(process.argv[2] || 'reign-regent.eth'); const c = createPublicClient({ chain: sepolia, transport: http('https://ethereum-sepolia-rpc.publicnode.com') });
const out = { name, viemUniversalResolver: sepolia.contracts.ensUniversalResolver.address, resolver: await c.getEnsResolver({ name }), addr: await c.getEnsAddress({ name }) };
for (const k of ['description', 'reign.mandateHash', 'reign.guard', 'reign.hcs.executor', 'reign.hcs.analyst']) out[k] = await c.getEnsText({ name, key: k });
console.log(JSON.stringify(out, null, 1));

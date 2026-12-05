// Sepolia: owner delegates ONE text key to the agent key, agent writes it, writing another key must revert.
// KEYS=<keyfile> node ens/delegation-live.mjs [sim|go]   (keys never printed)
import { createPublicClient, createWalletClient, http, encodeFunctionData, parseAbi, toHex, formatEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { packetToBytes } from 'viem/ens';
import { sepolia } from 'viem/chains';
import fs from 'fs';
const mode = process.argv[2] || 'sim';
const rpc = http('https://ethereum-sepolia-rpc.publicnode.com');
const pc = createPublicClient({ chain: sepolia, transport: rpc });
const R = '0x55d835FD2b0FFB55f7A50Aa686eDD68E26Bc2a8b';
const KEY = 'reign.agent.status';
const abi = parseAbi(['function grantSetterRoles(bytes,address) returns (bool)', 'function setText(bytes,string,string)', 'function hasRoles(uint256,uint256,address) view returns (bool)']);
const ks = JSON.parse(fs.readFileSync(process.env.KEYS)).keys;
const pk = (n) => { const v = ks[n]; const s = v.privateKey || v.evmPrivateKey || v.key; return s.startsWith('0x') ? s : '0x' + s; };
const owner = privateKeyToAccount(pk('ensOwner')), agent = privateKeyToAccount(pk('agent'));
const out = { chain: 'sepolia', resolver: R, textKey: KEY, owner: owner.address, agent: agent.address };
for (const [n, a] of [['owner', owner], ['agent', agent]]) console.log(n, a.address, formatEther(await pc.getBalance({ address: a.address })), 'ETH');
const dns = toHex(packetToBytes('reign-regent.eth'));
const setter = encodeFunctionData({ abi, functionName: 'setText', args: ['0x', KEY, ''] });
const wc = (a) => createWalletClient({ account: a, chain: sepolia, transport: rpc });
await pc.simulateContract({ address: R, abi, functionName: 'grantSetterRoles', args: [setter, agent.address], account: owner });
console.log('sim grant ok');
if (mode !== 'go') process.exit(0);
const h1 = await wc(owner).writeContract({ address: R, abi, functionName: 'grantSetterRoles', args: [setter, agent.address] });
const r1 = await pc.waitForTransactionReceipt({ hash: h1 }); out.grantTx = h1; out.grantStatus = r1.status; console.log('grant', h1, r1.status);
const value = 'delegated write ' + new Date().toISOString();
await pc.simulateContract({ address: R, abi, functionName: 'setText', args: [dns, KEY, value], account: agent });
const h2 = await wc(agent).writeContract({ address: R, abi, functionName: 'setText', args: [dns, KEY, value] });
const r2 = await pc.waitForTransactionReceipt({ hash: h2 }); out.agentSetTextTx = h2; out.agentSetTextStatus = r2.status; out.value = value; console.log('agent setText', h2, r2.status);
try { await pc.simulateContract({ address: R, abi, functionName: 'setText', args: [dns, 'description', 'agent must not write this'], account: agent }); out.otherKeySimulation = 'UNEXPECTEDLY ALLOWED'; }
catch (e) { out.otherKeySimulation = 'reverted: ' + (e.shortMessage || e.message).split('\n').slice(0, 2).join(' '); }
console.log('other key:', out.otherKeySimulation);
fs.writeFileSync(new URL('./delegation-live-public.json', import.meta.url), JSON.stringify(out, null, 1));

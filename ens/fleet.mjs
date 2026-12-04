// Fleet subnames served by the parent's resolver: executor/analyst.reign-regent.eth, each with role, endpoint hints and an address.
// Enhanced Access Control: each fleet agent may write ONLY its own `reign.status` text record; mandate keys stay owner-only.
// KEYS=... node ens/fleet.mjs
import { createPublicClient, createWalletClient, http, parseAbi, namehash, toHex, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts'; import { packetToBytes } from 'viem/ens'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const E = JSON.parse(fs.readFileSync(new URL('./ens-public.json', import.meta.url))); const ROOT = E.name; const RES = E.resolverProxy;
const dep = JSON.parse(fs.readFileSync(new URL('../deployment-public.json', import.meta.url)));
const transport = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport });
const owner = privateKeyToAccount(keys.ensOwner.privateKey); const w = createWalletClient({ account: owner, chain: sepolia, transport });
const abi = parseAbi(['function setText(bytes32,string,string)', 'function setAddr(bytes32,address)', 'function authorizeTextRoles(bytes,string,address,bool) returns (bool)', 'function text(bytes32,string) view returns (string)']);
const send = async (name, req, client = w) => { const h = await client.writeContract(req); const rc = await pub.waitForTransactionReceipt({ hash: h }); console.log(name, h, rc.status); if (rc.status !== 'success') throw new Error(name + ' failed'); return h; };
const fleet = [{ label: 'executor', who: 'agent', role: 'executor', desc: 'Proposes and executes guarded swaps. Every action needs the analyst signature.' }, { label: 'analyst', who: 'analyst', role: 'independent-analyst', desc: 'Re-quotes the pool on its own data and signs (or refuses) each action.' }];
const STAGE = process.argv[2] || 'all'; const log = {};
for (const f of fleet.filter((x) => STAGE === x.label)) {
  const name = `${f.label}.${ROOT}`, node = namehash(name), acct = privateKeyToAccount(keys[f.who].privateKey); log[name] = { addr: acct.address };
  await send(`${name} addr`, { address: RES, abi, functionName: 'setAddr', args: [node, acct.address] });
  for (const [k, v] of [['reign.role', f.role], ['description', f.desc], ['reign.guard', dep.guard], ['reign.status', 'registered']]) await send(`${name} ${k}`, { address: RES, abi, functionName: 'setText', args: [node, k, v] });
  await send(`${name} EAC reign.status`, { address: RES, abi, functionName: 'authorizeTextRoles', args: [toHex(packetToBytes(name)), 'reign.status', acct.address, true] });
}
if (STAGE !== 'proof') process.exit(0);
// prove EAC: the executor writes its own status (needs Sepolia gas; funded from our own owner account)
const ag = privateKeyToAccount(keys.agent.privateKey); const bal = await pub.getBalance({ address: ag.address });
if (bal < parseEther('0.0005')) await send('fund agent (Sepolia gas)', { account: owner, to: ag.address, value: parseEther('0.002'), chain: sepolia }, { writeContract: (r) => w.sendTransaction(r) });
const wa = createWalletClient({ account: ag, chain: sepolia, transport }); const en = namehash('executor.' + ROOT);
log.eacProof = await send('executor writes own reign.status', { address: RES, abi, functionName: 'setText', args: [en, 'reign.status', 'cycle-ok (written by the executor key itself)'] }, wa);
try { await wa.writeContract({ address: RES, abi, functionName: 'setText', args: [en, 'reign.guard', '0x0000000000000000000000000000000000000bad'] }); console.log('UNEXPECTED: executor could write a mandate key'); log.eacDenied = false; } catch (e) { console.log('executor writing reign.guard is refused (EAC)'); log.eacDenied = true; }
fs.writeFileSync(new URL('./fleet-public.json', import.meta.url), JSON.stringify(log, null, 2)); process.exit(0);

// ENS anchors, read through the official ENSv2 UniversalResolver on Sepolia (the way an app resolves names).
import { ethers } from 'ethers'; import fs from 'fs';
const UR = '0x85edf8b6b7d4211e2b07aa687506b746357b92cf';
export const ensInfo = JSON.parse(fs.readFileSync(new URL('../ens/ens-public.json', import.meta.url)));
const sp = () => new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC || 'https://ethereum-sepolia-rpc.publicnode.com', undefined, { staticNetwork: true });
const urI = new ethers.Interface(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
const resI = new ethers.Interface(['function text(bytes32,string) view returns (string)', 'function addr(bytes32) view returns (address)']);
async function q(name, data) { const p = sp(); const out = await p.call({ to: UR, data: urI.encodeFunctionData('resolve', [ethers.dnsEncode(name, 255), data]) }); return urI.decodeFunctionResult('resolve', out)[0]; }
export async function ensText(name, key) { return resI.decodeFunctionResult('text', await q(name, resI.encodeFunctionData('text', [ethers.namehash(name), key])))[0]; }
export async function ensAddr(name) { return resI.decodeFunctionResult('addr', await q(name, resI.encodeFunctionData('addr', [ethers.namehash(name)])))[0]; }
// Analyst-side discovery: find the executor through ENS (no hard-coded URL or address) and check it is the one the guard trusts.
export async function discoverExecutor(guardAgent, guardAddr) {
  const name = 'executor.' + ensInfo.name; const [a, g] = await Promise.all([ensAddr(name), ensText(name, 'reign.guard')]);
  return { name, addr: a, ok: a.toLowerCase() === guardAgent.toLowerCase() && g.toLowerCase() === guardAddr.toLowerCase(), guardRecord: g };
}

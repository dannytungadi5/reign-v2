import { ethers } from 'ethers'; import fs from 'fs';
const keys=JSON.parse(fs.readFileSync(process.env.KEYS,'utf8')).keys;
const p=new ethers.JsonRpcProvider('https://testnet.hashio.io/api'); const w=new ethers.Wallet(keys.agent.privateKey,p);
const a=(n)=>ethers.getAddress('0x'+n.toString(16).padStart(40,'0'));
const art=JSON.parse(fs.readFileSync(new URL('../artifacts/contracts/S0bProbe.sol/S0bProbe.json',import.meta.url)));
const out=JSON.parse(fs.readFileSync('s0b-result.json'));
const c=new ethers.Contract(out.probe,art.abi,w);
for (const g of [1500000,3000000]) { try { const r=await c.swap.staticCall(a(1414040),a(15058),a(1183558),3000,50000000n,20000000n,{gasLimit:g}); console.log('static ok',g,r.toString()); break; } catch(e){ console.log('static fail',g,(e.shortMessage||'')+' '+(e.data||'')); } }
try { const g=await c.swap.estimateGas(a(1414040),a(15058),a(1183558),3000,50000000n,20000000n,{gasLimit:3000000}); console.log('estimate',g.toString()); } catch(e){ console.log('est fail',e.shortMessage); }
console.log('bal HBAR', ethers.formatEther(await p.getBalance(w.address)));

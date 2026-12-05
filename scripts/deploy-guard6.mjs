// V6 = the V5 contract code with a different analyst2 address (run by a second party). Needs specs/mandate-v6.json from scripts/mk-mandate-v6.mjs.
// KEYS=... node scripts/deploy-guard.mjs [step]   steps: deploy | setup
import { ethers } from 'ethers'; import fs from 'fs';
const r=JSON.parse(fs.readFileSync(process.env.KEYS,'utf8')).keys;
const p=new ethers.JsonRpcProvider('https://testnet.hashio.io/api'); const w=new ethers.Wallet(r.agent.privateKey,p);
const a=(n)=>ethers.getAddress('0x'+n.toString(16).padStart(40,'0'));
const m=JSON.parse(fs.readFileSync('specs/mandate-v6.json','utf8'));
const mandateHash=ethers.keccak256(fs.readFileSync('specs/mandate-v6.json'));
const art=JSON.parse(fs.readFileSync('artifacts/contracts/ReignGuardV5.sol/ReignGuardV5.json'));
const dep=fs.existsSync('deployment-v6.json')?JSON.parse(fs.readFileSync('deployment-v6.json')):{};
const GP=BigInt(process.env.GP||'1850000000000'); const step=process.argv[2]||'deploy';
const save=()=>fs.writeFileSync('deployment-v6.json',JSON.stringify(dep,null,2));
async function est(txReq){ const g=await p.estimateGas({...txReq,from:w.address}); return g*BigInt(process.env.FACTOR||'115')/100n; }
if(step==='deploy'){
  const f=new ethers.ContractFactory(art.abi,art.bytecode,w);
  const cfg={agent:m.roles.agent,analyst:m.roles.analyst,analyst2:m.roles.analyst2,humanSigner:m.roles.humanSigner,humanSigner2:m.roles.humanSigner2,admin:m.roles.admin,guardian:m.roles.guardian,mandateHash,
    maxPerAction:BigInt(m.limits.maxPerAction),maxPerDay:BigInt(m.limits.maxPerDay),approvalThreshold:BigInt(m.limits.approvalThreshold),riskThreshold:BigInt(m.limits.riskThreshold),
    maxScoreDivergence:BigInt(m.limits.maxScoreDivergence),minDelay:BigInt(m.limits.minDelaySeconds),wrappedHbar:a(15057),
    tokens:[a(15058),a(1183558)],routers:[a(1414040)],fees:[3000]};
  const dtx=await f.getDeployTransaction(cfg); const gas=await est(dtx); console.log('est gas',gas.toString(),'HBAR ~',Number(gas*GP)/1e18); if(process.argv[3]==='--est-only'){ console.log('bal HBAR',ethers.formatEther(await p.getBalance(w.address))); process.exit(0);} 
  const c=await f.deploy(cfg,{gasLimit:gas,gasPrice:GP}); await c.waitForDeployment();
  dep.guard=await c.getAddress(); dep.mandateHash=mandateHash; dep.deployTx=c.deploymentTransaction().hash; save(); console.log('guard',dep.guard,dep.deployTx);
} else {
  const c=new ethers.Contract(dep.guard,art.abi,w);
  const go=async(name,fn,gasFn)=>{ try{ const gas=await gasFn(); const tx=await fn(gas); const rc=await tx.wait(); dep[name]={tx:tx.hash,gas:rc.gasUsed.toString()}; }catch(e){ dep[name]={error:(e.shortMessage||e.message||'').slice(0,160)}; } save(); console.log(name,JSON.stringify(dep[name])); };
  for (const [n,t] of [['assocWHBAR',a(15058)],['assocSAUCE',a(1183558)]]) await go(n,(g)=>c.associate(t,{gasLimit:g,gasPrice:GP}),async()=>800000n*1n);
  await go('wrap1',(g)=>c.wrapHbar({value:ethers.parseEther(process.env.WRAP||'1'),gasLimit:g,gasPrice:GP}),async()=>150000n);
}

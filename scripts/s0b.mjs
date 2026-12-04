// S0b spike. KEYS=<keyfile> node scripts/s0b.mjs  (keys never printed)
import { ethers } from 'ethers'; import fs from 'fs';
const keys=JSON.parse(fs.readFileSync(process.env.KEYS,'utf8')).keys;
const p=new ethers.JsonRpcProvider('https://testnet.hashio.io/api'); const w=new ethers.Wallet(keys.agent.privateKey,p);
const a=(n)=>ethers.getAddress('0x'+n.toString(16).padStart(40,'0'));
const WHBAR_C=a(15057), WHBAR_T=a(15058), SAUCE=a(1183558), ROUTER=a(1414040);
const art=JSON.parse(fs.readFileSync(new URL('../artifacts/contracts/S0bProbe.sol/S0bProbe.json',import.meta.url)));
const out=fs.existsSync('s0b-result.json')?JSON.parse(fs.readFileSync('s0b-result.json')):{};
const save=()=>fs.writeFileSync('s0b-result.json',JSON.stringify(out,null,2));
const step=process.argv[2];
async function send(name,fn,gas){ try{ const tx=await fn(gas); const rc=await tx.wait(); out[name]={tx:tx.hash,status:rc.status,gasUsed:rc.gasUsed.toString()}; }catch(e){ out[name]={error:e.shortMessage||e.message?.slice(0,200),tx:e.receipt?.hash||e.transaction?.hash}; } save(); console.log(name,JSON.stringify(out[name])); return out[name]; }
if(step==='deploy'){ const f=new ethers.ContractFactory(art.abi,art.bytecode,w); const c=await f.deploy({gasLimit:Number(process.argv[3]||600000)}); await c.waitForDeployment(); out.probe=await c.getAddress(); save(); console.log('probe',out.probe); }
else { const c=new ethers.Contract(out.probe,art.abi,w);
 if(step==='assoc'){ for(const [n,t] of [['assocWHBAR',WHBAR_T],['assocSAUCE',SAUCE]]) await send(n,(g)=>c.associate(t,{gasLimit:g,gasPrice:1850000000000n}),Number(process.argv[3]||800000)); }
 if(step==='wrap') await send('wrap',(g)=>c.wrap(WHBAR_C,{value:ethers.parseEther(process.argv[4]||'1'),gasLimit:g,gasPrice:1850000000000n}),Number(process.argv[3]||500000));
 if(step==='swap') await send('swap',(g)=>c.swap(ROUTER,WHBAR_T,SAUCE,3000,50000000n,20000000n,{gasLimit:g,gasPrice:1850000000000n}),Number(process.argv[3]||900000));
 if(step==='bal'){ const t=(x)=>new ethers.Contract(x,['function balanceOf(address) view returns (uint256)'],p).balanceOf(out.probe); console.log('WHBAR',(await t(WHBAR_T)).toString(),'SAUCE',(await t(SAUCE)).toString()); }
}

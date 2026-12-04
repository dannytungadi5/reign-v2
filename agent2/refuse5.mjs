import { ethers } from 'ethers'; import fs from 'fs';
import { provider, loadKeys, GP } from './lib.mjs';
const F='/tmp/reign-v2/evidence/pending-human-v5.json'; const req=JSON.parse(fs.readFileSync(F)); const keys=loadKeys(); const p=provider(); const agent=new ethers.Wallet(keys.agent.privateKey,p);
const abi=JSON.parse(fs.readFileSync('/tmp/reign-v2/artifacts/contracts/ReignGuardV5.sol/ReignGuardV5.json')).abi; const g=new ethers.Contract(req.guard,abi,agent);
const a=req.action; const act={...a,amountIn:BigInt(a.amountIn),minOut:BigInt(a.minOut),riskScore:BigInt(a.riskScore),nonce:BigInt(a.nonce),deadline:BigInt(a.deadline)};
const ap=(x)=>({risk:BigInt(x.risk),expiry:BigInt(x.expiry),sig:x.sig});
const t=await g.execute(act,ap(req.analyst1),ap(req.analyst2),0,'0x','0x',{gasLimit:700000n,gasPrice:GP}).catch(e=>e); let rc=null; try{rc=t.wait?await t.wait():null}catch(e){rc=e.receipt||null}
req.noHumanRefusal={tx:t.hash||t.transaction?.hash||null,status:rc?rc.status:'n/a',gasUsed:rc?rc.gasUsed.toString():null,expected:'revert human expired (no human signatures)'}; fs.writeFileSync(F,JSON.stringify(req,null,2)); console.log(JSON.stringify(req.noHumanRefusal)); console.log(Object.keys(req).join(','), req.threshold, JSON.stringify(req.models));

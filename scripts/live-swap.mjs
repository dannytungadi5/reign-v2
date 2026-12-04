// KEYS=... node scripts/live-swap.mjs <amountIn> [scenario]   scenarios: ok | nosig | wrongsigner | replay | badminout | expired | overhuman
import { ethers } from 'ethers'; import fs from 'fs';
const r=JSON.parse(fs.readFileSync(process.env.KEYS,'utf8')).keys;
const p=new ethers.JsonRpcProvider('https://testnet.hashio.io/api'); const agent=new ethers.Wallet(r.agent.privateKey,p), analyst=new ethers.Wallet(r.analyst.privateKey,p);
const a=(n)=>ethers.getAddress('0x'+n.toString(16).padStart(40,'0'));
const dep=JSON.parse(fs.readFileSync('deployment-v2.json')); const art=JSON.parse(fs.readFileSync('artifacts/contracts/ReignGuardV3.sol/ReignGuardV3.json'));
const g=new ethers.Contract(dep.guard,art.abi,agent); const GP=1850000000000n;
const amountIn=BigInt(process.argv[2]||'10000000'); const scen=process.argv[3]||'ok';
const WH=a(15058), SA=a(1183558);
const path=ethers.solidityPacked(['address','uint24','address'],[WH,3000,SA]);
const q=new ethers.Contract(a(1390002),['function quoteExactInput(bytes,uint256) returns (uint256,uint160[],uint32[],uint256)'],p);
const quote=(await q.quoteExactInput.staticCall(path,amountIn))[0]; const minOut=quote*985n/1000n;
const nonce=await g.nextNonce(); const now=BigInt((await p.getBlock('latest')).timestamp);
const act={router:a(1414040),tokenIn:WH,tokenOut:SA,fee:3000,amountIn,minOut:scen==='badminout'?minOut*10n:minOut,riskScore:18n,reasoningHash:ethers.keccak256(ethers.toUtf8Bytes('regent live swap '+scen)),nonce:scen==='replay'?nonce-1n:nonce,deadline:now+900n};
const dh=await g.decisionHash(act); const exp=scen==='expired'?now-5n:now+800n; const aRisk=21n;
const dom={name:'ReignGuardV3',version:'3',chainId:296,verifyingContract:dep.guard};
const signer=scen==='wrongsigner'?agent:analyst;
let sig=await signer.signTypedData(dom,{AnalystApproval:[{name:'decisionHash',type:'bytes32'},{name:'riskScore',type:'uint256'},{name:'expiry',type:'uint256'}]},{decisionHash:dh,riskScore:aRisk,expiry:exp});
if(scen==='nosig') sig='0x';
console.log('quote',quote.toString(),'minOut',act.minOut.toString(),'nonce',act.nonce.toString(),'dh',dh);
let gas; try{ gas=(await g.execute.estimateGas(act,aRisk,exp,sig,0,'0x',{gasPrice:GP}))*115n/100n; }catch(e){ console.log('estimate reverted:',e.shortMessage||e.message?.slice(0,120)); gas=BigInt(process.env.FORCE_GAS||0); }
if(!gas){ console.log('not sending (set FORCE_GAS to land the revert on-chain)'); process.exit(0); }
try{ const tx=await g.execute(act,aRisk,exp,sig,0,'0x',{gasLimit:gas,gasPrice:GP}); console.log('tx',tx.hash); const rc=await tx.wait(); console.log('status',rc.status,'gas',rc.gasUsed.toString()); }catch(e){ console.log('send result',e.shortMessage||e.message?.slice(0,150),e.receipt?.hash||''); }

import { Client, PrivateKey, TopicMessageSubmitTransaction } from '@hiero-ledger/sdk'; import fs from 'fs';
const r=JSON.parse(fs.readFileSync(process.env.KEYS,'utf8')).keys; const dep=JSON.parse(fs.readFileSync('deployment-v2.json')); const m=JSON.parse(fs.readFileSync('specs/mandate-v2.json'));
const k=(n)=>PrivateKey.fromStringECDSA(r[n].privateKey.replace(/^0x/,''));
const c=Client.forTestnet().setOperator(process.env.ACCOUNT,k('agent'));
const base={t:'genesis',v:2,mandateHash:dep.mandateHash,guard:dep.guard,chainId:296,analyst:m.roles.analyst,topicExecutor:m.logs.topicExecutor,topicAnalyst:m.logs.topicAnalyst,submitExecutor:m.logs.submitExecutor,submitAnalyst:m.logs.submitAnalyst,mandateUri:'specs/mandate-v2.json'};
dep.genesis=dep.genesis||{};
for (const [n,topic,key] of [['executor',m.logs.topicExecutor,'logE'],['analyst',m.logs.topicAnalyst,'logA']]) {
  if (dep.genesis[n]) continue;
  const msg=JSON.stringify({...base,role:n});
  const tx=await (await new TopicMessageSubmitTransaction().setTopicId(topic).setMessage(msg).freezeWith(c)).sign(k(key));
  const res=await tx.execute(c); await res.getReceipt(c); dep.genesis[n]=res.transactionId.toString(); console.log(n,dep.genesis[n]);
}
fs.writeFileSync('deployment-v2.json',JSON.stringify(dep,null,2)); c.close(); process.exit(0);

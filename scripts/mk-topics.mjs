import { Client, PrivateKey, TopicCreateTransaction } from '@hiero-ledger/sdk'; import fs from 'fs';
const r=JSON.parse(fs.readFileSync(process.env.KEYS,'utf8')).keys;
const k=(n)=>PrivateKey.fromStringECDSA(r[n].privateKey.replace(/^0x/,''));
const c=Client.forTestnet().setOperator(process.env.ACCOUNT,k('agent'));
const out={};
for (const [n,key,memo] of [['topicExecutor','logE','reign-regent executor log'],['topicAnalyst','logA','reign-regent analyst log']]) {
  const tx=await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(k(key).publicKey).execute(c);
  out[n]=(await tx.getReceipt(c)).topicId.toString(); console.log(n,out[n]);
}
fs.writeFileSync('topics.json',JSON.stringify(out,null,2)); c.close(); process.exit(0);

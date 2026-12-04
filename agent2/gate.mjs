// Anchor gate: the agent refuses to act unless every anchor agrees. An unreadable anchor is a refusal, same as a mismatch.
import { ethers } from 'ethers'; import fs from 'fs';
import { ensText, ensInfo } from './ens.mjs';
import { mandate, dep, topics, provider, guardAbi, readTopic, verifyChain } from './lib.mjs';
export const mandateHashLocal = () => ethers.keccak256(fs.readFileSync(new URL('../specs/mandate-v2.json', import.meta.url)));
export async function gate() {
  const checks = []; const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
  try {
    const p = provider(); const g = new ethers.Contract(dep.guard, guardAbi, p);
    const local = mandateHashLocal();
    const onchain = await g.mandateHash();
    add('guard.mandateHash == dep file', onchain.toLowerCase() === dep.mandateHash.toLowerCase(), onchain);
    add('local mandate file hash == guard.mandateHash', local.toLowerCase() === onchain.toLowerCase(), local);
    try { const [em, eg] = await Promise.all([ensText(ensInfo.name, 'reign.mandateHash'), ensText(ensInfo.name, 'reign.guard')]); add('ENS reign.mandateHash == guard.mandateHash', em.toLowerCase() === onchain.toLowerCase(), ensInfo.name); add('ENS reign.guard == deployed guard', eg.toLowerCase() === dep.guard.toLowerCase(), ''); } catch (e) { add('ENS anchor readable', false, String(e.message).slice(0, 80)); }
    add('guard not paused', !(await g.paused()), '');
    for (const [n, topic] of [['executor', topics.topicExecutor], ['analyst', topics.topicAnalyst]]) {
      const msgs = await readTopic(topic); const g0 = JSON.parse(msgs[0].raw.toString());
      add(`genesis ${n}: mandateHash`, g0.mandateHash?.toLowerCase() === onchain.toLowerCase(), '');
      add(`genesis ${n}: guard`, g0.guard?.toLowerCase() === dep.guard.toLowerCase(), '');
      add(`chain ${n} intact`, verifyChain(msgs).ok, 'len ' + msgs.length);
    }
  } catch (e) { add('anchor readable', false, String(e.message).slice(0, 120)); }
  return { ok: checks.length > 0 && checks.every((c) => c.ok), checks };
}
if (process.argv[1].endsWith('gate.mjs')) { const r = await gate(); console.log(JSON.stringify(r, null, 1)); process.exit(r.ok ? 0 : 1); }

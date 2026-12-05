// verify v2: no keys needed. node agent2/verify.mjs [--json-out file]   exit 0 = verified, 1 = a check failed, 2 = could not check
import { ethers } from 'ethers'; import fs from 'fs';
import { provider, guardAbi, dep, topics, readTopic, verifyChain, domain, ANALYST_T, path as swapPath, T } from './lib.mjs';
import { traceHash } from './trace.mjs';
import { mandateHashLocal } from './gate.mjs'; import { checkQuorum } from './verify-quorum.mjs';
const jo = process.argv.indexOf('--json-out'); const rep = { checks: [], results: [] };
const chk = (name, ok, detail = '') => { rep.checks.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); return !!ok; };
try {
  const p = provider(); const g = new ethers.Contract(dep.guard, guardAbi, p);
  const [analyst, mh] = await Promise.all([g.analyst(), g.mandateHash()]);
  chk('local mandate file hash == guard.mandateHash', mandateHashLocal() === mh.toLowerCase() || mandateHashLocal() === mh, mh.slice(0, 12));
  const E = await readTopic(topics.topicExecutor), A = await readTopic(topics.topicAnalyst);
  chk('executor chain intact', verifyChain(E).ok, E.length + ' msgs'); chk('analyst chain intact', verifyChain(A).ok, A.length + ' msgs');
  for (const [n, M] of [['executor', E], ['analyst', A]]) { const g0 = JSON.parse(M[0].raw); chk(`genesis ${n} binds mandate+guard`, g0.mandateHash?.toLowerCase() === mh.toLowerCase() && g0.guard?.toLowerCase() === dep.guard.toLowerCase()); }
  const byA = Object.fromEntries(A.map((m) => [m.seq, JSON.parse(m.raw)])); const byE = Object.fromEntries(E.map((m) => [m.seq, JSON.parse(m.raw)]));
  const iface = g.interface; let byA2 = null;
  for (const m of E) {
    const o = JSON.parse(m.raw); if (o.t !== 'result') continue;
    if (o.v >= 4) { if (o.v === 6 && !byA2) { const m6 = JSON.parse(fs.readFileSync(new URL('../specs/mandate-v6.json', import.meta.url))); const t2 = m6.logs.topicAnalyst2; const A2 = await readTopic(t2); const want2 = String(m6.roles.analyst2).toLowerCase(); let all2 = A2.length > 0; for (const x of A2) { let oo = null; try { oo = JSON.parse(x.raw); } catch {} if (!oo || String(oo.signer || '').toLowerCase() !== want2) all2 = false; } chk('analyst 2 topic (second party): every message names the analyst2 key as signer (their topic does not use our genesis/prevHash chain; each verdict is bound by the on-chain signature check)', all2, t2 + ', ' + A2.length + ' msgs'); byA2 = Object.fromEntries(A2.map((x) => [x.seq, JSON.parse(x.raw)])); } const q = await checkQuorum(o, p, byE, byA, byA2); chk(`result seq ${m.seq} (tx ${String(o.tx).slice(0, 10)}..., V${o.v})`, q.ok, q.notes.join('; ')); rep.results.push({ seqE: m.seq, tx: o.tx, ...q }); continue; } const r = { seqE: m.seq, tx: o.tx, ok: true, notes: [] }; const bad = (s) => { r.ok = false; r.notes.push(s); };
    const an = byA[o.crossRef?.seq]; if (!an || an.t !== 'analysis' || an.decisionHash !== o.decisionHash) bad('no matching analysis on topic A'); 
    const prop = Object.values(byE).find((x) => x.t === 'proposal' && x.decisionHash === o.decisionHash); if (!prop) bad('no proposal for this decisionHash');
    const an2 = an || {};
    if (an2.sig) { const rec = ethers.verifyTypedData(domain(), ANALYST_T, { decisionHash: o.decisionHash, riskScore: an2.riskB, expiry: an2.expiry }, an2.sig); if (rec.toLowerCase() !== analyst.toLowerCase()) bad('analyst signature does not recover to guard.analyst'); r.analystSigner = rec; } else bad('analysis carries no signature');
    const tx = await p.getTransaction(o.tx), rc = await p.getTransactionReceipt(o.tx);
    if (!rc || rc.status !== 1) bad('tx not successful'); else {
      const ev = rc.logs.map((l) => { try { return iface.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
      if (!ev) bad('no ActionExecuted event'); else {
        const call = iface.parseTransaction({ data: tx.data }); const a = call.args[0].toObject();
        const dh = await g.decisionHash(a); if (dh !== o.decisionHash || ev.args.decisionHash !== o.decisionHash) bad('decisionHash mismatch between log, calldata and event');
        // reasoning binding: the signed action's reasoningHash must equal the hash of the reasoning record published on HCS (topic E proposal)
        if (prop) { const th = traceHash({ why: prop.why, model: prop.model, riskA: prop.riskA, dataA: prop.dataA }); r.reasoningBound = th === a.reasoningHash; r.reasoningHash = a.reasoningHash; if (!r.reasoningBound) r.notes.push('note: reasoningHash is not the hash of the HCS reasoning record (legacy label hash)'); }
        const params = { path: swapPath(), recipient: dep.guard, deadline: a.deadline, amountIn: a.amountIn, amountOutMinimum: a.minOut };
        const rIface = new ethers.Interface(['function exactInput((bytes path,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum) params) returns (uint256)']);
        const cdh = ethers.keccak256(rIface.encodeFunctionData('exactInput', [params])); if (cdh !== ev.args.calldataHash) bad('calldataHash does not match the recomputed router call (recipient = guard)');
        if (ev.args.amountOut.toString() !== String(o.amountOut)) bad('amountOut differs from log');
        if (Math.abs(Number(a.riskScore) - Number(an2.riskB)) > 15) bad('executor and analyst risk diverge more than 15');
        r.amountIn = a.amountIn.toString(); r.amountOut = ev.args.amountOut.toString(); r.riskA = Number(a.riskScore); r.riskB = an2.riskB; r.humanApproved = ev.args.humanApproved;
      }
    }
    chk(`result seq ${m.seq} (tx ${o.tx.slice(0, 10)}...)`, r.ok, r.notes.join('; ')); rep.results.push(r);
  }
  for (const m of E) { // traced HOLD decisions: reasoning record hashes to the published reasoningHash and the analyst logged a review
    const o = JSON.parse(m.raw); if (o.t !== 'hold' || !o.reasoningHash) continue; const notes = [];
    if (traceHash({ why: o.why, model: o.model, riskA: o.riskA, dataA: o.dataA }) !== o.reasoningHash) notes.push('reasoningHash does not match the record');
    const rv = A.map((x) => JSON.parse(x.raw)).find((x) => x.t === 'hold-review' && x.crossRef?.seq === m.seq && x.reasoningHash === o.reasoningHash); if (!rv) notes.push('no analyst hold-review'); else if (rv.verdict !== 'agree') notes.push('analyst did not agree');
    chk(`hold seq ${m.seq} bound to its reasoning and reviewed by the analyst`, notes.length === 0, notes.join('; '));
  }
  rep.verified = rep.checks.every((c) => c.ok); rep.guard = dep.guard; rep.at = new Date().toISOString();
  if (jo >= 0) fs.writeFileSync(process.argv[jo + 1], JSON.stringify(rep, null, 2));
  console.log(rep.verified ? 'VERIFIED' : 'NOT VERIFIED'); process.exit(rep.verified ? 0 : 1);
} catch (e) { console.log('COULD NOT CHECK: ' + e.message); process.exit(2); }

// CLI checks for V4 (2 analysts, 1 human key) and V5 (2 analysts, 2 human keys) swaps. Same checks as docs/verify.html, in Node.
// Roles are read at the transaction's own block. Keys, not people: signatures recover to the keys configured in the guard.
import { ethers } from 'ethers'; import fs from 'fs';
import { traceHash } from './trace.mjs';
const J = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const art = (n) => J(`../artifacts/contracts/${n}.sol/${n}.json`).abi;
const GUARDS = { 4: { addr: J('../deployment-quorum.json').guard, name: 'ReignGuardV4', ver: '4' }, 5: { addr: J('../deployment-v5.json').guard, name: 'ReignGuardV5', ver: '5' },
  6: { addr: fs.existsSync(new URL('../deployment-v6.json', import.meta.url)) ? J('../deployment-v6.json').guard : '0x0000000000000000000000000000000000000000', name: 'ReignGuardV5', ver: '5' } }; // V6 = V5 contract code and EIP-712 domain, other guard address, analyst 2 run by a second party
const AT = { AnalystApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'riskScore', type: 'uint256' }, { name: 'expiry', type: 'uint256' }] };
const HT = { HumanApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'expiry', type: 'uint256' }] };
export async function checkQuorum(o, p, byE, byA, byA2) {
  const v = o.v, G = GUARDS[v], r = { ok: true, notes: [] }; const bad = (s) => { r.ok = false; r.notes.push(s); };
  if (!G) { bad('unknown guard version ' + v); return r; }
  if (String(o.guard).toLowerCase() !== G.addr.toLowerCase()) bad('result names a different guard than the V' + v + ' deployment');
  const I = new ethers.Interface(art(G.name)); const tx = await p.getTransaction(o.tx), rc = await p.getTransactionReceipt(o.tx);
  if (!tx || !rc || rc.status !== 1) { bad('tx missing or not successful'); return r; }
  if ((tx.to || '').toLowerCase() !== G.addr.toLowerCase()) { bad('tx not sent to the V' + v + ' guard'); return r; }
  const g = new ethers.Contract(G.addr, I, p), blockTag = rc.blockNumber;
  const call = I.parseTransaction({ data: tx.data }); if (!call || call.name !== 'execute') { bad('not a guard.execute call'); return r; }
  const a = call.args[0].toObject(), aps = [call.args[1], call.args[2]];
  const ev = rc.logs.filter((l) => l.address.toLowerCase() === G.addr.toLowerCase()).map((l) => { try { return I.parseLog(l); } catch { return null; } }).find((x) => x?.name === 'ActionExecuted');
  if (!ev) { bad('no ActionExecuted event'); return r; }
  const dh = await g.decisionHash(a); if (dh !== o.decisionHash || ev.args.decisionHash !== o.decisionHash) bad('decisionHash mismatch between log, calldata and event');
  const dom = { name: G.name, version: G.ver, chainId: 296, verifyingContract: G.addr }, sigs = [];
  for (let k = 0; k < 2; k++) {
    const want = await g[k ? 'analyst2' : 'analyst']({ blockTag }); const ap = aps[k];
    const rec = ethers.verifyTypedData(dom, AT, { decisionHash: dh, riskScore: ap.risk, expiry: ap.expiry }, ap.sig); sigs.push(rec);
    if (rec !== want) bad(`analyst ${k + 1} signature does not recover to guard.analyst${k ? '2' : ''}() at block ${blockTag}`);
    const an = Object.values(v === 6 && k === 1 ? (byA2 || {}) : byA).find((x) => x.t === 'analysis' && x.decisionHash === dh && x.by === 'analyst' + (k + 1));
    if (!an || an.verdict !== 'approve' || an.sig !== ap.sig) bad(`analyst ${k + 1} approval on HCS missing or carries a different signature`);
  }
  if (sigs[0] === sigs[1]) bad('the two analyst signers are the same key');
  if (ev.args.humanApproved) {
    const hs = v >= 5 ? [call.args[4], call.args[5]] : [call.args[4]], hn = v >= 5 ? ['humanSigner', 'humanSigner2'] : ['humanSigner'], hr = [];
    for (let k = 0; k < hs.length; k++) { const want = await g[hn[k]]({ blockTag }); let rec = null; try { rec = ethers.verifyTypedData(dom, HT, { decisionHash: dh, expiry: call.args[3] }, hs[k]); } catch {} hr.push(rec); if (rec !== want) bad(`human signature ${k + 1} does not recover to guard.${hn[k]}() at block ${blockTag}`); }
    if (v >= 5 && hr[0] === hr[1]) bad('the two human signer keys are the same');
    r.humanKeys = hr.length;
  }
  const prop = Object.values(byE).find((x) => x.t === 'proposal' && x.decisionHash === dh); if (!prop) bad('no proposal on HCS for this decision hash');
  else if (traceHash({ why: prop.why, model: prop.model, riskA: prop.riskA, dataA: prop.dataA }) !== a.reasoningHash) r.notes.push('info: reasoningHash is not the hash of the HCS record');
  if (ev.args.amountOut.toString() !== String(o.amountOut)) bad('amountOut differs from HCS result');
  r.amountOut = ev.args.amountOut.toString(); r.notes.push(`V${v}, roles read at block ${blockTag}, human keys ${r.humanKeys ?? 0}`); return r;
}

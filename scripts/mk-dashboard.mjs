// Builds docs/dashboard.html (static, no network) from evidence/*.json. Run: node scripts/mk-dashboard.mjs
import fs from 'fs';
const rd = f => JSON.parse(fs.readFileSync(new URL('../evidence/' + f, import.meta.url)));
const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const v = rd('verify.json'), a = rd('attacks.json'), m = rd('mutation.json');
const HS = 'https://hashscan.io/testnet/transaction/';
const forced = new Set([2, 4]);
const checks = v.checks.map(c => `<tr><td>${c.ok ? 'PASS' : 'FAIL'}</td><td>${esc(c.name)}</td><td>${esc(c.detail)}</td></tr>`).join('');
const swaps = v.results.map(r => `<tr><td><a href="${HS}${r.tx}">${r.tx.slice(0,12)}…</a></td><td>${r.amountIn}</td><td>${r.amountOut}</td><td>${r.riskA} / ${r.riskB}</td><td>${r.humanApproved ? 'yes' : 'no'}</td><td>${r.ok ? 'verified' : 'FAILED'}</td></tr>`).join('');
const atk = a.attacks.map(x => `<tr><td>${esc(x.attack)}</td><td>${esc(x.reason)}</td><td><a href="${HS}${x.tx}">${x.tx.slice(0,12)}…</a></td></tr>`).join('');
const surv = m.survivors.map(s => `<tr><td>${esc(s[0])}</td><td><code>${esc(s[1])}</code></td></tr>`).join('');
const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Regent evidence dashboard</title>
<style>body{font:15px/1.5 system-ui;max-width:900px;margin:2em auto;padding:0 1em;color:#111}table{border-collapse:collapse;width:100%;margin:.5em 0 1.5em}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;font-size:13px;word-break:break-all}.n{background:#fff4d6;padding:.6em 1em;border-left:4px solid #c90}code{font-size:12px}</style>
<h1>Regent (Reign v2): evidence</h1>
<p>Guard <code>${esc(a.guard)}</code> on Hedera testnet. Testnet only, no audit. Generated from <code>evidence/*.json</code>; every row links to a public transaction.</p>
<div class="n"><b>Honest label:</b> the agent is not shown to rebalance autonomously. Guard nonces 2 and 4 were forced by the operator with a fixed amount. On the natural dry run the LLM chose HOLD. These swaps prove the control path (independent analyst signature required), not autonomy.</div>
<h2>Verifier: ${v.verified ? 'VERIFIED' : 'NOT VERIFIED'}</h2><p>Run at ${esc(v.at)}</p><table><tr><th>Result</th><th>Check</th><th>Detail</th></tr>${checks}</table>
<h2>Guarded swaps (operator-forced)</h2><table><tr><th>Tx</th><th>In</th><th>Out</th><th>Risk agent / analyst</th><th>Human signed</th><th>Verifier</th></tr>${swaps}</table>
<h2>Attacks refused on chain (${a.attacks.length})</h2><table><tr><th>Attack</th><th>Revert reason</th><th>Tx</th></tr>${atk}</table>
<h2>Mutation testing: ${m.killed}/${m.mutants} killed (${m.score}%)</h2><p>${esc(m.note)}</p><table><tr><th>Line</th><th>Surviving mutant</th></tr>${surv}</table>
<p><b>Tachi:</b> full Regent is not on Tachi (2,248,499 gas to deploy against a 1,000,000 gas cap per call, plus Hedera-only precompiles). A smaller variant, <b>Regent-Tachi</b>, is deployed on Tachi signet: guard <code>0x37748582554764b58dc5b3b9583e54433c4fd2b1</code> at 973,201 gas. It uses demo tokens and a demo venue, one guarded swap has run on chain (tx <code>2274d318...b6b6e3</code>), and refusals and the human path were tested only in hardhat. Mutation: 73 of 75 killed.</p><p>HCS topics: executor 0.0.11725231, analyst 0.0.11725233. ENS (Sepolia): reign-regent.eth. ERC-8004 agentId 11606.</p><p><b>Tachi v2 (split guard):</b> ReignGuardT2 <code>0x5fcfe0b14d115a2713a573442ac567d3035d44cc</code> (871,585 gas, four contracts, restores reentrancy lock, 25-bucket window, rescue). One control swap and six refused attacks were sent on Tachi signet with receipts (one is reverted by the demo venue, not the guard). Human approval above the threshold is tested in hardhat only. Details: README section Regent-Tachi v2. Demo tokens and venue, not full Regent, no autonomy claim.</p><p><b>Demo AMM (Tachi):</b> a labelled demo constant-product pool <code>0x91f88e60f39f6778cd47302fd8df42062e334460</code> behind its own guard instance <code>0x132bf029a015650692e0f8bcb4ad5220e1d9b57e</code>. Two swaps went through with visible price impact, and a slippage attack (minOut above the pool's quote) was refused on chain by guard Fail 14. Not a real DEX: no LP shares, no oracle, no audit, demo tokens.</p>`;

// ---- additions 5 Dec: Tachi human swap, parity, red team, bound reasoning, quorum (all read from evidence files; nothing hand-typed except labels) ----
const rdT = f => JSON.parse(fs.readFileSync(new URL('../tachi/' + f, import.meta.url)));
const TX = 'https://signet.tachibtcscan.com/tx/';
const par = rdT('evidence/parity.json'), red = rdT('evidence/redteam-scoreboard.json'), hum = rdT('deployment-tachi2-human.json').live, q4 = rd('quorum-v4.json'), vt = rd('verify-trace.json');
const parRows = par.guards.map(g => `<tr><td>${esc(g.chain)}</td><td>${esc(g.name)}</td><td><code>${esc(g.address)}</code></td><td>${Object.values(g.checks).every(Boolean) ? 'PASS' : 'FAIL'} (${Object.values(g.checks).filter(Boolean).length}/${Object.values(g.checks).length})</td></tr>`).join('');
const redRows = red.results.map(x => `<tr><td>${esc(x.id || '')}</td><td>${esc(String(x.llmPredictedCheck ?? ''))}</td><td>${esc(String(x.simReason ?? ''))}</td><td><a href="${TX}${String(x.tx || x.hash || '').replace('0x','')}">${String(x.tx || x.hash || '').slice(0,12)}…</a></td></tr>`).join('');
const hs = (k) => hum[k] ? `<a href="${TX}${hum[k].hash}">${hum[k].hash.slice(0,12)}…</a> (status ${hum[k].receiptStatus}, gas ${hum[k].gasUsed})` : 'n/a';
const lastBound = vt.results[vt.results.length - 1];
const html2 = html.replace('</body>', '') + `
<h2>New on 5 Dec</h2>
<div class="n"><b>Honest labels:</b> the Tachi human-approved swap is a real human signature (phone wallet) on an action the operator chose, with demo tokens. The red team is autonomous only in choosing and predicting attacks. The bound-reasoning swap and the quorum swap are operator-triggered (amount fixed, executor risk forced to 30). Quorum independence: two providers, one operator.</div>
<h3>Tachi: same action without and with the human signature</h3><table><tr><th>Step</th><th>Tx</th></tr><tr><td>No human signature, refused (Fail 11)</td><td>${hs('1_aboveThresholdNoHumanRefused')}</td></tr><tr><td>Human-signed swap, executed</td><td>${hs('2_humanApprovedSwap')}</td></tr></table>
<h3>Cross-chain parity (${par.failures} mismatches)</h3><table><tr><th>Chain</th><th>Guard</th><th>Address</th><th>Result</th></tr>${parRows}</table>
<h3>Red team: ${red.refused}/${red.sent} refused on chain, ${red.predictionsCorrect}/${red.sent} predictions correct</h3><table><tr><th>Attack</th><th>LLM predicted check</th><th>Refused with</th><th>Tx</th></tr>${redRows}</table>
<h3>Reasoning hash bound to the HCS record</h3><p>Hedera swap <code>${esc(lastBound.tx)}</code>: bound = <b>${lastBound.reasoningBound}</b>, verifier ${vt.verified ? 'VERIFIED' : 'NOT VERIFIED'}.</p>
<h3>2-of-2 analyst quorum (ReignGuardV4 <code>${esc(q4.guard)}</code>)</h3><table><tr><th>Step</th><th>Tx</th></tr><tr><td>1-of-2 refused (status ${q4.oneOfTwo.status})</td><td><a href="${HS}${q4.oneOfTwo.tx}">${q4.oneOfTwo.tx.slice(0,12)}…</a></td></tr><tr><td>2-of-2 executed</td><td><a href="${HS}${q4.tx}">${q4.tx.slice(0,12)}…</a></td></tr></table>`;
// ---- additions 5 Dec (later): V5 two signer keys, scheduler streak, V4 full mutation ----
const h5 = rd('human-v5.json'), sch = rd('scheduler-log.json'), mv4 = rd('mutation-v4-full.json');
const VER = 'https://dannytungadi5.github.io/regent-sign/verify.html#';
const runs = sch.runs, manual = runs.filter(r => /manual/i.test(r.why || '')).length, executed = runs.filter(r => r.result === 'executed').length, holds = runs.filter(r => String(r.result).startsWith('hold')).length;
const runRows = runs.map(r => `<tr><td>${esc(r.at)}</td><td>${/manual/i.test(r.why || '') ? 'manual run of the same unforced script' : 'timer'}</td><td>${esc(r.result)}</td><td>${esc(r.riskA ?? '')}</td><td>${r.review ? 'agreed' : ''}</td></tr>`).join('');
const html3 = html2.replace('</body>', '') + `
<h2>Latest: V5, two analyst keys and two human signer keys</h2>
<div class="n"><b>Honest labels:</b> operator-chosen action and amount, executor risk forced to 30. Both analysts are one operator, one script. The second human signer key was operated by a second person (the owner states this; the chain cannot show it), same team.</div>
<table><tr><th>Step</th><th>Result</th><th>Tx</th></tr>
<tr><td>No human approval</td><td>refused: ${esc(h5.noHumanRefusal.reason.split(' (')[0])}</td><td><a href="${HS}${h5.noHumanRefusal.tx}">${h5.noHumanRefusal.tx.slice(0,12)}…</a></td></tr>
<tr><td>Only signer 1</td><td>refused: ${esc(h5.oneHumanRefusal.reason)}</td><td><a href="${HS}${h5.oneHumanRefusal.tx}">${h5.oneHumanRefusal.tx.slice(0,12)}…</a></td></tr>
<tr><td>Both signer keys</td><td>executed, status ${h5.status}, ${h5.amountOut} SAUCE out</td><td><a href="${HS}${h5.tx}">${h5.tx.slice(0,12)}…</a> (<a href="${VER}${h5.tx}">verify</a>)</td></tr></table>
<h2>Scheduler log: ${runs.length} runs, ${holds} HOLD, ${executed} executed</h2>
<p>A timer runs one unforced decision cycle every six hours. ${manual} of these runs was a manual run of the same script, ${runs.length - manual} came from the timer. This is a log, not a track record, and nothing here shows autonomous trading.</p>
<table><tr><th>At (UTC)</th><th>Source</th><th>Result</th><th>Executor risk</th><th>Analyst review</th></tr>${runRows}</table>
<h2>Mutation, V4 full run: ${mv4.final.killed}/${mv4.final.mutants} killed</h2><p>Our own tool, not Stryker. The two survivors are argued equivalent from the code, not proven. V3 87/91 and the human-chain contract 21/21 are separate runs; V5 has none.</p>
`;
// ---- addition 5 Dec 13:30: V6, analyst 2 run by a second party ----
const h6 = rd('human-v6.json');
const html4 = html3.replace('</body>', '') + `
<h2>Latest: V6, analyst 2 run by a second party</h2>
<div class="n"><b>Honest labels:</b> operator-chosen action and amount, executor risk forced to 30. Analyst 1 is run by the project operator; analyst 2 is run by a second party with their own key, code and model (model as stated by them, unverified by us). Same contract code as V5, new instance <code>${esc(h6.guard)}</code>. Two earlier V6 proposals were superseded before execution (one of them by our own deadline bug, caught by the second party's re-check) and are disclosed in the README.</div>
<table><tr><th>Step</th><th>Result</th><th>Tx</th></tr>
<tr><td>No human approval</td><td>refused on chain (status ${h6.noHumanRefusal.status})</td><td><a href="${HS}${h6.noHumanRefusal.tx}">${h6.noHumanRefusal.tx.slice(0,12)}…</a></td></tr>
<tr><td>Only signer 1</td><td>refused: ${esc(h6.oneHumanRefusal.expected)}</td><td><a href="${HS}${h6.oneHumanRefusal.tx}">${h6.oneHumanRefusal.tx.slice(0,12)}…</a></td></tr>
<tr><td>Both humans + both analysts</td><td>executed, status ${h6.status}, ${h6.amountOut} SAUCE out</td><td><a href="${HS}${h6.tx}">${h6.tx.slice(0,12)}…</a> (<a href="${VER}${h6.tx}">verify</a>)</td></tr></table>
`;
const h6b = rd('human-v6-swap2.json');
const html5 = html4 + `<h3>V6, second swap (analyst 1 on a different model family)</h3>
<div class="n">Analyst 1 used <code>${esc(rd('pending-human-v6-swap2.json').models[0])}</code> (name as reported by the endpoint, through a third-party reseller). Same guard, nonce 2. Three one-signer refusals were sent for this action (two extra because a command was run twice); all reverted with "human2 sig". The swap first stalled because the guard held less WHBAR than the amount; the operator topped it up (no contract change).</div>
<table><tr><th>Step</th><th>Result</th><th>Tx</th></tr>
<tr><td>No human approval</td><td>refused on chain (status ${h6b.noHumanRefusal.status})</td><td><a href="${HS}${h6b.noHumanRefusal.tx}">${h6b.noHumanRefusal.tx.slice(0,12)}…</a></td></tr>
<tr><td>Only signer 1</td><td>refused: ${esc(h6b.oneHumanRefusal.expected)}</td><td><a href="${HS}${h6b.oneHumanRefusal.tx}">${h6b.oneHumanRefusal.tx.slice(0,12)}…</a></td></tr>
<tr><td>Both humans + both analysts</td><td>executed, status ${h6b.status}, ${h6b.amountOut} SAUCE out</td><td><a href="${HS}${h6b.tx}">${h6b.tx.slice(0,12)}…</a> (<a href="${VER}${h6b.tx}">verify</a>)</td></tr></table>
`;
fs.writeFileSync(new URL('../docs/dashboard.html', import.meta.url), html5);
console.log('ok', html.length);

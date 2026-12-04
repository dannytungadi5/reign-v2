// Builds docs/dashboard.html (static, no network) from evidence/*.json. Run: node scripts/mk-dashboard.mjs
import fs from 'fs';
const rd = f => JSON.parse(fs.readFileSync(new URL('../evidence/' + f, import.meta.url)));
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const v = rd('verify.json'), a = rd('attacks.json'), m = rd('mutation.json');
const HS = 'https://hashscan.io/testnet/transaction/';
const forced = new Set([2, 4]);
const checks = v.checks.map(c => `<tr><td>${c.ok ? 'PASS' : 'FAIL'}</td><td>${esc(c.name)}</td><td>${esc(c.detail)}</td></tr>`).join('');
const swaps = v.results.map(r => `<tr><td><a href="${HS}${r.tx}">${r.tx.slice(0,12)}…</a></td><td>${r.amountIn}</td><td>${r.amountOut}</td><td>${r.riskA} / ${r.riskB}</td><td>${r.humanApproved ? 'yes' : 'no'}</td><td>${r.ok ? 'verified' : 'FAILED'}</td></tr>`).join('');
const atk = a.attacks.map(x => `<tr><td>${esc(x.attack)}</td><td>${esc(x.reason)}</td><td><a href="${HS}${x.tx}">${x.tx.slice(0,12)}…</a></td></tr>`).join('');
const surv = m.survivors.map(s => `<tr><td>${s[0]}</td><td><code>${esc(s[1])}</code></td></tr>`).join('');
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Regent evidence dashboard</title>
<style>body{font:15px/1.5 system-ui;max-width:900px;margin:2em auto;padding:0 1em;color:#111}table{border-collapse:collapse;width:100%;margin:.5em 0 1.5em}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;font-size:13px;word-break:break-all}.n{background:#fff4d6;padding:.6em 1em;border-left:4px solid #c90}code{font-size:12px}</style>
<h1>Regent (Reign v2): evidence</h1>
<p>Guard <code>${esc(a.guard)}</code> on Hedera testnet. Testnet only, no audit. Generated from <code>evidence/*.json</code>; every row links to a public transaction.</p>
<div class="n"><b>Honest label:</b> the agent is not shown to rebalance autonomously. Guard nonces 2 and 4 were forced by the operator with a fixed amount. On the natural dry run the LLM chose HOLD. These swaps prove the control path (independent analyst signature required), not autonomy.</div>
<h2>Verifier: ${v.verified ? 'VERIFIED' : 'NOT VERIFIED'}</h2><p>Run at ${esc(v.at)}</p><table><tr><th>Result</th><th>Check</th><th>Detail</th></tr>${checks}</table>
<h2>Guarded swaps (operator-forced)</h2><table><tr><th>Tx</th><th>In</th><th>Out</th><th>Risk agent / analyst</th><th>Human signed</th><th>Verifier</th></tr>${swaps}</table>
<h2>Attacks refused on chain (${a.attacks.length})</h2><table><tr><th>Attack</th><th>Revert reason</th><th>Tx</th></tr>${atk}</table>
<h2>Mutation testing: ${m.killed}/${m.mutants} killed (${m.score}%)</h2><p>${esc(m.note)}</p><table><tr><th>Line</th><th>Surviving mutant</th></tr>${surv}</table>
<p><b>Tachi:</b> full Regent is not on Tachi (2,248,499 gas to deploy against a 1,000,000 gas cap per call, plus Hedera-only precompiles). A smaller variant, <b>Regent-Tachi</b>, is deployed on Tachi signet: guard <code>0x37748582554764b58dc5b3b9583e54433c4fd2b1</code> at 973,201 gas. It uses demo tokens and a demo venue, one guarded swap has run on chain (tx <code>2274d318...b6b6e3</code>), and refusals and the human path were tested only in hardhat. Mutation: 73 of 75 killed.</p><p>HCS topics: executor 0.0.11725231, analyst 0.0.11725233. ENS (Sepolia): reign-regent.eth. ERC-8004 agentId 11606.</p><p><b>Tachi v2 (split guard):</b> ReignGuardT2 <code>0x5fcfe0b14d115a2713a573442ac567d3035d44cc</code> (871,585 gas, four contracts, restores reentrancy lock, 25-bucket window, rescue). One control swap and six refused attacks were sent on Tachi signet with receipts (one is reverted by the demo venue, not the guard). Human approval above the threshold is tested in hardhat only. Details: README section Regent-Tachi v2. Demo tokens and venue, not full Regent, no autonomy claim.</p><p><b>Demo AMM (Tachi):</b> a labelled demo constant-product pool <code>0x91f88e60f39f6778cd47302fd8df42062e334460</code> behind its own guard instance <code>0x132bf029a015650692e0f8bcb4ad5220e1d9b57e</code>. Two swaps went through with visible price impact, and a slippage attack (minOut above the pool's quote) was refused on chain by guard Fail 14. Not a real DEX: no LP shares, no oracle, no audit, demo tokens.</p>`;
fs.writeFileSync(new URL('../docs/dashboard.html', import.meta.url), html);
console.log('ok', html.length);

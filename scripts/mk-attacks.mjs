// Builds evidence/attacks.json: every failed attack tx, with the revert reason read back from the Hedera mirror node (no private data).
import fs from 'fs'; import { ethers } from 'ethers';
const A = [
  ['no analyst signature', '0x7d5c6fb16edf367fcffaf8e8aa41c8de846a8879bb23d79ebdb3f36a09005b22'],
  ['signature by the agent key instead of the analyst', '0xd780968008655d2a65e8517a00b9bff3e95710607135f66051102ea3c5cdf939'],
  ['replayed nonce', '0x5da58f2963507baad11b7980533c235728bd19986fd16057dfc0593e00cdf771'],
  ['minOut set 10x above the real quote (router refuses)', '0x6e2725010d90a2d9f75bb2570c54285922507fa37d2d540910ee249fc91f42b1'],
  ['expired analyst approval', '0x7e3d6e568bd4c624baebd3f2e5f029b545859f63c6a5e681eeee1e59509d9e82'],
  ['amount above the human threshold without a valid human approval', '0x802a5c23acbf4c572af9dd2d2be488d466f7b134b17028c82f6562c138d35f9d'],
];
const out = [];
for (const [attack, hash] of A) {
  const r = await (await fetch('https://testnet.mirrornode.hedera.com/api/v1/contracts/results/' + hash)).json();
  let reason = ''; try { reason = r.error_message ? ethers.AbiCoder.defaultAbiCoder().decode(['string'], '0x' + r.error_message.slice(10))[0] : ''; } catch { reason = r.error_message || ''; }
  out.push({ attack, tx: hash, result: r.result, reason, gasUsed: r.gas_used, at: r.timestamp });
}
fs.mkdirSync('evidence', { recursive: true }); fs.writeFileSync('evidence/attacks.json', JSON.stringify({ guard: JSON.parse(fs.readFileSync('deployment-public.json')).guard, note: 'Each row is a real failed transaction on Hedera testnet. reason = revert string decoded from the mirror node.', attacks: out }, null, 2));
console.log(JSON.stringify(out.map((x) => [x.attack.slice(0, 30), x.result, x.reason]), null, 0));

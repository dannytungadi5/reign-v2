// npm run demo: no keys, nothing is sent. Reads public Hedera/Tachi data only.
//  1. one dry decision cycle (gate, risk score, executor decision, analyst checks; signs and writes nothing)
//  2. re-check of the V3-guard swaps, holds and HCS hash chains from public records (agent2/verify.mjs)
//  3. cross-chain parity of limits and roles (scripts/verify-parity.mjs), when it can reach both chains (it rewrites tachi/evidence/parity.json with the fresh result)
// V4 and V5 swaps (analyst quorum, human signatures) are checked by the verifier page docs/verify.html.
import { spawnSync } from 'child_process'; import fs from 'fs';
const run = (title, args) => { console.log('\n=== ' + title + ' ==='); const r = spawnSync('node', args, { stdio: 'inherit', env: { ...process.env, KEYS: '' } }); console.log('exit code', r.status); return r.status; };
const dry = run('1/3 dry decision cycle (signs nothing)', ['agent2/cycle.mjs', '--dry']);
const ver = run('2/3 verify V3 swaps and HCS chains from public records', ['agent2/verify.mjs']);
if (!fs.existsSync('tachi/artifacts/contracts/ReignGuardT.sol/ReignGuardT.json')) { console.log('\ncompiling the Tachi contracts first (parity needs their artifacts)...'); spawnSync('npx', ['hardhat', 'compile'], { cwd: 'tachi', stdio: 'inherit' }); }
const par = run('3/3 cross-chain parity (informational)', ['scripts/verify-parity.mjs']);
console.log('\nSummary: dry cycle ' + (dry === 0 ? 'ok' : 'exit ' + dry) + ', verify ' + (ver === 0 ? 'VERIFIED' : 'exit ' + ver + ' (1 failed, 2 inconclusive)') + ', parity ' + (par === 0 ? 'ok' : 'exit ' + par + ' (needs network access to both chains)'));
console.log('Next: open docs/verify.html (or the hosted verifier) and paste a swap hash, for example the V5 swap 0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c.');
process.exit(ver === 0 && dry === 0 ? 0 : 1);

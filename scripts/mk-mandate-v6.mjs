// ANALYST2=0x... TOPIC2=0.0.x node scripts/mk-mandate-v6.mjs   -> specs/mandate-v6.json (copy of v5 with the second party's analyst key and topic)
import fs from 'fs'; import { ethers } from 'ethers';
const a2 = ethers.getAddress(process.env.ANALYST2 || ''); const t2 = process.env.TOPIC2 || ''; if (!/^0\.0\.\d+$/.test(t2)) throw new Error('set TOPIC2=0.0.x');
const m = JSON.parse(fs.readFileSync(new URL('../specs/mandate-v5.json', import.meta.url)));
if (a2 === ethers.getAddress(m.roles.analyst) || Object.values(m.roles).some((r) => ethers.getAddress(r) === a2)) throw new Error('analyst2 must be a key not used by any other role');
m.version = 6; m.roles.analyst2 = a2; m.logs.topicAnalyst2 = t2; m.analyst.analyst2OperatedBy = 'a second party (own key, own code, own model, own HCS topic)';
fs.writeFileSync(new URL('../specs/mandate-v6.json', import.meta.url), JSON.stringify(m, null, 2)); console.log('ok', ethers.keccak256(fs.readFileSync(new URL('../specs/mandate-v6.json', import.meta.url))));

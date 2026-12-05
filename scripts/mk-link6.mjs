// node scripts/mk-link6.mjs  -> prints the two sign-page links (human 1 and human 2) from evidence/pending-human-v6.json (after `collect`). Public data only.
import fs from 'fs';
const r = JSON.parse(fs.readFileSync(new URL('../evidence/pending-human-v6.json', import.meta.url)));
if (!r.analyst2) throw new Error('run collect first (analyst 2 has not answered)');
const b64u = (o) => Buffer.from(unescape(encodeURIComponent(JSON.stringify(o)))).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
for (const role of [1, 2]) console.log('human', role, 'https://dannytungadi5.github.io/regent-sign/sign-hedera5.html#r=' + b64u({ ...r, humanSigner: role === 1 ? r.humanSigner : r.humanSigner2, role }));

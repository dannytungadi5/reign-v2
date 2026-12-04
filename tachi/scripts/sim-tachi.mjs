// Simulates each deployment on the live Tachi signet node (tachi_evmCall, no funds needed). Cap per call 1,000,000 gas.
import fs from 'fs'; import { ethers } from 'ethers';
import { TachiClient, evmAddressFromPubKey } from '@tachibtc/tachi-sdk-ts';
const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' });
const me = evmAddressFromPubKey('773b8e53589f9f6f2fa6d74773516f1fc57dd6351004a3cc937a6cd5ef72f09f');
const art = (f, n) => JSON.parse(fs.readFileSync(`artifacts/contracts/${f}.sol/${n}.json`, 'utf8'));
const enc = (types, vals) => ethers.AbiCoder.defaultAbiCoder().encode(types, vals);
const A = (i) => ethers.getAddress('0x' + (i.toString(16).padStart(40, '0')));
const items = {
  venue: art('TachiMocks', 'TachiVenue').bytecode,
  registry: art('TachiRegistry', 'TachiRegistry').bytecode + enc(['address','address','uint256','address[]','address[]'], [A(0xa1), A(0xa2), 600, [A(0xb1), A(0xb2)], [A(0xc1)]]).slice(2),
  guard: art(process.env.G||'ReignGuardT', process.env.G||'ReignGuardT').bytecode + enc(['address[3]','address','bytes32','uint256[5]'], [[A(0xd1), A(0xd2), A(0xd3)], A(0xe1), ethers.id('m'), [1000000n, 2500000n, 500000n, 70n, 15n]]).slice(2),
};
for (const [n, d] of Object.entries(items)) {
  try { const r = await c.evmCall({ from: me, data: d }); console.log(n, 'initBytes', (d.length - 2) / 2, JSON.stringify(r).slice(0, 220)); }
  catch (e) { console.log(n, 'ERR', String(e.message).slice(0, 300)); }
}

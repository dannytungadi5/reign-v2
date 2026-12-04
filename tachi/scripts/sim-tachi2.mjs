// Simulates the v2 split deployments on the live Tachi signet node (tachi_evmCall, no funds needed). Cap 1,000,000 gas per call.
import fs from 'fs'; import { ethers } from 'ethers';
import { TachiClient, evmAddressFromPubKey } from '@tachibtc/tachi-sdk-ts';
const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' });
const me = evmAddressFromPubKey('773b8e53589f9f6f2fa6d74773516f1fc57dd6351004a3cc937a6cd5ef72f09f');
const art = (f, n) => JSON.parse(fs.readFileSync(`artifacts/contracts/${f}.sol/${n}.json`, 'utf8'));
const enc = (t, v) => ethers.AbiCoder.defaultAbiCoder().encode(t, v).slice(2);
const A = (i) => ethers.getAddress('0x' + i.toString(16).padStart(40, '0'));
const d = JSON.parse(fs.readFileSync('deployment-tachi.json'));
const items = {
  approvals: art('ApprovalsT', 'ApprovalsT').bytecode + enc(['address', 'address', 'uint256', 'uint256'], [A(0xa1), A(0xa2), 70, 15]),
  window: art('SpendWindowT', 'SpendWindowT').bytecode + enc(['address', 'uint256'], [A(0xb1), 2500000n]),
  registry2: art('TachiRegistry2', 'TachiRegistry2').bytecode + enc(['address', 'address', 'address', 'uint256', 'address[]', 'address[]'], [A(0xa1), A(0xa2), A(0xb1), 600, [d.tokenA, d.tokenB], [d.venue]]),
  guard2: art('ReignGuardT2', 'ReignGuardT2').bytecode + enc(['address', 'address', 'address', 'address', 'bytes32', 'uint256', 'uint256'], [me, A(0xc1), A(0xc2), A(0xc3), ethers.id('m'), 1000000n, 500000n]),
};
for (const [n, x] of Object.entries(items)) {
  try { const r = await c.evmCall({ from: me, data: x }); console.log(n, 'initBytes', (x.length - 2) / 2, 'status', r.status, 'gas', r.gas_used, r.error || ''); }
  catch (e) { console.log(n, 'ERR', String(e.message).slice(0, 300)); }
}

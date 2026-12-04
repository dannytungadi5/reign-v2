import fs from 'fs'; import { ethers } from 'ethers';
import { TachiClient, evmAddressFromPubKey } from '@tachibtc/tachi-sdk-ts';
const c = new TachiClient({ baseUrl: 'https://rpc-signet.tachibtc.com' });
const me = evmAddressFromPubKey('773b8e53589f9f6f2fa6d74773516f1fc57dd6351004a3cc937a6cd5ef72f09f');
const w = ethers.Wallet.createRandom(); const h = ethers.id('probe'); const sig = w.signingKey.sign(h);
const bc = JSON.parse(fs.readFileSync('artifacts/contracts/EcrecoverProbe.sol/EcrecoverProbe.json', 'utf8')).bytecode;
const args = (want) => ethers.AbiCoder.defaultAbiCoder().encode(['bytes32','uint8','bytes32','bytes32','address'], [h, sig.v, sig.r, sig.s, want]).slice(2);
for (const [label, want] of [['right signer', w.address], ['wrong signer (control, must fail)', ethers.Wallet.createRandom().address]]) {
  try { const r = await c.evmCall({ from: me, data: bc + args(want) }); console.log(label, JSON.stringify(r).slice(0, 160)); } catch (e) { console.log(label, 'ERR', String(e.message).slice(0, 200)); }
}

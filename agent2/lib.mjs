// Shared plumbing for the Regent agent: keys (never printed), chain handles, HCS read/write with prevHash chain.
import { ethers } from 'ethers'; import fs from 'fs'; import { createHash } from 'crypto';
import { Client, PrivateKey, TopicMessageSubmitTransaction } from '@hiero-ledger/sdk';
export const MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1';
export const RPC = process.env.RPC || 'https://testnet.hashio.io/api';
export const GP = BigInt(process.env.GP || '1850000000000'); // explicit gas price (wei); Hashio's base fee moves, override with GP=... // explicit gas price (wei), see README
export const mandate = JSON.parse(fs.readFileSync(new URL('../specs/mandate-v2.json', import.meta.url)));
export const dep = JSON.parse(fs.readFileSync(new URL('../deployment-public.json', import.meta.url)));
export const topics = JSON.parse(fs.readFileSync(new URL('../topics.json', import.meta.url)));
export const addr = (n) => ethers.getAddress('0x' + BigInt(n).toString(16).padStart(40, '0'));
export const T = { WHBAR: addr(15058), SAUCE: addr(1183558), ROUTER: addr(1414040), QUOTER: addr(1390002) };
export const sha = (b) => '0x' + createHash('sha256').update(b).digest('hex');
export function loadKeys() { if (!process.env.KEYS) throw new Error('set KEYS=path to keys file (never committed)'); return JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; }
export const provider = () => new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true });
export const guardAbi = JSON.parse(fs.readFileSync(new URL('../artifacts/contracts/ReignGuardV3.sol/ReignGuardV3.json', import.meta.url))).abi;
export const quoterAbi = ['function quoteExactInput(bytes,uint256) returns (uint256,uint160[],uint32[],uint256)'];
export const path = () => ethers.solidityPacked(['address', 'uint24', 'address'], [T.WHBAR, 3000, T.SAUCE]);
export async function quote(p, amountIn) { const q = new ethers.Contract(T.QUOTER, quoterAbi, p); return (await q.quoteExactInput.staticCall(path(), amountIn))[0]; }
export const ACTION_TYPES = ['router', 'tokenIn', 'tokenOut', 'fee', 'amountIn', 'minOut', 'riskScore', 'reasoningHash', 'nonce', 'deadline'];
export const domain = () => ({ name: 'ReignGuardV3', version: '3', chainId: 296, verifyingContract: dep.guard });
export const ANALYST_T = { AnalystApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'riskScore', type: 'uint256' }, { name: 'expiry', type: 'uint256' }] };
export const HUMAN_T = { HumanApproval: [{ name: 'decisionHash', type: 'bytes32' }, { name: 'expiry', type: 'uint256' }] };
// ---- HCS ----
export async function readTopic(topic) {
  const out = []; let url = `${MIRROR}/topics/${topic}/messages?limit=100&order=asc`;
  while (url) { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('mirror http ' + r.status); const j = await r.json(); for (const m of j.messages || []) out.push({ seq: Number(m.sequence_number), raw: Buffer.from(m.message, 'base64'), ts: m.consensus_timestamp }); url = j.links?.next ? 'https://testnet.mirrornode.hedera.com' + j.links.next : null; }
  if (!out.length) throw new Error('mirror returned no messages (not checked, not empty)'); return out;
}
export function verifyChain(msgs) {
  let g; try { g = JSON.parse(msgs[0].raw.toString()); } catch {} if (!g || g.t !== 'genesis') return { ok: false, brokenAt: msgs[0].seq };
  for (let i = 1; i < msgs.length; i++) { if (msgs[i].seq !== msgs[i - 1].seq + 1) return { ok: false, brokenAt: msgs[i].seq, reason: 'gap' }; let o; try { o = JSON.parse(msgs[i].raw.toString()); } catch { return { ok: false, brokenAt: msgs[i].seq, reason: 'json' }; } if (o.prevHash !== sha(msgs[i - 1].raw)) return { ok: false, brokenAt: msgs[i].seq, reason: 'prevHash' }; }
  return { ok: true, length: msgs.length };
}
async function readLast(topic) { const r = await fetch(`${MIRROR}/topics/${topic}/messages?limit=1&order=desc`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('mirror http ' + r.status); const m = (await r.json()).messages?.[0]; return m ? { seq: Number(m.sequence_number), raw: Buffer.from(m.message, 'base64') } : null; }
// payer = account that pays the fee; logKey = the topic submit key (executor: logE, analyst: logA).
export async function hcsWrite({ topic, payerId, payerKeyHex, logKeyHex }, body) {
  const prev = await readLast(topic); if (!prev) throw new Error('no genesis on ' + topic);
  const msg = JSON.stringify({ ...body, prevHash: sha(prev.raw) });
  if (Buffer.byteLength(msg) > 1024) throw new Error('HCS message > 1 KB (' + Buffer.byteLength(msg) + '), refusing to keep the chain single-chunk');
  const c = Client.forTestnet().setOperator(payerId, PrivateKey.fromStringECDSA(payerKeyHex.replace(/^0x/, '')));
  try {
    const tx = await (await new TopicMessageSubmitTransaction().setTopicId(topic).setMessage(msg).freezeWith(c)).sign(PrivateKey.fromStringECDSA(logKeyHex.replace(/^0x/, '')));
    const res = await tx.execute(c); const rc = await res.getReceipt(c); const seq = Number(rc.topicSequenceNumber);
    for (let i = 0; i < 20; i++) { const m = await readLast(topic).catch(() => null); if (m && m.seq >= seq) break; await new Promise((r) => setTimeout(r, 1500)); }
    return { seq, tx: res.transactionId.toString() };
  } finally { c.close(); }
}
export const capBytes = (s, n) => { let b = Buffer.from(String(s), 'utf8'); if (b.length <= n) return String(s); b = b.subarray(0, n); let t = b.toString('utf8'); while (t.endsWith('\uFFFD')) t = t.slice(0, -1); return t; };

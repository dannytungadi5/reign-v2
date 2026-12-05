// Read-only monitor. Lists admin changes (allowlist additions and RESCUE) that were scheduled on the Hedera guards and are still pending.
// It sends nothing, holds no key and cannot cancel anything: it is an alert, not a fix for the admin rescue limit (see README, Known limitations).
// Usage: node scripts/guardian-watch.mjs     exit 0 = nothing pending, exit 2 = at least one pending change, exit 1 = could not read.
import { ethers } from 'ethers';
const MIRROR = 'https://testnet.mirrornode.hedera.com/api/v1';
const GUARDS = { V3: '0x481430d245BDC0C5Fc379F7D23B2a582622b538A', V5: '0x970A73629e3CAEf33aE3b0F15B5ff1Cb29d30407', V6: '0xD1B36B556Af67b022230dCCf559E9f5f7a0E8Efd' };
const iface = new ethers.Interface([
  'event ChangeScheduled(bytes32 indexed id, uint8 kind, address a, uint24 f, uint256 eta)',
  'event ChangeExecuted(bytes32 indexed id)', 'event ChangeCancelled(bytes32 indexed id, address by)',
  'event Paused(address by)', 'event Unpaused(address by)', 'event Rescued(address indexed token, uint256 amount, address to)']);
const KIND = { 1: 'add token', 2: 'add router', 3: 'add fee', 4: 'RESCUE token to admin' };
let pending = 0;
try {
  for (const [name, addr] of Object.entries(GUARDS)) {
    let url = `${MIRROR}/contracts/${addr}/results/logs?order=asc&limit=100`; const ev = [];
    for (let i = 0; i < 20 && url; i++) { const j = await (await fetch(url)).json(); if (!j.logs) throw new Error('mirror: no logs field'); ev.push(...j.logs); url = j.links?.next ? 'https://testnet.mirrornode.hedera.com' + j.links.next : null; }
    const open = new Map(); let paused = null;
    for (const l of ev) { let p; try { p = iface.parseLog({ topics: l.topics, data: l.data }); } catch { continue; } if (!p) continue;
      if (p.name === 'ChangeScheduled') open.set(p.args.id, { kind: Number(p.args.kind), a: p.args.a, eta: Number(p.args.eta) });
      else if (p.name === 'ChangeExecuted' || p.name === 'ChangeCancelled') open.delete(p.args.id);
      else if (p.name === 'Paused') paused = true; else if (p.name === 'Unpaused') paused = false; }
    console.log(`${name} ${addr}: ${ev.length} log entries read, pending changes: ${open.size}${paused === true ? ', paused (pause does not stop admin changes)' : ''}`);
    for (const [id, c] of open) { pending++; console.log(`  PENDING ${id} ${KIND[c.kind] || 'kind ' + c.kind} ${c.a} executable after ${new Date(c.eta * 1000).toISOString()}`); }
  }
} catch (e) { console.error('could not read:', String(e.message).slice(0, 160)); process.exit(1); }
process.exit(pending ? 2 : 0);

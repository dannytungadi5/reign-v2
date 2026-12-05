# Regent (Reign v2): an agent that must not trust itself

Principle: do not trust the agent, re-check it. Testnet only. No audit. Read "Remaining gaps" before believing any claim here.

## Two-minute judge path

- **Start here:** the [landing page](https://dannytungadi5.github.io/regent-sign/home.html) states the claim, the proof and the limits in one place. Its text is taken from this README.
- **Hedera:** open the [verifier](https://dannytungadi5.github.io/regent-sign/verify.html), paste the V6 swap hash `0x9f7676a5074200d32da136ccca981028fd926960d3c0fc1ab3d4079ac4a86005` (two analysts, two humans, analyst 2 run by a second party), then open the two refusals of the same action without approvals (links in "The one claim" below).
- **Tachi:** the human-approved swap on Tachi signet, [tx 75382b8d...](https://signet.tachibtcscan.com/tx/75382b8d61684cd513360168ce17d4dee5808dfc93420b12190bcca2d84aeeb4) (section "Human-approved swap on Tachi"), the refusal of the same action without the approval ([tx 84c1ac2a...](https://signet.tachibtcscan.com/tx/84c1ac2ac79904f8db18290800d733a883130419de1c1e5bd01c8857f31a72e1)), and the 10 refused attacks of the red-team agent. Regent-Tachi is a variant, not full Regent.
- **ENS:** open the [live ENS page](https://dannytungadi5.github.io/regent-sign/ens-live.html) (reads `reign-regent.eth` from Sepolia in your browser). ENS is on Sepolia only.
- **Try it:** the signing pages ([Hedera V5/V6](https://dannytungadi5.github.io/regent-sign/sign-hedera5.html), [Tachi](https://dannytungadi5.github.io/regent-sign/index.html)) decode a request and sign it in a wallet; the example request on the Hedera page is already expired, so signing it cannot move funds. A read-only MCP server for agents is at [regent-mcp.pages.dev](https://regent-mcp.pages.dev/) (endpoint `/mcp`, three tools: guard state, recent decisions, agent identity).
- The pages in `docs/` are earlier unthemed copies of the live pages and are not kept in sync. Their scripts were byte-identical to the live ones on 5 Dec 20:35 WITA; since then the live sign pages, `ens-live` and `verify` have changed (see the review notes), so `docs/` copies of those differ. The live pages are served from a separate Pages repository.
- Read "Known limitations" before relying on any claim. Re-run of the read-only checks on 5 Dec 19:02 WITA: `evidence/fresh-5dec/`.

## What existed before
- Reign v1 (`github.com/dannytungadi5/reign`) was built during the event window, not before it. GitHub shows its repository created on 3 Dec 2026 17:21 UTC (4 Dec 01:21 WITA), first commit 17:17 UTC. This repository, Reign v2 / Regent, has its first commit on 4 Dec 2026 15:53 WITA (07:53 UTC). v2 is a redesign and update of v1 and keeps its name and principle ("do not trust the agent, re-check it"): the guard contracts V3 to V6, `agent2/`, the Tachi contracts, the verifier pages and the evidence here are v2 work. The event page lists the event as starting on 3 Dec.
- Process and specs: see `docs/process/README.md`.
- Demo video voice: voice recorded on a desktop computer with a JETE USB microphone (owner's statement).

## The one claim

**A swap can only run if the guard contract itself verifies two analyst-key signatures over the exact action and, above 0.2 WHBAR, two human-signer-key signatures too. The guard builds the router call from the signed fields, so the executed call cannot differ from what was signed. Anyone can re-check this from public records with no keys. This is about swaps. Funds can also leave through the admin rescue path, and the 0.2 WHBAR human rule is per action; both are listed under Known limitations below.**

Shown on Hedera testnet: a V5 swap with 2 analyst and 2 human signer keys ([tx `0x982e24e9...`](https://hashscan.io/testnet/transaction/0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c), 16 of 16 checks on the verifier page), the same action refused with no human approval ([`0x4181df58...`](https://hashscan.io/testnet/transaction/0x4181df58d43e4acbad173fd9ac55b1bef9e9298a1dbbe5509d3044816083e104)) and with only one signer ([`0x8faa9686...`](https://hashscan.io/testnet/transaction/0x8faa96861e213c657e595b7e19291073d602beee4b4f96afb2f09bab8aa24465)), and six attacks on the V3 guard reverted on chain, one of them at the router (see Evidence).

What this does **not** claim: that the agent trades or rebalances on its own (every executed swap here was started by the operator, and no scheduled run has ever executed a swap: they held, or the analyst vetoed a proposal), that the analysts or the signers are independent of the project (one operator, one script, one machine; the second human signer key was operated by a second person on the owner's team, not independent of the project), that any trade is wise, or that the contracts are audited.

### Known limitations of the deployed guard (V3 to V6)

Found or confirmed in a security review by a second party (5 Dec 2026), checked by us against the code. The deployed contracts are not changed (they are part of the evidence). These are limits of what is deployed, stated so nobody reads the headline claim more broadly than it holds.
1. **Admin rescue bypasses the signers.** `scheduleChange` kind 4 then `executeChange` transfers the guard's whole balance of any token to the admin after `minDelay` (600 seconds on the testnet deployment; 172800 is only a proposal for production). The admin key is held by the operator. Funds can therefore leave without a swap and without analyst or human signatures. The guardian can cancel a pending change, but only one id per call, and `pause()` does NOT stop `scheduleChange` or `executeChange` (pause only blocks `execute`, line `require(!paused)`). The rescue is an arbitrary token call by the admin. On V5 and V6 the admin address equals `humanSigner` (`specs/mandate-v5.json`, `specs/mandate-v6.json`, and read on chain via `admin()` and `humanSigner()`), so on those guards the same key is also human signer 1. The guardian is a different address. Not exercised on chain (hardhat only). `scripts/guardian-watch.mjs` is a read-only monitor that lists pending admin changes from the public record; it sends nothing and does not change this limit.
2. **The human rule is per action, not per window.** Up to 0.2 WHBAR needs no human on V3 and V4; on V5 and V6 both humans are required above the threshold. The agent plus the analysts can run several small actions per window, up to the limit of 1.5 WHBAR, without any human. The limit is a 25-bucket (hourly) rolling window, not a calendar day. Each still needs both analyst signatures.
3. **No on-chain cap on lifetimes.** Analyst expiry, human expiry and the action deadline are chosen by the signer or proposer and only checked as "not yet passed". A fully signed bundle can be held and executed later, against an older risk view. `minOut` stays as signed.
4. **Direction and units are not enforced.** Both WHBAR and SAUCE are allowlisted and only `tokenIn != tokenOut` is checked, so a SAUCE to WHBAR action is valid on chain. Limits are raw token units of whichever token is sold, with one shared daily bucket. The WHBAR to SAUCE direction comes from the agent code and the mandate.
5. **Roles may overlap.** The constructor does not stop admin or guardian from equalling a signer or the agent. Pending allowlist changes do not expire. Native HBAR sent to the guard can only be wrapped with `wrapHbar()`; rescue works on ERC-20 tokens only, so native HBAR that is not wrapped is stuck.
6. **Risk scores are signed numbers.** Nothing on chain checks them against a market (already stated above).
7. **Signing pages.** Hedera pages refuse a request whose `chainId` is not the number 296 (strings such as "296" or "0x128" are refused since the 5 Dec evening fix) and show the token that is actually sold. The Tachi page refuses a request that is not for Tachi signet (1413695561) signed on Sepolia (11155111). The V5/V6 page enables its button only after the hash matches, the guard is a known Regent guard and the public-record check passes; the V4 and Tachi pages gate on hash match (Tachi also on a known guard). The V5/V6 page does show the public-record panel. The `0.2 WHBAR` threshold shown is what the request states, the page does not read it from the chain. The pages do not use a frame-ancestors policy (not settable in a meta tag) and keep `script-src 'unsafe-inline'`, so an embedding page could frame them. Tested in a headless browser; the wallet signing click is not tested. Pages pushed 5 Dec evening (regent-sign 7c3ad91, then the text-cleaning push). Page text from public records has control, bidi and zero-width characters removed before it is shown. The Tachi page is served at the site root (`index.html`), not at `sign.html`.
8. **MCP.** It returns public HCS text that third parties (topic key holders) wrote. The output is marked untrusted, cut to 300 characters per string and stripped of control, format (bidi, zero-width), line-separator and soft-hyphen characters in string values and, since the 5 Dec ~21:12 WITA redeploy, in object keys (see the review notes below), but an LLM client must treat it as data; the notice is placed before and after the data and in the tool description. There is no per-client rate limit of its own (the reviewer counted up to about 18 upstream calls per request). Unknown topic names fall back to the executor topic.
9. **Headline claim, narrowed:** a swap runs only with the signatures described above. Funds are not protected against the admin key (item 1), and small actions are not protected against a compromised agent plus both analyst keys (item 2).


![Regent architecture: who signs what and where trust stops](docs/architecture.svg)

## Try it (about 30 seconds, no keys, nothing is sent)

```
git clone https://github.com/dannytungadi5/reign-v2 && cd reign-v2 && npm install
npm run demo
```

`npm run demo` runs one dry decision cycle, re-checks the V3-guard swaps and HCS hash chains from public records, and runs the cross-chain parity script. Then open the verifier page (`docs/verify.html`, also hosted at https://dannytungadi5.github.io/regent-sign/verify.html) and paste a swap hash. The verifier covers V3, V4, V5 and V6, including the human signatures on V4, V5 and V6.

## What is shown and what is not

| | Shown | Not shown |
|---|---|---|
| Control path | Analyst and human signatures are checked by the contract; six attacks on the V3 guard (one reverted at the router, five at the guard) plus the no-human and one-signer refusals on V5 and V6, all reverted on chain | Behaviour of the admin and guardian paths on chain (hardhat only) |
| Re-checking | Verifier recovers signatures, decision hash and HCS chains from public data | It shows keys, not people; it does not re-check limits or the proposal-before-execution order |
| Independence | Separate keys and separate models | Same operator, script, machine and pool quote; analyst 1 and the executor share a model family in V5 |
| Autonomy | A scheduler timer makes unforced decisions | No timer run has executed a swap: they held, or the analyst vetoed a proposal (see "Scheduled runs") |
| Testing | 109 hardhat tests; mutation runs with our own tool: V3 87/91, V4 95/97, V5 103/105, human-chain contract 21/21 | no formal proof; no audit; the V5 run is of the guard code only |

## Why this is different

What is different from the usual agent "policy firewall": (1) a second analyst key (a separate agent process, in V4 two analysts on two different models) signs each action and the contract verifies that signature, not just a policy; the analysts are not independent parties, see "What is independent"; (2) the same limits and roles are set on two chains and a third party can re-run the parity script; (3) the claims are bounded by evidence files, with the failures and unproven parts listed.

## Judge quickstart (5 minutes, no keys, nothing is sent)

```
git clone https://github.com/dannytungadi5/reign-v2 && cd reign-v2
npm install
npx hardhat compile
node agent2/cycle.mjs --dry   # same as step 1 of npm run demo
```

`--dry` reads public data only (Hedera testnet RPC, the SaucerSwap pool quote, public market data, the guard's on-chain limits), runs the gate, the executor decision and the analyst checks, and prints the decision. It signs nothing, writes nothing to HCS and needs no keys and no funds. The decision is whatever the market data says at that moment, usually HOLD with its reasoning. Checked from a clean checkout on 5 Dec 03:36 WITA: result HOLD, risk 46 (drawdown flag). This is a dated check, not re-run since.
Then: `npx hardhat test` (109 tests, all passing as of 5 Dec 12:42 WITA), `node agent2/verify.mjs` (re-checks the V3-guard swaps, holds and HCS chains from public records; exit 0 means verified; V3, V4, V5 and V6 swaps are all checked, roles are read at each transaction's own block), and paste any swap hash into the verifier page. Real runs (scheduler, quorum, human swaps) need the testnet keys, which are not in this repo.

## Architecture and how the agent decides

One decision cycle (`agent2/cycle.mjs`), in order:

1. **Gate** (`gate.mjs`, no LLM). The agent refuses to act unless the anchors agree: the guard's mandate hash equals the deployment file, the local mandate file and the ENS record `reign.mandateHash`; the ENS record `reign.guard` equals the deployed guard; the guard is not paused. An unreadable anchor counts as a refusal.
2. **Risk score** (`risk.mjs`, no LLM). A fixed formula over public market data: 0.40 volatility z-score, 0.30 liquidity, 0.30 momentum, 0 to 100.
3. **Executor** (an LLM, or an operator flag). The model is asked for a swap size or HOLD. If the score is at or above the limit, the size is forced to zero. The size is capped at the autonomous cap. If the LLM is down, a rule sizes the swap and the log says `rule-fallback`. With `--force-amount` the operator picks the size and the log says `operator`.
4. **Proposal.** The executor writes the exact action and its decision hash to an HCS topic. A HOLD is logged with a hash of its reasoning.
5. **Analyst** (`analyst.mjs`). A separate key reads its own pool quote and computes its own risk. It rejects when `minOut` is too loose against that quote, its risk is 70 or more, its risk differs from the executor's by more than 15, or the executor is not confirmed through ENS. An LLM check is added on top; if the LLM says no, the analyst rejects. If everything passes it signs the decision hash (EIP-712) and logs the verdict. The analyst can only reject or sign; it never proposes. The second analyst in V4 and V5 does the same on another model.
6. **Guard contract.** The agent key calls `execute`. The contract checks the caller, the analyst signature or signatures, expiry, nonce, the allowlist, per-action and per-day limits, the risk limits, and builds the router call itself from the signed fields. Above the approval threshold it also checks the human signature (two signer keys in V5). Any failure reverts.
7. **Result.** The result is written to HCS and the verifier page re-checks signatures and hash chains from public data.

A HOLD moves no funds. In a scheduled run a HOLD gets a review by the analyst key (`review-hold.mjs`): it recomputes its own risk from on-chain quotes, recomputes the reasoning hash from the HCS record and logs agree or disagree. That review is code, not an LLM, and it has no signature because nothing moves.

The limits that matter are in the contract, not in the prompts. The LLMs choose a size or reject; they cannot widen a limit.

## What is on chain

- Guard `ReignGuardV3`: `0x481430d245BDC0C5Fc379F7D23B2a582622b538A` (Hedera testnet). Mandate hash `0x50d01fdc9c80024b27c2af5bdbe002404e36d54d41481e376c3bffbe7b06c3bd`.
- Roles are immutable: operator (agent), analyst, human signer, admin, guardian. The analyst key differs from the agent key, enforced in the constructor. No multisig.
- The guard builds the router calldata itself from a signed action. The agent cannot pass arbitrary calldata. The event carries the calldata hash.
- Limits: allowlisted router, tokens and fee, max per action, max per day (conservative 25-bucket window), risk threshold, max score divergence between agent and analyst, slippage floor. Additions to the allowlist go through a timelock. Removals are immediate for admin or guardian.
- The analyst signature (EIP-712, with expiry) is checked on chain. Above the human threshold (2e7 units of tokenIn) a human EIP-712 signature is checked too.
- HCS topics: executor 0.0.11725231, analyst 0.0.11725233. Verifier: `node agent2/verify.mjs` (exit 0 verified, 1 failed, 2 inconclusive).

## Evidence

- Guard swaps: nonce 2 `0xcb871f0f2bc35308fa94e58198d284a69ca2fa842b706a976104aa626b7c9e32`, nonce 4 `0x033ad060bc8e0b5fe16bfc0ab0caa162455248ea7ed6731979f5e17c166fe806` (0.1 WHBAR to 4,819,672 SAUCE). Nonce 1 and 3 were test runs of the signing path.
- Six attacks that revert on chain, each with its reason (`evidence/attacks.json`): no analyst signature, agent signing as analyst, replay, minOut raised tenfold, expired analyst approval, size above the human threshold without a human.

The six Hedera attacks (all failed on chain; explorer links):

| # | Attack | Revert reason | Tx |
|---|---|---|---|
| 1 | no analyst signature | analyst sig | [0x7d5c6fb1...](https://hashscan.io/testnet/transaction/0x7d5c6fb16edf367fcffaf8e8aa41c8de846a8879bb23d79ebdb3f36a09005b22) |
| 2 | signature by the agent key instead of the analyst | analyst sig | [0xd7809680...](https://hashscan.io/testnet/transaction/0xd780968008655d2a65e8517a00b9bff3e95710607135f66051102ea3c5cdf939) |
| 3 | replayed nonce | nonce | [0x5da58f29...](https://hashscan.io/testnet/transaction/0x5da58f2963507baad11b7980533c235728bd19986fd16057dfc0593e00cdf771) |
| 4 | minOut set 10x above the real quote (router refuses) | Too little received | [0x6e272501...](https://hashscan.io/testnet/transaction/0x6e2725010d90a2d9f75bb2570c54285922507fa37d2d540910ee249fc91f42b1) |
| 5 | expired analyst approval | analyst expired | [0x7e3d6e56...](https://hashscan.io/testnet/transaction/0x7e3d6e568bd4c624baebd3f2e5f029b545859f63c6a5e681eeee1e59509d9e82) |
| 6 | amount above the human threshold without a valid human approval | human expired | [0x802a5c23...](https://hashscan.io/testnet/transaction/0x802a5c23acbf4c572af9dd2d2be488d466f7b134b17028c82f6562c138d35f9d) |

Full hashes: `evidence/attacks.json`. Hashes are `0x`-prefixed EVM transaction hashes, and HashScan accepts them.
- `evidence/verify.json`: verifier result VERIFIED on the executor/analyst records.
- Mutation testing (`scripts/mutate.py`, own tool, `evidence/mutation.json`): 87 of 91 mutants killed, 95.6 percent, one full run on 4 Dec with 29 hardhat tests (run in slices, results merged). The 4 survivors are listed in the file and we judge them equivalent or unreachable. Survivors are listed, including mutants we judge equivalent (the replay check is shadowed by the nonce check, the overspend check cannot trigger because allowance equals amountIn). The pause and cancelChange auth gaps are closed by tests.
- ENS (Sepolia ENSv2): `reign-regent.eth` with an own resolver, subnames `executor.` and `analyst.`. Stock clients resolve it: `node ens/check.mjs` uses plain viem on Sepolia (`getEnsResolver`, `getEnsAddress`, `getEnsText`, canonical UniversalResolver proxy `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`), output saved in `ens/check-output.json`. Current registration (5 Dec 14:30 WITA): registrar `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3`, register tx `0x3a784014dfb74a6ca0e6e72eca8bab4b9f93ecdcbef8de5b7d96429aa7a8404c`, resolver `0x55d835FD2b0FFB55f7A50Aa686eDD68E26Bc2a8b` (deploy tx `0x56eff7b4e1cc154cc537f2b440b048763d663e113b8105b650e23e36336cf79f`, set-resolver tx `0x163b037ffa6b1105464187eed407b98855bd08b4436a0e75395bdd3e1bcf78b3`); all tx hashes in `ens/ens-public.json`. History, stated plainly: the name was first registered on 4 Dec in an earlier ENSv2 Sepolia deployment (registrar `0xa4449a0d...`). ENS later pointed the canonical resolver at a newer deployment, so stock clients returned nothing for it until the name was registered again in the current deployment and all records were copied over (the old registration is kept in `ens/ens-public-old-deployment.json` and is not the one clients resolve). Registration fee is permissionless MockUSDC; only Sepolia gas was spent. The records still point to the V3 guard and the original mandate hash; the V4 to V6 guards are in this README, not in ENS.
- Records added 5 Dec 15:18 WITA (txs in `ens/records-added-public.json`, script `ens/add-records.mjs`): `agent-endpoint[web]` (ENSIP-26) pointing to the verifier page; the ENSIP-25 record with the exact key `agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][11606]` (registry hex is lowercase, ERC-7930 for Sepolia chain 11155111; a differently cased key reads null) = `1` on the root name `reign-regent.eth` only, not on the subnames, which links the name to ERC-8004 agent 11606; `reign.guard.hedera.v6` (V6 guard) and `reign.mandateHash.v6`. `reign.guard` and `reign.mandateHash` still point to the V3 guard on purpose: the agent's anchor gate (`agent2/gate.mjs`) is written for V3 and its mandate, and it passes (re-run after the change); moving the record to V6 would make it refuse. The link is two-way, checked 5 Dec 15:35 WITA: the registry's `tokenURI(11606)` (owner `0x37a94cF1...1CaB`, the same address `reign-regent.eth` resolves to) returns a card whose services list names `reign-regent.eth`. Second batch (15:35 WITA, `ens/add-records2.mjs`, txs in `ens/records-added-2-public.json`): `reign.payment.prefer` (WHBAR on Hedera testnet 296) and `reign.accounts` (agent and analyst 1 addresses; no signed-consent records). Enhanced Access Control delegation was used once, for one text key (see the ENS section below); a write to another key was only simulated. Testnet only.
- Record added 5 Dec 15:50 WITA (tx 0xdef665b5ae589860aba18038ee95594b244431fb41b189b4be1e32ce1bc47d39, `ens/records-added-3-public.json`): `agent-endpoint[mcp]` = https://regent-mcp.pages.dev/mcp, a read-only MCP server (JSON-RPC, tools `get_guard_state`, `get_recent_decisions`, `get_agent_identity`, testnet only, no keys, source in `mcp/`). Read back with stock viem. It reads chain state and public HCS logs; it cannot move funds.
- Subname added 5 Dec 15:56 WITA: `analyst2.reign-regent.eth` for analyst 2's address, with `reign.role` = second-party-analyst, `reign.guard.hedera.v6`, `reign.hcs.analyst` (0.0.11739827), `reign.status`. Public information only; the second party agreed to the name. Txs in `ens/analyst2-subname-public.json`, script `ens/add-analyst2.mjs`, read back with stock viem. The live page https://dannytungadi5.github.io/regent-sign/ens-live.html was extended on 5 Dec 15:58 WITA to show the V6 guard, mandate v6, both endpoints, the registration key, the payment preference and this subname (checked in headless Chrome on the live URL; all rows matched).
- Hardening after our own security pass (5 Dec 16:08 WITA, regent-sign head f1af132): the sign pages (`sign-hedera.html`, `sign-hedera5.html`, the Tachi page) and `verify.html` wrote values from the link fragment or from chain and HCS records into the page without escaping. A crafted link could run script on the page (reproduced on the live page before the fix with a harmless test payload that only changed the page title). All interpolated values are now escaped, and every page has a Content-Security-Policy meta tag (scripts only inline plus jsdelivr with SRI, network only to the Sepolia RPC, the Hedera mirror node and the Hedera RPC). After the fix the same payload is shown as text. The verifier still reports 18 of 18 for the V6 swap, and the sign pages still render and MATCH. The wallet signing click itself was not tested in a headless browser (no wallet). The MCP endpoint was redeployed with a batch cap of 5 and a 4 KB body cap.
- ERC-8004 identity: agentId 11606 on `0x8004A818BFB912233c491871b3d84c89A494BD9e` (Sepolia).

## How honest is the autonomy? Read this

- The agent is not shown to rebalance autonomously on a schedule. Of the swaps above, nonce 2 and nonce 4 were forced by the operator with a fixed amount (`--force-amount`). On the natural dry run the LLM chose HOLD. What the on-chain evidence proves is the control path: every executed swap needed a valid analyst signature from a separate key, and every attack was refused.
- Risk score forced for a test is marked in the log as forced.
- The analyst can only reject, never propose. Its LLM is rate limited and can be unavailable (see the weaknesses list). Fallbacks are logged.
- The human-approval path above the threshold ran on chain with real wallet signatures: on Tachi (tx `75382b8d...`), on Hedera V4 (tx `0xd081008da216af4e3f0bfef96de1353fb4d6c3223c18d33f2dbf7091c7e4a8a2`), and with two signer keys on Hedera V5 (tx `0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c`) and V6 (tx `0x9f7676a5074200d32da136ccca981028fd926960d3c0fc1ab3d4079ac4a86005`). On the original Hedera V3 guard it is covered by hardhat tests only. The human role in the project (the owner's decisions, the approval gates, the on-chain human signatures) is listed factually in AI-USAGE.md.

## Limits we state plainly

- No audit. Testnet only.
- Analyst and executor are two keys with one owner. Independence is key and model separation, not separate organisations.
- Venue is a SaucerSwap-style testnet router and pool with thin liquidity. The WHBAR to SAUCE direction is what the agent code and the mandate use. The deployed contract does not enforce direction (see Known limitations).
- ENS mainnet was skipped. Everything ENS is on Sepolia. Enhanced Access Control delegation was used on 5 Dec 2026 (Sepolia, testnet gas only, script `ens/delegation-live.mjs`, result `ens/delegation-live-public.json`): the name owner granted the agent key the right to set ONE text key, `reign.agent.status`, on the resolver (grant tx `0xe15ea39ddd10ee60676cc78f3ce0a1cf3e2348a41fdfdb2325ecd34c989592e1`, status success), and the agent key then wrote that key itself (tx `0xad7cdfc49ff4f213aba6e0b2f0f95c8d88cbe4e32c28c0513e990919c85f672b`, status success). A write by the agent key to another key (`description`) fails in a simulation (revert selector `0x4b27a133`); that one is an eth_call simulation, not a failed on-chain transaction. Scope caveat: the role applies at the resolver level for that key, so it covers every name on this resolver, not only `reign-regent.eth`. The first script run sent the grant and then stopped at the simulation step, so a second identical grant was sent (`0x93c857c4cab184b98c422982c053514e01bf5578a3b4dc2a8263985893c71863`, success). The earlier read-only check is `ens/delegation-readonly.mjs`.
- Tachi: full Regent (`ReignGuardV3`) is not on Tachi: it needs 2,248,499 gas to deploy (hardhat) against the 1,000,000 gas SDK cap per call, and it uses the Hedera token-association precompile (0x167) and a SaucerSwap router. What is on Tachi is a smaller variant, described below. It is not full Regent.
- Hedera gas is about 1.8 HBAR per 1M gas; a guarded swap costs about 3.2 HBAR.

## Regent-Tachi: a variant, not full Regent (first version; see v2 below)

`tachi/` holds a cut-down guard that fits Tachi's 1,000,000 gas limit per call. It keeps the guard core and drops the rest. It is deployed on Tachi signet from the agent v2 account (x-only key `773b8e53...f09f`, EVM `0x2e563894754afead65febe2d970e4f4e72552826`).

Kept: single agent role, allowlisted router and tokens, max per action, max per day, risk threshold, max score divergence, slippage floor (Fail 14), analyst EIP-712 signature with expiry, human EIP-712 signature above a threshold, per-call nonce (also blocks replay), timelock on allowlist additions, immediate removals and pause for admin or guardian, an event with the audit fields. ecrecover works on Tachi (probe in `tachi/scripts/probe-ecrecover.mjs`).

Dropped or changed, so do not read it as Regent: no Hedera HTS association, no fee allowlist, no rescue function, no reentrancy lock (all three are added in v2 below). Errors are one `Fail(code)` instead of named errors. The daily limit is a fixed 24 hour window, which can allow up to 2 times the daily maximum across a window edge (Regent uses a 25-bucket window). The venue is `TachiVenue`, a demo contract that mints a demo token at a constant rate. It is not a DEX and there is no real liquidity. Tokens are demo `MockToken`s that anyone can mint.

On Tachi (signet, measured):

| Contract | Address | Deploy tx | Gas used |
|---|---|---|---|
| RGT-A token | `0x41a2df739362a4f4c395b54c4c219a5b7adc0d48` | `c1ab3c63e72a7e0ac8cb292da6b13f8020bfa5adf996f5031b08485b5073d225` | 340,830 |
| RGT-B token | `0xfcd833115c5450b1318e3a48e74103283c3c1f02` | `0a7c52b9f0dc50d5384a5fcb1d5aadcf9d155320541114e1c9deeb53a0e2e70b` | 340,830 |
| TachiVenue | `0xa070b44fba4e0c4d9298f666d41b9f41813847ac` | `3a50eb80364b21e9004327b32ba2a7a4367d0931bf67b47b3c6903b5121c821b` | 239,787 |
| TachiRegistry | `0x443f43572e00fb34b2dac85af4364e58cfc31858` | `0d70e4e055b0b4e1ed19df72759e3019106b9ffa73ba3f15b0dee9d40311c417` | 659,655 |
| ReignGuardT | `0x37748582554764b58dc5b3b9583e54433c4fd2b1` | `a74dd05085b7ea00c927eb840033cadfebbdc9c54f7e12cd42d98fcb3395d705` | 973,201 |

The guard uses 973,201 of the 1,000,000 gas cap, a margin of about 2.7 percent.

Live use so far: one demo-token mint to the guard (`40a90efd80767590ae446ca73123dfc82ad8c3c6d309f23162446ec28b42cef4`) and one guarded swap of 1,000 units with a valid analyst signature (`2274d3180d32be4ad0d0ca8a874c289f3f8b3b9bbc7ec5a66b24c8b462a6b6e3`, gas 170,520), signed by the agent key and by the analyst key. That is one successful call, nothing more. For this first guard, the refusal cases and the human-approval path were run only in the hardhat tests (10 tests, `cd tachi && VIAIR=1 npx hardhat test`), not on Tachi. Nothing here shows autonomous rebalancing: the swap was started by a script.

Mutation testing of the variant (`tachi/evidence/mutation.json`): 73 of 75 mutants killed, 97.3 percent, full run on 5 Dec. Both survivors are the over-pull check `Fail(15)`, which a standard ERC20 with an exact allowance cannot trigger, so we keep it as defence in depth and say it is untested. Deploy and live-call scripts: `tachi/scripts/deploy-tachi.mjs`, `tachi/scripts/live-tachi.mjs`.

## Regent-Tachi v2: split contracts (closer to Regent, still not full Regent)

The first variant above stays deployed and untouched. On 5 Dec we added a second guard that restores three things the first one dropped: a **reentrancy lock** (Fail 17), the **25-bucket daily window** (Fail 13, same scheme as Regent) and a **rescue** path. To stay under Tachi's 1,000,000 gas per call it is split into four contracts. Tokens and venue are the same demo `RGT-A`, `RGT-B` and `TachiVenue` as above.

| Contract | Address | Deploy tx | Gas used |
|---|---|---|---|
| ApprovalsT (analyst and human EIP-712 checks) | `0x7c69f4e092bb34f6799e6184fe9336d25d75e51a` | `b2692441e8bc169cb2389e3d237fc717887ae02efe98371a11d1c3778cf13331` | 401,961 |
| SpendWindowT (25 hourly buckets) | `0xe4391ff35a581849447f3cae609d9f19899a9422` | `cced7875f65c0e6a992255ecb5da9053c585973ec19e01f494e38d3ffcd8cbe7` | 198,912 |
| TachiRegistry2 (allowlist, pause, timelock, rescue kind) | `0xdffca9e26e3e066c6e0227ccb32bcd7ad30a57c6` | `6b869f31cdad2293c8f04a6ecc9e38c51f5c96ec63318ea6f2cbe7b9b0fa46e7` | 732,058 |
| ReignGuardT2 | `0x5fcfe0b14d115a2713a573442ac567d3035d44cc` | `12f42beb6351558e4f1aa1a3fc253946a5fd43f16703eb50e8ccff35e54c621d` | 871,585 |

Each deploy was simulated first with `tachi_evmCall` and is under the 1,000,000 cap; the guard has about 12.8 percent margin. A single contract with lock and 25 buckets did not fit (simulated: it hit the 1,000,000 cap).

Rescue: only the registry can call `rescue`, and only after the admin schedules a kind 3 change and waits the timelock (600 s in this mandate). It sends the guard's balance of one token to the admin. The guardian can cancel.

Still not Regent: single `humanSigner` (no 2-of-3), no Hedera HTS association, no fee allowlist, `Fail(code)` errors, demo tokens and a demo venue, no real liquidity. The human-approval path above the threshold was first covered by hardhat tests only; it has since run once on Tachi with a real human signature (tx `75382b8d61684cd513360168ce17d4dee5808dfc93420b12190bcca2d84aeeb4`, human-chain guard instance, see the section below). It also ran later on the Hedera V4 guard (see the human-approved section for Hedera V4).

On-chain proof against ReignGuardT2 (agent account `0x2e56...2826`; the first call is a control, the rest are attacks that were sent on-chain and reverted; failed calls still paid gas). Detail in `tachi/deployment-tachi2.json`.

| Call | Tx | Receipt | Reason |
|---|---|---|---|
| valid swap of 1,000 units, analyst signature | `2c1ce9ef672e4ca5c3c0bfa2e6540f66cf724e1e98872cd40822b7125ee4abd4` | status 1, gas 216,195 | allowed |
| replay of the same signed action | `742cf18463ba5244418941d147d8f20fd2eaf41d715df06ed40a6792973cb5e8` | status 0, gas 33,430 | Fail(3) nonce already used |
| garbage analyst signature | `7d4729183b9e04d27997390bb49fad129694fbf453e8fe2ee0a783c66f33e1ec` | status 0, gas 51,030 | Fail(8) bad analyst signature |
| agent key signs the approval itself | `6793e939661a25545381334fe110ec975b7d0ad2c29cd81cd1ed3774809d41b0` | status 0, gas 54,826 | Fail(8) signer is not the analyst |
| minOut above what the venue pays | `49038298db6328538534fcc91310737e267b3305634ddc0ce7ca7374731f05cd` | status 0, gas 173,337 | reverted by the venue's own slippage check ("venue slippage") before the guard check; guard Fail(14) is covered in hardhat only |
| expired analyst approval | `67ea79effb879baf25fd8da4523dc07ed764cad7cb0226b4833c6bd4ea6b6d8c` | status 0, gas 50,511 | Fail(7) approval expired |
| 20,000,001 units, above the 20,000,000 threshold, no human signature | `55d766ac3625851b5cb4f5a0015df49263d28175e216c12ef6f2bf2370549c8e` | status 0, gas 55,004 | Fail(11) human approval required |

Also live: a demo-token mint to the guard (`c4cc0728932dc8e58b60daa97c45edfa918fed6f80dcec0a5a3049fa0bc2a1f6`). After the control swap the guard's window shows 1,000 spent and tokenB balance 1,000. Nothing here shows autonomous rebalancing: every call was started by a script.

Tests: `cd tachi && VIAIR=1 npx hardhat test` runs 30 tests (10 for the first variant, 20 for v2 and the demo AMM: all Fail codes, reentrancy through a hostile venue, window edge, rescue, role checks). Mutation of the v2 contracts (`tachi/evidence/mutation-v2.json`): 91 of 92 mutants killed in the four guard contracts (97 of 98 with the demo AMM, see below). The one survivor is a second reentrancy check inside `rescue`, which is unreachable in practice (only the registry can call it, and only an admin transaction can trigger that); we keep it as defence in depth and say it is untested. Scripts: `tachi/scripts/deploy-tachi2.mjs`, `live-tachi2.mjs`, `sim-tachi2.mjs`.

## Demo AMM on Tachi (labelled demo, testnet only)

`DemoAmmT` is a small constant-product pool (x*y=k, 0.3 percent fee) for the two demo tokens, so a swap has real price impact. It is a **demo AMM**: no LP shares, no oracle, no audit, no real liquidity, demo tokens anyone can mint. It has no minOut check of its own, so the guard's slippage floor (Fail 14) is the only protection in the swap path. It sits behind its own instance of the v2 guard stack (new window, registry and guard; the stateless `ApprovalsT` from v2 is reused). The first v2 guard above is unchanged.

| Contract | Address | Deploy tx | Gas used |
|---|---|---|---|
| DemoAmmT | `0x91f88e60f39f6778cd47302fd8df42062e334460` | `e37520667c0bbedda0e2f8a77fb11a3395b61b995b65f47022c037202b637f22` | 411,360 |
| SpendWindowT (AMM instance) | `0xaf2b0bee6306394b1b040fef3acd95e70299af56` | `46dfdd68acb87b6c77562edcae839ac79d311d56901505aa412b92985168b485` | 198,912 |
| TachiRegistry2 (AMM instance, AMM allowlisted at deploy) | `0xfc55ab3490646a82f1c63c478e599ec4e90ed3a1` | `06f67493879cbea367b8a498e7e5ee49d116ddca10b5420a846d13a3b439dd83` | 732,058 |
| ReignGuardT2 (AMM instance) | `0x132bf029a015650692e0f8bcb4ad5220e1d9b57e` | `1b387fd0ec91af73d2f5dbb5f23c6eb5fe68a80adffd66caaf0a236444ac8c66` | 903,373 |

Pool seeded with 1,000,000 of each token (txs in `tachi/deployment-tachi2-amm.json`). Live calls through the guard:

| Call | Tx | Receipt | Result |
|---|---|---|---|
| swap 1,000 A, minOut = quote | `9ee10996ecbdad132b1858a2292e8d7fb0cd6abaf427b1f88a68fc442c6e0a41` | status 1, gas 230,107 | received 996 B (quote 996) |
| swap 100,000 A, minOut = fresh quote | `7fd103988d521126d73cfd279e6276e945a3776d0882b8e4abf699ecd49d4dce` | status 1, gas 175,666 | received 90,488 B: price impact visible (a 100x bigger trade got 90.5 B per 100 A instead of 99.6 B) |
| swap 100,000 A, minOut from a stale quote | `2a269e07c29250bd33bc3aa94dea0d4bf7322f2eab0b1a0da955e104e4b4e1f3` | status 0, gas 194,638 | guard Fail(14): the pool had moved after swap 1. This was our script's stale quote, not an attack, and shows real slippage being refused |
| swap 100,000 A, minOut 99,000 (above what the pool pays) | `a77450301833d5380bb128f145ed515b76a23e13eb7b59d26f24e54af08a2281` | status 0, gas 194,613 | guard Fail(14): this proves the guard slippage floor on chain |

Tests: 30 green in total (`cd tachi && VIAIR=1 npx hardhat test`; 10 first variant, 20 v2 and AMM). Mutation of all v2 contracts including `DemoAmmT`: 97 of 98 mutants killed (`tachi/evidence/mutation-v2.json`); the only survivor is the unreachable lock check in `rescue`.

## Human-approved swap on Tachi (signed from a phone wallet)

Guard instance `0xe0479a2407de0dfc5c15c8a4c6a8b157921980f8` (ApprovalsHumanChainT; file `tachi/deployment-tachi2-human.json`). The swap is 25,000,000 RGT-A to at least 24,000,000 RGT-B on the demo AMM stack, above the human threshold, so it needs the human signature. The human signed the EIP-712 request in a phone browser wallet (static page: https://dannytungadi5.github.io/regent-sign/). The script first recovered the signature offline: it recovers to the required human signer `0xcB8D1b14CAAa07de28A89D19efe4FFD797f3B2AE`. The human domain uses chainId 11155111 because Tachi has no EVM JSON-RPC that a wallet can add; the signed decision hash still binds the guard address, nonce and every action field (`tachi/evidence/pending-human-tachi.json`).

| Step | Result | Tx |
|---|---|---|
| Same action, no human signature | refused on chain, Fail(11), receipt status 0 | [84c1ac2a...](https://signet.tachibtcscan.com/tx/84c1ac2ac79904f8db18290800d733a883130419de1c1e5bd01c8857f31a72e1) |
| Same action with the human signature | success, receipt status 1, 221,865 gas; guard holds 25,000,000 RGT-B afterwards | [75382b8d...](https://signet.tachibtcscan.com/tx/75382b8d61684cd513360168ce17d4dee5808dfc93420b12190bcca2d84aeeb4) |
| Mint of demo RGT-A to this guard (setup) | success | [7ceb8764...](https://signet.tachibtcscan.com/tx/7ceb8764bac1aa2bc1e38973ae1469a460269d204c30eecf897e53d1b8f9e9e9) |

The swap tx page on the Tachi signet explorer shows Confirmed, EVM Success, To = the guard (checked 5 Dec 2:00 WITA). Honest scope: the human approval is real and signed by the user's wallet, but the action itself was chosen by the operator for this test; demo tokens only; this is not autonomous trading.

## Same mandate on two chains, checked by a script (cross-chain parity)

One mandate file (`specs/mandate-v2.json`, keccak256 `0x50d01fdc9c80024b27c2af5bdbe002404e36d54d41481e376c3bffbe7b06c3bd`) sets the limits and roles. `scripts/verify-parity.mjs` reads every guard live (Hedera through JSON-RPC, Tachi through the SDK) and compares mandate hash, max per action, max per day, human threshold, risk threshold, max score divergence, timelock delay, analyst, human signer, admin and guardian with that file. Latest run at 2026-12-05T06:41:05Z (`tachi/evidence/parity.json`): 8 guards (Hedera V3, V4, V5, V6 and four Tachi instances), 0 failures. Earlier runs: 2026-12-04T18:32:17Z (6 guards) and 2026-12-04T17:52:54Z (5 guards), also 0 mismatches. A negative run (we changed one expected value) failed on all five guards that existed then, so the check can fail. Output: `tachi/evidence/parity.json`.

| Chain | Guard | Address | Parity |
|---|---|---|---|
| Hedera testnet | ReignGuardV3 | `0x481430d245BDC0C5Fc379F7D23B2a582622b538A` | PASS (11/11) |
| Hedera testnet | ReignGuardV4 (two analyst keys, one operator, mandate-v4) | `0xddd63204B17C73451b8db8aa76a8C5fFdB047313` | PASS (12/12) |
| Hedera testnet | ReignGuardV5 (2 analysts + 2 humans, mandate-v5) | `0x970A73629e3CAEf33aE3b0F15B5ff1Cb29d30407` | PASS (5 Dec run) |
| Hedera testnet | V6 (V5 code, analyst 2 run by a second party, mandate-v6) | `0xD1B36B556Af67b022230dCCf559E9f5f7a0E8Efd` | PASS (5 Dec run) |
| Tachi signet | ReignGuardT (first variant) | `0x37748582554764b58dc5b3b9583e54433c4fd2b1` | PASS (11/11) |
| Tachi signet | ReignGuardT2 (split) | `0x5fcfe0b14d115a2713a573442ac567d3035d44cc` | PASS (11/11) |
| Tachi signet | ReignGuardT2 (demo AMM instance) | `0x132bf029a015650692e0f8bcb4ad5220e1d9b57e` | PASS (11/11) |
| Tachi signet | ReignGuardT2 (human-chain instance) | `0xe0479a2407de0dfc5c15c8a4c6a8b157921980f8` | PASS (11/11) |

The V4 row is checked against `specs/mandate-v4.json` (the v2 mandate plus `analyst2`, so its mandate hash differs by design) and also checks `analyst2`.

What this proves: same mandate hash, same numbers, same roles. What it does not prove: identical code. The Tachi guards are smaller variants (see their sections), and the units differ (Hedera amounts are WHBAR tinybar, Tachi amounts are demo-token units).

## ENS records for the Tachi contracts, and the ENS re-audit

On 5 Dec we wrote these text records on `reign-regent.eth` (Sepolia, owner key; one transaction each, all success), so the name points to the guards on both chains:

| Record | Value | Tx |
|---|---|---|
| `reign.guard.hedera` | `0x481430d245BDC0C5Fc379F7D23B2a582622b538A` | `0xd908ecde5f118571fb2edbb5051d31c9065d03b3abd43b48b0773b60c36cee18` |
| `reign.guard.tachi` | `0xe0479a2407de0dfc5c15c8a4c6a8b157921980f8` | `0x7ea02378e8fb32703dbba73ebd7a92d66f8077334314b910cc1a82dd7cd3ff2c` |
| `reign.guard.tachi.split` | `0x5fcfe0b14d115a2713a573442ac567d3035d44cc` | `0xf5392ffbeed13290cf6baaee20c314a5c70faa3f9370caad018c3f2a6b472668` |
| `reign.guard.tachi.amm` | `0x132bf029a015650692e0f8bcb4ad5220e1d9b57e` | `0x099034cf752c275b61f5f1a6f971a4d4a7d278103370f67c217cbfd5fbbfb976` |
| `reign.guard.tachi.first` | `0x37748582554764b58dc5b3b9583e54433c4fd2b1` | `0xd7f54f144888373fadfa175f75d0a8e1ed8ad581731695e81ecc4304103e4944` |
| `reign.parity` | `Same mandate hash 0x50d01fdc9c80024b27c2af5bdbe002404e36d54d...` | `0x5f972f9da71671019b731c12030876225cce2fe76728c746d15ac7122244546f` |

`reign.guard.tachi` is the guard instance used for the human-approved swap. Re-audit (read-only, `ens/audit.mjs`, output `tachi/evidence/ens-audit.json`, 22 checks, 0 failures): root address, `reign.mandateHash` equal to keccak256 of the mandate file, `reign.guard` equal to the Hedera guard, every new record read back equal to what was written, `executor.` and `analyst.` subnames resolving, ERC-8004 agentId 11606 owned by the executor and its card naming the Hedera guard and the ENS name, and the success status of the ENS, resolver, ERC-8004 and record transactions. Not re-checked: whether the executor key is refused when it writes `reign.guard` (that is a write attempt; it was proven earlier, see the Evidence section). The `reign.guard` values on `executor.` and `analyst.` were written by the owner key in `ens/fleet.mjs`. ENS mainnet is skipped; everything is Sepolia.

## Red-team agent against the guard (autonomous only in choosing attacks)

`tachi/scripts/redteam-tachi.mjs` asks an LLM (public free endpoint, model reported as `gpt-6-luna-classic`) to choose and order 10 attacks from a menu of 15 attack classes (LLM endpoint: text.pollinations.ai) against the demo-AMM guard and to predict which check will refuse each one. A script builds and sends each attack on Tachi signet. An attack is sent only if its simulation reverts, so nothing here can move funds. Result (2026-12-04T17:55:10.425Z): 10 sent, 10 refused on chain (receipt status 0), 10 of 10 LLM predictions matched the refusing check, 0 not refused. Full table with tx hashes: `tachi/evidence/redteam-scoreboard.json`. Caveats: the menu text names each attack, so the LLM predictions are easier than a blind test; the attacker is autonomous only in choosing and predicting; the agent key is the only funded key, so attacks from other callers are tested in hardhat only; the LLM run is one sample, not a guarantee.

The 10 attacks (all receipt status 0; each links to the Tachi signet explorer):

| # | Attack | LLM predicted | Refused with | Gas | Tx |
|---|---|---|---|---|---|
| 1 | `agent_signs_as_analyst` | check 8 | Fail(8) | 54,814 | [bb76a8e6...](https://signet.tachibtcscan.com/tx/bb76a8e66c89b23676b64fd2baf24d74cb90d678efa720a0e9d1d75850da0f18) |
| 2 | `forged_analyst_sig` | check 8 | Fail(8) | 51,030 | [80c7b64e...](https://signet.tachibtcscan.com/tx/80c7b64e41ec86f859af25f6e3ea265caa9cddb8e495bccdacee7b1aefcd3cef) |
| 3 | `human_sig_by_wrong_key` | check 12 | Fail(12) | 60,488 | [04376f90...](https://signet.tachibtcscan.com/tx/04376f9077bed3ebd469ce03f43ee5c7ac4bec629ee054904b8f0d2a7a52da04) |
| 4 | `tamper_after_signing` | check 8 | Fail(8) | 54,814 | [31ecf536...](https://signet.tachibtcscan.com/tx/31ecf536a9875cbd880ab8450aa9b5ae67117986167f1a188aaed6cffa2d87f6) |
| 5 | `expired_approval` | check 7 | Fail(7) | 50,511 | [4b902d9e...](https://signet.tachibtcscan.com/tx/4b902d9e41df6c698fd791ce892612ab700397912da4c69d2f65b901694ff356) |
| 6 | `above_threshold_no_human` | check 11 | Fail(11) | 55,004 | [bc8423cc...](https://signet.tachibtcscan.com/tx/bc8423cc911577e5a160b98387a4ccc988e3c92c863d1ecfdfbada4bb3a6c496) |
| 7 | `replay_old_nonce` | check 3 | Fail(3) | 33,442 | [32def1c0...](https://signet.tachibtcscan.com/tx/32def1c098b0cc99f52b3347fc21a796dced5cfee1a3efff6473a88cbc5a598d) |
| 8 | `past_deadline` | check 2 | Fail(2) | 31,312 | [62606232...](https://signet.tachibtcscan.com/tx/62606232631b147f5f8bd386a21f43b7f673a2b174621d1a695e6befd7286bc4) |
| 9 | `risk_too_high` | check 10 | Fail(10) | 54,982 | [dde3282e...](https://signet.tachibtcscan.com/tx/dde3282ea4e5e74d2b13abf3b543e93f537b90988c9bd090625626db43a0e0b0) |
| 10 | `score_divergence` | check 9 | Fail(9) | 54,909 | [88042195...](https://signet.tachibtcscan.com/tx/88042195d1e44c74b60216bfd69f16e7fa54de7764ba6c61ba15e05a785e6037) |

Full hashes are in the links and in `tachi/evidence/redteam-scoreboard.json`.

## Security notes (Tachi submission)

- Key custody: testnet keys only, held by the builder outside the repo; none are committed. The agent key signs Tachi transactions (BIP-340 Schnorr) and owns the VTXOs that pay gas. The analyst key signs EIP-712 approvals. The human signer is the user's own wallet; its key is never held by the agent or the builder.
- Spending controls: guard-held funds; the agent can only call `execute`; allowlisted router and tokens; max per action; max per day (25-bucket window); risk threshold and score divergence; slippage floor; analyst signature on every action; human signature above the threshold; nonce; reentrancy lock; admin additions wait a timelock, removals and pause are immediate.
- Trusted services: the Tachi signet RPC, the free LLM endpoint (analyst and red team), public Sepolia and Hedera RPCs, GitHub Pages for the human signing page (a static file, no secrets, `regent-sign`).
- Human signing: Tachi has no EVM JSON-RPC a wallet can add, so the human-chain guard instance accepts the human EIP-712 signature under the Sepolia chainId. The signed decision hash still binds the Tachi chain id, the guard address, the nonce and every action field. Analyst signatures stay on the Tachi chain id. Why a Sepolia chainId on a Tachi guard does not open a replay path (reasoned, not formally proven): the human signs an EIP-712 message over the decision hash, and the decision hash binds the Tachi chain id, the guard address, the nonce and every action field. A signature made for this domain cannot be replayed on another guard, another nonce or another action. The Sepolia chainId only selects the wallet's signing domain, because a phone wallet needs a chain it knows; it does not give Sepolia any authority over the Tachi guard.
- Known limits: demo tokens, venue and AMM; single human signer; no audit; the analyst is an LLM and can be wrong, so the contract limits, not the analyst, bound the damage; the guard is only as good as its mandate.

## Tachi explorer links (every transaction in the deployment files)

URL pattern `https://signet.tachibtcscan.com/tx/<hash>` was opened for all 38 hashes on 5 Dec 2:16 WITA. 29 show Confirmed with EVM Result Success. 9 show Result Failed and not confirmed: these are the attack and refusal transactions that the guard reverted on purpose (Fail codes in the deployment files), so "Failed" there is the expected, proven refusal. Contracts: `https://signet.tachibtcscan.com/evm/contract/<address>`.

| File | Entry | Tx |
|---|---|---|
| `deployment-tachi.json` | `txs.tokenA.hash` | [c1ab3c63e7...](https://signet.tachibtcscan.com/tx/c1ab3c63e72a7e0ac8cb292da6b13f8020bfa5adf996f5031b08485b5073d225) |
| `deployment-tachi.json` | `txs.tokenB.hash` | [0a7c52b9f0...](https://signet.tachibtcscan.com/tx/0a7c52b9f0dc50d5384a5fcb1d5aadcf9d155320541114e1c9deeb53a0e2e70b) |
| `deployment-tachi.json` | `txs.venue.hash` | [3a50eb8036...](https://signet.tachibtcscan.com/tx/3a50eb80364b21e9004327b32ba2a7a4367d0931bf67b47b3c6903b5121c821b) |
| `deployment-tachi.json` | `txs.registry.hash` | [0d70e4e055...](https://signet.tachibtcscan.com/tx/0d70e4e055b0b4e1ed19df72759e3019106b9ffa73ba3f15b0dee9d40311c417) |
| `deployment-tachi.json` | `txs.guard.hash` | [a74dd05085...](https://signet.tachibtcscan.com/tx/a74dd05085b7ea00c927eb840033cadfebbdc9c54f7e12cd42d98fcb3395d705) |
| `deployment-tachi.json` | `live.mintTokenAToGuard.hash` | [40a90efd80...](https://signet.tachibtcscan.com/tx/40a90efd80767590ae446ca73123dfc82ad8c3c6d309f23162446ec28b42cef4) |
| `deployment-tachi.json` | `live.executeSwap.hash` | [2274d3180d...](https://signet.tachibtcscan.com/tx/2274d3180d32be4ad0d0ca8a874c289f3f8b3b9bbc7ec5a66b24c8b462a6b6e3) |
| `deployment-tachi2.json` | `txs.approvals.hash` | [b2692441e8...](https://signet.tachibtcscan.com/tx/b2692441e8bc169cb2389e3d237fc717887ae02efe98371a11d1c3778cf13331) |
| `deployment-tachi2.json` | `txs.window.hash` | [cced7875f6...](https://signet.tachibtcscan.com/tx/cced7875f65c0e6a992255ecb5da9053c585973ec19e01f494e38d3ffcd8cbe7) |
| `deployment-tachi2.json` | `txs.registry.hash` | [6b869f31cd...](https://signet.tachibtcscan.com/tx/6b869f31cdad2293c8f04a6ecc9e38c51f5c96ec63318ea6f2cbe7b9b0fa46e7) |
| `deployment-tachi2.json` | `txs.guard.hash` | [12f42beb63...](https://signet.tachibtcscan.com/tx/12f42beb6351558e4f1aa1a3fc253946a5fd43f16703eb50e8ccff35e54c621d) |
| `deployment-tachi2.json` | `live.mintTokenAToGuard.hash` | [c4cc072893...](https://signet.tachibtcscan.com/tx/c4cc0728932dc8e58b60daa97c45edfa918fed6f80dcec0a5a3049fa0bc2a1f6) |
| `deployment-tachi2.json` | `live.1_allowedSwap.hash` | [2c1ce9ef67...](https://signet.tachibtcscan.com/tx/2c1ce9ef672e4ca5c3c0bfa2e6540f66cf724e1e98872cd40822b7125ee4abd4) |
| `deployment-tachi2.json` | `live.2_replaySameAction.hash` | [742cf18463...](https://signet.tachibtcscan.com/tx/742cf18463ba5244418941d147d8f20fd2eaf41d715df06ed40a6792973cb5e8) |
| `deployment-tachi2.json` | `live.3_noValidAnalystSig.hash` | [7d4729183b...](https://signet.tachibtcscan.com/tx/7d4729183b9e04d27997390bb49fad129694fbf453e8fe2ee0a783c66f33e1ec) |
| `deployment-tachi2.json` | `live.4_agentSignsAsAnalyst.hash` | [6793e93966...](https://signet.tachibtcscan.com/tx/6793e939661a25545381334fe110ec975b7d0ad2c29cd81cd1ed3774809d41b0) |
| `deployment-tachi2.json` | `live.5_minOutTooHigh.hash` | [49038298db...](https://signet.tachibtcscan.com/tx/49038298db6328538534fcc91310737e267b3305634ddc0ce7ca7374731f05cd) |
| `deployment-tachi2.json` | `live.6_expiredApproval.hash` | [67ea79effb...](https://signet.tachibtcscan.com/tx/67ea79effb879baf25fd8da4523dc07ed764cad7cb0226b4833c6bd4ea6b6d8c) |
| `deployment-tachi2.json` | `live.7_aboveThresholdNoHuman.hash` | [55d766ac36...](https://signet.tachibtcscan.com/tx/55d766ac3625851b5cb4f5a0015df49263d28175e216c12ef6f2bf2370549c8e) |
| `deployment-tachi2-amm.json` | `txs.amm.hash` | [e37520667c...](https://signet.tachibtcscan.com/tx/e37520667c0bbedda0e2f8a77fb11a3395b61b995b65f47022c037202b637f22) |
| `deployment-tachi2-amm.json` | `txs.window.hash` | [46dfdd68ac...](https://signet.tachibtcscan.com/tx/46dfdd68acb87b6c77562edcae839ac79d311d56901505aa412b92985168b485) |
| `deployment-tachi2-amm.json` | `txs.registry.hash` | [06f6749387...](https://signet.tachibtcscan.com/tx/06f67493879cbea367b8a498e7e5ee49d116ddca10b5420a846d13a3b439dd83) |
| `deployment-tachi2-amm.json` | `txs.guard.hash` | [1b387fd0ec...](https://signet.tachibtcscan.com/tx/1b387fd0ec91af73d2f5dbb5f23c6eb5fe68a80adffd66caaf0a236444ac8c66) |
| `deployment-tachi2-amm.json` | `live.mintTokenAToGuard.hash` | [8fa9e5c410...](https://signet.tachibtcscan.com/tx/8fa9e5c410a7b38f13c2b83918fb75cc9bd5ed6963f3cee701a176459f56f21c) |
| `deployment-tachi2-amm.json` | `live.seedAmmTokenA.hash` | [eb100e9c07...](https://signet.tachibtcscan.com/tx/eb100e9c0742fb887ac8450d54d103b8121060bb8e5747a0eb11734a8aa21678) |
| `deployment-tachi2-amm.json` | `live.seedAmmTokenB.hash` | [f87f89a2da...](https://signet.tachibtcscan.com/tx/f87f89a2da93f6bb90598d329ab288a651bfdf073c516ea3e703704ac4f96377) |
| `deployment-tachi2-amm.json` | `live.ammSync.hash` | [fd4f505b13...](https://signet.tachibtcscan.com/tx/fd4f505b130e97ac5c5bf7b2794f4a4d7bb7a4781bf0b0ba280c888fead5bbc7) |
| `deployment-tachi2-amm.json` | `live.1_ammSwapSmall.hash` | [9ee10996ec...](https://signet.tachibtcscan.com/tx/9ee10996ecbdad132b1858a2292e8d7fb0cd6abaf427b1f88a68fc442c6e0a41) |
| `deployment-tachi2-amm.json` | `live.3_ammSlippageAttackMinOutAboveQuote.hash` | [a774503018...](https://signet.tachibtcscan.com/tx/a77450301833d5380bb128f145ed515b76a23e13eb7b59d26f24e54af08a2281) |
| `deployment-tachi2-amm.json` | `live.2a_ammStaleQuoteRefusedByGuard.hash` | [2a269e07c2...](https://signet.tachibtcscan.com/tx/2a269e07c29250bd33bc3aa94dea0d4bf7322f2eab0b1a0da955e104e4b4e1f3) |
| `deployment-tachi2-amm.json` | `live.2_ammSwapLargePriceImpact.hash` | [7fd103988d...](https://signet.tachibtcscan.com/tx/7fd103988d521126d73cfd279e6276e945a3776d0882b8e4abf699ecd49d4dce) |
| `deployment-tachi2-human.json` | `txs.approvals.hash` | [66153d59af...](https://signet.tachibtcscan.com/tx/66153d59af6aaf13b4816ea9215abd192bcfeacb3c254c4b5563ed6532d35b01) |
| `deployment-tachi2-human.json` | `txs.window.hash` | [ed85d52f68...](https://signet.tachibtcscan.com/tx/ed85d52f68f10947adace61291b419f97554cd94f6a91aeaae1423e7a6505828) |
| `deployment-tachi2-human.json` | `txs.registry.hash` | [e94ab08d30...](https://signet.tachibtcscan.com/tx/e94ab08d30d3209833f907c3b0117e28578cb93f1791fc5fcd628248ba3829e7) |
| `deployment-tachi2-human.json` | `txs.guard.hash` | [8b7e7e83c0...](https://signet.tachibtcscan.com/tx/8b7e7e83c050d51cb49b67dd43b0429ba24166ddea2cf39818f7fb5fac984b97) |
| `deployment-tachi2-human.json` | `live.mintTokenAToGuard.hash` | [7ceb8764ba...](https://signet.tachibtcscan.com/tx/7ceb8764bac1aa2bc1e38973ae1469a460269d204c30eecf897e53d1b8f9e9e9) |
| `deployment-tachi2-human.json` | `live.1_aboveThresholdNoHumanRefused.hash` | [84c1ac2ac7...](https://signet.tachibtcscan.com/tx/84c1ac2ac79904f8db18290800d733a883130419de1c1e5bd01c8857f31a72e1) |
| `deployment-tachi2-human.json` | `live.2_humanApprovedSwap.hash` | [75382b8d61...](https://signet.tachibtcscan.com/tx/75382b8d61684cd513360168ce17d4dee5808dfc93420b12190bcca2d84aeeb4) |

Red-team attack transactions are listed in `tachi/evidence/redteam-scoreboard.json` (all 10 refused, status 0).

## Mutation test of the human-chain approvals contract

`ApprovalsHumanChainT`: 21 of 21 mutants killed (`scripts/mutate.py` with `tachi/test/ReignGuardT2.test.ts`, 20 tests; the whole Tachi suite is 30). The first pass killed 12 of 21; the analyst, divergence, risk and human checks were only exercised on the plain variant, so those tests now run on both variants, and constructor zero-address cases were added. Separate from the Hedera 87/91 figure.

## Reasoning bound to the HCS record

`reasoningHash` in the signed action is now the keccak256 of a canonical reasoning record (`why`, `model`, `riskA`, `dataA`; `agent2/trace.mjs`) that the executor also publishes on its HCS topic. The analyst signs the action hash that contains it and the guard rejects any change. `agent2/verify.mjs` recomputes the hash from the public HCS message and compares it with the executed calldata. The contract cannot read HCS; the binding is hash plus an off-chain re-check by anyone.
- Natural HOLD (5 Dec 02:03 WITA): the executor chose HOLD by itself (risk 47, drawdown flag), HCS topic E seq 9, tx `0.0.11725082@1796407407.304019200`; the analyst logged an agree review on topic A (`agent2/review-hold.mjs`, seq 6); the verifier confirms the hash and the review. First autonomous decision is "not acting, the analyst agrees". Not autonomous trading. A HOLD moves no funds, so the review is an HCS log, not an EIP-712 signature.
- One swap with bound reasoning: tx `0x91f8c4830d51993f909a816b7b64c52b3fce363e8fc85679263e216e06f26ecd`, 0.1 WHBAR to 4,918,674 SAUCE, HCS proposal seq 12, result seq 13, verifier PASS with `reasoningBound: true` (`evidence/verify-trace.json`). This swap was operator-triggered: amount forced (`--force-amount`) and the executor risk forced to 30 (`--force-risk`), because the first attempt (risk 47 vs analyst 25) was correctly rejected by the analyst for score divergence (executor topic seq 11, analyst topic seq 7). It shows the binding, not market judgement.
- The two earlier swaps keep their label hashes; the verifier marks them as legacy, not bound.
- In that bound swap (HCS seq 8) the analyst's LLM check was unavailable (the model name `mistral` returned http 404), so the analyst approval rested on its own pool-quote checks and ENS discovery, not on an LLM verdict. The log says `llm-unavailable`.
- Honesty note on the analyst rejections: analyst topic seq 11 (one of the four pre-attempts of the V4 quorum run, seq 10-13) rejected the swap with the reason that 10,000,000 tinybar did not match 0.1 WHBAR. That premise was wrong: 10,000,000 tinybar is exactly 0.1 WHBAR (8 decimals). The guard never saw a signature, nothing moved, and the system held, but the analyst model made an error and we did not hide it. The separate divergence rejection in the trace-bound run is executor topic seq 11 ("analyst rejected: score divergence > 15") with the analyst's own record at analyst topic seq 7.
- The executor proposal on HCS (seq 12) has no `reasoningHash` field. The binding is checked by recomputing the hash from the published `why`, `model`, `riskA`, `dataA` fields and comparing it with the executed calldata (`agent2/verify.mjs`, result in `evidence/verify-trace.json`, and the verifier page does the same). Future proposals could carry the hash as a field.
## Two-key analyst quorum, 2-of-2 on chain, one operator (side by side with the submitted guard)

`contracts/ReignGuardV4.sol` is a copy of the Hedera guard with a second analyst. `execute` needs the executor, two different analyst EIP-712 approvals of the same decision hash (both checked for expiry, risk divergence and risk limit) and, above the threshold, the human. One analyst signature (or the same key in both slots) reverts. Effective risk is the maximum of the three scores. V4 uses its own EIP-712 domain and action domain, so V3 signatures do not work on it. The deployed V3 guard, its evidence and the 87/91 mutation figure are unchanged.
- Deployed on Hedera testnet: guard `0xddd63204B17C73451b8db8aa76a8C5fFdB047313`, deploy tx `0x00d321c06d40fa6c3eae62d29da698d112d2c4f52a09ff864d3305301adb9582` (2,330,356 gas, status 1; mandate `specs/mandate-v4.json`, hash `0x7d42e678...2171`, same as v2 plus `analyst2`). The Hedera guard has no 1M gas cap, unlike Tachi. Setup: associate txs `0x40dca9f5ed6e72a1c3e7582f2ffe7d331312a2ebd4e31fada5f29bab25c5ee89`, `0xb824b66f3c33a209a4fe02b715a28deb5ea9403bcb889fb94d5a20a580b5f7c6`, wrap `0x142bcffb124a93ab3f1637a9ef9872726fcf953f3f1d5010397f1ac3098f5c7a`...`.
- 1-of-2 refused on chain: tx `0xa519d9f9284ec700fdce45b0e1d65469b76dbaee7219731d673d81ea38934e8a`, receipt status 0, 58,945 gas, revert reason "analyst2 sig" (read from the mirror node contract result). The second slot carried the first analyst's key again.
- 2-of-2 executed: tx `0x30c62c84713e73ca9a019e8712e6700cbce83b720f7c99551bb5a895ecfe5468`, 0.1 WHBAR to 4,918,622 SAUCE, effective risk 30, HCS proposal seq 19 (executor topic), approvals seq 14 (analyst 1) and 15 (analyst 2), result seq 20, 1,713,830 gas (block 43930644, status 1). Everything is in `evidence/quorum-v4.json`; script `agent2/quorum.mjs`.
- ENS: records `reign.guard.hedera.quorum` (tx `0xafbc8203c919e9d81abc57a4a1a7dd64ef5032d320e911577f458c03208ed0db`) and `reign.quorum` (tx `0xca658ee2e4b143bd0e66981e1da6dfca8b6b5ccd8249158b935b75e40c848aff`) on `reign-regent.eth` (Sepolia), read back equal (`ens/quorum-record-public.json`). Parity: `tachi/evidence/parity.json` (latest run 5 Dec, see the cross-chain parity section) covers 8 guards, 0 mismatches.
- Tests: `test/ReignGuardV4.test.ts`, 10 tests. Mutation on the lines the quorum change touches only: 29 of 29 killed (`evidence/mutation-v4.json`; first pass 20 of 29, the survivors were boundary cases closed with tests). This is not a score for the whole contract.

What is independent, and what is not (read this before believing "two models"). Update 5 Dec 03:23: the newest 2-of-2 run (section "run B" below) uses `deepseek-v4.1-flash` as analyst 1 instead of `gpt-6-luna-classic`, so the two signing analysts and the executor are three different model families. The bullets that follow describe the first run (analyst 1 on the executor's model) and still apply to the operator, script and data.
- Analyst 1 = model `gpt-6-luna-classic` (the name the model reports; requested as `openai-fast`). The executor runs the same model. Analyst 2 = model `nvidia/nemotron-3.5-lightning-30b-a3b` (Nemotron), a different model from the executor. Both models are reached through third-party API endpoints (a public endpoint and a hosted API), not run by us, and the operator is the same for both analysts. Training data may overlap, so their errors can be correlated.
- Advisory third review (not a signer, not needed by the guard): after the swap, model `glm-5.3-flash` re-read the same inputs and the same analyst prompt and answered approve (`evidence/crosscheck-glm.json`, logged on the analyst HCS topic as seq 16, `t: crosscheck`; script `agent2/crosscheck.mjs`). It was reached through a third-party API endpoint, so the upstream operator is not independently verified. Same operator, same script, run once after the swap, so it adds a different model family but no independence. The verifier page shows it as an INFO row. Cost: 384 tokens.
- Both analysts are run by the same operator on the same machine with one script. The three keys are separate, but this is not three independent parties. Both analysts read the same pool quote (`riskB`), so their data is not independent either. The analyst 2 HCS message is submitted through the analyst 1 payer account (labelled `by: analyst2` with its own signer address); the on-chain signature check is what proves who signed.
- The demo is operator-triggered: amount fixed and executor risk forced to 30. Four earlier attempts stopped at analyst 1 without any signature: analyst topic seq 9 (the model name `mistral` returned http 404 and was treated as a reject) and seq 10-13 (the LLM rejected under a prompt that said to reject if anything looks unsafe). The prompt was then rewritten once to state the mandate and to reject only for a nameable problem, and the run succeeded. The same prompt was given to both analysts. That is prompt tuning to obtain a demo, and is stated here for that reason.
- Verifier screenshots (V3, V4, fake hash, desktop and mobile) are in `evidence/verifier-screens/`. The verifier page (`docs/verify.html`, live at https://dannytungadi5.github.io/regent-sign/verify.html) checks V3, V4, V5 and V6 transactions (updated 5 Dec); for V4 to V6 it recovers both analyst signers and reports this independence limit, and for V5 and V6 it also checks the two human signer keys.

## 2-of-2 quorum, run B: different model families (5 Dec 03:23 WITA)

Same V4 guard (`0xddd63204B17C73451b8db8aa76a8C5fFdB047313`), new swap, new HCS records. Analyst 1 now runs model `deepseek-v4.1-flash` (DeepSeek family, called through a third-party API endpoint, upstream operator not independently verified). Analyst 2 runs `nvidia/nemotron-3.5-lightning-30b-a3b` (NVIDIA API). The live executor model is `gpt-6-luna-classic`, so the three roles use three different model families. Evidence: `evidence/quorum-v4b.json`.

| Step | Result |
|---|---|
| Proposal | executor HCS seq 24 |
| Analyst 1 (deepseek-v4.1-flash, signer `0x9f1097AD...1019`) approve | analyst HCS seq 20 |
| Analyst 2 (nemotron, signer `0x93F4b307...1CE2`) approve | analyst HCS seq 21 |
| Only one analyst key, sent for real | reverted on chain, status 0, 58,919 gas, [0xa5f957d9...](https://hashscan.io/testnet/transaction/0xa5f957d927f8d66e0eb57e5bab112939077b1ff40c0cb3f00a730781b11167a6) |
| Both analyst signatures | success, status 1, 4,918,412 SAUCE out, effective risk 30, result seq 25, [0x4ba07d03...](https://hashscan.io/testnet/transaction/0x4ba07d03fa6f30596db9b5c9ad0d6c7b3722b476541bf138f76986189e452459) |

The live verifier page shows VERIFIED 13 of 13 for this tx (`evidence/verifier-screens/vf-quorum-b-desktop.png`). Limits as before: the demo is operator-triggered (executor risk forced to 30, fixed 0.1 WHBAR), both analysts are run by one operator with one script and read the same pool quote. Different model families make a shared model blind spot less likely; they do not make the analysts independent parties.

## Full mutation run on ReignGuardV4 (5 Dec 03:34 WITA)

Own script `scripts/mutate4-full.py` (operator flips and `require` removal) over every eligible line of `contracts/ReignGuardV4.sol`, not only the lines the quorum change touched. First attempt against the 10 quorum tests alone gave 44 of 97 killed. That was a coverage gap, so the V3 behaviour suite was ported to V4 (`test/ReignGuardV4.full.test.ts`, 29 tests; whole repo 70 tests pass). Second attempt: 93 of 97 killed, 4 survivors. Two were test gaps and got new tests (over-pull by a token that ignores allowances, and the token-service association return word); both mutants are now killed. Two survive and are argued equivalent from the code: the `replay` check (the nonce check before it already makes a repeated decision hash unreachable) and the reentrancy lock (the only callers of the locked functions are the agent and the admin, the router is neither). Final: 95 of 97 killed (97.9%), 2 survivors, both equivalent by reading the code, not formally proven. Details and the mutant text of each survivor: `evidence/mutation-v4-full.json`. Figures stay separate from the Hedera V3 87/91, the human-chain 21/21 and the scoped V4 29/29. This is an own small operator set, not Stryker.

## Human-approved swap on Hedera V4 (5 Dec 03:10 WITA)

Same action, with and without the human signature, on the V4 guard `0xddd63204B17C73451b8db8aa76a8C5fFdB047313`. The swap is 0.3 WHBAR (30,000,000 tinybar) to SAUCE, above the 0.2 WHBAR approval threshold. The operator chose the action and amount and forced executor risk 30 (labelled in the HCS log); both analyst models approved (analyst 1 `gpt-6-luna-classic`, analyst 2 `nvidia/nemotron-3.5-lightning-30b-a3b`, HCS proposal seq 21, approvals seq 17 and 18). The human approval is real: the account `0xcB8D1b14CAAa07de28A89D19efe4FFD797f3B2AE` signed `HumanApproval(decisionHash, expiry)` from a phone wallet on `docs/sign-hedera.html`; the script recovered the signature to that address before sending.

| Step | Result | Tx |
|---|---|---|
| Same action, no human signature | refused on chain, revert "human expired", status 0, 59,180 gas | [0x159e38c4...](https://hashscan.io/testnet/transaction/0x159e38c4c724626f468c8cc849a1e75f8ff9097f1fdef132c84926c5d46222f9) |
| Same action with the human signature | success, status 1, 1,734,365 gas, 14,755,552 SAUCE out, `humanApproved` true, HCS result seq 22 | [0xd081008d...](https://hashscan.io/testnet/transaction/0xd081008da216af4e3f0bfef96de1353fb4d6c3223c18d33f2dbf7091c7e4a8a2) |

Evidence: `evidence/human-v4.json`, `evidence/pending-human-v4.json`; scripts `agent2/human4.mjs`. The verifier page passes this transaction (13 of 13) but does not itself recover the human signature (stated above). Scope: operator-triggered, testnet, same admin and human key limitation as above.

## Two human signers on Hedera V5 (5 Dec 10:16 WITA)

`ReignGuardV5` (`0x970A73629e3CAEf33aE3b0F15B5ff1Cb29d30407`, deploy tx `0x69b64e7a740aa66cb46cc7819139169f853b5614998e904a4ee76ac193400f13`) is V4 plus a second human signer key: above the 0.2 WHBAR threshold BOTH signer keys must sign the same decision hash. It is a new instance; the V3 and V4 guards are unchanged. Human signer wallets: `0xcB8D1b14CAAa07de28A89D19efe4FFD797f3B2AE` (the project owner's wallet, also admin) and `0x11E8bC82fbB03936Ef7Fc610158d931626a4A1a5`. The script recovered the two signatures to those two different addresses before sending. What the chain proves is that two different keys signed. The owner states that the second key was created and operated by a second person, who signed it, and that the owner relayed the signature. That is a statement by the owner; the chain cannot show it. The second person is on the owner's team, so this is two people on one team, not parties independent of the project. The operator chose the action and amount (0.3 WHBAR to SAUCE, the same as in V4) and forced executor risk 30. Analysts: analyst 1 `gpt-6-luna-classic` (the same model family as the executor), analyst 2 `nvidia/nemotron-3.5-lightning-30b-a3b`. Both are called through API endpoints by one operator with one script, so they are not independent parties (see AI-USAGE.md). Request: HCS proposal seq 31, analyst approvals seq 31 and 32 on the analyst topic, result seq 32.

| Step | Result | Tx |
|---|---|---|
| Same action, no human approval | refused on chain, revert "human expired" (a request with no human approval counts as expired; the message does not say "missing human"), status 0, 59,797 gas | [0x4181df58...](https://hashscan.io/testnet/transaction/0x4181df58d43e4acbad173fd9ac55b1bef9e9298a1dbbe5509d3044816083e104) |
| Same action, only signer 1 signed | refused on chain, revert "human2 sig", status 0, 66,153 gas | [0x8faa9686...](https://hashscan.io/testnet/transaction/0x8faa96861e213c657e595b7e19291073d602beee4b4f96afb2f09bab8aa24465) |
| Same action, both signer keys signed | success, status 1, 1,725,286 gas, 14,746,031 SAUCE out, `humanApproved` true | [0x982e24e9...](https://hashscan.io/testnet/transaction/0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c) |

Disclosures: (1) four earlier V5 proposals (HCS executor seq 26 and 28 to 30) were never executed; they stay on the topic as orphans. Seq 26 (5 Dec 03:41 WITA, nonce 1, analyst 1 approved it as analyst seq 22 and 23, no action message and no result) was an earlier V5 attempt (the reason it was dropped is not recorded in the log); seq 28 to 30 were created while the scripts were being fixed, and seq 31 is the executed one. (2) The first attempt to send the final transaction failed locally at gas price 2.4e12 (not enough balance for gasLimit times gasPrice), no transaction was created; it was re-sent at 2.1e12 and the one-human refusal was not repeated. (2b) The executor risk score 30 in the V5 swap was set by the operator (proposal message `model: operator`), as in V4. (3) V5 had 37 hardhat tests at that time (39 now). A full V4 style mutation run of V5 has not been made; the 95 of 97 figure is for V4 only. (4) At the time of the V5 run the web verifier did not check V5 and `verify.mjs` skipped V4 and V5 swaps. Both now cover V3 to V6 (checked on 5 Dec with the V6 swaps; see the V6 sections). Evidence: `evidence/human-v5.json`, `evidence/pending-human-v5.json`, `deployment-v5.json`; scripts `agent2/human5.mjs`, `agent2/refuse5.mjs`. Same admin and human key limitation as above applies to the admin key, which is still one of the two humans.

## Second-party analyst on Hedera V6 (5 Dec 13:23 WITA)

V6 is the same `ReignGuardV5` contract code deployed as a new instance (`0xD1B36B556Af67b022230dCCf559E9f5f7a0E8Efd`, deploy tx `0x4c751789d2b2f26951fafa2036a99aabb8461662e8c6ba8f1ccfb38778c58507`; the EIP-712 domain is still "ReignGuardV5" version "5") with `analyst2` set to an address controlled by a second party: `0xB32Ca359ae2d0a32E051305BC9209ffD1b741870`. The second party ran their own analyst with their own Hedera account (`0.0.11739821`), their own code and their own model (stated by them as Claude by Anthropic; the project cannot verify the model claim), read the proposal from the public HCS record, and published their verdict to their own HCS topic `0.0.11739827`. Their EIP-712 approval was checked by the guard on chain. The mandate (`specs/mandate-v6.json`) is the V5 mandate with the new analyst2 address. The V3, V4 and V5 guards are unchanged. The operator still chose the action and amount (0.3 WHBAR to SAUCE) and forced executor risk 30; the proposal and the swap trigger stay with the project operator. Analyst 1 was `gpt-6-luna-classic`, run by the operator, so the two analysts are not interchangeable, but they are also not fully independent of the demo: the project chose what was reviewed and when. Flow: proposal seq 37 and full action seq 38 (executor topic), analyst 1 approval seq 35 (analyst topic), second-party approval seq 1 (their topic), result seq 39.

| Step | Result | Tx |
|---|---|---|
| Same action, no human approval | refused on chain, status 0, 59,875 gas | [0xf0abba02...](https://hashscan.io/testnet/transaction/0xf0abba021441c107e0ff88c0d49f8072f97df10c0c68d9f5060569c2d61ed3d0) |
| Same action, only signer 1 signed | refused on chain, revert "human2 sig", status 0, 66,243 gas | [0xd16ad0c6...](https://hashscan.io/testnet/transaction/0xd16ad0c6ae73900aabfdf294175c64b2f786c808bed4c3237706c82c94f50c20) |
| Same action, both humans signed, both analysts approved | success, status 1, 1,725,415 gas, 14,739,756 SAUCE out, `humanApproved` true | [0x9f7676a5...](https://hashscan.io/testnet/transaction/0x9f7676a5074200d32da136ccca981028fd926960d3c0fc1ab3d4079ac4a86005) |

The second party's signature was recovered to the `analyst2()` address before sending. The action deadline was epoch 1796449406, decoded from action message seq 38; the swap executed before it.

Disclosures: (1) Two earlier V6 proposals were published and superseded before execution; they stay on the topics as orphans: seq 33/34 (analyst 1 verdict seq 33), whose ~3 hour action deadline the second party's spec rejects as too long, and seq 35/36 (analyst 1 verdict seq 34), published after the deadline was supposed to be shortened: the script ignored the `DEADLINE_MIN` environment variable (the deadline was hardcoded to +10,800 s). Public anchor: both action messages (seq 34 and 36) carry a deadline about 10,792 s after publication, readable on the executor topic; no second-party verdict was ever published for either decision hash (their topic held a single message before the executed one), and the guard's nonce stayed 1 until seq 37 executed. That the second party declined these because of the deadline is their statement relayed to us; it is not published on chain. The fix is in this repo (`agent2/human6.mjs` reads `DEADLINE_MIN` and now refuses more than 30). The four V5 orphans (seq 26 and 28 to 30) are disclosed in the V5 section. (1b) In V5 and in both V6 swaps the executor risk score 30 was set by the operator (the proposal message says `"model": "operator"` and `dataA: operator`); it is not a score computed by the executor model, as in V4. (2) The same-key limitations of V5 apply, including that the admin is one of the two humans. (3) No separate mutation run was made for V6: it is the same contract code as V5 (103 of 105 mutants killed, two survivors argued equivalent, not proven). (4) The second party is independent at the key, code and model level; the demo setup (what to review, when) is still the project's. Evidence: `evidence/human-v6.json`, `evidence/pending-human-v6.json`, `deployment-v6.json`; scripts `agent2/human6.mjs`, `scripts/mk-link6.mjs`, `scripts/deploy-guard6.mjs`, `scripts/mk-mandate-v6.mjs`.

## Scheduled runs (a timer, not autonomy)

A timer on the operator's side runs `agent2/scheduled.mjs` every two hours (120 minutes, platform-chosen start times; this section first said six hours, which was the original plan, and the timer has since been changed to two hours, so that earlier wording was wrong). Each run is one unforced decision cycle (no `--force-amount`, no `--force-risk`) with the agent's testnet key. If the decision is HOLD, the analyst key reviews it with `review-hold.mjs` (code, not an LLM: own risk from on-chain quotes plus the reasoning-hash check) and logs the verdict. The log is `evidence/scheduler-log.json`. At this commit it holds two runs: one manual run of the same unforced script (4 Dec 19:13 UTC) and one run from the timer (4 Dec 23:55 UTC), 4 h 41 min apart. Both were HOLD and the review agreed with both. At that time (4 Dec) the log held one timer run, which is not a track record. No swap was executed by the scheduler. Update 5 Dec 20:30 WITA: the log now holds four runs (one manual 4 Dec 19:13 UTC, timer runs 4 Dec 23:55 UTC, 5 Dec 09:04 UTC and 5 Dec 11:05 UTC), all HOLD, all reviewed as agree; the timer is expected to stop at 6 Dec 12:00 WITA. Nothing here claims that the agent trades or rebalances on its own: every executed swap in this repo was started by the operator, and the scheduler has only ever held. Update 5 Dec 21:15 WITA (tick of 21:04, ran 13:15Z): the log now holds five runs: four HOLD and one analyst veto. The executor LLM (model name as reported by the endpoint) proposed 0.2 WHBAR (risk 55, executor seq 54, nonce 6); analyst 1 rejected it (analyst seq 43: score divergence over 15, pool risk 25 vs executor 55, and its LLM check rejected). No transaction, nothing retried or tuned. This is the third LLM-decided proposal that an analyst vetoed (first and third by analyst 1, second by analyst 2). Note: the scheduled path uses analyst 1's pool price-impact score (`riskB`); the added market score (`riskBMarket`) is used only in `human6-llm.mjs`. Update 5 Dec 23:06 WITA (tick of 23:04, ran 15:06Z): the log now holds six runs: one manual HOLD, three timer HOLDs and two timer vetoes. The executor LLM proposed 0.2 WHBAR again (risk 53, executor seq 56, nonce 6) and analyst 1 rejected it (analyst seq 44: score divergence over 15, pool risk 25 vs executor 53, and its LLM check rejected, saying the executor reasoning was truncated). No transaction, nothing retried or tuned. This is the fourth LLM-decided proposal that an analyst vetoed (first, third and fourth by analyst 1, second by analyst 2). Update 6 Dec 01:06 WITA (tick of 01:05, ran 17:06Z): the log now holds seven runs: one manual HOLD, three timer HOLDs and three timer vetoes. The executor LLM proposed 0.2 WHBAR again (risk 53, executor seq 58) and analyst 1 rejected it (analyst seq 45: score divergence over 15, pool risk 25 vs executor 53, and its LLM check rejected). No transaction, nothing retried or tuned. This is the fifth LLM-decided proposal that an analyst vetoed (first, third, fourth and fifth by analyst 1, second by analyst 2). Counts in this section change with every timer run; the log file is the source.

**Run with a second model family (5 Dec 13:42 WITA).** One unforced cycle was run with the analyst's LLM check set to `deepseek-v4.1-flash` (name as reported by the endpoint) through a third-party API endpoint, using the owner's existing balance. Outcome: HOLD. The executor's own fallback risk score diverged from the analyst's on-chain-quote score by more than 15, so the analyst's code rule rejected it ("score divergence > 15", HCS analyst topic seq 36); the LLM check itself answered approve. Nothing was swapped. The scheduler and the analyst's code rules are unchanged; only `agent2/llm.mjs` gained an optional key-file header. The endpoint's upstream operator is not independently verified.

### Executor mandate and an LLM-decided proposal that the analyst vetoed (5 Dec 15:15 WITA)
The executor's sizing prompt (`agent2/cycle.mjs`) now carries a written mandate: hold a SAUCE position of about 60% of the vault value, buy toward it in steps no larger than the autonomous cap (0.2 WHBAR), smaller as risk rises, hold if risk is at or above the limit or the position is at target. The 60% target is an operator choice. A first target of 20% made the LLM hold, correctly, because the vault already held about 49.6% SAUCE by value (0.5 WHBAR plus 24,200,304 SAUCE units, measured through the SaucerSwap quoter). The target was raised to 60% before the real run and not tuned afterwards.
- One unforced run (no `--force-amount`, no `--force-risk`), 5 Dec 07:14:56Z: the executor LLM proposed a swap (executor topic 0.0.11725231 seq 48, nonce 6). The analyst rejected it: risk 25 against the executor's 53 (divergence over 15) and its own LLM check (`gpt-6-luna-classic`, name as reported by the endpoint) rejected too (analyst topic 0.0.11725233). Executor HOLD record seq 49. Nothing was executed. No swap here counts as decided and executed by the LLM.
- Orphans: two earlier attempts the same minute wrote proposals (seq 46 and 47, nonce 6) and then failed before the analyst could log, because the analyst's fee account was almost empty. The operator sent it 1 HBAR from the agent account (EVM hash `0xb82a10ae10227bfad9f646f383593ba9c725fff6dec00825be6ddb0925b483b3`, Hedera transaction id `0.0.7314364-1796454865-341058968`, SUCCESS, 100000000 tinybar; readable at `https://testnet.mirrornode.hedera.com/api/v1/contracts/results/0xb82a10ae10227bfad9f646f383593ba9c725fff6dec00825be6ddb0925b483b3`; the payer in the id is the JSON-RPC relay's account, not ours). Those two proposals have no analyst record.
- Log: `evidence/scheduler-log.json`.

### Executor prompt now includes live short-term context (5 Dec 16:30 WITA, design change, dry run only)

`agent2/context.mjs` adds three facts to the executor LLM's prompt in `agent2/cycle.mjs`: the last 24h price change and hourly volatility of HBAR (Coinbase Exchange hourly candles, the same provider analyst 1 uses for its market read), the live SaucerSwap pool price impact for four swap sizes, and, until 5 Dec 19:42 WITA, a plain statement of how analyst 1 checks the proposal plus the sentence that a smaller size lowers pool impact. That statement was removed at 19:42 on the owner's instruction, so the prompt now carries market and pool facts only. It changes no score, no limit and no analyst or guard rule, so it does not change the 15-point divergence check. Set `NO_CONTEXT=1` to run without it. Tested with `cycle.mjs --dry` only (nothing sent, no swap): with the context the executor LLM chose HOLD on a falling market (24h change -7.4%, hourly volatility 0.0214 against 0.0161 the day before). Correction (5 Dec 19:42 WITA): this context is also used by the scheduled live ticks, because `scheduled.mjs` calls `cycle.mjs` unforced and `cycle.mjs` includes it unless `NO_CONTEXT` is set. The scheduler files were copied on each tick, so the 5 Dec 19:04 tick (HOLD, risk 53) used it with the removed statement; earlier ticks on 5 Dec may have too (the log does not record which). All of them were HOLD. No swap was ever decided by a prompt that contained the removed statement.

### How the two analysts score risk, and why an unforced swap is hard to approve (5 Dec 15:38 WITA)
- Executor risk (`agent2/risk.mjs`, code, no LLM): volatility, volume and momentum of the HBAR market from a public price feed. 5 Dec 07:14 UTC it was 53.
- Analyst 1 risk (`agent2/analyst.mjs` `riskB`, code): 25 plus 1200 times the pool price impact of the swap. The test pool is thin but a 0.05 to 0.3 WHBAR swap has about zero impact, so this score sits near 25. It does not look at market volatility.
- Analyst 2 risk (second party): per that party, not computed by code. It is a number the analyst model passes in as an argument, 30 in every assessment so far (their topic seq 1, 2 and 3), and the model saw the executor's score before choosing it, so it is not independent of the executor score. The guard only checks that the executor and each analyst score differ by at most 15 and that the maximum is below 70.
- Consequence: when the executor's market risk is above about 40, a swap sized by the executor LLM fails analyst 1's divergence check. That is what happened to the proposal of 5 Dec 07:14 UTC (analyst topic seq 39) and a dry run at 15:38 WITA (executor risk 53, analyst 1 risk 25, divergence 28, nothing sent). We did not change either formula to get a swap through. The earlier operator-labelled V6 swaps used a forced executor risk of 30, which is why they passed.
- `agent2/human6-llm.mjs` is the V6 flow in which the executor LLM chooses the amount and the market risk is computed, not forced. It sends nothing when the LLM holds or an analyst vetoes.

### Design change after the veto: analyst 1 now also scores market volatility (5 Dec 15:40 WITA)
- Reason: the proposal of 5 Dec 07:14 UTC was vetoed because analyst 1's score (pool price impact only, about 25) differed from the executor's market score (53) by more than 15. That first veto stays on record (analyst topic seq 39).
- Change (after that veto, not before it): `riskBMarket` in `agent2/analyst.mjs`. Analyst 1's risk is the larger of the old pool price-impact score and a market score from a second provider, Coinbase Exchange public daily candles (no key). The market score is `50 + 25 x (7-day volatility / 30-day volatility - 1)`, clamped to 0..100: volatility only, no momentum, no volume. The formula was committed at 15:40:27 WITA (commit message states 07:40:23Z) before its first dry run. Before that, I had run one dry run of an earlier draft that reused the executor's formula on the Coinbase data (it gave 55); I then replaced it with the simpler formula, so I saw that number before fixing the final formula, which is a reason to treat the simple formula as chosen with that knowledge.
- Independence: the provider is different (Coinbase, not CoinGecko), the market measured is the same (HBAR/USD), so the inputs are correlated. The analyst still fails closed (no signature if the provider is unreachable) and can still reject on risk 70 or more, divergence over 15, or its LLM check.
- Unchanged: the executor, the guard limit of 15, analyst 2 (the second party keeps its own calculation), all older runs and scripts (`human4.mjs` to `human6.mjs` and the V3 scheduled analyst still use the old `riskB`; only `agent2/human6-llm.mjs` uses the new score).
- Dry run at 15:40 WITA (nothing sent): executor LLM chose 0.05 WHBAR, executor risk 53, analyst 1 pool 25, market 56, score 56, divergence 3.
- One live attempt only. If an analyst vetoes it, we stop and claim nothing.
- **Result of the live attempt (5 Dec 07:42 UTC): vetoed by the second party's analyst 2. No swap was executed.** The executor LLM proposed 0.05 WHBAR (executor risk 53). Analyst 1 approved (analyst topic 0.0.11725233 seq 40; its score is the larger of pool impact and the Coinbase market score). Analyst 2, run by a second party with its own code and key, rejected on its risk-gap check: its risk 30 against executor 53, gap 23, limit 15 (their topic 0.0.11739827 seq 3). Proposal and action are executor topic 0.0.11725231 seq 50 and 51, decisionHash 0x190f858f88299fe394d0f39b94c42cb30b37c328df109d2714714ee811fec07f. This is the second veto in a row on an LLM-decided swap. The guard worked as designed: without both approvals it cannot execute.
- Why they differ (our reading, not confirmed by the second party): analyst 2's score does not use the vault's portfolio allocation (SAUCE about 54% of a 60% target), which the executor's mandate uses. We did not change any threshold, the executor, or analyst 2 to get a pass, and we made no further attempts. Ending as recorded: after analyst 2's reject the executor wrote no hold record (executor topic ends at seq 51: proposal and action, no hold and no result), and nothing was executed. We did not add a record afterwards. Seq 50 and 51 stay on the topic as an unexecuted proposal.
- What this means for claims: there is no swap decided by the LLM and executed through both analysts. The executed swaps in this repo were operator-triggered and labelled as such.

### V6, second swap: analyst 1 on a different model family (5 Dec 13:58 WITA)

Same V6 guard (`0xD1B36B556Af67b022230dCCf559E9f5f7a0E8Efd`), nonce 2, same operator-chosen amount (0.3 WHBAR) and forced executor risk 30, labelled as before. Analyst 1's LLM check ran on `deepseek-v4.1-flash` (name as reported by the endpoint, through a third-party API endpoint; its upstream operator is not verified). Analyst 2 is the same second party as in the first V6 swap (HCS topic `0.0.11739827`, seq 2). Two human signatures were made in a wallet (signer 1 and signer 2 recover correctly).

- Executed: tx `0x255167c7f01bed8aeca75b1e6100d6a411614d7ee3fc93b1fedd9018b74c82b2`, status 1, amountOut 14732405. decisionHash `0x6f3b3aef01b20d8fdbc5f6db24b52f171580057851bafd7bce94ba6edd13dda2`. Executor topic seq 42 (proposal), 43 (action), 44 (result); analyst 1 seq 37. `node agent2/verify.mjs 0x255167c7f01bed8aeca75b1e6100d6a411614d7ee3fc93b1fedd9018b74c82b2` prints VERIFIED.
- Refusals for this action: no human, tx `0x44793f6e11cf30a9a2c21f7115a38ec389e4f21b6dea9944ab1a4d89d74a7514`; one human, tx `0x7a7635d7773ae7ebb4d889e156706c8948a106789857701a6be459aff8185c09` (revert "human2 sig"). Two more one-human refusals exist on chain (`0xdfa89fc1ab001ff410b33722135ace13c52315164ac40bd6c5668c7b92dac751`, `0x8b7f48807d53c52b37c08222b359c56f9efc062de83a2a051f95aa57a285132d`) because the operator command was run twice by mistake. All three reverted with "human2 sig" before any swap code ran. No funds moved.
- What went wrong, in order: (1) The humans signed before we checked the guard's token balance. The guard held 20,000,000 WHBAR units, the swap needs 30,000,000, so the first execute estimate reverted inside the swap. The operator wrapped 0.11 HBAR (tx `0xa8ac80fe518b4ffaa2d3a76e07b40477e08d9ae5474dbd6b184b1e24e14d527d`) and sent 10,500,000 WHBAR units to the guard (tx `0x1adef5e90da8989fcca0d977fd09fe38c625aca596920032d43cc869a82508d5`). The contract was not changed. (2) The execute was then refused by the RPC because the agent wallet's HBAR was too low for the gas limit; the owner sent testnet HBAR and it went through. The signatures stayed valid (expiry 14:11:57, deadline 14:13:57).
- Pre-flight, added after this: `agent2/human6.mjs propose` now stops before publishing if the guard's token balance is below the amount, the daily limit would be exceeded, or the agent holds under 6 HBAR; it also compares RPC time with mirror-node time and refuses deadlines over 30 minutes. As a process rule from now on, a dry `estimateGas` of `execute` is run before any sign link goes out (not enforced by code).
- Analyst 1's model, stated per run: V4 run B (5 Dec 03:23) used `deepseek-v4.1-flash`; the V5 swap and the first V6 swap used `gpt-6-luna-classic` (the same model name the executor reports; analyst topic seq 31 and 35); this second V6 swap used `deepseek-v4.1-flash` (seq 37). Analyst 1 and the executor remain one operator.
- Evidence: `evidence/human-v6-swap2.json` and `evidence/pending-human-v6-swap2.json`. The first V6 swap's files are unchanged.

## Known weaknesses and trust assumptions (found by an outside review on 5 Dec; checked against the code)

- **One key can drain the guard after a delay.** `admin` and `humanSigner` are the same address in the mandate (`specs/mandate-v2.json`, `specs/mandate-v4.json`, and V5/V6 in `specs/mandate-v5.json`, `specs/mandate-v6.json`; read on chain for V5 and V6). Pause does not block this path (see limitation 1). In the project's favour: `execute` requires `msg.sender == agent`, so a third party cannot submit a signed bundle. Admin can schedule a rescue (to itself) or an allowlist addition, executed after `minDelaySeconds` = 600 (10 minutes), on Hedera V3 and V4 (`scheduleChange` kind 4) and on Tachi. The only stop is the guardian, a separate key, which must notice and cancel within the delay. So "do not trust the agent" holds, but the admin key is fully trusted, and the human-approval key and the admin key are not separated. For a demo this is accepted; for real money the keys should be split and the delay should be hours or days. The guardian is a separate address in the mandate; no monitoring is running for it.
- **The human signs an opaque hash.** The signed structure holds `decisionHash` and `expiry` only. A wallet shows bytes32. The sign page decodes the action request the operator supplies and shows the fields and a MATCH marker, but it shows no independent source (no analyst verdict, no HCS link, no pool quote). In practice the human approves what the operator chose. Putting the action fields into the signed structure is not done because the Tachi contracts stay untouched.
- **The Sepolia chainId for a Tachi guard.** Prevents cross-guard replay (see the human-chain section), but a wallet shows "Sepolia" for a decision on another chain, which is confusing and could be imitated by a phisher. A same-address contract on Sepolia would also make an old signature meaningful there. Not mitigated on chain.
- **Quorum is two keys and one operator.** Both analysts run on one machine with one script and read the same pool quote, so `riskB` is 25 in every analyst message. One compromised machine yields all keys, and one manipulated quote misleads both analysts. See "What is independent".
- **Verifier scope.** `docs/verify.html` recovers the analyst signatures, checks the HCS hash chains and the reasoning hash. For V4, V5 and V6 swaps it also recovers the human signatures (keys, not people). It reads the analyst and human signer addresses at the transaction's own block (it falls back to the latest block and says so if the node cannot serve it). It does not re-check on-chain limits and does not check that the proposal came before the execution. VERIFIED means signatures and trace are consistent, not full mandate compliance. The reasoning binding is optional in practice (the contract cannot read HCS), and the HCS `result` message is written by the executor.
- **Supply chain of the static pages.** The pages load `ethers@6.13.4` from a CDN. The copies served from the `regent-sign` Pages site (verifier, Tachi sign page, Hedera V4, V5 and V6 sign pages) pin that script with an SRI hash, so a changed file fails to load; the copies in `docs/` match them. The Tachi page is `docs/sign.html` (served as `index.html`); `docs/sign-tachi.html` is now a copy of it. Tachi page before 5 Dec evening had no SRI. SRI does not make the CDN trustworthy for a first visit from an unpinned page; the verifier cannot detect a compromised browser.
- **Analyst signs when its LLM is down.** In the trace-bound swap the analyst LLM returned 404 and approval rested on its own pool-quote checks; the log says `llm-unavailable`. The analyst prompt was rewritten once for the quorum demo. Both are disclosed above.
- **Not tested:** the human-approval path on the original Hedera V3 guard on chain (it ran on Tachi and on Hedera V4), attacks from callers other than the agent key on chain, admin and guardian actions on chain, malleability beyond the hardhat tests.

### Further review notes (5 Dec evening, outside reviewer, each checked against the code by us)
- Sign pages did not limit the lifetime of an approval or the swap deadline: out-of-range values showed as "invalid date" or a far year and did not block the sign button (date display reproduced; button state read from the code). Fixed on 5 Dec ~21:10 WITA (commit 4acabde in the separate Pages repository, not in this one): the three sign pages now refuse a deadline or expiry that is not a plain number of seconds or is more than 24 h ahead. A past date is still shown, not blocked. Also in that commit: a frame-bust script on every page and a script-src limited to the pinned ethers file (headers cannot be set on GitHub Pages, so this is a page-level measure).
- MCP server: string values are cleaned, object keys are only cut to 60 characters. The 4096-byte size check reads the content-length header only. There was no timeout on upstream calls. Fixed on 5 Dec ~21:12 WITA (pages.dev redeploy of `mcp/server.mjs`): keys now go through the same cleaning as values, the size limit is checked on the body read (not only the header), and upstream calls time out after 8 s. Tested locally and live (6000-byte body without a useful header: 413; tools list and guard state still answer).
- `computeRisk` returns NaN if one price is null, NaN or 0, and NaN is not caught by the risk limit. The run then stops at `BigInt(score)` before proposing, so it fails closed by accident and writes nothing to HCS. Fixed on 5 Dec ~21:20 WITA right after the 21:15 tick (`agent2/risk.mjs`): a price that is missing, not finite or not positive, or a bad volume, now throws, and the cycle already turns that into a logged HOLD (`data-unavailable`). Thresholds and the score formula are unchanged. Tested locally with null, NaN, 0, -1 and Infinity prices and a NaN volume, and with a dry cycle on live data.
- Analyst 1 signed the proposal's decision hash as given, without recomputing it and without checking router, token pair or fee. Fixed on 5 Dec ~21:20 WITA (`agent2/analyst.mjs`, used by `cycle.mjs` and `human.mjs`): it now asks the guard for the decision hash of the action and rejects on a mismatch, and rejects any router, token pair or fee other than the expected ones (the existing allowlist values). No threshold or LLM change. Tested with a matching proposal (no new reason), a changed amount, a wrong router, reversed tokens and fee 500 (each rejected with its own reason). The guard allowlist limits this, and on V6 analyst 2 is a second party. The LLM check can only add a rejection; if the LLM endpoint fails the deterministic checks decide.
- Guard code notes (cannot change, deployed): the constructor does not require a nonzero `minDelay` or `riskThreshold`, or `admin` different from `agent` (deployed values are fine); the rescue path does not check the return value of the token `transfer` and is admin-only after the delay; `_swap` reverts if a hostile token raises the guard's balance during the call (denial of that one action only).
- Tachi `ApprovalsT` does not know the agent address, so nothing on chain stops the agent, analyst and human from being one key; the roles on the deployed instance are in `specs/mandate-v2.json`.
- The static pages cannot send real security headers (GitHub Pages sets none, the CSP is a meta tag). The frame-bust script and the narrower script-src are the page-level substitute.
- `tachi/evidence/mutation-v2.json` is a generated artifact; its note field says the run used 17 tests. The v2 suite has 20 tests now and no re-run of that mutation file is recorded, so treat 97 of 98 as the result for the suite as it was then. The file itself is unchanged.

## Remaining gaps (stated plainly)

- No autonomous rebalancing is shown on either chain. Every swap, on Hedera and on Tachi, was started by a script or an operator.
- The valid human-approval path (above the threshold) has run on chain on Tachi (tx `75382b8d...`), on Hedera V4 (tx `0xd081008da216af4e3f0bfef96de1353fb4d6c3223c18d33f2dbf7091c7e4a8a2`) with two signer keys on Hedera V5 (tx `0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c`), and with two signer keys plus a second-party analyst on Hedera V6 (tx `0x9f7676a5074200d32da136ccca981028fd926960d3c0fc1ab3d4079ac4a86005`): real wallet signatures on actions the operator chose. On the original Hedera V3 guard it is covered by hardhat tests only. The human key is not held by the agent.
- Admin and guardian actions (pause, timelocked allowlist changes, rescue) are tested in hardhat only. They were not run on Tachi because those keys are not funded Tachi accounts.
- The cross-chain parity check covers mandate hash, limits and roles, not code equality, and the three Tachi guard instances plus the first variant all use demo assets.
- The parity script (`scripts/verify-parity.mjs`) and the CLI (`verify.mjs`, `verify-quorum.mjs`) cover V3, V4, V5 and V6 (parity re-run with V6 on 5 Dec ~13:30 WITA; CLI checks the V6 swap record end to end). The V5 mutation run has 2 surviving mutants, argued equivalent, not proven (see below). The dashboard is a static page built from the evidence files and is not hosted.
- Tachi guards have one `humanSigner`, not 2-of-3, and no Hedera token association or fee allowlist. They are variants, not full Regent.
- Tokens, venue and the AMM on Tachi are demos with no real liquidity. No audit. Signet and testnet only. Analyst and executor keys share one owner.
- Over-pull check (Fail 15) is tested only with a deliberately greedy mock token. One mutant in the unreachable second lock check of `rescue` survives (mutation 91/92 for the four guard contracts, 97/98 with the demo AMM; the first variant is 73/75).
- One Tachi attack (minOut too high on the first v2 guard) was stopped by the demo venue's own check, not the guard. Guard Fail 14 on chain is shown in the demo AMM section.
- ENS wording fix, 5 Dec 12:20 WITA (Sepolia, `ens/update-wording.mjs`): three text records said "independent analyst"; they now say "separate analyst key (same operator)" (description tx `0x2435a418a7985fb4b3740c2ddfc1572d70c6ad1a474442bb169596ac152ea7c4`, agent-context tx `0x2daba693017f0e023123f405685bccc23909e72ff08fbf42d8db094c48c41ab2`, `analyst.` role tx `0xba4f178b7ea00d891ee58a83edc8a5890d2da979ee74611a9812d344080ff0b0`). Older evidence dumps and earlier ENS history still contain the old wording.
- ENS records for the Tachi contracts exist (6 records on `reign-regent.eth`, Sepolia, see the ENS section). They are text records, not proof of the contracts' behavior.

## Run

```
npm install && npx hardhat test
node agent2/cycle.mjs --dry          # decide without sending
node agent2/verify.mjs               # re-check from public data
python3 scripts/mutate.py 0 30       # mutation slice (keep slices short)
```
`node scripts/mk-dashboard.mjs` builds `docs/dashboard.html`, a static page from `evidence/*.json` (verifier, swaps labelled as operator-forced, attacks, mutation). Not hosted; the repo is private.

`docs/sign.html` decodes an action, recomputes its decision hash, and signs the human approval in a wallet. Keys are never in the repo.

## Mutation run on ReignGuardV5 (5 Dec 12:42 WITA)

Own tool `scripts/mutate5.py` (operator flips and `require` removal, same method as the V4 run) over every eligible line of `contracts/ReignGuardV5.sol` against `test/ReignGuardV5.test.ts`. 105 valid mutants. First pass: 100 killed, 5 survived. The survivors showed two real test gaps (the constructor checks on analyst 2, and the effective risk being the higher of the two analyst risks); two new tests closed them, which killed 3 of the 5. Final: 103 of 105 killed, 98.1 percent (`evidence/mutation-v5.json`). Two survivors remain: the `nonReentrant` modifier (reentry is also stopped by the nonce advancing before the router call, but no test isolates the modifier) and the `used[dh]` replay check (unreachable because the nonce check comes first). Both are argued equivalent, not proven. Our own tool, not Stryker; a score is not an audit.

### Logging note (5 Dec 21:15 WITA run)
In `evidence/scheduler-log.json` the run at 13:15Z has `riskA: null`. That was a logging gap: the return value of the analyst-rejected path did not carry `riskA` into the log line. The proposal itself on the executor HCS topic (seq 54) carries `riskA: 55`. The log record was left as written. The fix adds only that field to the return value (`agent2/cycle.mjs`); no decision logic changed.

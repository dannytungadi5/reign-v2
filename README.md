# Regent (Reign v2): an AI DeFi agent that does not get to trust itself

Principle: do not trust the agent, re-check it.

Regent is a swap agent on Hedera testnet. A Solidity guard holds the funds. The agent can only move money when a second, independent analyst agent has signed the exact action and a verifier can re-check the result from public data. Above a size threshold, a human must sign too. Testnet only. No audit.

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
- `evidence/verify.json`: verifier result VERIFIED on the executor/analyst records.
- Mutation testing (`scripts/mutate.py`, own tool, `evidence/mutation.json`): 87 of 91 mutants killed, 95.6 percent, one full run on 4 Dec with 29 hardhat tests (run in slices, results merged). The 4 survivors are listed in the file and we judge them equivalent or unreachable. Survivors are listed, including mutants we judge equivalent (the replay check is shadowed by the nonce check, the overspend check cannot trigger because allowance equals amountIn). The pause and cancelChange auth gaps are closed by tests.
- ENS (Sepolia ENSv2): `reign-regent.eth` with an own resolver, subnames `executor.` and `analyst.`. Each agent writes only its own record. The executor wrote `reign.status` and was refused when writing `reign.guard`. Records are read back through the UniversalResolver (`ens/check.mjs`).
- ERC-8004 identity: agentId 11606 on `0x8004A818BFB912233c491871b3d84c89A494BD9e` (Sepolia).

## How honest is the autonomy? Read this

- The agent is not shown to rebalance autonomously on a schedule. Of the swaps above, nonce 2 and nonce 4 were forced by the operator with a fixed amount (`--force-amount`). On the natural dry run the LLM chose HOLD. What the on-chain evidence proves is the control path: every executed swap needed a valid independent analyst signature, and every attack was refused.
- Risk score forced for a test is marked in the log as forced.
- The analyst can only reject, never propose. Its LLM (a different model family from the executor's) is free tier and rate limited. Fallbacks are logged.
- The human-approval path above the threshold is covered by unit tests. Its first on-chain run waits for the human signer.

## Limits we state plainly

- No audit. Testnet only.
- Analyst and executor are two keys with one owner. Independence is key and model separation, not separate organisations.
- Venue is a SaucerSwap-style testnet router and pool with thin liquidity. Only the WHBAR to SAUCE direction is allowed.
- ENS mainnet was skipped. Everything ENS is on Sepolia.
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

Still not Regent: single `humanSigner` (no 2-of-3), no Hedera HTS association, no fee allowlist, `Fail(code)` errors, demo tokens and a demo venue, no real liquidity. The human-approval path above the threshold is covered by hardhat tests only; it was not run on Tachi because the human key is not held by the agent.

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

Tests: `cd tachi && VIAIR=1 npx hardhat test` runs 29 tests (10 for the first variant, 19 for v2 and the demo AMM: all Fail codes, reentrancy through a hostile venue, window edge, rescue, role checks). Mutation of the v2 contracts (`tachi/evidence/mutation-v2.json`): 91 of 92 mutants killed in the four guard contracts (97 of 98 with the demo AMM, see below). The one survivor is a second reentrancy check inside `rescue`, which is unreachable in practice (only the registry can call it, and only an admin transaction can trigger that); we keep it as defence in depth and say it is untested. Scripts: `tachi/scripts/deploy-tachi2.mjs`, `live-tachi2.mjs`, `sim-tachi2.mjs`.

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

Tests: 29 green in total (`cd tachi && VIAIR=1 npx hardhat test`; 10 first variant, 19 v2 and AMM). Mutation of all v2 contracts including `DemoAmmT`: 97 of 98 mutants killed (`tachi/evidence/mutation-v2.json`); the only survivor is the unreachable lock check in `rescue`.

## Remaining gaps (stated plainly)

- No autonomous rebalancing is shown on either chain. Every swap, on Hedera and on Tachi, was started by a script or an operator.
- The valid human-approval path (above the threshold) has run only in hardhat tests. On chain we only show that it is required and refused when missing. The human key is not held by the agent.
- Admin and guardian actions (pause, timelocked allowlist changes, rescue) are tested in hardhat only. They were not run on Tachi because those keys are not funded Tachi accounts.
- Tachi guards have one `humanSigner`, not 2-of-3, and no Hedera token association or fee allowlist. They are variants, not full Regent.
- Tokens, venue and the AMM on Tachi are demos with no real liquidity. No audit. Signet and testnet only. Analyst and executor keys share one owner.
- Over-pull check (Fail 15) is tested only with a deliberately greedy mock token. One mutant in the unreachable second lock check of `rescue` survives (mutation 91/92 for the four guard contracts, 97/98 with the demo AMM; the first variant is 73/75).
- One Tachi attack (minOut too high on the first v2 guard) was stopped by the demo venue's own check, not the guard. Guard Fail 14 on chain is shown in the demo AMM section.
- The ENS records do not mention the Tachi contracts.

## Run

```
npm install && npx hardhat test
node agent2/cycle.mjs --dry          # decide without sending
node agent2/verify.mjs               # re-check from public data
python3 scripts/mutate.py 0 30       # mutation slice (keep slices short)
```
`node scripts/mk-dashboard.mjs` builds `docs/dashboard.html`, a static page from `evidence/*.json` (verifier, swaps labelled as operator-forced, attacks, mutation). Not hosted; the repo is private.

`docs/sign.html` decodes an action, recomputes its decision hash, and signs the human approval in a wallet. Keys are never in the repo.

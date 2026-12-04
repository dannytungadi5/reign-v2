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

## Regent-Tachi: a variant, not full Regent

`tachi/` holds a cut-down guard that fits Tachi's 1,000,000 gas limit per call. It keeps the guard core and drops the rest. It is deployed on Tachi signet from the agent v2 account (x-only key `773b8e53...f09f`, EVM `0x2e563894754afead65febe2d970e4f4e72552826`).

Kept: single agent role, allowlisted router and tokens, max per action, max per day, risk threshold, max score divergence, slippage floor (Fail 14), analyst EIP-712 signature with expiry, human EIP-712 signature above a threshold, per-call nonce (also blocks replay), timelock on allowlist additions, immediate removals and pause for admin or guardian, an event with the audit fields. ecrecover works on Tachi (probe in `tachi/scripts/probe-ecrecover.mjs`).

Dropped or changed, so do not read it as Regent: no Hedera HTS association, no fee allowlist, no rescue function, no reentrancy lock. Errors are one `Fail(code)` instead of named errors. The daily limit is a fixed 24 hour window, which can allow up to 2 times the daily maximum across a window edge (Regent uses a 25-bucket window). The venue is `TachiVenue`, a demo contract that mints a demo token at a constant rate. It is not a DEX and there is no real liquidity. Tokens are demo `MockToken`s that anyone can mint.

On Tachi (signet, measured):

| Contract | Address | Deploy tx | Gas used |
|---|---|---|---|
| RGT-A token | `0x41a2df739362a4f4c395b54c4c219a5b7adc0d48` | `c1ab3c63e72a7e0ac8cb292da6b13f8020bfa5adf996f5031b08485b5073d225` | 340,830 |
| RGT-B token | `0xfcd833115c5450b1318e3a48e74103283c3c1f02` | `0a7c52b9f0dc50d5384a5fcb1d5aadcf9d155320541114e1c9deeb53a0e2e70b` | 340,830 |
| TachiVenue | `0xa070b44fba4e0c4d9298f666d41b9f41813847ac` | `3a50eb80364b21e9004327b32ba2a7a4367d0931bf67b47b3c6903b5121c821b` | 239,787 |
| TachiRegistry | `0x443f43572e00fb34b2dac85af4364e58cfc31858` | `0d70e4e055b0b4e1ed19df72759e3019106b9ffa73ba3f15b0dee9d40311c417` | 659,655 |
| ReignGuardT | `0x37748582554764b58dc5b3b9583e54433c4fd2b1` | `a74dd05085b7ea00c927eb840033cadfebbdc9c54f7e12cd42d98fcb3395d705` | 973,201 |

The guard uses 973,201 of the 1,000,000 gas cap, a margin of about 2.7 percent.

Live use so far: one demo-token mint to the guard (`40a90efd80767590ae446ca73123dfc82ad8c3c6d309f23162446ec28b42cef4`) and one guarded swap of 1,000 units with a valid analyst signature (`2274d3180d32be4ad0d0ca8a874c289f3f8b3b9bbc7ec5a66b24c8b462a6b6e3`, gas 170,520), signed by the agent key and by the analyst key. That is one successful call, nothing more. The refusal cases and the human-approval path were run only in the hardhat tests (10 tests, `cd tachi && VIAIR=1 npx hardhat test`), not on Tachi. Nothing here shows autonomous rebalancing: the swap was started by a script.

Mutation testing of the variant (`tachi/evidence/mutation.json`): 73 of 75 mutants killed, 97.3 percent, full run on 5 Dec. Both survivors are the over-pull check `Fail(15)`, which a standard ERC20 with an exact allowance cannot trigger, so we keep it as defence in depth and say it is untested. Deploy and live-call scripts: `tachi/scripts/deploy-tachi.mjs`, `tachi/scripts/live-tachi.mjs`.

## Run

```
npm install && npx hardhat test
node agent2/cycle.mjs --dry          # decide without sending
node agent2/verify.mjs               # re-check from public data
python3 scripts/mutate.py 0 30       # mutation slice (keep slices short)
```
`node scripts/mk-dashboard.mjs` builds `docs/dashboard.html`, a static page from `evidence/*.json` (verifier, swaps labelled as operator-forced, attacks, mutation). Not hosted; the repo is private.

`docs/sign.html` decodes an action, recomputes its decision hash, and signs the human approval in a wallet. Keys are never in the repo.

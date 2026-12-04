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
- Tachi: Regent is not deployed on Tachi, and nothing here claims it. The Tachi story belongs to v1 (the Reign PolicyGuard on Tachi Signet, in the v1 repo). Two reasons, both checked: `ReignGuardV3` needs 2,248,499 gas to deploy (measured in hardhat) while the Tachi SDK caps one EVM call at 1,000,000 gas (`MAX_GAS_PER_EVM_CALL`); and it calls the Hedera token-association precompile (0x167) and a SaucerSwap router, which do not exist on Tachi. A Tachi variant would be a different contract. We stopped there because of the time left.
- Hedera gas is about 1.8 HBAR per 1M gas; a guarded swap costs about 3.2 HBAR.

## Run

```
npm install && npx hardhat test
node agent2/cycle.mjs --dry          # decide without sending
node agent2/verify.mjs               # re-check from public data
python3 scripts/mutate.py 0 30       # mutation slice (keep slices short)
```
`node scripts/mk-dashboard.mjs` builds `docs/dashboard.html`, a static page from `evidence/*.json` (verifier, swaps labelled as operator-forced, attacks, mutation). Not hosted; the repo is private.

`docs/sign.html` decodes an action, recomputes its decision hash, and signs the human approval in a wallet. Keys are never in the repo.

# How this was specified and built

Spec-first, in this order. Every artifact below is in this repository.

1. **Mandate as the spec.** `specs/mandate-v2.json` to `specs/mandate-v6.json` define limits (per action, per day, human approval threshold, risk threshold, score divergence, minimum delay), roles, venue and logs. Each guard version is deployed against one mandate file; the mandate hash is anchored in `deployment-*.json` and in the ENS records.
2. **Written spec for a second party.** `docs/spec-analyst2-second-party.md` is the spec handed to the party that runs analyst 2 (own key, own code, own model, own HCS topic). It contains only public values.
3. **Tests before claims.** `test/` holds the contract tests. Mutation runs are described in the README (V3, human-chain, V4, V5); scripts are in `scripts/` (`mutate*.py`, `mut-one.py`).
4. **Parity and verifier.** `scripts/verify-parity.mjs` checks the same mandate across the Hedera and Tachi guards. `docs/verify.html` re-checks swaps from public records.
5. **Evidence.** `evidence/` keeps the raw run records, including failures, retries and orphan proposals (see the README sections on each run).

AI use is attributed in `AI-USAGE.md`. Planning notes that held personal data or names are not part of this repository; nothing in the steps above depends on them.

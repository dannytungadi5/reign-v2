# AI usage

## Who wrote this
The code, tests, scripts and documents in this repo were written by an AI assistant working for the owner of the project. The owner sets the goals and approves every public step (publishing, submitting). No claim is made that a human line-reviewed every file; the tests, the on-chain records and the verifier are what back the claims.

## Models inside the running system (all testnet)
Model names below are what the endpoint reported in the logged records. "Reported" matters: the scripts send an alias (`openai`, `openai-fast`) to a public aggregator endpoint (`text.pollinations.ai`) and the endpoint answers with a model name. We did not verify what runs behind it.

| Role | Model (as reported) | How it is reached |
|---|---|---|
| Executor (HOLD or a swap size) | `gpt-6-luna-classic` | alias `openai` via the aggregator endpoint, one operator |
| Analyst 1 in V4 and V5 demos | `gpt-6-luna-classic` (same model family as the executor) | alias `openai-fast`, same endpoint |
| Analyst 2 in V4 and V5 demos | `nvidia/nemotron-3.5-lightning-30b-a3b` | NVIDIA API endpoint, operator key |
| Analyst 1 in V4 run B | `deepseek-v4.1-flash` | through the Kelontong reseller; the upstream provider is not verified |
| Advisory code review (not part of the system) | `glm-5.3-flash` | through a reseller; see `evidence/crosscheck-glm.json` |

All of these are called by one operator, from one machine, with one script, and they read the same pool quote. They are separate keys and separate models, not independent parties. Analyst 1 and the executor share a model family in V5.

Scheduled HOLD reviews use no model: they are code (own risk from on-chain quotes plus a reasoning-hash check).

## What the AI does and does not do
- The executor model reads the risk score and returns HOLD or a swap size with reasoning. The reasoning hash is bound into the signed action.
- The analyst models can only approve or reject. If the checks pass, the analyst key signs an EIP-712 approval.
- The guard contract, not a model, enforces limits. Above the approval threshold humans must sign (two signer keys in V5; the owner states the second key was made and used by a second person and the signature was relayed, which the chain cannot show; same team, not independent of the project).
- Several demo swaps used operator-chosen amounts and a forced executor risk score; the evidence files label them. Nothing shows the agent trading or rebalancing by itself.
- Prompts were changed during the project (the analyst prompt was rewritten for the quorum demo). When an LLM was unavailable the log says so (`llm-unavailable`).

## Secrets
No keys or tokens are in this repo. Testnet only, no real funds.

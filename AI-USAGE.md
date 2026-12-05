# AI usage

## Who wrote this
The code, tests, scripts and documents in this repo were written by an AI assistant working for the owner the owner. the owner sets the goals and approves every public step (publishing, submitting). No claim is made that a human line-reviewed every file; the tests, the on-chain records and the verifier are what back the claims.

## Models inside the running system (all testnet)
| Role | Model | How it is reached |
|---|---|---|
| Executor (proposes HOLD or a swap) | `gpt-6-luna-classic` | API endpoint, one operator key |
| Analyst 1 in the V5 demo | `gpt-6-luna-classic` (same model family as the executor) | same endpoint |
| Analyst 2 in the V4 and V5 demos | `nvidia/nemotron-3.5-lightning-30b-a3b` | NVIDIA API endpoint, operator key |
| Analyst 1 in V4 run B | `deepseek-v4.1-flash` | through the Kelontong reseller; the upstream provider is not verified |
| Hold reviews by the scheduler | the analyst model, see `evidence/scheduler-log.json` | as above |

All of these are called by one operator, from one machine, with one script, and they read the same pool quote. They are separate keys and separate models, not independent parties. Analyst 1 and the executor share a model family in V5.

## What the AI does and does not do
- The executor model reads market data and the gate output and returns HOLD or a swap with a risk score and reasoning. The reasoning hash is bound into the signed action.
- The analyst models can only approve or reject; they sign an EIP-712 approval with their own key if they approve.
- The guard contract, not a model, enforces limits. Above the approval threshold, humans must sign (two humans in V5).
- Several demo swaps used operator-chosen amounts and a forced executor risk score; those are labelled in the evidence files. Nothing shows the agent trading or rebalancing by itself.
- Prompts were changed during the project (the analyst prompt was rewritten for the quorum demo). When an LLM was unavailable the log says so (`llm-unavailable`).

## Secrets
No keys or tokens are in this repo. Testnet only, no real funds.

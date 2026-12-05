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
| Analyst 2 in the V6 demo | stated as Claude (Anthropic) by the second party; we did not verify the model | the second party's own endpoint, key, code and HCS topic |

Except for the V6 analyst 2, all of these are called by one operator, from one machine, with one script, and they read the same pool quote. They are separate keys and separate models, not independent parties. Analyst 1 and the executor share a model family in V5. The V6 analyst 2 is run by a second party with their own key, code and model; the project operator still creates the proposal and triggers the swap.

Scheduled HOLD reviews use no model: they are code (own risk from on-chain quotes plus a reasoning-hash check).

## What the AI does and does not do
- The executor model reads the risk score and returns HOLD or a swap size with reasoning. The reasoning hash is bound into the signed action.
- The analyst models can only approve or reject. If the checks pass, the analyst key signs an EIP-712 approval.
- The guard contract, not a model, enforces limits. Above the approval threshold humans must sign (two signer keys in V5; the owner states the second key was made and used by a second person and the signature was relayed, which the chain cannot show; same team, not independent of the project).
- Several demo swaps used operator-chosen amounts and a forced executor risk score; the evidence files label them. Nothing shows the agent trading or rebalancing by itself.
- Prompts were changed during the project (the analyst prompt was rewritten for the quorum demo). When an LLM was unavailable the log says so (`llm-unavailable`).

## The human role in this project
The assistant wrote code and text, but the project is directed by its owner. Factually:

- The owner chose the concept, the name and the tracks (three partner prizes: Hedera, ENS and Tachi; partner prizes only, no live pitch), after his own comparison of the five sponsor options.
- Every public step needs the owner's explicit approval before it happens: publishing a page update, flipping the repo public, submitting. The repo is still private because the owner has not given that approval yet; he ordered a history cleanup and a final audit first.
- The owner set the quality bar (9/10 before submission) and ordered repeated outside review rounds; findings from those rounds are fixed or disclosed in the README.
- Demo parameters are the owner's design choice: demo swaps are operator-chosen actions with a forced executor risk score, and the evidence labels them as such. The agent is never presented as trading on its own.
- The owner decided who holds and uses each key. The agent and analyst 1 keys are the project's. The human signer keys live in human wallets: human approvals were signed in a wallet on Hedera V4 (tx `0xd081008da216af4e3f0bfef96de1353fb4d6c3223c18d33f2dbf7091c7e4a8a2`), by two signer keys on Hedera V5 (tx `0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c`) and V6 (tx `0x9f7676a5074200d32da136ccca981028fd926960d3c0fc1ab3d4079ac4a86005`), and from a phone wallet on Tachi (tx `75382b8d...`, see the Tachi section of the README). The owner states the second signer key was created and used by a second person on the same team; the chain shows two keys, not people. For V6 the owner arranged for a second party to run analyst 2 with their own key, code and model.
- The demo video (a hackathon requirement, narrated by a human, no synthetic voice) will be recorded by the owner and had not been recorded at the time of writing.

## Secrets
No keys or tokens are in this repo. Testnet only, no real funds.

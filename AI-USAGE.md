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
| Analyst 1 in the V6 demos | swap 1 (5 Dec 13:23 WITA): `gpt-6-luna-classic`; swap 2 (13:58 WITA): `deepseek-v4.1-flash` | same endpoints as above; the swap 2 model was a deliberate change (see Lever B below) |
| Advisory code review (not part of the system) | `glm-5.3-flash` | through a reseller; see `evidence/crosscheck-glm.json` |
| Analyst 2 in the V6 demo | stated as Claude (Anthropic) by the second party; we did not verify the model | the second party's own endpoint, key, code and HCS topic |

Except for the V6 analyst 2, all of these are called by one operator, from one machine, with one script, and they read the same pool quote. They are separate keys and separate models, not independent parties. Analyst 1 and the executor share a model family in V5. The V6 analyst 2 is run by a second party with their own key, code and model; the project operator still creates the proposal and triggers the swap.

Analyst risk scores: analyst 1's score is computed by code (pool price impact); analyst 2's score is, per the second party, a number their model passes in as an argument after seeing the executor's score, so it is a model judgment and not independent of the executor score. Design change after the 5 Dec 07:14 UTC veto: for the LLM-decided V6 attempt analyst 1's risk is the larger of the pool-impact score and a volatility-only score from Coinbase candles (README section on the design change). The formula was fixed before its first dry run, after one earlier draft was dry-run. Scheduled HOLD reviews use no model: they are code (own risk from on-chain quotes plus a reasoning-hash check). When an unforced scheduled run proposes a swap, the analyst's LLM check does run: analyst topic seq 36 (`deepseek-v4.1-flash`, on a scheduled proposal with the executor's rule-based fallback score; the LLM check approved but the analyst's code rule rejected it for divergence, so nothing was swapped), seq 37 (`deepseek-v4.1-flash`, the second-family run on the executed V6 swap) and seq 39 (`gpt-6-luna-classic`, the vetoed proposal of 5 Dec 07:14 UTC). Early records (analyst topic seq 2 to 8) say `llm-unavailable`: the LLM check did not run for them.

## What the AI does and does not do
- The executor model reads the risk score and returns HOLD or a swap size with reasoning. The reasoning hash is bound into the signed action.
- The analyst models can only approve or reject. If the checks pass, the analyst key signs an EIP-712 approval.
- The guard contract, not a model, enforces limits. Above the approval threshold humans must sign (two signer keys in V5; the owner states the second key was made and used by a second person and the signature was relayed, which the chain cannot show; same team, not independent of the project).
- Several demo swaps used operator-chosen amounts and a forced executor risk score; the evidence files label them. Nothing shows the agent trading or rebalancing by itself.
- Prompts were changed during the project (the analyst prompt was rewritten for the quorum demo; on 5 Dec 15:15 WITA the executor's sizing prompt got a written allocation mandate with a 60% SAUCE target, an operator choice, see the README). When an LLM was unavailable the log says so (`llm-unavailable`).

## The human role in this project
The assistant wrote code and text. The project's direction, every approval and the scarce resources came from its owner. Everything below is taken from the owner's own messages to the assistant (times are WITA, 3 to 5 Dec 2026) or from on-chain records. Items that rest only on the owner's word are marked "stated by the owner". No claim here is meant to say the owner wrote the code.

**Decisions and ideas that were the owner's**
- 3 Dec 23:18: set the rule that the final call from idea to submission is his. 23:21: compared the five sponsor options himself and argued for the Hedera, ENS and Tachi picks. 23:40: locked the name and concept. 23:48: chose partner prizes only (no live pitch).
- 4 Dec: set the quality bar (9+/10 per criterion) and ran repeated outside review rounds with five reviewers, relaying their reports and asking for a merged fix queue after each round. He chose and ran two of the reviewers himself (Claude and Qwen) and asked for DeepSeek and GPT reviews through a model reseller. He also asked for an external security review by another person, accepted on 4 Dec and again on 5 Dec 02:53 and 03:04.
- 4 Dec: chose the MIT licence, approved a history rewrite of the repo, and decided the work continues in parallel on a stronger second guard ("guard v2") without touching the first. He asked for all three tracks to be strong and for every criterion to reach 9+.
- 5 Dec 01:42: judged the first guard too basic and easy to copy, asked for a distinguishing feature, and proposed that he act as a human on chain. The human-approval guards followed (V4 with one human, V5 with two human signers, V6 with a second party as analyst 2). He approved the assistant's plan on 01:45 ("ACC A+B+C") and again at 02:02 ("Gas 1+2+3").
- 5 Dec 01:02: asked why the Tachi side did not use a real DEX. 02:38: allowed the verifier page to go in the public repo but rejected its first design as too plain.
- 5 Dec 02:31 to 02:35: told the assistant to test analyst 1 with cheap models from the reseller account, naming the models (DeepSeek V4.1 Flash, GPT-6 Luna, GLM) and saying to label by model name, not provider. 13:40 and 13:43: approved moving analyst 1 to a different model family and a second V6 swap with it.
- 5 Dec: decided that nothing about any person goes public; the text says only that analyst 2 was run by a second party with its own key, code and model. He also decided the spec and planning documents without personal data go into the repo, and asked for this section to be written factually.

**Approval gates the owner enforced**
- No public post, public file, repo flip or submission happens without his explicit approval. The repo is private until he gives it. He ordered a final audit and a history cleanup before that.
- Demo swaps are his design choice: operator-chosen action and amount, executor risk forced to 30, labelled as such in the evidence. The agent is never presented as trading on its own.
- He decided who holds each key. The agent and analyst 1 keys are the project's. The human signer keys live in human wallets. Human approvals were signed in a wallet on Hedera V4 (tx `0xd081008da216af4e3f0bfef96de1353fb4d6c3223c18d33f2dbf7091c7e4a8a2`), by two signer keys on V5 (tx `0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c`) and on V6 (tx `0x9f7676a5074200d32da136ccca981028fd926960d3c0fc1ab3d4079ac4a86005`, signed at 13:22 and 13:23 on 5 Dec).

**Resources the owner provided**
- Testnet funds: he sent HBAR and Sepolia ETH to the agent on 4 Dec (15:56 to 18:43); the amounts (more than 20 HBAR, about 0.05 Sepolia ETH) are stated by the owner.
- Tachi side: he fetched signet coins for the Tachi deployment (22:42 to 23:56 on 4 Dec) and provided a fresh wallet for it. That the coins came from a Thunder vault is stated by the owner.
- Accounts: the reseller account and its API access (used only within the existing balance, no top-ups), the GitHub account, and an offer of a free LLM endpoint.
- Time and workflow: the review loop (assistant audit and fix, then outside reviewers, then a merged fix queue), the rule to back up each milestone, and the rule that private process details stay out of the public repo.
- Guard iterations V3 to V6 were built in that loop on his instructions. That he drove "guard 1 through guard 2" and every V6 decision is consistent with the records above; the exact split of ideas between him and his reviewers is stated by the owner and not otherwise recorded.
- 5 Dec 13:40 ("Lever B"): chose, among options offered, to switch analyst 1 to a different model family for a second V6 swap, to reduce the same-family overlap with the executor. 13:43: approved spending gas for that swap. The swap ran at 13:58 WITA (tx `0x255167c7f01bed8aeca75b1e6100d6a411614d7ee3fc93b1fedd9018b74c82b2`). Executor risk 30 and the action were operator-chosen and labelled as such. Executor and analyst 1 are still one operator; this lowers model overlap, it does not make them independent.
- 5 Dec 13:55: required that pre-flight checks (guard token balance against the amount, limits, links, units, a dry gas estimate) run before any signature is requested. The process rule is in the README.

**Still to come**
- The demo video (a hackathon requirement, narrated by a human, no synthetic voice) will be recorded by the owner. It had not been recorded at the time of writing.

## Secrets
No keys or tokens are in this repo. Testnet only, no real funds.

LLM-decided swap, live attempt 5 Dec 07:42 UTC: executor model (as reported by the endpoint) gpt-6-luna-classic chose 0.05 WHBAR; analyst 1 approved; analyst 2 (second party) rejected (risk 30 vs executor 53, gap 23 over the limit of 15). Nothing executed, no retry, no tuning. See README, section on the design change after the veto.

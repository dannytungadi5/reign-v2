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
| Analyst 1 in V4 run B | `deepseek-v4.1-flash` | through a third-party API endpoint; the upstream provider is not verified |
| Analyst 1 in the V6 demos | swap 1 (5 Dec 13:23 WITA): `gpt-6-luna-classic`; swap 2 (13:58 WITA): `deepseek-v4.1-flash` | same endpoints as above; the swap 2 model was a deliberate change (see Lever B below) |
| Advisory code review (not part of the system) | `glm-5.3-flash` | through a third-party API endpoint; see `evidence/crosscheck-glm.json` |
| Analyst 2 in the V6 demo | stated as Claude (Anthropic) by the second party; we did not verify the model | the second party's own endpoint, key, code and HCS topic |

Except for the V6 analyst 2, all of these are called by one operator, from one machine, with one script, and they read the same pool quote. They are separate keys and separate models, not independent parties. Analyst 1 and the executor share a model family in V5. The V6 analyst 2 is run by a second party with their own key, code and model; the project operator still creates the proposal and triggers the swap.

Analyst risk scores: analyst 1's score is computed by code (pool price impact); analyst 2's score is, per the second party, a number their model passes in as an argument after seeing the executor's score, so it is a model judgment and not independent of the executor score. Design change after the 5 Dec 07:14 UTC veto: for the LLM-decided V6 attempt analyst 1's risk is the larger of the pool-impact score and a volatility-only score from Coinbase candles (README section on the design change). The formula was fixed before its first dry run, after one earlier draft was dry-run. Scheduled HOLD reviews use no model: they are code (own risk from on-chain quotes plus a reasoning-hash check). When an unforced scheduled run proposes a swap, the analyst's LLM check does run: analyst topic seq 36 (`deepseek-v4.1-flash`, on a scheduled proposal with the executor's rule-based fallback score; the LLM check approved but the analyst's code rule rejected it for divergence, so nothing was swapped), seq 37 (`deepseek-v4.1-flash`, the second-family run on the executed V6 swap) and seq 39 (`gpt-6-luna-classic`, the vetoed proposal of 5 Dec 07:14 UTC). Early records (analyst topic seq 2 to 8) say `llm-unavailable`: the LLM check did not run for them.

## What the AI does and does not do
- The executor model reads the risk score and returns HOLD or a swap size with reasoning. The reasoning hash is bound into the signed action.
- The analyst models can only approve or reject. If the checks pass, the analyst key signs an EIP-712 approval.
- The guard contract, not a model, enforces limits. Above the approval threshold humans must sign (two signer keys in V5; the owner states the second key was made and used by a second person and the signature was relayed, which the chain cannot show; same team, not independent of the project).
- Several demo swaps used operator-chosen amounts and a forced executor risk score; the evidence files label them. Nothing shows the agent trading or rebalancing by itself.
- Prompts were changed during the project (the analyst prompt was rewritten for the quorum demo; on 5 Dec 15:15 WITA the executor's sizing prompt got a written allocation mandate with a 60% SAUCE target, an operator choice, see the README). When an LLM was unavailable the log says so (`llm-unavailable`).

## What the owner did
- The owner chose the project goals and limits, approved each public step (publishing, submitting) and supplied the testnet accounts, wallets and API access. The split of ideas between the owner and the assistant is not recorded here.
- Human approvals above the guard threshold were signed in wallets. In V5 and V6 a second person on the owner's team held and used the second signer key: this is stated by the owner and the chain cannot show who operated a key. Same team, not independent of the project.
- Demo video: the voice is the owner's own, no synthetic voice. Voice recorded on a desktop computer with a JETE USB microphone (owner's statement). The audio was only cleaned (noise reduction, EQ, loudness, cutting stumbles and repeats), with no speed-up, pitch change or replaced words, and the video was not sped up. The screen footage was captured by script (headless browser) from the live pages and the public explorers; one segment shows a static page built by us from public Hedera mirror node data, with the API URLs on screen, because the HashScan pages did not render in the headless browser. The one signing segment uses a throwaway test key in a test harness, labelled on screen, with no wallet app; it is not the owner's wallet and signs no swap.

## What is not verified
- That a human line-reviewed every file. The tests, the on-chain records and the verifier are what back the claims.
- Which model runs behind each endpoint (names are as reported), and who runs the upstream provider of a third-party endpoint.
- Who operated the second signer key, and which model the second party's analyst used (both stated by that side or the owner).

## Timeline facts that can be checked
- First code commit: 4 Dec 2026 01:17 WITA (17:17 UTC on 3 Dec), in the earlier repository `github.com/dannytungadi5/reign`. First commit in this repository: 4 Dec 2026 15:53 WITA.
- Git history of this repository was rewritten on 5 Dec at 19:40 WITA to remove a key-file path from old script comments. All commit hashes changed; author names, dates, messages and file contents are otherwise unchanged (old hash `b6e6be3` is now `0c78146`).

## Secrets
No keys or tokens are in this repo. Testnet only, no real funds.

LLM-decided swap, live attempt 5 Dec 07:42 UTC: executor model (as reported by the endpoint) gpt-6-luna-classic chose 0.05 WHBAR; analyst 1 approved; analyst 2 (second party) rejected (risk 30 vs executor 53, gap 23 over the limit of 15). Nothing executed, no retry, no tuning. See README, section on the design change after the veto.

## Changes made on 5 Dec 2026 evening (WITA)
- 19:42: removed the advisory sentence from the executor's live context (`agent2/context.mjs`): the prompt now has market facts (24h change, volatility) and the pool price-impact curve only. Reason: the sentence told the model how analyst 1 checks, which could look like coaching it to pass. Thresholds, scores and analysts are unchanged. The owner approved the change. Earlier scheduled ticks that day ran with the sentence and were all HOLD.
- 19:40: git history of the private repo was rewritten to remove a key-file path from old script comments (all commit hashes changed; author names, dates, messages and file contents otherwise unchanged; the old hash `b6e6be3` is now `0c78146`).
- 19:36: the ENS delegation proof ran on Sepolia (see README ENS section).

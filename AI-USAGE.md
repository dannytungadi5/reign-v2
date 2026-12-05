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

## The human role in this project
The assistant wrote code and text. The project's direction, every approval and the scarce resources came from its owner. Everything below is taken from the owner's own messages to the assistant (many of them carrying reports from outside reviewers) or from on-chain records. Planning and brainstorming discussion with the assistant happened on 3 Dec before any code was written; the first code commit is 4 Dec 01:17 WITA. Times are WITA, 2026. Quotes are translated from Indonesian. "Approved" means he answered a proposal with yes; "chose" or "required" means the decision is his own. Items that rest only on the owner's word are marked "stated by the owner". No claim here is meant to say the owner wrote the code.

**Idea, scope and direction**
- 3 Dec 23:11: asked for a full brief on the event, its tracks and the strategy, for an outside review. 23:18: asked what "partner prize without a presentation" means and whether most prizes go to non-finalists, and set the rule: "my decision always counts, from the idea to the submission." 23:21: compared the five sponsor options himself and argued that few people enter a paid event, so the odds are good.
- 3 Dec 23:40: "Lock Reign", then asked for the full build plan. 23:48: chose partner prizes only (no live pitch). 4 Dec 00:06: required that the name have a background and meaning. 00:21: asked to take the `.eth` name first so nobody else takes it.
- 3 Dec 23:58 and 4 Dec 00:15: held the build ("do not build yet; first the plan and the time") until the results of his own reviews were in.
- 4 Dec 09:22: "an AI cannot get from the idea of Reign to a finished project on its own unless a human decides."
- 4 Dec 11:15 to 11:32: asked how to strengthen the Bitcoin track, said all three tracks can be improved, chose steps A and B and skipped mainnet.
- 4 Dec 15:17: asked whether the flaw was in the plan or in the process and asked for a redeploy to run in parallel, "so if the result is good we use it, and if not we write the honesty in." This is the origin of the stronger second guard beside the untouched first. 15:21: argued for a unique identity and brand. 15:23: "arrange v2 neatly and in detail first; only when that is OK, build." 15:25: "premium for all 3 tracks."
- 4 Dec 15:37: approved the v2 steps one by one: the first probe, the brand and `reign-regent.eth`, a private repo first, no x402 for now, a second host for the analyst.
- 4 Dec 23:43: refused to drop the Bitcoin track when it hit a gas wall ("no, I want all 3 tracks to stay strong").
- 5 Dec 00:55 and 01:05: asked whether a second guard could lift the three tracks and every dimension to 9+, and approved steps 1 and 2. 01:02: asked why the Tachi side did not use a real DEX.
- 5 Dec 01:42: judged the first guard "still very basic, many people can build it", asked for a distinguishing feature, and offered to act as a human on chain. 02:01: "I think this guard will be copied by many." The human-approval guards followed (V4 with one human, V5 with two human signers, V6 with a second party as analyst 2). He approved the assistant's plan at 01:45 ("A+B+C") and 02:02 ("1+2+3").
- 5 Dec 02:38: allowed the verifier page to go in the public repo but rejected its first design as too plain.
- 5 Dec 19:03 to 19:24: rejected the first landing page design as too close to an earlier project of his and asked for fresh references from Dribbble. Liked the two-bracket logo, approved the new light high-contrast design direction, then approved publishing the landing, verifier, ENS and sign pages and the MCP page in the new design. The AI proposed the design; he chose.
- 5 Dec 13:40 ("Lever B"): chose, among options offered, to switch analyst 1 to a different model family for a second V6 swap, to reduce the same-family overlap with the executor. 13:43: approved spending gas for that swap. The swap ran at 13:58 WITA (tx `0x255167c7f01bed8aeca75b1e6100d6a411614d7ee3fc93b1fedd9018b74c82b2`). Executor risk 30 and the action were operator-chosen and labelled as such. Executor and analyst 1 are still one operator; this lowers model overlap, it does not make them independent.
- 5 Dec 15:10: "I want to strengthen the 3 tracks: Tachi, ENS and Hedera." 15:36 to 15:55: approved one live LLM-decided swap attempt ("go try", "1 yes and 2 yes") and accepted the result, a refusal by the second party's analyst, with nothing tuned afterward. 16:31: approved extra scheduled decision runs, better live inputs for the executor and the demo wording.

**Standards and process he set**
- 4 Dec 00:03 onward: every plan and build round goes to several reviewers and the results are merged. He chose and ran two of the reviewers himself (Claude and Qwen) and carried their reports back; DeepSeek and GPT reviews were run through third-party API endpoints at his request. He asked for an external security review by another person (4 Dec 12:39 and 12:40), accepted on 5 Dec 02:53 and 03:04.
- 4 Dec 10:25, 12:33, 13:20, 14:18, 14:47: "full audit once more" before each step; "all must be done, product finished, when the reviewers have no more fixes"; scores per judging criterion and the path to 9+/10.
- 4 Dec 11:45 and 11:55: approved a rewrite of the repo history for tidiness. 12:00 and 12:22: required that the second guard not affect the original.
- 4 Dec 15:12: "time is not an excuse; if it can be fixed, do it." 14:32: "follow my rules: recap all reviews, fix, audit again; I read the README before the freeze."
- 4 Dec 00:40: "do not delete files often; keep the old file and make a new one." Backup rules repeated at 00:38, 00:58, 14:11, 15:23 and 5 Dec 10:32 ("back up diligently; push again").
- 5 Dec 12:19: rejected a low self-score ("far too low") and set the bar at 9+/10 before going on. 15:33: "per track, 9/10 minimum."
- 5 Dec 13:55: caught a wrong link and a wrong unit in a report and required that pre-flight checks (guard token balance against the amount, limits, links, units, a dry gas estimate) run before any signature is requested. The process rule is in the README.
- 5 Dec 16:16: asked for one more full audit by two reviewers, one of them on security, after the last edits.

**Honesty, privacy and approval gates he enforced**
- 4 Dec 00:04, 09:27, 09:30: strategy, reviews and private working notes stay out of the repo; no personal data the organizer did not ask for. 5 Dec 13:44: no personal names in this file; the text says only that analyst 2 was run by a second party with its own key, code and model.
- 5 Dec 10:32: "write it accurately." 4 Dec 15:17: write the honesty about limits in.
- No public post, public file, repo flip or submission happens without his explicit approval. The repo is private until he gives it (4 Dec 15:37; 5 Dec 12:42 and 16:16). He ordered a final audit and a history cleanup before that.
- The "operator-triggered, agent-proposed, guard-checked" labels on the demo swaps are the assistant's wording in the README and evidence files; the owner required accurate writing but did not write the phrase.
- He decided who holds each key. The agent and analyst 1 keys are the project's. The human signer keys live in human wallets. Human approvals were signed in a wallet on Hedera V4 (tx `0xd081008da216af4e3f0bfef96de1353fb4d6c3223c18d33f2dbf7091c7e4a8a2`), by two signer keys on V5 (tx `0x982e24e9ba5eb4036bcc008cad0ccef938a3d647831474b4bb55fab4e276107c`) and on V6 (tx `0x9f7676a5074200d32da136ccca981028fd926960d3c0fc1ab3d4079ac4a86005`, signed at 13:22 and 13:23 on 5 Dec). On 5 Dec 12:19 to 13:53 he chose that the human approvers be people other than himself with their own new wallets and supplied their approvals.

**Hands-on work and resources only he could provide**
- Testnet funds: he sent HBAR and Sepolia ETH to the agent on 4 Dec (15:56 to 18:43) and more HBAR on 5 Dec (12:57, 13:58); the amounts (more than 20 HBAR early on, about 0.05 Sepolia ETH) are stated by the owner.
- Tachi side: he fetched signet coins for the Tachi deployment (22:42 to 23:56 on 4 Dec) after the assistant found there was no phone-only path, and provided a fresh wallet for it. Where the coins came from is stated by the owner.
- Accounts and licence: the API access for the third-party model endpoint (used only within the existing balance, no top-ups), the GitHub account (3 Dec 09:31, with the rule not to work behind his back or change anything after a deadline or submission), an offer of a free LLM endpoint, and the MIT licence (4 Dec 10:15).
- 5 Dec 02:31 to 02:35: told the assistant to test analyst 1 with cheap models through the third-party endpoint, naming the models (DeepSeek V4.1 Flash, GPT-6 Luna, GLM) and saying to label by model name, not provider.
- Guard iterations V3 to V6 were built in this loop on his instructions. The exact split of ideas between him and his reviewers is stated by the owner and not otherwise recorded.

**Still to come**
- The demo video (a hackathon requirement) has the owner's own voice, no synthetic voice. The screen footage was captured by script (headless browser) from the live pages and the public explorers; one segment shows a static page built by us from public Hedera mirror node data, with the API URLs on screen, because the HashScan pages did not render in the headless browser. The one signing segment uses a throwaway test key in a test harness, labelled on screen, with no wallet app; it is not the owner's wallet and signs no swap. The owner will read the README and this file himself before anything goes public (4 Dec 10:12 and 12:20; 5 Dec 15:58). Voice recorded on a desktop computer with a JETE USB microphone (owner's statement). The audio was only cleaned (noise reduction, EQ, loudness, cutting stumbles and repeats), with no speed-up, pitch change or replaced words, and the video was not sped up.

## Secrets
No keys or tokens are in this repo. Testnet only, no real funds.

LLM-decided swap, live attempt 5 Dec 07:42 UTC: executor model (as reported by the endpoint) gpt-6-luna-classic chose 0.05 WHBAR; analyst 1 approved; analyst 2 (second party) rejected (risk 30 vs executor 53, gap 23 over the limit of 15). Nothing executed, no retry, no tuning. See README, section on the design change after the veto.

## Changes made on 5 Dec 2026 evening (WITA)
- 19:42: removed the advisory sentence from the executor's live context (`agent2/context.mjs`): the prompt now has market facts (24h change, volatility) and the pool price-impact curve only. Reason: the sentence told the model how analyst 1 checks, which could look like coaching it to pass. Thresholds, scores and analysts are unchanged. The owner approved the change. Earlier scheduled ticks that day ran with the sentence and were all HOLD.
- 19:40: git history of the private repo was rewritten to remove a key-file path from old script comments (all commit hashes changed; author names, dates, messages and file contents otherwise unchanged; the old hash `b6e6be3` is now `0c78146`).
- 19:36: the ENS delegation proof ran on Sepolia (see README ENS section).

# Regent: independent analyst 2 (Hedera testnet), technical spec

Testnet only. No real funds. Free resources only. Nothing in this file is a secret.

## What you are
Regent is a spending guard for an AI treasury agent. A swap can only run if the guard contract verifies TWO analyst signatures over the exact action. Analyst 1 is run by the Regent team. You would be analyst 2: your own key, your own machine, your own model and provider, your own code. The team's scripts and prompts are NOT shared with you on purpose. You read the public proposal, run your own checks, and sign or reject.

Honest limits to keep: the proposal is still created by the Regent operator, and the operator decides when a swap is attempted. You are independent as an analyst (different operator, key, code and model), not as the project.

## 0. What the team changes first (so you know what you are signing against)
The current guard (V5) has the analyst addresses fixed at deploy time, so a new analyst needs a new deployment of the same contract code with your address in the analyst 2 slot (called V6 below). The team deploys it after you send your address. You will get the V6 guard address and the mandate file. Check on chain that `analyst2()` on that address returns YOUR address before you ever sign.

## 1. What you send the team (public values only)
1. Your analyst signing address (an EVM address, 0x...). Generate a fresh key just for this. The private key never leaves your machine.
2. Your Hedera testnet account id (0.0.x) that pays HCS fees, and the id of an HCS topic you create (section 3). Use a topic with your own submit key, so only you can write verdicts.
3. The name of the model and provider you use (so it can be shown on the public verifier).

## 2. The proposal you read (public, no login)
The team publishes on the executor HCS topic 0.0.11725231 (read it with the public mirror node, https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11725231/messages?order=desc&limit=10; the message body is base64 JSON).

Today's proposal looks like this (real example, seq 31):
{"t":"proposal","v":5,"guard":"0x970A...0407","nonce":1,"decisionHash":"0xc4c9...7550","amountIn":"30000000","minOut":"14524840","riskA":30,"dataA":"operator","model":"operator","why":"...","needsHuman":true,"prevHash":"0x..."}

For V6 the team will add one more message type that carries the full action, because you cannot recompute the hash from the fields above alone:
{"t":"action","v":6,"guard":"<V6 address>","decisionHash":"0x...","action":{"router","tokenIn","tokenOut","fee","amountIn","minOut","riskScore","reasoningHash","nonce","deadline"}}
Do not sign anything for which the action message is missing.

## 3. What you must check before signing (implement these yourself)
Reject (do not sign) if any check fails. Write the failing check as the reason.

1. Right guard and chain. `guard` equals the V6 address the team published, chain id is 296, and on chain `analyst2()` on that guard equals your address. Read these from Hedera JSON-RPC https://testnet.hashio.io/api yourself.
2. Hash recomputed, not trusted. Compute keccak256(abi.encode(keccak256("reign.regent.action.v5"), chainId, guard, router, tokenIn, tokenOut, fee, amountIn, minOut, riskScore, reasoningHash, nonce, deadline)) with types (bytes32,uint256,address,address,address,address,uint24,uint256,uint256,uint256,bytes32,uint256,uint256). It must equal `decisionHash` in the proposal. (V6 reuses the V5 contract code, so the domain string stays "reign.regent.action.v5". You can also call `decisionHash(action)` on the guard and compare.)
3. Allowed set, read from the guard: allowedRouter(router), allowedToken(tokenIn), allowedToken(tokenOut), allowedFee(fee) are all true, tokenIn != tokenOut, paused() is false.
4. Limits: 0 < amountIn <= maxPerAction() (50,000,000 tinybar = 0.5 WHBAR); minOut > 0; nonce equals nextNonce() on the guard; deadline is in the future but not more than about 30 minutes ahead; the `used(decisionHash)` flag is false.
5. Price check from your own data. Get an independent quote for amountIn from the DEX quoter (SaucerSwap V2 quoter 0.0.1390002, function quoteExactInput) or your own pool read. Reject if minOut is more than your tolerance below the quote (for example more than 3%) or if the quote itself looks bad (thin liquidity, large price impact).
6. Your own risk score (0 to 100) from your own method and model. The guard requires |executor riskScore - your score| <= 15 and the larger of the two < 70. If your score is far from the executor's riskScore, reject and say why. Do not copy the executor's number.
7. Reasoning record: if `reasoningHash` is not zero, it should equal keccak256 of the reasoning JSON in the proposal message (see traceHash in the public repo once it is public; if you cannot reproduce it, note it, it is not by itself a reject reason).
8. Freshness: the proposal is recent (suggest under 15 minutes old). The team asks you to answer within a fixed window that is agreed before each live run.

## 4. How you sign (EIP-712, off chain, costs nothing)
Domain: name "ReignGuardV5", version "5", chainId 296, verifyingContract = the V6 guard address.
Type: AnalystApproval(bytes32 decisionHash, uint256 riskScore, uint256 expiry). Sign with your own risk score and an expiry about 20 to 30 minutes ahead.
ethers v6 example of the signing call: wallet.signTypedData(domain, {AnalystApproval:[{name:"decisionHash",type:"bytes32"},{name:"riskScore",type:"uint256"},{name:"expiry",type:"uint256"}]}, {decisionHash, riskScore, expiry})

## 5. What you publish (so anyone can verify it)
On YOUR HCS topic, one JSON message per decision, under 1024 bytes:
approve: {"t":"analysis","v":6,"by":"analyst2","signer":"<your address>","guard":"<V6>","decisionHash":"0x..","verdict":"approve","riskB":<your score>,"expiry":<unix>,"sig":"0x..","model":"<model name>","why":"<one line>"}
reject:  {"t":"analysis","v":6,"by":"analyst2","signer":"<your address>","guard":"<V6>","decisionHash":"0x..","verdict":"reject","riskB":<your score>,"why":"<failing check>"}
The team's verifier will read your topic by id and will show a reject too. A reject is a good outcome of a test: the guard then refuses the swap on chain.

## 6. Accounts, fees, funding (free)
- Signing needs no HBAR. HBAR is only for HCS messages.
- You need one Hedera testnet account with an ECDSA key. Get it and free test HBAR from the Hedera testnet faucet/portal (portal.hedera.com, testnet). The faucet gives test HBAR at no cost. Creating a topic and submitting a few dozen messages costs a small fraction of that. Nobody has to fund you.
- You do NOT send the swap transaction and you do NOT need gas on the guard. The team's agent sends the transaction with both analyst signatures and pays that gas.

## 7. What becomes public afterwards
Your signing address, your HCS account id and topic id, every analysis message you publish (approve or reject, your score, your one-line reason, model name), the signatures inside the swap transaction, and a line on the verifier page saying this analyst key is operated by a second party. Do not put personal data in the messages or the reasons. The verifier shows keys, not people. If you want your name shown, say so; by default none is.

## 8. How long it must stay live and how to stop
Judging happens after the submission (7 Dec). Keep the analyst process able to answer a live request until the judging window ends (the team will confirm the date). You can stop at any time: stop signing and delete your key. Effect: the guard then refuses all swaps (2-of-2 needs you), which leaves every swap refused. Nothing else of yours stays on chain. Past records stay public (HCS is append-only). The V6 guard analyst address cannot be changed, so stopping means swaps stop, not that the guard breaks.

## 9. Timeline (realistic)
- You send address, account and topic id: any time.
- Team deploys V6, funds it, updates the verifier and the proposal format, and runs its own tests: about 2 to 3 hours after your address arrives.
- First joint live test (a normal approve, then one deliberate reject): about 1 hour after that.
- Earliest realistic: same day if your address arrives early this afternoon. Hard cut: anything not demoed on chain by Sunday 6 Dec 12:00 WITA is cut from the entry.

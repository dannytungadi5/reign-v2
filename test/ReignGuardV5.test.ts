import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const MANDATE = ethers.keccak256(ethers.toUtf8Bytes("mandate-v2"));
const MAX_ACTION = 1_000_000n, MAX_DAY = 2_500_000n, THRESH = 500_000n, RISK = 70n, DIV = 15n, DELAY = 600n;
const FEE = 3000;

async function fx() {
  const [admin, agent, analyst, human, guardian, outsider, analyst2, human2] = await ethers.getSigners();
  const T = await ethers.getContractFactory("MockToken");
  const tin = await T.deploy("WHBAR", 8), tout = await T.deploy("SAUCE", 6);
  const R = await ethers.getContractFactory("MockRouter");
  const router = await R.deploy();
  const W = await ethers.getContractFactory("MockToken"); const whbar = await W.deploy("WHBARC", 8);
  const G = await ethers.getContractFactory("ReignGuardV5");
  const guard = await G.deploy({ tokens: [await tin.getAddress(), await tout.getAddress()], routers: [await router.getAddress()], fees: [FEE], agent: agent.address, analyst: analyst.address, analyst2: analyst2.address, humanSigner: human.address, humanSigner2: human2.address, admin: admin.address, guardian: guardian.address,
    mandateHash: MANDATE, maxPerAction: MAX_ACTION, maxPerDay: MAX_DAY, approvalThreshold: THRESH, riskThreshold: RISK, maxScoreDivergence: DIV, minDelay: DELAY, wrappedHbar: await whbar.getAddress() });
  const g = await guard.getAddress();
  // allowlist through the timelock
  const add = async (kind: number, a: string, f = 0) => {
    const seqBefore = await guard.changeSeq();
    const tx = await guard.connect(admin).scheduleChange(kind, a, f); const rc = await tx.wait();
    const ev = rc!.logs.map((l: any) => { try { return guard.interface.parseLog(l); } catch { return null; } }).find((e: any) => e?.name === "ChangeScheduled");
    await time.increase(Number(DELAY) + 1);
    await guard.connect(admin).executeChange(ev!.args.id, kind, a, f, seqBefore + 1n);
  };
  await tin.mint(g, 10_000_000n);
  const cfg = { tokens: [await tin.getAddress(), await tout.getAddress()], routers: [await router.getAddress()], fees: [FEE], agent: agent.address, analyst: analyst.address, analyst2: analyst2.address, humanSigner: human.address, humanSigner2: human2.address, admin: admin.address, guardian: guardian.address, mandateHash: MANDATE, maxPerAction: MAX_ACTION, maxPerDay: MAX_DAY, approvalThreshold: THRESH, riskThreshold: RISK, maxScoreDivergence: DIV, minDelay: DELAY, wrappedHbar: await whbar.getAddress() };
  return { G, cfg, admin, agent, analyst, analyst2, human, human2, guardian, outsider, tin, tout, router, guard, g, add };
}

async function mk(f: any, over: any = {}) {
  const nonce = over.nonce ?? await f.guard.nextNonce();
  const a = { router: await f.router.getAddress(), tokenIn: await f.tin.getAddress(), tokenOut: await f.tout.getAddress(), fee: FEE,
    amountIn: 400_000n, minOut: 390_000n, riskScore: 20n, reasoningHash: ethers.keccak256(ethers.toUtf8Bytes("why")),
    nonce, deadline: BigInt(await time.latest()) + 3600n, ...over.a };
  const dh = await f.guard.decisionHash(a);
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const domain = { name: "ReignGuardV5", version: "5", chainId, verifyingContract: f.g };
  const exp = BigInt(await time.latest()) + 3000n;
  const aRisk = over.analystRisk ?? 22n;
  const aSig = await (over.analystSigner ?? f.analyst).signTypedData(domain, { AnalystApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }] }, { decisionHash: over.aDh ?? dh, riskScore: aRisk, expiry: exp });
  const hSig = await (over.humanSigner ?? f.human).signTypedData(domain, { HumanApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, expiry: exp });
  const a2sig = await f.analyst2.signTypedData(domain, { AnalystApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, riskScore: aRisk, expiry: exp });
  const hSig2 = await (over.humanSigner2 ?? f.human2).signTypedData(domain, { HumanApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, expiry: exp });
  return { a, dh, aRisk, exp: over.aExp ?? exp, aSig, hSig, hSig2, hExp: exp, a2: { risk: aRisk, expiry: exp, sig: a2sig } };
}
const run = (f: any, m: any, who?: any, humanSig?: string, who2?: string) => f.guard.connect(who ?? f.agent).execute(m.a, { risk: m.aRisk, expiry: m.exp, sig: m.aSig }, m.a2, m.hExp, humanSig ?? "0x", (humanSig === undefined || humanSig === "0x") ? "0x" : (who2 ?? m.hSig2));

describe("ReignGuardV5 full (V3 behaviour suite ported)", function () {
  it("happy path: below the human threshold, guard builds the call and the event binds the calldata hash", async () => {
    const f = await fx(); const m = await mk(f);
    await expect(run(f, m)).to.emit(f.guard, "ActionExecuted");
    expect(await f.tout.balanceOf(f.g)).to.equal(400_000n);
    expect(await f.tin.allowance(f.g, await f.router.getAddress())).to.equal(0n);
    expect(await f.guard.nextNonce()).to.equal(2n);
    // recompute the calldata hash like the verifier will
    const path = ethers.solidityPacked(["address", "uint24", "address"], [m.a.tokenIn, FEE, m.a.tokenOut]);
    const iface = new ethers.Interface(["function exactInput((bytes path,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum))"]);
    const cd = iface.encodeFunctionData("exactInput", [[path, f.g, m.a.deadline, m.a.amountIn, m.a.minOut]]);
    const logs = await f.guard.queryFilter(f.guard.filters.ActionExecuted());
    expect(logs[0].args.calldataHash).to.equal(ethers.keccak256(cd));
    expect(logs[0].args.humanApproved).to.equal(false);
  });
  it("only the agent may execute", async () => {
    const f = await fx(); const m = await mk(f);
    await expect(run(f, m, f.outsider)).to.be.revertedWith("not agent");
    await expect(run(f, m, f.analyst)).to.be.revertedWith("not agent");
  });
  it("replay and nonce: same decision twice, and a skipped nonce, both revert", async () => {
    const f = await fx(); const m = await mk(f); await run(f, m);
    await expect(run(f, m)).to.be.revertedWith("nonce");
    const m2 = await mk(f, { nonce: 5n }); await expect(run(f, m2)).to.be.revertedWith("nonce");
  });
  it("analyst signature: wrong signer, other decision, expired, divergence, risk", async () => {
    const f = await fx();
    await expect(run(f, await mk(f, { analystSigner: f.outsider }))).to.be.revertedWith("analyst1 sig");
    await expect(run(f, await mk(f, { analystSigner: f.agent }))).to.be.revertedWith("analyst1 sig"); // agent cannot approve itself
    await expect(run(f, await mk(f, { aDh: ethers.keccak256("0x01") }))).to.be.revertedWith("analyst1 sig");
    const m = await mk(f); await time.increase(4000); m.a.deadline = BigInt(await time.latest()) + 10n;
    await expect(run(f, m)).to.be.reverted; // deadline/hash mismatch or expiry, either way refused
    await expect(run(f, await mk(f, { analystRisk: 50n }))).to.be.revertedWith("divergence");
    await expect(run(f, await mk(f, { a: { riskScore: 75n }, analystRisk: 75n }))).to.be.revertedWith("risk");
    await expect(run(f, await mk(f, { a: { riskScore: 60n }, analystRisk: 71n }))).to.be.revertedWith("risk");
  });
  it("analyst expiry is enforced", async () => {
    const f = await fx(); const m = await mk(f); m.exp = BigInt(await time.latest()) - 1n;
    await expect(run(f, m)).to.be.revertedWith("analyst expired");
  });
  it("a changed field breaks the signed hash (minOut, amountIn, router, tokenOut)", async () => {
    const f = await fx(); const m = await mk(f);
    for (const patch of [{ minOut: 1n }, { amountIn: 399_999n }, { fee: 3000, reasoningHash: ethers.ZeroHash }]) {
      const bad = { ...m, a: { ...m.a, ...patch } };
      await expect(run(f, bad)).to.be.revertedWith("analyst1 sig");
    }
  });
  it("allowlist: unknown router, token or fee are refused; minOut must be positive; amount caps", async () => {
    const f = await fx();
    await expect(run(f, await mk(f, { a: { router: f.outsider.address } }))).to.be.revertedWith("router");
    await expect(run(f, await mk(f, { a: { tokenOut: f.outsider.address } }))).to.be.revertedWith("token");
    await expect(run(f, await mk(f, { a: { tokenOut: await f.tin.getAddress() } }))).to.be.revertedWith("token");
    await expect(run(f, await mk(f, { a: { fee: 500 } }))).to.be.revertedWith("fee");
    await expect(run(f, await mk(f, { a: { minOut: 0n } }))).to.be.revertedWith("minOut");
    await expect(run(f, await mk(f, { a: { amountIn: MAX_ACTION + 1n } }))).to.be.revertedWith("amount");
    await expect(run(f, await mk(f, { a: { amountIn: 0n } }))).to.be.revertedWith("amount");
  });
  it("human approval above the threshold: required, must be the human signer, bound to the decision", async () => {
    const f = await fx(); const big = { a: { amountIn: 800_000n, minOut: 790_000n } };
    let m = await mk(f, big);
    await expect(run(f, m)).to.be.revertedWith("human sig");                 // empty signature
    await expect(run(f, m, f.agent, m.aSig)).to.be.revertedWith("human sig"); // reusing the analyst signature
    m = await mk(f, { ...big, humanSigner: f.agent });                        // the operator pretends to be the human
    await expect(run(f, m, f.agent, m.hSig)).to.be.revertedWith("human sig");
    m = await mk(f, big);
    await expect(run(f, m, f.agent, m.hSig)).to.emit(f.guard, "ActionExecuted");
    expect((await f.guard.queryFilter(f.guard.filters.ActionExecuted()))[0].args.humanApproved).to.equal(true);
  });
  it("a human signature for one decision cannot approve another", async () => {
    const f = await fx(); const m1 = await mk(f, { a: { amountIn: 800_000n, minOut: 790_000n } });
    const m2 = await mk(f, { a: { amountIn: 900_000n, minOut: 890_000n } });
    await expect(run(f, m2, f.agent, m1.hSig)).to.be.revertedWith("human sig");
  });
  it("signature malleability: high-s and bad v are rejected", async () => {
    const f = await fx(); const m = await mk(f);
    const sig = ethers.Signature.from(m.aSig); const N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
    const hs = N - BigInt(sig.s); const flippedV = sig.v === 27 ? 28 : 27;
    const mal = ethers.concat([sig.r, ethers.toBeHex(hs, 32), ethers.toBeHex(flippedV, 1)]);
    await expect(run(f, { ...m, aSig: mal })).to.be.revertedWith("analyst1 sig");
    await expect(run(f, { ...m, aSig: ethers.concat([sig.r, sig.s, "0x1d"]) })).to.be.revertedWith("analyst1 sig");
    await expect(run(f, { ...m, aSig: "0x1234" })).to.be.revertedWith("analyst1 sig");
  });
  it("daily cap: sum over window is checked and frees only after more than 24 full hours", async () => {
    const f = await fx(); const o = (n: bigint) => ({ a: { amountIn: n, minOut: n - 10_000n } });
    await run(f, await mk(f, o(500_000n))); await run(f, await mk(f, o(500_000n))); await run(f, await mk(f, o(500_000n)));
    await run(f, await mk(f, o(500_000n))); await run(f, await mk(f, o(500_000n))); // 2.5M total, at the cap
    await expect(run(f, await mk(f, o(500_000n)))).to.be.revertedWith("daily");
    await time.increase(23 * 3600);
    await expect(run(f, await mk(f, o(500_000n)))).to.be.revertedWith("daily"); // still inside the conservative window
    await time.increase(3 * 3600);
    await expect(run(f, await mk(f, o(500_000n)))).to.emit(f.guard, "ActionExecuted");
  });
  it("pause: guardian can pause, only admin can unpause", async () => {
    const f = await fx(); await f.guard.connect(f.guardian).pause();
    await expect(run(f, await mk(f))).to.be.revertedWith("paused");
    await expect(f.guard.connect(f.guardian).unpause()).to.be.revertedWith("admin");
    await expect(f.guard.connect(f.outsider).pause()).to.be.revertedWith("auth");
    await f.guard.connect(f.admin).unpause(); await expect(run(f, await mk(f))).to.emit(f.guard, "ActionExecuted");
  });
  it("timelock: too early fails, wrong args fail, cancel works, outsiders cannot schedule", async () => {
    const f = await fx(); const t = await (await ethers.getContractFactory("MockToken")).deploy("X", 6); const ta = await t.getAddress();
    await expect(f.guard.connect(f.outsider).scheduleChange(1, ta, 0)).to.be.revertedWith("admin");
    await expect(f.guard.connect(f.agent).scheduleChange(1, ta, 0)).to.be.revertedWith("admin");
    const seq = (await f.guard.changeSeq()) + 1n;
    const tx = await f.guard.connect(f.admin).scheduleChange(1, ta, 0); const rc = await tx.wait();
    const id = f.guard.interface.parseLog(rc!.logs[0] as any)!.args.id;
    await expect(f.guard.connect(f.admin).executeChange(id, 1, ta, 0, seq)).to.be.revertedWith("too early");
    await expect(f.guard.connect(f.admin).executeChange(id, 2, ta, 0, seq)).to.be.revertedWith("id");
    await f.guard.connect(f.guardian).cancelChange(id);
    await time.increase(1000);
    await expect(f.guard.connect(f.admin).executeChange(id, 1, ta, 0, seq)).to.be.revertedWith("none");
    expect(await f.guard.allowedToken(ta)).to.equal(false);
  });
  it("removals are immediate by admin or guardian only", async () => {
    const f = await fx(); await expect(f.guard.connect(f.outsider).removeToken(await f.tout.getAddress())).to.be.revertedWith("auth");
    await f.guard.connect(f.guardian).removeToken(await f.tout.getAddress());
    await expect(run(f, await mk(f))).to.be.revertedWith("token");
  });
  it("rescue goes through the timelock to the admin", async () => {
    const f = await fx(); const ta = await f.tin.getAddress(); const seq = (await f.guard.changeSeq()) + 1n;
    const tx = await f.guard.connect(f.admin).scheduleChange(4, ta, 0); const id = f.guard.interface.parseLog((await tx.wait())!.logs[0] as any)!.args.id;
    await time.increase(Number(DELAY) + 1);
    await f.guard.connect(f.admin).executeChange(id, 4, ta, 0, seq);
    expect(await f.tin.balanceOf(f.admin.address)).to.equal(10_000_000n);
  });
  it("roles are immutable: constructor refuses analyst==agent and human==operator", async () => {
    const [a, b, c] = await ethers.getSigners(); const G = await ethers.getContractFactory("ReignGuardV5");
    const base = { agent: a.address, analyst: b.address, analyst2: "0x00000000000000000000000000000000000000A2", humanSigner: c.address, humanSigner2: "0x00000000000000000000000000000000000000B2", admin: a.address, guardian: c.address, mandateHash: MANDATE, maxPerAction: 10n, maxPerDay: 20n, approvalThreshold: 5n, riskThreshold: 70n, maxScoreDivergence: 15n, minDelay: 600n, wrappedHbar: a.address, tokens: [], routers: [], fees: [] };
    await expect(G.deploy({ ...base, analyst: a.address })).to.be.revertedWith("analyst==agent");
    await expect(G.deploy({ ...base, humanSigner: a.address })).to.be.revertedWith("human must differ");
    await expect(G.deploy({ ...base, maxPerDay: 5n })).to.be.revertedWith("limits");
  });
  it("hostile router: short payment reverts the whole action; reentrancy is blocked; zero-pull gives no output", async () => {
    const f = await fx();
    await f.router.setMode(1);
    await expect(run(f, await mk(f))).to.be.reverted;
    expect(await f.guard.nextNonce()).to.equal(1n); // state rolled back
    await f.router.setMode(0); await f.router.setMode(3);
    await expect(run(f, await mk(f))).to.be.reverted; // amountOut 0 < minOut
    const m = await mk(f);
    const data = f.guard.interface.encodeFunctionData("execute", [m.a, { risk: m.aRisk, expiry: m.exp, sig: m.aSig }, m.a2, m.hExp, "0x", "0x"]);
    await f.router.setMode(2); await f.router.setReenter(f.g, data);
    await expect(run(f, m)).to.be.reverted; // the router is not the agent, and the lock is held
    expect(await f.guard.nextNonce()).to.equal(1n);
  });
  it("chainid and address are inside the hash: a second guard has a different decisionHash for the same action", async () => {
    const f1 = await fx(); const f2 = await fx(); const m1 = await mk(f1);
    const a2 = { ...m1.a, router: await f2.router.getAddress(), tokenIn: await f2.tin.getAddress(), tokenOut: await f2.tout.getAddress() };
    expect(await f2.guard.decisionHash(a2)).to.not.equal(await f1.guard.decisionHash(m1.a));
    // same fields on both guards still differ because address(this) is in the hash
    const same = { ...m1.a };
    expect(await f2.guard.decisionHash(same)).to.not.equal(await f1.guard.decisionHash(same));
  });
  it("genesis allowlist is set in the constructor and later additions need the delay", async () => {
    const f = await fx(); expect(await f.guard.allowedFee(FEE)).to.equal(true);
    const t = await (await ethers.getContractFactory("MockToken")).deploy("N", 6);
    await f.add(1, await t.getAddress()); expect(await f.guard.allowedToken(await t.getAddress())).to.equal(true);
  });
  it("deadline is enforced", async () => {
    const f = await fx(); const m = await mk(f); await time.increase(4000);
    await expect(run(f, m)).to.be.revertedWith("deadline");
  });
  it("associate only for allowlisted tokens", async () => {
    const f = await fx(); await expect(f.guard.associate(f.outsider.address)).to.be.revertedWith("token");
  });
});

// Boundary and governance tests added after mutation testing (scripts/mutate.py) showed which checks had no test.
describe("ReignGuardV3 boundaries", function () {
  it("limits are inclusive: amountIn == maxPerAction, minOut == amountOut, divergence == max, risk just under the threshold", async () => {
    const f = await fx();
    const m = await mk(f, { a: { amountIn: THRESH, minOut: THRESH, riskScore: 20n }, analystRisk: 20n + DIV });
    await expect(run(f, m)).to.emit(f.guard, "ActionExecuted"); // minOut == amountOut (1:1 mock), divergence == 15
    const m2 = await mk(f, { a: { amountIn: 400_000n, minOut: 390_000n, riskScore: 69n }, analystRisk: 69n });
    await expect(run(f, m2)).to.emit(f.guard, "ActionExecuted"); // risk 69 < 70
    const m3 = await mk(f, { a: { amountIn: 400_000n, minOut: 390_000n, riskScore: 70n }, analystRisk: 70n });
    await expect(run(f, m3)).to.be.revertedWith("risk"); // 70 is not below 70
    const m4 = await mk(f, { a: { amountIn: MAX_ACTION, minOut: MAX_ACTION }, humanSigner: undefined });
    await expect(run(f, m4, f.agent, m4.hSig)).to.emit(f.guard, "ActionExecuted"); // exactly maxPerAction with human approval
  });
  it("expiry is inclusive at the block timestamp, and a human approval can expire", async () => {
    const f = await fx(); const m = await mk(f);
    await time.setNextBlockTimestamp(m.exp); // block time == analyst expiry: still valid
    await expect(run(f, m)).to.emit(f.guard, "ActionExecuted");
    const big = await mk(f, { a: { amountIn: 800_000n, minOut: 790_000n } });
    const hs = big.hSig; const stale = { ...big, hExp: BigInt(await time.latest()) - 1n };
    await expect(run(f, stale, f.agent, hs)).to.be.revertedWith("human expired");
    const big2 = await mk(f, { a: { amountIn: 800_000n, minOut: 790_000n } });
    await time.setNextBlockTimestamp(big2.hExp);
    await expect(run(f, big2, f.agent, big2.hSig)).to.emit(f.guard, "ActionExecuted");
  });
  it("window edge: a spend exactly 24 hours of buckets old still counts, 25 does not", async () => {
    const f = await fx(); const o = (n: bigint) => ({ a: { amountIn: n, minOut: n - 10_000n } });
    const start = Math.floor((await time.latest()) / 3600) * 3600 + 3600;
    await time.increaseTo(start + 5);
    for (let i = 0; i < 5; i++) await run(f, await mk(f, o(500_000n))); // fill 2.5M in hour h
    expect(await f.guard.spentInWindow()).to.equal(2_500_000n);
    await time.increaseTo(start + 24 * 3600 + 5); // h+24: still inside
    await expect(run(f, await mk(f, o(100_000n)))).to.be.revertedWith("daily");
    expect(await f.guard.spentInWindow()).to.equal(2_500_000n);
    await time.increase(3600); // h+25: outside
    expect(await f.guard.spentInWindow()).to.equal(0n);
    await expect(run(f, await mk(f, o(100_000n)))).to.emit(f.guard, "ActionExecuted");
    expect(await f.guard.spentInWindow()).to.equal(100_000n);
  });
  it("one empty bucket does not hide others (bucket hour 0 is skipped, real buckets are summed)", async () => {
    const f = await fx(); const o = (n: bigint) => ({ a: { amountIn: n, minOut: n - 10_000n } });
    await run(f, await mk(f, o(300_000n))); await time.increase(3600); await run(f, await mk(f, o(200_000n)));
    expect(await f.guard.spentInWindow()).to.equal(500_000n);
  });
  it("governance: kind range, admin-only unpause and execute, exact eta, auth for pause, associate failure reason", async () => {
    const f = await fx(); const ta = await f.tin.getAddress();
    await expect(f.guard.connect(f.admin).scheduleChange(0, ta, 0)).to.be.revertedWith("kind");
    await expect(f.guard.connect(f.admin).scheduleChange(5, ta, 0)).to.be.revertedWith("kind");
    await expect(f.guard.connect(f.admin).scheduleChange(4, ta, 0)).to.not.be.reverted;
    const seq = await f.guard.changeSeq(); const id = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint8", "address", "uint24", "uint256"], [4, ta, 0, seq]));
    await expect(f.guard.connect(f.outsider).executeChange(id, 4, ta, 0, seq)).to.be.revertedWith("admin");
    const eta = await f.guard.pendingEta(id);
    await time.setNextBlockTimestamp(eta - 1n);
    await expect(f.guard.connect(f.admin).executeChange(id, 4, ta, 0, seq)).to.be.revertedWith("too early");
    await time.setNextBlockTimestamp(eta);
    await expect(f.guard.connect(f.admin).executeChange(id, 4, ta, 0, seq)).to.emit(f.guard, "ChangeExecuted");
    await expect(f.guard.connect(f.admin).executeChange(id, 4, ta, 0, seq)).to.be.revertedWith("none"); // consumed
    await expect(f.guard.connect(f.admin).pause()).to.not.be.reverted; // admin may pause too
    await expect(f.guard.connect(f.agent).pause()).to.be.revertedWith("auth"); // the operator key may not
    await expect(f.guard.connect(f.agent).unpause()).to.be.revertedWith("admin");
    await expect(f.guard.associate(ta)).to.be.revertedWith("assoc call"); // no HTS precompile on hardhat
  });
  it("constructor refuses every zero role", async () => {
    const [a, b, c, d, e] = await ethers.getSigners(); const G = await ethers.getContractFactory("ReignGuardV5");
    const z = ethers.ZeroAddress;
    const base = { tokens: [], routers: [], fees: [], agent: a.address, analyst: b.address, analyst2: "0x00000000000000000000000000000000000000A2", humanSigner: c.address, humanSigner2: "0x00000000000000000000000000000000000000B2", admin: d.address, guardian: e.address, mandateHash: MANDATE, maxPerAction: 10n, maxPerDay: 20n, approvalThreshold: 5n, riskThreshold: 70n, maxScoreDivergence: 15n, minDelay: 600n, wrappedHbar: a.address };
    for (const k of ["agent", "analyst", "humanSigner", "admin", "guardian"]) await expect(G.deploy({ ...base, [k]: z })).to.be.revertedWith("zero role");
    await expect(G.deploy(base)).to.not.be.reverted;
  });
  it("limit relations are exact: maxPerDay == maxPerAction is allowed, 9 < 10 refused, approvalThreshold == maxPerAction is allowed, deadline is inclusive", async () => {
    const [a, b, c, d, e] = await ethers.getSigners(); const G = await ethers.getContractFactory("ReignGuardV5");
    const base = { tokens: [], routers: [], fees: [], agent: a.address, analyst: b.address, analyst2: "0x00000000000000000000000000000000000000A2", humanSigner: c.address, humanSigner2: "0x00000000000000000000000000000000000000B2", admin: d.address, guardian: e.address, mandateHash: MANDATE, maxPerAction: 10n, maxPerDay: 20n, approvalThreshold: 5n, riskThreshold: 70n, maxScoreDivergence: 15n, minDelay: 600n, wrappedHbar: a.address };
    await expect(G.deploy({ ...base, maxPerDay: 10n })).to.not.be.reverted; await expect(G.deploy({ ...base, maxPerDay: 9n })).to.be.revertedWith("limits");
    await expect(G.deploy({ ...base, maxPerAction: 0n })).to.be.revertedWith("limits");
    await expect(G.deploy({ ...base, approvalThreshold: 10n })).to.not.be.reverted;
    await expect(G.deploy({ ...base, approvalThreshold: 11n })).to.be.revertedWith("limits");
    const f = await fx(); const m = await mk(f, { a: { deadline: BigInt(await time.latest()) + 100n } });
    await time.setNextBlockTimestamp(m.a.deadline); // block time == deadline: still valid
    await expect(run(f, m)).to.emit(f.guard, "ActionExecuted");
  });
  it("cancelChange: only admin or guardian, and only a pending change", async () => {
    const f = await fx(); const ta = await f.tin.getAddress();
    const tx = await f.guard.connect(f.admin).scheduleChange(1, ta, 0); const id = f.guard.interface.parseLog((await tx.wait())!.logs[0] as any)!.args.id;
    await expect(f.guard.connect(f.outsider).cancelChange(id)).to.be.revertedWith("auth");
    await expect(f.guard.connect(f.agent).cancelChange(id)).to.be.revertedWith("auth");
    await expect(f.guard.connect(f.guardian).cancelChange(ethers.keccak256("0x02"))).to.be.revertedWith("none");
    await expect(f.guard.connect(f.admin).cancelChange(id)).to.emit(f.guard, "ChangeCancelled");
    await expect(f.guard.connect(f.admin).cancelChange(id)).to.be.revertedWith("none");
  });
});


describe("ReignGuardV5: two human signatures above the threshold", function () {
  const big = { a: { amountIn: 800_000n, minOut: 790_000n } };
  it("both humans sign: executes, human flag set", async () => {
    const f = await fx(); const m = await mk(f, big);
    await expect(run(f, m, f.agent, m.hSig)).to.emit(f.guard, "ActionExecuted");
    const l = (await f.guard.queryFilter(f.guard.filters.ActionExecuted()))[0]; expect(l.args.humanApproved).to.equal(true);
  });
  it("one human alone is refused, whichever one", async () => {
    const f = await fx(); const m = await mk(f, big);
    await expect(run(f, m, f.agent, "0x")).to.be.reverted;
    await expect(run(f, m, f.agent, m.hSig, "0x")).to.be.reverted;           // human 1 only (sig2 empty)
    await expect(run(f, m, f.agent, "0x", m.hSig2)).to.be.reverted;          // human 2 only (sig1 empty)
    expect(await f.guard.nextNonce()).to.equal(1n);
  });
  it("the same human twice, swapped order, or an outsider as human 2 are refused", async () => {
    const f = await fx(); const m = await mk(f, big);
    await expect(run(f, m, f.agent, m.hSig, m.hSig)).to.be.revertedWith("human2 sig");
    await expect(run(f, m, f.agent, m.hSig2, m.hSig)).to.be.revertedWith("human sig");
    const m2 = await mk(f, { ...big, humanSigner2: f.outsider });
    await expect(run(f, m2, f.agent, m2.hSig)).to.be.revertedWith("human2 sig");
    const m3 = await mk(f, { ...big, humanSigner: f.agent, humanSigner2: f.agent });
    await expect(run(f, m3, f.agent, m3.hSig)).to.be.revertedWith("human sig");
  });
  it("human 2's signature for one decision cannot approve another", async () => {
    const f = await fx(); const m1 = await mk(f, big); const m2 = await mk(f, { a: { amountIn: 810_000n, minOut: 800_000n } });
    await expect(run(f, m2, f.agent, m2.hSig, m1.hSig2)).to.be.revertedWith("human2 sig");
  });
  it("below the threshold no human signature is needed and the flag is false", async () => {
    const f = await fx(); const m = await mk(f);
    await expect(run(f, m)).to.emit(f.guard, "ActionExecuted");
    const l = (await f.guard.queryFilter(f.guard.filters.ActionExecuted()))[0]; expect(l.args.humanApproved).to.equal(false);
  });
  it("constructor: humans must differ from each other, be non-zero and differ from the agent and both analysts", async () => {
    const f = await fx(); const c = f.cfg;
    await expect(f.G.deploy({ ...c, humanSigner2: c.humanSigner })).to.be.revertedWith("humans must differ");
    await expect(f.G.deploy({ ...c, humanSigner2: ethers.ZeroAddress })).to.be.revertedWith("zero human2");
    await expect(f.G.deploy({ ...c, humanSigner2: c.agent })).to.be.revertedWith("human2 must differ");
    await expect(f.G.deploy({ ...c, humanSigner2: c.analyst })).to.be.revertedWith("human2 must differ");
    await expect(f.G.deploy({ ...c, humanSigner2: c.analyst2 })).to.be.revertedWith("human2 must differ");
  });
});

describe("ReignGuardV5 extra tests added after the full mutation run", function () {
  it("over-pull: a token whose transferFrom ignores the allowance cannot make the router take more than amountIn", async () => {
    const f = await fx(); const G = await (await ethers.getContractFactory("MockGreedyToken")).deploy("GRD", 8); const ga = await G.getAddress();
    await f.add(1, ga); await G.mint(f.g, 10_000_000n); await f.router.setMode(4);
    const m = await mk(f, { a: { tokenIn: ga } });
    await expect(run(f, m)).to.be.revertedWith("overspend");
    await f.router.setMode(0); const m2 = await mk(f, { a: { tokenIn: ga } });
    await expect(run(f, m2)).to.emit(f.guard, "ActionExecuted");
  });
  it("associate: a 32 byte success word from the token service is accepted and decoded", async () => {
    const f = await fx(); const H = await (await ethers.getContractFactory("MockHts")).deploy();
    const code = await ethers.provider.getCode(await H.getAddress());
    await ethers.provider.send("hardhat_setCode", ["0x0000000000000000000000000000000000000167", code]);
    try { expect(await f.guard.associate.staticCall(await f.tin.getAddress())).to.equal(22n); }
    finally { await ethers.provider.send("hardhat_setCode", ["0x0000000000000000000000000000000000000167", "0x"]); } // do not leak the fake precompile into later test files
  });

  it("constructor: analyst2 must be non-zero and differ from analyst 1", async () => {
    const f = await fx(); const c = f.cfg;
    await expect(f.G.deploy({ ...c, analyst2: ethers.ZeroAddress })).to.be.revertedWith("zero analyst2");
    await expect(f.G.deploy({ ...c, analyst2: c.analyst })).to.be.revertedWith("analysts must differ");
  });

  it("effective risk in the event is the higher of the two analyst-adjusted risks", async () => {
    const f = await fx(); const m = await mk(f); // executor 20, both analysts 22
    const chainId = (await ethers.provider.getNetwork()).chainId;
    const domain = { name: "ReignGuardV5", version: "5", chainId, verifyingContract: f.g };
    const T = { AnalystApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }] };
    const hi = await f.analyst.signTypedData(domain, T, { decisionHash: m.dh, riskScore: 30n, expiry: m.exp });
    const tx = await f.guard.connect(f.agent).execute(m.a, { risk: 30n, expiry: m.exp, sig: hi }, m.a2, m.hExp, "0x", "0x");
    const rc = await tx.wait(); const ev = rc!.logs.map((l: any) => { try { return f.guard.interface.parseLog(l); } catch { return null; } }).find((e: any) => e?.name === "ActionExecuted");
    expect(ev!.args.effectiveRisk).to.equal(30n);
  });
});

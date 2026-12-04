import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const MANDATE = ethers.keccak256(ethers.toUtf8Bytes("mandate-v2"));
const MAX_ACTION = 1_000_000n, MAX_DAY = 2_500_000n, THRESH = 500_000n, RISK = 70n, DIV = 15n, DELAY = 600n, FEE = 3000;

async function fx(over: any = {}) {
  const [admin, agent, analyst, analyst2, human, guardian, outsider] = await ethers.getSigners();
  const T = await ethers.getContractFactory("MockToken");
  const tin = await T.deploy("WHBAR", 8), tout = await T.deploy("SAUCE", 6);
  const router = await (await ethers.getContractFactory("MockRouter")).deploy();
  const whbar = await T.deploy("WHBARC", 8);
  const G = await ethers.getContractFactory("ReignGuardV4");
  const cfg = { tokens: [await tin.getAddress(), await tout.getAddress()], routers: [await router.getAddress()], fees: [FEE], agent: agent.address, analyst: analyst.address, analyst2: analyst2.address, humanSigner: human.address, admin: admin.address, guardian: guardian.address,
    mandateHash: MANDATE, maxPerAction: MAX_ACTION, maxPerDay: MAX_DAY, approvalThreshold: THRESH, riskThreshold: RISK, maxScoreDivergence: DIV, minDelay: DELAY, wrappedHbar: await whbar.getAddress(), ...over };
  const guard = await G.deploy(cfg); const g = await guard.getAddress();
  await tin.mint(g, 10_000_000n);
  return { admin, agent, analyst, analyst2, human, guardian, outsider, tin, tout, router, guard, g, cfg, G };
}
const AP = [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }];
async function mk(f: any, over: any = {}) {
  const nonce = await f.guard.nextNonce();
  const a = { router: await f.router.getAddress(), tokenIn: await f.tin.getAddress(), tokenOut: await f.tout.getAddress(), fee: FEE, amountIn: 400_000n, minOut: 390_000n, riskScore: 20n, reasoningHash: ethers.keccak256(ethers.toUtf8Bytes("why")), nonce, deadline: BigInt(await time.latest()) + 3600n, ...over.a };
  const dh = await f.guard.decisionHash(a); const chainId = (await ethers.provider.getNetwork()).chainId;
  const domain = { name: "ReignGuardV4", version: "4", chainId, verifyingContract: f.g };
  const exp = BigInt(await time.latest()) + 3000n;
  const ap = async (signer: any, risk: bigint, e: bigint = exp, d: string = dh) => ({ risk, expiry: e, sig: await signer.signTypedData(domain, { AnalystApproval: AP }, { decisionHash: d, riskScore: risk, expiry: e }) });
  const a1 = over.a1 ?? await ap(over.s1 ?? f.analyst, over.r1 ?? 22n, over.e1 ?? exp, over.d1 ?? dh);
  const a2 = over.a2 ?? await ap(over.s2 ?? f.analyst2, over.r2 ?? 25n, over.e2 ?? exp, over.d2 ?? dh);
  const hSig = await f.human.signTypedData(domain, { HumanApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, expiry: exp });
  return { a, dh, a1, a2, hSig, hExp: exp };
}
const run = (f: any, m: any, who?: any, hs = "0x") => f.guard.connect(who ?? f.agent).execute(m.a, m.a1, m.a2, m.hExp, hs);

describe("ReignGuardV4 (2-of-2 analyst quorum, side by side with V3)", function () {
  it("2-of-2: both analysts sign, the swap executes and the event names both", async () => {
    const f = await fx(); const m = await mk(f);
    await expect(run(f, m)).to.emit(f.guard, "ActionExecuted");
    const l = (await f.guard.queryFilter(f.guard.filters.ActionExecuted()))[0];
    expect(l.args.analyst).to.equal(f.analyst.address); expect(l.args.analyst2).to.equal(f.analyst2.address);
    expect(l.args.effectiveRisk).to.equal(25n); // max of executor 20, analyst1 22, analyst2 25
    expect(await f.tout.balanceOf(f.g)).to.equal(400_000n);
  });
  it("1-of-2 reverts: second analyst signature from a stranger, or the first one missing", async () => {
    const f = await fx();
    await expect(run(f, await mk(f, { s2: f.outsider }))).to.be.revertedWith("analyst2 sig");
    await expect(run(f, await mk(f, { s1: f.outsider }))).to.be.revertedWith("analyst1 sig");
  });
  it("one key cannot sign twice: the same analyst signature in both slots reverts", async () => {
    const f = await fx(); const m = await mk(f); m.a2 = { ...m.a1 };
    await expect(run(f, m)).to.be.revertedWith("analyst2 sig");
    const m2 = await mk(f, { s1: f.analyst2 });
    await expect(run(f, m2)).to.be.revertedWith("analyst1 sig");
  });
  it("each analyst approval is bound to this decision, not another one", async () => {
    const f = await fx(); const other = ethers.keccak256(ethers.toUtf8Bytes("other"));
    await expect(run(f, await mk(f, { d2: other }))).to.be.revertedWith("analyst2 sig");
    await expect(run(f, await mk(f, { d1: other }))).to.be.revertedWith("analyst1 sig");
  });
  it("expiry, divergence and risk are checked for the second analyst too", async () => {
    const f = await fx();
    await expect(run(f, await mk(f, { e2: BigInt(await time.latest()) - 1n }))).to.be.revertedWith("analyst expired");
    await expect(run(f, await mk(f, { r2: 60n }))).to.be.revertedWith("divergence");
    await expect(run(f, await mk(f, { a: { riskScore: 66n }, r1: 66n, r2: 70n }))).to.be.revertedWith("risk");
  });
  it("replay still reverts, only the agent can call, human threshold still applies", async () => {
    const f = await fx(); const m = await mk(f); await run(f, m);
    await expect(run(f, m)).to.be.revertedWith("nonce");
    const m2 = await mk(f); await expect(run(f, m2, f.outsider)).to.be.revertedWith("not agent");
    const big = await mk(f, { a: { amountIn: 600_000n, minOut: 590_000n } });
    await expect(run(f, big)).to.be.revertedWith("human sig");
    await expect(run(f, big, undefined, big.hSig)).to.emit(f.guard, "ActionExecuted");
  });
  it("constructor: analysts must differ, neither may be the agent, the human must differ from both", async () => {
    const f = await fx();
    await expect(f.G.deploy({ ...f.cfg, analyst2: f.analyst.address })).to.be.revertedWith("analysts must differ");
    await expect(f.G.deploy({ ...f.cfg, analyst2: f.agent.address })).to.be.revertedWith("analyst==agent");
    await expect(f.G.deploy({ ...f.cfg, analyst2: ethers.ZeroAddress })).to.be.revertedWith("zero analyst2");
    await expect(f.G.deploy({ ...f.cfg, humanSigner: f.analyst2.address })).to.be.revertedWith("human must differ");
  });
  it("boundaries: divergence exactly at the limit passes, one above reverts; amount exactly at the human threshold needs no human", async () => {
    const f = await fx();
    await expect(run(f, await mk(f, { a: { riskScore: 20n }, r1: 35n, r2: 35n }))).to.emit(f.guard, "ActionExecuted");
    await expect(run(f, await mk(f, { a: { riskScore: 20n }, r1: 21n, r2: 36n }))).to.be.revertedWith("divergence");
    await expect(run(f, await mk(f, { a: { amountIn: THRESH, minOut: THRESH - 10_000n } }))).to.emit(f.guard, "ActionExecuted");
  });
  it("analyst approval is valid up to and including its expiry second", async () => {
    const f = await fx(); const m = await mk(f);
    const t = BigInt(await time.latest()) + 5n; const m2 = await mk(f, { e1: t, e2: t });
    await time.setNextBlockTimestamp(t); await expect(run(f, m2)).to.emit(f.guard, "ActionExecuted");
    void m;
  });
  it("constructor limits and roles: zero roles and inconsistent limits revert; equal limits are allowed", async () => {
    const f = await fx();
    await expect(f.G.deploy({ ...f.cfg, guardian: ethers.ZeroAddress })).to.be.revertedWith("zero role");
    await expect(f.G.deploy({ ...f.cfg, agent: ethers.ZeroAddress })).to.be.revertedWith("zero role");
    await expect(f.G.deploy({ ...f.cfg, analyst: ethers.ZeroAddress })).to.be.revertedWith("zero role");
    await expect(f.G.deploy({ ...f.cfg, maxPerAction: 0n })).to.be.revertedWith("limits");
    await expect(f.G.deploy({ ...f.cfg, maxPerDay: MAX_ACTION - 1n })).to.be.revertedWith("limits");
    await expect(f.G.deploy({ ...f.cfg, approvalThreshold: MAX_ACTION + 1n })).to.be.revertedWith("limits");
    await f.G.deploy({ ...f.cfg, maxPerDay: MAX_ACTION, approvalThreshold: MAX_ACTION });
  });
});

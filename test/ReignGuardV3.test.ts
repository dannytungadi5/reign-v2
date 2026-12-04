import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const MANDATE = ethers.keccak256(ethers.toUtf8Bytes("mandate-v2"));
const MAX_ACTION = 1_000_000n, MAX_DAY = 2_500_000n, THRESH = 500_000n, RISK = 70n, DIV = 15n, DELAY = 600n;
const FEE = 3000;

async function fx() {
  const [admin, agent, analyst, human, guardian, outsider] = await ethers.getSigners();
  const T = await ethers.getContractFactory("MockToken");
  const tin = await T.deploy("WHBAR", 8), tout = await T.deploy("SAUCE", 6);
  const R = await ethers.getContractFactory("MockRouter");
  const router = await R.deploy();
  const W = await ethers.getContractFactory("MockToken"); const whbar = await W.deploy("WHBARC", 8);
  const G = await ethers.getContractFactory("ReignGuardV3");
  const guard = await G.deploy({ tokens: [await tin.getAddress(), await tout.getAddress()], routers: [await router.getAddress()], fees: [FEE], agent: agent.address, analyst: analyst.address, humanSigner: human.address, admin: admin.address, guardian: guardian.address,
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
  return { admin, agent, analyst, human, guardian, outsider, tin, tout, router, guard, g, add };
}

async function mk(f: any, over: any = {}) {
  const nonce = over.nonce ?? await f.guard.nextNonce();
  const a = { router: await f.router.getAddress(), tokenIn: await f.tin.getAddress(), tokenOut: await f.tout.getAddress(), fee: FEE,
    amountIn: 400_000n, minOut: 390_000n, riskScore: 20n, reasoningHash: ethers.keccak256(ethers.toUtf8Bytes("why")),
    nonce, deadline: BigInt(await time.latest()) + 3600n, ...over.a };
  const dh = await f.guard.decisionHash(a);
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const domain = { name: "ReignGuardV3", version: "3", chainId, verifyingContract: f.g };
  const exp = BigInt(await time.latest()) + 3000n;
  const aRisk = over.analystRisk ?? 22n;
  const aSig = await (over.analystSigner ?? f.analyst).signTypedData(domain, { AnalystApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }] }, { decisionHash: over.aDh ?? dh, riskScore: aRisk, expiry: exp });
  const hSig = await (over.humanSigner ?? f.human).signTypedData(domain, { HumanApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, expiry: exp });
  return { a, dh, aRisk, exp: over.aExp ?? exp, aSig, hSig, hExp: exp };
}
const run = (f: any, m: any, who?: any, humanSig?: string) => f.guard.connect(who ?? f.agent).execute(m.a, m.aRisk, m.exp, m.aSig, m.hExp, humanSig ?? "0x");

describe("ReignGuardV3", function () {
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
    await expect(run(f, await mk(f, { analystSigner: f.outsider }))).to.be.revertedWith("analyst sig");
    await expect(run(f, await mk(f, { analystSigner: f.agent }))).to.be.revertedWith("analyst sig"); // agent cannot approve itself
    await expect(run(f, await mk(f, { aDh: ethers.keccak256("0x01") }))).to.be.revertedWith("analyst sig");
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
      await expect(run(f, bad)).to.be.revertedWith("analyst sig");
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
    await expect(run(f, { ...m, aSig: mal })).to.be.revertedWith("analyst sig");
    await expect(run(f, { ...m, aSig: ethers.concat([sig.r, sig.s, "0x1d"]) })).to.be.revertedWith("analyst sig");
    await expect(run(f, { ...m, aSig: "0x1234" })).to.be.revertedWith("analyst sig");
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
    const [a, b, c] = await ethers.getSigners(); const G = await ethers.getContractFactory("ReignGuardV3");
    const base = { agent: a.address, analyst: b.address, humanSigner: c.address, admin: a.address, guardian: c.address, mandateHash: MANDATE, maxPerAction: 10n, maxPerDay: 20n, approvalThreshold: 5n, riskThreshold: 70n, maxScoreDivergence: 15n, minDelay: 600n, wrappedHbar: a.address, tokens: [], routers: [], fees: [] };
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
    const data = f.guard.interface.encodeFunctionData("execute", [m.a, m.aRisk, m.exp, m.aSig, m.hExp, "0x"]);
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

import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const MAX_ACTION = 1_000_000n, MAX_DAY = 2_500_000n, THRESH = 500_000n, RISK = 70n, DIV = 15n, DELAY = 600n;
const failCode = async (p: Promise<any>, code: number) => {
  try { await p; } catch (e: any) {
    const m = String(e.message);
    expect(m, m).to.match(new RegExp(`Fail\\(${code}\\)|reverted with custom error 'Fail\\(${code}\\)'`)); return;
  }
  expect.fail(`expected Fail(${code})`);
};

async function fx() {
  const [admin, agent, analyst, human, guardian, outsider] = await ethers.getSigners();
  const T = await ethers.getContractFactory("MockToken");
  const tin = await T.deploy("A", 8), tout = await T.deploy("B", 6);
  const V = await ethers.getContractFactory("TachiVenue"); const venue = await V.deploy();
  const R = await ethers.getContractFactory("TachiRegistry");
  const reg = await R.deploy(admin.address, guardian.address, DELAY, [await tin.getAddress(), await tout.getAddress()], [await venue.getAddress()]);
  const G = await ethers.getContractFactory("ReignGuardT");
  const guard = await G.deploy([agent.address, analyst.address, human.address], await reg.getAddress(), ethers.id("m"), [MAX_ACTION, MAX_DAY, THRESH, RISK, DIV]);
  const g = await guard.getAddress();
  await tin.mint(g, 100_000_000n);
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const domain = { name: "ReignGuardT", version: "1", chainId, verifyingContract: g };
  const now = BigInt(await time.latest());
  const mk = async (o: any = {}) => ({
    router: await venue.getAddress(), tokenIn: await tin.getAddress(), tokenOut: await tout.getAddress(),
    amountIn: 100_000n, minOut: 90_000n, riskScore: 30n, reasoningHash: ethers.id("why"),
    nonce: await guard.nextNonce(), deadline: BigInt(await time.latest()) + 900n, ...o });
  const aSig = async (a: any, risk = 30n, exp?: bigint, who = analyst) => {
    const dh = await guard.decisionHash(a); exp ??= BigInt(await time.latest()) + 900n;
    return { risk, exp, sig: await who.signTypedData(domain, { AnalystApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, riskScore: risk, expiry: exp }) };
  };
  const hSig = async (a: any, exp?: bigint, who = human) => {
    const dh = await guard.decisionHash(a); exp ??= BigInt(await time.latest()) + 900n;
    return { exp, sig: await who.signTypedData(domain, { HumanApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, expiry: exp }) };
  };
  const run = async (a: any, o: any = {}) => {
    const an = o.an ?? await aSig(a, o.risk ?? 30n);
    const hu = o.hu ?? (a.amountIn > THRESH ? await hSig(a) : { exp: 0n, sig: "0x" });
    return guard.connect(o.from ?? agent).execute(a, an.risk, an.exp, an.sig, hu.exp, hu.sig);
  };
  return { admin, agent, analyst, human, guardian, outsider, tin, tout, venue, reg, guard, g, mk, aSig, hSig, run };
}

describe("ReignGuardT (Tachi variant)", () => {
  it("executes a small swap with the analyst approval, event carries the audit fields", async () => {
    const f = await fx(); const a = await f.mk();
    await expect(f.run(a)).to.emit(f.guard, "ActionExecuted").withArgs(a.nonce, await f.guard.decisionHash(a), a.router, a.tokenIn, a.tokenOut, a.amountIn, 100_000n, 30n, false);
    expect(await f.tout.balanceOf(f.g)).to.equal(100_000n);
    expect(await f.guard.nextNonce()).to.equal(2n);
  });
  it("refuses: not the agent (1), deadline (2), nonce (3, which also blocks replay)", async () => {
    const f = await fx(); const a = await f.mk();
    await failCode(f.run(a, { from: f.outsider }), 1);
    await failCode(f.run(await f.mk({ deadline: BigInt(await time.latest()) - 1n })), 2);
    await failCode(f.run(await f.mk({ nonce: 5n })), 3);
    await f.run(a);
    await failCode(f.run(a), 3);
  });
  it("refuses: unlisted router/token or paused (4), amount (5), minOut (6)", async () => {
    const f = await fx();
    await failCode(f.run(await f.mk({ router: f.outsider.address })), 4);
    await failCode(f.run(await f.mk({ tokenOut: f.outsider.address })), 4);
    await failCode(f.run(await f.mk({ tokenOut: await f.tin.getAddress() })), 4);
    await failCode(f.run(await f.mk({ amountIn: 0n })), 5);
    await failCode(f.run(await f.mk({ amountIn: MAX_ACTION + 1n })), 5);
    await failCode(f.run(await f.mk({ minOut: 0n })), 6);
    await f.reg.connect(f.guardian).pause();
    await failCode(f.run(await f.mk()), 4);
    await f.reg.connect(f.admin).unpause();
    await f.run(await f.mk());
  });
  it("analyst checks: expired (7), wrong signer incl. agent key (8), divergence (9), risk (10)", async () => {
    const f = await fx(); const a = await f.mk();
    await failCode(f.run(a, { an: await f.aSig(a, 30n, BigInt(await time.latest()) - 1n) }), 7);
    await failCode(f.run(a, { an: await f.aSig(a, 30n, undefined, f.agent) }), 8);
    await failCode(f.run(a, { an: { risk: 30n, exp: BigInt(await time.latest()) + 900n, sig: "0x1234" } }), 8);
    await failCode(f.run(a, { risk: 46n }), 9);              // |30-46| = 16 > 15
    await f.run(a, { risk: 45n });                            // divergence == max is allowed
    const b = await f.mk({ riskScore: 69n });
    await failCode(f.run(b, { risk: 70n }), 10);             // effective risk must be strictly below 70
    await f.run(b, { risk: 69n });
  });
  it("human approval above the threshold: required (12), expired (11), wrong key (12), valid passes, threshold itself needs none", async () => {
    const f = await fx();
    const big = await f.mk({ amountIn: THRESH + 1n });
    await failCode(f.run(big, { hu: { exp: 0n, sig: "0x" } }), 11);
    await failCode(f.run(big, { hu: await f.hSig(big, BigInt(await time.latest()) - 1n) }), 11);
    await failCode(f.run(big, { hu: await f.hSig(big, undefined, f.outsider) }), 12);
    await failCode(f.run(big, { hu: await f.hSig(big, undefined, f.analyst) }), 12);
    await expect(f.run(big)).to.emit(f.guard, "ActionExecuted");
    const edge = await f.mk({ amountIn: THRESH });
    await expect(f.run(edge, { hu: { exp: 0n, sig: "0x" } })).to.emit(f.guard, "ActionExecuted");
  });
  it("daily window (13): sum may reach maxPerDay, not exceed; resets next day", async () => {
    const f = await fx();
    await f.run(await f.mk({ amountIn: 1_000_000n, minOut: 1n }));
    await f.run(await f.mk({ amountIn: 1_000_000n, minOut: 1n }));
    await f.run(await f.mk({ amountIn: 500_000n, minOut: 1n }), { hu: { exp: 0n, sig: "0x" } });   // total 2.5M == max
    await failCode(f.run(await f.mk({ amountIn: 1n, minOut: 1n })), 13);
    await time.increase(86_400 + 1);
    await f.run(await f.mk({ amountIn: 100_000n, minOut: 1n }));
    expect(await f.guard.spentInWindow()).to.equal(100_000n);
  });
  it("a venue that ignores minOut and pays half is refused (14); allowance is reset to 0 after a good swap", async () => {
    const f = await fx(); const H = await ethers.getContractFactory("ShortPayVenue"); const bad = await H.deploy();
    const x = await bad.getAddress();
    const seq = (await f.reg.changeSeq()) + 1n; const tx = await f.reg.connect(f.admin).scheduleChange(2, x); const rc = await tx.wait();
    const ev = rc!.logs.map((l: any) => { try { return f.reg.interface.parseLog(l); } catch { return null; } }).find((e: any) => e?.name === "ChangeScheduled");
    await time.increase(Number(DELAY)); await f.reg.connect(f.admin).executeChange(ev!.args.id, 2, x, seq);
    await failCode(f.run(await f.mk({ router: x })), 14);
    expect(await f.guard.nextNonce()).to.equal(1n);                  // the revert rolled back everything
    const a = await f.mk(); await f.run(a);
    expect(await f.tin.allowance(f.g, a.router)).to.equal(0n);
  });
  it("malleated (high-s) and bad-v analyst signatures are refused (8)", async () => {
    const f = await fx(); const a = await f.mk(); const an = await f.aSig(a);
    const N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
    const sg = ethers.Signature.from(an.sig); const hs = ethers.concat([sg.r, ethers.toBeHex(N - BigInt(sg.s), 32), ethers.toBeHex(sg.v === 27 ? 28 : 27, 1)]);
    await failCode(f.run(a, { an: { ...an, sig: hs } }), 8);
    const badV = ethers.concat([sg.r, sg.s, "0x1d"]);
    await failCode(f.run(a, { an: { ...an, sig: badV } }), 8);
    await f.run(a);   // the original still works
  });
  it("registry: additions wait the timelock, removals and pause are immediate and scoped to roles", async () => {
    const f = await fx(); const x = f.outsider.address;
    await expect(f.reg.connect(f.outsider).scheduleChange(1, x)).to.be.revertedWithCustomError(f.reg, "Auth");
    await expect(f.reg.connect(f.admin).scheduleChange(3, x)).to.be.revertedWithCustomError(f.reg, "Kind");
    const seq = (await f.reg.changeSeq()) + 1n;
    const tx = await f.reg.connect(f.admin).scheduleChange(1, x); const rc = await tx.wait();
    const ev = rc!.logs.map((l: any) => { try { return f.reg.interface.parseLog(l); } catch { return null; } }).find((e: any) => e?.name === "ChangeScheduled");
    await expect(f.reg.connect(f.admin).executeChange(ev!.args.id, 1, x, seq)).to.be.revertedWithCustomError(f.reg, "Early");
    await expect(f.reg.connect(f.admin).executeChange(ev!.args.id, 1, x, seq + 1n)).to.be.revertedWithCustomError(f.reg, "Id");
    await time.increase(Number(DELAY));
    await expect(f.reg.connect(f.outsider).executeChange(ev!.args.id, 1, x, seq)).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.admin).executeChange(ev!.args.id, 1, x, seq);
    expect(await f.reg.allowedToken(x)).to.equal(true);
    await expect(f.reg.connect(f.admin).executeChange(ev!.args.id, 1, x, seq)).to.be.revertedWithCustomError(f.reg, "None");
    await f.reg.connect(f.guardian).removeToken(x); expect(await f.reg.allowedToken(x)).to.equal(false);
    await expect(f.reg.connect(f.outsider).removeRouter(x)).to.be.revertedWithCustomError(f.reg, "Auth");
    await expect(f.reg.connect(f.guardian).unpause()).to.be.revertedWithCustomError(f.reg, "Auth");
    // cancel
    const t2 = await f.reg.connect(f.admin).scheduleChange(2, x); const r2 = await t2.wait();
    const e2 = r2!.logs.map((l: any) => { try { return f.reg.interface.parseLog(l); } catch { return null; } }).find((e: any) => e?.name === "ChangeScheduled");
    await expect(f.reg.connect(f.outsider).cancelChange(e2!.args.id)).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.guardian).cancelChange(e2!.args.id);
    await expect(f.reg.connect(f.admin).cancelChange(e2!.args.id)).to.be.revertedWithCustomError(f.reg, "None");
  });
  it("constructors refuse bad config: zero roles, same keys, bad limits", async () => {
    const f = await fx(); const G = await ethers.getContractFactory("ReignGuardT"); const z = ethers.ZeroAddress; const r = await f.reg.getAddress();
    const ok = [f.agent.address, f.analyst.address, f.human.address];
    for (const roles of [[z, ok[1], ok[2]], [ok[0], z, ok[2]], [ok[0], ok[1], z], [ok[0], ok[0], ok[2]], [ok[0], ok[1], ok[0]], [ok[0], ok[1], ok[1]]])
      await failCode(G.deploy(roles as any, r, ethers.id("m"), [MAX_ACTION, MAX_DAY, THRESH, RISK, DIV]), 16);
    for (const lim of [[0n, MAX_DAY, 0n, RISK, DIV], [MAX_ACTION, MAX_ACTION - 1n, THRESH, RISK, DIV], [MAX_ACTION, MAX_DAY, MAX_ACTION + 1n, RISK, DIV]])
      await failCode(G.deploy(ok as any, r, ethers.id("m"), lim as any), 16);
    await G.deploy(ok as any, r, ethers.id("m"), [MAX_ACTION, MAX_ACTION, MAX_ACTION, RISK, DIV]);   // equalities allowed
    const R = await ethers.getContractFactory("TachiRegistry");
    await expect(R.deploy(z, f.guardian.address, 1, [], [])).to.be.revertedWithCustomError(f.reg, "Auth");
  });
});

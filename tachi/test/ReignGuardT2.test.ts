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

async function fx(hc?: bigint) {
  const [admin, agent, analyst, human, guardian, outsider] = await ethers.getSigners();
  const T = await ethers.getContractFactory("MockToken");
  const tin = await T.deploy("A", 8), tout = await T.deploy("B", 6);
  const V = await ethers.getContractFactory("TachiVenue"); const venue = await V.deploy();
  const n = await ethers.provider.getTransactionCount(admin.address);   // approvals n, window n+1, registry n+2, guard n+3
  const guardAddr = ethers.getCreateAddress({ from: admin.address, nonce: n + 3 });
  const appr = hc ? await (await ethers.getContractFactory("ApprovalsHumanChainT")).deploy(analyst.address, human.address, RISK, DIV, hc) : await (await ethers.getContractFactory("ApprovalsT")).deploy(analyst.address, human.address, RISK, DIV);
  const win = await (await ethers.getContractFactory("SpendWindowT")).deploy(guardAddr, MAX_DAY);
  const reg = await (await ethers.getContractFactory("TachiRegistry2")).deploy(admin.address, guardian.address, guardAddr, DELAY, [await tin.getAddress(), await tout.getAddress()], [await venue.getAddress()]);
  const guard = await (await ethers.getContractFactory("ReignGuardT2")).deploy(agent.address, await reg.getAddress(), await appr.getAddress(), await win.getAddress(), ethers.id("m"), MAX_ACTION, THRESH);
  const g = await guard.getAddress();
  if (g !== guardAddr) throw new Error("predicted guard address mismatch");
  await tin.mint(g, 100_000_000n);
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const domain = { name: "ReignGuardT2", version: "1", chainId, verifyingContract: g };
  const mk = async (o: any = {}) => ({
    router: await venue.getAddress(), tokenIn: await tin.getAddress(), tokenOut: await tout.getAddress(),
    amountIn: 100_000n, minOut: 90_000n, riskScore: 30n, reasoningHash: ethers.id("why"),
    nonce: await guard.nextNonce(), deadline: BigInt(await time.latest()) + 900n, ...o });
  const aSig = async (a: any, risk = 30n, exp?: bigint, who = analyst) => {
    const dh = await guard.decisionHash(a); exp ??= BigInt(await time.latest()) + 900n;
    return { risk, exp, sig: await who.signTypedData(domain, { AnalystApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, riskScore: risk, expiry: exp }) };
  };
  const hSig = async (a: any, exp?: bigint, who = human) => {
    const dom2 = hc ? { ...domain, chainId: hc } : domain;
    const dh = await guard.decisionHash(a); exp ??= BigInt(await time.latest()) + 900n;
    return { exp, sig: await who.signTypedData(dom2, { HumanApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, expiry: exp }) };
  };
  const run = async (a: any, o: any = {}) => {
    const an = o.an ?? await aSig(a, o.risk ?? 30n);
    const hu = o.hu ?? (a.amountIn > THRESH ? await hSig(a) : { exp: 0n, sig: "0x" });
    return guard.connect(o.from ?? agent).execute(a, an.risk, an.exp, an.sig, hu.exp, hu.sig);
  };
  const sched = async (kind: number, x: string) => {
    const seq = (await reg.changeSeq()) + 1n; const tx = await reg.connect(admin).scheduleChange(kind, x); const rc = await tx.wait();
    const ev = rc!.logs.map((l: any) => { try { return reg.interface.parseLog(l); } catch { return null; } }).find((e: any) => e?.name === "ChangeScheduled");
    return { id: ev!.args.id as string, seq };
  };
  return { admin, agent, analyst, human, guardian, outsider, tin, tout, venue, reg, guard, appr, win, g, mk, aSig, hSig, run, sched };
}

describe("ReignGuardT2 (Regent-Tachi, split contracts)", () => {
  it("executes a small swap, event carries the audit fields", async () => {
    const f = await fx(); const a = await f.mk();
    await expect(f.run(a)).to.emit(f.guard, "ActionExecuted").withArgs(a.nonce, await f.guard.decisionHash(a), a.router, a.tokenIn, a.tokenOut, a.amountIn, 100_000n, 30n, false);
    expect(await f.tout.balanceOf(f.g)).to.equal(100_000n);
    expect(await f.win.spentInWindow()).to.equal(100_000n);
  });
  it("refuses: not agent (1), deadline (2), nonce (3, also blocks replay)", async () => {
    const f = await fx(); const a = await f.mk();
    await failCode(f.run(a, { from: f.outsider }), 1);
    await failCode(f.run(await f.mk({ deadline: BigInt(await time.latest()) - 1n })), 2);
    await failCode(f.run(await f.mk({ nonce: 5n })), 3);
    const an = await f.aSig(a); await f.run(a, { an }); await failCode(f.run(a, { an }), 3);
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
    await f.reg.connect(f.admin).unpause(); await f.run(await f.mk());
  });
  it("analyst checks: expired (7), wrong signer incl. agent key (8), divergence (9), risk (10)", async () => {
    for (const hc of [undefined, 11155111n]) { /* both approvals variants */ const f = await fx(hc); const a = await f.mk();
    await failCode(f.run(a, { an: await f.aSig(a, 30n, BigInt(await time.latest()) - 1n) }), 7);
    await failCode(f.run(a, { an: await f.aSig(a, 30n, undefined, f.outsider) }), 8);
    await failCode(f.run(a, { an: await f.aSig(a, 30n, undefined, f.agent) }), 8);
    await failCode(f.run(a, { an: { risk: 30n, exp: BigInt(await time.latest()) + 900n, sig: "0x1234" } }), 8);
    await failCode(f.run(a, { risk: 46n }), 9);
    await f.run(a, { risk: 45n });
    const b = await f.mk({ riskScore: 69n });
    await failCode(f.run(b, { risk: 70n }), 10);
    await f.run(b, { risk: 69n }); }
  });
  it("malleated (high-s) and bad-v signatures are refused (8)", async () => {
    for (const hc of [undefined, 11155111n]) { /* both approvals variants */ const f = await fx(hc); const a = await f.mk(); const an = await f.aSig(a);
    const N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141n;
    const sg = ethers.Signature.from(an.sig); const hs = ethers.concat([sg.r, ethers.toBeHex(N - BigInt(sg.s), 32), ethers.toBeHex(sg.v === 27 ? 28 : 27, 1)]);
    await failCode(f.run(a, { an: { ...an, sig: hs } }), 8);
    await failCode(f.run(a, { an: { ...an, sig: ethers.concat([sg.r, sg.s, "0x1d"]) } }), 8);
    await f.run(a); }
  });
  it("a signature for another guard address does not verify (domain binds the guard)", async () => {
    for (const hc of [undefined, 11155111n]) { /* both approvals variants */ const f = await fx(hc); const a = await f.mk(); const dh = await f.guard.decisionHash(a);
    const chainId = (await ethers.provider.getNetwork()).chainId;
    const bad = await f.analyst.signTypedData({ name: "ReignGuardT2", version: "1", chainId, verifyingContract: f.outsider.address }, { AnalystApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "riskScore", type: "uint256" }, { name: "expiry", type: "uint256" }] }, { decisionHash: dh, riskScore: 30n, expiry: BigInt(await time.latest()) + 900n });
    await failCode(f.run(a, { an: { risk: 30n, exp: BigInt(await time.latest()) + 900n, sig: bad } }), 8); }
  });
  it("human approval above the threshold: required (11/12), expired (11), wrong key (12), valid passes, threshold itself needs none", async () => {
    for (const hc of [undefined, 11155111n]) { /* both approvals variants */ const f = await fx(hc); const big = await f.mk({ amountIn: THRESH + 1n });
    await failCode(f.run(big, { hu: { exp: 0n, sig: "0x" } }), 11);
    await failCode(f.run(big, { hu: await f.hSig(big, BigInt(await time.latest()) - 1n) }), 11);
    await failCode(f.run(big, { hu: await f.hSig(big, undefined, f.outsider) }), 12);
    await failCode(f.run(big, { hu: await f.hSig(big, undefined, f.analyst) }), 12);
    await failCode(f.run(big, { hu: { exp: BigInt(await time.latest()) + 900n, sig: "0x12" } }), 12);
    await expect(f.run(big)).to.emit(f.guard, "ActionExecuted");
    const edge = await f.mk({ amountIn: THRESH });
    await expect(f.run(edge, { hu: { exp: 0n, sig: "0x" } })).to.emit(f.guard, "ActionExecuted"); }
  });
  it("25-bucket window (13): sum may reach maxPerDay, not exceed; old buckets age out hour by hour", async () => {
    const f = await fx();
    await f.run(await f.mk({ amountIn: 1_000_000n, minOut: 1n }));
    await time.increase(3600 * 6);
    await f.run(await f.mk({ amountIn: 1_000_000n, minOut: 1n }));
    await f.run(await f.mk({ amountIn: 500_000n, minOut: 1n }), { hu: { exp: 0n, sig: "0x" } });   // total 2.5M == max
    expect(await f.win.spentInWindow()).to.equal(2_500_000n);
    await failCode(f.run(await f.mk({ amountIn: 1n, minOut: 1n })), 13);
    await time.increase(3600 * 19);                                  // first 1M is now older than 24 hourly buckets
    expect(await f.win.spentInWindow()).to.equal(1_500_000n);
    await f.run(await f.mk({ amountIn: 1_000_000n, minOut: 1n }));
    await failCode(f.run(await f.mk({ amountIn: 1n, minOut: 1n })), 13);
    await time.increase(3600 * 30);
    expect(await f.win.spentInWindow()).to.equal(0n);
  });
  it("window.spend is guard-only (1)", async () => {
    const f = await fx(); await failCode(f.win.connect(f.outsider).spend(1n), 1);
  });
  it("a venue that pays half is refused (14); allowance reset to 0 after a good swap", async () => {
    const f = await fx(); const bad = await (await ethers.getContractFactory("ShortPayVenue")).deploy(); const x = await bad.getAddress();
    const s = await f.sched(2, x); await time.increase(Number(DELAY)); await f.reg.connect(f.admin).executeChange(s.id, 2, x, s.seq);
    await failCode(f.run(await f.mk({ router: x })), 14);
    expect(await f.guard.nextNonce()).to.equal(1n);
    const a = await f.mk(); await f.run(a);
    expect(await f.tin.allowance(f.g, a.router)).to.equal(0n);
  });
  it("a token that over-pulls is refused (15)", async () => {
    const f = await fx(); const G = await ethers.getContractFactory("GreedyToken"); const gt = await G.deploy(); const x = await gt.getAddress();
    const s = await f.sched(1, x); await time.increase(Number(DELAY)); await f.reg.connect(f.admin).executeChange(s.id, 1, x, s.seq);
    await gt.mint(f.g, 1_000_000n);
    await failCode(f.run(await f.mk({ tokenIn: x })), 15);
  });
  it("reentrancy: a venue that calls execute again is stopped by the lock (17)", async () => {
    const f = await fx(); const R = await (await ethers.getContractFactory("ReenterVenue")).deploy(); const x = await R.getAddress();
    const s = await f.sched(2, x); await time.increase(Number(DELAY)); await f.reg.connect(f.admin).executeChange(s.id, 2, x, s.seq);
    await failCode(f.run(await f.mk({ router: x })), 17);
  });
  it("rescue: only through the registry timelock, only to admin; direct calls refused (1)", async () => {
    const f = await fx(); const tk = await f.tin.getAddress();
    await failCode(f.guard.connect(f.admin).rescue(tk, f.admin.address), 1);
    await failCode(f.guard.connect(f.outsider).rescue(tk, f.outsider.address), 1);
    await expect(f.reg.connect(f.outsider).scheduleChange(3, tk)).to.be.revertedWithCustomError(f.reg, "Auth");
    const s = await f.sched(3, tk);
    await expect(f.reg.connect(f.admin).executeChange(s.id, 3, tk, s.seq)).to.be.revertedWithCustomError(f.reg, "Early");
    await time.increase(Number(DELAY));
    const before = await f.tin.balanceOf(f.admin.address);
    await expect(f.reg.connect(f.admin).executeChange(s.id, 3, tk, s.seq)).to.emit(f.guard, "Rescued").withArgs(tk, f.admin.address, 100_000_000n);
    expect(await f.tin.balanceOf(f.admin.address)).to.equal(before + 100_000_000n);
    expect(await f.tin.balanceOf(f.g)).to.equal(0n);
    await expect(f.reg.connect(f.admin).executeChange(s.id, 3, tk, s.seq)).to.be.revertedWithCustomError(f.reg, "None");
    const s2 = await f.sched(3, tk); await f.reg.connect(f.guardian).cancelChange(s2.id); await time.increase(Number(DELAY));
    await expect(f.reg.connect(f.admin).executeChange(s2.id, 3, tk, s2.seq)).to.be.revertedWithCustomError(f.reg, "None");
  });
  it("registry: additions wait the timelock, removals and pause immediate and role scoped", async () => {
    const f = await fx(); const x = f.outsider.address;
    await expect(f.reg.connect(f.admin).scheduleChange(0, x)).to.be.revertedWithCustomError(f.reg, "Kind");
    await expect(f.reg.connect(f.admin).scheduleChange(4, x)).to.be.revertedWithCustomError(f.reg, "Kind");
    const s = await f.sched(1, x);
    await expect(f.reg.connect(f.admin).executeChange(s.id, 1, x, s.seq)).to.be.revertedWithCustomError(f.reg, "Early");
    await expect(f.reg.connect(f.admin).executeChange(s.id, 1, x, s.seq + 1n)).to.be.revertedWithCustomError(f.reg, "Id");
    await time.increase(Number(DELAY));
    await expect(f.reg.connect(f.outsider).executeChange(s.id, 1, x, s.seq)).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.admin).executeChange(s.id, 1, x, s.seq);
    expect(await f.reg.allowedToken(x)).to.equal(true);
    await expect(f.reg.connect(f.outsider).removeToken(x)).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.guardian).removeToken(x); expect(await f.reg.allowedToken(x)).to.equal(false);
    const r = await f.sched(2, x); await time.increase(Number(DELAY)); await f.reg.connect(f.admin).executeChange(r.id, 2, x, r.seq);
    await expect(f.reg.connect(f.outsider).removeRouter(x)).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.admin).removeRouter(x); expect(await f.reg.allowedRouter(x)).to.equal(false);
    await expect(f.reg.connect(f.outsider).pause()).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.guardian).pause();
    await expect(f.reg.connect(f.guardian).unpause()).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.admin).unpause();
    const c = await f.sched(1, x);
    await expect(f.reg.connect(f.outsider).cancelChange(c.id)).to.be.revertedWithCustomError(f.reg, "Auth");
    await f.reg.connect(f.guardian).cancelChange(c.id);
    await expect(f.reg.connect(f.guardian).cancelChange(c.id)).to.be.revertedWithCustomError(f.reg, "None");
  });
  it("window edge: a bucket still counts 24 hours later, gone after 25", async () => {
    const f = await fx(); await f.run(await f.mk({ amountIn: 100_000n, minOut: 1n }));
    const h0 = Math.floor((await time.latest()) / 3600);
    await time.increaseTo((h0 + 24) * 3600 + 5); expect(await f.win.spentInWindow()).to.equal(100_000n);
    await time.increaseTo((h0 + 25) * 3600 + 5); expect(await f.win.spentInWindow()).to.equal(0n);
  });
  it("registry constructor needs both admin and guardian", async () => {
    const f = await fx(); const R = await ethers.getContractFactory("TachiRegistry2"); const z = ethers.ZeroAddress;
    await expect(R.deploy(z, f.guardian.address, f.g, DELAY, [], [])).to.be.revertedWithCustomError(R, "Auth");
    await expect(R.deploy(f.admin.address, z, f.g, DELAY, [], [])).to.be.revertedWithCustomError(R, "Auth");
  });
  it("demo AMM: price impact is real, k never shrinks, the guard's own slippage floor (14) is the only minOut check", async () => {
    const f = await fx(); const tb = await f.tout.getAddress(), ta = await f.tin.getAddress();
    const amm = await (await ethers.getContractFactory("DemoAmmT")).deploy(ta, tb); const x = await amm.getAddress();
    await f.tin.mint(x, 1_000_000n); await f.tout.mint(x, 1_000_000n); await amm.sync();
    const s = await f.sched(2, x); await time.increase(Number(DELAY)); await f.reg.connect(f.admin).executeChange(s.id, 2, x, s.seq);
    const small = await amm.quote(ta, 1_000n), big = await amm.quote(ta, 100_000n);
    expect(small).to.equal(996n); expect(big).to.be.lessThan(small * 100n - 5_000n);   // bigger trade, worse price
    await failCode(f.run(await f.mk({ router: x, amountIn: 100_000n, minOut: 99_000n })), 14);
    await f.run(await f.mk({ router: x, amountIn: 100_000n, minOut: big }));
    expect(await f.tout.balanceOf(f.g)).to.equal(big);
    const k = (await amm.reserveA()) * (await amm.reserveB()); expect(k >= 1_000_000n * 1_000_000n).to.equal(true);
  });
  it("demo AMM: both directions work, pair is enforced, reserves track balances", async () => {
    const f = await fx(); const ta = await f.tin.getAddress(), tb = await f.tout.getAddress();
    const amm = await (await ethers.getContractFactory("DemoAmmT")).deploy(ta, tb); const x = await amm.getAddress();
    await f.tin.mint(x, 1_000_000n); await f.tout.mint(x, 2_000_000n); await amm.sync();
    await f.tin.mint(f.outsider.address, 10_000n); await f.tout.mint(f.outsider.address, 10_000n);
    await f.tin.connect(f.outsider).approve(x, 10_000n); await f.tout.connect(f.outsider).approve(x, 10_000n);
    const qa = await amm.quote(ta, 1_000n), qb = await amm.quote(tb, 1_000n);
    expect(qa).to.equal(1_992n); expect(qb).to.equal(498n);                      // price 2:1, A -> B and B -> A
    await amm.connect(f.outsider).swap(ta, tb, 1_000n, 0, f.outsider.address);
    expect(await amm.reserveA()).to.equal(1_001_000n); expect(await amm.reserveB()).to.equal(2_000_000n - qa);
    await amm.connect(f.outsider).swap(tb, ta, 1_000n, 0, f.outsider.address);
    expect(await amm.reserveB()).to.equal(2_000_000n - qa + 1_000n);
    expect(await amm.reserveA()).to.equal((await f.tin.balanceOf(x)));
    await expect(amm.connect(f.outsider).swap(ta, f.outsider.address, 1n, 0, f.outsider.address)).to.be.revertedWith("pair");
    await expect(amm.connect(f.outsider).swap(f.outsider.address, tb, 1n, 0, f.outsider.address)).to.be.revertedWith("pair");
  });
  it("human-chain variant: human signs under another chainId (Sepolia), analyst stays on the Tachi chainId", async () => {
    const f = await fx(11155111n); const big = await f.mk({ amountIn: THRESH + 1n });
    await expect(f.run(big)).to.emit(f.guard, "ActionExecuted").withArgs(big.nonce, await f.guard.decisionHash(big), big.router, big.tokenIn, big.tokenOut, big.amountIn, big.amountIn, 30n, true);
    const big2 = await f.mk({ amountIn: THRESH + 2n });
    const chainId = (await ethers.provider.getNetwork()).chainId;
    const dh = await f.guard.decisionHash(big2); const exp = BigInt(await time.latest()) + 900n;
    const T = { HumanApproval: [{ name: "decisionHash", type: "bytes32" }, { name: "expiry", type: "uint256" }] };
    const wrong = await f.human.signTypedData({ name: "ReignGuardT2", version: "1", chainId, verifyingContract: f.g }, T, { decisionHash: dh, expiry: exp });
    await failCode(f.run(big2, { hu: { exp, sig: wrong } }), 12);                       // signed under the Tachi chainId: not accepted by this variant
    const other = await f.human.signTypedData({ name: "ReignGuardT2", version: "1", chainId: 11155111n, verifyingContract: f.outsider.address }, T, { decisionHash: dh, expiry: exp });
    await failCode(f.run(big2, { hu: { exp, sig: other } }), 12);                        // another guard address in the domain: refused
    const f2 = await fx(11155111n);
    await failCode(f2.run(await f2.mk({ amountIn: THRESH + 1n }), { hu: await f2.hSig(await f2.mk({ amountIn: THRESH + 1n }), undefined, f2.analyst) }), 12);
    const A = await ethers.getContractFactory("ApprovalsHumanChainT");
    await failCode(A.deploy(f.analyst.address, f.human.address, RISK, DIV, 0n), 16);
    await failCode(A.deploy(ethers.ZeroAddress, f.human.address, RISK, DIV, 11155111n), 16);
    await failCode(A.deploy(f.analyst.address, ethers.ZeroAddress, RISK, DIV, 11155111n), 16);
    await failCode(A.deploy(f.analyst.address, f.analyst.address, RISK, DIV, 11155111n), 16);
  });
  it("constructors refuse bad config (16)", async () => {
    const f = await fx(); const z = ethers.ZeroAddress;
    const A = await ethers.getContractFactory("ApprovalsT");
    await failCode(A.deploy(z, f.human.address, RISK, DIV), 16); await failCode(A.deploy(f.human.address, z, RISK, DIV), 16); await failCode(A.deploy(f.human.address, f.human.address, RISK, DIV), 16);
    const G = await ethers.getContractFactory("ReignGuardT2"); const a = await f.appr.getAddress(), w = await f.win.getAddress(), r = await f.reg.getAddress();
    await failCode(G.deploy(z, r, a, w, ethers.id("m"), MAX_ACTION, THRESH), 16); await failCode(G.deploy(f.agent.address, z, a, w, ethers.id("m"), MAX_ACTION, THRESH), 16);
    await failCode(G.deploy(f.agent.address, r, z, w, ethers.id("m"), MAX_ACTION, THRESH), 16); await failCode(G.deploy(f.agent.address, r, a, z, ethers.id("m"), MAX_ACTION, THRESH), 16);
    await failCode(G.deploy(f.agent.address, r, a, w, ethers.id("m"), 0n, 0n), 16); await failCode(G.deploy(f.agent.address, r, a, w, ethers.id("m"), 10n, 11n), 16);
  });
});

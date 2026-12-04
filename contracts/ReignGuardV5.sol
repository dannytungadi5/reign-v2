// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

interface IERC20Min {
  function approve(address spender, uint256 amount) external returns (bool);
  function balanceOf(address who) external view returns (uint256);
}
interface IV2Router {
  struct ExactInputParams { bytes path; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; }
  function exactInput(ExactInputParams calldata params) external payable returns (uint256 amountOut);
}
interface IWrappedHbar { function deposit() external payable; }

/// ReignGuardV5 ("Regent", V4 plus TWO human signers above the threshold: both must sign).
/// ReignGuardV3 ("Regent"). The guard holds the funds and builds the swap calldata ITSELF from the declared
/// fields, so the executed call cannot differ from the signed decision (recipient is always address(this)).
/// A swap needs: the agent as caller, an EIP-712 approval from the analyst key, and above a threshold an
/// EIP-712 approval from the human signer. Limits, roles and the mandate hash are immutable. Only allowlist
/// additions and rescue go through a timelock; removals and pause are immediate.
contract ReignGuardV5 {
  // ---------------- immutable mandate ----------------
  address public immutable agent;
  address public immutable analyst;
  address public immutable analyst2; // second, independent analyst: BOTH must sign (2-of-2)
  address public immutable humanSigner;
  address public immutable humanSigner2; // second human: above the threshold BOTH humans must sign
  address public immutable admin;
  address public immutable guardian;
  bytes32 public immutable mandateHash;
  uint256 public immutable maxPerAction;
  uint256 public immutable maxPerDay;
  uint256 public immutable approvalThreshold; // amountIn strictly above this needs the human signature
  uint256 public immutable riskThreshold;     // effective risk must be strictly below
  uint256 public immutable maxScoreDivergence;
  uint256 public immutable minDelay;
  address public immutable wrappedHbar;       // WHBAR contract (deposit)

  // ---------------- state ----------------
  mapping(address => bool) public allowedToken;
  mapping(address => bool) public allowedRouter;
  mapping(uint24 => bool) public allowedFee;
  uint256 public nextNonce = 1;
  mapping(bytes32 => bool) public used;
  uint256[25] private buckets; // ring of hourly spend, bucket = hour % 25
  uint256[25] private bucketHour;
  bool public paused;
  uint256 private locked = 1;
  uint256 public changeSeq;
  mapping(bytes32 => uint256) public pendingEta; // change id => eta (0 = none)

  struct Approval { uint256 risk; uint256 expiry; bytes sig; }
  struct Action {
    address router; address tokenIn; address tokenOut; uint24 fee;
    uint256 amountIn; uint256 minOut; uint256 riskScore; bytes32 reasoningHash;
    uint256 nonce; uint256 deadline;
  }

  // ---------------- events ----------------
  event ActionExecuted(uint256 indexed nonce, bytes32 indexed decisionHash, address router, address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut, uint256 effectiveRisk, bytes32 calldataHash, address analyst, address analyst2, bool humanApproved);
  event ActionRejected(uint256 indexed nonce, bytes32 indexed decisionHash, string reason);
  event TokenSet(address indexed token, bool allowed);
  event RouterSet(address indexed router, bool allowed);
  event FeeSet(uint24 indexed fee, bool allowed);
  event ChangeScheduled(bytes32 indexed id, uint8 kind, address a, uint24 f, uint256 eta);
  event ChangeExecuted(bytes32 indexed id);
  event ChangeCancelled(bytes32 indexed id, address by);
  event Paused(address by);
  event Unpaused(address by);
  event Rescued(address indexed token, uint256 amount, address to);

  // ---------------- EIP-712 ----------------
  bytes32 private constant DOMAIN_TYPEHASH = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
  bytes32 private constant ANALYST_TYPEHASH = keccak256("AnalystApproval(bytes32 decisionHash,uint256 riskScore,uint256 expiry)");
  bytes32 private constant HUMAN_TYPEHASH = keccak256("HumanApproval(bytes32 decisionHash,uint256 expiry)");
  bytes32 private constant ACTION_DOMAIN = keccak256("reign.regent.action.v5");
  uint256 private constant SECP_HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

  struct Cfg {
    address agent; address analyst; address analyst2; address humanSigner; address humanSigner2; address admin; address guardian;
    bytes32 mandateHash; uint256 maxPerAction; uint256 maxPerDay; uint256 approvalThreshold;
    uint256 riskThreshold; uint256 maxScoreDivergence; uint256 minDelay; address wrappedHbar;
    address[] tokens; address[] routers; uint24[] fees; // genesis allowlist, fixed at deployment
  }

  constructor(Cfg memory c) {
    require(c.agent != address(0) && c.analyst != address(0) && c.humanSigner != address(0) && c.admin != address(0) && c.guardian != address(0), "zero role");
    require(c.analyst2 != address(0), "zero analyst2");
    require(c.humanSigner2 != address(0), "zero human2");
    require(c.humanSigner2 != c.humanSigner, "humans must differ");
    require(c.humanSigner2 != c.agent && c.humanSigner2 != c.analyst && c.humanSigner2 != c.analyst2, "human2 must differ");
    require(c.analyst != c.agent && c.analyst2 != c.agent, "analyst==agent");
    require(c.analyst != c.analyst2, "analysts must differ");
    require(c.humanSigner != c.agent && c.humanSigner != c.analyst && c.humanSigner != c.analyst2, "human must differ");
    require(c.maxPerAction > 0 && c.maxPerDay >= c.maxPerAction && c.approvalThreshold <= c.maxPerAction, "limits");
    agent = c.agent; analyst = c.analyst; analyst2 = c.analyst2; humanSigner = c.humanSigner; humanSigner2 = c.humanSigner2; admin = c.admin; guardian = c.guardian;
    mandateHash = c.mandateHash; maxPerAction = c.maxPerAction; maxPerDay = c.maxPerDay;
    approvalThreshold = c.approvalThreshold; riskThreshold = c.riskThreshold;
    maxScoreDivergence = c.maxScoreDivergence; minDelay = c.minDelay; wrappedHbar = c.wrappedHbar;
    for (uint256 i = 0; i < c.tokens.length; i++) { allowedToken[c.tokens[i]] = true; emit TokenSet(c.tokens[i], true); }
    for (uint256 i = 0; i < c.routers.length; i++) { allowedRouter[c.routers[i]] = true; emit RouterSet(c.routers[i], true); }
    for (uint256 i = 0; i < c.fees.length; i++) { allowedFee[c.fees[i]] = true; emit FeeSet(c.fees[i], true); }
  }

  receive() external payable {}

  modifier nonReentrant() { require(locked == 1, "reentrancy"); locked = 2; _; locked = 1; }

  function domainSeparator() public view returns (bytes32) {
    return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("ReignGuardV5"), keccak256("5"), block.chainid, address(this)));
  }

  function decisionHash(Action calldata a) public view returns (bytes32) {
    return keccak256(abi.encode(ACTION_DOMAIN, block.chainid, address(this), a.router, a.tokenIn, a.tokenOut, a.fee, a.amountIn, a.minOut, a.riskScore, a.reasoningHash, a.nonce, a.deadline));
  }

  function _digest(bytes32 structHash) internal view returns (bytes32) {
    return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
  }

  function _recover(bytes32 digest, bytes calldata sig) internal pure returns (address) {
    if (sig.length != 65) return address(0);
    bytes32 r; bytes32 s; uint8 v;
    assembly { r := calldataload(sig.offset) s := calldataload(add(sig.offset, 32)) v := byte(0, calldataload(add(sig.offset, 64))) }
    if (uint256(s) > SECP_HALF_N || (v != 27 && v != 28)) return address(0);
    return ecrecover(digest, v, r, s);
  }

  // ---------------- execute ----------------
  /// The two signatures are checked BEFORE any state change. Reverts roll everything back; the agent
  /// records refusals off-chain (HCS). humanSig may be empty when amountIn <= approvalThreshold.
  function execute(Action calldata a, Approval calldata a1, Approval calldata a2, uint256 humanExpiry, bytes calldata humanSig, bytes calldata humanSig2)
    external nonReentrant returns (uint256 amountOut)
  {
    require(msg.sender == agent, "not agent");
    require(!paused, "paused");
    require(block.timestamp <= a.deadline, "deadline");
    require(a.nonce == nextNonce, "nonce");
    bytes32 dh = decisionHash(a);
    require(!used[dh], "replay");
    _checkAction(a);
    uint256 e1 = _checkAnalyst(a, dh, a1, analyst, "analyst1 sig");
    uint256 e2 = _checkAnalyst(a, dh, a2, analyst2, "analyst2 sig");
    uint256 eff = e1 > e2 ? e1 : e2;
    bool human = _checkHuman(a.amountIn, dh, humanExpiry, humanSig, humanSig2);

    // effects before interaction
    nextNonce = a.nonce + 1;
    used[dh] = true;
    _spend(a.amountIn);

    bytes32 cdh;
    (amountOut, cdh) = _swap(a);
    emit ActionExecuted(a.nonce, dh, a.router, a.tokenIn, a.tokenOut, a.amountIn, amountOut, eff, cdh, analyst, analyst2, human);
  }

  function _checkAction(Action calldata a) internal view {
    require(allowedRouter[a.router], "router");
    require(allowedToken[a.tokenIn] && allowedToken[a.tokenOut] && a.tokenIn != a.tokenOut, "token");
    require(allowedFee[a.fee], "fee");
    require(a.amountIn > 0 && a.amountIn <= maxPerAction, "amount");
    require(a.minOut > 0, "minOut");
  }

  function _checkAnalyst(Action calldata a, bytes32 dh, Approval calldata ap, address signer, string memory sigMsg) internal view returns (uint256 eff) {
    require(block.timestamp <= ap.expiry, "analyst expired");
    require(_recover(_digest(keccak256(abi.encode(ANALYST_TYPEHASH, dh, ap.risk, ap.expiry))), ap.sig) == signer, sigMsg);
    uint256 diff = a.riskScore > ap.risk ? a.riskScore - ap.risk : ap.risk - a.riskScore;
    require(diff <= maxScoreDivergence, "divergence");
    eff = a.riskScore > ap.risk ? a.riskScore : ap.risk;
    require(eff < riskThreshold, "risk");
  }

  function _checkHuman(uint256 amountIn, bytes32 dh, uint256 expiry, bytes calldata sig, bytes calldata sig2) internal view returns (bool) {
    if (amountIn <= approvalThreshold) return false;
    require(block.timestamp <= expiry, "human expired");
    require(_recover(_digest(keccak256(abi.encode(HUMAN_TYPEHASH, dh, expiry))), sig) == humanSigner, "human sig");
    require(_recover(_digest(keccak256(abi.encode(HUMAN_TYPEHASH, dh, expiry))), sig2) == humanSigner2, "human2 sig");
    return true;
  }

  function _swap(Action calldata a) internal returns (uint256 amountOut, bytes32 cdh) {
    uint256 inBefore = IERC20Min(a.tokenIn).balanceOf(address(this));
    uint256 outBefore = IERC20Min(a.tokenOut).balanceOf(address(this));
    IV2Router.ExactInputParams memory p = IV2Router.ExactInputParams(abi.encodePacked(a.tokenIn, a.fee, a.tokenOut), address(this), a.deadline, a.amountIn, a.minOut);
    IERC20Min(a.tokenIn).approve(a.router, a.amountIn);
    IV2Router(a.router).exactInput(p);
    IERC20Min(a.tokenIn).approve(a.router, 0);
    amountOut = IERC20Min(a.tokenOut).balanceOf(address(this)) - outBefore;
    require(inBefore - IERC20Min(a.tokenIn).balanceOf(address(this)) <= a.amountIn, "overspend");
    require(amountOut >= a.minOut, "slippage");
    cdh = keccak256(abi.encodeCall(IV2Router.exactInput, (p)));
  }

  /// Conservative rolling window: sum of the current hour and the previous 24 hourly buckets (25 buckets).
  /// Any 24h interval is covered, so true rolling spend never exceeds maxPerDay; it may block a little early.
  function _spend(uint256 amt) internal {
    uint256 h = block.timestamp / 3600;
    uint256 total = amt;
    for (uint256 i = 0; i < 25; i++) {
      if (bucketHour[i] != 0 && bucketHour[i] + 24 >= h) total += buckets[i];
    }
    require(total <= maxPerDay, "daily");
    uint256 idx = h % 25;
    if (bucketHour[idx] != h) { bucketHour[idx] = h; buckets[idx] = 0; }
    buckets[idx] += amt;
  }

  function spentInWindow() external view returns (uint256 total) {
    uint256 h = block.timestamp / 3600;
    for (uint256 i = 0; i < 25; i++) if (bucketHour[i] != 0 && bucketHour[i] + 24 >= h) total += buckets[i];
  }

  // ---------------- funding helpers ----------------
  function wrapHbar() external payable { IWrappedHbar(wrappedHbar).deposit{value: msg.value}(); }

  /// HTS association of this contract, only for allowlisted tokens (anyone may call; it is harmless).
  function associate(address token) external returns (int64 rc) {
    require(allowedToken[token], "token");
    (bool ok, bytes memory r) = address(0x167).call(abi.encodeWithSignature("associateToken(address,address)", address(this), token));
    require(ok && r.length >= 32, "assoc call");
    rc = abi.decode(r, (int64)); // 22 SUCCESS, 194 already associated
  }

  // ---------------- governance ----------------
  function pause() external { require(msg.sender == guardian || msg.sender == admin, "auth"); paused = true; emit Paused(msg.sender); }
  function unpause() external { require(msg.sender == admin, "admin"); paused = false; emit Unpaused(msg.sender); }

  // removals are immediate (tightening), by admin or guardian
  function removeToken(address t) external { require(msg.sender == admin || msg.sender == guardian, "auth"); allowedToken[t] = false; emit TokenSet(t, false); }
  function removeRouter(address r) external { require(msg.sender == admin || msg.sender == guardian, "auth"); allowedRouter[r] = false; emit RouterSet(r, false); }
  function removeFee(uint24 f) external { require(msg.sender == admin || msg.sender == guardian, "auth"); allowedFee[f] = false; emit FeeSet(f, false); }

  // additions and rescue: kind 1 token, 2 router, 3 fee, 4 rescue(token) to admin
  function scheduleChange(uint8 kind, address a, uint24 f) external returns (bytes32 id) {
    require(msg.sender == admin, "admin");
    require(kind >= 1 && kind <= 4, "kind");
    id = keccak256(abi.encode(kind, a, f, ++changeSeq));
    uint256 eta = block.timestamp + minDelay;
    pendingEta[id] = eta;
    emit ChangeScheduled(id, kind, a, f, eta);
  }
  function executeChange(bytes32 id, uint8 kind, address a, uint24 f, uint256 seq) external nonReentrant {
    require(msg.sender == admin, "admin");
    require(id == keccak256(abi.encode(kind, a, f, seq)), "id");
    uint256 eta = pendingEta[id];
    require(eta != 0, "none");
    require(block.timestamp >= eta, "too early");
    delete pendingEta[id];
    if (kind == 1) { allowedToken[a] = true; emit TokenSet(a, true); }
    else if (kind == 2) { allowedRouter[a] = true; emit RouterSet(a, true); }
    else if (kind == 3) { allowedFee[f] = true; emit FeeSet(f, true); }
    else { uint256 bal = IERC20Min(a).balanceOf(address(this)); (bool ok,) = a.call(abi.encodeWithSignature("transfer(address,uint256)", admin, bal)); require(ok, "rescue"); emit Rescued(a, bal, admin); }
    emit ChangeExecuted(id);
  }
  function cancelChange(bytes32 id) external {
    require(msg.sender == admin || msg.sender == guardian, "auth");
    require(pendingEta[id] != 0, "none");
    delete pendingEta[id];
    emit ChangeCancelled(id, msg.sender);
  }
}

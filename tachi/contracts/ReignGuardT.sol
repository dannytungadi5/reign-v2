// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

interface IERC20T { function approve(address s, uint256 a) external returns (bool); function balanceOf(address w) external view returns (uint256); }
interface IVenueT { function swap(address tokenIn, address tokenOut, uint256 amountIn, uint256 minOut, address to) external returns (uint256); }
interface IRegistryT { function ok(address router, address tin, address tout) external view returns (bool); }

/// ReignGuardT: the Tachi variant of Regent's guard (NOT the full Regent guard). Same core: the guard holds the
/// funds, builds the venue call itself, needs the agent as caller, an EIP-712 approval from the analyst key,
/// and a human EIP-712 approval above a threshold; limits and roles are immutable; audit events. Allowlist,
/// pause and timelock live in TachiRegistry. Differences from Regent: no HTS or SaucerSwap, a simple swap(...)
/// venue interface, no fee allowlist, a fixed 24h spend window (up to 2x maxPerDay across a window edge), no rescue.
contract ReignGuardT {
  address public immutable agent; address public immutable analyst; address public immutable humanSigner;
  IRegistryT public immutable registry; bytes32 public immutable mandateHash;
  uint256 public immutable maxPerAction; uint256 public immutable maxPerDay; uint256 public immutable approvalThreshold;
  uint256 public immutable riskThreshold; uint256 public immutable maxDivergence;
  uint256 public nextNonce = 1; uint256 public windowDay; uint256 public spentInWindow;

  struct Action { address router; address tokenIn; address tokenOut; uint256 amountIn; uint256 minOut; uint256 riskScore; bytes32 reasoningHash; uint256 nonce; uint256 deadline; }
  event ActionExecuted(uint256 indexed nonce, bytes32 indexed decisionHash, address router, address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut, uint256 effectiveRisk, bool humanApproved);

  /// Fail(code): 1 not agent, 2 deadline, 3 nonce, 4 not allowed or paused, 5 amount, 6 minOut, 7 analyst expired, 8 analyst sig, 9 divergence, 10 risk, 11 human expired, 12 human sig, 13 daily, 14 slippage, 15 overspend, 16 config
  error Fail(uint8 code);
  bytes32 private constant ANALYST_T = keccak256("AnalystApproval(bytes32 decisionHash,uint256 riskScore,uint256 expiry)");
  bytes32 private constant HUMAN_T = keccak256("HumanApproval(bytes32 decisionHash,uint256 expiry)");
  uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

  constructor(address[3] memory roles, address reg, bytes32 mandate, uint256[5] memory lim) {
    // roles: agent, analyst, humanSigner. lim: maxPerAction, maxPerDay, approvalThreshold, riskThreshold, maxDivergence
    if (roles[0] == address(0) || roles[1] == address(0) || roles[2] == address(0) || roles[1] == roles[0] || roles[2] == roles[0] || roles[2] == roles[1]) revert Fail(16);
    if (lim[0] == 0 || lim[1] < lim[0] || lim[2] > lim[0]) revert Fail(16);
    agent = roles[0]; analyst = roles[1]; humanSigner = roles[2]; registry = IRegistryT(reg); mandateHash = mandate;
    maxPerAction = lim[0]; maxPerDay = lim[1]; approvalThreshold = lim[2]; riskThreshold = lim[3]; maxDivergence = lim[4];
  }

  function domainSeparator() public view returns (bytes32) {
    return keccak256(abi.encode(keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"), keccak256("ReignGuardT"), keccak256("1"), block.chainid, address(this)));
  }
  function decisionHash(Action calldata a) public view returns (bytes32) {
    return keccak256(abi.encode(keccak256("reign.regent.tachi.v1"), block.chainid, address(this), a));
  }
  function _signer(bytes32 sh, bytes calldata sig) private view returns (address) {
    if (sig.length != 65) return address(0);
    bytes32 r; bytes32 s; uint8 v;
    assembly { r := calldataload(sig.offset) s := calldataload(add(sig.offset, 32)) v := byte(0, calldataload(add(sig.offset, 64))) }
    if (uint256(s) > HALF_N || (v != 27 && v != 28)) return address(0);
    return ecrecover(keccak256(abi.encodePacked("\x19\x01", domainSeparator(), sh)), v, r, s);
  }

  function execute(Action calldata a, uint256 analystRisk, uint256 analystExpiry, bytes calldata analystSig, uint256 humanExpiry, bytes calldata humanSig) external returns (uint256 out) {
    if (msg.sender != agent) revert Fail(1);
    if (block.timestamp > a.deadline) revert Fail(2);
    if (a.nonce != nextNonce) revert Fail(3);
    bytes32 dh = decisionHash(a);
    if (!registry.ok(a.router, a.tokenIn, a.tokenOut)) revert Fail(4);
    if (a.amountIn == 0 || a.amountIn > maxPerAction) revert Fail(5);
    if (a.minOut == 0) revert Fail(6);
    uint256 eff = _analyst(a, dh, analystRisk, analystExpiry, analystSig);
    bool human = a.amountIn > approvalThreshold;
    if (human) {
      if (block.timestamp > humanExpiry) revert Fail(11);
      if (_signer(keccak256(abi.encode(HUMAN_T, dh, humanExpiry)), humanSig) != humanSigner) revert Fail(12);
    }
    nextNonce = a.nonce + 1;
    uint256 day = block.timestamp / 1 days;
    if (day != windowDay) { windowDay = day; spentInWindow = 0; }
    spentInWindow += a.amountIn;
    if (spentInWindow > maxPerDay) revert Fail(13);
    out = _swap(a);
    emit ActionExecuted(a.nonce, dh, a.router, a.tokenIn, a.tokenOut, a.amountIn, out, eff, human);
  }

  function _analyst(Action calldata a, bytes32 dh, uint256 risk, uint256 exp, bytes calldata sig) private view returns (uint256 eff) {
    if (block.timestamp > exp) revert Fail(7);
    if (_signer(keccak256(abi.encode(ANALYST_T, dh, risk, exp)), sig) != analyst) revert Fail(8);
    uint256 hi = a.riskScore > risk ? a.riskScore : risk; uint256 lo = a.riskScore > risk ? risk : a.riskScore;
    if (hi - lo > maxDivergence) revert Fail(9);
    if (hi >= riskThreshold) revert Fail(10);
    return hi;
  }

  function _swap(Action calldata a) private returns (uint256 out) {
    uint256 inB = IERC20T(a.tokenIn).balanceOf(address(this)); uint256 outB = IERC20T(a.tokenOut).balanceOf(address(this));
    IERC20T(a.tokenIn).approve(a.router, a.amountIn);
    IVenueT(a.router).swap(a.tokenIn, a.tokenOut, a.amountIn, a.minOut, address(this));
    IERC20T(a.tokenIn).approve(a.router, 0);
    out = IERC20T(a.tokenOut).balanceOf(address(this)) - outB;
    if (inB - IERC20T(a.tokenIn).balanceOf(address(this)) > a.amountIn) revert Fail(15);
    if (out < a.minOut) revert Fail(14);
  }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

interface IERC20T2 { function approve(address s, uint256 a) external returns (bool); function balanceOf(address w) external view returns (uint256); function transfer(address to, uint256 a) external returns (bool); }
interface IVenueT2 { function swap(address tokenIn, address tokenOut, uint256 amountIn, uint256 minOut, address to) external returns (uint256); }
interface IRegistryT2 { function ok(address router, address tin, address tout) external view returns (bool); }
interface IApprovalsT { function verify(bytes32 dh, uint256 agentRisk, uint256 risk, uint256 aExp, bytes calldata aSig, bool needHuman, uint256 hExp, bytes calldata hSig) external view returns (uint256); }
interface IWindowT { function spend(uint256 amt) external; }

/// ReignGuardT2: Regent-Tachi guard, second version. Still not the full Regent guard (no HTS, no SaucerSwap, no fee
/// allowlist, one human signer). Compared with ReignGuardT it restores a reentrancy lock, the 25-bucket spend window
/// (in SpendWindowT) and a timelocked rescue (through TachiRegistry2). The signature checks live in ApprovalsT.
contract ReignGuardT2 {
  address public immutable agent; IRegistryT2 public immutable registry; IApprovalsT public immutable approvals; IWindowT public immutable window;
  bytes32 public immutable mandateHash; uint256 public immutable maxPerAction; uint256 public immutable approvalThreshold;
  uint256 public nextNonce = 1; uint256 private locked = 1;

  struct Action { address router; address tokenIn; address tokenOut; uint256 amountIn; uint256 minOut; uint256 riskScore; bytes32 reasoningHash; uint256 nonce; uint256 deadline; }
  event ActionExecuted(uint256 indexed nonce, bytes32 indexed decisionHash, address router, address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut, uint256 effectiveRisk, bool humanApproved);
  event Rescued(address indexed token, address indexed to, uint256 amount);

  /// Fail(code): 1 not agent (or not registry for rescue), 2 deadline, 3 nonce, 4 not allowed or paused, 5 amount, 6 minOut, 7 analyst expired, 8 analyst sig, 9 divergence, 10 risk,
  /// 11 human expired, 12 human sig, 13 daily window, 14 slippage, 15 overspend, 16 config, 17 reentrancy
  error Fail(uint8 code);

  constructor(address _agent, address reg, address appr, address win, bytes32 mandate, uint256 _maxPerAction, uint256 _threshold) {
    if (_agent == address(0) || reg == address(0) || appr == address(0) || win == address(0)) revert Fail(16);
    if (_maxPerAction == 0 || _threshold > _maxPerAction) revert Fail(16);
    agent = _agent; registry = IRegistryT2(reg); approvals = IApprovalsT(appr); window = IWindowT(win); mandateHash = mandate;
    maxPerAction = _maxPerAction; approvalThreshold = _threshold;
  }

  function decisionHash(Action calldata a) public view returns (bytes32) {
    return keccak256(abi.encode(keccak256("reign.regent.tachi.v2"), block.chainid, address(this), a));
  }

  function execute(Action calldata a, uint256 analystRisk, uint256 analystExpiry, bytes calldata analystSig, uint256 humanExpiry, bytes calldata humanSig) external returns (uint256 out) {
    if (locked != 1) revert Fail(17);
    locked = 2;
    if (msg.sender != agent) revert Fail(1);
    if (block.timestamp > a.deadline) revert Fail(2);
    if (a.nonce != nextNonce) revert Fail(3);
    bytes32 dh = decisionHash(a);
    if (!registry.ok(a.router, a.tokenIn, a.tokenOut)) revert Fail(4);
    if (a.amountIn == 0 || a.amountIn > maxPerAction) revert Fail(5);
    if (a.minOut == 0) revert Fail(6);
    bool human = a.amountIn > approvalThreshold;
    uint256 eff = approvals.verify(dh, a.riskScore, analystRisk, analystExpiry, analystSig, human, humanExpiry, humanSig);
    nextNonce = a.nonce + 1;
    window.spend(a.amountIn);
    out = _swap(a);
    emit ActionExecuted(a.nonce, dh, a.router, a.tokenIn, a.tokenOut, a.amountIn, out, eff, human);
    locked = 1;
  }

  function _swap(Action calldata a) private returns (uint256 out) {
    uint256 inB = IERC20T2(a.tokenIn).balanceOf(address(this)); uint256 outB = IERC20T2(a.tokenOut).balanceOf(address(this));
    IERC20T2(a.tokenIn).approve(a.router, a.amountIn);
    IVenueT2(a.router).swap(a.tokenIn, a.tokenOut, a.amountIn, a.minOut, address(this));
    IERC20T2(a.tokenIn).approve(a.router, 0);
    out = IERC20T2(a.tokenOut).balanceOf(address(this)) - outB;
    if (inB - IERC20T2(a.tokenIn).balanceOf(address(this)) > a.amountIn) revert Fail(15);
    if (out < a.minOut) revert Fail(14);
  }

  /// Registry only: after the admin's timelocked rescue request, send the guard's whole balance of `token` to `to`.
  function rescue(address token, address to) external {
    if (msg.sender != address(registry)) revert Fail(1);
    if (locked != 1) revert Fail(17);
    uint256 bal = IERC20T2(token).balanceOf(address(this));
    if (!IERC20T2(token).transfer(to, bal)) revert Fail(15);
    emit Rescued(token, to, bal);
  }
}

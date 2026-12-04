// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// Allowlist, pause and timelock for the Tachi variant of Regent. Split from the guard so each
/// contract deploys in one Tachi call (cap 1,000,000 gas). Additions wait minDelay; removals and pause are immediate.
interface IGuardRescue { function rescue(address token, address to) external; }

/// TachiRegistry2: TachiRegistry plus kind 3 = timelocked rescue of a token from the guard to the admin.
contract TachiRegistry2 {
  address public immutable admin; address public immutable guard;
  address public immutable guardian;
  uint256 public immutable minDelay;
  mapping(address => bool) public allowedToken;
  mapping(address => bool) public allowedRouter;
  bool public paused;
  uint256 public changeSeq;
  mapping(bytes32 => uint256) public pendingEta; // id => eta, 0 = none

  error Auth(); error Kind(); error Id(); error None(); error Early();
  event TokenSet(address indexed a, bool on);
  event RouterSet(address indexed a, bool on);
  event ChangeScheduled(bytes32 indexed id, uint8 kind, address a, uint256 eta);
  event ChangeExecuted(bytes32 indexed id);
  event ChangeCancelled(bytes32 indexed id, address by);
  event PausedSet(bool on, address by);

  constructor(address _admin, address _guardian, address _guard, uint256 _minDelay, address[] memory tokens, address[] memory routers) {
    if (_admin == address(0) || _guardian == address(0)) revert Auth();
    admin = _admin; guardian = _guardian; guard = _guard; minDelay = _minDelay;
    for (uint256 i; i < tokens.length; i++) { allowedToken[tokens[i]] = true; emit TokenSet(tokens[i], true); }
    for (uint256 i; i < routers.length; i++) { allowedRouter[routers[i]] = true; emit RouterSet(routers[i], true); }
  }

  /// one staticcall for the guard
  function ok(address router, address tin, address tout) external view returns (bool) {
    return !paused && allowedRouter[router] && allowedToken[tin] && allowedToken[tout] && tin != tout;
  }

  function _tighten() private view { if (msg.sender != admin && msg.sender != guardian) revert Auth(); }
  function pause() external { _tighten(); paused = true; emit PausedSet(true, msg.sender); }
  function unpause() external { if (msg.sender != admin) revert Auth(); paused = false; emit PausedSet(false, msg.sender); }
  function removeToken(address a) external { _tighten(); allowedToken[a] = false; emit TokenSet(a, false); }
  function removeRouter(address a) external { _tighten(); allowedRouter[a] = false; emit RouterSet(a, false); }

  // kind 1 = add token, 2 = add router, 3 = rescue token (guard balance to admin)
  function scheduleChange(uint8 kind, address a) external returns (bytes32 id) {
    if (msg.sender != admin) revert Auth();
    if (kind < 1 || kind > 3) revert Kind();
    id = keccak256(abi.encode(kind, a, ++changeSeq));
    uint256 eta = block.timestamp + minDelay;
    pendingEta[id] = eta;
    emit ChangeScheduled(id, kind, a, eta);
  }
  function executeChange(bytes32 id, uint8 kind, address a, uint256 seq) external {
    if (msg.sender != admin) revert Auth();
    if (id != keccak256(abi.encode(kind, a, seq))) revert Id();
    uint256 eta = pendingEta[id];
    if (eta == 0) revert None();
    if (block.timestamp < eta) revert Early();
    delete pendingEta[id];
    if (kind == 1) { allowedToken[a] = true; emit TokenSet(a, true); } else if (kind == 2) { allowedRouter[a] = true; emit RouterSet(a, true); } else { IGuardRescue(guard).rescue(a, admin); }
    emit ChangeExecuted(id);
  }
  function cancelChange(bytes32 id) external {
    _tighten();
    if (pendingEta[id] == 0) revert None();
    delete pendingEta[id];
    emit ChangeCancelled(id, msg.sender);
  }
}

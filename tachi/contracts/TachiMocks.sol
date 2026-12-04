// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./Mocks.sol";
/// Constant-rate demo venue with the swap(...) shape the Tachi guard builds. Anyone can mint the demo tokens; testnet only.
contract TachiVenue {
  uint256 public rateNum = 1; uint256 public rateDen = 1;
  function swap(address tin, address tout, uint256 amountIn, uint256 minOut, address to) external returns (uint256 out) {
    MockToken(tin).transferFrom(msg.sender, address(this), amountIn);
    out = amountIn * rateNum / rateDen;
    require(out >= minOut, "venue slippage");
    MockToken(tout).mint(to, out);
  }
}

/// Test-only hostile venue: ignores minOut and pays half.
contract ShortPayVenue {
  function swap(address tin, address tout, uint256 amountIn, uint256, address to) external returns (uint256 out) {
    MockToken(tin).transferFrom(msg.sender, address(this), amountIn);
    out = amountIn / 2; MockToken(tout).mint(to, out);
  }
}

interface IGuardX { struct Action { address router; address tokenIn; address tokenOut; uint256 amountIn; uint256 minOut; uint256 riskScore; bytes32 reasoningHash; uint256 nonce; uint256 deadline; }
  function execute(Action calldata a, uint256, uint256, bytes calldata, uint256, bytes calldata) external returns (uint256); }

/// Test-only hostile venue: tries to call back into the guard's execute during the swap.
contract ReenterVenue {
  function swap(address, address, uint256, uint256, address) external returns (uint256) {
    IGuardX.Action memory a;
    IGuardX(msg.sender).execute(a, 0, 0, "", 0, "");
    return 0;
  }
}

/// Test-only non-standard token: transferFrom takes twice the amount from the owner. Used to reach the over-pull check.
contract GreedyToken {
  mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
  function mint(address to, uint256 a) external { balanceOf[to] += a; }
  function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
  function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
  function transferFrom(address f, address to, uint256 a) external returns (bool) {
    allowance[f][msg.sender] -= a; balanceOf[f] -= 2 * a; balanceOf[to] += a; return true;
  }
}

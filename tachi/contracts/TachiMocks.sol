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

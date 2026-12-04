// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./Mocks.sol";

/// DEMO AMM, testnet only: a constant-product pool (x*y=k, 0.3 percent fee) for two demo tokens, so a swap has real price impact.
/// Not audited, not a production DEX, no LP shares, no oracle. Anyone can add liquidity by sending tokens and calling sync().
/// It deliberately has NO minOut check of its own: the guard's slippage floor (Fail 14) is the only protection in the swap path.
contract DemoAmmT {
  address public immutable tokenA; address public immutable tokenB;
  uint256 public reserveA; uint256 public reserveB;
  event Swap(address indexed to, address tokenIn, uint256 amountIn, uint256 amountOut);
  constructor(address a, address b) { tokenA = a; tokenB = b; }
  function sync() external { reserveA = MockToken(tokenA).balanceOf(address(this)); reserveB = MockToken(tokenB).balanceOf(address(this)); }
  function quote(address tin, uint256 amountIn) public view returns (uint256) {
    (uint256 rin, uint256 rout) = tin == tokenA ? (reserveA, reserveB) : (reserveB, reserveA);
    uint256 inFee = amountIn * 997;
    return inFee * rout / (rin * 1000 + inFee);
  }
  function swap(address tin, address tout, uint256 amountIn, uint256, address to) external returns (uint256 out) {
    require((tin == tokenA && tout == tokenB) || (tin == tokenB && tout == tokenA), "pair");
    out = quote(tin, amountIn);
    MockToken(tin).transferFrom(msg.sender, address(this), amountIn);
    MockToken(tout).transfer(to, out);
    if (tin == tokenA) { reserveA += amountIn; reserveB -= out; } else { reserveB += amountIn; reserveA -= out; }
    emit Swap(to, tin, amountIn, out);
  }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

interface IERC20 { function approve(address, uint256) external returns (bool); function balanceOf(address) external view returns (uint256); }
interface IWHBAR { function deposit() external payable; }
interface IRouter {
  struct ExactInputParams { bytes path; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; }
  function exactInput(ExactInputParams calldata) external payable returns (uint256);
}

/// S0b spike: can a CONTRACT account associate HTS tokens, wrap HBAR, approve, and swap on SaucerSwap V2 testnet?
contract S0bProbe {
  address constant HTS = address(0x167);
  address public immutable owner;
  constructor() { owner = msg.sender; }
  receive() external payable {}

  function associate(address token) external returns (int64 rc) {
    require(msg.sender == owner, "owner");
    (bool ok, bytes memory r) = HTS.call(abi.encodeWithSignature("associateToken(address,address)", address(this), token));
    require(ok, "assoc call");
    rc = abi.decode(r, (int64)); // 22 = SUCCESS, 194 = TOKEN_ALREADY_ASSOCIATED
  }
  function wrap(address whbarContract) external payable { require(msg.sender == owner, "owner"); IWHBAR(whbarContract).deposit{value: msg.value}(); }
  function swap(address router, address whbarToken, address out, uint24 fee, uint256 amountIn, uint256 minOut) external returns (uint256 got) {
    require(msg.sender == owner, "owner");
    IERC20(whbarToken).approve(router, amountIn);
    bytes memory path = abi.encodePacked(whbarToken, fee, out);
    got = IRouter(router).exactInput(IRouter.ExactInputParams(path, address(this), block.timestamp + 300, amountIn, minOut));
    IERC20(whbarToken).approve(router, 0);
  }
}

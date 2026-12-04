// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

contract MockToken {
  string public name; uint8 public decimals;
  mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
  constructor(string memory n, uint8 d) { name = n; decimals = d; }
  function mint(address to, uint256 a) external { balanceOf[to] += a; }
  function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
  function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
  function transferFrom(address f, address to, uint256 a) external returns (bool) {
    allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true;
  }
}

/// Hostile token: transferFrom ignores the allowance (used to test the guard's own over-pull check).
contract MockGreedyToken {
  string public name; uint8 public decimals;
  mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
  constructor(string memory n, uint8 d) { name = n; decimals = d; }
  function mint(address to, uint256 a) external { balanceOf[to] += a; }
  function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
  function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
  function transferFrom(address f, address to, uint256 a) external returns (bool) { balanceOf[f] -= a; balanceOf[to] += a; return true; }
}

/// Stand-in for the Hedera token service precedent at 0x167: always answers SUCCESS (22) as a 32 byte word.
contract MockHts { fallback(bytes calldata) external returns (bytes memory) { return abi.encode(int64(22)); } }

interface IGuardLike { function execute(bytes calldata) external; }

/// Mimics the SaucerSwap V2 SwapRouter exactInput ABI (path = tokenIn|fee|tokenOut).
contract MockRouter {
  struct ExactInputParams { bytes path; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; }
  uint256 public rateNum = 1; uint256 public rateDen = 1; // out = in * num / den
  uint256 public mode; // 0 normal, 1 short pay, 2 reenter, 3 pull zero (do nothing)
  address public reenterTarget; bytes public reenterData;
  function setRate(uint256 n, uint256 d) external { rateNum = n; rateDen = d; }
  function setMode(uint256 m) external { mode = m; }
  function setReenter(address t, bytes calldata d) external { reenterTarget = t; reenterData = d; }
  function exactInput(ExactInputParams calldata p) external payable returns (uint256 out) {
    require(block.timestamp <= p.deadline, "router deadline");
    require(p.path.length == 43, "path");
    address tin = address(bytes20(p.path[0:20])); address tout = address(bytes20(p.path[23:43]));
    if (mode == 3) return 0;
    if (mode == 4) { MockToken(tin).transferFrom(msg.sender, address(this), p.amountIn * 2); MockToken(tout).mint(p.recipient, p.amountIn); return p.amountIn; }
    if (mode == 2) { (bool ok,) = reenterTarget.call(reenterData); require(ok, "reenter failed"); }
    MockToken(tin).transferFrom(msg.sender, address(this), p.amountIn);
    out = p.amountIn * rateNum / rateDen;
    if (mode == 1) out = out / 2;
    MockToken(tout).mint(p.recipient, out);
  }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// Signature and risk checks for ReignGuardT2, split out so every contract deploys under Tachi's 1,000,000 gas cap.
/// Stateless view. The EIP-712 domain uses msg.sender as verifyingContract, so a signature is only valid for the
/// guard that calls this (a guard calls it with a staticcall; anyone else only gets a result for their own address).
contract ApprovalsT {
  address public immutable analyst; address public immutable humanSigner;
  uint256 public immutable riskThreshold; uint256 public immutable maxDivergence;
  error Fail(uint8 code);
  bytes32 private constant ANALYST_T = keccak256("AnalystApproval(bytes32 decisionHash,uint256 riskScore,uint256 expiry)");
  bytes32 private constant HUMAN_T = keccak256("HumanApproval(bytes32 decisionHash,uint256 expiry)");
  bytes32 private constant DOMAIN_T = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
  uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

  constructor(address _analyst, address _human, uint256 _riskThreshold, uint256 _maxDivergence) {
    if (_analyst == address(0) || _human == address(0) || _analyst == _human) revert Fail(16);
    analyst = _analyst; humanSigner = _human; riskThreshold = _riskThreshold; maxDivergence = _maxDivergence;
  }

  function domainSeparatorFor(address guard) public view returns (bytes32) {
    return keccak256(abi.encode(DOMAIN_T, keccak256("ReignGuardT2"), keccak256("1"), block.chainid, guard));
  }
  function _signer(bytes32 sh, bytes calldata sig) private view returns (address) {
    if (sig.length != 65) return address(0);
    bytes32 r; bytes32 s; uint8 v;
    assembly { r := calldataload(sig.offset) s := calldataload(add(sig.offset, 32)) v := byte(0, calldataload(add(sig.offset, 64))) }
    if (uint256(s) > HALF_N || (v != 27 && v != 28)) return address(0);
    return ecrecover(keccak256(abi.encodePacked("\x19\x01", domainSeparatorFor(msg.sender), sh)), v, r, s);
  }

  /// Returns the effective risk. Reverts Fail(7) analyst expired, 8 analyst sig, 9 divergence, 10 risk, 11 human expired, 12 human sig.
  function verify(bytes32 dh, uint256 agentRisk, uint256 risk, uint256 aExp, bytes calldata aSig, bool needHuman, uint256 hExp, bytes calldata hSig)
    external view returns (uint256 eff)
  {
    if (block.timestamp > aExp) revert Fail(7);
    if (_signer(keccak256(abi.encode(ANALYST_T, dh, risk, aExp)), aSig) != analyst) revert Fail(8);
    uint256 hi = agentRisk > risk ? agentRisk : risk; uint256 lo = agentRisk > risk ? risk : agentRisk;
    if (hi - lo > maxDivergence) revert Fail(9);
    if (hi >= riskThreshold) revert Fail(10);
    if (needHuman) {
      if (block.timestamp > hExp) revert Fail(11);
      if (_signer(keccak256(abi.encode(HUMAN_T, dh, hExp)), hSig) != humanSigner) revert Fail(12);
    }
    return hi;
  }
}

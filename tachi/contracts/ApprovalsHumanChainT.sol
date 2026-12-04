// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// Same checks as ApprovalsT, but the HUMAN signature domain uses a configurable chainId, split out so every contract deploys under Tachi's 1,000,000 gas cap.
/// Why: Tachi has no EVM JSON-RPC that a wallet can add as a network, and wallets refuse EIP-712 signing when the domain chainId differs from the selected network.
/// So the human signs under a chain the wallet already has (for example Sepolia, 11155111). The signed decisionHash still binds the Tachi chainId, the guard address, the nonce and every action field,
/// so the signature cannot be used for any other action or guard. The analyst domain stays on the Tachi chainId.
/// Stateless view. The EIP-712 domain uses msg.sender as verifyingContract, so a signature is only valid for the
/// guard that calls this (a guard calls it with a staticcall; anyone else only gets a result for their own address).
contract ApprovalsHumanChainT {
  address public immutable analyst; address public immutable humanSigner;
  uint256 public immutable riskThreshold; uint256 public immutable maxDivergence; uint256 public immutable humanChainId;
  error Fail(uint8 code);
  bytes32 private constant ANALYST_T = keccak256("AnalystApproval(bytes32 decisionHash,uint256 riskScore,uint256 expiry)");
  bytes32 private constant HUMAN_T = keccak256("HumanApproval(bytes32 decisionHash,uint256 expiry)");
  bytes32 private constant DOMAIN_T = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
  uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

  constructor(address _analyst, address _human, uint256 _riskThreshold, uint256 _maxDivergence, uint256 _humanChainId) {
    if (_analyst == address(0) || _human == address(0) || _analyst == _human || _humanChainId == 0) revert Fail(16);
    humanChainId = _humanChainId;
    analyst = _analyst; humanSigner = _human; riskThreshold = _riskThreshold; maxDivergence = _maxDivergence;
  }

  function domainSeparatorFor(address guard, uint256 cid) public pure returns (bytes32) {
    return keccak256(abi.encode(DOMAIN_T, keccak256("ReignGuardT2"), keccak256("1"), cid, guard));
  }
  function _signer(bytes32 sh, bytes calldata sig, uint256 cid) private view returns (address) {
    if (sig.length != 65) return address(0);
    bytes32 r; bytes32 s; uint8 v;
    assembly { r := calldataload(sig.offset) s := calldataload(add(sig.offset, 32)) v := byte(0, calldataload(add(sig.offset, 64))) }
    if (uint256(s) > HALF_N || (v != 27 && v != 28)) return address(0);
    return ecrecover(keccak256(abi.encodePacked("\x19\x01", domainSeparatorFor(msg.sender, cid), sh)), v, r, s);
  }

  /// Returns the effective risk. Reverts Fail(7) analyst expired, 8 analyst sig, 9 divergence, 10 risk, 11 human expired, 12 human sig.
  function verify(bytes32 dh, uint256 agentRisk, uint256 risk, uint256 aExp, bytes calldata aSig, bool needHuman, uint256 hExp, bytes calldata hSig)
    external view returns (uint256 eff)
  {
    if (block.timestamp > aExp) revert Fail(7);
    if (_signer(keccak256(abi.encode(ANALYST_T, dh, risk, aExp)), aSig, block.chainid) != analyst) revert Fail(8);
    uint256 hi = agentRisk > risk ? agentRisk : risk; uint256 lo = agentRisk > risk ? risk : agentRisk;
    if (hi - lo > maxDivergence) revert Fail(9);
    if (hi >= riskThreshold) revert Fail(10);
    if (needHuman) {
      if (block.timestamp > hExp) revert Fail(11);
      if (_signer(keccak256(abi.encode(HUMAN_T, dh, hExp)), hSig, humanChainId) != humanSigner) revert Fail(12);
    }
    return hi;
  }
}

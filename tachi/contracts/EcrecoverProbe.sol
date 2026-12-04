// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
/// Probe only (never deployed): does the Tachi EVM implement the ecrecover precompile? The constructor reverts unless it recovers `want`.
contract EcrecoverProbe {
  constructor(bytes32 h, uint8 v, bytes32 r, bytes32 s, address want) { require(ecrecover(h, v, r, s) == want, "ecrecover wrong"); }
}

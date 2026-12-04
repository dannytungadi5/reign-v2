// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// Rolling spend window for ReignGuardT2, same scheme as Regent: 25 hourly buckets, the sum of the current hour
/// and the previous 24 (conservative). Only the guard can add spend.
contract SpendWindowT {
  address public immutable guard; uint256 public immutable maxPerDay;
  uint256[25] private buckets; uint256[25] private bucketHour;
  error Fail(uint8 code);
  constructor(address _guard, uint256 _maxPerDay) { guard = _guard; maxPerDay = _maxPerDay; }

  function spentInWindow() public view returns (uint256 total) {
    uint256 h = block.timestamp / 1 hours;
    for (uint256 i; i < 25; i++) if (bucketHour[i] != 0 && bucketHour[i] + 24 >= h) total += buckets[i];
  }
  /// Reverts Fail(13) if the window would pass maxPerDay.
  function spend(uint256 amt) external {
    if (msg.sender != guard) revert Fail(1);
    uint256 h = block.timestamp / 1 hours; uint256 i = h % 25;
    if (bucketHour[i] != h) { bucketHour[i] = h; buckets[i] = 0; }
    buckets[i] += amt;
    if (spentInWindow() > maxPerDay) revert Fail(13);
  }
}

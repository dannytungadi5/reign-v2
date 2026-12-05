Re-run of the read-only checks on 5 Dec 2026, 19:02-19:03 WITA (11:02-11:03 UTC), from a working copy of this repository head 0c78146 (b6e6be3 before the 5 Dec history cleanup, same tree) plus later uncommitted docs.
- verify-run.txt: `node agent2/verify.mjs`, final line VERIFIED, exit 0.
- parity-run.txt: `node scripts/verify-parity.mjs`, failures 0, exit 0. The first attempt in the same minute failed with a missing local artifact path (Tachi build output not present in the working copy); the file holds the successful second run.
- ens-check-run.txt: `node ens/check.mjs` (stock viem, Sepolia), exit 0.
These runs read public data only and send nothing.

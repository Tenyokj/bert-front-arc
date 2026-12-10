# V4 Dependency Patch - 10 December 2026

Later same-day decision: [Mocha migration and owner-approved testnet restrictions](V4-DEPENDENCY-DECISIONS-2026-12-10.md).
This earlier table predates that migration; no claim of a clean audit is made.

Status: local dependency-only remediation, not public deployment or clean audit.
This supplements the earlier same-day [triage](V4-DEPENDENCY-TRIAGE-2026-12-10.md)
and [functional candidate acceptance](V4-FINAL-CANDIDATE.md). Their pre-patch
input hashes and audit snapshots remain historical evidence.

## Changes

- Viem 2.57.11 -> 2.58.11 across Core, dApp and Console. Frontend stays on
  Wagmi 2.19.5 / RainbowKit 2.2.11; no connector implementation changes.
- `cross-spawn` 7.1.1 in all four trees, same-major scoped overrides. See the
  [upstream command-injection fix](https://github.com/advisories/GHSA-w3gc-668g-rf8f).
- `ws` 8.23.1 / 7.5.14, preserving each consumer's major. A compatible lockfile
  refresh removed Hardhat's stale nested 8.22 copy; install success alone had not
  done so. See the [upstream fix](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).
- Frontend/Graph `follow-redirects` 1.16.3. Existing Graph decompressor protections
  and CLI 0.98.1 stay pinned; no audit-suggested CLI downgrade was accepted.

Hardhat 3.21.0, ethers 6.17.0, Mocha 11.8.0, direct TypeScript versions,
OpenZeppelin 5.0.2, Solidity sources and compiler/deployment settings are unchanged.
The 161 contract/reference files in the prior freeze are byte-identical.
No contract deployment, storage migration or public-chain transaction is required
or performed by this patch. `npm audit fix --force` was not used.

## Audit Results

These are package/metavulnerability counts in four separate lockfiles, not unique
Solidity exploits. The post-patch audit remains nonzero.

| Scope | Before: Critical / High / total | After: Critical / High / total |
| --- | --- | --- |
| Core | 1 / 18 / 25 | 0 / 14 / 20 |
| Frontend | 1 / 26 / 45 | 0 / 17 / 38 |
| Console | 1 / 2 / 10 | 0 / 0 / 7 |
| Graph toolchain | 3 / 9 / 23 | 0 / 9 / 20 |

No `ws` or `cross-spawn` advisory remains in these snapshots. High chains remain
through legacy Zod 3, Mocha's serialize-javascript, frontend query-string/
decode-uri-component and Graph apisauce/old axios. Console retains Moderate
findings. Full reachability is not proven safe.

Zod 4 is not substituted into legacy Zod 3 consumers. The available URI decoder
fix changes CommonJS/ESM compatibility; old axios through apisauce likewise needs
an owning-tool migration rather than a blanket major override. These risks are
open, not suppressed or declared false positives. A later migration or explicitly
reviewed bounded testnet exception is still needed before approving public rollout.
Do not run untrusted configs/plugins/tests with deployment credentials.

## Verification And Limits

The [post-patch evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-dependency-patch-2026-12-10.json)
records actual completed checks, audit findings and input/lockfile hashes:
459 Core tests after clean install; 322 frontend; 28 Console; 3 dependency/
transport; 22 offline guards; 8 Graph generator; 8 Graph extraction/toolchain tests.
Transport tests use actual ethers and Viem WebSocket clients on an owned mock RPC;
benign cross-spawn argument checks on macOS are not Windows exploit testing.

Production browser Organizer/Jury paths passed with patched dependencies, including
local ERC-20 settlement, refusal, correction, wallet-response loss/reload/recovery
and fixed-recipient withdrawals. Frontend production build/typecheck is part of
that runner. Console production build/lint and Graph codegen/build also passed.
The design guard retains protected-source comparisons; only the reviewed package/
lockfile bytes have new exact hash pins, not a blanket exemption.

Preview dependencies are now isolated from the old working copy. V4's ignored
Graph dependency symlink points to the preview's patched `subgraph/node_modules`.
These local folders/symlinks are not committed. User-cache permission errors were
handled with owned temporary npm caches, not sudo, global npm changes or force.

Coverage, Slither, complete Community browser and live Graph reorg/replay passed
earlier the same day **before this patch**; they were not repeated post-patch.
No new Solidity behavior is introduced. Refresh the candidate file freeze after
this supplement; the old freeze must not authorize changed package files.

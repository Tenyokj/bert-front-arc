# V4 Candidate Dependency Triage - 10 December 2026

Later same-day update: see the [compatible dependency patch](V4-DEPENDENCY-PATCH-2026-12-10.md)
for remediation and current counts. The snapshot below predates that patch.

Status: **open dependency findings; no package upgrades in this acceptance pass**.
This supplements, rather than overwrites, earlier dated dependency reviews.
Slither analyzes Solidity; npm advisories concern the developer/server/client
toolchain. Passing either contract tests or the Slither High review gate does
not close npm findings. Package-level ancestor/metavulnerability counts are not
counts of independently proven exploitable BERT bugs.

## Fresh Root Audits

| Lockfile scope | Critical | High | Moderate | Low | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Core | 1 | 18 | 5 | 1 | 25 |
| Frontend root | 1 | 26 | 18 | 0 | 45 |
| Console | 1 | 2 | 7 | 0 | 10 |

These are complete root trees, not `--omit=dev` results. The existing Graph
toolchain has its own `subgraph/package-lock.json`; its separate final audit is
recorded in the machine-readable candidate report. Root counts must not be
presented as clearing that nested toolchain. Package versions/lockfiles were
not silently updated to make the acceptance output green.

## Important Boundaries

- `cross-spawn` is reported Critical at package level in all three root audits.
  The affected dependency is development tooling. The reviewed command-injection
  advisories concern Windows command/batch invocation with attacker-controlled
  input; this macOS rehearsal does not demonstrate that Windows attack path.
  This is an applicability boundary, not a dismissal or proof that contributor
  Windows environments are safe. The follow-up fix must include 7.1.1 or later
  compatible code, not just an earlier incomplete patch. See the
  [upstream advisory](https://github.com/advisories/GHSA-w3gc-668g-rf8f).
- `ws` has an open High memory-exhaustion advisory when a malicious WebSocket
  peer floods automatic responses. It is pulled through Core ethers/viem/Hardhat,
  the wallet stack and Console viem. Current local HTTP RPC tests do not establish
  WebSocket safety. The upstream patched 8.x line starts at 8.23.0; older major
  branches have distinct backports. Review each dependency requirement, not a
  blanket incompatible override. See the
  [upstream advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).
- Legacy Zod constrained-collection validation remains open in Hardhat/wallet
  dependencies. Replacing Zod 3 with Zod 4 without the owning SDK migration is
  not accepted as a compatibility-preserving fix. Existing validation/compatibility
  regression tests do not remove the underlying dependency advisory.
- Core Mocha's `serialize-javascript` and related chains remain open; the proposed
  major Mocha/plugin migration is not part of this source freeze.
- Frontend `decode-uri-component` and `follow-redirects` also have High advisories.
  Full application-specific reachability and all untrusted input paths have not
  been proven safe. Include these in the dependency follow-up rather than
  inferring that a successful browser scenario makes them unreachable.

## Release Treatment

The separate Graph CLI lockfile reports 23 package findings: 3 Critical,
9 High and 11 Moderate. Its Critical entries include `cross-spawn` and parent
packages `gluegun`/`@graphprotocol/graph-cli`; these are dependency chains, not
three independent critical Solidity exploits. The suggested CLI downgrade is
not applied. This build-time scope still needs review for untrusted inputs and
CI/deployment credentials, even though it is not browser runtime code.

The V4 source can be prepared for review with public writes OFF, but **dependency
security is not accepted as clean**. Before approving public rollout, resolve
compatible dependency updates in a dedicated security change with lockfile review
and regression runs, or obtain an explicit, bounded testnet risk decision after
review. Mainnet safety or a zero-vulnerability release is not established.

Do not run `npm audit fix --force`, accept proposed Hardhat major downgrades or
dismiss alerts solely because their affected package is transitive. Run untrusted
contributor code without deployment keys/production credentials. Do not copy real
`.env` into PRs, fixtures, CI logs or evidence. None of these npm packages execute
inside already deployed EVM bytecode; this distinction does not remove offchain
key-handling or service-availability risks.

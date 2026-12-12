# V4 Final Candidate - 10 December 2026

**Later status, 12 December:** [Arc acceptance](V4-ARC-ACCEPTANCE.md) records the
deployed infrastructure, public Organizer settlement and automated native-fork
Jury/Community checks. The 10 December report and pending-rollout statements
below are historical, not the current publication status. Main-client publication
is complete; use the [V4 release record](V4-ARC-TESTNET-RELEASE.md) for publication status.

Latest gate decision: [restricted testnet exception and further remediation](V4-DEPENDENCY-DECISIONS-2026-12-10.md).
The dependency decision is conditionally accepted for this exact Arc Testnet
candidate, not mainnet, real assets or public transaction authorization.

Later same-day amendment: [dependency patch and remaining risks](V4-DEPENDENCY-PATCH-2026-12-10.md).
The original functional report below retains its pre-patch dependency hashes and
audit snapshots; use the supplement for fresh post-patch checks and audit counts.

This is stage 2 of the current five-step release plan: integrated local
acceptance and PR preparation, not a public release. The evidence generator
finished successfully: the bounded functional matrix below is accepted locally;
dependency security remains open and no public rollout approval is implied.
See [portable run evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-final-candidate-2026-12-10.json).

## Acceptance Scope

| Check | Fresh acceptance evidence |
| --- | --- |
| Core ordinary suite | 459 passing |
| Core coverage suite | 459 passing; 92.19% lines, 89.65% statements |
| Frontend / generator / Console / offline guards | 321 / 8 / 27 / 22 passing |
| Compiled ABI provenance | 8 V4 and 5 snapshot ABI arrays |
| Contract documentation | 91 source references verified |
| Production browser | New Community: 3 setup transactions, 8 UI Members within 21 membership transactions, then 42 V4 Community order transactions |
| Other production browser lanes | Organizer, Jury, applications/contest, corrections, settlement, refunds and fee forwarding |
| Actual local Graph and Console | 63 V4 logs, orphan removal, independent replay and block-pinned Console reconciliation |
| Console unavailable-state smoke | 1440px and 390px, actual unconfigured API, no horizontal overflow or page errors |
| Static/build checks | Frontend scoped lint, Console lint/types/build; frontend production builds in both browser fixtures |

Browser runs use an owned local chain, actual compiled contracts and an injected
TEST wallet. Token, verification and infrastructure fixtures are not a real
MetaMask/backend/faucet or native Arc USDC pilot. The order follows the UI-created
snapshot Hub and UI Member joins; existing Community custody is checked separately.

Early final Community attempts typed required setup/brief fields before hydration
and never submitted because browser validation blocked them. Both runners now wait
for enabled UI and assert the name/title. Both complete scenarios passed on rerun;
an earlier successful narrow Member test was not substituted for this acceptance.

## Security Is Not All Green

Fresh Slither reports **33 High, 23 Medium, 100 Low and 113 Informational**.
All 33 High match the reviewed gate; no new High baseline mismatch is reported.
This is not a declaration that all warnings are false, nor clearance of lower
severity findings. No detector suppression or independent audit is implied.

Fresh npm audits remain open across separate Core, frontend, Console and Graph
lockfiles. Read [dependency triage](V4-DEPENDENCY-TRIAGE-2026-12-10.md): package
counts are not unique protocol exploits. No forced update or compatibility-
breaking dependency downgrade was performed for a green badge.

**Functional candidate review can proceed with public writes OFF. Public rollout
approval still needs dependency fixes or an explicit bounded testnet risk decision
after exposure review.** This document does not approve such an exception.

Core whitespace warnings in owner-added NOTICE headers are preserved. Reformatting
reviewed Solidity headers would change metadata, so those cosmetic warnings are
not silently removed during the source freeze. Machine-local `node_modules`
symlinks, `.DS_Store`, private environment files and generated runtime output are
not PR inputs.

## PR Preparation

Local descriptions: [Core](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/pull-requests/v4-core.md),
[frontend](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/pull-requests/v4-frontend.md), [Console](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/pull-requests/v4-console.md).
Frontend and Console remain draft candidates until the controlled public rollout
and actual indexing configuration are reviewed. These files do not create PRs.
Core includes the owner's requested NOTICE additions as well as V4 changes.

After all documentation/mirror changes, record and recheck exact worktree inputs:

```bash
node scripts/local/report-v4-dependency-decisions.mjs
node scripts/local/freeze-v4-candidate.mjs 2026-12-10
node scripts/local/freeze-v4-candidate.mjs 2026-12-10 --check
```

The generated `release-config/v4-pr-candidate-2026-12-10.json` commits file hashes,
not Git commits, signatures or live deployment evidence. Review its enumerated
files before staging. A changed input requires a new review/freeze. Historical
acceptance reports remain historical rather than being relabelled as fresh runs.

## Remaining Release Gates

1. Finish stage 2 PR review with the recorded restricted dependency decision, and
   publish reviewed PRs only when authorized.
2. Separately authorize the new infrastructure deployment and inspect the exact
   receipts/runtime/owner manifest. Old Factories, Communities and Pool allowlist
   are not changed by this candidate.
3. Publish/sync the isolated V4 Graph, configure the read-only Console and verify
   contract sources on the explorer.
4. Execute the bounded native Arc USDC pilot, reconcile actual receipts and then
   publish the final release status.

No public manifest is installed (`v4ArcRelease = null`), no public transactions
are sent and no commits/pushes/merges are performed by this local acceptance.
V4 is immutable and has no built-in arbitration. Neither successful tests nor a
merge guarantees objective work quality, mainnet safety or absence of all bugs.

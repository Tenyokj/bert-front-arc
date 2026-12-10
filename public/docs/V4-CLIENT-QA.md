# V4 Client QA - 5 December 2026

This is the historical 5 December matrix. For the later snapshot Member UI,
integrated rerun and open dependency-security gate, use the
[10 December candidate acceptance](V4-FINAL-CANDIDATE.md). Do not treat the
historical release-stage numbering below as the current five-step rollout plan.

**Stage 5 accepted for the bounded local matrix below. Stage 6 public release
is not complete.** This is regression evidence, not an independent audit,
universal branch coverage or mainnet certification.

Generated input/source SHA-256 commitments:
[v4-client-rollout-2026-12-05.json](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-client-rollout-2026-12-05.json).
Historical 3 December contract/coverage reports remain unchanged.

## Fresh Results

| Check | Result |
| --- | --- |
| Full Core ordinary suite | 459 passing |
| Full Core coverage suite | 459 passing; 92.19% lines, 89.65% statements |
| Frontend regressions | 301 passing |
| Graph generator regressions | 8 passing |
| Console and Treasury reader regressions | 27 passing |
| Deployment phase/config/journal guards | 11 passing, including existing V2.4 recovery tests and fixed-nonce race protection |
| Slither review-gate regressions | 11 passing |
| ABI provenance | All 8 reviewed V4 ABI arrays match normal Core artifacts |
| Frontend production build | Fresh webpack build with TypeScript passed |
| Frontend scoped V4 lint | Passed |
| Unconfigured desktop/mobile smoke | Passed; errors and signing/writes arrays empty |
| Contract reference inventory | All 91 Solidity source references match |

Production-fixture builds are separate from the developer preview. AssemblyScript
indexer source is excluded from Next's TypeScript project. The existing wallet
library is retained; no public V4 signing is enabled.

## Actual Browser And Chain Evidence

The runners own local Hardhat chain 31337, real compiled V4/V3/Treasury contracts,
MockUSDC and mock legacy dependencies. The EIP-1193 wallet is injected TEST tooling,
**not real MetaMask**. No public chain transaction is sent.

| Mode | Browser scenarios and actual settlement |
| --- | --- |
| Organizer | Original UI draft creation, selection/decline and full refund. Additional positive delivery: UI award, acceptance, proof, direct review, missing-response/reload recovery, separate withdrawals/fee forwarding/savings refund. Accepted 400 =388 executor +12 Treasury; 600 original sponsor savings. |
| Jury | UI draft/funding/application, fixed two-of-three selection, no award on one ballot, separate execution/acceptance, correction, new proof ID, stale-proof rejection and two-stage settlement. Accepted 900 =873 executor +27 Treasury. |
| Community | 42 UI receipts: draft, Admin consent, exact funding, applications/withdrawal, permanent exclusions, historical electorate, four-of-seven quorum, separate selection/acceptance, correction and two-stage settlement. Accepted 800 =776 executor +24 Treasury; 200 original human sponsor savings. |

Additional positive Organizer creation/funding/application and original Organizer
comparison setup are owned-node fixture calls. Their selection/delivery are UI
actions, not falsely attributed to UI setup. Existing Community construction and
eight memberships are also setup fixtures. Final Community escrow balance/credits
are zero; pre-existing membership custody remains 80 raw units. Approval is not a
wallet transfer; ballots alone do not execute decisions.

Production browser runs verify unknown-result locks, reload, wrong-hash rejection
and exact read-only recovery, not automatic resend or nonce increment. Mobile
390px checks include no horizontal overflow; desktop smoke uses 1440px.

## Graph And Console

The production Community scenario then runs actual Graph Node 0.45.0:

- All 63 actual V4 logs reconcile by chain/transaction/log identity, including
  constructor/same-block child discovery; no double counting.
- A real one-block snapshot/revert/replacement removes the orphan request/event
  and restores observed counters.
- Independent clean replay has a distinct deployment CID and identical state.
- The actual Console reader pins the Graph block hash and verifies displayed
  request fields against canonical RPC at the same block.
- Counters remain observed-only, not a claim of exhaustive public history.

Frontend reports: `.e2e-results/v4-client/` and `.e2e-results/v4-community/`.
The committed summary hashes their inputs; frontend
`subgraph-v4/LOCAL-ACCEPTANCE.md` records exact local CIDs and fixture limits.

## Investigated Failures

Earlier dev/HMR retries exposed an assertion deadline shorter than client receipt
checking and a JavaScript parse error after reload. QA now supports dedicated
production builds and configures Playwright assertion deadlines separately from
page defaults. Two fresh production Community UI runs passed; one includes the
full Graph integration. The original dev/HMR parse error's root cause is **not**
declared universally fixed.

One production run completed the browser scenario while Docker was unavailable.
It is not counted as Graph success. Cleanup now preserves the primary failure
and saves its report even if Docker cleanup also fails. The later complete run
succeeded and cleaned only its owned services/volumes.

Rollout tests initially rejected stale compiler inputs in the isolated normal
size-artifact directory. Its helper now cleans only its own size cache/output
before compiling. Strict provenance was retained, not bypassed. Repeated full
coverage passed all 459 tests. No Solidity business logic changed in this QA pass.

## Slither

A fresh clean-compile scan reports **33 High, 23 Medium, 100 Low and 113
Informational**. All 33 High match existing reviewed groups; there is no new
untriaged High in this scan. This is **not** zero findings or a statement that
every warning is false. Privileged-authority, exact-transfer token and canonical
deployment trust assumptions remain. The High gate does not clear other severities.

The gate first stopped on deliberate candidate-config drift. Two explicit manual
amendments pin the approved new-Factory/dependency config and test-helper clean
build change. No Solidity hash, detector fingerprint, severity or suppression was
changed. Rechecking the same freshly scanned report passes with errors[]. The
historical 3 December acceptance report is preserved, not silently rewritten.

## Remaining Public Stage

See [the controlled rollout runbook](V4-CONTROLLED-ROLLOUT.md):

1. Reviewed release/provenance guard for Arc wallet writes and a usable
   origin-authenticated snapshot Community setup path. Do not blanket-replace
   local chain IDs or reuse old Community histories.
2. Authorized new infrastructure deployment, exact public receipts/runtime pins
   and separate explorer source verification; no upgrades to old Communities.
3. Public isolated Graph deployment/sync, Console configuration, bounded native
   Arc USDC pilot and final release publication.

Do not announce V4 publicly operational because this local matrix passed.
No built-in arbitration/objective-quality guarantee is promised.

## Reproduce

From Core:

```bash
npx hardhat test
npx hardhat test --coverage
npm run security:slither
node --test scripts/deploy/v4-rollout.test.mjs scripts/deploy/v2-4-rollout.test.mjs
```

From the frontend candidate, after normal Core compilation:

```bash
npm test
node --test subgraph-v4/scripts/prepare.test.mjs
V4_BROWSER_PRODUCTION=1 node scripts/e2e/v4-create-local.mjs
V4_BROWSER_PRODUCTION=1 V4_GRAPH_ACCEPTANCE=1 node scripts/e2e/v4-community-local.mjs
```

Run browser fixtures sequentially; both restore generated Next type state. Graph
needs Docker and owns only its uniquely named stack. Do not clean or instrument
Core artifacts while browser fixtures use them.

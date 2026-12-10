# V4 Local Indexer Acceptance - 5 December 2026

**Latest run passed: production-browser settlement + Graph + Console. Local only.**

## Production-Browser Integration

```bash
V4_BROWSER_PRODUCTION=1 V4_GRAPH_ACCEPTANCE=1 node scripts/e2e/v4-community-local.mjs
```

Fresh5December run:42 browser-driven Community receipts, no page errors, two-stage
correction/approval/withdrawal/refund/fee settlement. All **63** actual V4 logs
reconcile with Graph. The extra browser lifecycle event is included, not dropped
to match the older62-log contract-only fixture. Actual one-block reorg removes
the orphan request; independent clean replay yields identical state; the real
Console block-hash-pinned reader agrees with RPC. Final800 MockUSDC gross =776
executor +24 Treasury;200 original sponsor refund, zero escrow balance/credits.

Primary CID:`QmQk1dEKW38iRrzpuGTkXdhpW4fZb94qcMwxcJQNN7Vz9p`.
Independent replay CID:`QmfCnS4nXYaFY6d5iQbV3xwsZm2R2VGxZTbG7YjdRuNeHZ`.
These are local IPFS identifiers, not public Studio endpoints.

An earlier production-browser run passed the42 UI receipts but could not start
Graph while Docker was unavailable. The runner now preserves that primary error
and writes its report even if cleanup also fails. After Docker was started, the
complete command above exited successfully and removed only its owned stack.

## Prior Contract-Only Run

The earlier5December result below remains useful separate evidence; it must not
be presented as browser coverage.

Command from the frontend candidate:

```bash
V4_GRAPH_CONTRACT_FIXTURE=1 node scripts/e2e/v4-community-local.mjs
```

Actual compiled V3 origin/Hub/history and V4 registry/Community consent/policy/
escrow/router/Treasury execute on owned Hardhat31337 with MockUSDC. No public
transactions or deployment. Graph Node0.45.0 indexes actual RPC logs and reads.

- All **62** emitted V4 logs reconcile by chain/transaction/log ID, including
  same-block constructor/child discovery; no double counting.
- Two applications, one withdrawn, complete seven-Member electorate, threshold4,
  selection, correction, new proof, two approvals and separate withdrawals.
- 800 gross MockUSDC =776 executor +24 Treasury; 200 sponsor savings refund.
  Escrow is completed with zero outstanding credits. These are distinct counters.
- Actual one-block reorg: temporary second request/event disappears and observed
  counters return to the original state after replacement blocks.
- A separate clean replay matches entity/event state exactly. Its deployment CID
  differs, so it is not merely another name for the original deployment store.
- Actual Console reader pins Graph by block hash and reconciles displayed request
  fields against canonical RPC at the same block.

Primary CID: `QmQk1dEKW38iRrzpuGTkXdhpW4fZb94qcMwxcJQNN7Vz9p`.
Replay CID: `QmTU8P3yAMdVtFaxiFavxZnCnALmnYYuhqK3MyQdDGuJDn`.
These are local IPFS deployment identifiers, not public Studio endpoints.

Other checks:309 frontend/generator tests,27 Console/Treasury tests,8 ABI drift
checks, Console TypeScript/scoped lint/webpack build, actual unconfigured API503,
invalid pagination400 and desktop1440/mobile390 unavailable-state smoke pass.

Generated evidence: `.e2e-results/v4-community/v4-graph-acceptance.json`.
The runner removed its own local services/volumes. Dependencies and public
V2/V3 indexers were not upgraded or replaced.

## Still Open

This is not runtime coverage of every Organizer/Jury branch, deliberately partial
indexes, deeper reorgs, every wallet/browser, native Arc USDC or public services.
Earlier dev/HMR browser retries exposed a receipt-check timeout and a JavaScript
parse error after reload. The production-fixture runner now builds/starts isolated
Next output, configures Playwright assertions independently of page timeouts,
and allows the receipt-check window to complete. Both fresh production Community
UI runs passed; one includes the full Graph integration above. This does not
prove the original dev/HMR parse error is fixed under every environment.
Stage6 public deployment/provenance/pilot/release remains separate. Core coverage
and Slither were not rerun by this client/indexer task; no independent audit is
claimed. V4 still has no built-in arbitration or objective-quality guarantee.

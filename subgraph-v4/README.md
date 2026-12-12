# V4 Candidate Indexer

Separate, local-first Graph schema and mappings for Sponsored Requests. This does
not alter the deployed V2/V3 indexers or establish a public V4 deployment.
See [5 December local acceptance](LOCAL-ACCEPTANCE.md) for verified scope and gaps.

## Explicit Configuration

Reuse the reviewed Graph toolchain from `subgraph/package-lock.json`; no new
dependency versions are selected by this directory. From the frontend root:

```bash
npm --prefix subgraph ci
ln -s ../subgraph/node_modules subgraph-v4/node_modules
cd subgraph-v4
node scripts/prepare.mjs local.example.json
./node_modules/.bin/graph codegen subgraph.yaml
./node_modules/.bin/graph build subgraph.yaml
node --test scripts/prepare.test.mjs
```

Skip creating the symlink if an equivalent toolchain link already exists.
`local.example.json` has **compile-only placeholder addresses**, not deployed
contracts. Use a separate JSON file with verified `chainId`, matching `network`
and three distinct `{address,startBlock}` entries: `registry`,
`communityRegistry`, `router`. Only chain 31337 / `hardhat` and chain 5042002 /
`arc-testnet` are allowed. There is intentionally no default public manifest.

The generator uses the frontend's eight reviewed V4 ABI arrays, records their
SHA-256 and emits all **41 event handlers**, three root sources and five dynamic
templates. Run `node scripts/sync-v4-abis.mjs --check` from the frontend root to
compare this bundle with current compiled Core artifacts. Generated artifacts,
local configs, dependencies and build output are ignored by Git.

## Read Model

| Entity | Meaning |
| --- | --- |
| `V4Index` | Observed requests/completions, approved gross, executor withdrawals and router fee collection/forwarding. |
| `V4ContractState` | End-of-event-block contract state, root/child linkage, Community consent/electorate and escrow accounting. |
| `V4Application` | Exact application ID, executor, price and commitment hashes; withdrawn entries remain recorded. |
| `V4Event` | Immutable chain/transaction/log identity, block/hash and ordered typed event parameters. |

Root registry events discover requests. The Community directory discovers the
policy and its underlying request/consent. Award events discover escrow and jury
policy. Newly discovered contracts are read immediately, even before funding.
Community directory IDs are not assumed equal to underlying request IDs.

Snapshots use RPC state at the event's block, not intermediate values between
logs in one transaction. Failed getter reads clear the corresponding value and
set `complete=false`; unknown is not zero. No fallback fabricates a healthy read.
The chain/transaction/log ID deduplicates replayed logs. Graph Node owns canonical
block rollback; this mapping does not implement a separate financial ledger.

## Accounting And Coverage Limits

- `OBSERVED_EVENTS_ONLY` is deliberate. Configured start blocks and discovered
  descendants bound coverage; this is not proof of complete protocol history.
- Requests count the root creation once, not again when registered as Community.
- Approved gross, executor credit withdrawal, organizer refund, router collection
  and router forwarding are different events. Completion is not full withdrawal.
- Fee withdrawals use the same escrow event as executor withdrawals; only the
  actual executor contributes to the executor-paid counter.
- Treasury beneficiary releases are shared with other protocol revenue. They are
  not attributed to V4 here, nor represented as a team's withdrawal allowance.
- Commitment hashes do not retrieve or prove the quality of offchain work. There
  is no arbitration service or objective-quality guarantee in this indexer.
- Late-start indexes cannot discover requests whose creation event was missed;
  an absent row or zero observed counter is not proof nothing happened.

## Local Acceptance

From the frontend root, after compiling the Core candidate:

```bash
V4_BROWSER_PRODUCTION=1 V4_GRAPH_ACCEPTANCE=1 node scripts/e2e/v4-community-local.mjs
```

For deterministic indexer debugging without repeating browser interactions:

```bash
V4_GRAPH_CONTRACT_FIXTURE=1 node scripts/e2e/v4-community-local.mjs
```

That alternative drives the Community setup/selection/correction/two-stage
settlement directly through real compiled contracts. The report explicitly marks
it **contract-only**; it must never be reported as a successful browser run.

This owns Hardhat RPC 18546, frontend 13001, a read-only JSON-normalizing RPC bridge
18547 and a uniquely named Docker Compose stack. Ports 19600/19620/19630 are
Graph query/admin/status; IPFS uses 19601. It uses Graph Node 0.45.0, PostgreSQL14
and offline Kubo0.34.1. The bridge normalizes calldata aliases and caps local
`eth_call` gas at EDR's 16,777,216 limit; it forwards actual upstream responses.
An over-budget/reverted getter is still a failed read, never a fabricated result.
The short local chain uses `ETHEREUM_REORG_THRESHOLD=10` so a one-block rollback
does not precede the deployment's retained history. This does not certify deeper
reorgs or change any public indexer's settings. Clean replay uses a distinct
manifest CID, not just another name pointing to the same deployment store.

The runner executes the real compiled Community/V4 browser settlement with mock
USDC, indexes its actual receipts, reconciles every emitted V4 log, exercises a
disposable chain snapshot/revert/replacement, compares an independent clean
replay, then invokes the actual Console block-pinned RPC reader. Evidence is
written to `.e2e-results/v4-community/v4-graph-acceptance.json`; consult its
`status` and checks rather than assuming a command completed successfully.

Only the invocation's own services/volumes are removed. A prior/shared Graph
stack, public RPC, wallet and deployment are not touched. This Community scenario
does not replace separate Organizer/Jury runtime branches, comprehensive client
QA, a native Arc USDC pilot, independent audit or public rollout acceptance.

The Console candidate exposes `/requests` and `/api/v4`; its separate server-side
configuration and reconciliation boundaries are documented in the Console README.

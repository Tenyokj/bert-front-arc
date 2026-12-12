# BERT V4 - Sponsored Requests (Arc Testnet)

V4 adds prefunded sponsored work alongside V2.4 global funding and V3.2.1 Communities.
The contracts, isolated V4 subgraph, Console and main dApp are published on Arc Testnet.

## New Workflows

- Publish a brief and prefund its test-USDC budget; applicants propose competing
  solutions, acceptance criteria and 1-8 ordered milestones.
- Choose Organizer, fixed Jury or snapshot-Community selection and review.
- Deliver proof, request one correction, review stages and settle separate
  executor credits, sponsor refunds and earned fees through immutable escrows.
- New snapshot-capable Communities use full historical membership, conflict
  exclusions and explicit Admin consent. Old Communities are not migrated.
- V4 charges 3% only on accepted gross; all earned V4 fees route to the existing
  RevenueTreasury. Applications and refunds have no protocol fee. V2.4's separate
  20%-of-eligible-fee policy and V2/V3 settings are unchanged.

## Verification

Public Organizer order 1 fully settled: **1 test USDC = 0.776 executor + 0.024
Treasury + 0.20 refund**, with zero residual order custody/credits and reconciled
Graph/Console results. Jury/Community acceptance used a disposable native Arc
fork: **127 local transactions, 39 checks**, including correction, settlement
and no-quorum full refunds. These are not public Jury/Community pilot receipts.

Frontend: **324 passing tests**, successful production build/TypeScript and
targeted lint; mobile/desktop landing checks. The dated 10 December Core runs
each passed 459 ordinary/coverage tests. No new independent audit is claimed.

## Read Before Use

**Arc Testnet only, chain 5042002; test assets have no monetary value.**
There is no built-in arbitration or guarantee of subjective work acceptance.
V4 orders are immutable and have no global emergency pause. Demo verification
is not proof of personhood. Reviewed Slither findings and restricted dependency
exceptions remain documented, not declared absent. Mainnet is unsupported.

[Use V4](https://bertdao.vercel.app/v4) ·
[Read the guide](https://bertdao-docs.vercel.app/#v4-overview) ·
[Console](https://bertdao-console.vercel.app/requests) ·
[Addresses, evidence and limits](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/V4-ARC-TESTNET-RELEASE.md)

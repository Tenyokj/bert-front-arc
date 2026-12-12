# BERT V4 - Sponsored Requests (Arc Testnet)

V4 adds prefunded sponsored work alongside V2.4 global funding and V3.2.1 Communities.
The contracts, isolated V4 subgraph, Console and main dApp are published on Arc Testnet.

## From A Brief To Staged Delivery

V2 lets builders propose ideas for global funding. V3 gives Communities their own
governance and treasuries. **V4 starts with a sponsor's defined need:** publish a
brief, prefund its budget, compare competing approaches and pay for accepted work
in stages. It is an additional module, not a migration of existing grants or
Community balances.

1. **Define and fund the request.** The organizer fixes the brief commitment,
   budget, application/selection deadlines and decision policy. Token approval
   and actual funding are separate transactions; an allowance is not a funded order.
2. **Compare applications.** Executors propose their approach, acceptance agreement
   and 1-8 ordered milestones within the available gross budget. Applying does not
   require a token payment, but network gas still applies. Applicants should propose
   a solution, not deliver an entire project for free before selection.
3. **Select and agree.** Selection opens after intake closes. The selected price
   funds an isolated delivery escrow; any selection savings become an organizer
   refund credit. The executor explicitly accepts the agreement before its first
   delivery deadline starts.
4. **Deliver and review.** Proof is submitted for each stage. The configured
   authority can approve it or request the permitted correction. Later milestones
   have their own start and delivery windows. Silence never approves work.
5. **Settle separately.** An accepted stage creates irrevocable executor and fee
   credits. Withdrawals, unused-budget refunds, fee collection and Treasury
   forwarding are distinct, fixed-recipient actions, not one ambiguous payout.

## Three Decision Modes

- **Organizer:** the sponsor directly selects the executor and reviews milestone
  proof. This is the simplest mode, with explicit trust in the sponsor's judgment.
- **Jury:** a fixed, independent roster selects and reviews using its configured
  full-roster threshold, which must be a strict majority. Abstention does not
  reduce that threshold.
- **Community:** one eligible historical Member address has one vote. Decisions
  require a strict majority of the entire eligible cohort and at least three
  approvals, not just a majority of those who turn up.

Community mode adds full historical membership checkpoints through a **new
snapshot-capable Factory and authenticated Hub origin**. Current Admin quorum
must consent to the exact request and snapshot. This does not authorize spending
the Community Treasury. Organizers, fixed revenue beneficiaries and all applicants
are excluded from the relevant electorate; losing or withdrawing an application
does not restore that order's voting rights. Address-level checks do not detect
related wallets. Old Factories and existing Community histories are not upgraded
or imported.

## Money And Trust Boundaries

The V4 Arc Testnet commission is **3% of accepted milestone gross**, withheld
within the agreed budget: an accepted 100 USDC stage means 97 to the executor
and 3 earned fee. All earned V4 fees route through `SponsoredFeeRouter` to the
existing `ProtocolRevenueTreasury`. There is no protocol application or refund
fee, APY, equity or investor share.

V2.4's separate **20%-of-eligible-earned-fee** allocation is unchanged. V4 does not
make global pool custody available to its organizer, executor or fee beneficiary.
Timeouts release only the unapproved remainder along the fixed refund path;
earlier accepted credits survive a later rejection or timeout.

## Interfaces And Developer Surface

- The main dApp includes the request directory, request/application review,
  selection, executor acceptance, milestone delivery and separate settlement
  actions. Runtime, provenance and wallet-chain guards remain in place.
- A dedicated V4 subgraph discovers requests, policies and delivery escrows from
  the configured roots, separate from the V2 and V3 subgraphs.
- BERT Console exposes V4 requests and observed activity alongside the three-source
  Data Explorer, Query Studio, deployment directory and source-health monitor.
  It is read-only and never signs transactions.
- The documentation adds task-oriented V4 guides, contract references, economics,
  snapshot/consent rules and release evidence. One whitepaper covers all three
  layers; its document revision is independent of contract and Console versions.

## Acceptance And Verification

Public Organizer order 1 fully settled: **1 test USDC = 0.776 executor + 0.024
Treasury + 0.20 refund**, with zero residual order custody/credits and reconciled
Graph/Console results. Jury/Community acceptance used a disposable native Arc
fork: **127 local transactions, 39 checks**, including correction, settlement
and no-quorum full refunds. These are not public Jury/Community pilot receipts.

The release acceptance records **324 frontend tests**, production build/TypeScript,
targeted lint and mobile/desktop checks. The dated **10 December** Core runs each
passed **459 ordinary/coverage tests**. Those are dated results, not new runs on
every release-description edit. Runtime/wiring verification and explorer source
verification are recorded separately in the release evidence.

## Read Before Use

**Arc Testnet only, chain 5042002; test assets have no monetary value.**
There is no built-in arbitration or guarantee of subjective work acceptance.
V4 orders are immutable and have no global emergency pause; a Community pause
does not stop their wall-clock deadlines. Demo verification is not proof of
personhood. Reviewed Slither findings and restricted dependency exceptions remain
documented, not declared absent. This is not an independent audit or mainnet release.

[Use V4](https://bertdao.vercel.app/v4) ·
[Read the guide](https://bertdao-docs.vercel.app/#v4-overview) ·
[Console](https://bertdao-console.vercel.app/requests) ·
[Addresses, evidence and limits](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/V4-ARC-TESTNET-RELEASE.md)

**Documentation correction, 12 December:** the attached whitepaper is revision
**1.5.1**, correcting the introductory three-layer overview and scope. Release
tag, deployed bytecode, manifests and acceptance evidence are unchanged.

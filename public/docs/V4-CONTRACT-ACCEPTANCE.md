# V4: Final Local Contract Acceptance

## Decision And Scope

**3 December 2026: the local contract-development acceptance stage is complete.**
This is bounded engineering acceptance of the current source candidate, not an
independent audit, public deployment, browser acceptance or permission to use real
funds. V4 roots in the public candidate configuration are still `null`.

Scope includes the immutable milestone kernel, Organizer/Jury requests, full
historical Community electorate, genuine local Hub origin, current-Admin consent,
canonical revenue root/router and ultimate Treasury-payee conflict rules. Existing
V2/V3 suites run as regression checks; this does not certify every legacy behavior.

Machine-readable evidence and source/test hashes:
[v4-contract-acceptance-2026-12-03.json](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-contract-acceptance-2026-12-03.json).
Earlier dated reports and code snapshots are preserved, not rewritten as new runs.

## Acceptance Matrix

| Boundary | Required behavior | Executable evidence |
| --- | --- | --- |
| Delivery configuration | Full prefunding, immutable terms, explicit executor acceptance, no advance | `test/V4/SponsoredMilestoneEscrow.fully.ts` |
| Deadlines | Reject actions at deadline; bounded review/grace; one fresh correction; explicit paid next-stage start | `SponsoredMilestoneEscrow.fully.ts`, `SponsoredJuryPolicy.fully.ts` |
| Earned liabilities | Acceptance irrevocably vests net/fee credits; later failure refunds only unapproved gross | Kernel lifecycle and mixed 24-run conservation cases |
| Pull payments | Relayers cannot change payee; reentry fails; exact deltas; no first-claimant priority under shortfall | Kernel, request and revenue suites |
| Contest | Only funded intake; one application per address; selection after intake; reject-all/selection expiry refunds | `test/V4/SponsoredRequest.fully.ts` |
| Jury | Fixed unique roster; strict full-roster majority; independent selection and proof ballots; no executor review | `SponsoredJuryPolicy.fully.ts`, `SponsoredRequest.fully.ts` |
| Real Community origin | Exact compiler-linked Hub construction, pinned helpers, actual Factory activation; reject lookalikes | `CommunityRequest.fully.ts`, `test/V3/CommunitySnapshotProvenance.fully.ts` |
| History | Complete end-of-block address/count checkpoints; strictly past cutoff; pending exits excluded from new history | `test/V3/CommunityMembershipSnapshot.fully.ts` |
| Admin consent | Exact request/terms/cutoff; current quorum; role-incarnation nonce; revocation/expiry; no Treasury spend | `CommunityConsent.fully.ts`, `CommunityConsentIntegration.fully.ts` |
| Full electorate | One address/one vote; one cohort for entire order; all applicants permanently excluded; complete batches | `CommunityRequest.fully.ts` |
| Quorum and pause | Strict majority of adjusted full cohort, minimum three; no automatic payment on silence; pause does not block expiry/refunds | `CommunityRequest.fully.ts` |
| Ultimate fee interests | Complete fixed Treasury payee/share snapshot; reject Jury conflicts; deduplicate historical Community exclusions | `RevenueConflicts.fully.ts`, `CommunityRequest.fully.ts` |
| Fees | Cumulative floor of accepted gross only; exact canonical request provenance; collect/forward once, fixed destination | `SponsoredRevenue.fully.ts` |
| Token failure | Tax/surcharge and reentry roll back; blocked fee/Treasury recipient cannot undo accepted executor credit | Kernel/request/revenue adversarial token cases |
| Budget end to end | Original gross equals executor net plus earned fee plus organizer refund; donations remain separate | Twelve new integrated cases described below |
| Code size/provenance | Real runtime/initcode limits, linked Hub bytes, bounded STOP containers; no coverage size substitution | Request/revenue/Community size tests; `test/V3/CommunityOriginCode.fully.ts` |

All abbreviated suite names above are under `test/V4/`. The matrix links tests and
reviewed trust boundaries; it is not formal verification or exhaustive state-space
exploration. Evidence hashes identify the precise tested source closure.

## Added Integrated Conservation Cases

`SponsoredRevenue.fully.ts` exercises Organizer and Jury for zero, one, two and
three accepted stages. `CommunityRequest.fully.ts` exercises those same four
outcomes through a genuine local Community, Admin consent and frozen Member votes.

Each case follows a smaller selected budget and its immediate savings refund,
actual executor claims, separate earned-fee collection, terminal remainder where
applicable, forwarding and the actual `ProtocolRevenueTreasury.release` payout.
Permissionless pre-relays, duplicate claim attempts and direct donations at each
custody hop are included. Assertions cover exact final recipient balances, zero
spent temporary allowances, no duplicate entitlement and residual donations.

```text
original funded gross = organizer refund + executor net + earned V4 fee
direct surplus does not enlarge any of those three entitlements
```

These are real local EVM calls between deployed test contracts, not UI receipts.
The token and zero-entitlement V2 revenue source are explicit local mocks. This run
does not establish native Arc USDC behavior, public Treasury state or live RPC health.

## Reproducible Checks

Run from the Core repository. Do not clean artifacts while a test is running.

```sh
npx hardhat clean
npm run compile
npx hardhat test
npx hardhat test --coverage
# Preserve coverage before the next clean; Hardhat clean removes generated output.
npx hardhat clean
npm run compile
node --test scripts/security/slither-high.test.mjs scripts/security/v4-documentation.test.mjs
node scripts/security/v4-documentation.mjs --baseline docs/security-reports/v4-coverage-code-baseline-2026-12-03.json
# Run separately: this command clean-compiles before static analysis.
npm run security:slither
```

Both full EVM runs passed **456 tests**, without skipped tests or excluded Solidity
coverage files. The documentation/gate unit checks passed **21 tests**. Coverage
reports project-wide **92.19% lines / 89.65% statements**, including mocks; these are
not branch-coverage percentages or a proof of safety. Real deployment-size checks
remain mandatory and use isolated uninstrumented artifacts even during coverage.

The owner's NOTICE/license comments were retained. All 38 scoped Solidity token
streams and compiled ABIs match the explicitly reviewed coverage-era snapshot;
comment changes can still change metadata and therefore helper runtime hashes.
Deploy only mutually consistent clean artifacts, never a mixture of old helpers
and newly compiled roots.

Fresh Slither remains **33 High / 23 Medium / 100 Low / 113 Informational = 269**.
Every finding matches the prior report after removing Solidity line coordinates
only; 21 High IDs relocated. The manually reviewed gate retains all 17 assessments
and 145 pinned sources/tests. It does not suppress results or clear other severity
levels. See [the scoped review](SLITHER-HIGH-REVIEW-2026-12-02.md).

## Explicit Residual Risks

- Sponsor/Jury/Member acceptance is subjective. No arbitration or guaranteed
  payment for objectively good work exists; timeout refunds are not fairness.
- Address-level exclusions do not identify related wallets, colluding people or
  beneficial owners behind contracts. Historical Members are not unique humans.
- Trusted exact-transfer, non-rebasing USDC and truthful balances remain required.
  Blacklists and lost beneficiary keys can leave individual claims inaccessible.
- Canonical root, Factory administration, linked AdminActions library and helper
  identity require deployment verification. V2 privileged-role trust findings are
  real authority assumptions, not blanket false positives.
- Full applicant processing costs grow with intake; free applications can impair
  governance liveness. Processing never silently skips applicants; expiry/refund
  remains available if quorum or processing fails. Wall-clock deadlines keep running.
- Immutable orders have no emergency sweep or arbitrary beneficiary rotation.
  Direct surplus can remain locked. Stopping new orders does not erase active debts.
- Generic roots/direct kernels are not globally fee-enforced or certified by a
  schema label. Existing immutable public Communities gain no historical data.
- Mainnet economics, operational authority, independent security review and the
  arbitration/no-arbitration policy need explicit real-value release decisions.

## Next Gates

1. Implement UI, Graph indexing and Console against these interfaces; test all three
   modes with honest transaction/recovery states and visible trust disclosures.
2. Prepare guarded deployment/recovery tooling and verify exact reciprocal roots,
   token, Treasury payees, helper code, sizes and explorer sources before public use.
3. Perform the controlled Arc Testnet pilot, reconcile receipts/state/indexing and
   publish documentation/release evidence. No public send is authorized here.

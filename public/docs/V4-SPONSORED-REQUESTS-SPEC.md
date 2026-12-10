# BERT V4: Sponsored Requests Layer

Status: local delivery kernel, Jury policy, Organizer/Jury funded selection and
new-Community membership snapshot, Admin consent and integrated Community policy,
2 December 2026. Structured source under `contracts/BERT/V4/`.
Not deployed, not a complete protocol, not an independently audited release.
Public V2.4 and V3.2.1 deployments continue unchanged. V4 is a product-layer name, not a mass
renumbering of existing contracts. New contracts start at their own `1.0.0`.

## Agreed direction

An organizer publishes a funded brief. Contractors propose approaches, prices
and delivery plans. One selected contractor explicitly accepts an immutable
agreement and delivers in independently reviewable milestones.

The target includes three decision modes, not three different financial pools:

| Mode | Selection and milestone acceptance | Trust assumption |
| --- | --- | --- |
| Organizer | Fixed organizer | Contractor trusts that organizer's subjective assessment |
| Jury | Fixed roster and threshold | Reviewers may collude, disappear or misunderstand delivery |
| Community | Frozen eligible V3 Community electorate | Membership eligibility, snapshot completeness and collective judgment need explicit rules |

For the first release, one mode governs both selection and delivery for an order.
Hybrid combinations, multiple winners/sponsors, streaming, APY, equity and a
marketplace of arbitrators are out of scope. The first flow is competition of
proposals, not unpaid completion of the full brief by every applicant.

No built-in arbitration or appeal is included. Mainnet planning must reconsider
this choice and disclose it. Arbitration is a **future candidate**, not a promised
feature automatically available when a deployment becomes public/mainnet. Future
arbitration must not be retroactively imposed on existing orders.

## What exists locally today

`SponsoredMilestoneEscrow` is an immutable **post-selection delivery kernel**:
one token, one sponsor, one contractor, one decision authority, one fee receiver,
one fixed schedule. The authority can be the organizer or a contract policy.
`MockV4DecisionAuthority` is a test relay, NOT working Jury or Community governance.

`SponsoredJuryPolicy` implements actual **milestone review** votes for one
already-selected order. It creates its own immutable escrow and is its only
decision authority. It is not itself an application-selection engine. That earlier
phase is now handled by `SponsoredRequest` with the same fixed Jury roster and
threshold, or by its fixed organizer. Community governance now wraps that Organizer
kernel in an ownerless Member policy; the separate Community registry is its entry
point, not raw Community mode in the generic registry.

`SponsoredRequestRegistry` constructs isolated prefunded requests using pinned
stateless order deployers. Its count includes unfunded drafts, not only live jobs.
There is no public/canonical deployed registry address today.

The approved Arc Testnet fee policy and separate Treasury provenance router are now
implemented locally; see [V4 revenue](V4-PROTOCOL-REVENUE.md). Not implemented:
frontend, indexer, Console, production operations or public deployment.
The three local modes are implemented by actual policies, not merely because the
kernel accepts an arbitrary contract address. Deploying a kernel directly proves no
affiliation to BERT or authorization by a referenced Community.

## Funded briefs, applications and contest selection

The registry binds `organizer` to its actual caller. An immutable request commits
the brief hash, budget ceiling, token, fees, mode, Jury roster/threshold, application
and selection deadlines, acceptance window and delivery review/correction windows.
Each request has its own token custody. The registry and constructor helpers never
pool budgets. Helpers have no owner and are checked against this build's exact
runtime bytecode by the registry constructor; updates require a new deployment.
Directly constructed requests using arbitrary helpers are not registry-certified.

```text
AwaitingFunding --exact organizer deposit--> Open
Open, before applicationDeadline: submit / withdraw applications
Open, applicationDeadline <= now < selectionDeadline: choose one / reject all
Open --winner price funded atomically into child escrow--> Awarded
Open --reject all or selection expiry--> Closed, full budget refund credit
AwaitingFunding --application expiry--> Closed, no funded liability
```

No application is accepted before complete prefunding. An applicant submits a
proposal hash, agreement hash and 1-8 fixed milestones with a positive gross price
no greater than the request budget. These are competing approaches, not a demand
to complete the entire brief for free. Submission has no token fee, bond or reward.
One immutable application slot per address; withdrawing before the application
deadline consumes that slot. No withdrawal/change during selection, so ballots
cannot target a moving schedule. Losing applicants are never charged the budget.
Organizer, fee receiver and Jury addresses cannot apply. This is address-level
conflict exclusion, not proof of distinct humans; V4 adds no PoP/Sybil guarantee.

In Organizer mode, only the fixed organizer selects. In Jury mode each fixed juror
casts one irrevocable ballot for a candidate or ID zero (reject all). A strict
majority of the entire roster must choose the SAME candidate; plurality or majority
of votes cast is insufficient. Anyone can execute that result before the deadline.
No-quorum splits, silence or an unexecuted majority expire; no denominator reduction,
late grace extension, fallback winner or organizer override. Selection may execute
early within its fixed selection window once the threshold is met.

No shortlist or loop over all applications is used. Mapping IDs/events permit
indexed pagination, and onchain writes only loop over the bounded schedule/roster.
This does not guarantee jurors can meaningfully review thousands of applications:
review capacity and address-spam are still product/operating risks.

Award is single-use and atomic: it fixes the selected application, deploys the
matching Organizer or Jury delivery order, and funds EXACTLY the selected gross
price from prefunding. The cheaper-price difference becomes a refund credit.
No second deposit from the organizer or advance to the executor occurs. A failed
deployment/transfer reverts the entire award. The executor still explicitly
accepts the child configuration; the acceptance clock starts at award. Jury
selection ballots do not count as milestone votes, but the roster/threshold stay
identical. There is no reselection after decline or delivery failure.

### Refund sponsor versus economic organizer

For registry-created orders, the child's `sponsor()` is its `SponsoredRequest`
wrapper, NOT the original organizer wallet. This is intentional: it transfers the
prefunded award price without changing the existing kernel's `fund()` authorization.
`organizer()` and `registry()` on the parent identify the economic source.
The wrapper has no arbitrary-forward/withdrawal method. Organizer mode still uses
the original organizer as `decisionAuthority`; Jury mode uses the fixed policy.

Child expiry/decline refunds unapproved delivery funds to that wrapper. Anyone can
call `collectDeliveryRefund()`, then `withdrawRefund()` pays only the original
organizer. If someone already relayed the child's fixed-payee withdrawal, collection
recognizes the same terminal `budget - approvedGross` entitlement ONCE; it does not
depend on receipt balance alone. Earned executor/fee credits stay in the child.
Direct donations remain unallocated and cannot enlarge the fixed refund. A kernel
refund relayed before collection can temporarily sit in wrapper custody without a
recorded `refundCredit`; clients must expose the pending collection separately.

`Awarded` is the request-selection status, not proof delivery is still active;
inspect the child's delivery status separately. The current immutable registry
has no global pause or privileged shutdown. UI can stop promoting new jobs, but
cannot stop permissionless contract calls or erase active obligations.

## Funding and acceptance

- Sponsor deposits the complete gross schedule sum before contractor acceptance.
- The token and all participants, fees, terms, requirements hashes, amounts and
  windows are immutable. No pre-acceptance edits or later unilateral replacement.
- Executor acceptance binds a configuration hash covering chain ID, escrow address,
  token, all terms and all milestone values. Agreement/requirements hashes refer
  to readable offchain material; hashes alone do not ensure quality or availability.
- No acceptance fee or automatic initial 20% advance. Each stage requires proof
  and final approval. A paid discovery/prototype can be an explicit first stage.
- Contractor can decline before acceptance. Sponsor cannot cancel an accepted
  order at will; missed duties have permissionless, bounded expiry paths.
- If a Community supplies the budget, its actual Treasury authorization must
  fund the order. Connecting a Community in the UI is not a spending permission.
- Arc Testnet economics are approved: 300 bps of accepted gross, all earned V4
  commission to the existing Treasury. Public rollout/windows and mainnet economics
  are not approved by that decision; see the dated revenue candidate configuration.

## Delivery state machine

```text
AwaitingFunding -> AwaitingAcceptance -> AwaitingProof -> InReview
                                              ^            |
                                              | reject #1  |
                                              +------------+

InReview --approve--> AwaitingNextMilestone --executor starts--> AwaitingProof
InReview --final approval--> Completed
InReview --reject #2--> Terminated
unaccepted / unsubmitted / unanswered / unstarted expiry --> Terminated
```

Only the selected executor submits proofs. Only the fixed authority may decide.
Each decision binds the escrow (by call target), current milestone and monotonically
increasing proof-review ID. It cannot approve a different or superseded attempt.
Every decision records a nonzero reason hash; its validity/meaning is a trust
assumption, not something the kernel can judge.

Each stage permits one correction. Its deadline starts at rejection, even if the
original submission window has already expired. No separate reopen operation can
reset it. A corrected proof gets a fresh review ID and a fresh bounded review window.

Each proof has `reviewDueAt` and one fixed grace ending at `reviewDeadline`.
Both are determined at submission, not when someone later finalizes. The authority
can decide during grace. No quorum logic is faked in the kernel: policy adapters
must implement their own valid tally and readiness requirements. Silence never
approves a stage. After final timeout, anyone can terminate under the disclosed
no-arbitration default. There is no unlimited correction or grace loop.

Successful approval creates irrevocable backed executor/fee **pull-credits**.
This is not yet a wallet token transfer. Events/UI must distinguish approved,
claimable and actually withdrawn amounts. Anyone may relay a withdrawal, but the
payee is fixed; a failing receiver does not block unrelated beneficiaries.

For a next stage, the executor first claims prior pay and then explicitly starts
the new duty within a fixed start window. Delivery time starts at that action,
not while the previous payout is still unclaimed. Missing the start window refunds
only unapproved future stages; earned, unclaimed credits remain payable.

## Money and commission invariants

For a funded order, ignoring direct donations:

```text
gross funded budget = remaining stage budget + outstanding credits + withdrawn
outstanding credits = executor credits + fee credits + sponsor refund credits
```

Overlapping sponsor/fee identities are accounted once as an aggregate beneficiary;
the executor cannot equal sponsor or fee receiver. Authority cannot be executor.
Address inequality is NOT proof that separate independent people control them.

Approval converts one stage's gross reservation into executor net and fee credits.
The cumulative fee is `floor(approvedGross * feeBps / 10000)`; each approval credits
only its increment. This prevents stage-splitting rounding drift. Commission vests
on irrevocable acceptance, not deposit, application, proof submission or refund.
Credited earned commission remains payable even when later stages fail. This
kernel model is separate from V2.4's existing FundingPool accounting.

Termination credits the sponsor only `remainingBudget`. Approved but unclaimed
executor/fee entitlements are never clawed back. There is no ability to recover
already withdrawn payments. Exact incoming AND outgoing token balance deltas are
checked; taxed/surcharged/rebasing assets are unsupported. All claims check global
custody coverage, so a shortfall cannot be silently assigned to the last claimant.
Direct deposits create unallocated surplus, not earnings. There is no sweep path.

V4 does not reclassify FundingPool reserves, bonds or refunds as revenue. Existing
ProtocolRevenueTreasury is ownerless/immutable and `collect` is tied to FundingPool.
The local V4 fee router now supplies separate provenance/accounting; direct Treasury
receipts are not V2.4 collected fees. Its fixed revenue registry enforces the fee
for Organizer/Jury orders and Community-owned underlying requests. No public V4
deployment exists; the old generic registry is not globally fee-enforced.

## Community policy: requirements and local implementation

**Later implementation on 2 December:** the fixed-origin Hub constructor,
Community request registry, complete batched conflict accounting and Member
selection/milestone ballots are now implemented and tested locally. Admin consent
is consumed before exact organizer funding. The original generic registry still
rejects raw Community mode; its Organizer authority is the Community policy contract,
never the human sponsor. See [flow, trust roots and remaining release gates](V4-COMMUNITY-POLICY.md).
The following paragraphs retain the foundation/design rationale, not a claim that
the integrated policy is publicly deployed.

Existing deployed V3 Membership exposes current membership, not complete historical voting
checkpoints for an external V4 electorate. WinnerSnapshot contains financial
supporters of a particular V3 proposal, not all Community members. Neither is
automatically an electorate for a V4 request.

The owner approved a complete historical electorate, not opt-in registration.
The local `CommunityMembershipSnapshotModule` now checkpoints every successful
eligibility transition and the full eligible count from its deployment onward.
Eligibility means active Member without a pending exit. A past block freezes the
end-of-block population; later exit, rejoin or role changes cannot rewrite it.
All eligible addresses count, whether or not they ever vote. Admins/Validators are
not Members. This records address membership, not unique humans or current PoP.
See [snapshot semantics, compatibility and limits](V4-COMMUNITY-SNAPSHOT.md).

The new optional deployer is not selected by public configuration or existing
deploy scripts. The base V3 source has an internal no-op observation hook and a
protected predicate, but no external ABI/storage or authority change. New base
bytecode is not claimed identical. Existing immutable modules cannot be backfilled.
The optional deployer now records each actually constructed module's complete
constructor hash. `SponsoredCommunityConsent` separately implements current-Admin
approval of an immutable request commitment/cutoff. Neither authenticates the Hub
or grants spending authority by itself. The later Community policy adds fixed-origin
Hub construction, ballots and conflict-adjusted accounting through its own registry;
the generic registry's raw Community label alone still reverts.

### Owner-approved Community rules (2 December)

These are owner-approved requirements now implemented locally by that separate policy:

- One historical eligible Member address has one vote; stake size adds no weight.
- One strictly past snapshot, fixed before applications open, applies to selection
  AND every delivery milestone. Later membership changes do not replace this cohort.
- Organizer, fee receiver and EVERY applicant are excluded for the entire request,
  including losing/withdrawn applicants. An applicant cannot regain a ballot later.
- Owner-approved 3 December addition: on the canonical revenue path, every fixed
  ultimate Treasury payee is also excluded from Community voting/denominator and
  from the selection/delivery Jury. The exact complete roster is committed before
  Admin consent; exclusions deduplicate overlapping roles. Organizer acceptance
  remains an explicitly different trust mode. See [revenue rules](V4-PROTOCOL-REVENUE.md).
- Exclusions remove an address from the denominator only if it was in that snapshot,
  and only once even if multiple conflict reasons apply. Let the resulting count be N.
- Required votes for a winner or milestone verdict = `max(floor(N / 2) + 1, 3)`.
  This is a majority of the entire independent cohort, never just turnout.
  For N = 10 the threshold is 6; for N = 4 it is 3; for N < 3 no decision is possible.
- Freeze the adjusted denominator after intake closes and before the first ballot.
  The eventual adapter must not allow late applications to alter an ongoing vote.
- No quorum, inactivity or expiry must not automatically approve a winner/payment.
  Bounded timeout/refund paths remain necessary; already vested credits stay earned.
- Current Community Admin quorum must consent to the exact request terms and
  snapshot separately from Members choosing a contractor or reviewing work.
- The organizer supplies the budget. Association consent never authorizes a
  CommunityTreasury withdrawal or uses membership/vote custody as the budget.

See [consent primitive and unresolved integration boundaries](V4-COMMUNITY-CONSENT.md).
The integrated policy implements fixed-origin provenance, conflict accounting,
ballots, reject-all/no-winner expiry, per-proof isolation and deadline handling.
Public root verification/configuration, clients and final acceptance remain gates.
An organizer-supplied Merkle root alone proves no completeness or independent
membership validity. Demo verification is not Sybil resistance. Thousands of
applications require indexing/pagination and bounded processing, not unbounded
loops; shortlist censorship must be explicit, not disguised as neutral selection.

## Local Jury milestone policy

Each `SponsoredJuryPolicy` deploys a single `SponsoredMilestoneEscrow` with itself
as authority. Constructor input uses a zero `decisionAuthority` sentinel; supplying
another address is rejected rather than silently ignoring a caller's choice.
The sponsor funds the child escrow directly and the executor explicitly accepts
its complete configuration. The policy never receives or forwards the budget.
Do not send tokens directly to the policy: it has no recovery/withdrawal method.

Local design bounds are 3-16 distinct juror addresses and a fixed threshold that
must be greater than half the **entire roster**, up to unanimity. These are local
implementation constraints, not owner-approved public launch parameters.
Sponsor, executor, fee receiver, token, policy and child escrow addresses cannot be
jurors. Address separation does not prove human independence or prevent secretly
controlled wallets; the sponsor still chooses the roster before acceptance.
Contract jurors are allowed; their own authorization/key/upgrade policy is outside
this contract. No juror replacement, delegated signature ballots or vote changes.

One address casts one approve/reject ballot per proof review ID, with a nonzero
reason hash. A correction starts a new review ID and empty tally. Neither previous
stage ballots nor another order's votes carry over. The threshold is identical
for approval and rejection. Strict majority plus one ballot per juror prevents
both decisions reaching threshold for the same proof.

Votes are recorded separately from execution. **Anyone** may call
`executeDecision(milestone, reviewId)` once a side reaches threshold, before the
kernel's final review deadline. There is no sponsor veto, no additional grace and
no requirement to wait for every juror once a valid majority has formed. Execution
records a commitment to policy, stage, attempt, proof and the tally/ballot digest;
individual reason hashes remain in vote events. Successful execution calls the
existing kernel, so it vests credits rather than transferring tokens immediately.

The kernel's fixed grace window also applies to votes and execution. Missing
jurors do not lower quorum. Ties, unreachable thresholds and silence end via normal
permissionless expiry: unapproved money is refunded, with no automatic approval.
Even a reached majority must be **executed before expiry**; votes alone neither
vest payment nor extend the deadline. UI/keepers must expose/relay this action.
There is no objective-work guarantee, dispute court, appeal or team override.

`policyHash` commits chain, policy address, child escrow/configuration hash, roster
and threshold. Clients must inspect both hashes and verified policy code; an
arbitrary contract calling itself Jury is not certified by these contracts.
The request layer now binds the same immutable Organizer or Jury policy terms for
selection and delivery. The delivery adapter alone still is not that full flow;
clients must verify the registry/request/application/child relationship as well.

## Operational limits and release gates

The kernel has no owner, proxy, pause or emergency sweep. A future factory can stop
NEW orders without deleting existing liabilities. It cannot promise an immediate
shutdown/refund of active orders; they must settle or expire under their rules.
Current kernel deadlines use wall-clock time, not V3 pause-adjusted communityTime.
Token blacklisting, loss of a beneficiary key, or unsupported token behavior can
still block collection. No automatic beneficiary rotation or privileged bypass.
An immutable authority ADDRESS is not an immutable authority POLICY if that address
is a proxy or a mutable roster contract. Policy identity and upgrade behavior must
be reviewed and disclosed before live use.

[Final local contract acceptance](V4-CONTRACT-ACCEPTANCE.md) completes the bounded
Community/revenue integration and threat/invariant review, including the implemented
beneficiary conflict rule. Before public testnet: deployment identity,
UI/Graph/Console and complete client acceptance. Local contract flow tests for
Organizer/Jury are not browser acceptance or a complete V4 audit. Before
real-value/mainnet: independent review, operating policy, risk disclosures and an
explicit arbitration/no-arbitration release decision. A testnet-first isolated
module still costs maintenance and can have real safety consequences; it is not
"nothing to lose" or guaranteed harmless merely because V2/V3 are unchanged.

The [NatSpec/commentary pass](V4-NATSPEC-REVIEW.md) is locally complete, with structural
coverage and pre/post Solidity-token/ABI comparison. It is not by itself business-logic
acceptance, source verification of deployed contracts or an independent audit.

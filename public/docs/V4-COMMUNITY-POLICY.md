# V4 Community-sponsored requests: local integrated policy

Date: 2 December 2026. **Local implementation and EVM tests only.** No public
deployment, infrastructure switch, transaction, commit, push or release.
Earlier snapshot/consent reports describe earlier stages, not this complete flow.

## Request-to-payment flow

1. A new V3 Factory uses the snapshot Membership helper. Its creator reserves a
   Treasury, deploys a real Hub through the fixed `CommunitySnapshotHubDeployer`,
   and activates it through the ordinary Factory creator-only transaction.
2. The Community-sponsored registry creates an immutable policy for a strictly past
   snapshot from actual recorded history. Fewer than three independent addresses
   at creation is rejected. This does not retrofit legacy Communities.
3. Current Admin quorum approves the complete policy hash, including the underlying
   request hash and snapshot. Removal/readdition of an Admin invalidates that
   address's old approval through the actual Hub role-incarnation nonce.
4. Only the original external organizer funds the exact budget, after consuming that
   consent. Failure rolls back both consumption and funding. Membership/vote custody
   and CommunityTreasury are not used to pay for the sponsored order.
5. Applicants submit their approach and milestone schedule directly to the underlying
   request. They need not be Community Members or complete the full work in advance.
6. After intake closes, anyone processes **all** applications in batches of at most
   64. Voting is impossible until the last batch. Organizer, fee receiver and every
   applicant (including withdrawn/losing/non-member applicants) stay excluded.
7. One snapshot-eligible independent address has one ballot. Winner/reject-all needs
   `max(floor(N / 2) + 1, 3)` votes over the full adjusted population N. Anyone can
   execute the reached majority before the fixed selection deadline.
8. The chosen contractor explicitly accepts the funded delivery configuration.
   The same frozen electorate reviews every proof using the same threshold.
   Correction gets a new review ID and new ballots; no prior majority carries over.
9. Approved gross amounts vest the existing irreversible executor/fee pull credits.
   Remaining stages retain the existing explicit start, deadline, correction and
   terminal refund rules. No arbitration or organizer override is added.

Direct donations create no refund/revenue entitlement. The policy can relay only
the original organizer's proven cumulative refund, including money already relayed
from the child request by someone else. It cannot sweep surplus or claim earned
executor/fee credits. Failed/taxed transfers roll the complete transaction back.

## Composition, not a bypass through Organizer mode

`SponsoredCommunityRequestRegistry` has fixed immutable underlying request-registry
and Hub-origin addresses. Request creators cannot supply alternate roots.
`SponsoredCommunityRequest` owns an ordinary `SponsoredRequest` in Organizer mode.
That child sees **the ownerless policy contract**, NOT the sponsor's wallet, as its
organizer and eventual milestone decision authority. Only the policy's quorum
execution functions call selection/acceptance; it has no arbitrary-call relay,
owner, proxy, fallback signer or sponsor-select method.

The raw child's `getTerms().mode` is therefore Organizer, and its refund sponsor is
the policy. Indexers/UI must show the recognized parent as **Community governance**
and the parent's fixed human organizer as economic sponsor. Do not silently relabel
every Organizer-mode contract as Community. The original generic registry still
rejects raw Community-mode creation. The new Community registry is the entry point.

The raw intake can accept an application from the original human organizer (who
is not its contract organizer). That application cannot win and never adds a vote;
the parent rejects it as a candidate and deduplicates its prior exclusion. Clients
should not offer this useless submission. Fee-receiver applications are already
rejected by the child. No applicant registration is used as the Member denominator.

## Genuine construction and explicit trust roots

Getters, a schema label and Factory registration alone remain insufficient.
The new origin creates the **compiled CommunityHub initcode**, with the reserved
creator/Treasury/exact config, and records the actual returned Hub and Membership.
It accepts only the snapshot helper runtime and freezes the Factory's module-helper
and verifier address configuration for future Hub construction. It has no import,
manual certification, owner override or method to edit construction records.
`membershipOf` also requires the recorded Hub to have been activated in that Factory.
Directly constructed genuine Hubs and getter lookalikes are deliberately rejected.

Hub creation code is stored once in one or two STOP-prefixed immutable containers
created by the origin constructor. Each payload is at most 24575 bytes, so its
runtime including STOP is at most 24576 bytes. Later construction reconstructs
those exact compiler-linked bytes and uses CREATE; containers are never delegatecalled.
No caller supplies replacement code or chunk offsets. The complete Hub initcode,
including actual constructor arguments, still must fit 49152 bytes. This avoids
embedding Hub creation code in the origin's own runtime without weakening EVM limits.
The second chunk also permits instrumented coverage builds whose creation code
exceeds one container; deployment-size assertions use a separate uninstrumented
build. See [coverage and deployment-size separation](TESTING.md#v4-coverage-and-deployment-size-checks).

This is **fixed-root provenance, not permissionless universal certification**:
public rollout must verify the exact Community registry, origin, underlying request
registry, Factory/proxy/governance, module helpers and linked AdminActions library.
The canonical Community registry's constructor chooses those roots once. It does
not magically authenticate an arbitrary user-created lookalike registry/origin by
codehash alone. Existing Factory upgrade authority and verifier trust are not removed.
No public canonical addresses for this new path exist yet. Do not use guessed roots.

Use a **clean compilation of all artifacts** before deployment: exact embedded
helper runtime checks intentionally reject stale/mixed-build artifacts. The initial
incremental-build mismatch in local tests was resolved by clean compilation, not
by weakening the hash check. The mismatch error reports actual/expected hashes.

## Electorate, inactivity and pause semantics

The fixed cutoff is at/after snapshot-module deployment and strictly before request
creation/funding. Eligible means historical active Member without pending exit.
Later exits, refunds, rejoin or promotion do not change that earlier cohort. Newly
joined Members cannot vote. It counts addresses, not unique humans: demo credentials,
join verification and later PoP expiry are not a claim of Sybil-proof governance.

Only conflicts belonging to the original cohort reduce its count, and each address
is subtracted once even when reasons overlap. Organizer/fee-receiver exclusions and,
on the canonical revenue path, every fixed ultimate Treasury payee are applied at
creation. The full payee roster is committed in the Admin-approved policy hash;
it is never replaced by a per-request organizer shortlist. Applicants are processed after immutable intake
closes. Before sealing, `isEligibleVoter` is only a provisional snapshot/conflict
view, never permission to vote. Ballot entry points require the complete sealed cohort.
If later applications leave N below three, threshold remains three: no winner can
be manufactured by reducing it to one or two. The budget follows bounded expiry.

Anyone can process batches, not just the organizer. Very large/spammed application
sets can still require many transactions and consume the selection window; no
shortlist can skip applicants. Expiry/refund remains available if processing/quorum
does not complete. This liveness cost is explicit, not disguised as constant work.

Community pause/archive blocks new selection/review votes and execution. It does
not extend V4 wall-clock deadlines, prevent child expiry or block withdrawals of
vested credits/refunds. Even a reached majority must be executed in time: votes
alone never transfer/vest money, and timeout never automatically approves work.
This is not a fairness guarantee against a malicious majority or prolonged pause.

## Verification and release gates

`test/V4/CommunityRequest.fully.ts` exercises actual local Factory/Hub/snapshot and
consent wiring, 66 applications, deduplicated conflicts, withdrawn applicants,
historical exits/new joins, majority/minimum-three, selection, all three delivery
stages, corrections, stale attempts, self-review, silence, relayed refunds, donations,
tax/blocked tokens, callbacks, pause and size limits. Token/verifier are local mocks.
The consent suite separately covers removal/readdition nonce invalidation.

```sh
npx hardhat clean
npm run compile
npx hardhat test mocha
npm run test:slither-gate
npm run security:slither
```

Run the clean-building security command **separately** from tests: deleting artifacts
while another test process reads them causes a tooling race, not a contract revert.
Evidence: `security-reports/v4-community-policy-2026-12-02.json`. Slither warnings,
including new guarded balance warnings, remain visible with scoped rationale; this
is not an independent audit or fresh public/native-token/browser acceptance.

The integrated local Community-policy implementation completes this development
stage, not all V4 contract work. **3 December update:** the approved testnet V4 fee
policy/router is implemented locally and exercised through this Community path;
see [revenue scope and evidence](V4-PROTOCOL-REVENUE.md). The later
[3 December NatSpec pass](V4-NATSPEC-REVIEW.md) completes the documentation item;
the later [owner-approved beneficiary conflict rule](V4-PROTOCOL-REVENUE.md#owner-approved-beneficiary-conflicts-3-december)
is now implemented locally. [Final local contract acceptance](V4-CONTRACT-ACCEPTANCE.md)
is also complete, with 456 tests passing ordinarily and under coverage. Public
deployment tooling, indexers/UI/Console and public pilot follow separately.
V2.4's 20%-of-fee allocation is not automatically applied to V4.

# V4 Community consent: local primitive, not complete Community mode

Date: 2 December 2026. **Historical standalone-primitive stage.** Later the same day
the [integrated Community policy](V4-COMMUNITY-POLICY.md) connected this consent to
funding and added Admin role-incarnation nonce invalidation. The results/hashes
below belong to the earlier standalone stage; do not infer fresh tests from this link.
**Local code only; no public deployment/configuration,
transactions, migration, commit or release.** Organizer/Jury requests retain their
existing behavior. Creating a Community-mode request is still rejected.

## Approved design versus implemented code

The owner approved a single full historical electorate, one address/one vote,
permanent exclusion of organizer/fee receiver/all applicants, and
`max(floor(N / 2) + 1, 3)` votes over the conflict-adjusted total N. Losing or
withdrawing an application does not restore voting rights. These rules apply
to selection and milestone review, not only the initial winner.

Current Admin quorum must separately consent to this specific Community association.
Organizer funding remains separate from CommunityTreasury. No quorum means bounded
timeout, not payment by default. These Member-ballot rules are **not implemented
by the consent contract**. See the [complete requirements](V4-SPONSORED-REQUESTS-SPEC.md).

## Source responsibilities

Paths below are relative to `contracts/BERT/`.

| File | Responsibility |
| --- | --- |
| `V4/policies/SponsoredCommunityConsent.sol` | Single-use current-Admin approval, no asset custody |
| `V4/interfaces/ISponsoredCommunityConsent.sol` | External surface and every consent event |
| `V4/utils/CommunityConsentErrors.sol` | Consent-specific errors |
| `V3/modules/deployers/CommunityMembershipSnapshotModuleDeployer.sol` | Actual construction plus append-only constructor hash |
| `V3/interfaces/ICommunityMembershipSnapshotProvenance.sol` | Birth event/getter, no certification setter |

No proxy, owner override, arbitrary execution, token approval, sweeping or Treasury
withdrawal exists in the consent primitive. No public deploy script uses it yet.

## Exact consent context

Constructor settings are immutable: Community address, consumer, request commitment,
strictly past snapshot block and expiry. The Community must report Active and a
nonzero Admin threshold. The consent hash additionally binds chain ID, this consent
contract's address and that threshold. Approval is an explicit transaction, not a
replayable off-chain signature.

The request commitment is opaque to this primitive. The future request adapter MUST
compute it from canonical complete terms and check equality, rather than trust an
organizer-supplied description. Changing any request parameter must require a new
commitment/consent. This is not yet enforced against a real request by integration.

Only current Admins can approve. Before consumption an approver can revoke, even
after losing Admin status, during pause or after expiry. Only the fixed consumer
can consume once. It supplies exactly the threshold number of approved, currently
authorized Admin addresses in strictly ascending order; duplicates/zero fail.
Removing an Admin makes that address unusable in the witness. A current replacement
can explicitly approve. Address distinctness does not prove independent people.

At approval/consumption the Community must still be Active and report the same
threshold. If a mock/future Hub reports a different threshold, fail closed. Expiry
uses wall-clock time; at `timestamp >= expiresAt`, approval/consumption stop. A pause
does not extend the deadline. The primitive neither transfers nor refunds anything.

Technical bounds: at most **64 required Admin approvals** and at most **90 days**
from construction to consent expiry. These bound verification and stale consent;
they do not set a Member quorum or request/milestone duration. A Community whose
Admin threshold exceeds 64 is unsupported by this primitive. No Member minimum
of three is applied to Admin consent: a real Admin threshold of one still means one.

The consumer can technically be an EOA in standalone construction/tests. This must
not be advertised as an authenticated V4 request. Integration must bind the actual
reviewed request/policy, not simply allow any contract claiming that interface.

## Birth provenance is deliberately narrower than authorization

The optional snapshot helper writes `deploymentHash(module)` only after successful
construction and emits the actual caller. The hash includes Hub, Treasury, verifier,
stake, cooldown, points threshold and both initial role arrays. Failed construction
rolls back code/storage/events. There is no import, overwrite or delete method.

Anyone can call this helper with arbitrary constructor arguments, including a fake
Hub. A recorded birth proves only that this helper constructed that real module
with those arguments. It does NOT prove that its Hub is genuine or that a Community
approved association. Direct deployments/other helpers are not recognized by it.

Likewise, matching getters, a schema hash or Factory registration alone do not
certify reviewed Hub behavior. The existing Factory accepts creator-provided Hub
addresses after getter checks. A future adapter must bind genuine reviewed Hub,
module and relevant authority dependencies, validate history coverage, and reject
spoofed contracts. This identity gate is **not complete**. Current Admin checks
against a supplied mock Hub are not a substitute for it.

## Verification scope

`test/V3/CommunitySnapshotProvenance.fully.ts` covers successful/failed construction,
complete argument hashes, direct/other-helper deployments and permissionless callers.
`test/V4/CommunityConsent.fully.ts` covers domain binding, access, duplicate/absent
approvals, revocation, roster/threshold changes, pause/archive, expiry, replay,
technical bounds, interface events and the limited mutating surface.
`test/V4/CommunityConsentIntegration.fully.ts` uses a real local Factory, linked Hub,
snapshot Membership and Treasury. After actual two-Admin removal, the removed Admin
cannot help consume consent; the remaining quorum can. Custody and historical count
remain unchanged. The local token/verifier are mocks; this is not browser/public E2E.

```sh
npx hardhat test mocha test/V3/CommunitySnapshotProvenance.fully.ts test/V4/CommunityConsent.fully.ts test/V4/CommunityConsentIntegration.fully.ts
npx hardhat test mocha
npm run security:slither
```

Results and source hashes are recorded in the accompanying
`security-reports/v4-community-consent-2026-12-02.json`. Slither warnings must not be
hidden or equated with an independent audit; the High gate retains prior findings.

## Remaining before enabling Community requests

1. Authenticate genuine Hub/modules and bind approved consent to actual immutable
   request configuration before opening intake. Reject legacy/nonhistorical modules.
2. Implement permanent, deduplicated conflict exclusions and freeze the adjusted
   denominator after application intake. Never enumerate all Members on-chain.
3. Implement full-cohort Member selection and per-proof verdict ballots, permissionless
   execution, stale-attempt guards and bounded timeout/refund integration.
4. Verify the complete request-to-milestone-to-payment path, size/gas bounds and
   spoofed-identity negatives before a separately approved rollout.

This remains part of the Community-policy stage, not completion of that stage.
V4 economics/revenue routing, full NatSpec pass and final contract acceptance remain
subsequent contract stages. No mainnet readiness or future arbitration is promised.

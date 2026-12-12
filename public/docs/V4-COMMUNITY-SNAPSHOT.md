# V4 Community electorate: historical Membership foundation

Date: 2 December 2026. **Local implementation only.** No public deployment,
Factory configuration change, migration, transaction or published release.
This is the historical foundation stage. Later the same day the separate
[Community policy](V4-COMMUNITY-POLICY.md) implemented fixed-origin authorization,
Member ballots and funding integration. Raw Community mode in the generic request
still rejects creation; the new Community registry is a distinct entry point.

## Why an extension is required

A current `getMember` record cannot prove the whole membership at an earlier
block. Exit/rejoin overwrites timestamps; a list supplied by the organizer can
omit eligible people. A V3 winner's financial-supporter snapshot is also not a
complete Community electorate.

The owner chose full historical membership rather than a self-registered cohort.
This does not require looping through thousands of addresses: each lifecycle
transition records the changed address AND updates the complete population count.
A voter can later query their own past eligibility; quorum uses the past total,
not the number who happened to register or turn out.

## Fixed semantics

- Eligible = active Member with no pending exit. This follows V3's distinction
  between continued membership during cooldown and permission to begin new duties.
- Successful join adds one; exit request removes one from **future** snapshots.
  Finalizing that exit must not decrement again. Rejoin starts a new eligible span.
- Existing role exclusivity excludes Admins/Validators from current membership.
  A later promotion does not rewrite a past electorate.
- Keys are actual block numbers, not supplied or pause-adjusted community times.
  Reads require `snapshotBlock < block.number`. Current/future lookups revert.
- Multiple changes within one block coalesce to its **final** state, for both the
  wallet and the total. Events may show intermediate states, but do not change this rule.
- Before module deployment, past reads return false/zero, not reconstructed history.
  An adapter must reject such a cutoff rather than treating it as a valid empty vote.
- A later exit, stake refund or rejoin leaves past eligibility/count intact.
  No new V4 stake lock or historical-voter lock is introduced by this extension.
- Addresses, not verified unique people, are counted. The original join verification
  remains unchanged; expiry/revocation is not a checkpointed membership transition.
  Any additional V4 verification rule needs compatible quorum semantics.

Example: Alice and Bob join before block 100. Carol joins in block 101; Bob exits
in block 102. When read after block 102, the snapshot at 100 still has two eligible
addresses (Alice/Bob), not Carol and not just whoever subsequently votes.

## Source structure

| Source | Responsibility |
| --- | --- |
| `V3/interfaces/ICommunityMembershipSnapshot.sol` | Historical/current views, schema and checkpoint event |
| `V3/utils/CommunitySnapshotErrors.sol` | Past-block validation error |
| `V3/modules/CommunityMembershipSnapshotModule.sol` | Derived module, address/count checkpoint traces |
| `V3/modules/deployers/CommunityMembershipSnapshotModuleDeployer.sol` | Optional constructor helper with append-only birth hashes |
| `V3/interfaces/ICommunityMembershipSnapshotProvenance.sol` | Birth event and constructor-hash getter; not Hub certification |
| `V3/modules/CommunityMembershipModule.sol` | Existing lifecycle plus internal observer and protected eligibility predicate |

Paths are relative to `contracts/BERT/`. Events remain in the interface and the
error in its utility file. Checkpoints use installed OpenZeppelin 5.0.2
`Trace208` (48-bit block key, 208-bit count) and checked casts/arithmetic.
Lookup is logarithmic; join/exit adds bounded writes, never population-wide loops.
History grows with successful eligibility transitions; this adds gas/storage cost.

The schema hash identifies eligibility semantics, **not an external certification**:
`keccak256("BERT_ELIGIBILITY_ACTIVE_MEMBER_WITHOUT_PENDING_EXIT_V1")`.
An arbitrary malicious contract can expose the same selector/hash and lie.

Later on 2 December the optional helper gained `deploymentHash(module)`, set only
after it actually constructs the module, plus `SnapshotMembershipDeployed`.
The hash covers all eight constructor arguments via `abi.encode`. Direct deployments
and births through a different helper are not importable. It remains permissionless:
the recorded caller need not be a genuine Hub. This authenticates construction by
that reviewed helper, NOT the authority controlling the module. Historical size/hash
evidence from the earlier snapshot review predates this additive helper change.
See [the subsequent consent work](V4-COMMUNITY-CONSENT.md).

## Compatibility and custody

The original module's external ABI/storage declarations are unchanged. Its default
hook is empty; it introduces no public writer, new role or transfer path. The
derived override has only checked internal checkpoint writes. A failed transfer
or reverted lifecycle transaction rolls back both normal state and history.
New compiled base bytecode is different; compatibility is not a bytecode-identity claim.

The original `CommunityMembershipModuleDeployer` still constructs the original
module. The new helper has the same deploy selector/return encoding and works
with a fresh real Factory/Hub in local tests. No existing module is upgraded,
replaced or backfilled, and no public deploy script is switched automatically.
Existing Communities must not be advertised as snapshot-compatible.

## Still required before Community mode

1. Bind the adapter to an authorized Community/Factory and its actual checkpoint
   module. Merely trusting getter names or the schema hash is insufficient.
2. Freeze the approved single strictly past cutoff for selection/delivery, rejecting
   pre-deployment history or an unusable electorate.
3. Implement the approved one-address/one-vote rules: all applicants/organizer/fee
   receiver excluded, adjusted full-cohort majority and at least three votes.
4. Implement ballots, per-proof isolation, ties/reject-all, deadline execution and
   expiry/refunds without an organizer override or mutable fallback.
5. Test the complete Community request-to-payment flow and publish a separately
   approved rollout for **new** Communities; legacy compatibility is not implied.

This is not arbitration, a complete Community policy, Sybil resistance, browser
acceptance or an independent security audit. It does not change V2.4 revenue rules.

## Reproduce locally

```sh
npx hardhat test mocha test/V3/CommunityMembershipSnapshot.fully.ts
npx hardhat test mocha
```

The focused suite exercises the real checkpoint code, original custody and exit
guards, same-block coalescing, a 48-transition cohort model, legacy incompatibility
and actual Factory/Hub integration with the optional helper. Test-only batching
mock is not production authorization or a deployed Community.

Results and remaining Slither findings: [scoped snapshot review](V4-SNAPSHOT-SECURITY-REVIEW.md).

# Membership snapshot foundation - local review

2 December 2026; branch `feat/v4-sponsored-requests`, baseline `171a946`.
Scope is the optional checkpoint-capable V3 module needed by future V4 Community
governance. **Not a completed Community policy, deployed release or independent audit.**

## Invariants and compatibility

All three eligibility-changing base lifecycle paths call an internal observer:
join, requestExit and finalizeExit. The legacy observer is empty. No new public
mutation entry, role, token authority, V4 exit obligation or storage declaration
is added to the base. Its public ABI matches the artifact saved before this step
(SHA256 of JSON-serialized ABI: `a2541d91ef52b5e7eaffb775c66388a1e6df18b503d5c717bcb8f021c6722e19`).
Base runtime changes from 6,825 to 6,880 bytes; no bytecode-identity claim.

The derived observer computes the real active-without-pending-exit predicate,
compares its prior value and updates both address and complete count traces.
Finalizing exit therefore cannot remove the address twice. Reverted transfers
roll back lifecycle state and traces. There is no supplied population/root,
backfill function, history deletion, proxy upgrade or arbitrary checkpoint writer.

Same-block writes coalesce at the last value for BOTH traces. Current/future
queries revert; a strictly past end-of-block state cannot be changed by later
exit/rejoin or role promotion. History/counts cover all eligible addresses,
including non-voters. No per-vote opt-in or population-wide loop is needed.

The optional deploy helper preserves the legacy deploy selector/return encoding.
It is wired into a fresh real Factory/Hub only in local tests. Existing deployed
Communities, legacy constructor helper, deploy scripts/configuration, V2 sources,
dependencies and balances are not changed. Membership work initially left all 15
V4 sources unchanged. The owner's follow-up also grouped the kernel constructor's
large condition into asset, role, economic, deadline and schedule guards. All
conditions and `InvalidTerms()` are preserved; the past-deadline short circuit
still prevents unsigned subtraction underflow. The other 14 V4 sources match the
previous selection-stage source hashes; the changed source/test are hashed anew.
Compiled constructor-helper literals naturally change with their child artifact.

## Verification

- Final clean compile: 95 Solidity files, solc 0.8.28, optimizer 200, Prague.
  No unlimited-contract-size setting.
- Core suite: 357 passing, comprising the preceding 344 tests plus 13 snapshot
  cases. V4-specific suite remains 75 tests; do not relabel V3 tests as V4 ballots.
- Scoped TypeScript check includes the new test and all four V4 test files.
  Combined focused run: 88 passing. Constructor negative coverage now includes all
  four self-address conflicts, zero executor and each zero/oversized review window.
- Covers no-list complete counts, strict-past guards, pending exit, final exit,
  rejoin, role transitions, failed token transfers, original obligations/cooldown,
  archive exit, same-block batching and a 48-transition three-address model.
- Real Factory/Hub integration verifies funding/stake return and token callbacks
  on both deposit and withdrawal. Callback results equal the exact
  `ReentrancyGuardReentrantCall()` selector; outer membership/counts remain correct.
- Legacy module rejects the new historical selector; new helper/derived runtime
  remain below EIP-170 limits. Derived runtime/initcode: 9,064/11,690 bytes;
  helper: 12,406/12,434 (no constructor args). Actual local deployment uses normal
  V3 role rosters; this is not a maximal-roster gas benchmark. The V4 registry's
  updated initcode is 46,049 bytes plus 64 constructor-argument bytes, below EIP-3860.

```sh
npx hardhat test mocha test/V3/CommunityMembershipSnapshot.fully.ts
npx hardhat test mocha
npx tsc --noEmit --target es2022 --module nodenext --moduleResolution nodenext \
  --esModuleInterop --skipLibCheck \
  test/V3/CommunityMembershipSnapshot.fully.ts test/V4/*.fully.ts
```

## Slither

Final clean-build Slither 0.11.6 analyzed 118 contracts / 102 detectors; JSON `success: true`,
exit 255 due to findings. Whole-repo results: **238** (24 High, 23 Medium, 86 Low,
105 Informational). Counts are raw detector results, not distinct proven attacks.

| Scope | Results | Assessment |
| --- | --- | --- |
| Snapshot module's own source | 3 Medium `unused-return` | `Trace208.push` returns old/new values, not a success boolean. Successful internal writes/reverts are used directly; no external unchecked operation. Constructor initializes zero count; observer derives previous values explicitly. Optional return values are not needed for correctness. Retained, not suppressed or hidden with dummy assignments. |
| Base Membership join | 1 Medium `reentrancy-no-eth` | Existing deposit-before-member-write path. Calls require the fixed Hub; real Hub join/exit and Treasury custody are guarded. Derived observer adds no external call. New callback integration confirms guarded Hub reentry cannot duplicate membership/counts. |
| Base Membership join/finalizeExit | 2 Low `reentrancy-events` | Existing event-after-custody-call patterns under the same authorization/guards. Token callback cannot reenter the protected flow; failed calls roll back state/events. |
| Snapshot constructor helper | 0 scoped | Not proof of absence of bugs. |

Inherited source findings are grouped with the base rather than counted again as
new independent vulnerabilities. The existing V4 guarded-balance/deadline findings
remain; [the selection review](V4-REQUESTS-SECURITY-REVIEW.md) is not replaced by a
claim of a clean audit. No detector was disabled for this work.

Report: `/tmp/bert-snapshot-final-clean-slither-2026-12-02.json`.
SHA256: `affce96a1980c6d9420d3aa5a8b0ad6739381a5132717c057fec68567bb0cf11`.
[Source-hashed evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-membership-snapshot-2026-12-02.json).

## Outstanding limits

Subsequent cross-layer pass: [all 24 raw High results reviewed explicitly](SLITHER-HIGH-REVIEW-2026-12-02.md),
with 364 Core tests and a source-pinned local gate. The snapshot-stage counts and
hashes above remain historical evidence, not a fresh run inferred from this link.

The schema hash is not authenticity proof. A future adapter must bind an
authorized actual Community/Factory/module and reject pre-history, current/future
or unusable empty cutoffs. Conflict exclusions must adjust both eligibility and
the quorum denominator consistently. Weights, threshold/minimum votes, selection
and per-proof ballots, ties, no-quorum expiry and execution remain unimplemented.

Past members may retain a historical vote after withdrawing their V3 membership
stake; the extension does not impose new locks. PoP expiry is not automatically
checkpointed and demo verification is not Sybil resistance. Snapshot membership
does not prove independent humans, fair work assessment or arbitration.

Gas grows with membership transitions, and storage is not pruned. A rollout would
create new Communities, not retrofit immutable old ones. No browser/Graph/fork/
public acceptance, new npm audit or independent audit was performed in this scope.

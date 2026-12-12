# V4 NatSpec and Code Commentary

**3 December 2026. Local documentation pass, not final contract acceptance.**

## Scope and Style

This pass covers all 29 V4 Solidity files and eight new V3 snapshot/provenance
files used by V4. It does not claim to rewrite every legacy V2/V3 contract.
Existing section dividers, English NatSpec and `@custom:version` values are preserved.
Interface documentation is canonical; implementations use `@inheritdoc` and add
internal reasoning where needed. Comments explain custody, authority and lifecycle
invariants rather than restating simple assignments.

Documented declarations include contract/interface/library titles and notices,
constructors, public and internal functions, parameters/return values, events and
errors, state variables, shared structs/fields and lifecycle enums. Critical points
include zero-based stage versus monotonic proof ID, token base units, exclusive
wall-clock deadlines versus V3 community time, cumulative fee rounding, pull credits,
relays/refunds, exact transfer/coverage checks, sealed full-cohort thresholds,
role-incarnation consent and actual Hub construction provenance.

The generic DecisionMode comment no longer incorrectly calls Community unimplemented.
Consent documentation points to its actual consuming policy/origin, not a fictional
future adapter. Tiny accepted stages can have zero net credit due to the cumulative
rounding increment; this is described without promising a minimum payment per stage.
At the time of this documentation-only pass, comments did not claim independent-person
identity or automatic exclusion of ultimate Treasury payees. The latter was then an
unresolved policy decision; the owner subsequently approved and implemented it below.

## Verification

`scripts/security/v4-documentation.mjs` checks compiled solc AST documentation and
immediately attached struct-field comments (solc does not preserve those field
comments in its AST). The coverage rule requires notices, helper dev descriptions,
every named parameter, every return value and a resolvable documented inheritance
target. This is a structural regression check, not an automatic proof that prose
accurately describes all possible behavior; the content was also reviewed against
the implementation.

Before edits, a snapshot captured non-comment Solidity tokens and every compiled
ABI in scope. After clean compilation they must match exactly. Tokenization retains
strings and compound operators; removing a comment cannot hide a changed amount,
identifier or operator. This establishes that this pass changes comments/formatting,
not the underlying Solidity program or public ABI. It does not prove that the
pre-existing program is correct.

```sh
npx hardhat clean
npm run compile
node scripts/security/v4-documentation.mjs
node --test scripts/security/v4-documentation.test.mjs
npx hardhat test mocha
npm run security:slither
```

Run the clean-building Slither command separately from tests/artifact consumers.
The documentation snapshot is a **dated before/after comparison**, not a permanent
ban on future business-logic changes. A later intentional logic/API change requires
an explicitly reviewed snapshot transition, never silently overwriting this evidence.
Changes in documentation still change compiler source metadata and exact helper
runtime hashes. Use one clean, mutually consistent artifact set; do not combine
pre-pass helpers with newly compiled exact-code-pinning registries/origins.
Public deployments are not modified by compiling their source locally.

Slither includes source line locations in its findings. This pass therefore
invalidates old source pins and moves some finding IDs even when token streams are
identical. Review compares the same detector/severity/confidence/description after
removing **line-coordinate suffixes only**, then explicitly records the new IDs
and hashes. An added/deleted semantic finding is not accepted as a documentation
change. High/Critical gate behavior and all other severity results remain visible.

Final results are recorded in
[`v4-natspec-2026-12-03.json`](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-natspec-2026-12-03.json).
Still outstanding after that dated pass: final cross-layer/security
acceptance, client/indexer/Console integration, rollout tooling and public pilot.
No public send, commit, push or release is performed by these checks.

## Subsequent Intentional Logic Transition

The [beneficiary-conflict fix](V4-PROTOCOL-REVENUE.md#owner-approved-beneficiary-conflicts-3-december)
adds a Treasury-source interface, complete constructor snapshot, Jury rejection and
Community exclusions/commitment. This is intentionally NOT token/ABI-equivalent to
the earlier program. Its new reviewed snapshot is
`security-reports/v4-reviewer-conflicts-code-baseline-2026-12-03.json`.
The original before/after evidence and default checker baseline remain untouched.
Use the explicit baseline option for the current program:

```sh
node scripts/security/v4-documentation.mjs --baseline docs/security-reports/v4-reviewer-conflicts-code-baseline-2026-12-03.json
node --test scripts/security/v4-documentation.test.mjs
```

The scope includes 30 V4 files plus eight snapshot/origin files. New APIs,
state, errors and constructor helper have the same NatSpec coverage requirements.
Snapshot comparison prevents unreviewed changes after this transition; it does not
prove business-logic correctness or erase the need for final contract acceptance.

## Coverage-Compatible Origin Transition

The subsequent coverage fix replaces a single Hub creation-code container with
one or two bounded STOP-prefixed containers. Exact helper pinning, compiled Hub
identity, container runtime limits and full Hub initcode limits remain enforced.
It also adds size-boundary and exact-byte reconstruction regressions. This is an
intentional local origin logic change, not comment-only equivalence; public
contracts and V4 financial logic are unchanged. See [testing](TESTING.md#v4-coverage-and-deployment-size-checks).

The current reviewed program snapshot is
`security-reports/v4-coverage-code-baseline-2026-12-03.json`. Earlier snapshots and
their before/after evidence remain unchanged. After a clean ordinary compile:

```sh
node scripts/security/v4-documentation.mjs --baseline docs/security-reports/v4-coverage-code-baseline-2026-12-03.json
node --test scripts/security/v4-documentation.test.mjs
```

Do not run this deployment-source AST comparison against instrumented coverage
artifacts: they are intentionally a different compiled program. Coverage reporting
and actual deployment-size/source checks are separate, mandatory checks.

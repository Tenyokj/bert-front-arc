# Slither High: scoped review and regression gate

**Latest 3 December final local acceptance:** [acceptance matrix](V4-CONTRACT-ACCEPTANCE.md)
and [evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-contract-acceptance-2026-12-03.json). Full ordinary
and coverage runs each pass **456 tests**, plus 21 documentation/gate checks.
The owner's added NOTICE/license comments preserve reviewed Solidity tokens and ABIs.
All **269** fresh findings match the preceding report after removing only Solidity
line coordinates: **33 High / 23 Medium / 100 Low / 113 Informational**. Twenty-one
High identities relocate; existing 17 assessments remain, with **145 pins** updated
only after explicit comparison/review. No warnings suppressed, no independent audit
or public/mainnet acceptance claimed. Earlier dated results follow.

**Latest 3 December coverage-compatible origin review:** both `npx hardhat test`
and `npx hardhat test --coverage` pass **444 tests**, without skipped tests or
coverage-file exclusions. The former still uses actual EVM deployment limits;
instrumented bytecode is never substituted for release-size evidence.
Fresh Slither: **33 High / 23 Medium / 100 Low / 113 Informational = 269**.
All 33 High identities and fingerprints are unchanged. The only detector delta
is an updated `deployHub` assembly Info plus a new bounded chunk-copy assembly
Info, net +1 Informational. No detector suppression or automatic baseline refresh.

`mcopy` copies an internally bounded slice from compiler-linked Hub code into a
fresh allocated array. One or two immutable STOP-prefixed containers each have an
explicit max24575 payload; complete Hub initcode keeps its 49152 limit. Callers
cannot supply code/offsets and no delegatecall is introduced. Exact container bytes,
word boundaries, maximum payload, empty/oversized rejection and real Hub provenance
are tested. The existing configured Prague EVM target supports MCOPY; this is not
a claim of compatibility with older EVM targets or a public Arc deployment test.
The gate initially rejected four changed pins; after explicit source review it
pins **145 files**, including the isolated size-build configuration/harness.
See [dated evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-coverage-2026-12-03.json).
Final comprehensive contract acceptance remains open; earlier dated results follow.

**Subsequent 3 December beneficiary-conflict fix:** owner-approved V4 logic/API
changes are now implemented locally; this is not the earlier comment-only pass.
Fresh Slither: **33 High / 23 Medium / 100 Low / 112 Informational = 268**, no
Critical. All 33 High match the previous detector/severity/confidence/description
after removing line coordinates only (9 relocated IDs, 24 unchanged). Financial
transfer functions retain their earlier 17 group assessments and trust assumptions.
The gate initially rejected changed sources/locations; explicit review adds four
pins and updates eleven, for **140 pins**. No detector suppression or automatic
baseline refresh. Full Core: **441 passing**, scoped TypeScript, 10 documentation
and 11 gate unit tests pass. [Dated evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-reviewer-conflicts-2026-12-03.json)
preserves report and log hashes; historical evidence below remains unchanged.

The four new Low `calls-loop` warnings cover readonly Treasury payee/share reads,
registry conflict reads and Jury beneficiary screening. Each loop has a complete
list bound of sixteen checked before iteration; fixed reviewed destinations and
malformed-roster rejection remain essential assumptions. Constructor failure is
atomic and occurs before funding; no callback can mutate through a static view call.
One new Informational `costly-loop` covers historical eligible-conflict counting:
each eligible address is subtracted at most once, again bounded at sixteen in the
new constructor path. These results remain visible, not deleted or a blanket
other-severity all-clear. Counterfeit/mutable Treasury getters are not authenticated
by the roster checks; rollout must identify the exact immutable reviewed source.
Final comprehensive contract acceptance remains the next stage.

**Later 3 December NatSpec pass:** all 37 scoped Solidity token streams and compiled
ABIs are unchanged. All 263 Slither findings match after removing only source line
coordinates; 21 High IDs move with the lines and 12 remain unchanged. No semantic
finding was added, removed or newly dismissed. Initial gate failure on changed pins/
IDs was expected; an explicit reviewed relocation retains all 17 group assessments.
Baseline now pins 136 files (36 comment-only source updates, 3 documentation-proof
files added). Fresh clean analysis and the post-review report comparison are recorded
in [NatSpec evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-natspec-2026-12-03.json). Core429 and the
8 documentation/11 gate tests pass. No suppression, other-severity all-clear,
public deployment or independent audit is implied. Earlier counts/pin totals below
are dated history, not contradictory current findings.

**Latest amendment, 3 December:** the immutable V4 revenue router adds two raw
`reentrancy-balance` High results in `SponsoredFeeRouter.forward`. Current totals:
**33 High over 17 groups**, 23 Medium, 96 Low, 111 Informational (263 total), no
Critical in this run. All previous 31 High fingerprints remain unchanged. The gate
initially blocked both new results and two changed pins. After explicit review of
the guarded fixed-destination transfer, exact balance assertions, revert behavior
and callback/shortfall tests, group B11 records the rationale and assumptions.
No detector is suppressed; Medium/Low/Informational are not cleared. There are now
133 source/config/test pins (9 added, 2 deliberately updated). Full Core:429 passing;
scoped TypeScript passes. See [revenue evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-revenue-2026-12-03.json).

### B11: Router forwarding

Both router mutations are `nonReentrant`; `totalForwarded` advances before the token
transfer. The destination is immutable, amount is bounded by collected pending fee
entitlement, and custody must cover all pending fees, not just this withdrawal.
The before/after balances assert exact sender/receiver movement; they never create
a second fee entitlement. A failed transfer/assertion restores the counter. Tests
exercise actual callback guard selectors, tax/surcharge, blocked Treasury and retry,
shortfall, donations, multiple escrows and permissionless pre-relayed withdrawals.
Collection is independent from forwarding and from approval/executor payout.
Trusted exact-transfer USDC and reviewed canonical registry/kernel identity remain
assumptions. This is scoped local review, not a proof of safety or independent audit.

The remaining sections retain their dated historical counts.

**Latest local amendment, 2 December:** integrated Community requests add seven
raw `reentrancy-balance` results in two guarded functions. Current total: **31 High
over 16 function groups**, 23 Medium, 96 Low and 111 Informational (261 raw results).
The original 24 fingerprints below are unchanged. Baseline now pins 124 files;
two existing pins changed for Admin role-incarnation protection. Public state is
unchanged. See [Community policy](V4-COMMUNITY-POLICY.md) and its evidence JSON.
The following original 24-result review and standalone-consent amendment retain
their historical counts; they are not the current total.

2 December 2026. **Local source review, not an independent audit or mainnet approval.**
No production Solidity, deployed contract, role, setting or token balance changed
in this pass. Tests, checking scripts and documentation were added.

## Result and real trust boundaries

The 24 raw High results represent **14 function-level scenarios**: 18 exact-balance/
reentry warnings and 6 privileged transferFrom boundaries. No new unprivileged
bypass was reproduced under the documented token, contract identity and authority
assumptions. This is not a proof of absence of bugs or clearance of other results.

The six transfer warnings are **not all unconditional false positives**. V2 checks
system roles, not an immutable contract address. DEFAULT_ADMIN_ROLE can assign
IREGISTRY_ROLE/VOTING_ROLE to another address, including an EOA. A maliciously
granted role can pull approved users' tokens into bonds/pledges without those users
calling the normal entrypoint. A new regression deliberately demonstrates this,
then verifies revocation blocks further calls. Normal reviewed Registry/Voting
code binds the payer to msg.sender; arbitrary outsiders cannot bypass Pool roles.

V3 Treasury trusts its once-bound Hub and capability modules. Normal reviewed
modules preserve the actual user's identity, but Treasury does not independently
authenticate every user instruction. Factory registration alone is not proof of
exact Hub/module runtime authenticity. Malicious bound authorities remain a risk.

These are governance/deployment trust risks, **not risks accepted for mainnet by
this report**. Restricting grants, authenticating implementations, multisig/timelock
policy or per-action signatures require a separately designed change, not a cosmetic
Slither patch. See [authority map](AUTHORITY-MAP.md).

## All High Groups

The [baseline](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/slither-high-baseline-2026-12-02.json) maps every
raw ID/fingerprint to a group, rationale and exact regression file/case references.

| Group | Function | Raw High | Assessment |
| --- | --- | --- | --- |
| A01 | FundingPool.depositAuthorStakeFrom | 1 | IREGISTRY_ROLE; real Registry uses msg.sender; malicious grants remain trusted power |
| A02 | FundingPool.recordPledgeFrom | 1 | VOTING_ROLE; real Voting uses msg.sender; malicious grants remain trusted power |
| A03 | CommunityTreasury.depositMembershipStake | 1 | Fixed Hub/Membership capability; actual Hub binds member; trusts configured authorities |
| A04 | CommunityTreasury.depositProposalBond | 1 | Fixed Hub/Proposal capability; same creator is recorded and charged |
| A05 | CommunityTreasury.depositVoteStake | 1 | Fixed Hub/Voting capability; voter and binary ledger bound upstream |
| A06 | CommunityTreasury.depositRoundVoteStake | 1 | Fixed Hub/Voting capability; voter and slate ledger bound upstream |
| B01 | FundingPool.claimProtocolRevenue | 2 | Guarded, effects first, caller's earned entitlement only, exact movement assertions |
| B02 | ProtocolRevenueTreasury.collect | 1 | Guarded immutable Pool/token, only this Treasury's entitlement, exact increase assertion |
| B03 | ProtocolRevenueTreasury.release | 3 | Guarded immutable payees/shares, consumes entitlement before exact payout |
| B04 | SponsoredMilestoneEscrow.fund | 2 | Guarded fixed sponsor/full budget, state first, exact funding assertions |
| B05 | SponsoredMilestoneEscrow.withdraw | 2 | Guarded fixed credit payee, coverage check, consumes credit before exact payout |
| B06 | SponsoredRequest.fund | 2 | Guarded fixed organizer/full budget, state first, exact funding assertions |
| B07 | SponsoredRequest._select | 4 | Private path from guarded entrypoints; pinned helpers, atomic award, exact allowance then clearing |
| B08 | SponsoredRequest.withdrawRefund | 2 | Guarded organizer-only destination, coverage check, consumes refund before transfer |

For B01-B08, a pre-transfer balance intentionally **asserts** exact movement after
the call, rather than creating a second entitlement from a live balance. balanceOf
view calls are STATICCALLs. Genuine supported tokens/truthful accounting remain
assumptions; ReentrancyGuard does not make fabricated or rebasing tokens safe.
Original V2/V3 stake intake is not newly hardened for taxed tokens by this review.
Failed transfers/assertions revert the whole transaction.

B07's four warnings cover helper deployment, initial approval, child funding and
approval clearing. Shared entrypoint guards protect the whole critical section;
existing callback regressions exercise award funding/refund collection, not an
exhaustive simulation of every possible external-token behavior. Direct request
deployments with arbitrary helpers are outside registry-certified identity.
There is no approved public V4 registry deployment.

## Verification

- **364 Core tests pass**: 357 prior plus 6 authority-boundary cases and 1 direct
  Pool revenue-claim callback case. Scoped TypeScript for the new/revenue tests passes.
- All six authority paths reject an outsider with victim allowance. V3 rejects
  wrong modules too and checks exact bucket/balance changes on its authorized path.
  Capability relays in these tests are mocks, not production governance.
- Revenue collection/payout callbacks now assert the exact guard selector. Direct
  Pool reentry verifies entitlement exhaustion, exact custody and no second collection.
- Existing V4 tests cover fund/withdraw/award/refund callbacks, fixed payees,
  tax/surcharge rollback, donations, custody shortfall and double-withdrawal guards.
- Shared test helper uses ethers getFunction for approve's BaseContract type;
  actual approvals and protocol behavior are unchanged.
- **11 Node gate tests pass**, including new/changed/disappeared/duplicate High,
  changed guard source, analysis failure, malformed report and Critical rejection.
- Fresh clean compile + Slither + baseline command passed, not only saved JSON.
  Raw results stay **238: 24 High, 23 Medium, 86 Low, 105 Informational**; no Critical.

## Running and Maintaining the Gate

```sh
npm run test:slither-gate
npm run security:slither
npx hardhat test mocha
```

The default security command pins Slither 0.11.6, cleans/compiles locally and scans
all detector categories. Full raw JSON stays in the printed temporary path. The
path filter excludes dependency/test/mock/legacy findings as in earlier reviews;
imported guard/caller source hashes are still checked. No detector-category
exclusion, inline Slither suppression or triage database was added.

To explicitly recheck a saved report without rerunning the scanner:

```sh
npm run security:slither -- --report /absolute/path/to/slither.json
```

That shortcut does not prove a fresh analysis. Neither mode runs contract tests;
run the test command separately. The gate fails on a new/changed High, any Critical,
missing reviewed High, failed analysis, duplicate identity, malformed review or
changed/missing pinned source. It pins 104 files: reviewed production sources,
callers, imported guards/libraries, lockfile/config, regressions and checking scripts.

Even removing a warning requires reviewing the delta, not automatic acceptance.
On a legitimate change inspect the affected findings/call chain, rerun or extend
regressions, document the decision, then manually update fingerprints/hashes.
There is no auto-approve/refresh CLI flag. Passing means **matching reviewed High
under assumptions**, not zero findings. Medium/Low/Informational remain visible
and are not cleared by this High-only gate.

No GitHub Actions workflow existed or was added: this is a working local gate,
not a claim of remote branch protection. No live role inventory, native fork run,
public acceptance, fresh npm audit or independent audit was performed. Community
policy, revenue integration and mainnet authority/identity decisions remain open.

## Subsequent Community-consent amendment (2 December)

After the original 104-file review, local standalone Admin consent, snapshot
constructor birth records and three regression files were added. Eight additional
source/test files are explicitly pinned, bringing the gate to **112 files**;
the previous 104 hashes and all 24 High identities/fingerprints remain unchanged.
No old warning was removed, downgraded or automatically accepted.

Fresh clean Slither report SHA256:
`744085d6f920c64591d4121426bf306e0548b92081a55ab420b3a6a0d6deb603`.
It has 241 raw results: 24 High, 23 Medium, 89 Low and 105 Informational.
The new code has three Low results: two wall-clock deadline comparisons and
a current-role view call inside the consent witness loop. The loop is limited to
64 distinct approved addresses; a full-size local regression consumes under
1,000,000 gas against the mock Hub. This is not a gas bound for an arbitrary
malicious Hub implementation. Real-Hub authenticity remains a required adapter gate.
Deadlines intentionally use wall time (not randomness), including during pause.
The timestamp risks/chain clock assumptions are not removed by passing the gate.

One initial Medium `uninitialized-local` was removed by explicitly initializing
the sorted-address sentinel to zero, its existing Solidity default. This is clarity,
not a claim that the earlier default value caused an exploit. No suppression used.
All 22 new tests and scoped TypeScript pass; the full Core result is recorded in
[consent evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-community-consent-2026-12-02.json).
The consent policy is non-custodial and not yet integrated with Community requests;
the supplied Hub getters are not identity certificates. See
[scope and missing integration](V4-COMMUNITY-CONSENT.md).

## Integrated Community policy amendment (2 December)

The new results are B09 (`SponsoredCommunityRequest.fund`, five results) and B10
(`withdrawOrganizerRefund`, two). They flag intentional before/after balance
assertions around token transfers, allowance changes and the funded child call.
All mutating entry points are guarded. Funding sets its one-time state before
consent/external interactions; any failure rolls back consent and state. Refund
entitlement derives from original prefunding, actual child price and unapproved
terminal remainder, not surplus/current balance. It is recorded before external
interactions and always pays the fixed original organizer. Callback, tax/blocked
transfer, prior-relay, donation and earned-credit regressions cover these paths.
Trusted exact-transfer USDC and the verified fixed origin/underlying-registry
deployment roots remain explicit assumptions, not protection against arbitrary
malicious root contracts or a token that lies about balances.

The gate first rejected all seven new findings and the two changed source pins.
After scoped review they are manually recorded with rationale, regression links
and hashes. Nothing is hidden, downgraded or automatically refreshed. Existing
31 High remain detector results, not seven claimed exploit fixes. The ordinary
Node negative gate tests still reject unknown/changed High or failed analysis.

Two newly introduced Medium results were removed through CEI ordering and explicit
enum initialization. Constructor calls in the new Community registry are guarded;
its residual event-ordering Low is not suppressed. Remaining new Low warnings
include bounded application/history calls and explicit deadlines; batch64 and
66-application tests do not promise constant total gas or eliminate spam/liveness
risk. Assembly/code literals in the fixed Hub origin remain visible informational
results; that contract creates only the constructor-pinned bytecode, not arbitrary
user initcode or a delegatecall target.

Pinning now also includes the previously omitted concrete `CommunityTreasury.sol`
and its reserve interface (unchanged code), rather than only its interface/callers.
This closes a source-pinning coverage gap in the earlier gate. The additional
source closure totals 124 files. The two changed prior files are consent plus its
regression suite, for role-removal/readdition nonce invalidation.

Full Core: **410 passing**. Scoped new/changed TypeScript and 11 gate unit tests
pass. The fresh scan ran before the manual review amendment; a supplied-report
gate rerun validates the resulting 31-result review and 124 current source hashes.
Public/native/browser acceptance, npm audit and independent review were not run.
The final V4 acceptance/security stage remains open.

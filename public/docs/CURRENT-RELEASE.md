# Current Release and Payout Modes

This is the current integration summary for **BERT V2.4 rollout (revenue policy active)** with retained V2.3 grant rules, **Community Layer
V3.2.1**, **V4 Sponsored Requests**, and **Console 0.2.0-beta.0** on **Arc Testnet, chain ID 5042002**.
Protocol-layer versions are independent of each contract's `@custom:version`.
The [deployment manifest](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/deployments/arc-testnet-v3.json) identifies addresses;
the [documentation audit](DOCUMENTATION-AUDIT-2026-10-24.md) records verification.

**Current releases: V2.4, installed on Arc Testnet November 24, 2026 with revenue activated November 27, 2026; Community Layer V3.2.1, deployed October 25, 2026.**
See [receipt-backed release evidence](V3.2.1-ARC-TESTNET-RELEASE.md).
See [version scopes](V3.2-RELEASE.md).

## V4 Sponsored Requests - 12 December 2026

V4 infrastructure, isolated Graph and the main dApp are public on Arc Testnet.
The owner approved main-site wallet actions for the reviewed deployment only;
frontend PR63 is merged and its production deployment is Ready. See the
[V4 release record](V4-ARC-TESTNET-RELEASE.md),
[public deployment pins](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/deployments/arc-testnet-v4.json) and
[acceptance by environment](V4-ARC-ACCEPTANCE.md).

Organizer, fixed Jury and full-snapshot Community modes select an applicant and
review immutable milestones. An accepted stage charges 3% of its gross, all to
the existing RevenueTreasury. Applications and refunds have no protocol fee.
This is separate from V2.4's 20% share of eligible earned round fees.
Existing V2/V3 settings and old Community contracts are not migrated.

Public Organizer order 1 settled 1 test USDC: 0.776 executor, 0.024 Treasury,
0.20 sponsor refund, with zero remaining order custody/credits. Jury/Community
acceptance used a disposable native Arc fork (127 local transactions, 39 checks),
not public Jury/Community pilots. No further manual pilot is required by the
owner's accepted plan. This is not an audit, arbitration or mainnet approval.

## Retained V2.4 And V3.2.1 Releases

**Confirmed rollout, 24 November 2026:** FundingPool 2.0.0 is installed at the
existing proxy and immutable ProtocolRevenueTreasury 1.0.0 is deployed. All three
V2 modules are active, captured custody/storage/wiring were preserved, and V2
Graph v0.4.0 plus both client GraphQL proxies were verified. See the
[receipt-backed rollout record](V2.4-ARC-TESTNET-RELEASE.md) and
[current staged V2.4 addresses](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/deployments/arc-testnet-v2.4-rollout.json).
The consolidated manifest records the installed implementation. Its exact
pre-upgrade snapshot is archived as `deployments/arc-testnet-pre-v2.4.json`.
Historical rollout/rehearsal tools use that snapshot, not the current manifest.
Their changed tool fingerprint intentionally cannot resume the original journal;
keep that journal as evidence and do not repeat completed sends.
Selected testnet terms are 20% of eligible earned fees to Treasury, a fixed
single beneficiary receiving 100% of Treasury receipts, and 48-hour policy
notice. The terms were activated in a successful public transaction at
**2026-11-27 10:03:38 UTC** (11:03:38 Europe/Madrid), block74359134.
A new round opened before activation keeps its original share.
No full public accrual/collection/payment pilot or independent audit is claimed.
See the
[specification](V2.4-PROTOCOL-REVENUE.md),
[configuration/runbook](V2.4-RELEASE-CONFIGURATION.md) and
[remaining gates](V2.4-RELEASE-CHECKLIST.md). No investor shares or APY are added.

**Deployed correction hotfix (25 October):** the new bundle uses Manager `2.0.1`, which renews a
bounded correction proof window and permits expiry of abandoned cooldowns.
This is not present in historical `2.0.0` Managers; existing immutable Communities are not upgraded. See
[the finding](V3.2-CORRECTION-DEADLINE-FINDING.md) and
[the new-infrastructure rollout plan](V3.2-CORRECTION-HOTFIX-ROLLOUT.md).

**New versus existing Communities:** the V3.2.1 Manager `2.0.1` retains V3.2's policy and
requires explicit Admin quorum for every 20/40/40 transfer, seven-active-day payment
expiry and refunds of the whole unpaid execution budget. It retains the self-review
fix. The matching V3.2 infrastructure is deployed; original V3.1 Managers still use automatic transfers.
See [the tranche-quorum specification](V3.2-TRANCHE-QUORUM.md) for exact new rules.
The [rollout runbook](V3.2-QUORUM-ROLLOUT.md) explains the new matching Factory,
factory-qualified URLs, retained historical graph sources and release order.

## Why GrantManager still exposes 30

`GrantManagerUpgradeable` supports two executable V2 round policies:

| Round policy | Selector | Initial / in-process / completion | Review authority |
| --- | --- | --- | --- |
| V2.3 backer-governed | `isBackerMilestoneRound(roundId) == true` | 20 / 40 / 40 | Eligible winning pledgers; author excluded |
| Legacy reviewer-governed | `isBackerMilestoneRound(roundId) == false` | 30 / 40 / 30 | Protocol reviewers through legacy request paths |

`VotingSystem.startFundingRound()` copies `backerMilestonesEnabled` into
`backerMilestonesByRound[newId]`. `GrantManager.claimGrant`, `previewGrant` and
`_milestoneAmount` all use that stored choice. Changing the global setting later
does not change an existing round. The final tranche is computed as the remaining
net grant to avoid rounding dust.

`INITIAL_PAYOUT_PERCENT = 30` and legacy reviewer thresholds are **not dead
constants retained to fill storage**. Constants occupy no ordinary storage slots;
they preserve the ABI getters and executable legacy-round policy. By contrast,
`authorSharePercent` is an actual deprecated storage variable retained for proxy
layout compatibility. It does not determine the current grant split.

Do not change 30 to 20 globally or delete legacy paths as a documentation cleanup.
That would change contract behavior for old rounds. The V2 documentation cleanup
does not change those payout values or deployed V2 contracts.

## V2.3 amounts, fees and review

The 20/40/40 percentages apply to the **net winning grant** after the snapshotted
fee. With a 5% fee and a 100 USDC gross winning pledge, the author receives
19 / 38 / 38 USDC; reserve receives the matching 1 / 2 / 2 USDC, subject to token
unit rounding. Unpaid net grant plus unvested fee remain refundable on terminal
failure. Already paid author tranches and vested fees are not clawed back.

That reserve-only fee destination remains correct for old/zero-share rounds.
After V2.4 activation, a newly opened round snapshots its own Treasury/share:
at 2000 bps, fully delivering a 100-USDC pledge-funded grant with a 5% fee still
pays the author 95 USDC, but splits the earned 5-USDC fee into 1 USDC Treasury
and 4 USDC reserve. Reserve-funded top-ups do not increase eligible team revenue.

V2.3 reviews require 40% of original winning pledge weight to participate, exact
two-thirds approval of participating weight, and at least three eligible approving
backers. The initial review is 14 days, with one seven-day no-quorum grace window.
One rejected proof can be corrected after 48 hours; terminal failures activate the
defined winning-cohort pull refunds. Three approvers is a fixed V2.3 minimum,
not V3.1's proportional count rule. Curator/reviewer idea signals do not authorize
new V2.3 milestone payouts.

Winning progression is claimed individually with `claimWinningParticipation`.
The old 30-voters-per-idea cap and settlement reward loop are not current V2.3
rules. Round size remains bounded to 5..50 ideas.

## Current V3.2.1 and retained Communities

V3.2.1 uses Factory `0x23E023E0D8B3436319BC6e5e72615Bc7A0c6234E`, deployed at
block `69044184`. V3.2.0, V3.1 and V3.0 Communities retain their historical contracts.
FundingPool approves all four Factories; graph v3.2.1 indexes all three modular
generations. `v3` in the deployment manifest is current; `v3PreviousV32` preserves
V3.2.0, `v3Previous` preserves V3.1 and `v3Legacy` preserves V3.0.

Original V3.1 Admin/Member Binary/Slate proposals use 20/40/40 execution plans paid to
the immutable Administration execution recipient. Treasury keeps custody of
unreleased capital. Review is restricted to the sealed eligible winning-supporter
snapshot. Authors cannot vote for their own proposal and therefore cannot enter
that proposal's supporter snapshot. **Execution-recipient exclusion is not a
universal enforced invariant**: an execution wallet that is not an Admin/Validator
can join as a Member, support another author's proposal and review its own
execution. This known policy gap is reproduced in the documentation audit.

**Deployed in new V3.2 Communities:** the self-review fix first prepared as
Manager `1.0.2` is retained in the latest quorum-enabled `2.0.1`. It explicitly rejects
execution-recipient reviews and excludes its weight/count from the review quorum
and approver floor. Its financial support remains refundable using a separate
full-weight denominator. See [the patch record](V3.1-SELF-REVIEW-FIX.md). Do not
apply this new guarantee to original deployed Managers or count the full financial
snapshot as the patched review electorate.

V3.1 requires 40% weight participation, **6,667 bps (66.67%)** weighted approval,
and `max(3, ceil(3% of eligible snapshot supporter addresses))` approving wallets.
Do not replace the exact V3.1 percentage with V2.3's exact two-thirds formula.
Review duration is immutable Community configuration, not one universal duration.
For existing V3.1 Communities, use an Administration execution recipient that
does not participate as a Member/supporter. New V3.2 Communities enforce exclusion. This is an
operational mitigation, not a guarantee for every existing or future Community.

## Historical pre-rollout read snapshot: 2026-10-24

Read-only checks at block **68843131**, using `https://arc-testnet.drpc.org`:

| Read | Result |
| --- | --- |
| `VotingSystem.backerMilestonesEnabled()` | `true` |
| `VotingSystem.VOTING_DURATION()` | `1209600` seconds = 14 days |
| `VotingSystem.IDEAS_PER_ROUND()` | `30` |
| `VotingSystem.humanOnlyVoting()` | `true` |
| `VotingSystem.currentRoundId()` | `1` — next ID, so no V2 funding round has started |
| `GrantManager.votingSystem()` | Manifest VotingSystem proxy |
| `GrantManager.paused()` | `false` |
| FundingPool approval of V3.0 and V3.1 Factories | Both `true` |
| EIP-1967 implementation and admin slots | All nine manifest proxies matched |

The first new V2 round will snapshot backer mode if this setting remains enabled.
Query `isBackerMilestoneRound(id)` only for an existing round: the getter reverts
for the next unused ID. This snapshot does not prove a completed grant or E2E.

## Post-rollout verification: 2026-10-24

- Factory receipt succeeded at block **68888068**; allowlist receipt succeeded at
  **68888345**. All six initialized Factory dependencies matched the release output.
- FundingPool approval reads for V3.0, V3.1 and V3.2 all returned `true`.
- Graph `_meta` reported deployment `QmPRRt8FN9ibN4LhSmBBoxEc5WBj55ThE2LjGyRyTNL2oh`,
  `hasIndexingErrors: false`, indexed block **68891161**.
- The operator reports the matching Vercel environment and frontend deployed.
  Documentation-only cleanup still needs its own commit and publication.

## Hotfix infrastructure verification: 2026-10-25

- New Factory and allowlist receipts succeeded at blocks **69044184** and **69044535**.
- Implementation/admin slots, ProxyAdmin owner and all six Factory references matched.
- All four historical/current Factory approvals remain enabled.
- Graph v3.2.1 returned deployment `QmatHFmHX8JwEh9MnCEsD5KUrXVuaxECiHKBFNMbi5NcHU`,
  no indexing errors and block **69045843** after the operator reported Synced.
- Hosted frontend/Console environment switch and a new public Community pilot remain
  separate rollout checks. These reads do not establish a completed public user flow.

## Verification and readiness

Arc Testnet uses Demo verification to exercise the attestation gate. It does not
prove unique personhood or Sybil resistance. Production World ID remains a planned
policy subject to end-to-end verification and release readiness.

Internal tests and Slither are documented in [SECURITY-REVIEW-V3.1.md](SECURITY-REVIEW-V3.1.md);
they are not an independent audit. Mainnet readiness and complete manual E2E are
not asserted by this document.

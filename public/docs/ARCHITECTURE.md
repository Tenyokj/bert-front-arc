# Architecture Overview

BERT combines global stablecoin funding, isolated Community governance and a
sponsored-work layer. It is not one contract, one Treasury or one permission model.
Some infrastructure is upgradeable; individual V3 Communities, V4 orders and the
revenue distributor are immutable and retain their deployed terms.

**Publication update, 12 December 2026:** V4 contracts, Graph and main client are
published on Arc Testnet. See [the release record](V4-ARC-TESTNET-RELEASE.md).
The detailed inventory below retains its 5 December design scope; descriptions
of V4 as local or unpublished are historical. The new snapshot Factory does not
upgrade existing Communities. No architecture diagram is a live-health check.

**Historical inventory, 5 December 2026:**
Recorded public Arc Testnet layers are **V2.4** (with retained V2.3 grant rules) and
**V3.2.1**. **V4** and its new full historical Membership/origin path have completed
[local contract acceptance](V4-CONTRACT-ACCEPTANCE.md) and
[bounded local client/indexer QA](V4-CLIENT-QA.md), not public deployment.
See [current releases](CURRENT-RELEASE.md) and the
[complete ecosystem map](ECOSYSTEM-MAP.md).

## Ecosystem Inventory

| Area | Components and responsibility | Status / boundary |
| --- | --- | --- |
| Access | Website, informational pages, documentation, whitepaper, dApp and user wallet | Products are not custodians; wallet submits signed transactions |
| Verification | Backend, World proof/nullifier binding path, PoPVerifier | Public Arc Demo is not proof of personhood; production identity policy is separate |
| Global funding | IdeaRegistry, VotingSystem, FundingPool, GrantManager | Recorded public V2.4; retained V2.3 and legacy round policies |
| Global services | RolesRegistry/RolesAware, ReputationSystem, VoterProgression | V2 authority/outcome signals, not universal V3/V4 permissions |
| Community governance | Factory, Hub, AdminActions, module deployers, Membership, Proposal, Voting, WinnerSnapshot, MilestoneManager, Treasury | Recorded public V3.2.1; older immutable instances retain their rules |
| Historical electorate | New snapshot Membership helper/module, matching Factory, genuine Hub origin | Local new-Community path; does not add past history to public Communities |
| Sponsored work | Canonical revenue registry, request, Organizer/Jury/Community policies, delivery escrow, router | Local V4 candidate; no public roots or arbitration |
| Earned revenue | Immutable ProtocolRevenueTreasury and fixed payees | Public V2.4 contract; V4 routing into it is tested locally, not publicly installed |
| Read models | V2/V3 Graph subgraphs, client GraphQL routes, Console, direct RPC reads | Existing read surfaces; V4 indexing/client integration is pending |
| Operations | Proxy administrations, system roles, Factory/helper configuration, manifests and explorer sources | Distinct powers; matching getters or a diagram do not authenticate a deployment |

## Detailed Layer Diagrams

These are component/data/authority maps with explicitly labelled asset paths, not
sequence diagrams or proof that arbitrary deployments are correctly configured.
The [separate ecosystem map](ECOSYSTEM-MAP.md) contains the combined large diagram;
the [README overview](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/README.md#bert-ecosystem-overview) and these layer views
keep the introduction readable.

### V2.4: Global Funding And Revenue

```mermaid
flowchart LR
    builder["Builder"] -->|proposal and author bond| ideas["IdeaRegistry"]
    voters["Voters"] -->|one refundable pledge per round| voting["VotingSystem"]
    verifier["PoPVerifier"] -.->|configured gates| voting
    verifier -.-> ideas
    ideas -->|lock bond| pool["FundingPool<br/>USDC custody and separate liabilities"]
    voting -->|record pledges and settle viable winner| pool
    voting -->|idea outcome| ideas
    ideas --> reputation["ReputationSystem"]
    voting --> reputation
    voting -->|individual winning participation claim| progression["VoterProgression"]
    progression -->|authorized V2 role grant| roles["RolesRegistry / RolesAware"]
    roles -.->|global V2 checks| pool
    voting -.->|winner and stored round policy| grants["GrantManager"]
    backers["Eligible winning backers<br/>or legacy reviewers"] -->|proof decisions| grants
    grants -->|authorized staged payouts| pool
    pool -->|net grant 20/40/40 or legacy 30/40/30| builder
    pool -->|defined original-owner refunds| voters
    pool -->|earned V2 entitlement; Treasury collect| treasury["ProtocolRevenueTreasury"]
    treasury -->|release fixed share| payee["Immutable payees"]
```

V2.4's approved 2000-bps share means **20% of eligible earned fee**, not 20% of
deposits or grant principal. The retained fee share remains reserve. Old rounds keep
their original policy; reserve-funded top-ups do not enlarge eligible team revenue.
FundingPool separately protects bonds, pledges, refunds, grants and pending revenue.
Policy changes require 48-hour notice; normal user actions do not wait 48 hours.

### V3.2.1: Per-Community Authority And Custody

```mermaid
flowchart TB
    factory["CommunityFactory proxy"] --> helpers["Treasury and module deployers"]
    factory --> hub["Immutable CommunityHub<br/>configuration and module addresses"]
    helpers -->|construct per-instance contracts| modules["Membership / Proposal / Voting / Milestone modules"]
    hub -.->|linked protected actions| admin["CommunityAdminActions<br/>local Admin quorum"]
    hub --> membership["CommunityMembershipModule<br/>verification, stake and exit"]
    hub --> proposals["CommunityProposalModule<br/>Admin / Member proposals and validation"]
    hub --> voting["CommunityVotingModule<br/>binary / slate USDC-backed decisions"]
    hub --> manager["CommunityMilestoneManager 2.0.1"]
    hub --> treasury["CommunityTreasury<br/>isolated stake / voting / execution / refunds"]
    membership -.->|local permissions| proposals
    proposals -->|validated candidates| voting
    voting -->|seal winning supporters| winner["CommunityWinnerSnapshot"]
    winner -.->|eligible proof reviewers, not all Members| manager
    admin -.->|explicit quorum for each transfer| manager
    voting -->|settlement and execution reservation| treasury
    manager -->|tranche or unpaid-budget refund instructions| treasury
    treasury -->|20/40/40 approved transfers| executor["Fixed execution recipient<br/>excluded from its proof review"]
    treasury -->|defined refunds / member withdrawals| participants["Original entitled addresses"]
    treasury -->|defined inflows from approved active Community only| pool["V2 FundingPool reserve"]
```

Factory upgrades do not rewrite old Hubs/Managers. Original V3.1 self-review behavior
and original V3.2 correction-deadline defects remain in historical instances.
V3.2.1 is the recorded new-Community hotfix path. See [V3 source architecture](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/contracts/BERT/V3/README.md)
and [authority map](AUTHORITY-MAP.md). The V4 snapshot path requires new matching
infrastructure; it does not silently reconfigure this public Factory.

### V4: Three Modes And Isolated Delivery - Local Only

```mermaid
flowchart TB
    organizer["Human organizer<br/>full budget, not Community Treasury money"]
    root["SponsoredRevenueRequestRegistry<br/>fixed USDC / rate / reciprocal router"]
    request["SponsoredRequest<br/>applications, deadline and selected price"]
    organizer -->|create / fund Organizer or Jury request| root
    root --> request
    applicants["Competing applicants"] --> request
    direct["Organizer mode<br/>fixed sponsor selects and reviews"] --> request
    jury["SponsoredJuryPolicy<br/>fixed independent roster, strict majority"] -->|Jury selection| request
    directory["SponsoredCommunityRequestRegistry<br/>pins genuine origin and underlying root"] --> policy["SponsoredCommunityRequest<br/>full historical Member cohort<br/>strict majority, minimum 3"]
    directory -.-> root
    origin["CommunitySnapshotHubDeployer<br/>actual Hub creation / Factory activation<br/>new matching Factory and pinned helpers"] --> history["CommunityMembershipSnapshotModule<br/>complete past eligible address/count checkpoints"]
    directory -.->|authenticated origin root| origin
    history -.->|one past cohort for entire order| policy
    policy --> consent["SponsoredCommunityConsent<br/>current Admin quorum on exact terms<br/>role nonce, revocation and expiry"]
    organizer -->|fund after consent| policy
    policy -->|policy owns underlying request, not the human sponsor| request
    exclusions["Organizer, fee receiver, all applicants forever<br/>and every fixed ultimate Treasury payee excluded<br/>related wallets are not automatically detected"] -.-> policy
    exclusions -.->|conflicted Jury roster rejected| jury
    request -->|pinned escrow / Jury constructor helpers| delivery["SponsoredMilestoneEscrow<br/>selected gross prefunded, executor accepts<br/>1-8 fixed stages, one correction, bounded expiry"]
    direct -->|Organizer proof acceptance| delivery
    jury -->|Jury proof decision| delivery
    policy -->|Member-approved proof decision| delivery
    delivery -->|irrevocable accepted net credits| executor["Executor<br/>fixed-payee pull withdrawal"]
    request -->|selection savings| refund["Original human organizer refund"]
    delivery -->|only unapproved terminal remainder via request / policy| refund
    delivery -->|earned fee credit, never refund principal| router["SponsoredFeeRouter<br/>collect canonical earned delta once<br/>then separately forward"]
    root -.->|immutable reciprocal binding| router
    router -->|all V4 fee, local integration| treasury["Existing ProtocolRevenueTreasury<br/>fixed-payee release tested locally"]
```

The Community wrapper owns an underlying ordinary Organizer request; that label
does **not** give the human organizer a Member-vote override. Full past Membership
is not V3's winning-supporter snapshot. Losing/withdrawn applicants stay excluded.

The approved **testnet candidate** withholds 300 bps from accepted gross: 100 USDC
accepted means 97 executor / 3 Treasury. There is no application/refund fee or
automatic advance. An order agrees 1-8 milestones, not V2/V3's 20/40/40 schedule.
Approval, executor claim, fee collection, forwarding and Treasury release are
separate steps. A blocked fee receiver cannot retroactively revoke earned executor
pay. No arbitration or guarantee of fair subjective acceptance is claimed.
See [specification](V4-SPONSORED-REQUESTS-SPEC.md), [Community policy](V4-COMMUNITY-POLICY.md),
[revenue](V4-PROTOCOL-REVENUE.md) and [local acceptance](V4-CONTRACT-ACCEPTANCE.md).

### Products, Data And Verification

```mermaid
flowchart LR
    website["Website / information pages"] --> dapp["dApp"]
    website --> docs["Docs / whitepaper / source repositories"]
    dapp --> wallet["User wallet"]
    wallet -->|signed transaction| chain["Arc RPC and deployed contracts"]
    chain -->|receipts / authoritative state| dapp
    dapp -->|credential request| backend["Verification backend"]
    world["World proof validation and durable nullifier binding<br/>separate production identity policy"] -.-> backend
    backend -.->|signed attestation, not a spending transaction| wallet
    wallet -->|submit payload| pop["Onchain PoPVerifier"]
    pop -.->|configured gates| chain
    chain -->|V2/V3 events| indexers["V2 / V3 subgraphs"]
    indexers -.->|possibly lagging indexed read model| dapp
    indexers -.-> console["Read-only Console"]
    chain -.->|RPC custody, proxy slots and pause reads| console
    website --> console
    evidence["Metadata / solutions / proof content<br/>URI or hash, availability not guaranteed"] -.-> dapp
    future["LOCAL: V4 UI / indexer / Console<br/>root-qualified provenance, claims and receipts<br/>public activation pending"] -.-> wallet
    future -.->|local candidate indexed views| console
```

The backend signer is a trust dependency. Current Arc Demo access allows testing,
not Sybil resistance. Console never needs the wallet or verification signer.
Indexers cannot settle rounds or authorize payouts; a UI error cannot change a
successful receipt. Endpoint versions/addresses belong to [release records](CURRENT-RELEASE.md),
not an undated assertion of live health. V4 client/indexer integration is locally
tested; [public activation and native pilot](V4-CONTROLLED-ROLLOUT.md) remain pending.

## Detailed V2 Funding Reference

The remaining sections describe the V2 funding subsystem, not global rules for
all layers. New rounds keep V2.3 backer-governed 20/40/40; legacy reviewer rounds
keep their snapshotted 30/40/30. V2.4 adds transparent accounting and earned revenue.

The protocol is not just a “grant voting app”. It is a multi-layer system with:
- a proposal registry layer
- a voting and round orchestration layer
- a treasury and accounting layer
- a grant release layer
- a role authority layer
- a reputation layer
- a voter progression layer

The settlement asset is USDC. Proposal stake, vote commitments, treasury accounting, reserve accounting, and staged grant release are all denominated in USDC on Arc.

### V2 Reference Contents
1. Purpose
2. Design Principles
3. System Layers
4. End-to-End Protocol Flow
5. Core Modules
6. Supporting Modules
7. Access Control Model
8. State and Lifecycle Model
9. Capital and Treasury Model
10. Reputation and Progression Model
11. Milestone Release Model
12. Cross-Contract Dependency Graph
13. Trust Boundaries
14. Upgradeability and Storage
15. Arc Fit
16. ASCII Diagrams

## Purpose

BERT exists to make grant capital:
- transparent
- stake-backed
- round-coordinated
- milestone-released
- role-governed
- upgradeable without rewriting the full protocol

Instead of distributing funds through an opaque or one-shot grant model, BERT V2 separates the process into distinct stages:
- idea creation
- round participation
- refundable pledge recording
- viable-winner resolution
- conditional treasury allocation
- staged author payout
- winning-backer-governed milestone release
- defined pledge refund paths

## Design Principles

1. Economic actions should be explicit.
   Proposal creation, voting, and grant release are tied to token-denominated accounting rather than soft signaling alone.

2. State should have a single source of truth.
   Idea metadata lives in the idea registry, round data lives in the voting system, payout state lives in the grant manager, and treasury accounting lives in the funding pool.

3. Global V2 permissions should have one registry.
   V2 roles are managed through a dedicated registry rather than duplicated access
   logic. V3 Community roles and V4 order policies have separate scopes.

4. Social trust should be mediated by protocol signals.
   Reputation and voter progression are separate service layers that react to protocol outcomes instead of being manually embedded into treasury logic.

5. Pledges should not be redirected silently.
   A participant's pledge is bound to one selected idea. Losing pledges remain refundable; a winner receives only its own viable pledged capital, less the disclosed fee.

6. Grants should not be paid blindly.
   Winning a round does not imply full immediate release. V2.3 net winning capital moves through a 20 / 40 / 40 schedule with winning-backer review. Legacy rounds retain 30 / 40 / 30.

7. Upgradeability should preserve boundaries.
   Modules remain separate even when upgraded, and storage extensions are appended rather than reordered.

## System Layers

### 1. Proposal Layer
Handled by `IdeaRegistryUpgradeable`.

Responsibilities:
- create ideas
- store proposal metadata
- track idea lifecycle status
- collect and lock author submission stake
- store each proposal's disclosed minimum net funding target
- record reviews and low-quality flags
- slash rejected author stake into reserve

### 2. Round and Voting Layer
Handled by `VotingSystemUpgradeable`.

Responsibilities:
- batch ideas into rounds
- accept one refundable pledge per voter per round
- enforce minimum vote stake
- track round totals and per-idea totals
- select the highest-supported proposal that is viable after the locked fee
- update idea statuses after round resolution

### 3. Treasury and Accounting Layer
Handled by `FundingPoolUpgradeable`.

Responsibilities:
- hold USDC treasury balances
- record donor balances
- record author stake balances
- record per-round and per-idea pledge capital
- snapshot the successful-round fee at round opening
- make losing, cancelled, and expired grant pledges refundable
- split eligible earned fees into separately earmarked V2.4 revenue and retained reserve
- move slashed bonds and defined approved Community inflows into reserve, not team revenue
- execute actual grant transfers when instructed

### 4. Grant Release Layer
Handled by `GrantManagerUpgradeable`.

Responsibilities:
- validate grant claim eligibility
- enforce grant and review deadlines
- coordinate fee finalization and pledge refund opening
- release initial tranche
- manage milestone proof submission
- manage reviewer approval/rejection flow
- release later tranches only after proof approval

### 5. Permission Layer
Handled by `RolesRegistryUpgradeable` plus `RolesAwareUpgradeable`.

Responsibilities:
- define all protocol and user roles
- grant system roles to contracts
- grant user roles via progression logic
- provide consistent access control checks across modules

### 6. Reputation Layer
Handled by `ReputationSystemUpgradeable`.

Responsibilities:
- initialize reputation for new actors
- increase or decrease reputation based on outcomes
- expose score state as a separate social-performance system

### 7. Voter Progression Layer
Handled by `VoterProgressionUpgradeable`.

Responsibilities:
- count winning votes by voter
- grant elevated user roles at thresholds
- convert successful participation into curation/review authority

## End-to-End Protocol Flow

### A. Idea Creation
1. A builder calls `createFundingProposal` in `IdeaRegistryUpgradeable`.
2. The idea includes:
   - title
   - description
   - optional external link
   - author bond amount
   - minimum net funding target
3. `IdeaRegistryUpgradeable` checks:
   - non-empty fields
   - funding pool is configured
   - amount is at least `authorMinStake`
   - token balance and allowance are sufficient
4. The author bond is moved into `FundingPoolUpgradeable` through `depositAuthorStakeFrom`.
5. If the author has no reputation entry yet, reputation is initialized.
6. The new idea is stored with `Pending` status.

### B. Round Formation
1. An admin/operator starts a round in `VotingSystemUpgradeable`.
2. The voting system checks that enough unused ideas exist:
   - `availableIdeas = totalIdeas - lastUsedIdeaId`
   - `availableIdeas >= IDEAS_PER_ROUND`
3. A contiguous batch of ideas is selected into the new round.
4. Their statuses move from `Pending` to `Voting`.
5. `lastUsedIdeaId` advances so ideas are not reused in later rounds.
6. `currentRoundId` is incremented for the next future round.

### C. Voting
1. A voter records one token-denominated pledge through `vote(roundId, ideaId, amount)`.
2. `VotingSystemUpgradeable` checks:
   - round exists
   - round is active
   - idea belongs to the round
   - wallet satisfies verified-human policy when enabled
   - amount is at least `minStake`
   - amount does not exceed the configured per-vote cap when enabled
3. Treasury accounting is updated by calling `FundingPoolUpgradeable.recordPledgeFrom`.
4. The pledge is recorded against that voter and idea. The voter cannot place a second pledge in the same round.
5. The vote is recorded in round state and reflected in idea vote totals.

### D. Round Resolution
1. After the voting window closes, the round is ended.
2. `VotingSystemUpgradeable` evaluates every round idea against its own `minimumNetFunding` after applying the fee snapshotted at round opening.
3. The highest-vote eligible idea wins. For V2.3, viability also requires at least three distinct backers. An idea that fails either condition is skipped.
4. If no idea is viable, the round has no winner.
5. Status changes occur:
   - winner: `Voting -> WonVoting`
   - losers: `Voting -> Rejected`
6. Reputation updates are triggered:
   - winning author reputation can increase
   - losing/rejected author reputation can decrease
7. Winning backers become eligible to call `claimWinningParticipation(roundId)` individually; settlement does not loop over all voters to issue progression credit.
8. `FundingPoolUpgradeable` settles the round ledger: losing pledges are claimable by their original voters; a no-winner round makes every pledge claimable; the winning gross pledge becomes net grant capital plus pending fee escrow.
9. Rejected ideas can have their author bond slashed into `protocolReserve` through the idea registry / funding pool interaction.

### E. Grant Claim
1. The winning author claims the grant through `GrantManagerUpgradeable.claimGrant(roundId)`.
2. The grant manager validates:
   - round ended
   - winner exists
   - winning idea is eligible
   - grant has not already been claimed
   - caller is the winning author
3. The winning idea's net pledge is read from the funding pool.
4. Progressive fee vesting starts; only the fee matching the initial 20% tranche enters reserve. Later fee shares vest with later payouts.
5. The initial 20% net-grant payout is released for V2.3. Legacy rounds select their stored 30% policy and finalize the whole fee at claim.
6. Idea status moves to `Funded`.
7. If no claim occurs within 14 days, anyone can expire it and restore the full gross winning pledge for refund.

### F. Milestone Release
1. The author submits milestone proof for the next stage.
2. Eligible winning pledgers evaluate V2.3 proof; the author cannot vote. Protocol reviewers retain authority only over legacy-round milestone requests.
3. Winning-backer approval after the full review window can unlock:
   - in-process payout
   - completion payout
4. Approval requires 40% winning-weight participation, exact two-thirds approval among participating weight, and three eligible approving backers. One rejected proof can be corrected after 48 hours; no-quorum receives one seven-day grace window.
5. Final status progression ends at `Completed`.
6. A terminal rejection, missed deadline or no-quorum after grace activates pro-rata refunds of the unreleased net grant plus unvested fee to the winning cohort.

## Core Modules

## `IdeaRegistryUpgradeable`

This contract is the proposal source of truth.

Primary responsibilities:
- store idea metadata
- store author address
- store creation timestamp
- store total vote amount
- store idea status
- store review comments
- store low-quality markers
- enforce author submission stake on creation
- store proposal-specific minimum net funding targets

Important integrations:
- `FundingPoolUpgradeable` for author stake locking
- `ReputationSystemUpgradeable` for author initialization and reputation-linked behavior
- `VoterProgressionUpgradeable` as a connected ecosystem service
- `RolesRegistryUpgradeable` for curator/reviewer access checks

Important notes:
- idea lifecycle is explicit and status-driven
- rejected ideas can trigger author bond slashing into reserve
- this module is not the treasury and does not hold token balances itself

## `VotingSystemUpgradeable`

This contract is the round orchestrator and vote engine.

Primary responsibilities:
- create rounds
- assign ideas into rounds
- enforce `IDEAS_PER_ROUND`
- enforce `VOTING_DURATION`
- enforce `minStake`
- record votes and round totals
- resolve the highest-vote viable idea per round
- update idea statuses at round end

Important integrations:
- `FundingPoolUpgradeable` for capital commitment
- `IdeaRegistryUpgradeable` for status transitions and idea validation
- `ReputationSystemUpgradeable` for author outcome updates
- `VoterProgressionUpgradeable` for rewarding correct voters

Important notes:
- rounds are batched from the global idea sequence using `lastUsedIdeaId`
- the voting system is the source of truth for round membership and round results
- voting weight equals pledged token amount
- `IDEAS_PER_ROUND` is constrained to `5..50` to bound create and settlement gas

## `FundingPoolUpgradeable`

This contract is the treasury/accounting engine.

Primary responsibilities:
- accept direct deposits
- track donor balances
- track locked author bonds
- track per-round / per-idea pledge capital
- maintain `totalPoolBalance`
- maintain `protocolReserve`
- track pledge ownership, refund state, and per-round fee escrow
- distribute funds when instructed by authorized modules

Important state:
- `totalPoolBalance`
- `protocolReserve`
- `donorBalances`
- `authorStakes`
- `poolByRoundAndIdea`
- `pledgeFeeBps`, fee snapshots, and pending fees
- per-voter pledge and refund state

Important flows:
- author bond enters here at idea creation
- pledge capital enters here during voting
- grant payout leaves from here during claim and milestone release
- losing pledges remain refundable rather than entering reserve
- retained finalized fees, slashed bonds and defined Community inflows enter reserve
- earmarked V2.4 earned revenue is separate from reserve and refundable liabilities
- reserve can later be allocated back to an idea by admin action if needed

Important notes:
- this is accounting-aware treasury logic, not just a generic ERC-20 vault
- author bond and round pledge capital are tracked separately
- refundable pledge liabilities and reserve are accounted for separately

## `GrantManagerUpgradeable`

This contract is the payout policy engine.

Primary responsibilities:
- validate winning-round claimability
- create payout state per funded round
- enforce claim, milestone, and review deadlines
- coordinate fee finalization and pledge-refund opening
- release staged payouts
- manage milestone proof review state
- prevent duplicate payouts
- enforce cooldown after rejected milestone proofs

Important state:
- `grantPayouts`
- `milestoneRequests`

Important notes:
- grant manager does not own round state
- it reads round outcome from the voting system
- it reads and updates idea lifecycle through the idea registry
- it coordinates treasury release through the funding pool
- `authorSharePercent` is a deprecated retained storage slot, not an active payout policy

## Supporting Modules

## `RolesRegistryUpgradeable`

Central permission authority for the global V2 subsystem, not every V3/V4 action.
Community-local Admin/Validator/Member roles and fixed sponsored-order policies
are separate. See the [authority map](AUTHORITY-MAP.md).

System roles:
- `VOTING_ROLE`
- `GRANT_ROLE`
- `DISTRIBUTOR_ROLE`
- `IREGISTRY_ROLE`
- `REPUTATION_MANAGER_ROLE`
- `AUTO_GRANT_ROLE`

User roles:
- `CURATOR_ROLE`
- `REVIEWER_ROLE`

Important architectural role:
- separates permission issuance from business logic
- allows contract replacement / upgrade with role reassignment
- ensures user roles are not manually embedded in voting or treasury modules

## `RolesAwareUpgradeable`

Shared access-control mixin used by protocol modules.

Purpose:
- normalize role checks
- avoid duplicating role-lookup logic
- keep every module wired to the same role authority

## `ReputationSystemUpgradeable`

Social-performance layer for builders and participants.

Responsibilities:
- initialize reputation for new users
- increase or decrease reputation based on protocol outcomes
- cap and expose reputation as separate state

Architectural role:
- reputation is not used as treasury storage
- reputation is not the same thing as voting weight
- it is a parallel trust signal attached to user performance

## `VoterProgressionUpgradeable`

Privilege-escalation layer for voters.

Responsibilities:
- count winning votes per address
- grant `CURATOR_ROLE` at threshold
- grant `REVIEWER_ROLE` at threshold
- expose progression status helpers

Current thresholds:
- `CURATOR_THRESHOLD = 20`
- `REVIEWER_THRESHOLD = 60`

Architectural role:
- successful voting participation turns into moderation/review authority
- user roles are earned through protocol outcomes, not arbitrary assignment alone
- progression is based on winning votes, not just raw activity

## `IdeaStatus` and `Errors`

These are protocol-wide coordination primitives.

`IdeaStatus` defines lifecycle stages:
- `Pending`
- `Voting`
- `WonVoting`
- `Funded`
- `Rejected`
- `Completed`
- `InProcess`

`Errors` defines shared revert conditions so modules fail consistently and predictably across the system.

## Access Control Model

BERT separates authority into three categories:

### 1. Admin Authority
Typically `DEFAULT_ADMIN_ROLE`.

Can:
- configure dependencies
- update parameters
- pause critical modules
- grant/revoke system roles
- perform emergency or maintenance actions

### 2. System Contract Authority
Granted to protocol modules through `RolesRegistryUpgradeable`.

Examples:
- voting system can update idea status and register outcome-linked events
- grant manager can distribute authorized treasury value
- idea registry can slash author stake to reserve
- progression layer can grant user roles through `AUTO_GRANT_ROLE`

### 3. Earned User Authority
Granted to end users through progression thresholds or explicit admin override.

Examples:
- `CURATOR_ROLE`
- `REVIEWER_ROLE`

Curator/reviewer roles govern idea-quality signals and legacy milestone review. V2.3 milestone authority instead comes from the winning pledge cohort, not an earned reviewer role.

## State and Lifecycle Model

### Idea Lifecycle
Normal path:
`Pending -> Voting -> WonVoting -> Funded -> InProcess -> Completed`

Failure path:
`Pending/Voting -> Rejected`

### Round Lifecycle
1. round created
2. ideas assigned
3. round accepts votes
4. round ends
5. winning idea selected
6. outcome propagated to idea registry, reputation, and progression systems

### Grant Lifecycle
1. round winner exists
2. author claims initial payout
3. idea enters funded execution phase
4. milestone proof submitted
5. eligible winning backers approve or reject (legacy rounds retain reviewers)
6. later tranches released
7. final completion closes the funded lifecycle

## Capital and Treasury Model

### Treasury Asset
The treasury asset is USDC.

### Capital Buckets
BERT distinguishes several economic buckets:
- direct treasury deposits from contributors
- author submission bonds
- round-level / idea-level pledge capital
- pending successful-round fee escrow
- protocol reserve
- released author grant amounts

### Why This Separation Matters
These balances are not interchangeable:
- author bond is anti-spam collateral
- pledge capital is round-specific signaling capital and a refundable voter claim when its idea does not receive a live grant
- pending fee is not reserve until it vests; V2.3 vests progressively with paid tranches, while legacy rounds finalize at claim
- reserve is protected protocol-held value
- V2.4 earned Treasury revenue is separately earmarked; it cannot be allocated as reserve
- treasury deposits are general funding capacity

### Key Accounting Properties
1. vote weight equals pledged token amount
2. each wallet records at most one pledge in a round and its selected idea is immutable for that pledge
3. idea-level balances are tracked inside a round context
4. the winner must satisfy its disclosed net funding target after the locked fee
5. reserve is tracked separately from refundable pledges and live grant capital
6. author bonds can be slashed independently of round funding
7. payout flags prevent double release

## Reputation and Progression Model

BERT has two separate social layers:

### Reputation
Used to represent user or builder performance over time.

Triggered by:
- onboarding initialization
- successful or unsuccessful round outcomes
- protocol-defined reputation adjustments

### Voter Progression
Used to turn accurate, outcome-aligned voters into higher-trust actors.

Triggered by:
- backing winning ideas
- crossing winning-vote thresholds

This separation is important:
- reputation tracks quality/performance
- progression tracks earned governance-adjacent privileges

They are related, but not the same subsystem.

## Milestone Release Model

The grant release model is intentionally staged.

### Tranches
- initial claim: `20%`
- in-process milestone: `40%`
- completion milestone: `40%` (remaining net grant after rounding)

These are V2.3 values. `isBackerMilestoneRound(roundId)` selects the stored
round policy; legacy reviewer rounds remain 30/40/30.

### Why This Exists
A winning vote should not immediately unlock 100% of capital. The milestone layer ensures:
- early execution capital is available
- later capital requires proof
- winning backers can reject insufficient V2.3 proof
- rejected proof cannot be spammed repeatedly because cooldown is enforced

### Review Safeguards
- one counted position per eligible backer; changing a V2.3 position replaces its previous weight rather than adding a second vote
- active request tracking
- rejection cooldown using `lastRejectedAt`
- payout flags to prevent re-release
- stage eligibility checks

## Cross-Contract Dependency Graph

### `IdeaRegistryUpgradeable` depends on
- `FundingPoolUpgradeable`
- `ReputationSystemUpgradeable`
- `VoterProgressionUpgradeable`
- `RolesRegistryUpgradeable`

### `VotingSystemUpgradeable` depends on
- `FundingPoolUpgradeable`
- `IdeaRegistryUpgradeable`
- `ReputationSystemUpgradeable`
- `VoterProgressionUpgradeable`
- `RolesRegistryUpgradeable`

### `FundingPoolUpgradeable` depends on
- configured USDC token address
- `IdeaRegistryUpgradeable`
- `RolesRegistryUpgradeable`

### `GrantManagerUpgradeable` depends on
- `VotingSystemUpgradeable`
- `FundingPoolUpgradeable`
- `IdeaRegistryUpgradeable`
- `RolesRegistryUpgradeable`

### `VoterProgressionUpgradeable` depends on
- `RolesRegistryUpgradeable`

### `ReputationSystemUpgradeable` depends on
- `RolesRegistryUpgradeable`

## Trust Boundaries

### Admin Trust
Admins can:
- change parameters
- replace dependencies
- grant/revoke roles
- pause modules
- affect reserve allocation behavior and future fee policy

So admin trust is still a real trust boundary.

### Contract Trust
Core modules trust each other by role assignment and configured address wiring.

This means deployment wiring is critical:
- wrong funding pool address breaks idea creation
- wrong role grants break state transitions
- wrong reputation/progression addresses break social side effects

### Reviewer / Curator Trust
Some lifecycle actions are intentionally delegated to earned user roles:
- curators can mark low-quality ideas
- reviewers can review ideas and legacy milestone proofs; V2.3 payouts are reviewed by eligible winning backers

This introduces human trust, but within bounded role-controlled surfaces.

## Upgradeability and Storage

BERT uses proxy-based upgradeability for the global V2 modules and shared V3
Factory infrastructure. This is not a universal property: individual Community
contracts, the revenue distributor and V4 order policies/escrows are immutable.

### Upgrade Model
- core modules are deployed behind upgradeable proxies
- contract logic can evolve while state remains in proxy storage
- permissions and dependency wiring allow contract replacement over time

### Storage Safety Principles
- append storage, do not reorder
- keep module storage boundaries separate
- prefer interface-based cross-contract reads over shared storage assumptions
- preserve role wiring and dependency invariants across upgrades

### Why This Matters
BERT is intentionally modular. Upgrading grant release policy should not require rewriting the voting engine. Upgrading voting should not require rewriting treasury accounting.

## Arc Fit

BERT is designed for Arc as a USDC-native execution environment.

Why Arc and Circle make sense:
- BERT’s core unit is USDC-denominated capital coordination, not speculative governance weight
- settlement is easier to reason about when the funding asset is stable
- treasury movement, staged grant release, and reserve accounting align naturally with Arc and Circle-backed stablecoin rails

In short:
BERT uses Arc as programmable funding infrastructure for real treasury coordination in USDC.

## ASCII Diagrams

### High-Level Module Diagram
```text
                        +-----------------------------+
                        |   RolesRegistryUpgradeable  |
                        |  system roles + user roles  |
                        +--------------+--------------+
                                       |
                               checked through
                                       |
                        +--------------v--------------+
                        |    RolesAwareUpgradeable    |
                        +--------------+--------------+

+----------------------+      +-----------------------+      +------------------------+
| IdeaRegistryUpg.     |<---->| VotingSystemUpg.      |----->| VoterProgressionUpg.   |
| ideas + reviews      |      | rounds + votes        |      | winning vote thresholds |
| status source        |      | viable winner         |      | curator/reviewer roles  |
+----------+-----------+      +-----------+-----------+      +------------------------+
           |                                  |
           |                                  |
           v                                  v
+----------+-----------+            +---------+--------------+
| ReputationSystemUpg. |            | FundingPoolUpg.        |
| reputation tracking  |            | pledges + reserve      |
+----------------------+            | author stake + pools   |
                                    +-----------+------------+
                                                |
                                                v
                                    +-----------+------------+
                                    | GrantManagerUpg.       |
                                    | claim + milestones     |
                                    | 20 / 40 / 40 (V2.3)    |
                                    +-----------+------------+
                                                |
                                                v
                                         Winning builder
```

### Capital Flow Diagram
```text
Builder
  |
  | createFundingProposal + author bond + minimum net target
  v
IdeaRegistryUpgradeable
  |
  | depositAuthorStakeFrom
  v
FundingPoolUpgradeable
  ^
  | recordPledgeFrom (refundable pledge)
  |
VotingSystemUpgradeable
  |
  | viable-winner resolution and round settlement
  v
GrantManagerUpgradeable
  |
  | V2.3 initial claim: 20%
  | milestone 1:   40%
  | milestone 2:   40% (remainder)
  v
Winning builder
```

### Outcome and Trust Signal Diagram
```text
Round ends
   |
   +--> winning idea author -> reputation increase
   |
   +--> rejected/losing idea author -> reputation decrease or rejection path
   |
   +--> losing pledgers -> claim their own pledge refund
   |
   +--> winning voters -> claimWinningParticipation() -> registerWinningVote()
                                |
                                +--> CURATOR_ROLE at threshold
                                +--> REVIEWER_ROLE at threshold
```

## Summary
BERT should be understood as a layered protocol, not a single grant contract.
Its architecture is made of:
- proposal state in IdeaRegistryUpgradeable
- round logic in VotingSystemUpgradeable
- treasury accounting in FundingPoolUpgradeable
- payout orchestration in GrantManagerUpgradeable
- centralized permissions in RolesRegistryUpgradeable
- social-performance state in ReputationSystemUpgradeable
- earned voter authority in VoterProgressionUpgradeable

That separation is the core architectural idea of BERT.
It is what allows the protocol to be stablecoin-native, role-aware, milestone-based, and upgradeable at the same time.

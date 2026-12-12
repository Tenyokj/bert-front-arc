# Complete BERT Ecosystem Map

**Publication update, 12 December:** V4 contracts, isolated Graph and main dApp
are now public on Arc Testnet; see [the release record](V4-ARC-TESTNET-RELEASE.md).
The detailed diagram below preserves its 5 December design snapshot: violet/local
and pending-client labels describe that historical stage, not today's deployment.
Balances and authority boundaries are unchanged by this publication.

**Source map, 5 December 2026, not a fresh live-health check.** V2.4 and V3.2.1
are the recorded public Arc Testnet releases. V4 contracts and the new historical
Membership/origin path, V4 UI and indexing are local candidates. Public rollout,
verified public provenance, client activation and native-USDC pilot remain open.
Older immutable Communities retain their original code, not the newest rules.

Solid arrows below are labelled calls, authority or asset paths, not all money
transfers. Dotted arrows denote reads, dependencies or future integration; the
edge labels distinguish them. Blue nodes are existing products/public contract
families, violet nodes are local V4 candidates, and dashed grey nodes are pending
public client/indexer activation (World ID remains planned). **A link does not
merge custody or grant permissions.**

For readable layer-by-layer diagrams, exact trust/custody boundaries and code/doc
links, open the [expanded architecture guide](ARCHITECTURE.md).

```mermaid
flowchart TB
    people["Builders, voters, Members<br/>organizers, applicants and reviewers"]
    operators["Protocol operators<br/>and upgrade authorities"]

    subgraph products["PRODUCTS AND ACCESS - offchain, not custodians"]
        landing["Website and guides<br/>product entry and testnet disclosures"]
        docs["Documentation and whitepaper<br/>versioned specifications and limitations"]
        dapp["BERT dApp<br/>V2 / V3 actions and admin UI"]
        wallet["User wallet<br/>signs and submits transactions"]
        rpc["Arc RPC and explorer<br/>contract reads, receipts and source inspection"]
        console["BERT Console<br/>read-only data, deployments and queries"]
        v4ui["LOCAL: V4 dApp and Console views<br/>briefs, applications, votes, proof and claims<br/>public activation pending"]
        backend["Verification backend<br/>Demo credentials on Arc Testnet<br/>World ID production path is separate"]
        world["World ID proof verification<br/>and durable nullifier-to-wallet binding<br/>planned mainnet policy, not Demo"]
        metadata["Offchain metadata and evidence<br/>onchain URIs / hashes are references<br/>not a guarantee of content availability"]
    end

    subgraph arc["ONCHAIN - Arc Testnet for recorded public releases; V4 shown as LOCAL"]
        asset["USDC settlement asset<br/>ERC-20 custody accounting<br/>native gas balance is a distinct read"]

        subgraph foundation["SHARED FOUNDATIONS - different authority scopes"]
            pop["PoPVerifierUpgradeable<br/>trusted signer, wallet, nonce and expiry<br/>Demo is not proof of personhood"]
            roles["RolesRegistryUpgradeable<br/>global V2 system and user roles"]
            aware["RolesAwareUpgradeable<br/>V2 role-checking mixin"]
            upgrades["V2 proxy administration<br/>and separate Factory upgrade authority<br/>not ownership of every immutable order"]
        end

        subgraph v2["V2.4 GLOBAL FUNDING - public; V2.3 and legacy round policies retained"]
            idea["IdeaRegistryUpgradeable<br/>ideas, bonds, targets, reviews and lifecycle"]
            vote["VotingSystemUpgradeable<br/>one pledge per wallet per round<br/>highest-supported viable winner"]
            pool["FundingPoolUpgradeable 2.0.0<br/>USDC custody and separate liabilities<br/>bonds / pledges / grants / reserve / revenue"]
            grant["GrantManagerUpgradeable<br/>V2.3 net grant: 20 / 40 / 40<br/>legacy reviewer rounds: 30 / 40 / 30"]
            backers["Winning-backer proof review<br/>legacy rounds retain reviewer authority"]
            refunds["Original pledge owners<br/>losing / no-winner / defined terminal refunds"]
            reputation["ReputationSystemUpgradeable<br/>outcome-linked scores, not money"]
            progression["VoterProgressionUpgradeable<br/>claimed winning participation<br/>V2 curator / reviewer roles"]
            policy24["V2.4 revenue policy<br/>48-hour notice; snapshotted per new round<br/>20% of eligible earned fee to Treasury"]
        end

        subgraph v3["V3.2.1 COMMUNITY LAYER - public, isolated instances"]
            factory["CommunityFactory<br/>shared proxy; creates and registers Communities"]
            helpers3["Treasury / Membership / Proposal / Voting / Milestone deployers<br/>construction helpers, not shared user custody"]
            hub["CommunityHub<br/>immutable configuration and module wiring<br/>local Admin / Validator authority"]
            admin3["CommunityAdminActions library<br/>protected actions and Admin quorum"]
            membership["CommunityMembershipModule<br/>verification, entry stake, roles and exit"]
            proposals["CommunityProposalModule<br/>Admin / Member proposals and validation"]
            voting3["CommunityVotingModule<br/>binary / slate USDC-backed votes"]
            winner["CommunityWinnerSnapshot<br/>sealed winning-supporter review cohort"]
            milestones3["CommunityMilestoneManager 2.0.1<br/>20 / 40 / 40; proof review<br/>Admin quorum per transfer and bounded expiry"]
            treasury3["CommunityTreasury<br/>isolated stake, vote and execution custody<br/>withdrawals and supporter refunds"]
            recipient3["Fixed execution recipient<br/>cannot review its own execution"]
        end

        subgraph snapshot["LOCAL V3 EXTENSION FOR V4 - new Communities only"]
            snapshotFactory["New matching CommunityFactory<br/>snapshot-capable helper configuration<br/>not an upgrade of the public Factory"]
            snapshotHelper["CommunityMembershipSnapshotModuleDeployer<br/>exact helper identity"]
            origin["CommunitySnapshotHubDeployer<br/>pins a Factory and helpers<br/>constructs and records the actual Hub"]
            snapshotHub["New snapshot-capable CommunityHub<br/>actual Factory activation required"]
            history["CommunityMembershipSnapshotModule<br/>complete past eligible address/count checkpoints<br/>not the V3 winning-supporter snapshot"]
        end

        subgraph v4["LOCAL V4 SPONSORED REQUESTS - contract acceptance complete, NOT publicly deployed"]
            root4["SponsoredRevenueRequestRegistry<br/>canonical fixed token / fee / router root<br/>generic SponsoredRequestRegistry is lower-level"]
            request4["SponsoredRequest<br/>organizer prefunds brief<br/>applications, deadline and executor selection"]
            sponsor4["Organizer mode<br/>sponsor chooses and accepts work<br/>explicit sponsor trust"]
            jury4["SponsoredJuryPolicy<br/>fixed Jury selects and reviews<br/>strict roster majority"]
            communityRoot["SponsoredCommunityRequestRegistry<br/>pins origin and underlying request registry"]
            community4["SponsoredCommunityRequest<br/>frozen full Member electorate<br/>strict majority, minimum 3 approvals"]
            consent4["SponsoredCommunityConsent<br/>current Admin quorum on exact terms<br/>no Community Treasury spending permission"]
            constructors4["SponsoredEscrowDeployer / SponsoredJuryDeployer<br/>pinned stateless construction helpers"]
            escrow4["SponsoredMilestoneEscrow<br/>selected gross budget; executor accepts<br/>1-8 fixed milestones, proof, one correction, expiry"]
            executor4["Executor pull credits<br/>only accepted net amounts<br/>earlier earned credits are irrevocable"]
            refund4["Original organizer refund<br/>selection savings and unapproved remainder<br/>not donated surplus"]
            router4["SponsoredFeeRouter<br/>collect earned canonical fee once<br/>then separately forward to fixed Treasury"]
            conflicts4["Independent-review exclusions<br/>organizer, applicants / executor, fee receiver<br/>and all fixed ultimate Treasury payees"]
        end

        revenue["ProtocolRevenueTreasury 1.0.0 - public V2.4 contract<br/>immutable payees and shares<br/>V4 connection shown here is LOCAL"]
        payees["Fixed Treasury beneficiaries<br/>release only their recorded entitlement<br/>not a claim on all protocol custody"]
    end

    subgraph indexed["INDEXED READ MODELS - can lag; not settlement authorities"]
        graph2["V2 subgraph v0.4.0 release record<br/>ideas, rounds, pledges, grants and V2.4 revenue"]
        graph3["V3 subgraph v3.2.1 release record<br/>three modular Factory generations<br/>old immutable rules remain distinguishable"]
        graph4["LOCAL: V4 indexer integration<br/>root-qualified requests, ballots, delivery and fees<br/>public roots and Studio deployment pending"]
    end

    people --> landing
    landing --> dapp
    landing --> docs
    landing --> console
    dapp --> wallet
    wallet -->|signed transactions| rpc
    dapp -->|credential request| backend
    world -.->|proof validation and binding| backend
    backend -.->|signed payload returned to wallet| wallet
    wallet -->|submit signed credential| pop
    dapp -.-> metadata
    rpc -->|V2 calls| idea
    rpc -->|V2 calls| vote
    rpc -->|V2 calls| grant
    rpc -->|Community calls| hub
    rpc -->|Community creation| factory
    v4ui -.->|future wallet actions| wallet
    v4ui -.->|future order actions| root4
    operators --> roles
    operators --> upgrades
    roles -.-> aware
    aware -.->|global V2 checks| idea
    aware -.->|global V2 checks| pool
    upgrades -.->|V2 proxy implementations| pool
    upgrades -.->|Factory implementation| factory
    pop -.->|configured entry gates| idea
    pop -.->|configured voting gate| vote
    pop -.->|joining gate| membership
    asset -.->|settlement asset| pool
    asset -.->|settlement asset| treasury3
    asset -.->|same asset; separate custody| escrow4
    idea -->|lock author bond| pool
    vote -->|record and settle pledges| pool
    vote -->|update idea outcome| idea
    idea --> reputation
    vote --> reputation
    vote -->|individual winning claim| progression
    progression -->|authorized role grant| roles
    backers -->|proof decisions| grant
    grant -->|authorized staged payouts| pool
    pool -->|net grant| people
    pool -->|defined pull refunds| refunds
    policy24 -.->|future-round fee split| pool
    pool -->|earned V2 entitlement; Treasury collect| revenue
    factory --> helpers3
    factory --> hub
    helpers3 -->|construct per-instance modules| membership
    hub -.->|linked protected actions| admin3
    hub --> proposals
    hub --> voting3
    hub --> milestones3
    hub --> treasury3
    membership -.->|local permissions| proposals
    proposals -->|validated proposals| voting3
    voting3 -->|seal winning cohort| winner
    winner -.->|eligible proof reviewers| milestones3
    voting3 -->|settlement instructions| treasury3
    milestones3 -->|tranche / refund instructions| treasury3
    treasury3 -->|approved execution payments| recipient3
    treasury3 -->|defined reserve inflows only| pool
    origin -.->|pinned Factory configuration| snapshotFactory
    snapshotFactory -->|actual registration and activation| snapshotHub
    origin --> snapshotHub
    snapshotHelper --> history
    snapshotHub --> history
    communityRoot -.->|authenticated origin| origin
    communityRoot --> community4
    community4 --> consent4
    consent4 -.->|current Admin quorum and nonce| snapshotHub
    history -.->|past full cohort| community4
    community4 -->|policy owns selection / review authority| request4
    communityRoot -.->|fixed underlying root| root4
    root4 --> request4
    sponsor4 -->|Organizer decisions| request4
    sponsor4 -->|Organizer-mode proof acceptance| escrow4
    request4 -->|Jury mode| jury4
    request4 --> constructors4
    constructors4 --> escrow4
    jury4 -->|approved proof decision| escrow4
    community4 -->|Member-approved proof decision| escrow4
    request4 -->|selected gross funding| escrow4
    escrow4 -->|accepted net credit| executor4
    request4 -->|selection savings| refund4
    escrow4 -->|terminal unapproved budget via request| refund4
    root4 -.->|fixed commission / reciprocal binding| router4
    conflicts4 -.->|independent Jury / Member eligibility| community4
    conflicts4 -.-> jury4
    escrow4 -->|3% accepted gross fee credit; local path| router4
    router4 -->|separate local forwarding path| revenue
    revenue -->|fixed-payee release| payees
    vote -->|events| graph2
    pool -->|events| graph2
    grant -->|events| graph2
    hub -->|versioned module events| graph3
    treasury3 -->|events| graph3
    request4 -.->|future indexing| graph4
    escrow4 -.->|future indexing| graph4
    router4 -.->|future indexing| graph4
    graph2 -.->|GraphQL| dapp
    graph3 -.->|GraphQL| dapp
    graph2 -.->|GraphQL| console
    graph3 -.->|GraphQL| console
    rpc -.->|direct read-only checks| console
    graph4 -.->|future indexed views| v4ui

    classDef existing fill:#122944,stroke:#539bd8,color:#edf6ff
    classDef candidate fill:#292040,stroke:#ad8ae6,color:#f4eeff
    classDef pending fill:#242832,stroke:#8b96ab,color:#e7ebf3,stroke-dasharray:5 5
    class people,operators,landing,docs,dapp,wallet,rpc,console,backend,metadata,asset,pop,roles,aware,upgrades,idea,vote,pool,grant,backers,refunds,reputation,progression,policy24,factory,helpers3,hub,admin3,membership,proposals,voting3,winner,milestones3,treasury3,recipient3,revenue,payees,graph2,graph3 existing
    class snapshotFactory,snapshotHelper,origin,snapshotHub,history,root4,request4,sponsor4,jury4,communityRoot,community4,consent4,constructors4,escrow4,executor4,refund4,router4,conflicts4 candidate
    class v4ui,graph4 candidate
    class world pending
```


[Back to the compact README overview](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/README.md#bert-ecosystem-overview).

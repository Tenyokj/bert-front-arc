
![LOGO](/public/bert-front-banner.png)

# BERT Frontend

The public web application for the BERT Protocol on Arc Testnet.

It presents three on-chain protocol layers:

- **BERT V2.4**: transparent Pool accounting and earned-fee revenue, retaining V2.3 ideas, conditional pledges and winning-backer-reviewed 20/40/40 grants. Legacy rounds retain their stored 30/40/30 reviewer policy.
- **BERT V3.2 Community Layer**: independent modular Community Hubs with membership, validation, Binary/Slate voting, supporter-reviewed 20/40/40 execution plans, validator rewards and quorum-protected treasury actions.
- **BERT V4 Sponsored Requests**: prefunded briefs, competing executor applications, Organizer/Jury/snapshot-Community decisions and immutable milestone escrows. Testnet-only; no built-in arbitration.

**Community Layer V3.2.1 is deployed on Arc Testnet (25 October 2026).** V2.4 revenue policy activation is recorded at block 74359134 on 27 November; this does not change V2.3 grant review. New Communities use the V3.2.1 hotfix Factory and graph v3.2.1. Historical V3.2.0 Communities retain their original Manager correction-deadline defect. Original V3.1 Communities remain accessible with their immutable earlier policy. V4 infrastructure and its isolated Graph are deployed on Arc Testnet; main-site wallet actions were approved on 12 December, subject to runtime and provenance checks. See [V4 readiness](V4-ARC-READINESS.md). See [release scope](public/docs/CURRENT-RELEASE.md).

The deployed testnet app is available at [bertdao.vercel.app](https://bertdao.vercel.app). This repository contains only public client-side configuration and ABIs. Never put private keys, World ID signing keys, deployment keys, or Redis tokens in `NEXT_PUBLIC_*` variables.

For read-only V2.4/V3.2/V4 monitoring (including retained earlier Communities) and public GraphQL exploration, use [BERT Console](https://bertdao-console.vercel.app) ([source](https://github.com/Tenyokj/bert-console-arc)). It is a separate testnet product, not a wallet or transaction interface.

## Repository Map

### V4 Client Publication

**12 December 2026:** the owner approved enabling V4 wallet actions on the main
site for Arc Testnet only. The installed manifest has `publicWritesApproved: true`;
exact runtime, canonical creation and Factory/owner checks remain mandatory.
Organizer order 1 was settled publicly. Jury/Community native-fork acceptance is
separate, not public pilot evidence. Publication/deployment status is tracked in
[current Arc readiness](V4-ARC-READINESS.md); a local commit alone is not a deployment.

The V4 integration starts at `/v4`, with directory-qualified detail routes
`/v4/requests/direct/:id` and `/v4/requests/community/:id`. Directory and details
read confirmed state. With no explicit V4 deployment configuration,
it shows an unavailable-deployment notice, not invented orders or a zero total.
`/v4/create` now also prepares Organizer/Jury briefs and can create an unfunded
draft on a runtime-pinned local chain or the approved Arc Testnet release. Direct request details
also support separate exact approval/funding and free executor applications with
ordered milestones, requiring reviewed registry AND token runtime pins. Unknown
transaction outcomes are recovered read-only from saved exact intents. Mainnet
writes are disabled. Organizer/Jury selection, application withdrawal
and executor agreement acceptance/decline use the same guarded exact-intent
controller. Milestone proof/review/correction, next-stage start, expiry, fixed-payee
withdrawals/refunds and earned-fee collection/forwarding now share that journal.
Community details now support exact current-Admin consent, separate sponsor funding
and bounded complete applicant exclusions before electorate sealing, requiring two
additional reviewed Community registry/origin runtime pins. `/v4/create/community`
creates a separate unfunded policy with exact historical cutoff and Admin-consent
expiry, never a Community Treasury withdrawal. Executors can submit a canonical
1-8-stage application and withdraw their own entry during intake, without token
approval or payment. Their slot stays used and their voting exclusion is permanent
for this order. Members can inspect six applications per page, cast one final
selection/reject-all ballot and separately execute full-electorate quorum. The
selected executor can accept the exact agreement or decline, using the same
shared recovery journal. Community proof/correction/review, full-cohort decision
execution, explicit next-stage start, expiry, executor withdrawals, human-organizer
policy refunds and earned-fee collection/forwarding now use that same journal.
Arc Testnet actions require the approved manifest and successful release checks.
See [V4 client integration](V4-CLIENT-INTEGRATION.md) for configuration, verification
limits and the remaining source-verification, pilot and frontend publication work. Existing V2/V3
routes and the wallet connector remain in place.

### Activity And Information Pages

Landing metrics are distributed before the protocol story and after the Console
section. The same read-only block-pinned reader serves Protocol Metrics: actual
Pool USDC custody, V2 ideas/created rounds, distinct ideas with an actual author
payout, actual net V2 grant releases, all configured V3 Factory generations, and
completed escrows in a configured V4 revenue directory (no double-counted Community
directory). Completion means every stage approved, not every credit withdrawn.
All aggregate scans must complete; more than 200 rounds/requests requires an indexed
total and displays unavailable, not a page count. Missing V4 configuration is not zero.
Snapshot time/block, scope and errors remain visible; no new public deployment is claimed.

How It Works now maps the ecosystem and all three lifecycles. Developer, governance,
voting, Treasury and FAQ pages distinguish V2.4/V3.2.1 from immutable V4.
Dated security reviews retain their original scope. The dApp links to Circle's official test-USDC faucet:
choose Arc Testnet. Desktop has a compact bottom island; mobile keeps it in document
flow so it cannot cover transaction controls. No wallet action is bundled with it.

### Paths

| Path | Purpose |
| --- | --- |
| `src/app` | Next.js routes, including the V2 dApp and V3 Community Layer. |
| `src/components` | Wallet, voting, Community, PoP and shared UI components. |
| `src/lib` | Contract clients, ABIs, Graph queries and chain-aware data helpers. |
| `src/abi` | V2/V3/V4 contract ABIs. |
| `subgraph` | The existing V2 Graph subgraph. |
| `subgraph-v3` | The separate V3 Graph subgraph. |
| `subgraph-v4` | The separate sponsored-requests V4 Graph subgraph. |
| `public/docs` | Generated copies of current Core documents, served as static Markdown downloads. |
| `scripts` | Explicit maintenance scripts for synchronizing public V3 ABI artifacts. |

## Local Development

Requirements: Node.js 20 or newer and npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Use a local Hardhat node for contract development, or select Arc Testnet through the environment configuration and wallet.

Useful checks:

```bash
npm run lint
npm run build
```

## Environment Configuration

Copy `.env.example` to `.env.local`. It includes public V3.2.1 release values; configure the remaining placeholders for your environment.

| Group | Required purpose |
| --- | --- |
| `NEXT_PUBLIC_*_RPC_URL` | Arc Testnet and local Hardhat RPC endpoints. |
| `NEXT_PUBLIC_*_ADDRESS` | Public deployed V2/V3 contract addresses. |
| `NEXT_PUBLIC_SUBGRAPH_URL` | V2 Graph query endpoint. |
| `NEXT_PUBLIC_V3_SUBGRAPH_URL` | V3 Graph query endpoint. Direct RPC reads remain a fallback while indexing catches up. |
| `NEXT_PUBLIC_V3_EVENT_FROM_BLOCK` | Earliest retained modular V3.1 deployment block (`66809847` on Arc); do not move past old Communities. |
| `NEXT_PUBLIC_V3_LEGACY_FACTORY_ADDRESSES` | Optional comma-separated trusted older modular Factories; original V3.1 and V3.2.0 are retained automatically on Arc. |
| `NEXT_PUBLIC_POP_BACKEND_URL` | Public URL of the BERT PoP backend. |
| `NEXT_PUBLIC_POP_DEMO_ENABLED` | Set `true` only for Arc Testnet. Enables the clearly labelled test-only Demo verification path. |
| `NEXT_PUBLIC_WORLD_*` | Public World ID client configuration. |
| `GRAPH_STUDIO_API_KEY` | Server/build-time key only. Do not prefix it with `NEXT_PUBLIC_`. |

## Verification By Environment

### Arc Testnet: current public deployment

The dApp uses **Demo verification** so every Arc Testnet wallet can access protected flows. It creates a real on-chain `PoPVerifier` record with provider ID `BERT_TESTNET_DEMO`, but it is not proof of personhood and provides no Sybil resistance. Set `NEXT_PUBLIC_POP_DEMO_ENABLED=true` only alongside a backend configured with `POP_DEMO_ENABLED=true`.

For local preview against the public backend, use its public base URL rather
than `localhost:3001` unless a backend is actually running there. The public
backend may allow only the deployed site through CORS. Loopback `next dev`
therefore relays demo requests through `/api/local-demo-proof`; this route
requires the explicit demo flag, Arc Testnet, the configured verifier and a
same-origin request. It returns 404 in production and does not sign credentials
or transactions itself. The existing backend still issues the test credential,
and the wallet must confirm the actual onchain activation.

Restart the local dev server after changing public environment values if HMR
does not pick them up. Keep a single value per variable. A Graph query URL must
point to a deployed version (the V2.4 rollout endpoint is `bert-arc-testnet/v0.4.0`);
an HTTP 200 provider message is not GraphQL data. A failed indexer falls back to
bounded direct RPC reads on the Ideas page with an explicit warning. The Graph
deploy key is not a runtime frontend setting; never commit it or expose it with
a `NEXT_PUBLIC_` prefix. Rotate any credentials shared publicly.

### Mainnet: planned production policy

Demo verification is disabled. The frontend will open World ID, the backend will validate the proof and bind its unique World nullifier to one wallet, then the wallet will finalize a signed payload through `PoPVerifierUpgradeable`. The frontend, backend, World action, Arc chain ID and deployed verifier address must match exactly.

Read the full [Testnet Guide](https://bertdao.vercel.app/testnet-information) before using the public deployment.

## Data and Contract Sources

The browser reads public contract state directly through viem/wagmi. The Graph is used for indexing and discovery, not as a source of authority:

- V2 uses the existing V2 subgraph for protocol activity.
- V3 uses its own subgraph for Community discovery, role/activity views and event history.
- Community identity binds chain, Factory and local ID. Links include the Factory address; numeric Arc bookmarks remain pinned to the original modular V3.1 Factory. Unknown Factory URLs are rejected, not trusted as transaction targets.
- If Treasury reservation reports RPC `already known`, do not send another reservation. Open **Continue an unfinished Community setup** and paste the confirmed reservation transaction hash from wallet activity. Read-only checks validate its creator, chain, Factory, successful receipt, canonical Treasury and immutable configuration hash. Original settings are decoded from calldata and loaded into the form automatically; the reserved configuration is locked for the remaining deployment steps. This resumes setup, not a wallet/key recovery or an admin bypass. Never infer success from the RPC error alone.
- All three creation steps await wallet errors and share a synchronous submission lock. Before Hub deployment/activation the client reconciles Factory state, verifies an existing Hub's creator/Treasury/config hash, and blocks sends while account nonces indicate a pending transaction. Viem can label `already known` as `NonceTooLowError`; neither message proves failure. Uncertain responses trigger read-only reconciliation, never an automatic resend or nonce increment. **Refresh on-chain setup status** rechecks confirmed state. Hub discovery checks only the last eight CREATE nonces; an older Hub address may be supplied and verified explicitly. RPC failures never count as proof that no Hub exists. Already activated Communities can be resumed as completed setups.
- Manager 2.0.1 is deployed through the new matching V3.2.1 deployers/Factory, assigning a fixed correction proof deadline and permitting expiry of abandoned correction cooldowns. Creation with the known original Factory and new Hub artifact remains blocked; old Communities remain readable with their old policy. See [deployment evidence and current env](public/docs/V3.2.1-ARC-TESTNET-RELEASE.md).
- Run `npm run test:community-routing` for routing/manifest regressions. See [the release runbook](public/docs/V3.2-QUORUM-ROLLOUT.md); generated graph output is not evidence of publication.
- Permission checks, balances, settlement availability and transaction actions are always derived from live on-chain state.

When changing V3 Solidity ABIs, synchronize the public frontend artifact deliberately:

```bash
BERT_CORE_PATH=../../bert-core npm run sync:v3-artifact
```

Then inspect the ABI diff, run lint/build, and update the V3 subgraph artifacts if relevant. Never copy private deployment files into this repository.

Synchronize the public Core-document mirror after a Core documentation change:

```bash
npm run sync:core-docs
npm run sync:core-docs -- --check
```

`BERT_CORE_PATH` may override the sibling Core checkout. The check exits non-zero
on drift; source documents remain in Core. Links outside the mirrored `docs/`
directory point back to the Core repository.

## Deployment

The application is deployed on Vercel. Configure environment variables in the Vercel project for the target environment, redeploy, then check:

1. Wallet connection on Arc Testnet.
2. V2 and V3 public contract reads.
3. V3 subgraph availability and RPC fallback.
4. PoP backend health and Demo verification with a fresh Arc Testnet wallet.
5. Before mainnet, a complete production World ID verification with a real credential.
6. `npm run lint` and `npm run build` locally before merging.

## Security and Responsible Disclosure

For disposable local browser testing, see [Browser E2E](BROWSER-E2E.md).
`npm run test:e2e` starts isolated contracts and a local dApp; it does not use Arc
Testnet, a production wallet, or external verification credentials.

Do not open public issues for vulnerabilities. Read [SECURITY.md](./SECURITY.md) and submit reports through the central [BERT Core private advisory channel](https://github.com/Tenyokj/bert-core-arc/security/advisories/new). The public [Bug Bounty page](https://bertdao.vercel.app/bug-bounty) explains the testnet scope and non-cash validator-seat reward policy.

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) for current frontend, QA, integration, security and community contribution needs. Forks and pull requests are welcome; only repository maintainers can merge or deploy changes.

## Related Repositories

- [BERT Core](https://github.com/Tenyokj/bert-core-arc): Solidity protocol and deployment tooling.
- [BERT Backend](https://github.com/Tenyokj/bert-backend-arc): Arc Testnet Demo and production World ID verification-signing service.

## Required Release Checks

The deployed transparent-treasury UI is documented in
[Treasury V2.4](TREASURY-V2.4.md). FundingPool is upgraded on Arc Testnet; the
eligible-fee policy is active since November 27, 2026, 10:03:38 UTC (block 74359134). Legacy-pool compatibility is retained. Donor ledger values are not
investor shares or a general withdrawal balance.

Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` before a PR/release. Type checking is enforced by Next; `ignoreBuildErrors` is no longer enabled. Graph AssemblyScript belongs to the separate subgraph build, not the browser TypeScript project. Runtime-decoding tests cover tuple/named RPC results without unsafe ID/weight conversion.

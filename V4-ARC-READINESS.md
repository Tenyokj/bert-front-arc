# V4 Arc Testnet: Infrastructure And Client Readiness

Status: **12 December 2026, main-site client published on Arc Testnet**.
Frontend PR63 is merged at `5cb4f63796c1010e3dee3c3e18ec69be03ff360b`;
production `dpl_6HUgcxCW2JFVu9fEdP6y1aARobhu` is Ready at
https://bertdao.vercel.app. Public Organizer and native-fork Jury/Community
acceptance remain separate scopes. See [the Core release record](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/V4-ARC-TESTNET-RELEASE.md).
This is not mainnet approval.

## Completed Public Infrastructure

- Core rollout verification confirmed all 14 creation receipts, deployed runtime
  hashes, reciprocal bindings and new Factory ownership at block **76815803**.
- The client contains that exact exported manifest. The owner separately approved
  `publicWritesApproved: true` on 12 December for the main Arc Testnet site.
  Environment addresses alone cannot authorize signatures. Runtime/creation/
  Factory/ProxyAdmin-owner checks remain unchanged; mainnet is rejected.
- The isolated V4 Graph is deployed and responds without indexing errors.
- Console [PR #8](https://github.com/Tenyokj/bert-console-arc/pull/8) is merged.
  Frontend [PR #63](https://github.com/Tenyokj/bert-front-arc/pull/63) is merged and deployed.
- Old Factories, existing Communities and the FundingPool allowlist are unchanged
  by this client work. No wallet or private key is used by the readiness check.

## Read Configuration

These are public addresses, not secrets or signing authorization. Apply only to
the approved Arc Testnet main site or preview; do not copy them into local chain 31337 setup.
Existing V2/V3 configuration and the wallet connector remain unchanged.

```dotenv
NEXT_PUBLIC_V4_CHAIN_ID=5042002
NEXT_PUBLIC_V4_REVENUE_REGISTRY_ADDRESS=0xB8Fe319064978bf88C008AeAEEE28d00D7271102
NEXT_PUBLIC_V4_COMMUNITY_REGISTRY_ADDRESS=0x745D4f2Bda8eC4d4348b5d9b7278088Ff98D9c9B
NEXT_PUBLIC_V4_TOKEN_ADDRESS=0x3600000000000000000000000000000000000000
NEXT_PUBLIC_V4_TREASURY_ADDRESS=0xeCF9D2fD1914D1aFa124498931fdAA976D4e143b
```

The new snapshot Factory is `0x5bc6651CBa454EC5511e7b6ba16c55e562b37E20`.
Do **not** substitute it for the old `NEXT_PUBLIC_V3_FACTORY_ADDRESS`.
Local runtime env pins are not needed to authorize Arc: the reviewed compiled
manifest supplies the pins, with its separately approved signing flag set to true.

Graph endpoint:
`https://api.studio.thegraph.com/query/1742046/bert-v-4-arc-testnet/v4.0.0`.
Deployment: `QmVikXzBPzhpNrXLXNS2eb23EPBaftMv7UGWVF34uVVumi`.
The dApp directory reads RPC directly; this Graph endpoint is independently used
by Console/index consumers. It does not replace either existing subgraph.

## Repeatable Read-Only Check

```bash
node scripts/v4-arc-readiness.mjs
node --test scripts/v4-installed-release.test.mjs scripts/v4-release.test.mjs
```

The command runs the actual checked-in client release guard, not a fixture or
an RPC-learned replacement manifest. It verifies all 14 deployed runtimes and
birth blocks, USDC/Treasury/ProxyAdmin runtimes, Factory implementation/admin/owner,
both directory bindings, fee beneficiaries and 3% commission. It checks the Graph
root, indexing errors, canonical indexed block and maximum 128-block lag.
The source inventory independently queries the explorer; unavailable publication
status is not treated as verified source. A successful read check does not imply
that the separate source-verification or delivery-pilot gate is complete.

First run, 11 December at 19:03:53 UTC:

- Runtime guard block **76816074**; both RPC directories returned zero requests
  without read errors (blocks 76816089 and 76816098).
- Graph root `5042002:0xb8fe319064978bf88c008aeaeee28d00d7271102`, block
  **76816101**, expected deployment CID, no indexing errors.
- Graph coverage is `OBSERVED_EVENTS_ONLY`. Zero requests here is not evidence
  that request creation, milestone approval or payments have been publicly tested.
- After standard-JSON verification, a second complete live run authenticated
  runtime block **76818190** and canonical Graph block **76818213**. Explorer
  source is published for **16/16** inspected contracts: **13 full matches** and
  **three partial matches** (CommunitySnapshotHubDeployer, ProxyAdmin and
  ProtocolRevenueTreasury). The origin's published library binding is the actual
  CommunityAdminActions address. Partial compiler/source matches are not full
  metadata reproduction; exact runtime/provenance checks are independently
  enforced by the client guard. No Solidity source or deployment was changed.
- Client regression: **323 passing tests**, no failures; TypeScript and the
  production build passed. Existing Node deprecation/experimental warnings remain.

## Remaining Acceptance

1. Source publication is complete. A fresh read-only check on 12 December at
   runtime block 76934758 found 14 full and two partial matches (ProxyAdmin and
   ProtocolRevenueTreasury); byte-for-byte metadata reproduction for those is not claimed.
   Do not change contracts or redeploy merely to obtain a verification badge.
2. The owner approved a **separate Preview only** for the public pilot. Production
   signing/configuration and V2/V3 must remain unchanged, and the owner manually
   confirms test-wallet transactions. That approval is not permission for an
   agent to broadcast. The owner subsequently approved main-site Arc Testnet
   actions on 12 December; this is a separate explicit decision, not an automatic
   extension of the earlier Preview permission. No agent send is authorized.
3. **Accepted within separate scopes:** public Organizer order 1 is complete:
   1 test USDC = 0.776 executor + 0.024 Treasury + 0.20 organizer refund, with zero
   residual order custody/credits and matching Graph/Console results. Automated
   Jury and new snapshot-Community native-fork runs passed 127 local transactions,
   including corrections, settlement and two no-quorum refunds. The owner chose
   these automated checks instead of additional manual public pilots. They are
   not public Jury/Community or MetaMask/browser acceptance. Core evidence:
   `docs/V4-ARC-ACCEPTANCE.md` and its linked public/fork JSON reports.
4. Main-site publication is complete. 324 frontend tests, production build and
   TypeScript, targeted lint and landing browser checks at 1440/390/320 px passed.
   A public guest smoke checked the interactive V4 tab, configured /v4 and the
   unchanged wallet connector, not another wallet/payment pilot. Documentation
   and GitHub release are recorded separately. Do not relabel fork runs as public
   receipts. No new manual wallet pilot is required by this plan.

There is no built-in arbitration. An accepted milestone charges 3% of its gross
budget; all earned V4 fees go to the fixed Treasury, separately from the V2.4
20%-of-eligible-fee policy. Existing Treasury payees cannot be replaced by this UI.
The restricted dependency exception remains testnet-only, not a safety guarantee.

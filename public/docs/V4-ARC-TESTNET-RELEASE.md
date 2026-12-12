# BERT V4 - Sponsored Requests On Arc Testnet

Release scope: **v4.0.0, Arc Testnet only, 12 December 2026**.
Contracts, the isolated V4 indexer and the main dApp are published. The GitHub
tag/release and documentation-site deployment are publication artifacts: check
their linked records, not this page alone, for completion. Mainnet is unsupported.

## What V4 Adds

- Organizers publish a brief, gross budget, deadlines and decision policy, then
  prefund the request with test USDC. Creating a draft is not funding it.
- Executors apply with a readable approach, agreement and ordered 1-8-stage
  milestone schedule. Applying needs gas, not a token approval or application fee.
- The Organizer, a fixed Jury or eligible snapshot Community Members choose the
  applicant. Selection funds an isolated immutable escrow, not the executor wallet.
- The selected executor accepts the exact agreement. That starts the first
  delivery deadline; later stages require an explicit start after prior acceptance.
- Proof, one correction, review/grace windows and terminal expiry are explicit.
  Silence never approves work. Accepted stages create irrevocable credits;
  withdrawal, sponsor refunds and fee forwarding are separate fixed-payee actions.

Jury decisions need a strict majority of the fixed full roster. Community decisions
need a strict majority of the full eligible snapshot electorate and at least three
approving addresses. Sponsor, fee beneficiaries and all applicants remain excluded
for the order, including withdrawn/losing applicants. Current Admin quorum must
consent to the exact Community-backed terms. This grants no Community Treasury access.

## Public Deployment

Network: chain **5042002**. Settlement token: ERC-20 USDC, six decimals.
The complete 14-component creation transactions, birth blocks and runtime hashes
are in [the public manifest](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/deployments/arc-testnet-v4.json).

| Component | Address |
| --- | --- |
| SponsoredRevenueRequestRegistry | `0xB8Fe319064978bf88C008AeAEEE28d00D7271102` |
| SponsoredCommunityRequestRegistry | `0x745D4f2Bda8eC4d4348b5d9b7278088Ff98D9c9B` |
| SponsoredFeeRouter | `0x89091ca33e5518dBC894a9A6AA87c6753379Fa32` |
| New snapshot-capable Factory | `0x5bc6651CBa454EC5511e7b6ba16c55e562b37E20` |
| Authenticated Community origin | `0x255c354D8231AaF1E5213F05F71D901160E24209` |
| Existing ProtocolRevenueTreasury | `0xeCF9D2fD1914D1aFa124498931fdAA976D4e143b` |
| USDC | `0x3600000000000000000000000000000000000000` |

Individual V4 requests/escrows/policies are immutable. The new Factory has its own
ProxyAdmin; this is not upgrade authority over existing orders. Existing V2/V3
contracts, Factory settings and FundingPool allowlists were not changed by V4.
The new Factory is not silently allowed to use the global reserve. Historical
membership cannot be retrofitted into old immutable Communities.

## Clients And Indexer

- [Main dApp](https://bertdao.vercel.app/v4): frontend
  [PR63](https://github.com/Tenyokj/bert-front-arc/pull/63), merge
  `5cb4f63796c1010e3dee3c3e18ec69be03ff360b`, production
  `dpl_6HUgcxCW2JFVu9fEdP6y1aARobhu`, Ready on 12 December.
- [Console](https://bertdao-console.vercel.app/requests): read-only V4 directory,
  events, observed counters and RPC reconciliation; Console PR8 is merged.
- [Graph Studio](https://thegraph.com/studio/subgraph/bert-v-4-arc-testnet/):
  endpoint `https://api.studio.thegraph.com/query/1742046/bert-v-4-arc-testnet/v4.0.0`,
  CID `QmVikXzBPzhpNrXLXNS2eb23EPBaftMv7UGWVF34uVVumi`.
- [Public docs](https://bertdao-docs.vercel.app/#v4-overview) and
  [exact contract catalogue](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/contracts/BERT/docs_contracts/README.md).

The owner explicitly approved main-site signing on 12 December for this reviewed
Arc deployment only. Addresses in env do not bypass runtime, canonical creation,
Factory/ProxyAdmin-owner or wallet-chain checks. No agent public transaction is
authorized by publication. The existing wallet connector and V2/V3 settings remain.

The Graph records observed events, not universal cross-deployment totals. An
approved stage is not a withdrawn credit. RPC/receipt verification and readable
offchain documents remain separate from indexed commitment hashes.

## Commission And Custody

The V4 testnet commission is **3% (300 bps) of accepted milestone gross**,
withheld rather than added on top. All earned V4 commission goes to the existing
fixed Treasury. Applications/refunds have no protocol fee. A 100-USDC accepted
gross stage creates 97 executor credit and 3 fee credit, subject to raw-unit
rounding. Unaccepted budget follows the fixed sponsor refund path.

This does not change V2.4's **20% share of eligible earned round fees**. It is not
20% of deposits or custody, and V4 does not reapply that 20% split. The Treasury's
sole immutable payee is `0xA4B0a01dB1d68D4CDB007F78bAB63Cb4ebd814bF`,
with 100% of Treasury receipts. No investor shares, deposit yield or APY exist.

## Acceptance And Security Scope

See [acceptance details](V4-ARC-ACCEPTANCE.md) and portable reports:

| Environment | Result |
| --- | --- |
| Public Organizer request 1 | Fully settled: 1 test USDC = 0.776 executor + 0.024 Treasury + 0.20 refund; zero residual order custody/credits |
| Public Graph/Console | Organizer totals and canonical RPC state reconciled |
| Disposable native Arc fork | 127 successful local transactions, 39 checks: Jury/Community corrections, payouts, fees, savings and no-quorum full refunds |
| Main client | 324 tests; production build/TypeScript and targeted lint passed; landing tabs/keyboard/overflow at 1440/390/320 px |
| Main-site guest browser | Interactive V4 tab, configured V4 directory and existing wallet connector; no new signature/payment pilot |

The 10 December ordinary/coverage suites each passed 459 tests (92.19% lines,
89.65% statements). Those are dated runs, not newly executed contract tests for
this documentation release. Public Jury/Community pilots were **not performed**;
the owner accepted automated native-fork coverage instead of further manual pilots.

The dated Slither run reports 33 High, 23 Medium, 100 Low and 113 Informational.
All 33 High matched the reviewed gate; warnings are not universally declared
false positives. No detector suppression or independent audit is claimed.
See [High review](SLITHER-HIGH-REVIEW-2026-12-02.md) and the
[restricted dependency decision](V4-DEPENDENCY-DECISIONS-2026-12-10.md).
Source publication inventory on 12 December: 14 full and two partial matches
(ProxyAdmin and ProtocolRevenueTreasury). Runtime/provenance checks are separate
from exact compiler-metadata reproduction and from an audit.

## Explicit Limits

No built-in arbitration, guaranteed fair subjective acceptance, universal Sybil
resistance or mainnet readiness. Demo verification is not proof of personhood.
Address exclusions cannot detect related wallets. Immutable orders have no global
emergency pause; a Community pause does not freeze V4 wall-clock deadlines.
Unaccepted work can remain unpaid on rejection/expiry, while earlier accepted
credits remain withdrawable. Read and keep the exact brief, agreement and proof
before signing; a hash cannot retrieve missing text.

All assets here are test assets with no monetary value. A separate mainnet design,
security and operational decision is required before real funds can be supported.

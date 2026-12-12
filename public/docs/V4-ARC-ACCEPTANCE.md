# V4 Arc Acceptance - 12 December 2026

Status: **public Organizer pilot complete; native-fork Jury/Community accepted**.
Main frontend publication is complete (PR63, production Ready); the release record
is [here](V4-ARC-TESTNET-RELEASE.md). This is
an Arc Testnet acceptance scope, not mainnet approval or an independent audit.

## Evidence By Execution Environment

| Environment | Result | Evidence |
| --- | --- | --- |
| Public Arc, chain 5042002 | Organizer request 1 completed and fully settled; canonical receipts, actual token transfers and zero residual credits/custody checked | [Public pilot](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-organizer-public-2026-12-12.json) |
| Public Graph and Console | Matching Organizer totals; index has no indexing errors; Console reports verified RPC reconciliation | Same public pilot report |
| Disposable native Arc fork, chain 31337 | Jury and snapshot Community: complete delivery after correction, separate withdrawals, earned fees and sponsor savings; two further no-quorum contests fully refunded | [Fork report](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-arc-fork-2026-12-12.json) |
| Browser, local MockUSDC | Previously recorded Organizer/Jury/Community UI, recovery, Graph replay and Console tests | [Dated client QA](V4-CLIENT-QA.md), [10 December acceptance](V4-FINAL-CANDIDATE.md) |

These are different test layers. A local fork transaction is not a public Arc
receipt. The fork runner does not exercise MetaMask, the UI, the public Graph or
the public verification service. Its addresses and request IDs must not be used
as public deployment records.

## Public Organizer Settlement

Request `0x790b03c6aE0b35045F5349CF2933D87DE1FfDA45` and escrow
`0xc3FeFf3a0620E5409eFeD47073cdb1930500c1B3` settled:

- Funded: **1 test USDC**; accepted gross: **0.80**.
- Executor received **0.776** across two actual transfers, 0.291 and 0.485.
- **0.024** earned fee was collected and forwarded to the fixed RevenueTreasury.
- **0.20** savings was returned to the original organizer.
- Delivery is `Completed`; Request/Escrow/Router custody and remaining order
  credits/refund entitlement were zero at the recorded block.

Withdrawals were relayed to the fixed beneficiaries, not necessarily signed by
them. The request's custody state remains `Awarded`; terminal delivery is tracked
by its escrow. `Completed` alone does not prove that credits were withdrawn, so
the report separately checks transfers and zero credits.

## Automated Jury And Community Acceptance

The runner executed **127 successful local transactions** and recorded **39
asserted checks** against the deployed infrastructure copied from canonical
Arc block **76925409**, hash
`0x01fd0a478c3d3bbaee91cebe0c4c2be571dd4692c16f9238133d5b830b2e9fc0`.
No V4 implementation, bytecode, settlement token or router was replaced.

- All 14 infrastructure runtime pins plus USDC and Treasury matched the installed
  release manifest. Settlement used actual Arc native-USDC execution, not MockUSDC.
- Jury selection and proof review require two of the three fixed jurors. A single
  ballot cannot select or review. The sponsor cannot bypass the policy.
- A new Community was reserved, constructed through the pinned origin and
  activated through the existing snapshot Factory. Its historical cohort had
  11 eligible Members before conflict exclusions.
- Sponsor, fixed Treasury beneficiary, chosen applicant and withdrawn applicant
  were excluded. The resulting electorate was seven, requiring four votes; three
  votes could not select. A Member joining after the cutoff could not vote.
- Applicant processing used complete bounded batches. Selection before completion
  was rejected. Correction uses a fresh proof ID; stale review execution failed.
- Each completed order conserved **1 = 0.776 executor + 0.024 Treasury + 0.20
  refund**, in test USDC. All its request/policy/escrow custody and credits settled.
- Both no-quorum selection scenarios paid no executor or fee and returned the
  full budget. No silence-to-approval fallback was added.
- Original FundingPool custody stayed **1140 test USDC**. The published V3.2.1
  Factory's code and Community count, plus old/new Factory Pool-approval flags,
  remained unchanged. New Community membership stakes stayed separate at 120 raw
  token units (12 joins of 10 raw units), not routed to V4 or Treasury.

Test-only changes: disposable local account balances, locally impersonated verifier
administrator to install a disposable EIP-712 signer, local attestations and local
time jumps. The verifier signer was restored before exit. These credentials do
not establish real personhood, Sybil resistance or independent human jurors.
Only the owned local node was stopped. No public transaction was sent by the agent.

## Reproduce

Use the official `circlefin/arc-foundry` **v0.8.0-4** macOS arm64 archive, SHA-256
`a99228f3403b3547e35c518387f9ad020e4293ac5e8ef4da7899a5495cf2e3e9`,
Anvil commit `3e95efaeaaaca64d6ac9c1ee988968683dbd0d22`.
Do not substitute upstream Ethereum Anvil for native Arc acceptance.

From Core, with normal compiled artifacts and the reviewed frontend manifest:

```bash
node --test scripts/local/lib/v4-fork-checks.test.mjs
ARC_ANVIL_BIN=/absolute/path/to/verified/anvil \
V4_MANIFEST_SOURCE=../bert-landing-preview/src/lib/v4-release-manifest.ts \
V4_FORK_REPORT=/private/tmp/bert-v4-arc-fork-new-run.json \
node scripts/local/accept-v4-arc-fork.mjs
```

The runner owns port 19550, refuses an occupied port, fixes the loopback RPC and
chain 31337, validates Arc execution and the canonical fork header, and never
loads dotenv/private keys. The manifest's reviewed fingerprint is pinned; the
public-write flag is not modified or used to authorize the fork. Failed runs are
saved as failed, not relabelled; an existing report is never overwritten.
Four helper tests reject wrong/public RPCs, chain IDs, execution modes, fork
sources/headers, missing/misdirected transfers and native mirror double counting.

## Remaining Publication Work

The owner chose automated local acceptance instead of further manual public Jury
and Community pilots. Those public pilots remain **not performed**, not passed.
Do not block publication on new manual wallet work or silently claim equivalent
public coverage. A future public automated run needs its own send authorization.

The owner separately approved main-site signing on 12 December, restricted to
the reviewed Arc Testnet deployment. Frontend PR63 is merged; deployment
`dpl_6HUgcxCW2JFVu9fEdP6y1aARobhu` is Ready at https://bertdao.vercel.app.
324 frontend regression tests, production build/TypeScript and targeted lint
passed. Landing browser checks at 1440/390/320 px covered all three tabs,
keyboard navigation and horizontal overflow. A public guest smoke checked the
interactive V4 tab, configured /v4 and unchanged wallet connector, not another
wallet/payment pilot. Documentation and GitHub publication are recorded in the
release record; local implementation is not substituted for deployed evidence.
Existing dependency exceptions remain restricted to Arc Testnet. No arbitration,
guaranteed subjective fairness, mainnet readiness or absence of all bugs is claimed.

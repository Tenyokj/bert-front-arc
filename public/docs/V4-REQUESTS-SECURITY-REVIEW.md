# V4 structure and funded selection - local review

Date: 2 December 2026. Branch `feat/v4-sponsored-requests`, baseline `171a946`.
Current scope: structured V4 delivery contracts, prefunded requests, application
selection and Organizer/Jury delivery handoff. Not deployed or independently audited.
The earlier kernel/Jury review documents retain their historical source hashes.

This report captures the selection stage before the subsequent Membership
snapshot foundation. Its "V3 source unchanged" statement below describes that
earlier stage only. See [the later snapshot scope](V4-COMMUNITY-SNAPSHOT.md).
The later snapshot review also records the subsequent constructor-readability
pass and fresh source hashes; this report's kernel hashes/sizes are historical.

## Structural pass

- Main contracts live in `requests/`, `escrow/` and `policies/`; constructor-only
  deployers live beside their corresponding modules.
- All events/public surfaces are in `interfaces/`, ABI records in `libraries/`,
  errors and enums in `utils/`. No empty extension folders or invented abstractions.
- Constants/configuration/state/actions/views/helpers have named zones. Mutating
  guards, state transitions and transfers are separated into readable blocks.
- Kernel/Jury function, event and error ABI fingerprints match the pre-refactor
  snapshots. Numeric enum order and encoded constructor fields are preserved.
  File/metadata hashes naturally change: this is not byte-for-byte identical source.
- Full NatSpec for every parameter, return and event remains a final completion
  gate. This pass establishes organization, not a claim that documentation is final.

## New trust and custody boundaries

Registry constructor pins the exact stateless helper runtime bytecode. There is
no owner, helper replacement, arbitrary call, proxy or shared treasury. Registry
creation records the actual caller as organizer. Direct request deployments with
untrusted helpers are outside this registry-certified flow; clients must verify
the deployed registry and recorded request relationship, not trust names/getters.
No registry address has been declared official or deployed by this step.

Each request opens only after exact full-budget funding. Applications cost no
tokens and contain fixed approach/agreement hashes and a bounded schedule. One
slot per address is not Sybil resistance. Selection is time-separated from intake;
withdrawal ends at intake close. There is no loop over all applications or hidden
organizer shortlist. Human review capacity and spam remain operating risks.

Organizer selects directly; Jury requires an irrevocable strict majority for the
same candidate or reject-all. Silence and unexecuted majorities never approve;
they close at the fixed timeout. Community is rejected, not simulated.
The selected price is funded into a newly created child atomically. The same
organizer or same fixed Jury roster/threshold then controls milestone decisions.
The executor must still accept. No automatic advance, fee on applications or
reselections that could spend the budget twice.

**Child sponsor is the request wrapper; economic organizer is its fixed payee.**
The cheaper-price remainder and later unapproved delivery refund can leave only
for that organizer. `collectDeliveryRefund` recognizes terminal
`budget - approvedGross` once, even if an outsider already relayed the child
withdrawal to the wrapper. Donations do not enlarge this entitlement. Earned
contractor/fee credits stay in the child, never mixed with the organizer's refund.

All request mutations share ReentrancyGuard. Refund collection updates its ledger
before the external call and validates coverage afterward; failure rolls it all
back. Award gives only the exact allowance to its constructor-created child and
clears allowance after funding. Exact sender/receiver deltas reject taxed assets.
Blocked organizer payouts do not stop unrelated earned child claims. Shortfall
blocks award/refund payout without deleting liabilities; it is not redistributed.

The registry is immutable and permissionless, with no global pause. Removing UI
links cannot stop calls to existing contracts. There is no arbitration, refund
override, recovery from lost keys or guarantee of subjective decision fairness.

## Verification

- Clean compile: **90 Solidity files**, solc 0.8.28, optimizer 200, Prague.
- Full Core Mocha regression suite: **344 passing**, including **75 V4** cases
  (30 kernel, 17 Jury, 26 request/selection, 2 ABI/interface regressions).
- Both Organizer and Jury contract flows cover prefunding, competition, selection,
  explicit acceptance, correction and all three milestone payments.
- Negative cases cover invalid/conflicted applications, same-address duplicates,
  late actions, split/no quorum, reject-all, cheaper-price refunds, acceptance
  timeout/decline, partial delivery expiry, prior refund relay, donations, custody
  loss, taxed/surcharged rollback, blacklisting and callback reentry at funding,
  award, collection and refund withdrawal.
- Scoped TypeScript check passes for all four V4 test files. ABI preservation and
  interface event parity are persistent tests, not temporary manual comparisons.
- Runtime/initcode bounds checked locally: Request 11,477/14,469 bytes; Registry
  15,864/45,723 (plus 64 bytes constructor args). Helpers: 11,945/11,973 and
  17,551/17,579. No unlimited-contract-size configuration was enabled.
- Existing V2/V3 source, config, deployments and package/lock files unchanged.
  No browser/Graph/fork/public acceptance, new npm audit or independent audit here.

```sh
npx hardhat test mocha test/V4/*.fully.ts
npx hardhat test mocha
```

## Slither triage

Slither 0.11.6: **112 contracts / 102 detectors**, analysis `success: true`.
Exit 255 reports findings, not a crash. Whole repository: **237** results
(24 High, 20 Medium, 86 Low, 107 Informational); not 237 newly introduced defects.

| V4 source | Raw results | Local assessment |
| --- | --- | --- |
| Request | 8 High reentrancy-balance | Before/after exact-balance checks around guarded funding, award and refund; callback tests assert guard selector |
| Request | 6 Low timestamp | Fixed-window rules and propagated taint from child state/deadlines into guards/refund calculations; no randomized or adjustable clock |
| Registry | 1 Informational too-many-digits | Embedded constructor-helper runtime literals used for exact codehash pinning, not an unexplained economic number |
| Delivery kernel | 4 High reentrancy-balance, 7 Low timestamp | Same guarded validation/deadline patterns as historical kernel review |
| Jury | 1 Low timestamp | Final review deadline check |
| Constructor helpers | 0 scoped results | Not proof of absence of bugs |

Initial-run local-variable clarity warnings were removed through explicit
initialization; refund collection was also changed to effects-before-interactions.
No detector is disabled to conceal remaining results. The guarded-balance triage
is a scoped assessment, not an independent conclusion of safety.

[Machine-readable evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-requests-review-2026-12-02.json)
records every current V4 source hash, counts and full report checksum.
Full report: `/tmp/bert-v4-requests-slither-final-2026-12-02.json`.
SHA256: `2be228dd1c1d7a30593f7a93cd7801bc0f70ef6130ddfe038521b0b3fa7e5bc1`.

## Remaining gates

Community electorate/snapshot and final conflict/quorum rules; public economics
and explicit V4 revenue provenance; full NatSpec pass; UI/Graph/Console and browser
acceptance; broader review; approved public deployment identity and rollout.
Neither mainnet readiness nor automatic future arbitration is promised.

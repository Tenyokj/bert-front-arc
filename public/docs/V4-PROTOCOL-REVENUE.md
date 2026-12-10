# V4 Commission and Revenue Routing

**3 December 2026: locally implemented and tested; not publicly deployed.**
The owner approved these Arc Testnet economics in the development conversation.
This is not approval for mainnet economics or sending public transactions.

## Approved economics

| Item | Arc Testnet decision |
| --- | --- |
| Commission | 300 bps (3%) of irrevocably approved milestone gross |
| Payment basis | Withheld from the funded price, never added on top |
| Example | 100 USDC approved gross = 97 executor credit + 3 fee credit |
| Applications / refunds | No fee or application bond |
| V4 fee destination | 100% to the existing ProtocolRevenueTreasury |
| Treasury | `0xeCF9D2fD1914D1aFa124498931fdAA976D4e143b` |
| Expected Treasury beneficiary | `0xA4B0a01dB1d68D4CDB007F78bAB63Cb4ebd814bF`, 100% |

The V2.4 rule assigning **20% of its eligible fee** to Treasury does not apply to
V4. V2 accounting, reserves, bonds, deposits and accrued V2 entitlements are not
changed or used to fund V4. No equity, investor shares, interest or APY is created.

The offline [candidate configuration](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/release-config/arc-testnet-v4.candidate.json)
records approved terms. Null registry/router/origin fields are deliberately not
deployment evidence. The public Treasury address is an approved target, not a
fresh onchain identity/payee/code verification performed by these local tests.

## Contracts and trust roots

`SponsoredRevenueRequestRegistry` extends the generic registry and fixes token,
rate and `SponsoredFeeRouter` for every child it creates. Mismatching supplied
terms revert; the registry never silently replaces what an organizer submitted.
It has no owner, proxy or fee setter. Changing policy requires another reviewed
deployment; existing orders retain their fixed terms.

Organizer and Jury orders use this registry directly. A separately deployed
`SponsoredCommunityRequestRegistry` pins it as its underlying request registry.
Community selection/review remains with the frozen Member policy. A Community
wrapper does not acquire Treasury spending authority. Its underlying request is
Organizer-mode with the policy contract as authority, not the human organizer.

The original generic registry and direct escrows remain low-level primitives,
not evidence of an enforced BERT fee policy. Permissionless forks are possible;
this fee is enforced by the canonical deployment path, not across every contract
anyone can deploy. Clients must identify the exact reviewed deployment roots.
Matching getters alone do not authenticate an arbitrary counterfeit registry.

## Owner-approved beneficiary conflicts (3 December)

Every positive-share ultimate Treasury payee is excluded from independent Jury and
Community review, including a one-bps payee. Executor self-review was already barred;
this additionally closes the indirect economic conflict hidden behind a router address.

The router captures the entire Treasury roster once at construction: 1-16 unique,
nonzero payees, positive shares summing to 10000 bps. Missing/malformed getters fail
closed. `beneficiaryHash` commits ordered payees and shares; the router policy hash
includes it. No setter or refresh can later rewrite that snapshot. Getter checks
alone do not authenticate an arbitrary counterfeit or upgradeable Treasury: public
rollout must verify the exact reviewed immutable Treasury and its full configuration.

The revenue registry rejects a Jury containing any captured payee, rather than
silently shrinking it or lowering its threshold. That same Jury governs both
contest selection and milestone review. Its `reviewConflictCount/At` views expose
the complete fixed roster to the Community policy. The generic low-level registry
exposes an empty roster and is not certified as the canonical revenue path.

Community excludes those payees from ballots AND the historical denominator, once
per eligible address even if also organizer/applicant. Non-members do not subtract
from the population. `reviewConflictHash` is part of the exact policy hash approved
by Admin quorum. Fewer than three independent Members at creation rejects the
request; later applicant exclusions cannot reduce the minimum three or auto-pay.

A beneficiary may still sponsor a request, apply as executor, or give Admin consent;
they may not use that position to become its independent Jury/Member reviewer.
Organizer mode intentionally retains organizer acceptance, not independent review.
These are address-level conflicts: related wallets, nominees and beneficial owners
behind another contract are not automatically discovered. No arbitration is added.

## Payment lifecycle

```text
Sponsor prefunds isolated request
  -> selected delivery escrow receives the agreed gross price
  -> approved milestone creates irreversible executor + fee pull credits
  -> executor withdraws directly, independently of fee collection
  -> router.collect(underlyingRequestId) recognizes only that escrow's earned fee
  -> router.forward(amount) transfers collected fee to the fixed Treasury
  -> Treasury.release(fixedPayee) pays the immutable beneficiary
```

Collection and forwarding are **separate permissionless transactions**, not calls
inside milestone approval. Anyone may relay; nobody can select another payee.
Treasury `collect()` remains its V2 FundingPool path; V4 uses ordinary exact USDC
transfers into Treasury, followed by its existing `release()` API. Do not call
Treasury `collect()` expecting it to collect V4 fees.

For Community orders, resolve the underlying ID from the revenue registry's
`RequestCreated` event and match its request address to `policy.request()`.
Do not assume the Community directory ID equals the underlying registry ID.
The fee event records request ID, request, escrow and collected amount. Forwarding
has a separate event; Treasury receipts/releases aggregate V2/V4/donations.
That aggregate is not a V4-specific revenue total. V4 indexer/UI integration is
still a later stage, not included in this contract implementation.

## Accounting and failure behavior

- `earnedFee = floor(approvedGross * feeBps / 10000)` is cumulative. Each approval
  credits only its increment; splitting stages cannot erase the total commission.
- Values use token base units. For extremely small stages, a rounding increment
  can equal the entire stage gross, leaving zero net for that particular stage.
  Example: gross base units `[1, 32, 1, 66]` accrue fee increments `[0, 0, 1, 2]`.
  Total executor payment is still 97 of 100; this is not 100 USDC per base unit.
- Application, proof submission, deposit and unapproved/refunded funds do not earn
  a fee. Later termination cannot revoke earlier accepted executor/fee credits.
- Router recognizes cumulative earned entitlement per canonical escrow, not its
  own live balance. Third parties may already have relayed `escrow.withdraw(router)`;
  this does not create double collection or prevent later collection increments.
- `pendingRevenue = totalCollected - totalForwarded`. Forwarding cannot exceed it.
  Direct router donations and receipts from foreign registries stay surplus and
  create no new fee entitlement or sweep allowance. Fungible tokens can back
  existing liabilities; surplus is not a separately segregated token inventory.
- All mutating router entrypoints are guarded. Accounting effects precede token
  calls; failed transfers or exact-delta assertions revert the entire transaction.
- Token blacklist of the router can block fee withdrawal; blacklist of Treasury
  can block forwarding. Neither prevents already valid approval or executor payout.
  Funds are retriable when the restriction ends, not magically bypassed by an admin.
- Trusted exact-transfer, non-rebasing USDC and truthful token balances remain
  assumptions. Taxes, surcharges, burns/rebasing and malicious token behavior are
  unsupported; custody shortfall is exposed and blocks forwarding.
- No router rescue, arbitrary transfer, approval, destination change or emergency
  sweep exists. Unaccounted direct donations can remain locked indefinitely.

## Future deployment procedure, not a command to send

The router and registry have a reciprocal immutable binding. The router may be
constructed before the registry exists; collection fails closed without its code.
A local fixture deploys helpers/Treasury first, predicts the deployer's next registry
CREATE address, deploys the router with that address, then immediately deploys the
revenue registry. Its constructor rejects a router bound to another address.

For a public rollout, prepared tooling must check chain, pending nonce, predicted
addresses, full initcode/runtime size, exact compiled helper code, USDC, existing
Treasury code/token/payees/split, rate, all reciprocal bindings and source verification.
No intervening transaction may consume the predicted nonce. A failed/interrupted
deployment is not fixed by guessing addresses or manually increasing a nonce.
An inert mismatched router does not authorize fee collection. No atomic deployment
factory or public recovery/runbook is delivered by the local fixture.

Mainnet approval, deployment tooling,
client/indexer/Console work and public pilot remain separate gates. There is still
no built-in arbitration or guarantee that evaluators accept objectively good work.

Later on 3 December the [NatSpec pass](V4-NATSPEC-REVIEW.md) documented all local V4
sources and new snapshot/origin dependencies without changing Solidity tokens or ABI.
That dated evidence remains unchanged. The later owner-approved conflict fix is an
intentional logic/API change, not part of the earlier comment-only comparison.
[Final local contract acceptance](V4-CONTRACT-ACCEPTANCE.md) is now complete,
including twelve added three-mode budget-conservation cases. This closes local
contract development, not client/native-token/public acceptance or independent audit.

## Verification

The new revenue suite covers fixed terms/reciprocal binding, real Organizer/Jury
settlement, rounding, early termination/refunds, duplicate/pre-relayed collections,
multiple escrows, foreign sources, donations, zero/over-collection, blocked recipients,
tax/surcharge rollback, actual reentry guard selectors, shortfall and EVM sizes.
The existing real Community fixture additionally completes selection, all three
milestones, fee collection and the actual Treasury release via the revenue root.
The zero-entitlement V2 source in that fixture is explicitly a mock; this does not
claim a new fork/public USDC test. The complete Core regression run covers V2/V3 too.
See [dated evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-revenue-2026-12-03.json) and
[scoped Slither review](SLITHER-HIGH-REVIEW-2026-12-02.md).

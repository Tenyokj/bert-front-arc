# V4 milestone escrow kernel - local review

Date: 2 December 2026. Scope: `SponsoredMilestoneEscrow.sol` only, before any
public deployment. This is not an independent audit or a complete V4 assessment.
Baseline Core revision: `171a946`; branch: `feat/v4-sponsored-requests`.
This document preserves the first kernel-only run and its pre-structure source hashes.
Source now lives under `V4/escrow/`; enums/errors/events were extracted without
changing the tested public ABI. See the [current review](V4-REQUESTS-SECURITY-REVIEW.md).
The later local Jury adapter
has a [separate scope and fresh combined verification](V4-JURY-SECURITY-REVIEW.md).

## Scope and trust boundary

The immutable kernel holds one funded, already-selected delivery order. It does
not implement application selection, Jury quorum or a Community snapshot. An
authority address can approve/reject delivery; caller identity is enforced, but
the kernel cannot assess the quality of that decision. An authority that is a
mutable contract/proxy can change its own behavior: a fixed address is not proof
of fixed policy. No arbitration or objective-quality guarantee exists.

All terms bind chain/address/token/configuration. Explicit executor acceptance
is required. There is no global administrator, proxy, pause, arbitrary call,
asset switch, sweep or post-approval clawback. Future request factories/policy
adapters must be reviewed independently; the test relay is deliberately untrusted.

## Verification

- Clean Hardhat compile: 76 Solidity files, solc 0.8.28, optimizer 200, Prague.
- 30 V4 Mocha cases, including 24 deterministic mixed lifecycles in one case.
- Complete Core Mocha regression suite: 299 passing (269 existing + 30 V4).
- Dedicated V4 test TypeScript check passes with ES2022/NodeNext, esModuleInterop
  and skipLibCheck. This is not a claim that every repository TS file was checked.
- No fresh dependency audit, fork, browser, Graph or public transaction acceptance.
- Existing V2/V3 sources, deployments, config and dependencies are unchanged.

Critical covered paths: full-budget funding, explicit configuration acceptance,
no automatic advance, fee rounding, approval-then-expiry before withdrawal,
independent beneficiary claim ordering, overlapping sponsor/fee beneficiary,
exact-deadline rejection, permissionless expiry, corrected proof after original
delivery expiry, stale attempts, absent parties, bounded review grace,
two funded escrow instances, donations, custody shortfall, taxed/surcharged input
and output rollback, blocked beneficiaries and callback reentry.

## Slither

Slither 0.11.6, 102 detectors, 101 contracts; clean ordinary build-info.

```sh
npx hardhat clean
npm run compile
slither . --ignore-compile --filter-paths 'node_modules|test|legacy|contracts/Mocks' \
  --json /tmp/bert-v4-slither-reviewed-2026-12-02.json
```

Analysis completed successfully (`success: true`); exit 255 reports findings,
not an analysis crash. Whole-repository results: **221** (16 High, 20 Medium,
79 Low, 106 Informational). These are detector results, not confirmed exploits.
Existing contracts' findings were not re-triaged by this local kernel review.

V4 source contributes **11** results:

| Detector | Raw severity/count | Scoped assessment |
| --- | --- | --- |
| reentrancy-balance | High / 4 | Intentional before/after balance comparisons in fund/withdraw, under nonReentrant; see below |
| timestamp | Low / 7 | Explicit wall-clock acceptance/delivery/review/start expiry policy; not randomness or V3 pause time |

The four High results track balances across an external token transfer. The code
uses checks-effects-interactions and guards every mutating external entry point
with the same ReentrancyGuard. Post-transfer reads enforce exact deltas: deleting
them would silently admit taxed/surcharged assets. Callback tests attempt reentry
during both funding and withdrawal and confirm the exact
`ReentrancyGuardReentrantCall()` error selector without losing credits. The outbound
callback targets a different beneficiary with a nonzero claim, not an already
consumed credit that would fail even without the guard.
Assessed as guarded validation patterns in this scope, **not** proof that every
token or future policy adapter is safe. No detector is disabled to conceal them.

The timestamp results are expected for the disclosed scheduled lifecycle. Boundary
tests reject an action at its deadline while expiry becomes available. Grace is
anchored to proof submission; late finalization never extends it. Future production
minimum/maximum windows still need approval; the kernel's 90-day per-window bound
is a local hard ceiling, not the chosen public policy.

Initial-run actionable clarity warnings were removed: funding transfers from
`msg.sender` after the sponsor guard, and local variables initialize explicitly.
The source-matched final run above excludes those warnings.

Source SHA256: `896f4c9ba0867b6950b482648383073cb50f091d253a84a67aa8c0c58241a3da`.
Full report SHA256: `c95555e4faf4fe30a2e89968c65bcec9314a284971f29b19f19f022dbb21d426`.
Runtime / creation bytecode: 8,376 / 10,869 bytes (constructor arguments extra).

## Remaining release blockers

1. Publish verified deployment identity only after an authorized rollout. Local
   Organizer/Jury request selection and policy binding now exist, not public deployment.
2. Finish Community decisions/snapshot rules.
3. Agree public fees/receivers/windows, no-arbitration disclosures and token assumptions.
4. Finish UI/indexer/Console and local end-to-end acceptance of the complete product.
5. Perform broader review and explicitly authorize any public rollout.

Blocked-token payouts, lost keys, unavailable evidence and dishonest decisions
cannot be repaired through an owner escape hatch in this kernel. Stopping future
orders is not permission to delete or seize active obligations. Mainnet is not
authorized, and arbitration is not promised merely by reaching that stage.

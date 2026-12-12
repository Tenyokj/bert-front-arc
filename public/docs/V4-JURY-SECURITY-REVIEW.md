# V4 Jury delivery policy - local review

Date: 2 December 2026. Branch: `feat/v4-sponsored-requests`, baseline `171a946`.
Scope: `SponsoredJuryPolicy.sol` and integration with the unchanged local
`SponsoredMilestoneEscrow.sol`. Not an independent audit, complete V4 release,
application-selection test or public/mainnet readiness claim.
This is the historical, pre-structure adapter review. Jury source now lives under
`V4/policies/`; the [current structure/selection review](V4-REQUESTS-SECURITY-REVIEW.md)
records fresh hashes and broader tests. Counts/hashes below describe the earlier run.

## Design and trust boundaries

- One immutable policy constructs one escrow with itself as the sole authority.
  Sponsor funds the escrow, not the policy. There is no arbitrary external-call
  relay, admin, roster replacement, upgrade, pause, recovery or treasury access.
- Fixed 3-16 unique jurors, identical strict-majority threshold for either result.
  Unanimity is permitted. These local bounds still need public policy approval.
- Sponsor, executor and fee receiver cannot be jurors by address. Policy, child
  escrow, token and zero addresses are excluded too, including predicted addresses.
  This does not prove independence: one person may control several wallets.
  Contract jurors may have their own mutable/proxy authorization outside this scope.
- A juror casts one irrevocable ballot per current proof ID. Stage, attempt,
  reason hash and deadline are checked before storing it. Corrections get a fresh
  tally; votes cannot be copied to another order or stage. Membership is fixed.
- A majority can be executed immediately; not every juror needs to respond.
  `executeDecision` is permissionless and cannot be vetoed by the sponsor.
  This remains subjective acceptance without arbitration, not a quality oracle.
- Votes are not credits. A reached majority MUST be executed before the final
  kernel review deadline. If no one executes, expiry refunds unapproved stages.
  Frontend/keepers must expose and relay this action; there is no automatic call.
- Strict majority of the fixed roster plus one ballot per juror prevents competing
  approve and reject quorums. Missing jurors never shrink the denominator. A split
  or unreachable threshold expires under the kernel's existing disclosed default.
- All policy mutations use one ReentrancyGuard. Review reads target the immutable,
  constructor-created kernel, not an arbitrary contract. Execution marks the tally
  before calling `decide`; an external revert reverts that mark atomically.

## Verification

Clean compile: **77 Solidity files**, solc 0.8.28, optimizer 200, Prague.
Full Core Mocha suite: **316 passing** (269 previous Core, 30 kernel, 17 Jury).
Combined dedicated V4 run: **47 passing**. Scoped TypeScript check passes for
both V4 test files, with ES2022/NodeNext, esModuleInterop and skipLibCheck.

The 17 Jury cases cover policy/configuration commitments, input and identity
validation, exact custody, direct-call bypass attempts, duplicate/changed ballots,
stale proof/stage IDs, partial/tied votes, fixed-roster thresholds, permissionless
execution, vote-event/decision commitments, three paid milestones, correction,
terminal rejection with earned-credit preservation, review grace, exact deadlines,
reached-but-unexecuted quorum expiry, 16-juror and unanimity policies, and two funded
orders using the same token/roster/proof IDs. One case exhausts all eight binary
three-juror outcomes in all six vote permutations: **48 local order lifecycles**.
The existing 24 deterministic kernel lifecycles remain covered separately.

```sh
npx hardhat test mocha test/V4/SponsoredMilestoneEscrow.fully.ts test/V4/SponsoredJuryPolicy.fully.ts
npx hardhat test mocha
npx tsc --noEmit --target es2022 --module nodenext --moduleResolution nodenext \
  --esModuleInterop --skipLibCheck test/V4/SponsoredJuryPolicy.fully.ts \
  test/V4/SponsoredMilestoneEscrow.fully.ts
```

No browser, Graph, fork/public acceptance, new dependency audit or independent
security review was performed in this step. Existing V2/V3, deployments, config,
dependencies, frontend and production settings are unchanged. No public writes.

## Slither

Slither 0.11.6 analyzed **102 contracts / 102 detectors**, `success: true`.
Exit 255 is the findings exit, not an analysis failure.

```sh
slither . --ignore-compile --filter-paths 'node_modules|test|legacy|contracts/Mocks' \
  --json /tmp/bert-v4-jury-slither-2026-12-02.json
```

Whole repository: **222 results** (16 High, 20 Medium, 80 Low, 106 Informational).
This is not 222 newly introduced defects; other modules were not re-triaged here.
The new Jury source contributes **one Low `timestamp`** in `_checkReview`: it
intentionally rejects votes and execution at/after the existing escrow deadline.
Boundary tests cover both paths. There is no randomness or new adjustable clock.

The unchanged kernel still contributes 11 results: four High `reentrancy-balance`
and seven Low `timestamp`. See the [kernel review](V4-KERNEL-SECURITY-REVIEW.md)
for exact-delta/reentry and deadline triage. No findings were suppressed to claim
a clean audit; this local assessment is not proof of absence of vulnerabilities.

Source SHA256:

- Jury: `646f1e4ef769e9d513c11c5d5a3d1f4d0085b0500ea5ffb5cdd02a2441e4e6da`.
- Kernel: `896f4c9ba0867b6950b482648383073cb50f091d253a84a67aa8c0c58241a3da`.
- Full report: `95bb0cbd175fc62f522b130dbd46d14fc9b1c22c0a6ecd82a1bfa0914dd2bb38`.

Jury runtime / creation bytecode: **3,062 / 16,273 bytes** (constructor args extra).
Creation bytecode embeds the child kernel creation; runtime does not retain an
arbitrary deployment method. Kernel runtime / creation remain 8,376 / 10,869 bytes.

## Still required

1. Verified public deployment identity; the local registry/funded selection now
   exists but is not deployed or automatically certified by BERT.
2. Client verification of the mode/roster/threshold binding now enforced locally
   by the request layer; this adapter itself handles only delivery decisions.
3. Genuine Community electorate/snapshot and conflict/quorum rules.
4. Approved public economics/windows, V4 fee provenance and receiver integration.
5. UI/indexer/Console, full local product acceptance and broader security review.

Nothing here authorizes public deployment or promises arbitration at mainnet.

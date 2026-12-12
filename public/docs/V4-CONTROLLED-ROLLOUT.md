# V4 Controlled Arc Testnet Rollout

**Later status, 12 December:** infrastructure is deployed; see
[public Organizer and native-fork acceptance](V4-ARC-ACCEPTANCE.md).
The main client is published with explicit Arc-only signing approval; see
[the release record](V4-ARC-TESTNET-RELEASE.md).
The tooling/rehearsal status below preserves the pre-deployment record.
It does not describe the current infrastructure as undeployed.

Status: **local deployment tooling and rehearsal, client update 10 December 2026**.
No public V4 infrastructure, transaction, Studio endpoint or release is established
by this document. The public client release remains gated separately below.

## Approved Configuration

The candidate is `release-config/arc-testnet-v4.candidate.json`.

- Arc Testnet chain 5042002; ERC-20 USDC `0x3600000000000000000000000000000000000000`, six decimals.
- Commission 300 bps, withheld from accepted milestone gross. All earned V4 fees
  go to existing `ProtocolRevenueTreasury` `0xeCF9D2fD1914D1aFa124498931fdAA976D4e143b`.
- Its sole fixed payee `0xA4B0a01dB1d68D4CDB007F78bAB63Cb4ebd814bF` receives 100%.
  The V2.4 20% policy is not reused as V4's share.
- The same address is the expected deployer and owner of the **new** Factory's
  ProxyAdmin. The owner confirmed this configuration on 5 December 2026.
- Application/refund fees are zero. No arbitration, investor shares, deposit APY
  or automatic review approval is introduced.

Configuration approval is **not** permission for an agent to broadcast transactions.
No mainnet is supported by this CLI.

## Isolation And Deployment Order

The script deploys 14 components in a fixed order:

1. `CommunityAdminActions` linked library.
2. `CommunityTreasuryDeployer`.
3. `CommunityMembershipSnapshotModuleDeployer`.
4. `CommunityProposalModuleDeployer`.
5. `CommunityVotingModuleDeployer`.
6. `CommunityMilestoneModuleDeployer`.
7. New `CommunityFactory` implementation.
8. New Factory transparent proxy, initialized atomically; its constructor creates
   a new ProxyAdmin for the approved owner.
9. `CommunitySnapshotHubDeployer`, bound to that Factory and reviewed library.
10. `SponsoredEscrowDeployer`.
11. `SponsoredJuryDeployer`.
12. `SponsoredFeeRouter`, bound to the exact next registry address.
13. `SponsoredRevenueRequestRegistry`, checking the reciprocal router binding.
14. `SponsoredCommunityRequestRegistry`, bound to the revenue registry and origin.

Every send is a new-contract creation. No existing Factory/proxy, FundingPool,
allowlist, revenue policy, pause state, Community or user allowance is changed.
Existing Community membership histories cannot be reconstructed or imported.
Only Hubs actually constructed through the pinned origin are authenticated by
the new Community registry; directly deploying a visually identical Hub is insufficient.

The new Factory is **not** automatically added to the global FundingPool allowlist.
V4 sponsor escrow does not need that permission. Any later V3 reserve integration
requires a separate decision and test; this tool must not silently add it.

## Guards And Evidence

Compile normal uninstrumented contracts. The loader compares current project
sources with compiler inputs, ABI/creation/runtime/link/immutable artifact fields
with compiler output, rejects coverage artifacts and checks EIP-170/EIP-3860 sizes.
Source/config/artifact/tool/package-lock fingerprints bind the persistent journal.

Preflight pins a canonical checkpoint, existing dependency runtime hashes and
the old Factory/Pool implementation/admin slots, Treasury token/pool/payee split,
six-decimal settlement token and the deployer's empty pending queue. It predicts
all 14 addresses from one initial nonce. **Predictions are not deployment evidence.**

Before each send, the exact creation intent is saved atomically, gas is estimated
with 20% limit margin and native gas-balance coverage checked. This is a per-send
maximum-cost check, not an upfront price guarantee for the whole deployment.
Arc's native test-USDC gas balance has 18 decimals; ERC-20 settlement amounts have 6.

Receipts must succeed on canonical blocks and match exact deployer/nonce/chain/
creation-calldata/value/address. Actual runtime is compared with compiler output;
only compiler-declared immutable ranges are masked. The library's Solidity
self-address guard is substituted with its exact planned address, not ignored.
Proxy construction is proven by its complete creation transaction plus EIP1967
implementation/admin slots, ProxyAdmin owner and all initialized Factory helpers.
Runtime hashes and reciprocal origin/router/registry/token/fee/payee bindings
are checked again after each send and on later verification.

The journal is outside the source repository, mode 0600, with an exclusive lock.
Do not delete it, change its contents or start another journal after a send.
Do not use the deployer wallet for unrelated transactions between preflight and
completion: future registry binding depends on the exact nonce plan. The journal
checks that expected nonce again inside the send boundary, not just beforehand. A changed
nonce stops deployment and requires review, not automatic address reprediction.

## Read-Only Preflight

From Core, after the final reviewed source merge and normal compile:

```bash
npx hardhat clean
npm run compile
export ARC_TESTNET_RPC_URL=https://arc-testnet.drpc.org
export V4_EVIDENCE="$HOME/bert/release-evidence/v4-arc-rollout.json"
V4_PHASE=preflight node scripts/deploy/rollout-v4.mjs
```

This sends nothing and needs no signer/private key. Use a new path only for the
first preflight. Existing evidence must be resumed/verified, never overwritten.

## Explicit Public Send And Recovery

**Do not run this block as a declaration that V4 is ready for public use.**
It is the infrastructure broadcast entry point for the owner after reviewing the
preflight and explicitly choosing to spend testnet gas. Client activation/pilot
requirements below remain open even if all 14 transactions succeed.

```bash
V4_PHASE=deploy \
V4_SEND=I_UNDERSTAND_PUBLIC_TRANSACTIONS \
npx hardhat run scripts/deploy/rollout-v4.ts --network arcTestnet

V4_PHASE=verify node scripts/deploy/rollout-v4.mjs
```

The same deployment command resumes verified completed steps without duplicates.
An ambiguous wallet/RPC result locks that intent: there is no automatic resend,
manual nonce bump or replacement transaction. Find the original creation hash,
then rerun with `V4_RECOVERY_TX=0x...` and the **same** evidence file. The script
accepts it only if every intent field matches. A reverted/foreign/reorganized
receipt, changed dependency, external nonce consumption or fingerprint drift
stops for manual review. A partial deployment is not a successful release.

## Historical Pre-Deployment Release Gates

The following checklist is retained as the rollout plan, not an instruction to
repeat completed sends or to disable the now-approved client. Current completion
and explicitly unperformed public pilot scopes are in the release record above.

The separate [snapshot creation and Member client](V4-SNAPSHOT-CREATION-CLIENT.md)
now passes bounded local three-transaction setup and authenticated UI Member
entry/exit checks. Public gates below remain open.

- Review/merge the candidate and freeze deployment artifacts; normal source
  tests and local mock-token/browser evidence are not a native Arc pilot.
- Execute authorized public infrastructure deployment and preserve reviewed
  receipts, blocks, exact runtime pins and constructor arguments.
- Verify explorer source/constructor settings separately. Runtime comparison is
  not the same as publishing verified source on ArcScan.
- Enable Arc writes only through a reviewed release manifest/provenance guard.
  The client now supports chain-bound 31337/5042002 intents behind that guard;
  its shipped Arc manifest is deliberately null. Do not activate writes with
  environment addresses or hashes learned from arbitrary RPC responses.
- Publish/rehearse the separate snapshot-origin Community creation path after
  release review. `/v4/community/create` is implemented and tested locally:
  reservation, origin Hub deployment and activation are three explicit UI calls
  with exact-hash recovery. Existing V3 direct-Hub creation is not relabelled.
- Rehearse the locally accepted new-Factory Member UI on the reviewed public
  infrastructure. The 10 December bounded browser run uses UI joins and exit,
  while infrastructure/minting/verification remain local fixtures. It does not
  replace native public onboarding acceptance. Old V3 routing/defaults stay intact.
- Generate public V4 Graph roots/start blocks from confirmed receipts, deploy
  the isolated indexer, wait for canonical sync and configure the read-only Console.
- Run a bounded native-USDC public pilot for the three modes and check actual
  executor/refund/earned-fee/Treasury transfers. No funds are released by timeout
  as a substitute for review; there is no built-in arbitration.
- Only then publish the final release status. No public activation is claimed here.

## Local Verification

```bash
node --test scripts/deploy/v4-rollout.test.mjs scripts/deploy/v2-4-rollout.test.mjs
npx hardhat test test/V4/Rollout.fully.ts
```

Eleven offline guards and three real local EDR deployment scenarios cover all 14
components, different deployer/ProxyAdmin-owner addresses, unchanged old
contracts, exact runtime/wiring, replay without a send, lost response/hash recovery,
lost receipt persistence, wrong signer/hash, changed dependencies/fingerprint,
external nonce consumption and false deployment receipts. Fixtures use MockUSDC
and mock existing dependencies on 31337. This is neither mainnet certification
nor an independent security audit.

The subsequent [release-guard regression](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-release-guard-2026-12-05.json)
records 309 frontend tests (including eight release-guard tests), three local
rollout scenarios with manifest export/no-send assertions, and repeated isolated
production-browser Organizer/Jury/Community flows. TypeScript, scoped V4 lint,
eight ABI bindings and 91 source-reference checks passed. Community: 42 UI
receipts; 800 gross = 776 executor +24 Treasury; 200 sponsor refund; previous
Member stake custody unchanged. This narrower pass does **not** rerun full Core
coverage, Slither or the Graph/Console replay, whose earlier dated results remain
separate. No Solidity business logic was changed for the client release guard.

## Verified Client Manifest Export

The read-only exporter accepts the **same persistent journal**, reruns complete
creation/runtime/wiring verification and refuses partial infrastructure. It copies
all 14 canonical creation receipts, full runtime hashes, dependency hashes and
the new Factory ProxyAdmin/owner. It cannot broadcast transactions, overwrite an
existing file or approve signatures. After the authorized public rollout:

```bash
V4_CLIENT_OUTPUT="$HOME/bert/release-evidence/v4-release-manifest.ts" \
node scripts/deploy/export-v4-client-release.mjs
```

This command also requires the existing absolute `V4_EVIDENCE` and explicit
`ARC_TESTNET_RPC_URL`; unset `V4_SEND`. The output is a **review candidate**, not
an automatic frontend update. Review the addresses, receipts, hashes and config
against the rollout before installing it as frontend
`src/lib/v4-release-manifest.ts`. It always exports `publicWritesApproved: false`.
Approval requires a separately reviewed source change and rebuilt frontend;
an env flag or URL cannot enable it. No such public export/approval has occurred.
This is a client-build guard, not an onchain pause: old builds or direct contract
calls are not revoked by changing this source flag.

Before Arc financial simulation, the client authenticates all component runtime
hashes, canonical creation blocks, Factory implementation/admin slots and the
approved ProxyAdmin owner at a pinned block. Both read and wallet chains must
match. Local rehearsals retain their explicit runtime pins. Journals are scoped
by actual chain and registry. Turning new writes off retains exact read-only
intent recovery against the installed release, without a resend. This guards
observed network/state changes; it is not proof against a malicious RPC forging
a complete consistent chain history, nor a substitute for explorer verification.

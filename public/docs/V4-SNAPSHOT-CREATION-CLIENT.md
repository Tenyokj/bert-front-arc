# V4 Snapshot Community Creation Client

Status: locally implemented candidate, updated 10 December 2026. Public V4
infrastructure is not deployed/approved by this work. The Arc client manifest
remains null; no public transactions or existing-contract upgrades were sent.

## Separate Setup Route

Frontend `/v4/community/create` creates a new snapshot-ready Community through
the reviewed `CommunitySnapshotHubDeployer`. It is not the existing V3 direct-Hub
creation path, and `/v4/create/community` still means creating a sponsored brief.
The wallet connector is unchanged. Existing Factory defaults and Communities
remain intact; historical membership is not fabricated for old Communities.

1. Preview and confirm Factory Treasury reservation with all 23 configuration fields.
2. Separately preview and confirm the fixed origin's Hub/snapshot-module deployment.
3. Separately preview and confirm Factory activation of that exact Hub/Treasury.

The form checks role conflicts, complete-roster approval thresholds, exact
six-decimal stakes and constructor timing/fee limits before reservation. Token
and reserve are derived from reviewed infrastructure, not editable destinations.
Local checks pin the complete Factory proxy and implementation runtime; public
Arc checks use the separately reviewed 14-component manifest and authority pins.
No approval, budget funding, Member join or reserve allowlisting is bundled.

## Recovery And Evidence

Before each signature, the client stores the canonical original configuration
and exact intent. An unknown wallet/RPC result locks that step across reloads.
Recovery is read-only: it matches the original hash, sender, target, calldata,
zero native value, canonical receipt, unique event and actual Factory/origin/
Hub/membership/Treasury relationships. Unrelated receipts, missing events and
changed blocks do not unlock a successful next step. There is no automatic resend
or manual nonce adjustment. A JSON backup supports restoring the submitted setup;
the backup itself is not deployment evidence. Keep it outside tab storage.

The 6 December complete local browser rehearsal used a newly UI-created
Community for the subsequent 42-transaction V4 order lifecycle. Settlement was
800 gross = 776 MockUSDC executor +24 Treasury; 200 savings returned to sponsor.
The older fixture Community retained its 80 raw units of Member stake custody.
Infrastructure and Member joins were fixtures, not browser onboarding.

On 10 December the final three-step setup was rebuilt and rerun independently,
including invalid-config rejection, lost Hub response, reload, restored form
fields, wrong-hash rejection and exact read-only recovery without duplicate send.
The frontend suite passed 315 tests. Both the 8 V4 and separate 5 snapshot ABI
bindings matched compiled artifacts. Typecheck and scoped lint passed.
See [portable evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-snapshot-client-2026-12-10.json).

## Member Onboarding: Subsequent Local Acceptance

On 10 December `/v4/community/:hub/membership` added an authenticated entry/exit
path for the reviewed origin's active Communities, without extending old V3
trusted-Factory routing or replacing defaults. Invitation links are exposed by
the activated setup and the Community brief form. Admins/Validators cannot join
as Members; verification, exact Treasury allowance and actual token balance are
checked before entry. Approval and join remain separate transactions.

The route provides explicit allowance revocation, exact stake approval, join,
exit request and stake return. The Hub's pause-adjusted clock, archive behavior
and actual obligation-checking simulation determine exit availability. Journals
are scoped to chain/root/Hub/wallet, persist before signing and lock ambiguous
results. Backup import and read-only recovery check canonical original intent,
events, allowance effects and exact entry/return transfers. No blind resend,
current-state-only success inference, unlimited approval or automatic join.

The subsequent production-browser run passed 3 setup +21 membership receipts:
eight independent Members joined through UI; a separate ninth probe requested
exit, failed early return, waited the active-time cooldown and recovered its
actual stake. Lost join/return responses, reload, wrong hash and read-only recovery
passed without duplicates. Both intended eight-stake Treasury balances remained
intact. This supersedes only the fixture-join limitation above, not the original
date/scope of the 6 December complete V4 order rehearsal. Infrastructure, token
minting and verification are still local fixtures. Newly joined wallets only
affect future snapshots, not fixed electorates of existing orders.

321 frontend tests passed; typecheck/scoped lint/production build and ABI8+5
checks passed. See [Member client evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-membership-client-2026-12-10.json).

## Remaining Work

Authorized public deployment, manifest review, explorer source verification,
public Graph/Console configuration and bounded native-USDC pilot remain separate
release gates in [controlled rollout](V4-CONTROLLED-ROLLOUT.md). No fresh full Core
coverage, Slither or Graph/Console replay is claimed for this client-only pass.
Local mocks and an injected TEST wallet are not real MetaMask/native Arc evidence.

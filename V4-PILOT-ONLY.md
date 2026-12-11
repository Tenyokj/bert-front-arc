# Preview-Only Arc Pilot

This branch is **not a production PR and must not be merged**.
The owner approved this separate Arc Testnet Preview on 11 December 2026.
The source branch `feat/v4-client-foundation` retains `publicWritesApproved: false`.

The build requires the exact Preview environment, pilot branch and frontend
project ID. Browser signing additionally requires an immutable deployment Preview
hostname, not the production alias, custom domain, localhost or another site.
This does not revoke already signed transactions or direct contract access.

No agent may broadcast transactions under this approval. The owner uses separate
test wallets and manually confirms each exact previewed action. No mainnet,
real assets, old V2/V3 configuration changes or automatic continuation is allowed.

Infrastructure and Graph read checks passed. Explorer publishes all 16 inspected
sources, with partial metadata matches explicitly recorded in V4-ARC-READINESS.md.
There are no public orders yet. This build is a test instrument, not final release
evidence. The public three-mode delivery/refund/fee pilot remains to be performed.

## Deployed Preview Acceptance

Use the immutable deployment URL, not the branch alias:
https://bert-front-arc-ko8f-1r90jedry-tenyokjs-projects.vercel.app/v4

Deployment `dpl_ACSz9DeR4noApW6HceRYyxnvxMED`, application commit `3fa60fd`,
Vercel target **preview**, Ready on 11 December 2026. Branch-scoped public V4
addresses/read network were supplied only to `pilot/v4-arc-native` Preview env.
No production environment variable was changed.

All 324 Node tests passed, including production/branch/project/hostname denial.
The deployed production-format Next build succeeded. An authenticated headless
Chrome guest check at widths 1440 and 390 confirmed the approved-pilot notice,
hydrated Organizer/Jury form, intact wallet connector and no horizontal overflow.
No-wallet creation stayed disabled. Both directories returned confirmed zero
counts from actual chain 5042002 (blocks 76819237 and 76819242); no browser page
errors were recorded. No wallet was connected and no transaction was submitted.
This is guest/UI readiness, not signed-wallet or payment acceptance.

For the first Organizer test, prepare a separate executor wallet address before
creating the brief. The UI defaults are not pilot instructions: review the small
test budget and all windows explicitly, rather than submitting the default
1000-USDC/seven-day example. Funding and executor application remain later,
separate actions. Keep the downloaded brief and exact-intent backups.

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
This build is a test instrument, not final release evidence. Organizer order #1
has now been created and funded by the owner (see the pilot progress below).
The public three-mode delivery/refund/fee pilot remains incomplete.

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

## Organizer Pilot Progress And Application UX

Order #1 is `0x790b03c6aE0b35045F5349CF2933D87DE1FfDA45`, funded with
1 test USDC. Creation, exact approval and funding receipts were checked separately;
funding consumed the approval. Evidence is kept outside Git in
`release-evidence/v4-organizer-pilot-01-{creation,funding}.json`.
Those receipts alone establish neither an application nor accepted delivery/payout.

Application #1 was separately confirmed in canonical block 76822363:
`0xceace3b26b42c8d4087079e604acc0fc810448d7fa62c295e6047a8d3ec2a5da`.
The executor is `0x6eA54179ba3004bc35cfAf6A67ddd9C6e5A1c6cc`;
its ordered stages are 0.30 and 0.50 test USDC, each with a 24-hour delivery window.
The readable proposal/agreement reconstructed from the owner's supplied text
matches both submitted hashes and the exact schedule. Receipt recovery passed
the installed public provenance guard. At block 76918624 selection was open,
application #1 was not withdrawn, no executor was selected and the request still
held 1 test USDC. The public Graph independently indexed the matching application
without indexing errors. This is not a completed delivery or payout pilot.

The simplified UI is deployed and guest-checked at:
https://bert-front-arc-ko8f-c2h9rfxmn-tenyokjs-projects.vercel.app/v4/requests/direct/1

Deployment `dpl_3xuTtqM4mziAwFJZcGK4bp3yeizA`, application commit `062e497`,
Preview only. All 325 Node tests and the local Organizer/Jury browser lifecycle
passed, including correction, exact recovery and separate withdrawals/fee forwarding.
These browser settlement tests use owned chain 31337 and MockUSDC, not public
funds or real MetaMask. The deployed guest check at widths 1440 and 390 had no
page errors or horizontal overflow and made no wallet calls. Main candidate
`fa11d44` retains public signatures OFF; its 324 Node tests passed.

The organizer defines the brief and maximum budget. Applicants propose the exact
ordered milestone schedule; selection accepts that whole application, not an
editable replacement. Executor acceptance then starts the first delivery clock.
An application preview is not an onchain application and transfers no USDC.

Application amounts now ignore surrounding whitespace only. Internal spaces,
commas, scientific notation, zero and more than six decimals remain invalid.
Errors appear beside the amount and in an accessible action summary. A successful
preview focuses a readable agreement/stage summary: download the intent, review
the terms, tick the acknowledgements and explicitly submit with the executor wallet.
Share the exported document with the organizer; its text is not recovered from a hash.

The request page keeps application/selection deadlines visible, puts provenance
in a disclosure, and separates application, selection, acceptance and delivery.
Unknown transaction outcomes remain visible and locked until exact receipt recovery.
This is a client-only change: no contract, fixed agreement, budget or deadline changed.

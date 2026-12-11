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

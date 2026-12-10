# V4 Remaining Dependency Decisions - 10 December 2026

**Current outcome: conditionally accepted for limited Arc Testnet only.**
The owner explicitly selected the testnet option with the stated restrictions in
chat. This is risk acceptance, not proof of safety, alert dismissal or authorization
to send transactions. Mainnet and real-asset use are not approved.

This supplements the earlier same-day [compatible patch](V4-DEPENDENCY-PATCH-2026-12-10.md).
Earlier reports and version tables retain their historical scope.

## Further Remediation

Core now uses Mocha 12.0.3 with the official matching Hardhat Mocha 4.0.2 and
toolbox 4.0.0 plugins. Their peer ranges support the retained Hardhat 3.21.0 and
ethers 6.17.0. Serialize-javascript is pinned to 7.1.3, and its advisory chain
is gone. Cross-spawn is no longer installed in Core because the old consumer
was removed; other repositories retain the earlier same-major patch.

This is an actual test-runner migration, not an incompatible serializer override
inside Mocha 11. Solidity, OpenZeppelin and compiler/deployment settings were not
changed. Fresh ordinary and coverage suites both pass **459 tests**; coverage is
**92.19% lines / 89.65% statements**. The official parallel worker path, dependency
pins and ethers/Viem WebSocket compatibility pass 4 tests. Offline guards:22.
Normal non-instrumented Solidity artifacts were rebuilt after coverage.

A Graph Axios 0.33.0 candidate was tested and rejected: the actual Gluegun/
Apisauce adapter changed HTTP400 classification from `CLIENT_ERROR` to
`UNKNOWN_ERROR`. The override was removed; Axios remains 0.21.4 pending an
owning-adapter migration. The regression was not weakened. Nine Graph toolchain
tests now cover JSON GET/POST, redirects, HTTP errors, timeouts and safe archive
extraction. Graph codegen/build pass on the retained adapter. No Graph Node
reorg/replay or browser acceptance is claimed as newly rerun in this follow-up.

## What High Chains Actually Mean

| Underlying library | Real concern | Why not a blind replacement |
| --- | --- | --- |
| Zod 3 | Oversized constrained collections can consume excessive memory/CPU during validation. Hardhat and wallet/Web3 SDKs account for many ancestor warnings from this one library. | The published fix is Zod 4.6.6; there is no patched Zod 3 release in the checked registry. Zod 4 has incompatible APIs used by current consumers. |
| decode-uri-component | Malformed encoded input can exhaust CPU; it is used through query-string/WalletConnect. This is not a demonstrated BERT fund-withdrawal exploit. | Fixed 0.5.1 is ESM; the current CommonJS query-string consumer expects a callable require result. Update the owning SDK/adapter, not only the leaf version. |
| Old Axios in Graph tooling | Multiple HTTP/proxy/credential-handling advisories remain. This is deployment/build tooling, not Solidity bytecode. | The attempted legacy-line patch failed the actual HTTP adapter contract; an adapter/CLI migration needs separate review. |

Primary advisories: [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5),
[URI decoder](https://github.com/advisories/GHSA-qr28-fpjm-wq7f).
The complete current advisory inventory, including Axios, is preserved in the
[portable decision evidence](https://github.com/Tenyokj/bert-core-arc/blob/arc-usdc-migration/docs/security-reports/v4-dependency-decisions-2026-12-10.json).
Different advisories in one library remain distinct risks; ancestor package counts
must not be presented as that many independent contract vulnerabilities.

Latest snapshots: Core **0 Critical / 13 High / 18 total**, frontend
**0 / 18 / 39**, Console **0 / 0 / 7**, Graph **0 / 9 / 20**.
The frontend count gained one ancestor entry (`@base-org/account`) on fresh audit;
the set of underlying advisory URLs did not change. No new underlying advisory
was accepted silently. Moderate findings remain listed too.

## Owner-Approved Testnet Exception

Record: `release-config/v4-testnet-dependency-exception-2026-12-10.json`.

- Arc Testnet chain5042002 only. No mainnet and no real assets.
- Only reviewed configurations and upstream URLs.
- No private keys in CI or unreviewed code. Do not execute untrusted plugins,
  tests or configs with deployment credentials.
- No claims that the affected libraries are safe, that findings are false or
  that an independent audit has cleared them.
- The decision is bound to the exact four lockfile hashes and current advisory
  snapshot. Any dependency change, new advisory/demonstrated exposure, other
  network/real assets, or subsequent release requires renewed review.

Known limitations are accepted under these restrictions, not eliminated. This
closes the dependency decision for the current bounded testnet candidate only.
Contract acceptance, PR review, authorized deployment, canonical manifest,
public indexer/explorer checks and native testnet pilot still apply.

The report tool checks current lockfile/snapshot equality without sending anything:

```bash
node scripts/local/report-v4-dependency-decisions.mjs
node scripts/local/freeze-v4-candidate.mjs 2026-12-10 --check
```

Recording a replacement exception is not an automatic baseline refresh: renewed
owner review is required. The local JSON records the chat decision; it is not a
cryptographic owner signature or a transaction permission.

## Deferred Follow-Up

Track owning-SDK Zod migration across Hardhat/wallet/Web3 consumers, WalletConnect/
query-string decoder compatibility, and the Graph CLI/HTTP adapter migration.
Retain schema, wallet/chain, HTTP-error, codegen/build and native pilot regressions.
Before mainnet, these testnet exceptions are invalid and must not be carried over.

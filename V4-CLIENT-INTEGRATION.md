# V4 Client Integration: Local Lifecycle And Community Setup

Current integrated candidate gates and reproducible evidence are in
[final candidate acceptance](public/docs/V4-FINAL-CANDIDATE.md). npm dependency
advisories remain open; see [dependency triage](public/docs/V4-DEPENDENCY-TRIAGE-2026-12-10.md).
PR preparation is not public rollout approval.
The owner-approved [restricted testnet dependency decision](public/docs/V4-DEPENDENCY-DECISIONS-2026-12-10.md)
applies only to the exact reviewed lockfiles, not mainnet, real assets or public
transaction authorization. On 12 December the owner separately approved main-site
V4 actions for Arc Testnet. The installed manifest has `publicWritesApproved: true`;
no mainnet, agent broadcasting or old V2/V3 configuration changes are authorized.

Status update, 11 December 2026: all 14 infrastructure creations are deployed on
Arc Testnet, the separate V4 Graph is synced and Console PR #8 is merged.
The exact receipt/runtime manifest is installed; its separate 12 December approval
enables Arc-only actions after the unchanged full provenance checks.
See [current Arc readiness](V4-ARC-READINESS.md) for addresses and remaining gates.
Local lifecycle evidence below remains historical local evidence, not proof of
a public delivery pilot or mainnet safety. Frontend PR #63 remains a draft.

## Routes And Scope

### Application And Agreement Workflow

The organizer defines the brief and maximum budget. An applicant proposes the
exact ordered milestones, gross amounts and delivery windows. Selection binds
that entire application; the executor cannot authorize its own payment or change
the selected schedule. Executor acceptance starts the first delivery deadline.
Organizer-defined immutable milestone templates would be a different contract
policy, not a cosmetic form change.

`Preview application` validates the document and simulates the exact submission.
It does not submit a transaction. The review panel receives focus and shows the
readable proposal, agreement and ordered stages. Download the action intent,
check its terms, acknowledge the backup and explicitly submit with the applicant
wallet. Share the downloaded document with the organizer: a hash is not a text store.

Amounts trim surrounding whitespace only; ambiguous formats and excess precision
are still rejected without rounding. Field errors are visible beside the amount;
preflight errors appear near the form, not only after unrelated settlement tools.
The request page separates applications, selection, acceptance and delivery,
keeps deadlines visible and folds technical provenance. A wallet's existing
application slot is read independently of the visible candidate page. Unknown
transaction outcomes stay visible and locked until exact receipt recovery.

This client-only UX change does not alter contracts, fixed terms, budget or the
reviewed manifest's runtime/provenance checks. Local browser evidence is not a
completed public pilot.

- `/v4`: Organizer/Jury directory and separate Community directory, six entries per page.
- `/v4/requests/direct/:id`: a revenue-registry request and its selected delivery escrow.
- `/v4/requests/community/:id`: a Community policy, underlying request and delivery escrow.
- `/v4/create/community`: separate local Community draft creation; no funding or Admin approval is bundled.
- `/v4/community/create`: separate snapshot-origin Community setup; Treasury reservation,
  origin Hub deployment and Factory activation are three explicit transactions.
- `/v4/community/:hub/membership`: authenticated new-origin Member entry and exit;
  a candidate Hub URL is not accepted as a trusted transaction target.

IDs are positive uint256 values, handled as bigint. A Community directory ID is
not assumed to be the underlying revenue-registry ID. The app resolves the actual
policy child, organizer and decision authority. Existing V2/V3 flows and the
existing wallet-connection library are not replaced.

The directory is read-only. Direct Organizer/Jury details expose the explicitly
local lifecycle and fixed-payee settlement workflow below. Community details add
the local consent/funding/electorate, selection and complete milestone workflow
described below. This is local implementation, not final all-branches client acceptance.
The reader displays brief/schedule commitments, not fabricated text derived
from hashes. Human-readable metadata fetching is not implemented yet.

## Snapshot-Origin Community Creation

Available for the reviewed Arc Testnet release and explicitly pinned local fixtures.
This route does not replace the existing V3 creation route or change
its Factory defaults. It derives the new Factory from the reviewed origin and
the reserve from the pinned ProtocolRevenueTreasury, not from editable form inputs.

The form preserves all 23 compiled Community configuration fields. It validates
role conflicts, complete-roster approval thresholds, exact six-decimal stakes and
Hub/module constructor bounds before spending gas on a reservation. The three
steps are `createCommunity`, origin `deployHub`, and Factory `activateCommunity`.
Each has its own preview, backup acknowledgements and wallet confirmation. No
token approval, automatic continuation, deposit or reserve allowlisting is bundled.

The original canonical configuration, exact calldata and creator/network are
saved in sessionStorage before the wallet is opened. After an ambiguous response,
the pending step stays locked across reloads. Recovery uses the original hash
and read-only checks of sender, target, calldata, zero native value, canonical
receipt, unique event, Factory record and Hub/origin/membership/Treasury identity.
It never resends, changes a nonce or accepts an unrelated successful transaction.
Visible fields are restored from those same canonical configuration bytes.
A downloaded JSON backup can be imported if this tab's journal is lost; a backup
alone is not evidence that any transaction was submitted or confirmed.

Local chain 31337 additionally requires reviewed
`NEXT_PUBLIC_V4_SNAPSHOT_FACTORY_RUNTIME_HASH` and
`NEXT_PUBLIC_V4_SNAPSHOT_IMPLEMENTATION_RUNTIME_HASH` pins. Arc uses the static
reviewed release and its Factory implementation/admin/owner checks instead.
Five separate snapshot ABI bindings are generated by
`node scripts/sync-v4-snapshot-abis.mjs`; use `--check` to detect compiled ABI drift.

Run the bounded production-browser setup check with:

```bash
V4_BROWSER_PRODUCTION=1 V4_SNAPSHOT_SETUP_ONLY=1 node scripts/e2e/v4-community-local.mjs
```

Without `V4_SNAPSHOT_SETUP_ONLY`, the runner also exercises the V4 Community order
on the newly UI-created Hub. The node, token and injected TEST wallet are local;
this is not MetaMask or native Arc acceptance. Infrastructure and Member joins
remain fixture setup. Old Community stake custody is checked separately.

## Snapshot Member Entry And Exit

Implemented locally on 10 December; this is a separate route rather than an
extension of the old V3 trusted-Factory list. The activated setup offers an
invitation link, and the Community brief form links the entered Hub to membership
inspection. Existing V3 routes, Factory defaults and wallet connector are unchanged.

The route authenticates the reviewed infrastructure and origin, the Factory's
active record, configuration hash, Hub creator, historical Membership module and
Treasury/token bindings. A forged/unactivated Hub cannot prompt a token approval.
Wallet-specific reads are block-pinned; switching wallet or Hub hides the previous
wallet's balances and disables its preview. Reads failing validation remain errors,
not zero balances or successful membership.

Each explicit action has a fresh simulation and actor/network preflight:

- Revoke an existing entry allowance, including while entry is unavailable.
- Approve exactly the immutable entry stake to this Community Treasury; a
  nonzero mismatched allowance must be revoked first. No unlimited approval.
- Join separately after onchain verification, sufficient ERC-20 balance and
  an exact allowance. Admin/Validator and already-active wallets cannot join.
- Request exit separately, then finalize only when the Hub's pause-adjusted
  cooldown and proposal/voting obligations allow it. Archive waives only the
  cooldown as implemented by the Hub; it does not erase obligations.

The original exact intent is downloaded and journaled before signing. An unknown
result locks further writes across reloads for that chain/root/Hub/wallet.
Read-only recovery matches original sender/target/calldata/zero native value and
canonical receipt, authenticates the Hub at that block, then checks exact Approval
or membership events and stake Transfer logs. It does not infer a past successful
transaction solely from today's membership state. A JSON intent backup supports
recovery after tab-storage loss; importing it does not prove a submission.

The 10 December production-browser membership-only run rebuilt the final client:
3 setup receipts plus 21 membership receipts, eight independent UI joins, an
explicit wrong-allowance revoke, and a ninth probe's request/cooldown/stake return.
Lost join/return responses, reload, wrong-hash rejection and exact recovery passed
without duplicate sends. The new and old Community Treasuries each retained their
eight intended stakes. The frontend suite passed 321 tests. This run uses local
MockUSDC/injected TEST wallet; token minting, verification and infrastructure are
fixtures. It does not rerun the separate complete 42-action V4 order/Graph/Console
acceptance or prove native Arc behavior. Newly joined Members affect future
snapshots only, never an existing order's fixed electorate.

```bash
V4_BROWSER_PRODUCTION=1 V4_SNAPSHOT_MEMBERSHIP_ONLY=1 node scripts/e2e/v4-community-local.mjs
```

Infrastructure and indexing are now deployed; source verification and the native
pilot remain separate gates. Local onboarding does not turn on Arc writes.

## Organizer/Jury Draft Creation

`/v4/create` now supports a complete local draft-creation scenario. It does NOT
fund the request. Budget funding and applications are separate explicit actions.
Organizer/Jury selection, executor acceptance, proof review and fixed-payee
settlement are implemented below. Community request/consent creation has its separate
local form described below; canonical Community policies use the setup actions below.

The form collects the full brief/acceptance criteria, exact six-decimal USDC gross
ceiling, Organizer or 3-16-address Jury, and seven bounded windows in whole hours.
Jury threshold is a strict majority of its entire fixed roster. The submitted
brief is canonical JSON with an explicit schema; its exact UTF-8 bytes are hashed.
The user downloads the full text and exact intent before signing. Nothing is
silently uploaded, and a commitment hash is not claimed to contain retrievable text.

Creation requires ALL of the following:

- Matching deployment, app read network and connected wallet: local `31337`, or
  Arc `5042002` only with the separately approved static release described below.
- The normal root/router/Treasury/beneficiary consistency checks.
- `NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH`: the reviewed local registry's full deployed-runtime keccak256, including its immutable values.
- Successful simulation, explicit review/backup acknowledgements, then a fresh wallet/network/runtime/deadline/simulation check before sending.

The app never learns a trusted runtime hash from whatever code an arbitrary RPC
returns. This pin must come from reviewed local deployment evidence. The test
runner derives it from the registry it just deployed using the compiled Core
artifact. It is not a public release manifest. No Arc Testnet or mainnet creation
is enabled, and no existing V2/V3 approval/wallet flows are replaced.

An intent journal is persisted in tab-scoped sessionStorage BEFORE the wallet
request. If storage is unavailable, the wallet is not opened. A rejected request
is distinct from an unknown broadcast outcome. Unknown outcomes lock new creation
in that tab for that root, including after reload; there is no automatic resend
or manual nonce adjustment. Paste the original transaction hash to recover with
read-only calls. Recovery requires exact sender/root/calldata/zero native value,
a canonical matching receipt block, the unique registry `RequestCreated` event,
and the registered child's organizer/parent/request commitment. A returned hash
or simulation's predicted address is never treated as proof of deployment.

SessionStorage is NOT permanent recovery storage: closing the tab, clearing it or
changing origin can remove the journal. Keep the downloaded intent and inspect
wallet activity/the directory before starting over. There is not yet a file-import
recovery workflow. A recovered workflow can be confirmed while the generic
transaction-history entry still describes the wallet's original missing result;
the workflow's exact receipt verification is the authoritative confirmation here.

Run the isolated native-contract browser rehearsal with:

```bash
node scripts/e2e/v4-create-local.mjs
```

It requires compiled Core artifacts and free loopback ports 18545/13000. It owns
and closes its local Hardhat/Next processes, uses an isolated `.next-v4-e2e` build
directory, and leaves actual `.env` files untouched. Real compiled V4 contracts,
Treasury/router and a mock USDC/V2 source are deployed only on the owned node.
The browser uses an explicitly injected TEST EIP-1193 wallet, not real MetaMask.
Reports, exported briefs and screenshots are saved in `.e2e-results/v4-client/`.

## Direct Request Funding And Applications

The local Organizer/Jury detail panel requires the creation registry runtime pin
AND `NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH`, the exact reviewed token runtime keccak256.
These are explicit local deployment evidence, not hashes learned from arbitrary
RPC responses. Deployment, app and wallet must all use chain 31337. The controller
rechecks the actor, real contract state, deadline, code and simulation before each
wallet call; matching getters alone never enable spending.

Only the original organizer uses the funding workflow. It checks ERC-20 balance
and allowance for the specific registered request, not the global registry:

1. A nonzero allowance unequal to the budget must first be reset to zero.
2. With zero allowance, preview and confirm approval for the exact gross budget.
3. With that exact allowance, separately preview and confirm `fund()`.

No second transaction starts automatically. Approval success does not mean funding
success. Revocation is available after intake closes or the request terminates,
even without sufficient balance to fund; it does not cancel an already funded job.
Native gas balance is not treated as the ERC-20 budget balance.

An executor submits a proposed approach, acceptance agreement and 1-8 ordered
milestones, each with readable requirements, a positive six-decimal gross amount
and a 1-2160-hour delivery window. The sum cannot exceed the fixed request budget.
Canonical proposal/agreement JSON binds the request, brief, stage order, amounts
and delivery windows; its hashes and ordered schedule match the actual calldata.
Export the full document before signing: the text is not silently uploaded and
cannot be reconstructed from a commitment alone. Existing/withdrawn application
slots, organizer/fixed-Jury/protocol conflicts and closed intake are rejected.
Treasury payees may work as executors; that does not make them eligible independent
reviewers. Application submission requests no token approval or payment. Local gas
still applies; selection or payment is not guaranteed. The 3% fee is earned only
from accepted milestone gross, not applications, funding or refunds.

Each action saves its exact actor, request, calldata and application document to a
tab-scoped sessionStorage journal BEFORE opening the wallet. Storage failure blocks
the call. Unknown outcomes lock new actions for that request after reload. Recovery
is read-only and verifies original sender/target/calldata/zero native value, root
registration, canonical receipt and action-specific events/effects: exact allowance,
actual budget transfer, or the application's exact commitments and slot. A hash,
successful simulation or unrelated receipt is not success. There is no automatic
resend, manual nonce adjustment or automatic approval-to-funding continuation.
Closing/clearing the tab can remove the journal; keep the exported intent and inspect
wallet activity before restarting. File-import recovery is not implemented yet.

## Organizer/Jury Selection And Executor Acceptance

Direct request details now show a bounded page of six actual applications, including
withdrawn entries, proposal/agreement/schedule commitments, gross price and Jury
vote count. IDs remain bigint. Reads pin the block/hash and network; a failed page
is shown as unavailable, never as zero applications. Refresh also reads the connected
wallet's Jury eligibility and exact ballot. A ballot is irrevocable, including a
reject-all ballot; its contract encoding is candidate ID plus one, not a raw ID.

During intake, an applicant can withdraw their own live application but cannot
reclaim their permanent slot. After intake and before the exclusive selection
deadline, the Organizer may select directly, or fixed Jurors vote for one candidate.
Candidate `0` means reject all. Jury quorum uses the fixed full-roster threshold;
a separate permissionless execution call awards the winner or closes reject-all.
A vote alone does not award, and insufficient quorum stops before the wallet.

For a nonzero candidate, paste their canonical application document or import their
exported application intent JSON (maximum 1 MB). This is document inspection, NOT
importing a previous transaction journal to resend it. Preview verifies the full
readable proposal, agreement, ordered schedule and price against the actual candidate.
The form does not invent text from a hash or silently fetch an untrusted URL.
Selection/rejection reasons are exported and their exact commitment is signed.
Changing actor, eligibility, ballot, state, deadline or terms invalidates preflight.

An award atomically deploys and funds the selected escrow with the proposed price;
budget savings become separate organizer refund credit. Neither is an immediate
executor wallet payout. Recovery checks exact decision/award events, registered
escrow linkage, the real token transfer and funded escrow's agreement and executor.

Only the selected executor can accept or decline. Acceptance uses the actual selected
application, not the editable candidate ID. The readable agreement must match, the
escrow must be awaiting acceptance, and the deadline must not have passed. Preview
shows its configuration hash, acceptance deadline and fixed review/correction/start
windows. `accept(configurationHash)` starts the first delivery clock immediately.
Declining terminates the order and credits unapproved funds to its request sponsor;
it does not pay the executor. There is still no arbitration or guaranteed acceptance.

All six new actions share the same per-request before-wallet journal as funding
and applications. There are not two competing panels allowed to send concurrently.
Unknown ballot/award/acceptance results lock sending after reload and are recovered
read-only using exact sender, target, calldata, candidate/configuration, canonical
receipt and action-specific events. Receipt parsing filters the exact event name,
not every event emitted by the same contract. No automatic vote-to-award continuation.

## Milestone Delivery, Review And Fixed-Payee Settlement

Direct Organizer/Jury details include a separate delivery section. Reads pin the
canonical block, selected agreement/schedule, escrow configuration, current stage,
monotonic review ID, proof commitment, correction flag, all active deadlines and
fixed-payee credits. A Jury's reciprocal escrow, complete original roster,
strict-majority threshold and configuration-bound policy commitment must match.
Failed reads remain unavailable, never an invented zero credit.

Only the selected executor submits a proof before the exclusive delivery deadline.
The canonical `bert.v4.proof/1` document commits the request, escrow, stage, next
review ID and readable evidence. Export and share the full intent with reviewers;
no storage service is silently used and a hash cannot retrieve missing evidence.
Reviewers paste the canonical proof or import its exported intent, up to 1 MB.
Preview requires the exact current proof bytes/commitment and a readable reason.

The Organizer decides directly. A fixed Juror casts one irrevocable ballot for
that proof attempt; a separate permissionless execution applies the full-roster
quorum decision. Old proof documents cannot approve a corrected attempt. The
first rejection opens one correction window; another rejection terminates only
unapproved work. Decisions remain possible in the fixed grace period but not at
or after the final review deadline. There is no automatic approval on silence.

Approval creates executor and fee credits, not wallet transfers. The executor
must withdraw prior net credit before starting the next milestone; starting it
begins a new delivery clock. Anyone can relay a withdrawal, but the beneficiary
is fixed, not user-editable. Receipt recovery proves the actual USDC transfer.

Expired unfunded/intake/selection requests and active delivery deadlines have
explicit settlement previews. Deadline eligibility comes from the source block,
not the computer clock. Earlier accepted credits survive delivery termination.
Recognizing the terminated delivery refund as request credit and withdrawing the
request's organizer credit are separate actions. Community-policy refunds are not
treated as direct human-organizer claims; this panel is direct-request-only.

Only newly earned accepted-stage fees can be collected through the canonical
router, including when a third party already relayed the escrow credit. Forwarding
is separate and limited to recorded pending revenue across that router, always
to its fixed Treasury. Donations are not fabricated as earned revenue. The fee is
3% of cumulative accepted gross, with cumulative floor rounding, not 20% of a V2.4
fee or an extra charge above the prefunded budget.

Every delivery action uses the SAME per-request before-wallet journal, actor/
network checks, fresh simulation and unknown-outcome lock as selection/funding.
No second transaction starts automatically. Read-only recovery requires exact
sender/target/calldata, canonical receipt, original registered child, review/
milestone identity and action-specific events or transfers. Changed proof text,
reason, recipient or an unrelated hash cannot become confirmation. Downloaded
proof import is document inspection, not recovery-journal import or resubmission.

## Explicit Configuration

Leave all five values blank until a reviewed test deployment is available:

```dotenv
NEXT_PUBLIC_V4_CHAIN_ID=
NEXT_PUBLIC_V4_REVENUE_REGISTRY_ADDRESS=
NEXT_PUBLIC_V4_COMMUNITY_REGISTRY_ADDRESS=
NEXT_PUBLIC_V4_TOKEN_ADDRESS=
NEXT_PUBLIC_V4_TREASURY_ADDRESS=
```

Registry, chain ID, token and Treasury are required together. Community registry
is optional for Organizer/Jury inspection; selecting an unconfigured Community
directory returns an explicit error. No root addresses are accepted from URLs.
Do not copy a V2 Pool or V3 Factory address into the V4 registry variables.

Supported read chains are Arc Testnet (`5042002`) and local Hardhat (`31337`).
The configured V4 chain must match the app's selected read network. Mainnet,
partial configurations, zero addresses and malformed addresses fail closed.
Restart the dev server or rebuild after changing public environment variables.
Public V4 roots have not yet been published in the release configuration.

## Read Integrity And Trust Limits

The reader checks the RPC chain and pins all contract/code reads in a snapshot
to one numbered block. It rechecks that block hash and network before returning.
This detects an observed reorg/change, not a malicious RPC returning consistent
false data. The UI shows the source block and chain; it does not claim finality.

Configured roots must have code and agree on token, Treasury, reciprocal router,
300 bps fee and six token decimals. The complete bounded beneficiary roster,
shares, commitment and review-conflict list must agree. Child registry ownership,
Community policy linkage and escrow executor/authority/schedule are checked too.
Matching getters and nonempty code are consistency checks, NOT authenticated
runtime bytecode or an independent security audit. Local creation/actions add
the explicit runtime pins described above. Public financial actions are still
disabled; a local runtime pin is not a reviewed public release manifest.

RPC errors, invalid enums/tuples, missing code and incompatible roots never become
empty lists or zero balances. Directory row failures are displayed alongside
confirmed rows. Actual zero entries require a successful count read. Custody
shortfalls remain visible; accounting inconsistencies reject the detail snapshot.
Pagination and roster/milestone bounds prevent unbounded full-history scans.

The 3% V4 fee is withheld only from accepted milestone gross. Applications and
refunds have no fee. This is not the V2.4 Treasury share rule. No arbitration,
objective quality guarantee, related-wallet detection, equity or APY is promised.

## Community Consent, Sponsor Funding And Electorate Setup

This is the first slice of client stage 3, not completion of the Community client.
`/v4/requests/community/:id` resolves the canonical policy, underlying request,
consent and historical membership from the recorded origin. It independently
recomputes policy/consent/Treasury-conflict commitments, checks the complete
historical population and distinguishes provisional eligibility from voting
permission. No current-member list replaces the historical snapshot.

Local writes require chain 31337 and all four reviewed runtime pins:

- `NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH`: revenue registry.
- `NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH`: token.
- `NEXT_PUBLIC_V4_COMMUNITY_RUNTIME_HASH`: Community registry.
- `NEXT_PUBLIC_V4_ORIGIN_RUNTIME_HASH`: snapshot Community origin.

These are reviewed full deployed-runtime hashes including immutables, not hashes
learned from an arbitrary RPC to authorize spending. Public writes remain disabled.

## Arc Release Guard (5 December 2026)

`src/lib/v4-release-manifest.ts` contains the verified 11 December infrastructure.
The owner separately approved `publicWritesApproved: true` on 12 December for the
main-site Arc Testnet client. Exporting a manifest alone never gives that approval.
Arc signing cannot be enabled by env addresses, runtime env values, matching getters
or RPC-returned bytecode. Local behavior remains unchanged.

The implemented Arc path requires an explicitly approved build-time manifest:
both registries, official USDC, existing Treasury, all 14 creation receipts/block
hashes/full runtime hashes, and the new Factory implementation/ProxyAdmin/owner.
Core's read-only `export-v4-client-release.mjs` generates this only from a fully
verified journal and always leaves `publicWritesApproved: false`. Review/install
and approval are separate source changes, not automatic export side effects.

All creation/application/selection/delivery intents and journal keys now bind the
actual reviewed chain. Before simulation and again before wallet submission, the
shared guard checks canonical birth blocks, runtime hashes and Factory slots at
the pinned block, then rechecks its hash/network. Existing consistency checks,
exact allowances, financial previews and before-wallet journals remain in place.
Proof caching is bounded to the client and canonical block; failed proofs are
evicted. Even cached proofs recheck the network and header.

Disabling new signatures retains parsing and read-only recovery for the installed
release. Recovery still authenticates code/provenance and exact receipts/effects;
it never resends, simulates a retry or declares success from an error message.
Mainnet is unsupported. Infrastructure deployment and Graph publication are
complete; public origin-Community onboarding, explorer verification and the native
delivery pilot remain separate acceptance gates. See the current readiness record.
The approval flag governs this client build, not contract permissions: it cannot
revoke old browser bundles, signed transactions or direct contract calls.

Each current Admin separately approves or revokes the exact terms/cutoff consent.
Preview and fresh preflight check Active status, expiry, fixed/current Admin quorum
and the captured role-incarnation nonce. Removing/readding an Admin invalidates
their earlier approval even when its boolean remains true. Funding supplies exactly
the required number of distinct current approved Admins, sorted by address.

Only the original human sponsor approves the exact policy budget and separately
funds the policy. A different nonzero allowance requires an explicit reset first;
unused allowance can also be revoked after consent expiry. Token approval alone
does not consume consent or transfer the budget. Funding atomically consumes consent
and transfers sponsor -> policy -> underlying request. This grants no spending
authority over Community Treasury custody, Member stakes or V2 reserves.

After intake closes, anyone can process the next 1-64 application slots. All
applicants count, including withdrawn, losing and non-member applicants. Historical
Members among them stay excluded for the entire order. No denominator is called
final until every slot is processed. The final threshold is strict majority of
the remaining entire cohort, with at least three approvals; too few independent
Members never creates a lower-quorum fallback or automatic payment.

The panel saves a tab-scoped exact intent before requesting the wallet. It uses
a synchronous submission lock, download/acknowledgements, fresh state simulation
and read-only recovery of the original transaction after an unknown result/reload.
Recovery checks canonical receipt/block, runtime pins, sender/target/calldata,
zero native value, exact consent events and both actual budget transfers, or the
exact processing cursor/exclusion count and final sealing event. It never resends
an uncertain action or selects a winner while processing exclusions.

Milestone ballots/execution, delivery and sponsor refund UI remain pending for Community orders.
No human-sponsor override of the ownerless Community policy is introduced.

### Community Executor Applications

Funded, open Community requests accept a readable approach, agreement and 1-8
ordered milestones during intake. Positive six-decimal gross amounts must total
no more than the fixed budget; each delivery window is 1-2160 hours. The full
canonical document is exported and checked against the actual underlying request,
brief and ordered calldata. No token approval or payment is requested.

Members, human sponsors and Treasury beneficiaries may propose work where the
underlying contract allows it, but are not independent voters for that order.
Every applicant remains excluded from selection and milestone voting after
complete processing, even after losing or withdrawing. Withdrawal uses only the
connected wallet's own live entry, and never frees its one application slot.
Neither action selects an executor, guarantees acceptance or pays for work.

These actions use the same before-wallet journal and send lock as Community
consent/funding. Fresh preflight rejects changed slots, deadlines or commitments.
Unknown outcomes survive reload and block repeat sends. Read-only recovery checks
the exact original transaction, canonical receipt, specific emitter/event, actual
application owner/ID/commitments and full ordered schedule; withdrawal also checks
that the original record is unchanged apart from its withdrawn flag.

### Community Draft Creation

`/v4/create/community` takes the full brief, exact gross USDC budget, Hub address,
explicit completed historical block, consent lifetime and fixed lifecycle windows.
It requires the same four reviewed local runtime pins. The authenticated origin
must resolve genuine membership history, the cutoff must be at/after history start
and strictly before the preview block, and at least three historical Members must
remain after deduplicating sponsor, router and all Treasury beneficiary conflicts.
These are initial independent Members, not a final electorate or selected winner.
Every subsequent applicant still needs complete exclusion processing after intake.

Preview pins reads to a canonical block, captures the current 1-64 Admin threshold
and rejects inactive Hubs, unsupported token/fee settings and consent expiry beyond
intake or 90 days. Fresh preflight checks the exact original deadlines, origin,
history, population, current Admin threshold and simulation without silently moving
the cutoff or extending a deadline. Neither the sponsor nor an arbitrary URL can
choose a different origin root. No Admin approval or USDC transfer is included in
creation; the underlying Organizer-mode kernel is controlled by the policy contract,
not the human sponsor.

The exported canonical readable brief and exact calldata/context are saved before
the wallet request. Unknown outcomes survive reload and lock repeated creation.
Read-only recovery requires original sender/directory/calldata/zero native value,
canonical receipt and the unique `CommunityRequestRegistered` event, then verifies
the real policy/underlying child, consent/cutoff/population/threshold and all request
terms (accounting for the policy-owned internal Organizer mode). It confirms an
unfunded draft, not permission to spend Community funds. Altered or malformed saved
intents fail closed. The separate Organizer/Jury form and connector are unchanged.

### Community Selection And Executor Agreement

Community details page through six actual applications, including withdrawn
entries and all proposal/agreement/schedule commitments. Tallies and the wallet's
irrevocable ballot are read from the Member policy, not its Organizer-mode child.
Unknown RPC responses are errors, never an empty page or zero votes. Page and
candidate IDs remain bigint. No candidate, including reject-all, is preselected.

Paste/import the full canonical application or its exported JSON intent, up to
1 MB. Preview verifies the actual underlying child, brief and complete ordered
agreement. A historical non-conflicted Member may vote once after complete
electorate sealing, in the fixed selection window and while the Hub is Active.
Candidate zero means reject all; it is explicit and requires a readable reason.
Withdrawn entries and the human sponsor's own application cannot be selected.
The protocol kernel may permit the sponsor to submit an entry, but the Community
policy will not award it. Treasury beneficiaries may propose work but cannot vote.

Execution is a separate permissionless action requiring the full sealed threshold,
at least three, never a majority only of turnout. Its fresh preview binds the
votes and aggregate digest; it cannot silently change to another decision.
Recovery proves the policy execution, matching child decision and, for an award,
the actual token transfer, registered escrow, executor, agreement and complete
selected schedule. A reject-all decision closes unused funding into refund credit,
not an immediate sponsor wallet transfer. An award is not an executor payout.

Only the selected executor may accept/decline an awaiting escrow. Acceptance
resolves the actual selected entry rather than the editable candidate ID, verifies
the readable agreement/schedule and fixed configuration/deadline, and starts the
first milestone clock. Decline terminates unapproved work into refund credit.
All four actions share the Community before-wallet journal and lock; unknown
outcomes survive reload and require exact read-only recovery, never a resend or
automatic vote-to-award continuation. There is still no built-in arbitration.

## ABI Provenance And Checks

After compiling the reviewed Core checkout, run:

```bash
node scripts/sync-v4-abis.mjs
node scripts/sync-v4-abis.mjs --check
node --test scripts/v4-read.test.mjs scripts/v4-create.test.mjs scripts/v4-actions.test.mjs scripts/v4-delivery.test.mjs scripts/v4-community.test.mjs
npm test
npm run typecheck
npm run lint
npm run build
```

For an unconfigured loopback preview, run `node scripts/v4-ui-smoke.mjs` with
`PREVIEW_URL` pointing to its local URL (default `http://127.0.0.1:3034`). It checks
desktop/mobile layouts, hydration, tabs, explicit unconfigured states and invalid
routes, blocks external services and signing/write RPC methods, and saves its
report/screenshots under ignored `.e2e-results/v4-client/`. It does not configure
or connect a wallet.

`BERT_CORE_PATH` can explicitly select another Core checkout. Synchronization
copies eight compiled ABIs (including the milestone Jury policy and Community
consent), records their SHA-256 values and extracts enum order
from the Solidity sources. It neither deploys nor invents contract addresses.
Compile Core first; ABI synchronization itself is not a source/build audit.

Unit tests use an explicitly isolated synthetic RPC fixture, including a real
ABI encode/decode round trip for every contract read in all three decision modes.
Fixture records are never imported by the app and
are NOT evidence of a native-chain or wallet E2E run. No mock directory is used
as a fallback when a real read fails.

Verification on 3 December after adding draft creation: 217 frontend tests pass
(27 V4), TypeScript and scoped V4 lint pass. Desktop/mobile unconfigured browser
smoke also covers the editable-but-disabled creation form. The native local
browser rehearsal passes Organizer/Jury draft creation, wallet rejection, lost
broadcast result, reload, wrong-hash rejection and exact-intent recovery without
a duplicate or token allowance/transfer. Its test wallet is not real MetaMask.
Evidence: `.e2e-results/v4-client/native-creation-report.json`. The production
build passes with `npx next build --webpack`. Default Turbopack fails locally
because this worktree's shared `node_modules` symlink points outside its detected
root; no production Next configuration is changed to conceal that limitation.
The build retains the existing MetaMask optional React Native storage warning.
Full-repository lint remains blocked by a pre-existing `prefer-const` error in
`subgraph/src/revenue-mapping.ts` and reports other existing warnings; V4 does not
change or suppress those findings. The complete Core EVM/coverage/Slither suites
were not rerun; the isolated native-contract browser scenario is narrower evidence,
not a full V4 lifecycle, real MetaMask or public-chain acceptance run.

Verification on 4 December after adding funding/applications: 226 frontend tests
pass (36 V4), TypeScript and scoped V4 TypeScript/TSX lint pass. The ABI provenance
check still matches six compiled Core contracts. The webpack production build
passes; the existing full-repository lint/Turbopack limitations above remain.
The native local browser scenario also confirms allowance reset, exact approval
without automatic funding, lost approval response/reload/read-only recovery,
wallet rejection followed by an explicit funding retry, actual USDC budget transfer,
over-budget application rejection before signing, and a two-milestone application
with lost-response recovery and no duplicate or applicant token payment.
Mobile 390px coverage includes filling the two-stage form, submission and recovery;
the unconfigured desktop/mobile smoke also passes against the fresh production build.
Evidence: `.e2e-results/v4-client/native-funding-applications-report.json` and the
creation report. These use mock USDC and an injected TEST wallet, not real MetaMask
or public Arc. Contract security/coverage suites were not rerun by this client work.

The subsequent selection/acceptance slice adds 11 regression cases: 237 frontend
tests pass (47 V4), TypeScript/scoped TSX lint/webpack build pass, and the fresh
unconfigured desktop/mobile production smoke passes. The local native contest run
confirms two-of-three Jury ballots, quorum rejection before signing, separate award
with an actual 900 USDC escrow transfer and 100 USDC organizer savings credit,
tampered agreement rejection, lost ballot/acceptance response recovery after reload,
Organizer award and executor decline. Test fixture setup for the additional Organizer
funding/application is explicitly separated from its browser-driven decisions.
Reject-all and application withdrawal have regression coverage, not an asserted
browser run. Evidence: `.e2e-results/v4-client/native-contest-report.json`.
This closes local client stage 1 of the six-stage remaining plan, not the complete
V4 lifecycle, Community client, indexers, independent audit or public rollout.

Stage 2 verification on 4 December: 250 frontend tests pass (60 V4, including
13 delivery regression cases), TypeScript/scoped TS/TSX lint/webpack build and the
fresh unconfigured desktop/mobile production smoke pass. Seven ABI hashes match
the compiled Core artifacts. Existing full-repository lint, optional MetaMask
storage warning and default Turbopack limitations above are unchanged.

The native local browser scenario adds 21 confirmed delivery/settlement receipts:
declined Organizer refund collection and actual fixed-payee withdrawal; proof
submission with lost-response/reload/wrong-hash recovery; two Jury reject ballots
and separate correction execution; corrected proof with a new review ID and
obsolete-proof rejection before signing; two-of-three approvals/execution; the
first 400 gross stage vests 388 executor/12 fee without an immediate wallet payment;
actual executor withdrawal (also recovered after response loss), separate fee
collection and actual fixed-Treasury forwarding; explicit next-stage start; final
500 gross stage and settlement. Final balances: 873 mock USDC to executor, 27 to
Treasury, zero escrow balance and outstanding credits. Mobile 390px has no
horizontal overflow and no page errors. Evidence:
`.e2e-results/v4-client/native-delivery-report.json` and `native-delivery-mobile.png`.

Direct Organizer milestone review, second/terminal rejection, the four delivery
expiry boundaries and contest expiry have regression coverage, not an asserted
browser run in this slice. Dedicated final client QA must expand those browser
branches and all Community workflows. The existing extra Organizer intake setup
is still fixture-driven, not claimed browser creation/funding/application coverage.
All native evidence uses an injected TEST wallet and mock USDC on the owned chain
31337, not real MetaMask, native Arc USDC or public acceptance. Core coverage and
Slither were not rerun. No public transactions, dependency changes or Git publication.
Stage 2 is a locally verified client candidate, not all six stages or a V4 release.

Stage 3 setup verification on 4 December: 261 frontend tests pass (71 V4,
including 11 Community setup cases). TypeScript/scoped TS/TSX lint, eight ABI
provenance checks, webpack build and fresh unconfigured desktop/mobile smoke pass.
The existing full-lint/Turbopack and optional MetaMask storage limitations remain.

`node scripts/e2e/v4-community-local.mjs` owns a separate local node 18546 and
frontend 13001, restores generated Next type references and closes both afterward.
Its six browser-driven receipts cover two Admin approvals, separate exact token
approval and sponsor funding, then two bounded applicant-processing batches.
Lost approval/funding responses, reload, wrong-hash rejection and exact read-only
recovery pass. Funding transfers 1000 mock USDC while the existing 80 raw mock-token
units of Member stake custody remain untouched; policy balances/allowances are zero.
The withdrawn Member applicant remains excluded: eight historical Members become
seven eligible voters with threshold four only after both slots are processed.
Mobile 390px has no horizontal overflow or page errors. Evidence:
`.e2e-results/v4-community/native-community-setup-report.json` and
`community-setup-mobile.png`.

Factory/proxy/Hub/origin/snapshot/V4/consent/router/Treasury use compiled Core
contracts. Community/policy creation, eight memberships and executor application/
withdrawal are explicitly owned-node fixtures, not browser coverage of those forms.
The token, verifier and V2 reserve are mocks; the wallet is injected TEST EIP-1193,
not real MetaMask. No public Arc transactions, Solidity or dependency changes;
Core coverage/Slither were not rerun. This closes only the Community setup slice,
not stage 3, final client acceptance or a public V4 release.

Community creation verification on 4 December: 267 frontend tests pass (77 V4,
including six added creation cases). TypeScript/scoped TS/TSX lint, eight ABI checks,
webpack build and fresh desktop/mobile unconfigured smoke pass. The native Community
runner now creates the V4 policy through the browser rather than a fixture call,
then performs the six setup actions above: seven confirmed browser-driven receipts.
Invalid future cutoff fails before signing; wallet rejection leaves zero orders;
lost creation response/reload/wrong-hash/exact recovery creates exactly one order
with no token allowance, token event or budget transfer. Its subsequent Admin
consent/funding/complete-exclusion workflow still passes. The creation form and
recovery run at 390px. Evidence is the updated
`.e2e-results/v4-community/native-community-setup-report.json` and
`community-creation-mobile.png`.

V3 Community construction, eight memberships and executor application/withdrawal
remain explicit owned-node fixtures, not browser coverage of those forms. The
injected TEST wallet/mocks/local chain and no-public-acceptance limits remain.
No Solidity, dependency, real environment, Git publication or public transaction
changes; Core coverage and Slither were not rerun. Stage 3 remains in progress.

Community application verification on 4 December: 273 frontend tests pass (83 V4,
including six added application/withdrawal regression cases). Scoped lint, eight
ABI provenance checks, webpack production build and fresh desktop/mobile
unconfigured smoke pass; TypeScript is checked by that build. The native Community
runner now has ten confirmed browser-driven
receipts: creation, consent/funding, Member application/withdrawal, non-Member
application and complete exclusions. Both applications have two stages; overbudget
input is blocked before submission. Lost application and withdrawal responses,
reload, wrong-hash rejection and exact read-only recovery pass with no duplicates
or applicant token payment/approval. Only V3 construction/eight memberships remain
owned-node setup fixtures. Evidence: updated `native-community-setup-report.json`
and `community-application-mobile.png`; mobile 390px has no horizontal overflow.
This remains local 31337/mock USDC/injected TEST wallet, not MetaMask or public Arc
acceptance. Core coverage/Slither were not rerun. Stage 3 remains in progress.

Community selection/acceptance verification on 4 December: 281 frontend tests
pass (91 V4, eight added regression cases). TypeScript/scoped TS/TSX lint, eight
ABI provenance checks, webpack production build and fresh desktop/mobile
unconfigured smoke pass. The native Community rehearsal reaches 16 browser-driven
confirmed transactions, including four independent ballots, separate quorum
execution and selected-executor acceptance. It verifies insufficient-quorum
rejection before signing, permanent applicant exclusion, lost ballot/award/accept
response recovery after reload and wrong-hash rejection. Actual award: 800 mock
USDC to the registered escrow, 200 savings refund credit; executor receives no
wallet payout and the existing Community stake custody stays unchanged. Exact
acceptance starts the first delivery clock. Reject-all and executor decline are
regression-tested here, not claimed browser branches. Only V3 construction and
eight memberships remain setup fixtures; the wallet is injected TEST EIP-1193,
not real MetaMask. Evidence remains `native-community-setup-report.json` and
`community-setup-mobile.png`. No public sends, Core Solidity, environment,
dependency or Git publication changes. Core coverage/Slither were not rerun.
That earlier selection-only slice did not close stage 3; see the later delivery verification below.

### Community Delivery Verification - 4 December

The Community controller now includes proof submission/correction, historical
Member review, separate quorum execution, next-stage start, four expiry paths,
fixed executor withdrawals, cumulative original-human-organizer refunds and
earned-fee collection/forwarding. All use the existing before-wallet journal,
four runtime pins, fresh preflight and exact read-only recovery, not a second writer.
The fee-collection form explicitly resolves the underlying revenue-registry ID;
it must not assume that it equals the Community directory ID.

The native browser report now contains 42 confirmed UI receipts. Both delivery
stages, one correction, the new review ID, stale-proof rejection, four Member
ballots per decision and separate execution are exercised. Lost-response reload
recovery covers proof, votes/execution, executor withdrawal and sponsor refund.
Final actual MockUSDC settlement: 800 gross = 776 executor +24 Treasury; 200
unused award budget returned to the human sponsor. Escrow balance and outstanding
credits are zero; pre-existing Community membership custody remains 80 raw units.
This is the owned 31337 node with compiled contracts and an injected TEST wallet,
not real MetaMask, native Arc USDC or a public pilot. Unit regressions cover other
expiry/terminal-rejection/paused-Hub cases; the browser report does not claim each
of those separate branches. Core coverage and Slither were not rerun.

Local stage 3 functionality is complete. Remaining stages: 4 Graph/Console,
5 comprehensive client QA, 6 guarded public rollout/pilot/release. Information-page
and contract-reference work does not close these deployment or indexer gates.

Combined local verification after the information-page/metrics work: 301 frontend
regressions (100 V4 and 11 metric/page guards), TypeScript/webpack production build,
scoped lint and eight ABI checks pass. The information smoke checks 22 desktop/mobile
page-viewports with external services blocked; this checks unavailable-data UX, not
live Arc metrics or public Graph coverage. The separate unconfigured V4 smoke checks
directory/create/detail routes, exact bigint IDs and disabled public signing.
Core source reference now covers all 91 BERT Solidity source files; exact compiler
input/AST fingerprints and all generated relative links are checked separately.

Owner decision on 4 December: retain immutable V4 for the testnet candidate.
Reconsider retaining V4 and its upgrade architecture before mainnet; no proxy
migration is implemented or promised. Existing immutable orders cannot acquire
in-place upgradeability by changing the frontend or deploying a new version.

## Stage 4: Isolated Indexer And Console Candidate

`subgraph-v4` now has an independent schema, explicit three-root manifest generator,
five child templates and all 41 events from the eight reviewed ABIs. Requests,
applications, Community consent/electorate, escrow decisions/credits/refunds and
router fee forwarding retain exact transaction/log provenance. Child state is
read immediately on discovery; failed reads are incomplete, not invented zeros.
See [the indexer runbook](subgraph-v4/README.md).

The separate Console candidate adds `/requests` and `/api/v4`. No public V4 defaults
are assumed. It checks canonical block/hash, index identity, settlement decimals
and the displayed request's RPC fields; counters are explicitly observed-only.
V2/V3 indexers, generic Console explorers and public endpoints are unchanged.

Local verification commands:

```bash
node --test subgraph-v4/scripts/prepare.test.mjs
V4_GRAPH_ACCEPTANCE=1 node scripts/e2e/v4-community-local.mjs
```

The second command includes the Community browser settlement, actual Graph Node,
log reconciliation, a disposable reorg, clean replay and the real Console reader.
Read `.e2e-results/v4-community/v4-graph-acceptance.json` for the latest outcome.
A build or unit test alone does not close this integration check. This remains
local chain31337/mockUSDC/injected TEST wallet, not public Arc or real MetaMask.
`V4_GRAPH_CONTRACT_FIXTURE=1` runs a separate deterministic contract-only fixture
for Graph debugging; a passing result in that mode is not a browser acceptance.
Combined browser retries exposed a receipt-check timeout and a JavaScript error
after reload; repeatability remains an explicit stage5 QA item, not an all-green
claim based on a previously saved successful report.

5 December local stage4 acceptance passed in **contract-only** mode: all 62 actual
V4 logs match; one-block snapshot/revert/replacement removes the orphan request;
clean replay has a distinct deployment CID and identical entity/event state;
the actual Console reader verifies canonical hash and displayed request RPC state.
Settlement: 800 MockUSDC gross =776 executor +24 Treasury; 200 sponsor refund.
309 frontend/generator tests,27 Console/Treasury tests,8 ABI checks, Console
types/scoped lint/webpack build and unconfigured desktop/mobile smoke pass.
See [the dated scope and limits](subgraph-v4/LOCAL-ACCEPTANCE.md).
Stage4 foundation is locally accepted; stage5 comprehensive client QA and stage6
guarded public rollout/pilot/release remain open.

### Remaining Work

5December QA update: use the dedicated production-fixture mode for both native
runners, not dev/HMR. `V4_BROWSER_PRODUCTION=1` builds the existing isolated Next
distDir before `next start`; it does not rebuild another active preview. Playwright
expect timeouts are configured separately from page timeouts. Root Next TypeScript
excludes all AssemblyScript subgraph trees, including `subgraph-v4/**`.

Fresh Organizer/Jury production-browser runs pass lost-result/reload/exact recovery,
fixed two-of-three Jury selection, two-stage correction/completion and actual
873 executor +27 Treasury settlement. A new additional Organizer positive fixture
checks browser selection/acceptance/proof/direct review, lost review response,
separate fixed-payee withdrawal,400 gross=388 executor+12 Treasury and600 sponsor
savings refund. Its setup creation/funding/application are explicit owned-node
fixture calls, not claimed browser actions; initial Organizer/Jury creation still
uses the original UI scenarios. Report:`native-organizer-delivery-report.json`.

Fresh Community production UI passed twice (42 receipts/errors[]); the second
run also passed real Graph Node/Console,63log reconciliation, actual one-block
rollback and distinct-CID clean replay. The first run's Graph portion was blocked
by unavailable Docker and is not counted as a Graph pass. Earlier dev/HMR parse
errors were not reproduced in production runs; their root cause is not declared
universally fixed. See `subgraph-v4/LOCAL-ACCEPTANCE.md`.

Public rollout preparation now lives in Core `docs/V4-CONTROLLED-ROLLOUT.md`:
14 journaled new-contract creations, new snapshot Factory/ProxyAdmin owner approved,
exact receipt/runtime checks and unknown-result recovery. No old Factory/Pool
mutation. This does **not** enable public writes. Arc signing still requires a
reviewed release/provenance guard, and origin-authenticated Community creation
needs its own usable setup route. Public Graph roots, native-USDC pilot,
explorer verification and release remain unperformed.

- Reviewed public deployment provenance; public creation/funding/applications remain disabled.
- Human-readable committed brief/schedule presentation and role-specific actionable UX.
- Native Arc/public-service pilot across the three modes; the accepted bounded
  local matrix and observed-only Graph do not prove complete public history.
- Reviewed Arc signing guard and origin-authenticated Community setup route,
  then guarded public deployment, indexer/Console configuration and release.

Bounded local stage5 client acceptance is recorded in Core `docs/V4-CLIENT-QA.md`.
Public V4 rollout, public indexer, Console release and native-USDC acceptance
remain open; they are not established by local MockUSDC/browser evidence.

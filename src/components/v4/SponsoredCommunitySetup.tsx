"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig, usePublicClient, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { formatUnits, getAddress, type Hex } from "viem";
import { defaultChain } from "@/lib/web3";
import { v4WriteAccess } from "@/lib/v4-release";
import { errorDescription } from "@/lib/transaction-status";
import type { V4Deployment } from "@/lib/v4-config";
import type { ActionClient, ApplicationInput } from "@/lib/v4-actions";
import { CommunityApplicationForm } from "./CommunityApplicationForm";
import { CommunityContest } from "./CommunityContest";
import { SponsoredDeliveryPanel } from "./SponsoredDeliveryPanel";
import { deliveryCall, communityDeliveryLabels as deliveryLabels, isDeliveryKind, parseDeliveryIntent, prepareDelivery, recheckDelivery, recoverDelivery, type DeliveryInput, type DeliveryIntent, type DeliveryPlan } from "@/lib/v4-delivery";
import { communityCall, communityLabels, parseCommunityIntent, prepareCommunitySetup, readCommunitySetup, recheckCommunitySetup, recoverCommunitySetup, type CommunityInput, type CommunityIntent, type CommunityPlan } from "@/lib/v4-community";
import styles from "./sponsored.module.css";

const localPins = {
  registry: process.env.NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH, token: process.env.NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH,
  community: process.env.NEXT_PUBLIC_V4_COMMUNITY_RUNTIME_HASH, origin: process.env.NEXT_PUBLIC_V4_ORIGIN_RUNTIME_HASH,
};
const subscribe = (notify: () => void) => {
  window.addEventListener("bert-v4-community-journal", notify); window.addEventListener("storage", notify);
  return () => { window.removeEventListener("bert-v4-community-journal", notify); window.removeEventListener("storage", notify); };
};
const hydrationSubscribe = () => () => {};
type Phase = "editing" | "preparing" | "ready" | "signature" | "submitted" | "unknown" | "confirmed" | "rejected" | "reverted";
type SavedIntent = CommunityIntent | DeliveryIntent;
type SavedPlan = CommunityPlan | DeliveryPlan;
function deliveryIntent(value: SavedIntent): value is DeliveryIntent { return isDeliveryKind(value.kind); }

export function SponsoredCommunitySetup({ deployment, id, onConfirmed }: { deployment: V4Deployment; id: bigint; onConfirmed: () => void }) {
  const access = v4WriteAccess(deployment, defaultChain.id, localPins), pins = access.pins;
  const client = usePublicClient({ chainId: defaultChain.id }), wallet = useAccount(), config = useConfig(), writer = useWriteContract();
  const queries = useQueryClient();
  const [approvers, setApprovers] = useState(""), [batch, setBatch] = useState("64");
  const [phaseState, setPhase] = useState<Phase>("editing"), [error, setError] = useState(""), [outcome, setOutcome] = useState("");
  const [plan, setPlan] = useState<SavedPlan | null>(null), [currentIntent, setIntent] = useState<SavedIntent | null>(null);
  const [hash, setHash] = useState<string | undefined>(), [saved, setSaved] = useState(false), [checked, setChecked] = useState(false);
  const lock = useRef(false), hydrated = useSyncExternalStore(hydrationSubscribe, () => true, () => false);
  const key = `bert:v4:community:${deployment.chainId}:${deployment.communityRegistry?.toLowerCase()}:${id}`;
  const raw = useSyncExternalStore(subscribe, () => {
    try { return sessionStorage.getItem(key); } catch { return "storage-unavailable"; }
  }, () => null);
  let restored: SavedIntent | null = null, savedHash = "", journalError = "";
  if (raw) {
    try {
      const value = JSON.parse(raw); restored = isDeliveryKind(value.intent?.kind) ? parseDeliveryIntent(value.intent, deployment) : parseCommunityIntent(value.intent, deployment);
      if (deliveryIntent(restored) ? restored.directory !== "community" || restored.requestId !== id.toString() : restored.id !== id.toString()) throw new Error("Saved Community intent belongs to another directory ID.");
      savedHash = typeof value.hash === "string" ? value.hash : "";
    } catch (error) { journalError = errorDescription(error).message; }
  }
  const phase = phaseState === "editing" && raw !== null ? "unknown" : phaseState;
  const busy = phase === "preparing" || phase === "signature" || phase === "submitted";
  const locked = busy || phase === "unknown";
  const intent = currentIntent ?? restored, recoveryHash = hash ?? savedHash;
  const writable = access.enabled && Boolean(pins.registry && pins.token && pins.community && pins.origin);
  const enabled = hydrated && writable && client && wallet.address && wallet.chainId === deployment.chainId && !locked && phase !== "ready";
  const query = useQuery({
    queryKey: ["v4-community-setup", deployment, id.toString(), wallet.address],
    queryFn: () => readCommunitySetup(client as unknown as ActionClient, deployment, id, wallet.address),
    enabled: Boolean(client), retry: false, staleTime: 15_000,
  });
  const s = query.data;
  function account() {
    const active = getAccount(config);
    if (!writable || !active.address || active.chainId !== deployment.chainId) throw new Error("Connect to the reviewed Community deployment network.");
    return getAddress(active.address);
  }
  function persist(value: SavedIntent, tx = "") {
    sessionStorage.setItem(key, JSON.stringify({ intent: value, hash: tx }));
    window.dispatchEvent(new Event("bert-v4-community-journal"));
  }
  async function prepare(kind: CommunityInput["kind"], application?: ApplicationInput, decision?: CommunityInput) {
    if (!client || locked || lock.current) return;
    lock.current = true; setPhase("preparing"); setError(""); setOutcome(""); setPlan(null); setIntent(null); setHash(undefined); setSaved(false); setChecked(false);
    try {
      const who = account();
      const value = await prepareCommunitySetup(client as unknown as ActionClient, deployment, id, who, pins, { kind, approvers, batch, application, ...decision });
      if (account() !== who) throw new Error("Wallet changed during Community preview.");
      setPlan(value); setPhase("ready");
    } catch (error) { setError(errorDescription(error).message); setPhase("editing"); }
    finally { lock.current = false; }
  }
  async function prepareMilestone(input: DeliveryInput) {
    if (!client || locked || lock.current) return;
    lock.current = true; setPhase("preparing"); setError(""); setOutcome(""); setPlan(null); setIntent(null); setHash(undefined); setSaved(false); setChecked(false);
    try {
      const who = account();
      const value = await prepareDelivery(client as unknown as ActionClient, deployment, id, who, pins, input, "community");
      if (account() !== who) throw new Error("Wallet changed during Community milestone preview.");
      setPlan(value); setPhase("ready");
    } catch (error) { setError(errorDescription(error).message); setPhase("editing"); }
    finally { lock.current = false; }
  }
  async function confirm(value: SavedIntent, tx: Hex) {
    if (!client) throw new Error("Original Community read network unavailable.");
    if (deliveryIntent(value)) {
      const result = await recoverDelivery(client as unknown as ActionClient, deployment, value, tx, pins);
      setIntent(value); sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-community-journal"));
      setPhase(result.status === "reverted" ? "reverted" : "confirmed");
      setOutcome(result.status === "reverted" ? "Matching Community delivery transaction reverted. No successful effect asserted." : `Community delivery confirmed: ${deliveryLabels[value.kind]}. Review approval creates credits, not an automatic wallet payment; fixed-payee transfers are verified separately.`);
      void queries.invalidateQueries({ queryKey: ["v4-delivery"] }); void query.refetch(); onConfirmed();
      return;
    }
    const result = await recoverCommunitySetup(client as unknown as ActionClient, deployment, value, tx, pins);
    setIntent(value);
    sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-community-journal"));
    if (result.status === "reverted") { setPhase("reverted"); setOutcome("Matching Community transaction reverted. No successful effect is asserted."); }
    else {
      setPhase("confirmed");
      setOutcome(value.kind === "community:fund" ? "Community funding confirmed: current Admin consent consumed and actual sponsor-to-policy-to-request transfers verified." : value.kind === "community:allow" ? "Exact policy allowance confirmed. The Community request is NOT funded yet." : value.kind === "community:reset" ? "Policy allowance reset confirmed. No budget was transferred." : value.kind === "community:process" ? "Next applicant exclusions confirmed onchain. Check whether the complete electorate is now sealed; no winner was selected." : value.kind === "community:approve" ? "Your exact Community terms approval is confirmed for this Admin role incarnation. No funds moved." : "Your unused Community consent approval was revoked onchain.");
      if (value.kind === "community:apply") setOutcome(`Community application #${result.applicationId} confirmed. No USDC payment or selection is asserted. This wallet must be excluded from this order's voting.`);
      if (value.kind === "community:withdraw") setOutcome("Community application withdrawal confirmed. The slot stays used and this wallet remains excluded from the order's voting.");
      if (value.kind === "community:vote") setOutcome("Community selection ballot confirmed. Your vote is final; a separate quorum execution is required. No funds paid to the executor.");
      if (value.kind === "community:executeSelection") setOutcome("Community selection execution confirmed. Award funding or reject-all closure verified; no executor wallet payout is asserted.");
      if (value.kind === "community:accept") setOutcome("Community agreement acceptance confirmed. The first milestone delivery clock has started; no payment is asserted.");
      if (value.kind === "community:decline") setOutcome("Community agreement decline confirmed. Unapproved funds become sponsor refund credit, not an executor payment.");
      void query.refetch(); onConfirmed();
      void queries.invalidateQueries({ queryKey: ["v4-delivery"] });
    }
  }
  async function send() {
    if (!client || !plan || phase !== "ready" || !saved || !checked || lock.current) return;
    lock.current = true; setError("");
    let requested = false, broadcastHash: Hex | undefined;
    try {
      if (account() !== plan.intent.account) throw new Error("Wallet differs from the reviewed actor.");
      if (deliveryIntent(plan.intent)) await recheckDelivery(client as unknown as ActionClient, deployment, plan as DeliveryPlan, pins);
      else await recheckCommunitySetup(client as unknown as ActionClient, deployment, plan as CommunityPlan, pins);
      if (account() !== plan.intent.account) throw new Error("Wallet changed during Community preflight.");
      persist(plan.intent); setIntent(plan.intent); setPhase("signature"); requested = true;
      broadcastHash = await writer.writeContractAsync(deliveryIntent(plan.intent) ? deliveryCall(plan.intent) : communityCall(plan.intent));
      setHash(broadcastHash); persist(plan.intent, broadcastHash); setPhase("submitted");
      await client.waitForTransactionReceipt({ hash: broadcastHash, confirmations: 1, timeout: 60_000 });
      await confirm(plan.intent, broadcastHash);
    } catch (error) {
      const info = errorDescription(error); setError(info.message);
      if (!requested) { setPlan(null); setPhase("editing"); }
      else if (info.rejected && !broadcastHash) { sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-community-journal")); setPhase("rejected"); }
      else setPhase("unknown");
    } finally { lock.current = false; }
  }
  function download() {
    const value = plan?.intent ?? intent; if (!value) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ intent: value }, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `bert-v4-${value.kind.replace(":", "-")}-intent.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function recover() {
    if (!intent || lock.current) return;
    lock.current = true; setError("");
    try { await confirm(intent, recoveryHash as Hex); }
    catch (error) { setError(errorDescription(error).message); setPhase("unknown"); }
    finally { lock.current = false; }
  }
  return <section className={styles.panel} aria-label="Community setup actions">
    <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Community / exact Admin consent</p><h2>Agree the terms. Fund separately.</h2></div><button type="button" className={styles.button} disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh Community setup</button></div>
    <p>The human sponsor funds this order. Admin consent grants no access to the Community Treasury, Member stakes or V2 reserves. It is not a Member vote, winner selection or promise of payment.</p>
    {!writable && <p className={styles.source}>{access.reason}</p>}
    {query.isFetching && <p role="status">Reading exact consent and historical membership…</p>}
    {query.error && <pre role="alert" className={styles.error}>{query.error.message}</pre>}
    {s && !query.error && <>
      <dl className={styles.terms}>
        <dt>Confirmed block / Community status</dt><dd>{s.block.toString()} / {["Active", "Paused", "Archived"][Number(s.status)]}</dd>
        <dt>Exact request policy commitment</dt><dd className={styles.hash}>{s.policyHash}</dd>
        <dt>Exact Admin consent commitment</dt><dd className={styles.hash}>{s.consentHash}</dd>
        <dt>Current threshold / required by this consent</dt><dd>{s.adminThreshold.toString()} / {s.required.toString()}</dd>
        <dt>Consent expires (exclusive, UTC)</dt><dd>{new Date(Number(s.expiresAt) * 1000).toISOString()}</dd>
        <dt>Consent / funding</dt><dd>{s.consumed ? "Consumed" : "Not consumed"} / {s.funded ? "Funded" : "Not funded"}</dd>
        <dt>Your Admin approval</dt><dd>{!s.actorState ? "Connect to inspect" : !s.actorState.approved ? "Not approved" : s.actorState.admin && s.actorState.roleNonce === s.actorState.approvalNonce ? "Current role incarnation" : "Obsolete or removed Admin; does not count"}</dd>
        <dt>Historical population / excluded addresses</dt><dd>{s.original.toString()} / {s.excluded.toString()}</dd>
        <dt>Final eligible population / threshold</dt><dd>{s.row.community!.sealed ? `${s.row.community!.population} / ${s.row.community!.threshold}` : "Pending complete applicant processing. No voting permission."}</dd>
        <dt>Your historical eligibility</dt><dd>{s.actorState ? s.actorState.provisionalEligible ? s.row.community!.sealed ? "In the frozen electorate; phase and prior-ballot checks still apply" : "Provisional until electorate sealing and phase checks" : "Not eligible for this snapshot/order" : "Connect to inspect"}</dd>
        <dt>Your executor application slot</dt><dd>{!s.actorState ? "Connect to inspect" : s.actorState.applicationId === 0n ? "Not used" : `#${s.actorState.applicationId} / ${s.actorState.application?.withdrawn ? "Withdrawn; slot remains used" : s.row.selectedApplication === s.actorState.applicationId ? `Selected; delivery ${s.delivery?.status ?? "unavailable"}. Payments are separate.` : s.row.selectedApplication > 0n ? "Not selected" : "Submitted; selection and payment are separate"}`}</dd>
        <dt>Policy approval spender</dt><dd className={styles.address}>{s.row.address}</dd>
        <dt>Sponsor token balance / current policy allowance</dt><dd>{formatUnits(s.balance, 6)} / {formatUnits(s.allowance, 6)} USDC</dd>
      </dl>
      <div className={styles.tabs}>
        <button type="button" className={styles.button} disabled={!enabled || !s.actorState?.admin || s.consumed} onClick={() => void prepare("approve")}>Preview Admin consent approval</button>
        <button type="button" className={styles.button} disabled={!enabled || !s.actorState?.approved || s.consumed} onClick={() => void prepare("revoke")}>Preview revoke my consent</button>
      </div>
      <fieldset disabled={locked || phase === "ready"} className={styles.formGrid}>
        <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor={`v4-admin-witness-${id}`}>Approved current Admin addresses</label><textarea id={`v4-admin-witness-${id}`} rows={4} maxLength={10000} value={approvers} onChange={(event) => setApprovers(event.target.value)} /></div>
      </fieldset>
      <p className={styles.source}>Supply exactly {s.required.toString()} distinct approvers. Preview sorts the bounded witness and verifies current roles AND captured role nonces. Removal/readdition invalidates the old approval. Approving tokens does not consume consent or fund anything; fund separately after exact approval.</p>
      <div className={styles.tabs}>
        <button type="button" className={styles.button} disabled={!enabled || !wallet.address || getAddress(wallet.address) !== s.row.organizer || s.funded} onClick={() => void prepare("funding")}>Preview Community funding step</button>
        <button type="button" className={styles.button} disabled={!enabled || !wallet.address || getAddress(wallet.address) !== s.row.organizer} onClick={() => void prepare("revokeAllowance")}>Preview revoke policy allowance</button>
      </div>
      <label className={styles.formLabel}>Applicant exclusion batch (1-64)<input value={batch} disabled={locked || phase === "ready"} inputMode="numeric" onChange={(event) => setBatch(event.target.value)} /></label>
      <p>Processed {s.row.community!.processed.toString()} / {s.row.applications.toString()} applicants. Every applicant stays excluded, including withdrawn and losing applicants. No shortlist can skip them; fewer than three independent Members never lowers quorum below three.</p>
      <button type="button" className={styles.button} disabled={!enabled || !s.funded || s.row.community!.sealed || s.timestamp < s.row.applicationDeadline} onClick={() => void prepare("process")}>Preview applicant exclusions</button>
      <section className={styles.panel} aria-label="Community executor intake">
        <h2>Executor applications</h2>
        {s.funded && s.row.status === 1 && s.timestamp < s.row.applicationDeadline && s.actorState?.applicationId === 0n
          ? <CommunityApplicationForm disabled={!enabled} onPreview={(application) => void prepare("apply", application)} />
          : <p>{s.actorState?.applicationId ? "Your application slot is already used, even if withdrawn. You cannot submit again for this order." : "Connect during funded application intake to propose a solution. Intake deadlines stay fixed."}</p>}
        {s.actorState?.application && <><p className={styles.address}>Application #{s.actorState.applicationId.toString()}: {formatUnits(s.actorState.application.price, 6)} USDC gross.</p><details><summary>My onchain application commitments</summary><p className={styles.hash}>Proposal: {s.actorState.application.proposalHash}</p><p className={styles.hash}>Agreement: {s.actorState.application.agreementHash}</p><p className={styles.hash}>Schedule: {s.actorState.application.scheduleHash}</p></details><button type="button" className={styles.button} disabled={!enabled || s.actorState.application.withdrawn || s.row.status !== 1 || s.timestamp >= s.row.applicationDeadline} onClick={() => void prepare("withdraw")}>Preview withdraw Community application</button></>}
      </section>
      {client && <CommunityContest key={`${s.block}:${wallet.address}`} client={client as unknown as ActionClient} deployment={deployment} id={id} actor={wallet.address} disabled={!enabled} onPreview={(input) => void prepare(input.kind, undefined, input)} />}
      <SponsoredDeliveryPanel deployment={deployment} id={id} actor={wallet.address} disabled={!enabled} directory="community" onPrepare={(input) => void prepareMilestone(input)} />
    </>}
    {plan && <div className={styles.notice}><div><h3>Review: {deliveryIntent(plan.intent) ? deliveryLabels[plan.intent.kind] : communityLabels[plan.intent.kind]}</h3><p>{plan.intent.kind === "community:apply" || plan.intent.kind === "community:withdraw" ? "Proposed gross, not a payment" : "Amount"}: {formatUnits(plan.amount, 6)} USDC. No extra native value.</p><p className={styles.address}>Actor: {plan.intent.account}<br />Target: {plan.intent.target}<br />Underlying request: {plan.intent.request}</p><details open><summary>Exact action, terms and historical snapshot</summary><pre className={styles.document}>{JSON.stringify(JSON.parse(plan.intent.document), null, 2)}</pre></details>
      {JSON.parse(plan.intent.document).input.document && <details open><summary>Readable proposal and ordered milestone agreement</summary><pre className={styles.document}>{JSON.stringify(JSON.parse(JSON.parse(plan.intent.document).input.document), null, 2)}</pre></details>}
      {JSON.parse(plan.intent.document).proof && <details open><summary>Readable milestone evidence</summary><pre className={styles.document}>{JSON.stringify(JSON.parse(JSON.parse(plan.intent.document).proof), null, 2)}</pre></details>}
      <button type="button" className={styles.button} onClick={download}>Download Community intent</button>
      <label className={styles.check}><input type="checkbox" disabled={locked} checked={saved} onChange={(event) => setSaved(event.target.checked)} />I saved this Community intent.</label>
      <label className={styles.check}><input type="checkbox" disabled={locked} checked={checked} onChange={(event) => setChecked(event.target.checked)} />{deliveryIntent(plan.intent) ? "I checked the exact terms, live proof/review ID, full-electorate quorum, deadline and fixed payee. Approval creates credits, not automatic payment; there is no built-in arbitration." : plan.intent.kind === "community:apply" || plan.intent.kind === "community:withdraw" ? "I checked the exact terms, request, gross schedule and permanent voting exclusion. Applying or withdrawing is not selection, payment or a reusable application slot." : ["community:vote", "community:executeSelection", "community:accept", "community:decline"].includes(plan.intent.kind) ? "I checked the exact terms, selected agreement, full-electorate quorum and fixed deadlines. Ballots are final; acceptance starts delivery. There is no automatic payout or built-in arbitration." : "I checked the exact terms, cutoff, actor, spender and current Admin witness. Approval is not funding or a Member decision."}</label>
      {phase === "ready" && <div className={styles.tabs}><button type="button" className={styles.button} disabled={!saved || !checked} onClick={() => void send()}>{deliveryIntent(plan.intent) ? deliveryLabels[plan.intent.kind] : communityLabels[plan.intent.kind]}</button><button type="button" className={styles.button} onClick={() => { setPlan(null); setPhase("editing"); }}>Edit / refresh Community action</button></div>}
    </div></div>}
    <div className={styles.disclosure} aria-live="polite"><div><h3>Community action status</h3><p>{phase === "confirmed" || phase === "reverted" ? outcome : phase === "unknown" ? "Community outcome unconfirmed. Do not send again. Recover the original hash read-only." : phase === "ready" ? "Community preview ready. No transaction submitted." : phase === "signature" ? "Waiting for wallet confirmation." : phase === "submitted" ? "Checking the Community receipt and actual effect." : phase === "preparing" ? "Checking canonical Community terms, current roles and simulation." : phase === "rejected" ? "Rejected in wallet. No successful effect asserted." : "No Community action submitted."}</p>
      {(error || journalError) && <pre role="alert" className={styles.error}>{error || journalError}</pre>}
      {phase === "unknown" && intent && <><label className={styles.formLabel}>Original Community transaction hash<input value={recoveryHash} onChange={(event) => setHash(event.target.value)} /></label><button type="button" className={styles.button} onClick={() => void recover()}>Recover Community action (read-only)</button><button type="button" className={styles.button} onClick={download}>Download saved Community intent</button></>}
      {recoveryHash && <p className={styles.hash}>{recoveryHash}</p>}
    </div></div>
    <p className={styles.source}>Community actions require a reviewed deployment. No Organizer override or automatic approval is offered. Mainnet is not supported.</p>
  </section>;
}

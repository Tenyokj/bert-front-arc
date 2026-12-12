"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAccount, useConfig, usePublicClient, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUnits, getAddress, type Hex } from "viem";
import type { V4Deployment } from "@/lib/v4-config";
import type { V4Row } from "@/lib/v4-read";
import { defaultChain } from "@/lib/web3";
import { v4WriteAccess } from "@/lib/v4-release";
import { errorDescription } from "@/lib/transaction-status";
import {
  actionCall, applicationDocument as buildApplicationDocument, milestoneAmount, isContestKind, parseActionIntent, prepareApplication, prepareContest, prepareFunding, readContest, recheckAction, recoverAction,
  type ActionClient, type ActionIntent, type ActionPlan, type ApplicationInput, type ContestKind,
} from "@/lib/v4-actions";
import { deliveryCall, deliveryLabels, isDeliveryKind, parseDeliveryIntent, prepareDelivery, recheckDelivery, recoverDelivery, type DeliveryInput, type DeliveryIntent, type DeliveryKind, type DeliveryPlan } from "@/lib/v4-delivery";
import { SponsoredDeliveryPanel } from "./SponsoredDeliveryPanel";
import styles from "./sponsored.module.css";

const localPins = { registry: process.env.NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH, token: process.env.NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH };
const labels = { ...deliveryLabels, approve: "Confirm exact approval", resetApproval: "Confirm approval reset", fund: "Fund this request", apply: "Submit application", select: "Confirm Organizer selection", vote: "Cast Jury selection vote", executeSelection: "Execute Jury selection", withdrawApplication: "Withdraw my application", accept: "Accept exact agreement", decline: "Decline selected order" };
type SavedIntent = ActionIntent | DeliveryIntent;
type SavedPlan = ActionPlan | DeliveryPlan;
function deliveryIntent(value: SavedIntent): value is DeliveryIntent { return isDeliveryKind(value.kind); }
const subscribe = (notify: () => void) => {
  window.addEventListener("bert-v4-action-journal", notify); window.addEventListener("storage", notify);
  return () => { window.removeEventListener("bert-v4-action-journal", notify); window.removeEventListener("storage", notify); };
};
const hydrationSubscribe = () => () => {};
type Phase = "editing" | "preparing" | "ready" | "signature" | "submitted" | "unknown" | "confirmed" | "rejected" | "reverted";

function amountError(value: string) {
  try { milestoneAmount(value); return ""; }
  catch (error) { return errorDescription(error).message; }
}

export function SponsoredRequestActions({ deployment, row, onConfirmed }: { deployment: V4Deployment; row: V4Row; onConfirmed: () => void }) {
  const access = v4WriteAccess(deployment, defaultChain.id, localPins), pins = access.pins;
  const wallet = useAccount(), config = useConfig(), client = usePublicClient({ chainId: defaultChain.id });
  const writer = useWriteContract(), queries = useQueryClient();
  const [phaseState, setPhase] = useState<Phase>("editing");
  const [plan, setPlan] = useState<SavedPlan | null>(null);
  const [currentIntent, setIntent] = useState<SavedIntent | null>(null);
  const [hash, setHash] = useState<string | undefined>();
  const [error, setError] = useState("");
  const [applicationChecked, setApplicationChecked] = useState(false);
  const feedbackRef = useRef<HTMLDivElement>(null), reviewRef = useRef<HTMLDivElement>(null), statusRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<HTMLDetailsElement>(null), deliveryRef = useRef<HTMLDetailsElement>(null);
  const [acknowledged, setAcknowledged] = useState(false), [saved, setSaved] = useState(false);
  const [outcome, setOutcome] = useState("");
  const [input, setInput] = useState<ApplicationInput>({ approach: "", agreement: "", milestones: [{ requirements: "", amount: "", hours: "72" }] });
  const [candidate, setCandidate] = useState("1"), [reason, setReason] = useState(""), [applicationDocument, setApplicationDocument] = useState("");
  const [applicationPage, setApplicationPage] = useState(1n);
  const contest = useQuery({
    queryKey: ["v4-contest", deployment, row.id.toString(), wallet.address, applicationPage.toString()],
    queryFn: () => readContest(client as unknown as ActionClient, deployment, row.id, wallet.address, applicationPage),
    enabled: Boolean(client), retry: false, staleTime: 15_000,
  });
  const lock = useRef(false);
  const hydrated = useSyncExternalStore(hydrationSubscribe, () => true, () => false);
  const key = `bert:v4:action:${deployment.chainId}:${deployment.registry.toLowerCase()}:${row.id}`;
  const raw = useSyncExternalStore(subscribe, () => {
    try { return sessionStorage.getItem(key); } catch { return "storage-unavailable"; }
  }, () => null);
  let restored: SavedIntent | null = null, savedHash = "", journalError = "";
  if (raw) {
    try {
      const journal = JSON.parse(raw);
      restored = isDeliveryKind(journal.intent?.kind) ? parseDeliveryIntent(journal.intent, deployment) : parseActionIntent(journal.intent, deployment);
      if (restored.requestId !== row.id.toString() || restored.request !== getAddress(row.request)) throw new Error("Saved action belongs to another request.");
      savedHash = typeof journal.hash === "string" ? journal.hash : "";
    } catch (error) { journalError = `Saved action needs inspection. ${errorDescription(error).message}`; }
  }
  const phase = phaseState === "editing" && raw !== null ? "unknown" : phaseState;
  const intent = currentIntent ?? restored, recoveryHash = hash ?? savedHash;
  const busy = phase === "preparing" || phase === "signature" || phase === "submitted";
  const locked = busy || phase === "unknown";
  const writable = access.enabled && Boolean(pins.registry && pins.token);
  const enabled = hydrated && writable && client && wallet.address && wallet.chainId === deployment.chainId && !locked;
  const organizer = wallet.address && getAddress(wallet.address) === row.organizer;
  const awaitingExecutor = contest.data?.delivery?.status === "AwaitingAcceptance" && wallet.address && getAddress(wallet.address) === contest.data.delivery.executor;
  const selecting = (contest.data?.row.phase ?? row.phase) === "Selection open";
  const canDecide = organizer || contest.data?.juror === true;
  const ownApplication = contest.data?.ownApplication;
  const hasActiveDelivery = Boolean(contest.data?.delivery && !awaitingExecutor);

  useEffect(() => {
    // Open a newly available step without closing a panel during a wallet/refetch transition.
    if ((selecting && canDecide || awaitingExecutor) && selectionRef.current) selectionRef.current.open = true;
    if (hasActiveDelivery && deliveryRef.current) deliveryRef.current.open = true;
  }, [selecting, canDecide, awaitingExecutor, hasActiveDelivery]);

  useEffect(() => {
    const target = phase === "ready" && !error ? reviewRef.current
      : phase === "unknown" || phase === "signature" || phase === "submitted" || phase === "confirmed" || phase === "reverted" || phase === "rejected" ? statusRef.current
      : error || journalError ? feedbackRef.current : null;
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [phase, error, journalError, plan]);

  function account() {
    const active = getAccount(config);
    if (!active.address || active.chainId !== deployment.chainId || !writable) throw new Error("Connect the intended account to the reviewed deployment network first.");
    return getAddress(active.address);
  }
  function persist(value: SavedIntent, transactionHash = "") {
    sessionStorage.setItem(key, JSON.stringify({ intent: value, hash: transactionHash }));
    window.dispatchEvent(new Event("bert-v4-action-journal"));
  }
  async function prepare(kind: "fund" | "apply" | "revoke" | ContestKind | DeliveryKind, deliveryInput?: DeliveryInput) {
    if (lock.current || !client || locked) return;
    lock.current = true; setError(""); setPhase("preparing"); setOutcome(""); setAcknowledged(false); setSaved(false); setHash(undefined); setIntent(null); setPlan(null);
    try {
      if (kind === "apply") {
        setApplicationChecked(true);
        buildApplicationDocument(input, row.request, row.briefHash, row.budget);
      }
      const actor = account();
      const value = isDeliveryKind(kind)
        ? await prepareDelivery(client as unknown as ActionClient, deployment, row.id, actor, pins, deliveryInput ?? { kind })
        : kind !== "revoke" && isContestKind(kind)
        ? await prepareContest(client as unknown as ActionClient, deployment, row.id, actor, pins, { kind, candidate, reason, applicationDocument })
        : kind === "apply"
        ? await prepareApplication(client as unknown as ActionClient, deployment, row.id, actor, pins, input)
        : await prepareFunding(client as unknown as ActionClient, deployment, row.id, actor, pins, kind === "revoke");
      if (account() !== actor) throw new Error("Wallet changed during preview. Prepare again.");
      setPlan(value); setPhase("ready");
    } catch (error) { setError(errorDescription(error).message); setPhase("editing"); }
    finally { lock.current = false; }
  }
  async function confirm(value: SavedIntent, transactionHash: Hex) {
    if (!client) throw new Error("The original read network is unavailable.");
    if (deliveryIntent(value)) {
      const result = await recoverDelivery(client as unknown as ActionClient, deployment, value, transactionHash, pins);
      sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-action-journal"));
      setPhase(result.status === "reverted" ? "reverted" : "confirmed");
      setOutcome(result.status === "reverted" ? "Matching delivery transaction reverted onchain. No successful effect is asserted." : deliveryOutcome(value.kind));
      void queries.invalidateQueries({ queryKey: ["v4-delivery"] });
      void contest.refetch(); onConfirmed();
      return;
    }
    const result = await recoverAction(client as unknown as ActionClient, deployment, value, transactionHash, pins);
    sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-action-journal"));
    if (result.status === "reverted") { setPhase("reverted"); setOutcome("Matching transaction reverted onchain. Gas may have been charged; no successful action is asserted."); }
    else {
      setPhase("confirmed");
      setOutcome(result.kind === "apply" ? `Application #${result.applicationId} confirmed onchain. No USDC payment was requested.` : result.kind === "fund" ? "Request funding confirmed onchain, including the actual USDC transfer." : result.kind === "approve" ? "Exact approval confirmed. The budget is NOT funded yet. Preview and confirm funding separately." : result.kind === "resetApproval" ? "Allowance reset confirmed. No budget was transferred." : result.kind === "vote" ? "Jury ballot confirmed. A vote alone does not award the request." : result.kind === "select" || result.kind === "executeSelection" ? result.applicationId === 0n ? "Reject-all confirmed. The unused budget is organizer refund credit, not an automatic wallet payment." : `Application #${result.applicationId} awarded and its delivery escrow funded. Executor acceptance is still required.` : result.kind === "accept" ? "Exact agreement accepted. The first milestone delivery clock has started." : result.kind === "decline" ? "Order declined. Unapproved funds became sponsor credit; no executor payment is asserted." : "Application withdrawn. This wallet's application slot remains used.");
      void contest.refetch();
      void queries.invalidateQueries({ queryKey: ["v4-delivery"] });
      onConfirmed();
    }
  }
  async function send() {
    if (lock.current || !client || !plan || phase !== "ready" || !acknowledged || !saved) return;
    lock.current = true; setError("");
    let requested = false, broadcastHash: Hex | undefined;
    try {
      if (account() !== plan.intent.account) throw new Error("Wallet differs from the reviewed actor.");
      if (deliveryIntent(plan.intent)) await recheckDelivery(client as unknown as ActionClient, deployment, plan as DeliveryPlan, pins);
      else await recheckAction(client as unknown as ActionClient, deployment, plan as ActionPlan, pins);
      if (account() !== plan.intent.account) throw new Error("Wallet changed during preflight.");
      persist(plan.intent); setIntent(plan.intent); setPhase("signature"); requested = true;
      broadcastHash = await writer.writeContractAsync(deliveryIntent(plan.intent) ? deliveryCall(plan.intent) : actionCall(plan.intent, deployment));
      setHash(broadcastHash); setPhase("submitted"); persist(plan.intent, broadcastHash);
      await client.waitForTransactionReceipt({ hash: broadcastHash, confirmations: 1, timeout: 60_000 });
      await confirm(plan.intent, broadcastHash);
    } catch (error) {
      const info = errorDescription(error); setError(info.message);
      if (!requested) { setPhase("editing"); setPlan(null); }
      else if (info.rejected && !broadcastHash) { sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-action-journal")); setPhase("rejected"); }
      else setPhase("unknown");
    } finally { lock.current = false; }
  }
  async function recover() {
    if (lock.current || !intent) return;
    lock.current = true; setError("");
    try { await confirm(intent, recoveryHash as Hex); }
    catch (error) { setPhase("unknown"); setError(errorDescription(error).message); }
    finally { lock.current = false; }
  }
  function download() {
    const value = plan?.intent ?? intent;
    if (!value) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ intent: value }, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `bert-v4-${value.kind}-intent.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className={styles.panel} aria-label="Request actions">
    <p className={styles.eyebrow}>Your next action</p><h2>{awaitingExecutor ? "Review your selected agreement" : organizer ? "Manage this request" : "Apply to this request"}</h2>
    {(error || journalError) && <div ref={feedbackRef} tabIndex={-1} role="alert" className={`${styles.error} ${styles.focusTarget}`}><strong>Action not completed</strong><p>{error || journalError}</p><p>No successful transaction is inferred. Check the action status below if a wallet request was already made.</p></div>}
    {!writable && <p className={styles.source}>{access.reason}</p>}
    {!wallet.address && <p>Connect a wallet using the existing button above to inspect your next action.</p>}
    {contest.error && <p role="alert" className={styles.error}>Wallet actions could not be refreshed: {contest.error.message}. Unknown application or permission state is not treated as zero.</p>}
    {organizer && row.status === 0 ? <div>
      <h3>Organizer: prefund the fixed budget</h3>
      <p>Budget: {formatUnits(row.budget, 6)} USDC. Approve only this request as spender, never a global registry or helper. A successful approval does not fund the request. Each step needs a separate confirmation.</p>
      <div className={styles.tabs}>
        <button type="button" className={styles.button} disabled={!enabled || phase === "ready" || row.status !== 0} onClick={() => void prepare("fund")}>Preview funding step</button>
        <button type="button" className={styles.button} disabled={!enabled || phase === "ready"} onClick={() => void prepare("revoke")}>Preview revoke allowance</button>
      </div>
      <p className={styles.source}>An existing nonzero allowance that differs from the budget is reset to zero first. Revocation is available even after intake closes; it does not cancel a funded request.</p>
    </div> : !organizer && ownApplication === 0n && row.status === 1 && row.phase === "Applications open" ? <form onSubmit={(event) => { event.preventDefault(); void prepare("apply"); }}>
      <h3>Executor: propose an approach and milestones</h3>
      <p>The organizer sets the brief and budget. You propose the exact stages, amounts and deadlines; the organizer or fixed voters must select that complete agreement before work begins.</p>
      <p className={styles.source}>Do not deliver the full project for free. Applying costs network gas only, with no token approval or payment. One application slot per wallet, even after withdrawal.</p>
      <fieldset disabled={locked || phase === "ready"} className={styles.formGrid}>
        <label className={styles.fullWidth}>Your approach<textarea required minLength={20} maxLength={20000} rows={4} value={input.approach} onChange={(event) => setInput({ ...input, approach: event.target.value })} /></label>
        <label className={styles.fullWidth}>Delivery agreement and acceptance criteria<textarea required minLength={20} maxLength={20000} rows={4} value={input.agreement} onChange={(event) => setInput({ ...input, agreement: event.target.value })} /></label>
        {input.milestones.map((stage, index) => <div key={index} className={`${styles.fullWidth} ${styles.panel}`}>
          <h3>Milestone {index + 1}</h3>
          <div className={styles.formGrid}>
            <label className={styles.fullWidth}>Milestone {index + 1} requirements<textarea required minLength={10} maxLength={10000} rows={3} value={stage.requirements} onChange={(event) => setInput({ ...input, milestones: input.milestones.map((value, i) => i === index ? { ...value, requirements: event.target.value } : value) })} /></label>
            <label>Milestone {index + 1} gross USDC<input required inputMode="decimal" aria-label={`Milestone ${index + 1} gross USDC`} aria-invalid={Boolean((stage.amount || applicationChecked) && amountError(stage.amount))} aria-describedby={`v4-stage-${row.id}-${index}-amount`} value={stage.amount} onChange={(event) => setInput({ ...input, milestones: input.milestones.map((value, i) => i === index ? { ...value, amount: event.target.value } : value) })} /><span id={`v4-stage-${row.id}-${index}-amount`} className={(stage.amount || applicationChecked) && amountError(stage.amount) ? styles.fieldError : styles.source}>{(stage.amount || applicationChecked) && amountError(stage.amount) || "For example 0.30 USDC. Up to 6 decimals."}</span></label>
            <label>Milestone {index + 1} delivery hours<input required type="number" min="1" max="2160" step="1" value={stage.hours} onChange={(event) => setInput({ ...input, milestones: input.milestones.map((value, i) => i === index ? { ...value, hours: event.target.value } : value) })} /></label>
          </div>
          <button type="button" className={styles.button} disabled={input.milestones.length === 1} onClick={() => setInput({ ...input, milestones: input.milestones.filter((_, i) => i !== index) })}>Remove milestone {index + 1}</button>
        </div>)}
        <button type="button" className={styles.button} disabled={input.milestones.length >= 8} onClick={() => setInput({ ...input, milestones: [...input.milestones, { requirements: "", amount: "", hours: "72" }] })}>Add milestone</button>
      </fieldset>
      <p className={styles.source}>Gross totals cannot exceed {formatUnits(row.budget, 6)} USDC. The 3% fee is withheld only when stages are accepted. Selection and acceptance are not guaranteed; there is no built-in arbitration.</p>
      <button type="submit" className={styles.button} disabled={!enabled || phase === "ready" || row.status !== 1}>Preview application</button>
      <p className={styles.source}>Next: review your application, download its document, then confirm submission in your wallet. Preview alone sends nothing.</p>
    </form> : <p className={styles.source}>{organizer && row.phase === "Applications open" ? "Your request is funded. Wait for applications; selection opens after the application deadline." : ownApplication && ownApplication > 0n ? `Your application #${ownApplication} is already recorded. This wallet cannot submit a second application, even after withdrawal.` : contest.isFetching ? "Checking which actions are available to this wallet..." : "No new application is available at the displayed block. Inspect applications or the selected delivery below."}</p>}
    {ownApplication !== undefined && ownApplication > 0n && row.status === 1 && <button type="button" className={styles.button} disabled={!enabled || phase === "ready"} onClick={() => void prepare("withdrawApplication")}>Preview withdraw application</button>}
    {awaitingExecutor && <div className={styles.notice}><div><h3>You have been selected</h3><p>Import your exported application document below to check the selected agreement. Acceptance starts the first delivery deadline immediately; declining credits the unapproved funds to the sponsor.</p><div className={styles.tabs}><button type="button" className={styles.button} disabled={!enabled || phase === "ready"} onClick={() => void prepare("accept")}>Preview executor acceptance</button><button type="button" className={styles.button} disabled={!enabled || phase === "ready"} onClick={() => void prepare("decline")}>Preview executor decline</button></div></div></div>}
    <details ref={selectionRef} className={styles.fold}><summary>Applications and selection {row.applications > 0n ? `(${row.applications})` : ""}</summary>
    <section aria-label="Contest selection">
      <div className={styles.sectionHeading}><h2>Choose the executor. Then agree to deliver.</h2><button type="button" className={styles.button} disabled={contest.isFetching} onClick={() => void contest.refetch()}>Refresh applications</button></div>
      <p>Selection opens only after intake closes. Organizer decisions are direct; Jury votes are irrevocable and need the fixed full-roster threshold. Candidate 0 means reject all. Awarding funds an isolated escrow, not the executor wallet.</p>
      {contest.isFetching && <p role="status">Reading the application page and your ballot…</p>}
      {contest.error && <pre role="alert" className={styles.error}>{contest.error.message}</pre>}
      {contest.data && !contest.error && <>
        <p className={styles.source}>Block {contest.data.block.toString()} · {contest.data.row.phase} · {row.mode === "Jury" ? `Jury threshold ${contest.data.threshold}. ${contest.data.ballot === 0n ? "No ballot recorded for this wallet" : `Wallet voted for ${contest.data.ballot - 1n === 0n ? "reject all" : `application #${contest.data.ballot - 1n}`}`}` : "Organizer decision; no Jury ballot"}</p>
        {contest.data.row.applications === 0n && <p>No applications at this confirmed block.</p>}
        <div className={styles.rows}>{contest.data.candidates.map((entry) => <article className={styles.request} key={entry.id.toString()}>
          <h3>Application #{entry.id.toString()} {entry.withdrawn ? "· Withdrawn" : ""}</h3>
          <p className={styles.address}>{entry.executor}</p><p>{formatUnits(entry.price, 6)} USDC gross · {entry.votes.toString()} Jury votes</p>
          <details><summary>Onchain commitments</summary><p className={styles.hash}>Proposal: {entry.proposalHash}</p><p className={styles.hash}>Agreement: {entry.agreementHash}</p><p className={styles.hash}>Schedule: {entry.scheduleHash}</p></details>
          <button type="button" className={styles.button} disabled={locked || phase === "ready" || entry.withdrawn} onClick={() => { setCandidate(entry.id.toString()); setApplicationDocument(""); }}>Inspect application #{entry.id.toString()}</button>
        </article>)}</div>
        <div className={styles.pagination}><button type="button" className={styles.button} disabled={contest.isFetching || contest.data.page === 1n} onClick={() => setApplicationPage(contest.data.page - 1n)}>Newer applications</button><span>Page {contest.data.page.toString()} / {contest.data.pages.toString()}</span><button type="button" className={styles.button} disabled={contest.isFetching || contest.data.page >= contest.data.pages} onClick={() => setApplicationPage(contest.data.page + 1n)}>Older applications</button></div>
      </>}
      {(canDecide || awaitingExecutor) && <>
      <fieldset disabled={locked || phase === "ready"} className={styles.formGrid}>
        <label>Candidate ID (0 = reject all)<input inputMode="numeric" value={candidate} onChange={(event) => setCandidate(event.target.value)} /></label>
        <label>Import exported application intent<input type="file" accept="application/json,.json" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          try {
            if (file.size > 1000000) throw new Error("Application file must be at most 1 MB.");
            setApplicationDocument(await file.text());
          } catch (error) { setError(errorDescription(error).message); }
        }} /></label>
        <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor={`v4-document-${row.id}`}>Application document or exported intent JSON</label><textarea id={`v4-document-${row.id}`} rows={7} maxLength={1000000} value={applicationDocument} onChange={(event) => setApplicationDocument(event.target.value)} /></div>
        <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor={`v4-reason-${row.id}`}>Reason for selection or rejection</label><textarea id={`v4-reason-${row.id}`} rows={3} minLength={10} maxLength={10000} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
      </fieldset>
      <p className={styles.source}>The applicant must share the exported document. It is not fetched from a hash. Preview checks its exact proposal, agreement and ordered milestone commitments. Reject-all needs a reason but no application document. Acceptance uses the selected candidate, not an editable candidate ID.</p>
      </>}
      <div className={styles.tabs}>
        {row.mode === "Organizer" && organizer && <button type="button" className={styles.button} disabled={!enabled || phase === "ready" || !selecting || row.status !== 1} onClick={() => void prepare("select")}>Preview Organizer selection</button>}
        {row.mode === "Jury" && <>{contest.data?.juror && <button type="button" className={styles.button} disabled={!enabled || phase === "ready" || !selecting || contest.data.ballot !== 0n || row.status !== 1} onClick={() => void prepare("vote")}>Preview Jury vote</button>}<button type="button" className={styles.button} disabled={!enabled || phase === "ready" || !selecting || row.status !== 1} onClick={() => void prepare("executeSelection")}>Preview quorum execution</button></>}
      </div>
    </section>
    </details>
    <details ref={deliveryRef} className={styles.fold}><summary>Delivery and withdrawals</summary>
    <SponsoredDeliveryPanel deployment={deployment} id={row.id} actor={wallet.address} disabled={!enabled || phase === "ready"} onPrepare={(value) => void prepare(value.kind, value)} />
    </details>
    {organizer && row.status !== 0 && <details className={styles.fold}><summary>Advanced: revoke remaining token allowance</summary><p>Revoking an allowance does not cancel a funded request.</p><button type="button" className={styles.button} disabled={!enabled || phase === "ready"} onClick={() => void prepare("revoke")}>Preview revoke allowance</button></details>}
    {plan && <div ref={reviewRef} tabIndex={-1} role="region" aria-label="Action preview" className={`${styles.notice} ${styles.focusTarget}`}><div>
      <h3>Review: {labels[plan.intent.kind]}</h3>
      <p>No transaction submitted. Review, save the document, then confirm the action below.</p>
      <p><strong>Reviewed amount: {formatUnits(plan.amount, 6)} USDC</strong>{plan.intent.kind === "apply" && " gross proposal price, not a payment from your wallet."}</p>
      {plan.intent.kind === "apply" && <ApplicationPreview document={plan.intent.document} />}
      <details open={plan.intent.kind !== "apply"}><summary>Transaction addresses and amounts</summary>
      <dl className={styles.terms}><dt>Original actor</dt><dd className={styles.address}>{plan.intent.account}</dd><dt>Exact request / approval spender</dt><dd className={styles.address}>{plan.intent.request}</dd>{"escrow" in plan.intent && plan.intent.escrow && <><dt>Selected delivery escrow</dt><dd className={styles.address}>{plan.intent.escrow}</dd></>}{deliveryIntent(plan.intent) && <><dt>Exact action target</dt><dd className={styles.address}>{plan.intent.target}</dd></>}<dt>{deliveryIntent(plan.intent) ? "Stage / settlement amount (not an extra payment)" : plan.intent.kind === "apply" || isContestKind(plan.intent.kind) ? "Candidate gross (not a new wallet payment)" : "Allowance target / funding amount"}</dt><dd>{formatUnits(plan.amount, 6)} USDC</dd>{"balance" in plan && <><dt>Current ERC-20 balance</dt><dd>{formatUnits(plan.balance, 6)} USDC</dd><dt>Current request allowance</dt><dd>{formatUnits(plan.allowance, 6)} USDC</dd></>}</dl>
      </details>
      {isContestKind(plan.intent.kind) && <ContestPreview document={plan.intent.document} />}
      {deliveryIntent(plan.intent) && <details open><summary>Exact proof, review and fixed-payee settlement</summary><pre className={styles.document}>{JSON.stringify(JSON.parse(plan.intent.document), null, 2)}</pre></details>}
      <button type="button" className={styles.button} onClick={download}>Download action intent</button>
      <label className={styles.check}><input type="checkbox" checked={saved} disabled={locked} onChange={(event) => setSaved(event.target.checked)} />I saved this action intent and any proposal/agreement text.</label>
      <label className={styles.check}><input type="checkbox" checked={acknowledged} disabled={locked} onChange={(event) => setAcknowledged(event.target.checked)} />I checked the actor, spender, amount and terms. Approval is not funding; submission is not selection or guaranteed payment.</label>
      {phase === "ready" && <div className={styles.tabs}><button type="button" className={styles.button} disabled={!saved || !acknowledged} onClick={() => void send()}>{labels[plan.intent.kind]}</button><button type="button" className={styles.button} onClick={() => { setPlan(null); setPhase("editing"); }}>Edit / refresh action</button></div>}
    </div></div>}
    <div ref={statusRef} tabIndex={-1} aria-live="polite" className={`${styles.disclosure} ${styles.focusTarget}`}>
      <div><h3>Action status</h3><p>{phase === "unknown" ? "Outcome unconfirmed. Do not send this action again. Recover the original transaction below." : phase === "confirmed" || phase === "reverted" ? outcome : phase === "signature" ? "Waiting for wallet confirmation. No repeat request will be sent." : phase === "submitted" ? "Hash received; verifying the receipt and actual effect." : phase === "preparing" ? "Checking the original local deployment, current state and simulation." : phase === "ready" ? "Action preview ready. No transaction submitted." : phase === "rejected" ? "Rejected in wallet. No successful action is confirmed." : "No action submitted from this panel."}</p>
      {(error || journalError) && <pre className={styles.error}>{error || journalError}</pre>}
      {phase === "unknown" && intent && <><label className={styles.formLabel}>Original action transaction hash<input value={recoveryHash} onChange={(event) => setHash(event.target.value)} /></label><button type="button" className={styles.button} onClick={() => void recover()}>Recover action (read-only)</button><button type="button" className={styles.button} onClick={download}>Download saved action intent</button></>}
      {recoveryHash && <p className={styles.hash}>{recoveryHash}</p>}</div>
    </div>
  </section>;
}

function deliveryOutcome(kind: DeliveryKind) {
  if (kind === "delivery:proof") return "Milestone proof confirmed onchain. Share the saved readable proof; submission is not approval.";
  if (kind === "delivery:vote") return "Milestone Jury ballot confirmed. A vote alone does not accept or pay this stage.";
  if (kind === "delivery:decide" || kind === "delivery:execute") return "Milestone decision confirmed onchain. Approval creates credits, not a wallet payment; first rejection opens one correction, second rejection terminates unapproved work.";
  if (kind === "delivery:start") return "Next milestone started onchain. Its delivery deadline is now running.";
  if (kind === "delivery:withdraw") return "Executor credit withdrawn: the actual fixed-payee USDC transfer is confirmed.";
  if (kind === "delivery:withdrawRefund") return "Organizer refund withdrawn: the actual fixed-payee USDC transfer is confirmed.";
  if (kind === "delivery:collectFee") return "Earned V4 fee collected and recorded by its canonical router. Treasury forwarding is still separate.";
  if (kind === "delivery:forwardFee") return "Recorded V4 revenue forwarded: the actual fixed-Treasury USDC transfer is confirmed.";
  if (kind === "delivery:collectRefund") return "Terminated delivery refund recorded as organizer credit. Withdraw it separately.";
  return "Expired order settled onchain. Only unapproved budget is refundable; earlier earned credits remain vested. No automatic approval occurred.";
}

function ApplicationPreview({ document }: { document: string }) {
  const parsed = JSON.parse(document) as { proposal: { approach: string }; agreement: { conditions: string; milestones: { index: number; requirements: string; grossAmount: string; deliverySeconds: string }[] } };
  return <section aria-label="Your application summary">
    <h4>Your approach</h4><p className={styles.readable}>{parsed.proposal.approach}</p>
    <h4>Agreement and acceptance criteria</h4><p className={styles.readable}>{parsed.agreement.conditions}</p>
    <ol className={styles.milestones}>{parsed.agreement.milestones.map(stage => <li key={stage.index}><span className={styles.stage}>{stage.index + 1}</span><div><h4>{formatUnits(BigInt(stage.grossAmount), 6)} USDC gross · {BigInt(stage.deliverySeconds) / 3600n} hours</h4><p className={styles.readable}>{stage.requirements}</p></div></li>)}</ol>
    <p className={styles.source}>Applying does not start delivery or transfer this amount. Selection, your acceptance and milestone approval are separate steps. Share the downloaded document with the organizer.</p>
  </section>;
}

function ContestPreview({ document }: { document: string }) {
  const parsed = JSON.parse(document);
  const readable = parsed.applicationDocument ? JSON.parse(parsed.applicationDocument) : null;
  return <details open><summary>Verified readable agreement, decision and fixed windows</summary>
    {parsed.configuration && <dl className={styles.terms}>{Object.entries(parsed.configuration as Record<string, string>).filter(([key]) => key !== "configurationHash" && key !== "agreementHash").map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{key === "acceptBy" ? new Date(Number(value) * 1000).toISOString() : `${Number(value) / 3600} hours`}</dd></div>)}</dl>}
    <pre className={styles.document}>{JSON.stringify({ ...parsed, applicationDocument: readable }, null, 2)}</pre>
  </details>;
}

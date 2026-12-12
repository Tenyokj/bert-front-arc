"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { useAccount, useConfig, usePublicClient, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { formatUnits, getAddress, type Hex } from "viem";
import { configuredV4Deployment, v4RequestHref } from "@/lib/v4-config";
import {
  creationCall, intentFromPlan, parseCreateIntent, prepareCreate, recheckCreate, recoverCreation,
  windowFields, type CreateClient, type CreateIntent, type CreatePlan, type DraftInput,
} from "@/lib/v4-create";
import { errorDescription } from "@/lib/transaction-status";
import { defaultChain } from "@/lib/web3";
import { v4WriteAccess } from "@/lib/v4-release";
import styles from "./sponsored.module.css";

export const defaults: DraftInput = {
  title: "", requirements: "", budget: "1000", mode: "Organizer", jurors: "",
  applicationHours: "168", selectionHours: "72", acceptanceWindow: "72", reviewWindow: "168",
  reviewGraceWindow: "48", correctionWindow: "168", nextMilestoneStartWindow: "72",
};
export const windowLabels = {
  applicationHours: "Applications open for", selectionHours: "Selection window after intake",
  acceptanceWindow: "Executor acceptance window", reviewWindow: "Primary proof review",
  reviewGraceWindow: "Additional review grace", correctionWindow: "One correction per stage",
  nextMilestoneStartWindow: "Start next milestone within",
};
type Phase = "editing" | "preparing" | "ready" | "signature" | "submitted" | "unknown" | "confirmed" | "reverted" | "rejected";
const utc = (value: string | number | bigint) => new Date(Number(value) * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");
const localPin = process.env.NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH;
const subscribeJournal = (notify: () => void) => {
  window.addEventListener("bert-v4-journal", notify);
  window.addEventListener("storage", notify);
  return () => { window.removeEventListener("bert-v4-journal", notify); window.removeEventListener("storage", notify); };
};
const subscribeHydration = () => () => {};

export function SponsoredCreate() {
  const [environment] = useState(() => {
    try { return { deployment: configuredV4Deployment(), error: "" }; }
    catch (error) { return { deployment: null, error: errorDescription(error).message }; }
  });
  const deployment = environment.deployment;
  const access = v4WriteAccess(deployment, defaultChain.id, { registry: localPin });
  const pin = access.pins.registry;
  const client = usePublicClient({ chainId: defaultChain.id });
  const wallet = useAccount(), config = useConfig(), writer = useWriteContract();
  const [input, setInput] = useState(defaults);
  const [plan, setPlan] = useState<CreatePlan | null>(null);
  const [currentIntent, setIntent] = useState<CreateIntent | null>(null);
  const [phaseState, setPhase] = useState<Phase>("editing");
  const [error, setError] = useState("");
  const [hash, setHash] = useState<string | undefined>(undefined);
  const [saved, setSaved] = useState(false), [understood, setUnderstood] = useState(false);
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const [created, setCreated] = useState<{ id: bigint; request: string } | null>(null);
  const lock = useRef(false);
  const journalKey = deployment ? `bert:v4:create:${deployment.chainId}:${deployment.registry.toLowerCase()}` : null;

  const stored = useSyncExternalStore(subscribeJournal, () => {
    try { return journalKey ? sessionStorage.getItem(journalKey) : null; }
    catch { return "storage-unavailable"; }
  }, () => null);
  let savedIntent: CreateIntent | null = null, savedHash = "", journalError = "";
  if (stored && deployment) {
    try {
      const journal = JSON.parse(stored);
      savedIntent = parseCreateIntent(journal.intent, deployment);
      savedHash = typeof journal.hash === "string" ? journal.hash : "";
    } catch (error) { journalError = `Saved creation needs manual inspection. ${errorDescription(error).message}`; }
  }
  // Reloaded work can only be recovered, never automatically submitted again.
  const intent = currentIntent ?? savedIntent;
  const phase = phaseState === "editing" && stored !== null ? "unknown" : phaseState;
  const recoveryHash = hash ?? savedHash;

  const busy = phase === "preparing" || phase === "signature" || phase === "submitted";
  const locked = busy || phase === "unknown";
  const writable = access.enabled && Boolean(pin);
  const canPrepare = hydrated && writable && client && wallet.address && wallet.chainId === deployment?.chainId && !locked;

  function liveAccount() {
    const current = getAccount(config);
    if (!writable || !deployment || !current.address || current.chainId !== deployment.chainId) {
      throw new Error("Connect the intended wallet to the reviewed deployment network first. No automatic network switch is requested.");
    }
    return getAddress(current.address);
  }

  async function prepare(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || !client || !deployment) return;
    lock.current = true;
    setError(""); setPhase("preparing"); setCreated(null); setSaved(false); setUnderstood(false); setHash(""); setIntent(null);
    try {
      const account = liveAccount();
      const prepared = await prepareCreate(client as unknown as CreateClient, deployment, account, input, pin);
      if (liveAccount() !== account) throw new Error("Wallet changed during preview. Prepare again.");
      setPlan(prepared); setPhase("ready");
    } catch (error) { setError(errorDescription(error).message); setPlan(null); setPhase("editing"); }
    finally { lock.current = false; }
  }

  function saveJournal(value: CreateIntent, transactionHash?: string) {
    if (!journalKey) throw new Error("No local journal scope.");
    sessionStorage.setItem(journalKey, JSON.stringify({ intent: value, hash: transactionHash || "" }));
    window.dispatchEvent(new Event("bert-v4-journal"));
  }

  async function confirm(value: CreateIntent, transactionHash: Hex) {
    if (!client || !deployment) throw new Error("Original read network is unavailable.");
    const result = await recoverCreation(client as unknown as CreateClient, deployment, value, transactionHash, pin);
    if (journalKey) sessionStorage.removeItem(journalKey);
    window.dispatchEvent(new Event("bert-v4-journal"));
    if (result.status === "confirmed") {
      setCreated({ id: result.id, request: result.request });
      setPhase("confirmed");
    } else { setPhase("reverted"); setError("The matching transaction reverted onchain. No draft was created by this transaction; gas may have been charged."); }
  }

  async function send() {
    if (lock.current || !plan || !client || !deployment || !saved || !understood || phase !== "ready") return;
    lock.current = true; setError("");
    let walletRequested = false;
    let broadcastHash: Hex | undefined;
    try {
      if (liveAccount() !== plan.organizer) throw new Error("The connected wallet differs from the reviewed organizer.");
      await recheckCreate(client as unknown as CreateClient, deployment, plan, pin);
      if (liveAccount() !== plan.organizer) throw new Error("Wallet changed during preflight. Prepare again.");
      const original = intentFromPlan(plan);
      // Persist before opening the wallet; if storage fails, do not request a signature.
      saveJournal(original); setIntent(original); setPhase("signature");
      walletRequested = true;
      const transactionHash = await writer.writeContractAsync(creationCall(plan));
      broadcastHash = transactionHash;
      setHash(transactionHash); setPhase("submitted"); saveJournal(original, transactionHash);
      await client.waitForTransactionReceipt({ hash: transactionHash, confirmations: 1, timeout: 60_000 });
      await confirm(original, transactionHash);
    } catch (error) {
      const description = errorDescription(error);
      setError(description.message);
      if (!walletRequested) { setPhase("editing"); setPlan(null); }
      else if (description.rejected && !broadcastHash) {
        if (journalKey) sessionStorage.removeItem(journalKey);
        window.dispatchEvent(new Event("bert-v4-journal"));
        setPhase("rejected");
      } else setPhase("unknown");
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
    if (!plan) return;
    const blob = new Blob([JSON.stringify({ brief: JSON.parse(plan.briefJson), intent: intentFromPlan(plan) }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = "bert-v4-brief-and-intent.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className={styles.workspace}>
    <Link href="/v4" className={styles.link}>Back to sponsored requests</Link>
    <Link href="/v4/create/community" className={styles.link}>Create a Community-controlled brief instead</Link>
    <section className={styles.hero}><p className={styles.eyebrow}>V4 / 01 Define the work</p><h1>Create a sponsored brief.</h1><p>First fix the terms. Funding is a separate transaction: creating this draft transfers no USDC and grants no token allowance. The executor proposes their milestone schedule when applying.</p></section>
    <aside className={styles.notice}><div><h2>Reviewed testnet creation</h2><p>{environment.error || access.reason} · Exact runtime and financial policy checks run before the wallet is opened.</p><p>Use the existing Connect Wallet button above. No built-in arbitration. Organizer or fixed Jury acceptance is a trust decision, not an objective quality guarantee.</p></div></aside>
    <form onSubmit={prepare} className={styles.panel}>
      <h2>1. Brief and fixed budget</h2>
      <fieldset disabled={locked || phase === "ready"} className={styles.formGrid}>
        <label>Title<input required minLength={3} maxLength={120} value={input.title} onChange={(event) => setInput({ ...input, title: event.target.value })} /></label>
        <label>Gross budget ceiling (USDC)<input required inputMode="decimal" value={input.budget} onChange={(event) => setInput({ ...input, budget: event.target.value })} /><small>3% is withheld from accepted gross, not added on top. No application or refund fee.</small></label>
        <label className={styles.fullWidth}>Requirements and acceptance criteria<textarea required minLength={20} maxLength={20000} rows={7} value={input.requirements} onChange={(event) => setInput({ ...input, requirements: event.target.value })} /><small>Specify deliverables and what counts as accepted work. The exact exported UTF-8 brief is committed onchain; it is not uploaded to a metadata service.</small></label>
        <label>Who decides?<select value={input.mode} onChange={(event) => setInput({ ...input, mode: event.target.value as DraftInput["mode"], jurors: "" })}><option>Organizer</option><option>Jury</option></select></label>
        {input.mode === "Jury" && <label className={styles.fullWidth}>Fixed Jury addresses<textarea rows={4} required value={input.jurors} onChange={(event) => setInput({ ...input, jurors: event.target.value })} /><small>3-16 addresses, separated by commas or new lines. Strict majority of the entire roster; organizer and Treasury payees cannot be jurors.</small></label>}
        <h2 className={styles.fullWidth}>2. Windows in whole hours</h2>
        {windowFields.map((field) => <label key={field}>{windowLabels[field]}<input type="number" min="1" max="2160" step="1" required value={input[field]} onChange={(event) => setInput({ ...input, [field]: event.target.value })} /></label>)}
      </fieldset>
      <p className={styles.source}>Intake and selection deadlines are fixed from the preview block timestamp. Review grace never means automatic payment. Community creation needs its separate historical snapshot and Admin-consent workflow.</p>
      {phase !== "ready" && <button className={styles.button} type="submit" disabled={!canPrepare}>Check terms and preview</button>}
    </form>
    {plan && <section className={styles.panel}>
      <h2>3. Review the exact draft</h2>
      <dl className={styles.terms}>
        <dt>Organizer</dt><dd className={styles.address}>{plan.organizer}</dd>
        <dt>Registry / chain {plan.chainId}</dt><dd className={styles.address}>{plan.registry}</dd>
        <dt>Budget ceiling</dt><dd>{formatUnits(BigInt(plan.terms.budget), 6)} USDC gross, not yet funded</dd>
        <dt>Decision mode</dt><dd>{Number(plan.terms.mode) === 0 ? "Organizer" : `Jury: ${plan.threshold} of ${plan.jurors.length} fixed addresses`}</dd>
        <dt>Intake closes</dt><dd>{utc(plan.terms.applicationDeadline)}</dd>
        <dt>Selection closes</dt><dd>{utc(plan.terms.selectionDeadline)}</dd>
        <dt>Brief commitment</dt><dd className={styles.hash}>{plan.terms.briefHash}</dd>
      </dl>
      <button type="button" className={styles.button} onClick={download}>Download brief and exact intent</button>
      <label className={styles.check}><input type="checkbox" checked={saved} disabled={locked} onChange={(event) => setSaved(event.target.checked)} />I saved the brief and intent. A hash alone cannot recover the text.</label>
      <label className={styles.check}><input type="checkbox" checked={understood} disabled={locked} onChange={(event) => setUnderstood(event.target.checked)} />I reviewed the fixed windows, decision authority and no-arbitration risk. This creates an unfunded draft and still costs network gas.</label>
      {phase === "ready" && <div className={styles.tabs}><button type="button" className={styles.button} disabled={!saved || !understood || busy} onClick={() => void send()}>Create unfunded draft</button><button type="button" className={styles.button} onClick={() => { setPlan(null); setPhase("editing"); }}>Edit terms</button></div>}
    </section>}
    <section className={styles.panel} aria-live="polite">
      <h2>Transaction status</h2>
      <p>{({ editing: "No creation submitted.", preparing: "Checking configuration, runtime and simulation. No wallet request yet.", ready: "Preview ready. Nothing has been submitted.", signature: "Waiting for wallet confirmation. Do not send again.", submitted: "Hash received; awaiting a matching onchain receipt.", unknown: "Outcome unconfirmed. Do not create another draft. Check the original transaction below.", confirmed: "Unfunded draft confirmed onchain. No USDC was transferred.", reverted: "Matching transaction reverted onchain.", rejected: "Request rejected in wallet; no successful creation is confirmed." })[phase]}</p>
      {(error || journalError) && <pre role="alert" className={styles.error}>{error || journalError}</pre>}
      {phase === "unknown" && intent && <><label className={styles.formLabel}>Original creation transaction hash<input value={recoveryHash} onChange={(event) => setHash(event.target.value)} placeholder="0x…" /></label><p className={styles.source}>Recovered from this tab&apos;s saved intent. Only the original sender, registry, exact calldata and creation event are accepted. This check sends no transaction.</p><button className={styles.button} type="button" onClick={() => void recover()}>Check transaction (read-only)</button></>}
      {recoveryHash && <p className={styles.hash}>{recoveryHash}</p>}
      {created && <Link className={styles.link} href={v4RequestHref("direct", created.id)}>Inspect confirmed draft #{created.id.toString()}</Link>}
    </section>
  </div>;
}

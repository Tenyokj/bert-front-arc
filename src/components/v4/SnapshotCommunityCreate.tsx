"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { useAccount, useConfig, usePublicClient, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { getAddress, type Address, type Hex } from "viem";
import { configuredV4Deployment } from "@/lib/v4-config";
import { v4WriteAccess } from "@/lib/v4-release";
import { defaultChain } from "@/lib/web3";
import { errorDescription } from "@/lib/transaction-status";
import { decodeSnapshotConfiguration, parseSnapshotIntent, prepareSnapshot, recheckSnapshot, recoverSnapshot, snapshotAmountLabels, snapshotAmounts, snapshotCall, snapshotDefaults, snapshotFormFromConfig, snapshotNumbers, type SnapshotClient, type SnapshotForm, type SnapshotHistory, type SnapshotIntent, type SnapshotPlan } from "@/lib/v4-snapshot-create";
import styles from "./sponsored.module.css";

const localPins = { registry: process.env.NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH, token: process.env.NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH,
  community: process.env.NEXT_PUBLIC_V4_COMMUNITY_RUNTIME_HASH, origin: process.env.NEXT_PUBLIC_V4_ORIGIN_RUNTIME_HASH };
const factoryPins = { factory: process.env.NEXT_PUBLIC_V4_SNAPSHOT_FACTORY_RUNTIME_HASH, implementation: process.env.NEXT_PUBLIC_V4_SNAPSHOT_IMPLEMENTATION_RUNTIME_HASH };
type Journal = { schema: "bert.v4.snapshot-setup/1"; creator: Address; config: string; history: SnapshotHistory; pending?: SnapshotIntent; hash?: string };
const subscribe = (notify: () => void) => {
  window.addEventListener("bert-v4-snapshot", notify); window.addEventListener("storage", notify);
  return () => { window.removeEventListener("bert-v4-snapshot", notify); window.removeEventListener("storage", notify); };
};
const hydrate = () => () => {};
const titles = { reserve: "1. Reserve Treasury", hub: "2. Create snapshot Hub", activate: "3. Activate Community" };

export function SnapshotCommunityCreate() {
  const [environment] = useState(() => {
    try { return { deployment: configuredV4Deployment(), error: "" }; }
    catch (error) { return { deployment: null, error: errorDescription(error).message }; }
  });
  const deployment = environment.deployment, access = v4WriteAccess(deployment, defaultChain.id, localPins);
  const pins = { ...access.pins, ...factoryPins };
  const wallet = useAccount(), config = useConfig(), client = usePublicClient({ chainId: defaultChain.id }), writer = useWriteContract();
  const [form, setForm] = useState<SnapshotForm>(snapshotDefaults), [plan, setPlan] = useState<SnapshotPlan | null>(null);
  const [phase, setPhase] = useState("editing"), [error, setError] = useState(""), [outcome, setOutcome] = useState("");
  const [saved, setSaved] = useState(false), [checked, setChecked] = useState(false), [hash, setHash] = useState<string | undefined>();
  const lock = useRef(false), hydrated = useSyncExternalStore(hydrate, () => true, () => false);
  const key = deployment ? `bert:v4:snapshot:${deployment.chainId}:${deployment.registry.toLowerCase()}` : null;
  const stored = useSyncExternalStore(subscribe, () => {
    try { return key ? sessionStorage.getItem(key) : null; } catch { return "storage-unavailable"; }
  }, () => null);
  let journal: Journal | null = null, journalError = "";
  function parseJournal(raw: string): Journal {
    if (!deployment || raw.length > 150000) throw new Error("Setup backup is unavailable or too large.");
    const value = JSON.parse(raw) as Journal;
    if (value.schema !== "bert.v4.snapshot-setup/1" || !value.history || typeof value.history !== "object") throw new Error("Unsupported setup backup.");
    value.creator = getAddress(value.creator); decodeSnapshotConfiguration(value.config);
    for (const [step, tx] of Object.entries(value.history)) if (!Object.hasOwn(titles, step) || typeof tx !== "string" || !/^0x[0-9a-f]{64}$/i.test(tx)) throw new Error("Invalid setup history.");
    if (value.pending) {
      value.pending = parseSnapshotIntent(value.pending, deployment);
      if (value.pending.config !== value.config || value.pending.creator !== value.creator || value.history[value.pending.step]) throw new Error("Pending intent differs from the original setup.");
    }
    return value;
  }
  if (stored) {
    try { journal = parseJournal(stored); } catch (error) { journalError = errorDescription(error).message; }
  }
  const busy = ["importing", "preparing", "signature", "submitted"].includes(phase);
  const pending = Boolean(journal?.pending), blocked = busy || pending || Boolean(journalError);
  const displayForm = journal ? snapshotFormFromConfig(journal.config) : form;
  const writable = access.enabled && Boolean(pins.registry && pins.token && pins.community && pins.origin) && (deployment?.chainId === 5042002 || Boolean(pins.factory && pins.implementation));
  const enabled = hydrated && writable && client && wallet.address && wallet.chainId === deployment?.chainId && !blocked;
  function account() {
    const active = getAccount(config);
    if (!writable || !deployment || !active.address || active.chainId !== deployment.chainId) throw new Error("Connect the creator to the reviewed setup network.");
    const creator = getAddress(active.address);
    if (journal && journal.creator !== creator) throw new Error("Switch back to the original reservation creator before continuing.");
    return creator;
  }
  function persist(value: Journal) {
    if (!key) throw new Error("Setup journal unavailable.");
    sessionStorage.setItem(key, JSON.stringify(value)); window.dispatchEvent(new Event("bert-v4-snapshot"));
  }
  async function prepare(event?: React.FormEvent) {
    event?.preventDefault(); if (!client || !deployment || blocked || lock.current) return;
    lock.current = true; setPhase("preparing"); setError(""); setOutcome(""); setPlan(null); setChecked(false); setSaved(false); setHash(undefined);
    try {
      const creator = account();
      const value = await prepareSnapshot(client as unknown as SnapshotClient, deployment, creator, journal?.config ?? form, journal?.history ?? {}, pins);
      if (account() !== creator) throw new Error("Creator changed during setup preview.");
      setPlan(value); setPhase("ready");
      setOutcome(value.active ? "Origin-authenticated Community is active. No setup transaction is needed." : "Snapshot setup preview ready. Nothing submitted.");
    } catch (error) { setError(errorDescription(error).message); setPhase("editing"); }
    finally { lock.current = false; }
  }
  function backup() {
    const value = plan && !plan.active && !journal?.pending ? { schema: "bert.v4.snapshot-setup/1", creator: plan.intent.creator, config: plan.intent.config, history: journal?.history ?? {}, pending: plan.intent } : journal;
    if (!value) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "bert-snapshot-community-setup.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setSaved(true);
  }
  async function confirm(value: Journal, tx: Hex) {
    if (!client || !deployment || !value.pending) throw new Error("Original setup intent unavailable.");
    const result = await recoverSnapshot(client as unknown as SnapshotClient, deployment, pins, value.pending, tx);
    const history = { ...value.history };
    if (result.status === "confirmed") history[value.pending.step] = tx;
    persist({ schema: value.schema, creator: value.creator, config: value.config, history });
    setPlan(null); setPhase(result.status); setHash(undefined);
    setOutcome(result.status === "reverted" ? "Exact setup transaction reverted. No successful effect asserted; preview again." : `${titles[value.pending.step]} confirmed onchain. ${value.pending.step === "activate" ? "Community activated; refresh setup to inspect the origin and membership." : "Preview the next step separately."}`);
  }
  async function send() {
    if (!client || !deployment || !plan || plan.active || blocked || !saved || !checked || lock.current) return;
    lock.current = true; setError(""); let requested = false, broadcastHash: Hex | undefined;
    const original: Journal = { schema: "bert.v4.snapshot-setup/1", creator: plan.intent.creator, config: plan.intent.config, history: journal?.history ?? {}, pending: plan.intent };
    try {
      if (account() !== original.creator) throw new Error("Wallet differs from the reviewed creator.");
      await recheckSnapshot(client as unknown as SnapshotClient, deployment, pins, plan, original.history);
      if (account() !== original.creator) throw new Error("Wallet changed during setup preflight.");
      persist(original); setPhase("signature"); requested = true;
      broadcastHash = await writer.writeContractAsync(snapshotCall(plan.intent));
      persist({ ...original, hash: broadcastHash }); setHash(broadcastHash); setPhase("submitted");
      await client.waitForTransactionReceipt({ hash: broadcastHash, confirmations: 1, timeout: 60000 });
      await confirm(original, broadcastHash);
    } catch (error) {
      const description = errorDescription(error); setError(description.message);
      if (requested && description.rejected && !broadcastHash) {
        persist({ schema: original.schema, creator: original.creator, config: original.config, history: original.history });
        setPhase("rejected"); setPlan(null); setOutcome("Rejected in wallet. No successful setup asserted.");
      } else setPhase(requested ? "unknown" : "editing");
    } finally { lock.current = false; }
  }
  async function recover() {
    if (!journal?.pending || lock.current) return;
    lock.current = true; setError("");
    try { await confirm(journal, (hash ?? journal.hash ?? "") as Hex); }
    catch (error) { setError(errorDescription(error).message); setPhase("unknown"); }
    finally { lock.current = false; }
  }
  return <div className={styles.workspace}>
    <Link href="/v4/create/community" className={styles.link}>Back to Community briefs</Link>
    <section className={styles.hero}><p className={styles.eyebrow}>V4 / snapshot-ready Community</p><h1>A new Community.<br /><span>A genuine history.</span></h1><p>Create an isolated Community through its reviewed origin. Existing Communities are unchanged. This does not create an order, fund a budget, join Members or allowlist reserve transfers.</p></section>
    <aside className={styles.notice}><div><h2>Three explicit transactions, one original configuration</h2><p>{environment.error || access.reason} · Your wallet confirms each step separately. Setup spends network gas, not a token approval or deposit. Creator verification is enforced by Factory simulation.</p><p>Snapshot history starts at deployment. Admins and Validators are not automatically eligible Members; recruit independent Members before creating a Community-controlled brief. No built-in arbitration.</p></div></aside>
    <div className={styles.modes}>{(Object.keys(titles) as (keyof typeof titles)[]).map((step) => <section key={step} className={styles.mode}><h2>{titles[step]}</h2><p>{step === "reserve" ? "Factory reserves an isolated Treasury and commits the complete configuration." : step === "hub" ? "The fixed origin creates the Hub with a historical Membership module." : "Factory verifies Hub/Treasury identity; origin then exposes active membership."}</p><p className={styles.hash}>{journal?.history[step] ?? "No transaction recorded"}</p></section>)}</div>
    <form className={styles.panel} aria-label="Snapshot Community setup" onSubmit={prepare}>
      <h2>Community identity and roles</h2>
      <fieldset className={styles.formGrid} disabled={blocked || Boolean(journal) || phase === "ready"}>
        {([ ["name", "Community name"], ["metadataURI", "Metadata URI"], ["admins", "Admin addresses (blank = creator)"], ["validators", "Validator addresses"], ["executionRecipient", "Execution recipient (blank = creator)"] ] as const).map(([field, label]) => <label key={field}>{label}<input required={field === "name" || field === "validators"} value={displayForm[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} /></label>)}
        {snapshotAmounts.map((field) => <label key={field}>{snapshotAmountLabels[field]}<input inputMode="decimal" required value={displayForm[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} /></label>)}
        <details className={styles.fullWidth}><summary>Advanced governance and timing</summary><div className={styles.formGrid}>{(Object.keys(snapshotNumbers) as (keyof typeof snapshotNumbers)[]).map((field) => <label key={field}>{snapshotNumbers[field][0]}<input required inputMode="numeric" value={displayForm[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} /></label>)}</div></details>
      </fieldset>
      {journal && <p className={styles.source}>Original creator: {journal.creator}. Configuration is restored from the saved canonical backup, not reconstructed from edited fields.</p>}
      <button type="submit" className={styles.button} disabled={!enabled}>Preview next setup step</button>
      {plan && !stored && <button type="button" className={styles.button} disabled={busy} onClick={() => { setPlan(null); setPhase("editing"); setSaved(false); setChecked(false); }}>Edit before reservation</button>}
    </form>
    {outcome && <p role="status">{outcome}</p>}
    {(error || journalError) && <pre role="alert" className={styles.error}>{error || journalError}</pre>}
    {plan && !pending && <section className={styles.panel} aria-label="Snapshot setup preview">
      <h2>{plan.active ? "Active snapshot Community" : titles[plan.intent.step]}</h2>
      <dl className={styles.terms}><dt>Chain / block</dt><dd>{plan.intent.chainId} / {plan.block.toString()}</dd><dt>New Factory</dt><dd>{plan.intent.factory}</dd><dt>Fixed origin</dt><dd>{plan.intent.origin}</dd><dt>Reserved ID / Treasury</dt><dd>{plan.intent.id} / {plan.treasury}</dd><dt>Hub / Membership</dt><dd>{plan.intent.hub} / {plan.membership}</dd></dl>
      <details><summary>Exact immutable configuration</summary><pre className={styles.document}>{plan.intent.config}</pre></details>
      {!plan.active && <><button type="button" className={styles.button} onClick={backup}>Download original setup backup</button><label className={styles.check}><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I saved the original configuration and exact intent.</label><label className={styles.check}><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I reviewed the roles, timings, gas cost and separate activation.</label><button type="button" className={styles.button} disabled={!enabled || !saved || !checked} onClick={() => void send()}>{titles[plan.intent.step]}</button></>}
      {plan.active && <><Link className={styles.link} href={`/v4/community/${plan.intent.hub}/membership`}>Manage membership / share Member invitation</Link><Link className={styles.link} href="/v4/create/community">Create a Community brief after Members join</Link><button type="button" className={styles.button} onClick={backup}>Download completed setup journal</button><button type="button" className={styles.button} disabled={!saved} onClick={() => { if (key) sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-snapshot")); setPlan(null); setPhase("editing"); setSaved(false); setChecked(false); setForm(snapshotDefaults); }}>Start another Community</button></>}
    </section>}
    {pending && <section className={styles.notice}><div><h2>{busy ? "Setup transaction in progress" : "Setup outcome unconfirmed"}</h2><p>Do not send this step again. Check its original transaction hash; no nonce changes or automatic retry. Recovery is read-only and needs no wallet signature.</p><label className={styles.formLabel}>Original snapshot setup hash<input value={hash ?? journal?.hash ?? ""} onChange={(e) => setHash(e.target.value)} /></label><button type="button" className={styles.button} disabled={busy} onClick={() => void recover()}>Recover setup (read-only)</button><button type="button" className={styles.button} onClick={backup}>Download saved setup journal</button></div></section>}
    {!stored && <section className={styles.panel}><label className={styles.formLabel}>Restore a submitted setup backup<input type="file" accept="application/json,.json" disabled={busy || phase === "ready"} onChange={async (e) => {
      const file = e.target.files?.[0]; if (!file || lock.current) return;
      lock.current = true; setPhase("importing");
      try { if (file.size > 150000) throw new Error("Backup exceeds 150 KB."); persist(parseJournal(await file.text())); setPlan(null); setError(""); } catch (error) { setError(errorDescription(error).message); }
      finally { lock.current = false; setPhase("editing"); }
    }} /></label><p className={styles.source}>Import only for an already submitted setup, then recover its original hash. A backup does not prove deployment.</p></section>}
  </div>;
}

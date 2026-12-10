"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { useAccount, useConfig, usePublicClient, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { formatUnits, getAddress, type Hex } from "viem";
import { configuredV4Deployment, v4RequestHref } from "@/lib/v4-config";
import { type CreateClient, windowFields } from "@/lib/v4-create";
import { communityCreationCall, communityCreationIntent, parseCommunityCreation, prepareCommunityCreate, recheckCommunityCreate, recoverCommunityCreation, type CommunityCreateIntent, type CommunityCreatePlan, type CommunityDraftInput } from "@/lib/v4-community-create";
import { errorDescription } from "@/lib/transaction-status";
import { defaultChain } from "@/lib/web3";
import { v4WriteAccess } from "@/lib/v4-release";
import { defaults, windowLabels } from "./SponsoredCreate";
import styles from "./sponsored.module.css";

const localPins = {
  registry: process.env.NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH, token: process.env.NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH,
  community: process.env.NEXT_PUBLIC_V4_COMMUNITY_RUNTIME_HASH, origin: process.env.NEXT_PUBLIC_V4_ORIGIN_RUNTIME_HASH,
};
const subscribe = (notify: () => void) => {
  window.addEventListener("bert-v4-community-create", notify); window.addEventListener("storage", notify);
  return () => { window.removeEventListener("bert-v4-community-create", notify); window.removeEventListener("storage", notify); };
};
const subscribeHydration = () => () => {};
const utc = (value: string | bigint | number) => new Date(Number(value) * 1000).toISOString();
type Phase = "editing" | "preparing" | "ready" | "signature" | "submitted" | "unknown" | "confirmed" | "rejected" | "reverted";

export function SponsoredCommunityCreate() {
  const [environment] = useState(() => {
    try { return { deployment: configuredV4Deployment(), error: "" }; }
    catch (error) { return { deployment: null, error: errorDescription(error).message }; }
  });
  const deployment = environment.deployment, client = usePublicClient({ chainId: defaultChain.id });
  const access = v4WriteAccess(deployment, defaultChain.id, localPins), pins = access.pins;
  const wallet = useAccount(), config = useConfig(), writer = useWriteContract();
  const [input, setInput] = useState<CommunityDraftInput>({ ...defaults, hub: "", snapshot: "", consentHours: "48" });
  const [plan, setPlan] = useState<CommunityCreatePlan | null>(null), [current, setIntent] = useState<CommunityCreateIntent | null>(null);
  const [phaseState, setPhase] = useState<Phase>("editing"), [error, setError] = useState("");
  const [hash, setHash] = useState<string | undefined>(), [saved, setSaved] = useState(false), [checked, setChecked] = useState(false);
  const [created, setCreated] = useState<{ id: bigint; policy: string; request: string } | null>(null);
  const lock = useRef(false), hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const key = deployment?.communityRegistry ? `bert:v4:community-create:${deployment.chainId}:${deployment.communityRegistry.toLowerCase()}` : null;
  const raw = useSyncExternalStore(subscribe, () => {
    try { return key ? sessionStorage.getItem(key) : null; } catch { return "storage-unavailable"; }
  }, () => null);
  let restored: CommunityCreateIntent | null = null, savedHash = "", journalError = "";
  if (raw && deployment) {
    try { const value = JSON.parse(raw); restored = parseCommunityCreation(value.intent, deployment); savedHash = typeof value.hash === "string" ? value.hash : ""; }
    catch (error) { journalError = errorDescription(error).message; }
  }
  const phase = phaseState === "editing" && raw !== null ? "unknown" : phaseState;
  const busy = phase === "preparing" || phase === "signature" || phase === "submitted", locked = busy || phase === "unknown";
  const intent = current ?? restored, recoveryHash = hash ?? savedHash;
  const writable = access.enabled && Boolean(deployment?.communityRegistry) && Boolean(pins.registry && pins.token && pins.community && pins.origin);
  const enabled = hydrated && writable && client && wallet.address && wallet.chainId === deployment?.chainId && !locked;
  function account() {
    const active = getAccount(config);
    if (!writable || !deployment || !active.address || active.chainId !== deployment.chainId) throw new Error("Connect the intended sponsor to the reviewed deployment network.");
    return getAddress(active.address);
  }
  function persist(value: CommunityCreateIntent, tx = "") {
    if (!key) throw new Error("Community creation journal is unavailable.");
    sessionStorage.setItem(key, JSON.stringify({ intent: value, hash: tx })); window.dispatchEvent(new Event("bert-v4-community-create"));
  }
  async function prepare(event: React.FormEvent) {
    event.preventDefault(); if (!client || !deployment || locked || lock.current) return;
    lock.current = true; setPhase("preparing"); setError(""); setPlan(null); setIntent(null); setCreated(null); setHash(undefined); setSaved(false); setChecked(false);
    try {
      const sponsor = account();
      const value = await prepareCommunityCreate(client as unknown as CreateClient, deployment, sponsor, input, pins);
      if (account() !== sponsor) throw new Error("Sponsor wallet changed during preview.");
      setPlan(value); setPhase("ready");
    } catch (error) { setError(errorDescription(error).message); setPhase("editing"); }
    finally { lock.current = false; }
  }
  async function confirm(value: CommunityCreateIntent, tx: Hex) {
    if (!client || !deployment) throw new Error("Original Community read network unavailable.");
    const result = await recoverCommunityCreation(client as unknown as CreateClient, deployment, value, tx, pins);
    setIntent(value);
    if (key) sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-community-create"));
    if (result.status === "confirmed") { setCreated(result); setPhase("confirmed"); }
    else setPhase("reverted");
  }
  async function send() {
    if (!client || !deployment || !plan || phase !== "ready" || !saved || !checked || lock.current) return;
    lock.current = true; setError(""); let requested = false, broadcastHash: Hex | undefined;
    try {
      if (account() !== plan.organizer) throw new Error("Sponsor wallet differs from the preview.");
      const value = communityCreationIntent(plan);
      await recheckCommunityCreate(client as unknown as CreateClient, deployment, value, pins);
      if (account() !== plan.organizer) throw new Error("Sponsor wallet changed during preflight.");
      persist(value); setIntent(value); setPhase("signature"); requested = true;
      broadcastHash = await writer.writeContractAsync(communityCreationCall(value));
      setHash(broadcastHash); persist(value, broadcastHash); setPhase("submitted");
      await client.waitForTransactionReceipt({ hash: broadcastHash, confirmations: 1, timeout: 60_000 });
      await confirm(value, broadcastHash);
    } catch (error) {
      const description = errorDescription(error); setError(description.message);
      if (!requested) { setPlan(null); setPhase("editing"); }
      else if (description.rejected && !broadcastHash) { if (key) sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-community-create")); setPhase("rejected"); }
      else setPhase("unknown");
    } finally { lock.current = false; }
  }
  async function recover() {
    if (!intent || lock.current) return;
    lock.current = true; setError("");
    try { await confirm(intent, recoveryHash as Hex); }
    catch (error) { setError(errorDescription(error).message); setPhase("unknown"); }
    finally { lock.current = false; }
  }
  function download() {
    const value = plan ? communityCreationIntent(plan) : intent; if (!value) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ brief: JSON.parse(value.briefJson), intent: value }, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = "bert-v4-community-brief-and-intent.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className={styles.workspace}>
    <Link className={styles.link} href="/v4/create">Back to Organizer / Jury creation</Link>
    <Link className={styles.link} href="/v4/community/create">Need a snapshot-ready Community? Create one through the reviewed origin</Link>
    <section className={styles.hero}><p className={styles.eyebrow}>V4 / Community-controlled brief</p><h1>Create a Community brief.</h1><p>You sponsor the budget; independent historical Members choose and review. Creating this draft neither spends USDC nor asks for token approval. Admin consent and funding happen separately.</p></section>
    <aside className={styles.notice}><div><h2>Reviewed Community creation</h2><p>{environment.error || access.reason} · Directory and origin are checked against all four reviewed runtime pins.</p><p>No built-in arbitration or automatic payment on silence. Admin consent does not grant access to Community Treasury funds. The sponsor, Treasury beneficiaries and every applicant are excluded from this order&apos;s electorate.</p></div></aside>
    <form className={styles.panel} onSubmit={prepare} aria-label="Community brief creation">
      <h2>1. Define the brief and budget</h2>
      <fieldset disabled={locked || phase === "ready"} className={styles.formGrid}>
        <label>Title<input required minLength={3} maxLength={120} value={input.title} onChange={(e) => setInput({ ...input, title: e.target.value })} /></label>
        <label>Gross budget ceiling (USDC)<input required inputMode="decimal" value={input.budget} onChange={(e) => setInput({ ...input, budget: e.target.value })} /><small>3% from accepted gross only; no application or refund fee.</small></label>
        <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor="v4-community-brief">Requirements and acceptance criteria</label><textarea id="v4-community-brief" required minLength={20} maxLength={20000} rows={7} value={input.requirements} onChange={(e) => setInput({ ...input, requirements: e.target.value })} /></div>
        <h2 className={styles.fullWidth}>2. Fix the Community and historical cutoff</h2>
        <label>Community Hub address<input required value={input.hub} onChange={(e) => setInput({ ...input, hub: e.target.value })} /><small>Must have authentic membership history at the configured origin.</small>{/^0x[0-9a-f]{40}$/i.test(input.hub) && <Link className={styles.link} href={`/v4/community/${input.hub}/membership`}>Inspect membership / share invitation</Link>}</label>
        <label>Historical snapshot block<input required inputMode="numeric" value={input.snapshot} onChange={(e) => setInput({ ...input, snapshot: e.target.value })} /><small>Exact completed block number, not a current-member shortlist. It stays fixed for the entire order.</small></label>
        <label>Admin consent window (hours)<input required type="number" min="1" max="2160" value={input.consentHours} onChange={(e) => setInput({ ...input, consentHours: e.target.value })} /><small>Must not outlast intake. Changing Admin quorum later may make this consent unusable.</small></label>
        <h2 className={styles.fullWidth}>3. Fixed windows in whole hours</h2>
        {windowFields.map((field) => <label key={field}>{windowLabels[field]}<input required type="number" min="1" max="2160" step="1" value={input[field]} onChange={(e) => setInput({ ...input, [field]: e.target.value })} /></label>)}
      </fieldset>
      <p className={styles.source}>Deadlines use the preview block timestamp. The executor proposes their milestone schedule when applying. One Member address = one vote; strict majority of the final entire electorate and at least three approvals. Applicants may reduce the independent electorate below quorum; there is no sponsor override.</p>
      {phase !== "ready" && <button className={styles.button} type="submit" disabled={!enabled}>Check Community terms and preview</button>}
    </form>
    {plan && <section className={styles.panel}>
      <h2>4. Review the exact Community draft</h2>
      <dl className={styles.terms}>
        <dt>Human sponsor</dt><dd className={styles.address}>{plan.organizer}</dd>
        <dt>Community directory / chain {plan.chainId}</dt><dd className={styles.address}>{plan.registry}</dd>
        <dt>Hub / historical block</dt><dd className={styles.address}>{plan.context.hub} / {plan.context.snapshot}</dd>
        <dt>Historical Members / initially independent</dt><dd>{plan.context.population} / {plan.context.initialEligible} (before applicant exclusions)</dd>
        <dt>Required current Admin approvals</dt><dd>{plan.context.requiredAdmins}</dd>
        <dt>Consent expires / intake closes (UTC)</dt><dd>{utc(plan.context.expiresAt)} / {utc(plan.terms.applicationDeadline)}</dd>
        <dt>Selection closes (UTC)</dt><dd>{utc(plan.terms.selectionDeadline)}</dd>
        <dt>Gross budget, not yet funded</dt><dd>{formatUnits(BigInt(plan.terms.budget), 6)} USDC</dd>
        <dt>Brief commitment</dt><dd className={styles.hash}>{plan.terms.briefHash}</dd>
      </dl>
      <button className={styles.button} type="button" onClick={download}>Download Community brief and intent</button>
      <label className={styles.check}><input type="checkbox" disabled={locked} checked={saved} onChange={(e) => setSaved(e.target.checked)} />I saved the Community brief and exact intent. A hash cannot restore its text.</label>
      <label className={styles.check}><input type="checkbox" disabled={locked} checked={checked} onChange={(e) => setChecked(e.target.checked)} />I reviewed the historical cutoff, full-cohort rule, Admin consent expiry and no-arbitration risk. This is an unfunded draft.</label>
      {phase === "ready" && <div className={styles.tabs}><button className={styles.button} type="button" disabled={!saved || !checked} onClick={() => void send()}>Create unfunded Community draft</button><button className={styles.button} type="button" onClick={() => { setPlan(null); setPhase("editing"); }}>Edit Community terms</button></div>}
    </section>}
    <section className={styles.panel} aria-live="polite">
      <h2>Community creation status</h2>
      <p>{phase === "confirmed" ? "Unfunded Community draft confirmed. No USDC was transferred; Admin consent and sponsor funding are next." : phase === "unknown" ? "Community creation outcome unconfirmed. Do not create another order. Recover the original hash read-only." : phase === "ready" ? "Community creation preview ready. Nothing submitted." : phase === "preparing" ? "Checking historical population, conflicts, Admin quorum, provenance and simulation." : phase === "signature" ? "Waiting for wallet confirmation. Do not send again." : phase === "submitted" ? "Checking exact Community creation receipt and policy." : phase === "rejected" ? "Rejected in wallet. No successful creation asserted." : phase === "reverted" ? "Matching Community creation reverted. No draft success asserted." : "No Community creation submitted."}</p>
      {(error || journalError) && <pre role="alert" className={styles.error}>{error || journalError}</pre>}
      {phase === "confirmed" && intent && <details><summary>Confirmed brief and historical cutoff</summary><p className={styles.address}>Hub: {intent.context.hub} / block {intent.context.snapshot}</p><p>Historical Members: {intent.context.population}. Initially independent: {intent.context.initialEligible}. Admin approvals required: {intent.context.requiredAdmins}.</p><pre className={styles.document}>{JSON.stringify(JSON.parse(intent.briefJson), null, 2)}</pre></details>}
      {phase === "unknown" && intent && <><label className={styles.formLabel}>Original Community creation hash<input value={recoveryHash} onChange={(e) => setHash(e.target.value)} /></label><button className={styles.button} type="button" onClick={() => void recover()}>Recover Community creation (read-only)</button><button className={styles.button} type="button" onClick={download}>Download saved Community creation</button></>}
      {recoveryHash && <p className={styles.hash}>{recoveryHash}</p>}
      {created && <Link className={styles.link} href={v4RequestHref("community", created.id)}>Inspect Community draft #{created.id.toString()}</Link>}
    </section>
  </div>;
}

"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { formatUnits, getAddress, type Hex } from "viem";
import { useAccount, useConfig, usePublicClient, useWriteContract } from "wagmi";
import { getAccount } from "wagmi/actions";
import { configuredV4Deployment } from "@/lib/v4-config";
import { v4WriteAccess } from "@/lib/v4-release";
import { defaultChain } from "@/lib/web3";
import { errorDescription } from "@/lib/transaction-status";
import type { SnapshotClient } from "@/lib/v4-snapshot-create";
import { membershipActions, membershipCall, parseMembershipIntent, prepareMembership, readSnapshotMembership, recheckMembership, recoverMembership, type MembershipAction, type MembershipIntent, type MembershipPlan, type MembershipState } from "@/lib/v4-snapshot-membership";
import styles from "./sponsored.module.css";

const localPins = { registry: process.env.NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH, token: process.env.NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH,
  community: process.env.NEXT_PUBLIC_V4_COMMUNITY_RUNTIME_HASH, origin: process.env.NEXT_PUBLIC_V4_ORIGIN_RUNTIME_HASH };
const factoryPins = { factory: process.env.NEXT_PUBLIC_V4_SNAPSHOT_FACTORY_RUNTIME_HASH, implementation: process.env.NEXT_PUBLIC_V4_SNAPSHOT_IMPLEMENTATION_RUNTIME_HASH };
const subscribe = (notify: () => void) => {
  window.addEventListener("bert-v4-membership", notify); window.addEventListener("storage", notify);
  return () => { window.removeEventListener("bert-v4-membership", notify); window.removeEventListener("storage", notify); };
};
const hydrationSubscribe = () => () => {};
type Journal = { schema: "bert.v4.membership/1"; intent: MembershipIntent; hash?: Hex };

/** Isolated onboarding for authenticated new-origin Hubs; old V3 routing is untouched. */
export function SnapshotMembership({ hub }: { hub: string }) {
  const [environment] = useState(() => {
    try { return { deployment: configuredV4Deployment(), error: "" }; }
    catch (error) { return { deployment: null, error: errorDescription(error).message }; }
  });
  const deployment = environment.deployment, access = v4WriteAccess(deployment, defaultChain.id, localPins);
  const pins = { ...access.pins, ...factoryPins };
  const wallet = useAccount(), config = useConfig(), publicClient = usePublicClient({ chainId: defaultChain.id }), writer = useWriteContract();
  const client = publicClient as unknown as SnapshotClient | undefined;
  const lock = useRef(false), hydrated = useSyncExternalStore(hydrationSubscribe, () => true, () => false);
  const [snapshot, setState] = useState<MembershipState | null>(null), [plan, setPlan] = useState<MembershipPlan | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [reviewed, setReviewed] = useState(false), [saved, setSaved] = useState(false), [hash, setHash] = useState("");
  const key = deployment && wallet.address ? `bert:v4:membership:${deployment.chainId}:${deployment.registry.toLowerCase()}:${hub.toLowerCase()}:${wallet.address.toLowerCase()}` : null;
  const stored = useSyncExternalStore(subscribe, () => {
    try { return key ? sessionStorage.getItem(key) : null; } catch { return "storage-unavailable"; }
  }, () => null);
  let journal: Journal | null = null, journalError = "";
  function parseJournal(raw: string): Journal {
    if (!deployment || raw.length > 20000) throw new Error("Invalid or oversized membership backup.");
    const value = JSON.parse(raw) as Journal;
    if (value.schema !== "bert.v4.membership/1") throw new Error("Unsupported membership backup.");
    value.intent = parseMembershipIntent(value.intent, deployment);
    if (value.intent.hub !== getAddress(hub) || value.intent.account !== getAddress(wallet.address ?? "")) throw new Error("Backup belongs to another Hub or wallet.");
    return value;
  }
  if (stored) {
    try { journal = parseJournal(stored); } catch (error) { journalError = errorDescription(error).message; }
  }
  const writable = access.enabled && (deployment?.chainId === 5042002 || Boolean(pins.factory && pins.implementation));
  const connected = hydrated && client && deployment && wallet.address && wallet.chainId === deployment.chainId;
  const enabled = connected && writable && !busy && !stored;
  const samePlanActor = plan?.intent.account.toLowerCase() === wallet.address?.toLowerCase() && plan?.intent.hub.toLowerCase() === hub.toLowerCase();
  const state = snapshot?.account.toLowerCase() === wallet.address?.toLowerCase() && snapshot?.hub.toLowerCase() === hub.toLowerCase() ? snapshot : null;
  function actor() {
    const current = getAccount(config);
    if (!deployment || !current.address || current.chainId !== deployment.chainId) throw new Error("Connect the intended wallet to the configured snapshot network.");
    return getAddress(current.address);
  }
  function persist(value: Journal) {
    if (!key) throw new Error("Membership journal unavailable.");
    sessionStorage.setItem(key, JSON.stringify(value)); window.dispatchEvent(new Event("bert-v4-membership"));
  }
  async function inspect(kind?: MembershipAction) {
    if (!client || !deployment || lock.current || (kind && stored)) return;
    lock.current = true; setBusy(true); setError(""); setPlan(null); setReviewed(false); setSaved(false); setState(null); setMessage("");
    try {
      const account = actor();
      const next = kind ? await prepareMembership(client, deployment, pins, hub, account, kind) : null;
      const snapshot = next?.state ?? await readSnapshotMembership(client, deployment, pins, hub, account);
      if (actor() !== account) throw new Error("Wallet changed during membership inspection.");
      setState(snapshot); setPlan(next);
      setMessage(next ? "Membership preview ready. Nothing submitted." : "Authenticated membership state refreshed.");
    } catch (error) { setError(errorDescription(error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  function backup() {
    const value = journal ?? (plan ? { schema: "bert.v4.membership/1", intent: plan.intent } : null);
    if (!value) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "bert-snapshot-membership-intent.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setSaved(true);
  }
  async function confirm(value: Journal, tx: Hex) {
    if (!client || !deployment) throw new Error("Membership client unavailable.");
    const result = await recoverMembership(client, deployment, pins, value.intent, tx);
    if (key) sessionStorage.removeItem(key);
    window.dispatchEvent(new Event("bert-v4-membership")); setPlan(null); setState(result.state); setHash("");
    setMessage(result.status === "confirmed" ? `${membershipActions[value.intent.kind]} confirmed onchain.` : "Exact membership transaction reverted. No successful effect asserted; refresh before retrying.");
  }
  async function send() {
    if (!client || !deployment || !plan || !enabled || !samePlanActor || !reviewed || !saved || lock.current) return;
    lock.current = true; setBusy(true); setError(""); let requested = false, broadcastHash: Hex | undefined;
    const value: Journal = { schema: "bert.v4.membership/1", intent: plan.intent };
    try {
      if (actor() !== plan.intent.account) throw new Error("Wallet differs from this preview.");
      await recheckMembership(client, deployment, pins, plan);
      if (actor() !== plan.intent.account) throw new Error("Wallet changed during membership preflight.");
      persist(value); requested = true;
      broadcastHash = await writer.writeContractAsync(membershipCall(plan.intent));
      persist({ ...value, hash: broadcastHash }); setHash(broadcastHash);
      await publicClient!.waitForTransactionReceipt({ hash: broadcastHash, confirmations: 1, timeout: 60000 });
      await confirm(value, broadcastHash);
    } catch (error) {
      const description = errorDescription(error); setError(description.message); setPlan(null);
      if (requested && description.rejected && !broadcastHash && key) {
        sessionStorage.removeItem(key); window.dispatchEvent(new Event("bert-v4-membership")); setMessage("Rejected in wallet. No successful membership change asserted.");
      } else setMessage(requested ? "Membership outcome unknown. Recover the original hash; do not send again." : "Preflight failed. Nothing submitted.");
    } finally { lock.current = false; setBusy(false); }
  }
  async function recover() {
    if (!journal || lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await confirm(journal, (hash || journal.hash || "") as Hex); }
    catch (error) { setError(errorDescription(error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className={styles.workspace}>
    <Link href="/v4/create/community" className={styles.link}>Back to Community briefs</Link>
    <section className={styles.hero}><p className={styles.eyebrow}>Snapshot Community / membership</p><h1>Join independently.<br /><span>Know your exit.</span></h1><p>Entry stake belongs to this Community, not a V4 order. New membership only affects future snapshots; it does not add a vote to an already fixed electorate.</p></section>
    <aside className={styles.notice}><div><h2>Origin-verified, not trusted from a link</h2><p>{environment.error || access.reason}</p><p>Admins and Validators cannot join as Members. Verification is required for entry; <Link className={styles.link} href="/profile">check access in Profile</Link>. An exit request starts a pause-adjusted cooldown; stake returns only after contract obligations clear. No APY or built-in arbitration.</p></div></aside>
    <section className={styles.panel} aria-label="Snapshot membership status"><h2>Your membership</h2><p className={styles.hash}>Candidate Hub: {hub}</p><button className={styles.button} disabled={!connected || busy} onClick={() => void inspect()}>Refresh membership (read-only)</button>
      {state && <dl className={styles.terms}><dt>Community / block</dt><dd>{state.name} / {state.block.toString()}</dd><dt>Factory</dt><dd>{state.factory}</dd><dt>Treasury / entry spender</dt><dd>{state.treasury}</dd><dt>Entry stake</dt><dd>{formatUnits(state.stake, 6)} USDC</dd><dt>Wallet ERC-20 balance</dt><dd>{formatUnits(state.balance, 6)} USDC</dd><dt>Entry allowance</dt><dd>{formatUnits(state.allowance, 6)} USDC</dd><dt>Membership</dt><dd>{state.member.active ? "Active Member" : "Not a Member"}</dd><dt>Locked stake</dt><dd>{formatUnits(state.member.membershipStake, 6)} USDC</dd><dt>Access / Community</dt><dd>{state.verified ? "Verified" : "Not verified"} / {state.governanceRole ? "Governance role (cannot join)" : ["Active", "Paused", "Archived"][state.status]}</dd><dt>Exit cooldown</dt><dd>{state.cooldown.toString()} active Community seconds</dd><dt>Exit request</dt><dd>{state.member.exitRequestedAt === 0n ? "Not requested" : `Return available at Community time ${state.member.exitRequestedAt + state.cooldown}; current ${state.clock}. Outstanding obligations still apply.`}</dd></dl>}
    </section>
    <section className={styles.panel}><h2>One transaction at a time</h2><p>Revoke a mismatched allowance first. Then approve exactly the entry stake to the verified Treasury, and join in a separate transaction. No unlimited approval or automatic continuation.</p><div className={styles.actions}>{(Object.keys(membershipActions) as MembershipAction[]).map((kind) => <button key={kind} className={styles.button} disabled={!enabled} onClick={() => void inspect(kind)}>{`Preview: ${membershipActions[kind]}`}</button>)}</div></section>
    {message && <p role="status">{message}</p>}
    {(error || journalError) && <pre role="alert" className={styles.error}>{error || journalError}</pre>}
    {plan && !stored && <section className={styles.panel} aria-label="Membership transaction preview"><h2>{membershipActions[plan.intent.kind]}</h2><p className={styles.hash}>Wallet: {plan.intent.account}</p><p>Amount: {formatUnits(BigInt(plan.intent.amount), 6)} USDC · Chain {plan.intent.chainId}. {plan.intent.kind === "approve" ? "Approval does not transfer funds or join." : plan.intent.kind === "requestExit" ? "No funds return at this step." : "Only the exact reviewed action will be submitted."}</p><details><summary>Exact saved intent</summary><pre className={styles.document}>{JSON.stringify(plan.intent, null, 2)}</pre></details><button className={styles.button} onClick={backup}>Download membership intent</button><label className={styles.check}><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I saved this exact membership intent.</label><label className={styles.check}><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />I reviewed the Community, spender, stake and exit rules.</label><button className={styles.button} disabled={!enabled || !samePlanActor || !reviewed || !saved} onClick={() => void send()}>{membershipActions[plan.intent.kind]}</button></section>}
    {journal && <section className={styles.notice}><div><h2>{busy ? "Membership transaction in progress" : "Membership outcome unconfirmed"}</h2><p>No resend. Recovery checks the exact original transaction and requires no signature.</p><label className={styles.formLabel}>Original membership hash<input value={hash || journal.hash || ""} onChange={(e) => setHash(e.target.value)} /></label><button className={styles.button} disabled={busy} onClick={() => void recover()}>Recover membership (read-only)</button><button className={styles.button} onClick={backup}>Download saved membership journal</button></div></section>}
    {!stored && <section className={styles.panel}><label className={styles.formLabel}>Restore a submitted membership backup<input type="file" accept="application/json,.json" disabled={!connected || busy || Boolean(plan)} onChange={async (e) => {
      const file = e.target.files?.[0]; if (!file || lock.current) return;
      lock.current = true; setBusy(true);
      try { if (file.size > 20000) throw new Error("Membership backup exceeds 20 KB."); persist(parseJournal(await file.text())); setPlan(null); setError(""); } catch (error) { setError(errorDescription(error).message); }
      finally { lock.current = false; setBusy(false); }
    }} /></label><p className={styles.source}>Use the backup and original wallet hash if tab storage was lost. Imported JSON is not proof of a confirmed transaction.</p></section>}
  </div>;
}

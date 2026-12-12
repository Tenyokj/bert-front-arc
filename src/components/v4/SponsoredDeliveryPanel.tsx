"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { formatUnits, getAddress, type Address } from "viem";
import { defaultChain } from "@/lib/web3";
import type { V4Deployment } from "@/lib/v4-config";
import { readDelivery, type DeliveryInput, type DeliveryDirectory } from "@/lib/v4-delivery";
import type { ActionClient } from "@/lib/v4-actions";
import styles from "./sponsored.module.css";

const money = (value: bigint) => `${formatUnits(value, 6)} USDC`;
const time = (value: bigint) => value === 0n ? "Not started" : new Date(Number(value) * 1000).toISOString();

/** Read-only snapshot and form inputs; sending/recovery belongs to the shared request journal. */
export function SponsoredDeliveryPanel({ deployment, id, actor, disabled, onPrepare, directory = "direct" }: {
  deployment: V4Deployment; id: bigint; actor?: Address; disabled: boolean;
  onPrepare: (input: DeliveryInput) => void; directory?: DeliveryDirectory;
}) {
  const client = usePublicClient({ chainId: defaultChain.id });
  const [evidence, setEvidence] = useState(""), [proofDocument, setProofDocument] = useState("");
  const [reason, setReason] = useState(""), [decision, setDecision] = useState<"approve" | "reject">("approve");
  const [fileError, setFileError] = useState("");
  const [revenueRequestId, setRevenueRequestId] = useState("");
  const community = directory === "community";
  const query = useQuery({
    queryKey: ["v4-delivery", directory, deployment, id.toString(), actor],
    queryFn: () => readDelivery(client as unknown as ActionClient, deployment, id, actor, directory),
    enabled: Boolean(client), retry: false, staleTime: 15_000,
  });
  const s = query.data, l = s?.live, d = s?.delivery;
  const executor = actor && d && getAddress(actor) === d.executor;
  const reviewing = d?.status === "InReview" && s && l && s.timestamp < l.reviewDeadline && (!community || s.communitySetup?.status === 0n);
  const organizerReview = reviewing && s.row.mode === "Organizer" && actor && getAddress(actor) === s.row.organizer;
  const juryReview = reviewing && l.jury?.eligible && !l.jury.executed && l.jury.ballot === 0n;
  const quorum = reviewing && l.jury && !l.jury.executed && (l.jury.approvals >= l.jury.threshold || l.jury.rejections >= l.jury.threshold);
  const deadline = l && d ? ({ AwaitingAcceptance: l.acceptBy, AwaitingProof: l.deliveryDeadline, InReview: l.reviewDeadline, AwaitingNextMilestone: l.startDeadline } as Record<string, bigint>)[d.status] : undefined;
  function button(label: string, kind: DeliveryInput["kind"], available: unknown) {
    return <button type="button" className={styles.button} disabled={disabled || query.isFetching || Boolean(query.error) || !available} onClick={() => onPrepare({ kind, evidence, proofDocument, reason, decision, revenueRequestId })}>{label}</button>;
  }
  return <section className={styles.panel} aria-label="Milestone delivery">
    <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Delivery / separate settlement</p><h2>Show the work. Review each stage.</h2></div><button type="button" className={styles.button} disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh delivery</button></div>
    <p>One correction per milestone. Silence never approves work. Accepted stages create irrevocable credits; withdrawing is a separate transaction to a fixed beneficiary. There is no built-in arbitration or guarantee of a fair subjective review.</p>
    {query.isFetching && <p role="status">Reading the canonical delivery and fixed-payee credits…</p>}
    {query.error && <pre role="alert" className={styles.error}>{query.error.message}</pre>}
    {s && !query.error && <>
      <p className={styles.source}>Block {s.block.toString()} · {d?.status ?? "No awarded delivery"} · Deadlines below are exclusive, UTC.</p>
      {l && d && <>
        <dl className={styles.terms}>
          <dt>Milestone / proof attempt</dt><dd>{(l.milestone + 1n).toString()} / review #{l.reviewId.toString()}</dd>
          <dt>Active deadline</dt><dd>{deadline === undefined ? "No active delivery clock" : time(deadline)}</dd>
          <dt>Normal review due / final grace deadline</dt><dd>{time(l.reviewDueAt)} / {time(l.reviewDeadline)}</dd>
          <dt>Correction used on this stage</dt><dd>{l.correctionUsed ? "Yes. Another rejection terminates unapproved work." : "No"}</dd>
          <dt>Executor credit / fixed recipient</dt><dd>{money(l.executorCredit)}<br /><span className={styles.address}>{d.executor}</span></dd>
          <dt>Unapproved escrow remainder</dt><dd>{money(d.remaining)}</dd>
          <dt>Earned fee / already collected</dt><dd>{money(d.earnedFee)} / {money(l.collected)}</dd>
        </dl>
        {l.jury && <p className={styles.source}>Milestone {community ? "Members" : "Jury"}: {l.jury.approvals.toString()} approve · {l.jury.rejections.toString()} reject · full-roster threshold {l.jury.threshold.toString()} · your ballot: {l.jury.ballot === 0n ? "not recorded" : l.jury.ballot === 1n ? "approve" : "reject"}.</p>}
        <fieldset disabled={disabled} className={styles.formGrid}>
          <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor={`v4-evidence-${id}`}>Milestone evidence and delivery links</label><textarea id={`v4-evidence-${id}`} rows={4} minLength={20} maxLength={50000} value={evidence} onChange={(event) => setEvidence(event.target.value)} /></div>
          <p className={styles.source}>Only its commitment is stored onchain. Export and share the complete intent with reviewers; never include private credentials.</p>
        </fieldset>
        {button("Preview milestone proof", "delivery:proof", executor && d.status === "AwaitingProof" && s.timestamp < l.deliveryDeadline)}
        <fieldset disabled={disabled} className={styles.formGrid}>
          <label>Import exported proof intent<input type="file" accept="application/json,.json" onChange={async (event) => {
            const file = event.target.files?.[0]; if (!file) return;
            try { if (file.size > 1000000) throw new Error("Proof file must be at most 1 MB."); setProofDocument(await file.text()); setFileError(""); }
            catch (error) { setFileError(error instanceof Error ? error.message : "Proof file could not be read."); }
          }} /></label>
          <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor={`v4-proof-${id}`}>Proof document or exported proof intent JSON</label><textarea id={`v4-proof-${id}`} rows={5} maxLength={1000000} value={proofDocument} onChange={(event) => setProofDocument(event.target.value)} /></div>
          <div className={styles.formLabel}><label htmlFor={`v4-decision-${id}`}>Milestone review decision</label><select id={`v4-decision-${id}`} value={decision} onChange={(event) => setDecision(event.target.value as "approve" | "reject")}><option value="approve">Approve this stage</option><option value="reject">Reject / request the one correction</option></select></div>
          <div className={`${styles.fullWidth} ${styles.formLabel}`}><label htmlFor={`v4-review-reason-${id}`}>Milestone review reason</label><textarea id={`v4-review-reason-${id}`} rows={3} minLength={10} maxLength={10000} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
        </fieldset>
        {fileError && <p role="alert">{fileError}</p>}
        <p className={styles.source}>Preview verifies the complete readable proof against this exact milestone and review ID. A {community ? "Member" : "Jury"} vote alone does not accept a stage; execute quorum separately with the same proof document.</p>
        <div className={styles.tabs}>
          {s.row.mode === "Organizer" ? button("Preview Organizer review", "delivery:decide", organizerReview) : button(community ? "Preview milestone Member vote" : "Preview milestone Jury vote", "delivery:vote", juryReview)}
          {(s.row.mode === "Jury" || community) && button("Preview milestone quorum execution", "delivery:execute", quorum)}
          {button("Preview executor withdrawal", "delivery:withdraw", l.executorCredit > 0n)}
          {button("Preview start next milestone", "delivery:start", executor && d.status === "AwaitingNextMilestone" && l.executorCredit === 0n && s.timestamp < l.startDeadline)}
          {button("Preview expired delivery", "delivery:expire", deadline !== undefined && s.timestamp >= deadline)}
          {button("Preview collect delivery refund", "delivery:collectRefund", d.status === "Terminated" && d.milestones.reduce((sum, stage) => sum + stage.grossAmount, 0n) - d.approvedGross > s.refundRecorded)}
          {button("Preview collect earned fee", "delivery:collectFee", d.earnedFee > l.collected)}
        </div>
      </>}
      {community && <><label className={styles.formLabel}>Underlying revenue-registry request ID (fee collection only)<input disabled={disabled} inputMode="numeric" value={revenueRequestId} onChange={(e) => setRevenueRequestId(e.target.value)} /></label><p className={styles.source}>Never assume this is the Community directory ID. Fee preview verifies that the revenue registry entry resolves the exact underlying request shown above.</p></>}
      <dl className={styles.terms}><dt>{community ? "Human sponsor refund entitlement still unpaid / fixed recipient" : "Organizer refund credit / fixed recipient"}</dt><dd>{money(s.humanRefund)}<br /><span className={styles.address}>{s.row.organizer}</span></dd><dt>Recorded router revenue awaiting forwarding</dt><dd>{money(s.pendingRevenue)} across this router, not just this order</dd><dt>Fixed revenue Treasury</dt><dd className={styles.address}>{deployment.treasury}</dd></dl>
      <div className={styles.tabs}>
        {button("Preview close expired contest", "delivery:expireRequest", (s.row.status === 0 && s.timestamp >= s.row.applicationDeadline) || (s.row.status === 1 && s.timestamp >= s.row.selectionDeadline))}
        {button("Preview organizer refund withdrawal", "delivery:withdrawRefund", s.humanRefund > 0n)}
        {button("Preview forward recorded revenue", "delivery:forwardFee", s.pendingRevenue > 0n)}
      </div>
      <p className={styles.source}>Anyone may relay fixed-payee settlement; tokens never go to an editable destination. V4 earns 3% only from accepted gross stages, all routed to Treasury. Direct token donations are not recorded earned revenue. No submission fee, APY or investor share is created.</p>
      {community && <p className={styles.source}>The Community policy relays unused-budget and terminated-stage refunds to the original human sponsor, including credits already relayed from the child. Pausing the Hub blocks review decisions, not wall-clock deadlines or fixed-payee withdrawals.</p>}
    </>}
  </section>;
}

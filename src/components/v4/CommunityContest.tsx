"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatUnits, type Address } from "viem";
import type { V4Deployment } from "@/lib/v4-config";
import type { ActionClient } from "@/lib/v4-actions";
import { readCommunityContest, type CommunityInput } from "@/lib/v4-community";
import styles from "./sponsored.module.css";

/** Read/form-only child. All wallet actions remain under the parent's shared journal and lock. */
export function CommunityContest({ client, deployment, id, actor, disabled, onPreview }: {
  client: ActionClient; deployment: V4Deployment; id: bigint; actor?: Address;
  disabled: boolean; onPreview: (input: CommunityInput) => void;
}) {
  const [page, setPage] = useState(1n), [candidate, setCandidate] = useState("");
  const [document, setDocument] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["v4-community-contest", deployment, id.toString(), actor, page.toString()],
    queryFn: () => readCommunityContest(client, deployment, id, actor, page), retry: false, staleTime: 0,
  });
  const s = query.data;
  async function importDocument(file?: File) {
    if (!file) return;
    try {
      if (file.size > 1000000) throw new Error("Application intent exceeds 1 MB.");
      setDocument(await file.text()); setError("");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not read the application document."); }
  }
  const preview = (kind: CommunityInput["kind"]) => onPreview({ kind, candidate, reason, document });
  return <section className={styles.panel} aria-label="Community selection and acceptance">
    <div className={styles.sectionHeading}><h2>Choose the executor. Agree before work.</h2><button className={styles.button} type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh Member selection</button></div>
    <p>One historical, non-conflicted Member = one irrevocable ballot. The threshold is strictly more than half of the entire sealed electorate, with at least three approvals. Silence never approves, and the sponsor has no override.</p>
    {query.isFetching && <p role="status">Reading Member ballots and actual applications…</p>}
    {(query.error || error) && <pre role="alert" className={styles.error}>{query.error?.message || error}</pre>}
    {s && !query.error && <>
      <p>Population: {s.row.community!.sealed ? s.row.community!.population.toString() : "Not sealed"}. Threshold: {s.row.community!.sealed ? s.row.community!.threshold.toString() : "Unavailable until complete exclusions"}. Your ballot: {s.ballot === 0n ? "Not cast" : s.ballot === 1n ? "Reject all (final)" : `#${s.ballot - 1n} (final)`}. Reject-all votes: {s.rejectVotes.toString()}.</p>
      <ol className={styles.milestones}>{s.candidates.map((application) => <li key={application.id.toString()}><div>
        <h3>Application #{application.id.toString()} · {formatUnits(application.price, 6)} USDC gross</h3>
        <p className={styles.address}>{application.executor}</p><p>{application.withdrawn ? "Withdrawn; not selectable" : application.executor === s.row.organizer ? "Sponsor application; not selectable by this policy" : "Submitted; not a promise of selection or payment"}. Member votes: {application.votes.toString()}.</p>
        <details><summary>Onchain agreement commitments</summary><p className={styles.hash}>Proposal: {application.proposalHash}</p><p className={styles.hash}>Agreement: {application.agreementHash}</p><p className={styles.hash}>Schedule: {application.scheduleHash}</p></details>
      </div></li>)}</ol>
      {s.candidates.length === 0 && <p>No applications at this confirmed block.</p>}
      <div className={styles.tabs}><button type="button" className={styles.button} disabled={query.isFetching || s.page <= 1n} onClick={() => setPage(s.page - 1n)}>Newer applications</button><span>Page {s.page.toString()} / {s.pages.toString()}</span><button type="button" className={styles.button} disabled={query.isFetching || s.page >= s.pages} onClick={() => setPage(s.page + 1n)}>Older applications</button></div>
      <fieldset disabled={disabled} className={styles.formGrid}>
        <label className={styles.formLabel}>Candidate ID (0 = reject all)<input inputMode="numeric" value={candidate} onChange={(e) => setCandidate(e.target.value)} /></label>
        <div className={styles.fullWidth}><label htmlFor={`community-candidate-document-${id}`}>Readable candidate agreement or exported application intent</label><textarea id={`community-candidate-document-${id}`} rows={6} maxLength={1000000} value={document} onChange={(e) => setDocument(e.target.value)} /><label className={styles.formLabel}>Import candidate application JSON<input type="file" accept=".json,application/json" onChange={(e) => void importDocument(e.target.files?.[0])} /></label></div>
        <div className={styles.fullWidth}><label htmlFor={`community-selection-reason-${id}`}>Why this selection or rejection?</label><textarea id={`community-selection-reason-${id}`} rows={3} maxLength={10000} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      </fieldset>
      <p className={styles.source}>Share the actual full application document with Members. A hash cannot recover its text. For reject-all, candidate 0 needs no agreement. For acceptance/decline the actual selected entry is used, not this editable ID. Acceptance starts the first delivery clock; no built-in arbitration.</p>
      <div className={styles.tabs}>
        <button type="button" className={styles.button} disabled={disabled || s.ballot !== 0n || !s.actorState?.provisionalEligible || !s.row.community!.sealed || s.row.status !== 1} onClick={() => preview("vote")}>Preview Member selection vote</button>
        <button type="button" className={styles.button} disabled={disabled || !s.row.community!.sealed || s.row.status !== 1} onClick={() => preview("executeSelection")}>Preview Community selection execution</button>
        <button type="button" className={styles.button} disabled={disabled || s.delivery?.executor !== actor || s.delivery?.status !== "AwaitingAcceptance"} onClick={() => preview("accept")}>Preview Community agreement acceptance</button>
        <button type="button" className={styles.button} disabled={disabled || s.delivery?.executor !== actor || s.delivery?.status !== "AwaitingAcceptance"} onClick={() => preview("decline")}>Preview Community agreement decline</button>
      </div>
    </>}
  </section>;
}

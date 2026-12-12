"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { formatUnits } from "viem";
import { FaArrowRight, FaClipboardList, FaGavel, FaRotateRight, FaShieldHalved, FaUsers, FaWallet } from "react-icons/fa6";
import { configuredV4Deployment, v4RequestHref, type V4DirectoryKind } from "@/lib/v4-config";
import { readV4Detail, readV4Directory, type V4ReadClient, type V4Row } from "@/lib/v4-read";
import { defaultChain } from "@/lib/web3";
import styles from "./sponsored.module.css";
import { SponsoredRequestActions } from "./SponsoredRequestActions";
import { SponsoredCommunitySetup } from "./SponsoredCommunitySetup";

function amount(value: bigint) { return `${formatUnits(value, 6)} USDC`; }
function date(value: bigint) {
  if (value === 0n) return "Not started";
  if (value > 8640000000000n) return `Unix ${value}`;
  return new Date(Number(value) * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");
}
function Address({ value }: { value: string }) {
  const explorer = defaultChain.id === 5042002 ? defaultChain.blockExplorers?.default.url : undefined;
  return explorer ? <a href={`${explorer}/address/${value}`} target="_blank" rel="noreferrer" className={styles.address}>{value}</a> : <code className={styles.address}>{value}</code>;
}
function useEnvironment() {
  const client = usePublicClient({ chainId: defaultChain.id });
  const [environment] = useState(() => {
    try { return { deployment: configuredV4Deployment(), error: null }; }
    catch (error) { return { deployment: null, error: error instanceof Error ? error.message : "Invalid V4 configuration." }; }
  });
  const mismatch = environment.deployment && environment.deployment.chainId !== defaultChain.id;
  return { client, deployment: environment.deployment, error: mismatch ? "V4 deployment chain differs from the app read network. Configure the matching test network and restart the app." : environment.error };
}

function Boundary({ error, configured }: { error: string | null; configured: boolean }) {
  if (error) return <div role="alert" className={styles.error}><strong>V4 configuration could not be used.</strong><p>{error}</p></div>;
  if (configured) return null;
  return <section className={styles.notice} data-testid="v4-unconfigured"><FaShieldHalved aria-hidden="true" /><div><h2>No V4 deployment is configured.</h2><p>This client has no reviewed V4 release configuration for the selected network. This is not a directory with zero jobs: no onchain directory has been read. Check the published Arc Testnet release and the selected network configuration.</p><p>No wallet signature, token approval or payment is requested here. V2 and V3 remain separate.</p></div></section>;
}

export function SponsoredDirectory() {
  const environment = useEnvironment();
  const [kind, setKind] = useState<V4DirectoryKind>("direct");
  const [page, setPage] = useState(1n);
  const query = useQuery({
    queryKey: ["v4-directory", environment.deployment, kind, page.toString()],
    enabled: Boolean(environment.client && environment.deployment && !environment.error),
    queryFn: () => readV4Directory(environment.client as unknown as V4ReadClient, environment.deployment!, kind, page),
    retry: false, staleTime: 30_000,
  });
  const data = query.data;
  return <div className={styles.workspace}>
    <header className={styles.hero}>
      <p className={styles.eyebrow}>BERT V4 / Sponsored Requests</p>
      <h1>A clear brief.<br /><span>Accountable delivery.</span></h1>
      <p>Organizers define the work and fund its budget. Applicants propose a solution. The selected executor delivers agreed milestones, reviewed by the organizer, a fixed Jury or a Community.</p>
      <div className={styles.pills}><span>Prefunded, isolated budgets</span><span>3% of accepted gross</span><span>Test assets only / no arbitration</span></div>
      <Link href="/v4/create" className={styles.link}>Prepare a sponsored brief <FaArrowRight aria-hidden="true" /></Link>
    </header>
    <div className={styles.modes}>
      <Mode icon={<FaWallet />} title="Organizer" text="The sponsor chooses and reviews. Clear terms, but acceptance still depends on the sponsor." />
      <Mode icon={<FaGavel />} title="Jury" text="A fixed independent roster selects and reviews by a strict majority of its full membership." />
      <Mode icon={<FaUsers />} title="Community" text="One eligible historical Member address, one vote. Full-cohort majority and at least three approvals." />
    </div>
    <Boundary error={environment.error} configured={Boolean(environment.deployment)} />
    <section className={styles.panel}>
      <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Contract-backed directory</p><h2>Explore the briefs</h2></div><button type="button" className={styles.button} onClick={() => void query.refetch()} disabled={!environment.deployment || Boolean(environment.error) || query.isFetching}><FaRotateRight aria-hidden="true" /> Refresh</button></div>
      <div className={styles.tabs} aria-label="Request directory">
        {(["direct", "community"] as const).map((value) => <button type="button" key={value} aria-pressed={kind === value} onClick={() => { setKind(value); setPage(1n); }}>{value === "direct" ? "Organizer & Jury" : "Community requests"}</button>)}
      </div>
      {query.isFetching && <p role="status">Reading one pinned block. No transaction is being sent…</p>}
      {query.error && <div role="alert" className={styles.error}><strong>The directory could not be confirmed.</strong><p>{query.error.message}</p><p>An unavailable read is not an empty directory or a confirmed zero balance.</p></div>}
      {data && !query.error && <>
        <p className={styles.source}>{data.count.toString()} directory entries, including unfunded drafts · block {data.block.toString()} · chain {environment.deployment!.chainId}</p>
        <Address value={data.registry} />
        {data.errors.length > 0 && <div role="alert" className={styles.error}><strong>Partial results. Missing entries are not zero-value requests.</strong>{data.errors.map((error) => <p key={error}>{error}</p>)}</div>}
        {data.count === 0n && <div className={styles.empty}><FaClipboardList aria-hidden="true" /><h3>No entries at this confirmed block.</h3><p>This configured registry returned a count of zero. It does not describe another registry or network.</p></div>}
        <div className={styles.rows}>{data.rows.map((row) => <RequestCard key={row.address} row={row} />)}</div>
        <div className={styles.pagination}><button type="button" className={styles.button} disabled={query.isFetching || data.page === 1n} onClick={() => setPage(data.page - 1n)}>Newer</button><span>Page {data.page.toString()} / {data.pages.toString()}</span><button type="button" className={styles.button} disabled={query.isFetching || data.page >= data.pages} onClick={() => setPage(data.page + 1n)}>Older</button></div>
      </>}
      {!environment.deployment && !environment.error && <p className={styles.source}>Configure explicit test deployment roots to inspect real records. No sample orders or invented balances are displayed.</p>}
    </section>
    <TrustNotice />
  </div>;
}

function Mode({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <article className={styles.mode}><span className={styles.icon}>{icon}</span><h2>{title}</h2><p>{text}</p></article>;
}
function RequestCard({ row }: { row: V4Row }) {
  return <article className={styles.request}>
    <div className={styles.cardTop}><span>{row.mode} / #{row.id.toString()}</span><span className={styles.status} data-state={row.status}>{row.phase}</span></div>
    <h3>Sponsored brief #{row.id.toString()}</h3>
    <p className={styles.source}>Onchain brief commitment. Human-readable content is not fetched or invented from a hash.</p>
    <code className={styles.hash}>{row.briefHash}</code>
    <div className={styles.facts}><div><span>Maximum gross budget</span><strong>{amount(row.budget)}</strong></div><div><span>Applications, including withdrawn</span><strong>{row.applications.toString()}</strong></div></div>
    <p>Applications until {date(row.applicationDeadline)}</p>
    <Link className={styles.link} href={v4RequestHref(row.kind, row.id)}>Inspect terms and delivery <FaArrowRight aria-hidden="true" /></Link>
  </article>;
}

export function SponsoredDetail({ kind, id }: { kind: V4DirectoryKind; id: string }) {
  const environment = useEnvironment();
  const query = useQuery({
    queryKey: ["v4-detail", environment.deployment, kind, id],
    enabled: Boolean(environment.client && environment.deployment && !environment.error),
    queryFn: () => readV4Detail(environment.client as unknown as V4ReadClient, environment.deployment!, kind, BigInt(id)),
    retry: false, staleTime: 30_000,
  });
  const data = query.data;
  return <div className={styles.workspace}>
    <Link className={styles.link} href="/v4">← Sponsored requests</Link>
    <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>V4 / {kind === "community" ? "Community directory" : "Revenue directory"}</p><h1>Request #{id}</h1></div><button type="button" className={styles.button} disabled={!environment.deployment || Boolean(environment.error) || query.isFetching} onClick={() => void query.refetch()}><FaRotateRight aria-hidden="true" /> Refresh</button></div>
    <Boundary error={environment.error} configured={Boolean(environment.deployment)} />
    {query.isFetching && <p role="status">Confirming terms, provenance and custody at one block…</p>}
    {query.error && <div role="alert" className={styles.error}><strong>Request could not be confirmed.</strong><p>{query.error.message}</p><p>No successful action or zero balance is inferred.</p></div>}
    {data && !query.error && <>
      <p className={styles.source}>RPC snapshot · block {data.block.toString()} · {date(data.timestamp)} · chain {environment.deployment!.chainId}</p>
      <section className={styles.panel}>
        <span className={styles.status} data-state={data.row.status}>{data.row.phase}</span>
        <div className={styles.facts}><div><span>Decision mode</span><strong>{data.row.mode}</strong></div><div><span>Original gross budget</span><strong>{amount(data.row.budget)}</strong></div><div><span>Application count</span><strong>{data.row.applications.toString()}</strong></div></div>
        <p>Applications close: <strong>{date(data.row.applicationDeadline)}</strong>. Selection closes: <strong>{date(data.row.selectionDeadline)}</strong>.</p>
        <details className={styles.fold}><summary>Fixed terms, addresses and provenance</summary>
        <dl className={styles.terms}><dt>Directory entry</dt><dd><Address value={data.row.address} /></dd><dt>Underlying request</dt><dd><Address value={data.row.request} /></dd><dt>Human organizer</dt><dd><Address value={data.row.organizer} /></dd><dt>Brief commitment</dt><dd><code>{data.row.briefHash}</code></dd><dt>Application deadline</dt><dd>{date(data.row.applicationDeadline)}</dd><dt>Selection deadline</dt><dd>{date(data.row.selectionDeadline)}</dd><dt>Selected application</dt><dd>{data.row.selectedApplication === 0n ? "None selected" : `#${data.row.selectedApplication}`}</dd></dl>
        {data.row.community && <>
          <h3>Frozen Community electorate</h3>
          <dl className={styles.terms}>
            <dt>Community Hub</dt><dd><Address value={data.row.community.hub} /></dd>
            <dt>Historical block</dt><dd>{data.row.community.snapshotBlock.toString()}</dd>
            <dt>Eligible population</dt><dd>{data.row.community.sealed ? data.row.community.population.toString() : "Not finalized: applicant exclusion pending"}</dd>
            <dt>Approvals required</dt><dd>{data.row.community.sealed ? data.row.community.threshold.toString() : "Not finalized (never automatic approval)"}</dd>
            <dt>Conflict processing</dt><dd>{data.row.community.sealed ? "Electorate sealed" : `${data.row.community.processed} applications processed; electorate not sealed`}</dd>
          </dl>
          <p>Community directory ID is not the underlying revenue-registry ID. They must be resolved separately before fee actions.</p>
        </>}
        </details>
      </section>
      {data.delivery && <section className={styles.panel}><h2>Milestone delivery</h2>
        {!data.delivery ? <p>No delivery escrow has been assigned at this block. A directory entry is not a funded execution contract.</p> : <>
          <div className={styles.facts}><div><span>Delivery state</span><strong>{data.delivery.status}</strong></div><div><span>Accepted gross</span><strong>{amount(data.delivery.approvedGross)}</strong></div><div><span>Earned fee, not necessarily collected</span><strong>{amount(data.delivery.earnedFee)}</strong></div></div>
          <p>Executor: <Address value={data.delivery.executor} /></p><p>Escrow: <Address value={data.delivery.address} /></p>
          {data.delivery.accounting[4] > 0n && <p role="alert" className={styles.error}>Custody shortfall: {amount(data.delivery.accounting[4])}. This is not available spending money.</p>}
          <ol className={styles.milestones}>{data.delivery.milestones.map((stage, index) => <li key={index}><span className={styles.stage}>{String(index + 1).padStart(2, "0")}</span><div><h3>{amount(stage.grossAmount)} gross</h3><p>Delivery window: {stage.deliveryWindow.toString()} seconds</p><code className={styles.hash}>{stage.requirementsHash}</code></div></li>)}</ol>
        </>}
      </section>}
      {kind === "direct" && <SponsoredRequestActions deployment={environment.deployment!} row={data.row} onConfirmed={() => { void query.refetch(); }} />}
      {kind === "community" && <SponsoredCommunitySetup deployment={environment.deployment!} id={data.row.id} onConfirmed={() => { void query.refetch(); }} />}
      <details className={`${styles.panel} ${styles.fold}`}><summary>Deployment checks and request refund ledger</summary><p>Actions require reviewed runtime pins. Arc Testnet additionally requires an installed, approved release manifest and canonical deployment/Factory checks. Without that release, public writes stay disabled. Nonzero addresses or matching getters alone do not enable spending. Mainnet is not supported.</p><p>Underlying request refund credit: {amount(data.row.refundCredit)}. {data.row.kind === "community" ? "This belongs to the Community policy; the separate delivery panel checks the human sponsor's cumulative refund entitlement." : "This is the request ledger, not the organizer wallet balance."}</p></details>
    </>}
    <TrustNotice />
  </div>;
}

function TrustNotice() {
  return <aside className={styles.disclosure}><FaShieldHalved aria-hidden="true" /><div><h2>Know who decides before you work.</h2><p>V4 enforces the agreed payment rules, not objective work quality. There is no built-in arbitration. Silence does not automatically approve a milestone. Earlier accepted credits survive a later timeout; unapproved money follows the fixed refund path.</p><p>Free applications, zero refund fee. The 3% commission is withheld only from accepted milestone gross. No equity, APY or rights to another Treasury. Address-level exclusions do not detect related wallets.</p></div></aside>;
}

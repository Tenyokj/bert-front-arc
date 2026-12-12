"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FiRefreshCw, FiDatabase } from "react-icons/fi";
import { formatUnits } from "viem";
import { useReadContract } from "wagmi";
import {
  contracts,
  fundingPoolAbi,
  grantManagerAbi,
  ideaRegistryAbi,
  usdcAbi,
  votingSystemAbi,
} from "@/lib/contracts";
import { communityContracts, communityFactoryAbi } from "@/lib/community-contracts";
import { SiteFrame } from "@/components/site/SiteFrame";
import { fetchAllIdeasFromSubgraph, hasSubgraphConfigured } from "@/lib/subgraph";
import { USDC_DECIMALS } from "@/lib/dapp-onchain";
import { ProtocolMetrics } from "@/components/site/ProtocolMetrics";

function formatUsdc(value?: bigint) {
  if (value === undefined) return "—";
  const num = Number(formatUnits(value, USDC_DECIMALS));
  if (!Number.isFinite(num)) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(num);
}

function formatInt(value?: bigint) {
  if (value === undefined) return "—";
  return new Intl.NumberFormat("en-US").format(Number(value));
}

function formatSeconds(value?: bigint) {
  if (value === undefined) return "—";
  const sec = Number(value);
  if (!Number.isFinite(sec)) return "—";
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  if (min < 60) return rem ? `${min}m ${rem}s` : `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export default function ProtocolStatsPage() {
  const [subgraphIdeaCount, setSubgraphIdeaCount] = useState<bigint | null>(null);
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [indexRefresh, setIndexRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadSubgraphIdeaCount() {
      if (!hasSubgraphConfigured()) {
        if (!cancelled) setSubgraphIdeaCount(null);
        return;
      }

      try {
        const ideas = await fetchAllIdeasFromSubgraph();
        if (!cancelled) setSubgraphIdeaCount(BigInt(ideas.length));
      } catch {
        if (!cancelled) setSubgraphIdeaCount(null);
      }
    }

    void loadSubgraphIdeaCount();
    return () => {
      cancelled = true;
    };
  }, [indexRefresh]);

  const { data: totalPoolBalance, isPending: poolLoading, isError: poolReadFailed, dataUpdatedAt: poolReadAt } = useReadContract({
    address: contracts.fundingPool,
    abi: fundingPoolAbi,
    functionName: "totalPoolBalance",
    query: { enabled: Boolean(contracts.fundingPool) },
  });

  const { data: protocolReserve } = useReadContract({
    address: contracts.fundingPool,
    abi: fundingPoolAbi,
    functionName: "protocolReserve",
    query: { enabled: Boolean(contracts.fundingPool) },
  });

  const { data: distributionCount } = useReadContract({
    address: contracts.fundingPool,
    abi: fundingPoolAbi,
    functionName: "getDistributionCount",
    query: { enabled: Boolean(contracts.fundingPool) },
  });

  const { data: poolPaused } = useReadContract({
    address: contracts.fundingPool,
    abi: fundingPoolAbi,
    functionName: "isPaused",
    query: { enabled: Boolean(contracts.fundingPool) },
  });

  const { data: currentRoundId } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "currentRoundId",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: ideasPerRound } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "IDEAS_PER_ROUND",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: votingDuration } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "VOTING_DURATION",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: minStake } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "minStake",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: votingPaused } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "isPaused",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: humanOnlyVoting } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "humanOnlyVoting",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: maxVoteAmount } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "maxVoteAmount",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: backerMilestonesEnabled } = useReadContract({
    address: contracts.votingSystem,
    abi: votingSystemAbi,
    functionName: "backerMilestonesEnabled",
    query: { enabled: Boolean(contracts.votingSystem) },
  });

  const { data: backerInitialPayout } = useReadContract({
    address: contracts.grantManager,
    abi: grantManagerAbi,
    functionName: "BACKER_INITIAL_PAYOUT_PERCENT",
    query: { enabled: Boolean(contracts.grantManager) },
  });

  const { data: backerMilestoneQuorumBps } = useReadContract({
    address: contracts.grantManager,
    abi: grantManagerAbi,
    functionName: "BACKER_MILESTONE_QUORUM_BPS",
    query: { enabled: Boolean(contracts.grantManager) },
  });

  const { data: backerMinApproveBackers } = useReadContract({
    address: contracts.grantManager,
    abi: grantManagerAbi,
    functionName: "BACKER_MIN_APPROVE_BACKERS",
    query: { enabled: Boolean(contracts.grantManager) },
  });

  const { data: backerMilestoneGraceWindow } = useReadContract({
    address: contracts.grantManager,
    abi: grantManagerAbi,
    functionName: "BACKER_MILESTONE_GRACE_WINDOW",
    query: { enabled: Boolean(contracts.grantManager) },
  });

  const { data: totalIdeas } = useReadContract({
    address: contracts.ideaRegistry,
    abi: ideaRegistryAbi,
    functionName: "totalIdeas",
    query: { enabled: Boolean(contracts.ideaRegistry) },
  });

  const { data: pledgeFeeBps } = useReadContract({
    address: contracts.fundingPool,
    abi: fundingPoolAbi,
    functionName: "pledgeFeeBps",
    query: { enabled: Boolean(contracts.fundingPool) },
  });

  const { data: grantPaused } = useReadContract({
    address: contracts.grantManager,
    abi: grantManagerAbi,
    functionName: "isPaused",
    query: { enabled: Boolean(contracts.grantManager) },
  });

  const { data: totalSupply } = useReadContract({
    address: contracts.usdc,
    abi: usdcAbi,
    functionName: "totalSupply",
    query: { enabled: Boolean(contracts.usdc) },
  });

  const { data: communityCount } = useReadContract({
    address: communityContracts.factory,
    abi: communityFactoryAbi,
    functionName: "communityCount",
    query: { enabled: Boolean(communityContracts.factory) },
  });
  const currentRoundIdValue = currentRoundId as bigint | undefined;
  const totalIdeasValue =
    (totalIdeas as bigint | undefined) ?? subgraphIdeaCount ?? undefined;
  const totalRounds = currentRoundIdValue === undefined ? undefined : currentRoundIdValue > 1n ? currentRoundIdValue - 1n : 0n;

  return (
    <SiteFrame route="/protocol-stats">
      <div className="mx-auto max-w-[1450px] px-6 py-8 md:px-10 lg:px-14">


        <main className="mt-10 space-y-8" data-kind="metrics">
          <section>
            <p className="text-xs uppercase tracking-[0.28em] text-teal-600">Protocol Stats</p>
            <h1 className="mt-3 text-4xl font-semibold text-slate-900 dark:text-slate-100">The protocol.<br />In actual numbers.</h1>
            <p className="mt-4 max-w-4xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              This page gives one operational view for protocol operators and contributors. It centralizes key read-only values from
              core contracts so you do not need to open each dApp screen to validate protocol state.
            </p>
            <p className="mt-2 max-w-4xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Activity cards use a pinned block and include configured historical Factories. Technical reads below are independent, not one atomic
              block snapshot, with an indexed fallback for the idea count. A dash never means zero. The separate technical Community counter covers only the configured active Factory.
            </p>
            <div className="metrics-toolbar">
              <p role="status"><FiDatabase aria-hidden />{poolReadFailed ? "Pool read unavailable. Other reads may still succeed." : !contracts.fundingPool ? "Pool address not configured." : poolLoading ? "Reading the configured testnet contracts…" : `Pool read received ${new Date(poolReadAt).toLocaleTimeString("en-GB")}`}</p>
              <button type="button" disabled={refreshing} onClick={async () => {
                setRefreshing(true);
                try { await queryClient.refetchQueries({ queryKey: ["readContract"], type: "active" }); setIndexRefresh((value) => value + 1); }
                finally { setRefreshing(false); }
              }}><FiRefreshCw aria-hidden />{refreshing ? "Refreshing…" : "Refresh reads"}</button>
              <a href="https://bertdao-console.vercel.app" target="_blank" rel="noreferrer">Explore the full Console</a>
            </div>
          </section>

          <ProtocolMetrics />
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Recorded Pool Custody</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatUsdc(totalPoolBalance as bigint | undefined)} USDC</p>
              <p className="mt-1 text-xs text-slate-500">FundingPool.totalPoolBalance()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Protocol Reserve</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatUsdc(protocolReserve as bigint | undefined)} USDC</p>
              <p className="mt-1 text-xs text-slate-500">FundingPool.protocolReserve()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Distributions</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatInt(distributionCount as bigint | undefined)}</p>
              <p className="mt-1 text-xs text-slate-500">FundingPool.getDistributionCount()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Total Ideas</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatInt(totalIdeasValue)}</p>
              <p className="mt-1 text-xs text-slate-500">{totalIdeas !== undefined ? "IdeaRegistry.totalIdeas()" : subgraphIdeaCount !== null ? "Subgraph IdeaCreated index" : "No count available"}</p>
            </article>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Total Rounds</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatInt(totalRounds)}</p>
              <p className="mt-1 text-xs text-slate-500">VotingSystem.currentRoundId()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Ideas Per Round</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatInt(ideasPerRound as bigint | undefined)}</p>
              <p className="mt-1 text-xs text-slate-500">VotingSystem.IDEAS_PER_ROUND()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Voting Duration</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatSeconds(votingDuration as bigint | undefined)}</p>
              <p className="mt-1 text-xs text-slate-500">VotingSystem.VOTING_DURATION()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Min Stake</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatUsdc(minStake as bigint | undefined)} USDC</p>
              <p className="mt-1 text-xs text-slate-500">VotingSystem.minStake()</p>
            </article>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <article className="rounded-xl border border-amber-200/30 bg-[linear-gradient(180deg,rgba(120,53,15,0.12),rgba(51,24,12,0.18))] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-amber-300">Max vote per idea</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {formatUsdc(maxVoteAmount as bigint | undefined)} USDC
              </p>
              <p className="mt-1 text-xs text-slate-500">Per-wallet influence cap applied to each idea in a round</p>
            </article>
            <article className="rounded-xl border border-teal-200/30 bg-[linear-gradient(180deg,rgba(13,148,136,0.12),rgba(15,23,42,0.14))] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-teal-300">Human-only voting</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">
                {humanOnlyVoting === undefined ? "—" : humanOnlyVoting ? "Enabled" : "Disabled"}
              </p>
              <p className="mt-1 text-xs text-slate-500">Voting access requires an active onchain verification record</p>
            </article>
          </section>

          <section className="rounded-2xl border border-cyan-300/20 bg-[linear-gradient(135deg,rgba(8,145,178,0.12),rgba(49,46,129,0.14))] p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">V2.3 Backer Milestones</p>
                <h2 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">Live delivery safeguards</h2>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">Applies to rounds started after V2.3 activation.</p>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Mode</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{backerMilestonesEnabled === undefined ? "—" : backerMilestonesEnabled ? "Enabled" : "Disabled"}</p><p className="mt-1 text-xs text-slate-500">Winning pledgers validate proof</p></article>
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Release Rail</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{backerInitialPayout == null ? "—" : `${backerInitialPayout.toString()} / 40 / 40`}</p><p className="mt-1 text-xs text-slate-500">Author net grant; fee accounted separately</p></article>
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Proof Quorum</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{backerMilestoneQuorumBps === undefined ? "—" : `${Number(backerMilestoneQuorumBps) / 100}%`}</p><p className="mt-1 text-xs text-slate-500">Of total winning pledge weight</p></article>
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Approval Floor</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">2/3 + {backerMinApproveBackers?.toString() ?? "—"}</p><p className="mt-1 text-xs text-slate-500">Participating weight + backers</p></article>
            </div>
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Review window: 14 days. No quorum opens one {formatSeconds(backerMilestoneGraceWindow as bigint | undefined)} grace period; continued silence makes unreleased escrow refundable rather than releasing it automatically.</p>
          </section>

          <section className="rounded-2xl border border-violet-300/20 bg-[linear-gradient(135deg,rgba(76,29,149,0.2),rgba(8,47,73,0.22))] p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-200">Community Layer</p>
                <h2 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">Live Community Factory and execution safeguards</h2>
              </div>
              <Link href="/v3/communities" className="text-sm font-semibold text-violet-100 underline decoration-violet-300/40 underline-offset-4 hover:text-white">Open Community directory</Link>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Communities · active Factory</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{communityContracts.factory ? formatInt(communityCount as bigint | undefined) : "Not configured"}</p><p className="mt-1 text-xs text-slate-500">CommunityFactory.communityCount()</p></article>
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Governance Lanes</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">4</p><p className="mt-1 text-xs text-slate-500">Admin and Member · Binary and Slate</p></article>
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Release Rail</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">20 / 40 / 40</p><p className="mt-1 text-xs text-slate-500">Initial tranche plus two reviewed milestones</p></article>
              <article className="rounded-xl border border-white/15 bg-slate-950/20 p-4"><p className="text-xs uppercase tracking-[0.18em] text-slate-400">Review Threshold</p><p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">40% · 66.67%</p><p className="mt-1 text-xs text-slate-500">Eligible winner-weight quorum and participating-weight approval</p></article>
            </div>
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Each Community fixes its own executor and timing configuration at deployment. Only sealed winning supporters review delivery; failed plans return unreleased budget pro rata to those supporters.</p>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Pledge Fee</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{pledgeFeeBps === undefined ? "—" : `${Number(pledgeFeeBps) / 100}%`}</p>
              <p className="mt-1 text-xs text-slate-500">FundingPool.pledgeFeeBps()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">USDC Total Supply</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{formatUsdc(totalSupply as bigint | undefined)} USDC</p>
              <p className="mt-1 text-xs text-slate-500">Network-wide USDC.totalSupply(), not BERT custody</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Settlement Asset</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">USDC</p>
              <p className="mt-1 text-xs text-slate-500">Stablecoin-native funding flow</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Funding Mode</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">Arc + USDC</p>
              <p className="mt-1 text-xs text-slate-500">Direct wallet funding model</p>
            </article>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Chain Profile</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">Arc</p>
              <p className="mt-1 text-xs text-slate-500">Stablecoin settlement environment</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Funding Pool State</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{poolPaused === undefined ? "—" : poolPaused ? "Paused" : "Active"}</p>
              <p className="mt-1 text-xs text-slate-500">FundingPool.isPaused()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Voting State</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{votingPaused === undefined ? "—" : votingPaused ? "Paused" : "Active"}</p>
              <p className="mt-1 text-xs text-slate-500">VotingSystem.isPaused()</p>
            </article>
            <article className="rounded-xl border border-white/15 bg-white/[0.03] p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Grant Manager State</p>
              <p className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{grantPaused === undefined ? "—" : grantPaused ? "Paused" : "Active"}</p>
              <p className="mt-1 text-xs text-slate-500">GrantManager.isPaused()</p>
            </article>
          </section>

          <section className="flex flex-wrap gap-2">
            <Link href="/rounds" className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100">Rounds</Link>
            <Link href="/pool" className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100">Pool</Link>
            <Link href="/policy-docs" className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100">Policy Docs</Link>
            <Link href="/on-chain-votes" className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white">On-chain Votes</Link>
            <Link href="/v3/communities" className="rounded-full border border-violet-300/35 px-4 py-2 text-xs font-semibold text-violet-900 dark:text-violet-100">Communities</Link>
          </section>
        </main>

                       </div>
    </SiteFrame>
  );
}

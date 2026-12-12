"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { formatUnits } from "viem";
import { FiArrowUpRight, FiActivity } from "react-icons/fi";
import { contracts } from "@/lib/contracts";
import { communityContracts } from "@/lib/community-contracts";
import { getCommunityFactories } from "@/lib/community-reference";
import { defaultChain } from "@/lib/web3";
import { configuredV4Deployment } from "@/lib/v4-config";
import { readProtocolMetrics } from "@/lib/protocol-metrics";
import styles from "./protocol-metrics.module.css";

const labels = {
  custody: ["Held in the global Pool", "Test USDC", "Funds in custody, including bonds and escrow. Not team income."],
  ideas: ["Ideas put forward", "", "All V2 ideas, not only winners."],
  rounds: ["Funding rounds created", "", "Includes any active round."],
  funded: ["Ideas receiving funding", "", "V2 ideas with at least one actual grant payment."],
  released: ["Paid to V2 builders", "Test USDC", "Actual net grant releases, not pledged or promised budgets."],
  communities: ["Communities created", "", "All configured Factory generations, including retained history. Not a Member count."],
  completedRequests: ["V4 deliveries approved", "", "Every milestone approved; withdrawals may still be pending."],
} as const;

export function ProtocolMetrics({ group = "all" }: { group?: "funding" | "delivery" | "all" }) {
  const client = usePublicClient({ chainId: defaultChain.id });
  let registry;
  try { const config = configuredV4Deployment(); if (config?.chainId === defaultChain.id) registry = config.registry; } catch { /* Invalid V4 configuration never becomes a zero total. */ }
  const addresses = { ...contracts, factory: communityContracts.factory, factories: getCommunityFactories(defaultChain.id), v4Registry: registry };
  const query = useQuery({
    queryKey: ["protocol-metrics", defaultChain.id, addresses],
    enabled: Boolean(client), staleTime: 60_000, retry: 1,
    queryFn: () => readProtocolMetrics(client!, addresses),
  });
  const keys = group === "funding" ? ["custody", "ideas", "rounds"] as const
    : group === "delivery" ? ["funded", "released", "communities", "completedRequests"] as const
      : Object.keys(labels) as (keyof typeof labels)[];
  return <section className={styles.section} aria-label={`${group} protocol activity`}>
    <div className={styles.heading}><div><p><FiActivity aria-hidden /> READ THE ACTIVITY, NOT A PROMISE</p><h2>{group === "funding" ? "Ideas. Support. Actual activity." : "From decisions to delivery."}</h2></div><Link href="/protocol-stats">Explore the numbers <FiArrowUpRight aria-hidden /></Link></div>
    <div className={styles.grid}>{keys.map((key) => {
      const metric = query.data?.values[key];
      const value = metric?.value;
      const unavailable = query.isError || query.isRefetchError || value === null || value === undefined;
      return <article key={key}><p>{labels[key][0]}</p><strong>{query.isPending ? "Reading…" : unavailable ? "Unavailable" : labels[key][1] ? Number(formatUnits(value!, 6)).toLocaleString("en-US", { maximumFractionDigits: 2 }) : value!.toLocaleString("en-US")}</strong><span>{labels[key][1]}</span><p>{labels[key][2]}</p><details><summary>What is counted?</summary><p>{query.isError || query.isRefetchError ? "Snapshot refresh failed. No live total is asserted." : metric?.note || "Waiting for a confirmed contract read."}</p></details></article>;
    })}</div>
    <div className={styles.source} role="status"><span>{query.data ? `Chain ${query.data.chainId} · Block ${query.data.block} · ${new Date(Number(query.data.timestamp) * 1000).toISOString()} · historical snapshot, not a live ticker` : "Read-only contract data. Unavailable never means zero."}</span><button type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>{query.isFetching ? "Reading…" : "Refresh numbers"}</button></div>
  </section>;
}

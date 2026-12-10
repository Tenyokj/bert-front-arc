import { zeroAddress, type Abi, type Address, type PublicClient } from "viem";

export const metricsAbi = [
  { type: "function", name: "currentRoundId", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "totalIdeas", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "communityCount", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "requestCount", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "requests", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "deliveryEscrow", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "status", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "getGrantPayout", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [
    { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "uint256" },
    { type: "bool" }, { type: "bool" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }, { type: "bool" },
  ] },
] as const satisfies Abi;

type Metric = { value: bigint | null; note: string };
export type ProtocolMetrics = { block: bigint; timestamp: bigint; chainId: number; values: Record<string, Metric> };
export type MetricsAddresses = { fundingPool?: Address; usdc?: Address; ideaRegistry?: Address; votingSystem?: Address; grantManager?: Address; factory?: Address; factories?: Address[]; v4Registry?: Address };
const uint = (value: unknown) => {
  if (typeof value !== "bigint" || value < 0n) throw new Error("Invalid onchain counter");
  return value;
};
export function roundsCreated(nextId: unknown) {
  const next = uint(nextId);
  if (next < 1n) throw new Error("Uninitialized voting counter");
  return next - 1n;
}
export function sumGrantPayouts(rows: readonly unknown[]) {
  const funded = new Set<string>();
  let released = 0n;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 10 || typeof row[4] !== "boolean") throw new Error("Invalid grant payout");
    const idea = uint(row[0]), amount = uint(row[3]), budget = uint(row[2]);
    if (amount > budget || (amount > 0n && (!row[4] || !idea))) throw new Error("Inconsistent grant payout");
    if (row[4] && amount > 0n) funded.add(idea.toString());
    released += amount;
  }
  return { funded: BigInt(funded.size), released };
}

/** Complete bounded scans only. Never return a page length as a protocol total. */
export async function readProtocolMetrics(client: PublicClient, addresses: MetricsAddresses): Promise<ProtocolMetrics> {
  const chainId = await client.getChainId();
  if (client.chain && client.chain.id !== chainId) throw new Error("RPC chain does not match the configured metrics deployment");
  const block = await client.getBlock();
  if (block.number === null || !block.hash) throw new Error("No canonical metrics block");
  const values: ProtocolMetrics["values"] = {};
  const read = async (address: Address | undefined, functionName: string, args: readonly unknown[] = []) => {
    if (!address || address === zeroAddress) throw new Error("Not configured");
    return client.readContract({ address, abi: metricsAbi as Abi, functionName, args, blockNumber: block.number! });
  };
  const metric = async (key: string, fn: () => Promise<bigint>, note: string) => {
    try { values[key] = { value: uint(await fn()), note }; }
    catch (error) { values[key] = { value: null, note: error instanceof Error ? error.message : "Read unavailable" }; }
  };
  let tokenConfirmed = false;
  try { tokenConfirmed = Number(await read(addresses.usdc, "decimals")) === 6; } catch { /* Missing token metadata is not evidence of six decimals. */ }
  await Promise.all([
    metric("custody", async () => { if (!addresses.fundingPool) throw new Error("Pool not configured"); if (!tokenConfirmed) throw new Error("Six-decimal settlement token not confirmed"); return uint(await read(addresses.usdc, "balanceOf", [addresses.fundingPool])); }, "USDC.balanceOf(Pool); includes locked obligations, not spendable reserve"),
    metric("ideas", async () => uint(await read(addresses.ideaRegistry, "totalIdeas")), "V2 IdeaRegistry.totalIdeas; includes all lifecycle states"),
    metric("rounds", async () => roundsCreated(await read(addresses.votingSystem, "currentRoundId")), "V2 rounds created, including an active round; next round ID minus one"),
    metric("communities", async () => {
      const factories = [...new Map((addresses.factories ?? (addresses.factory ? [addresses.factory] : [])).map((factory) => [factory.toLowerCase(), factory])).values()];
      if (!factories.length) throw new Error("Community Factories not configured");
      const counts = await Promise.all(factories.map((factory) => read(factory, "communityCount")));
      return counts.reduce<bigint>((sum, count) => sum + uint(count), 0n);
    }, `All configured distinct Factory generations: ${(addresses.factories ?? (addresses.factory ? [addresses.factory] : [])).join(", ")}; created/reserved identities, not a count of active Members`),
  ]);
  try {
    if (!tokenConfirmed) throw new Error("Six-decimal settlement token not confirmed");
    const rounds = values.rounds.value;
    if (rounds === null) throw new Error("Round count unavailable; no partial grant total");
    if (!addresses.grantManager) throw new Error("GrantManager not configured");
    if (rounds > 200n) throw new Error("Full grant scan exceeds 200 rounds; an indexed total is required");
    const rows: unknown[] = [];
    for (let first = 1n; first <= rounds; first += 8n) {
      const ids = Array.from({ length: Number(rounds - first + 1n > 8n ? 8n : rounds - first + 1n) }, (_, index) => first + BigInt(index));
      rows.push(...await Promise.all(ids.map((id) => read(addresses.grantManager, "getGrantPayout", [id]))));
    }
    const totals = sumGrantPayouts(rows);
    values.funded = { value: totals.funded, note: "Distinct V2 ideas with a claimed initial grant and nonzero actual release; cancelled grants with earlier payments remain included" };
    values.released = { value: totals.released, note: "Sum of GrantManager.released across every created V2 round; net author USDC, not pledges, reserve or V3/V4 transfers" };
  } catch (error) {
    const note = error instanceof Error ? error.message : "Complete grant scan unavailable";
    values.funded = values.released = { value: null, note };
  }
  await metric("completedRequests", async () => {
    if (!addresses.v4Registry) throw new Error("V4 not configured; no public V4 total is claimed");
    const count = uint(await read(addresses.v4Registry, "requestCount"));
    if (count > 200n) throw new Error("Full V4 scan exceeds 200 requests; an indexed total is required");
    let completed = 0n;
    for (let id = 1n; id <= count; id++) {
      const request = await read(addresses.v4Registry, "requests", [id]) as Address;
      if (request === zeroAddress) throw new Error("Incomplete V4 directory");
      const escrow = await read(request, "deliveryEscrow") as Address;
      if (escrow === zeroAddress) continue;
      const status = Number(await read(escrow, "status"));
      if (!Number.isInteger(status) || status < 0 || status > 6) throw new Error("Unknown V4 escrow status");
      if (status === 5) completed++;
    }
    return completed;
  }, "Revenue-registry child requests with every milestone approved (Completed); vested credits may still await withdrawal; Community directory is not counted twice");
  const canonical = await client.getBlock({ blockNumber: block.number });
  if (canonical.hash !== block.hash || await client.getChainId() !== chainId) throw new Error("Metrics block or network changed; retry");
  return { block: block.number, timestamp: block.timestamp, chainId, values };
}

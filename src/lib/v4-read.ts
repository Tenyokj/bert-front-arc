import { encodeAbiParameters, getAddress, keccak256, parseAbi, zeroAddress, type Abi, type Address, type Hex } from "viem";
import artifacts from "../abi/v4/contracts.json";
import { v4DirectoryKind, v4Id, type V4Deployment, type V4DirectoryKind } from "./v4-config";

const abis = artifacts.contracts;
const tokenAbi = parseAbi(["function decimals() view returns (uint8)"]);
const treasuryAbi = parseAbi(["function usdc() view returns (address)", "function payeeCount() view returns (uint256)", "function payeeAt(uint256) view returns (address)", "function shares(address) view returns (uint256)"]);
export const V4_PAGE_SIZE = 6;
const FEE_BPS = 300n;
const termFields = ["token", "feeReceiver", "feeBps", "briefHash", "mode", "budget", "applicationDeadline", "selectionDeadline", "acceptanceWindow", "reviewWindow", "reviewGraceWindow", "correctionWindow", "nextMilestoneStartWindow"];

export type V4ReadClient = {
  getChainId(): Promise<number>;
  getBlock(args?: { blockNumber?: bigint }): Promise<{ number: bigint | null; hash: Hex | null; timestamp: bigint }>;
  getCode(args: { address: Address; blockNumber: bigint }): Promise<Hex | undefined>;
  readContract(args: { address: Address; abi: Abi; functionName: string; args?: readonly unknown[]; blockNumber: bigint }): Promise<unknown>;
};
type Context = { client: V4ReadClient; block: bigint; hash: Hex; timestamp: bigint; deployment: V4Deployment };
export type V4Row = {
  id: bigint; kind: V4DirectoryKind; address: Address; request: Address; organizer: Address;
  mode: "Organizer" | "Jury" | "Community"; phase: string; status: number;
  budget: bigint; applications: bigint; applicationDeadline: bigint; selectionDeadline: bigint;
  briefHash: Hex; escrow: Address; refundCredit: bigint; selectedApplication: bigint;
  community?: { hub: Address; snapshotBlock: bigint; population: bigint; threshold: bigint; sealed: boolean; processed: bigint };
};
export type V4Snapshot = {
  block: bigint; timestamp: bigint; registry: Address; router: Address; count: bigint;
  page: bigint; pages: bigint; rows: V4Row[]; errors: string[];
};
export type V4Delivery = {
  address: Address; executor: Address; status: string; approvedGross: bigint; earnedFee: bigint;
  remaining: bigint; deadline: bigint; accounting: bigint[];
  milestones: { requirementsHash: Hex; grossAmount: bigint; deliveryWindow: bigint }[];
};
export type V4Detail = { block: bigint; blockHash: Hex; timestamp: bigint; row: V4Row; delivery: V4Delivery | null };

function uint(value: unknown): bigint {
  if (typeof value === "number" && Number.isSafeInteger(value)) value = BigInt(value);
  if (typeof value !== "bigint" || value < 0n || value >= 2n ** 256n) throw new Error("Invalid V4 unsigned integer response.");
  return value;
}
function addr(value: unknown, allowZero = false): Address {
  if (typeof value !== "string") throw new Error("Invalid V4 address response.");
  const parsed = getAddress(value);
  if (!allowZero && parsed === zeroAddress) throw new Error("Missing V4 contract or participant address.");
  return parsed;
}
function same(a: unknown, b: Address): boolean { return addr(a, true) === getAddress(b); }
function hash(value: unknown): Hex {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) throw new Error("Invalid V4 hash response.");
  return value as Hex;
}
function bool(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("Invalid V4 boolean response.");
  return value;
}
function tuple(value: unknown, fields: string[]): unknown[] {
  if (Array.isArray(value) && value.length === fields.length) return value;
  if (value && typeof value === "object" && fields.every((key) => key in value)) return fields.map((key) => (value as Record<string, unknown>)[key]);
  throw new Error("Invalid V4 contract tuple.");
}
function enumIndex(value: unknown, names: string[]): number {
  const index = uint(value);
  if (index >= BigInt(names.length)) throw new Error("Unknown V4 contract status; refresh ABI before using this deployment.");
  return Number(index);
}
async function read(c: Context, address: Address, abi: Abi, functionName: string, args?: readonly unknown[]) {
  return c.client.readContract({ address, abi, functionName, args, blockNumber: c.block });
}
async function code(c: Context, address: Address) {
  const value = await c.client.getCode({ address, blockNumber: c.block });
  if (!value || value === "0x") throw new Error(`No contract code at configured/resolved V4 address ${address}.`);
}
async function begin(client: V4ReadClient, deployment: V4Deployment): Promise<Context> {
  if (await client.getChainId() !== deployment.chainId) throw new Error("V4 RPC chain does not match the configured deployment.");
  const header = await client.getBlock();
  if (header.number === null || header.hash === null) throw new Error("V4 block is not confirmed.");
  return { client, block: uint(header.number), hash: hash(header.hash), timestamp: uint(header.timestamp), deployment };
}
async function finish(c: Context) {
  const header = await c.client.getBlock({ blockNumber: c.block });
  if (header.number !== c.block || header.hash !== c.hash || await c.client.getChainId() !== c.deployment.chainId) {
    throw new Error("V4 pinned block or network changed during reading. Refresh; this is not a confirmed snapshot.");
  }
}

/** Checks consistency of explicitly configured roots, NOT runtime authenticity/audit. No wallet methods exist here. */
async function inspectRoot(c: Context, kind: V4DirectoryKind) {
  const d = c.deployment;
  await code(c, d.registry);
  const [token, rate, routerValue] = await Promise.all(["usdc", "protocolFeeBps", "feeRouter"].map((fn) => read(c, d.registry, abis.SponsoredRevenueRequestRegistry as Abi, fn)));
  const router = addr(routerValue);
  if (!same(token, d.token) || uint(rate) !== FEE_BPS) throw new Error("V4 root token/3% policy mismatch.");
  await Promise.all([d.token, d.treasury, router].map((a) => code(c, a)));
  const routerAbi = abis.SponsoredFeeRouter as Abi;
  const [owner, routerToken, treasury, fee, countValue, commitment, decimals, treasuryToken, treasuryCount, conflictCount] = await Promise.all([
    ...["registry", "usdc", "treasury", "feeBps", "beneficiaryCount", "beneficiaryHash"].map((fn) => read(c, router, routerAbi, fn)),
    read(c, d.token, tokenAbi, "decimals"), read(c, d.treasury, treasuryAbi, "usdc"), read(c, d.treasury, treasuryAbi, "payeeCount"),
    read(c, d.registry, abis.SponsoredRevenueRequestRegistry as Abi, "reviewConflictCount"),
  ]);
  if (!same(owner, d.registry) || !same(routerToken, d.token) || !same(treasury, d.treasury) || !same(treasuryToken, d.token) || uint(fee) !== FEE_BPS || uint(decimals) !== 6n) throw new Error("V4 reciprocal router, Treasury, fee or token-decimal mismatch.");
  const count = uint(countValue);
  if (count < 1n || count > 16n || uint(treasuryCount) !== count || uint(conflictCount) !== count) throw new Error("Invalid complete V4 beneficiary roster.");
  const payees: Address[] = [], shares: bigint[] = [];
  for (let i = 0n; i < count; i++) {
    const [a, b, conflict] = await Promise.all([
      read(c, router, routerAbi, "beneficiaryAt", [i]), read(c, d.treasury, treasuryAbi, "payeeAt", [i]),
      read(c, d.registry, abis.SponsoredRevenueRequestRegistry as Abi, "reviewConflictAt", [i]),
    ]);
    const payee = addr(a), share = uint(await read(c, d.treasury, treasuryAbi, "shares", [payee]));
    if (!same(b, payee) || !same(conflict, payee) || payees.includes(payee) || share === 0n) throw new Error("V4 beneficiary/conflict roster mismatch.");
    payees.push(payee); shares.push(share);
  }
  if (shares.reduce((a, b) => a + b, 0n) !== 10000n || hash(commitment) !== keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "uint256[]" }], [payees, shares]))) throw new Error("V4 beneficiary commitment/split mismatch.");
  let registry = d.registry;
  if (kind === "community") {
    if (!d.communityRegistry) throw new Error("V4 Community directory is not configured. It is not an empty directory.");
    registry = d.communityRegistry;
    await code(c, registry);
    const underlying = await read(c, registry, abis.SponsoredCommunityRequestRegistry as Abi, "requestsRegistry");
    if (!same(underlying, d.registry)) throw new Error("V4 Community directory points to another underlying registry.");
  }
  return { router, registry, payees };
}

/** Shared financial-policy check for the creation preview; it does not authorize writes. */
export async function readV4Root(client: V4ReadClient, deployment: V4Deployment) {
  const context = await begin(client, deployment);
  const root = await inspectRoot(context, "direct");
  await finish(context);
  return { ...root, block: context.block, timestamp: context.timestamp };
}

function requestPhase(status: number, applicationDeadline: bigint, selectionDeadline: bigint, now: bigint) {
  if (status === 0) return "Awaiting funding";
  if (status === 2) return "Awarded - inspect delivery";
  if (status === 3) return "Closed";
  if (now < applicationDeadline) return "Applications open";
  if (now < selectionDeadline) return "Selection open";
  return "Selection expired - settlement needed";
}

async function readRow(c: Context, kind: V4DirectoryKind, registry: Address, router: Address, id: bigint): Promise<V4Row> {
  const registryAbi = kind === "direct" ? abis.SponsoredRevenueRequestRegistry : abis.SponsoredCommunityRequestRegistry;
  const address = addr(await read(c, registry, registryAbi as Abi, "requests", [id]));
  await code(c, address);
  let request = address, community: V4Row["community"], human: Address | undefined;
  if (kind === "community") {
    const abi = abis.SponsoredCommunityRequest as Abi;
    const fields = ["request", "registry", "organizer", "community", "snapshotBlock", "eligiblePopulation", "threshold", "electorateSealed", "processedApplications", "origin"];
    const [child, parent, sponsor, hub, cutoff, population, threshold, sealed, processed, origin] = await Promise.all(fields.map((fn) => read(c, address, abi, fn)));
    if (!same(parent, registry) || !same(origin, addr(await read(c, registry, abis.SponsoredCommunityRequestRegistry as Abi, "origin")))) throw new Error("V4 Community policy origin/registry mismatch.");
    request = addr(child); human = addr(sponsor);
    await code(c, request);
    community = { hub: addr(hub), snapshotBlock: uint(cutoff), population: uint(population), threshold: uint(threshold), sealed: bool(sealed), processed: uint(processed) };
    const majority = community.population / 2n + 1n;
    const expectedThreshold = majority < 3n ? 3n : majority;
    // The contract only fixes the eligible denominator after all applicants are excluded.
    if (community.snapshotBlock >= c.block ||
        (community.sealed ? community.threshold !== expectedThreshold : community.threshold !== 0n || community.population !== 0n)) {
      throw new Error("Invalid V4 historical cohort/threshold.");
    }
  }
  const abi = abis.SponsoredRequest as Abi;
  const [parent, owner, rawTerms, rawStatus, applications, escrow, refundCredit, selectedApplication] = await Promise.all([
    "registry", "organizer", "getTerms", "status", "applicationCount", "deliveryEscrow", "refundCredit", "selectedApplication",
  ].map((fn) => read(c, request, abi, fn)));
  if (!same(parent, c.deployment.registry) || (kind === "community" && !same(owner, address))) throw new Error("V4 request belongs to another registry or Community authority.");
  const terms = tuple(rawTerms, termFields), mode = enumIndex(terms[4], artifacts.enums.DecisionMode);
  if (!same(terms[0], c.deployment.token) || !same(terms[1], router) || uint(terms[2]) !== FEE_BPS || mode > 1 || (kind === "community" && mode !== 0)) throw new Error("V4 request financial/authority policy mismatch.");
  const status = enumIndex(rawStatus, artifacts.enums.RequestStatus);
  const applicationDeadline = uint(terms[6]), selectionDeadline = uint(terms[7]);
  const budget = uint(terms[5]), selected = uint(selectedApplication), child = addr(escrow, true), appCount = uint(applications);
  if (community && (community.processed > appCount || (community.sealed && community.processed !== appCount))) {
    throw new Error("Inconsistent V4 Community conflict processing.");
  }
  if (!budget || applicationDeadline >= selectionDeadline || selected > appCount || (status === 2 ? child === zeroAddress || selected === 0n : child !== zeroAddress || selected !== 0n)) throw new Error("Inconsistent V4 request lifecycle.");
  return { id, kind, address, request, organizer: human || addr(owner), mode: kind === "community" ? "Community" : mode === 0 ? "Organizer" : "Jury", phase: requestPhase(status, applicationDeadline, selectionDeadline, c.timestamp), status, budget, applications: appCount, applicationDeadline, selectionDeadline, briefHash: hash(terms[3]), escrow: child, refundCredit: uint(refundCredit), selectedApplication: selected, community };
}

export async function readV4Directory(client: V4ReadClient, deployment: V4Deployment, kind: V4DirectoryKind, requestedPage = 1n): Promise<V4Snapshot> {
  v4DirectoryKind(kind);
  const c = await begin(client, deployment), { router, registry } = await inspectRoot(c, kind);
  const abi = kind === "direct" ? abis.SponsoredRevenueRequestRegistry : abis.SponsoredCommunityRequestRegistry;
  const count = uint(await read(c, registry, abi as Abi, "requestCount"));
  const pages = count ? (count + BigInt(V4_PAGE_SIZE) - 1n) / BigInt(V4_PAGE_SIZE) : 1n;
  const page = requestedPage < 1n ? 1n : requestedPage > pages ? pages : requestedPage;
  const last = count - (page - 1n) * BigInt(V4_PAGE_SIZE);
  const ids = Array.from({ length: Number(last < BigInt(V4_PAGE_SIZE) ? last : BigInt(V4_PAGE_SIZE)) }, (_, i) => last - BigInt(i));
  const results = await Promise.allSettled(ids.map((id) => readRow(c, kind, registry, router, id)));
  await finish(c);
  return { block: c.block, timestamp: c.timestamp, registry, router, count, pages, page,
    rows: results.flatMap((r) => r.status === "fulfilled" ? [r.value] : []),
    errors: results.flatMap((r, i) => r.status === "rejected" ? [`Request #${ids[i]} unavailable: ${r.reason instanceof Error ? r.reason.message : "RPC read failed"}`] : []),
  };
}

export async function readV4Detail(client: V4ReadClient, deployment: V4Deployment, kind: V4DirectoryKind, id: bigint): Promise<V4Detail> {
  v4DirectoryKind(kind);
  v4Id(id.toString());
  const c = await begin(client, deployment), { router, registry } = await inspectRoot(c, kind);
  const directoryAbi = kind === "direct" ? abis.SponsoredRevenueRequestRegistry : abis.SponsoredCommunityRequestRegistry;
  if (id > uint(await read(c, registry, directoryAbi as Abi, "requestCount"))) throw new Error("V4 request ID does not exist in this directory.");
  const row = await readRow(c, kind, registry, router, id);
  let delivery: V4Delivery | null = null;
  if (row.escrow !== zeroAddress) {
    await code(c, row.escrow);
    const abi = abis.SponsoredMilestoneEscrow as Abi;
    const fields = ["sponsor", "usdc", "feeReceiver", "feeBps", "executor", "status", "approvedGross", "earnedFee", "remainingBudget", "milestoneCount", "accounting", "deliveryDeadline", "budget"];
    const [sponsor, token, feeReceiver, rate, executor, rawStatus, approved, earned, remaining, rawCount, rawAccounting, deadline, budget] = await Promise.all(fields.map((fn) => read(c, row.escrow, abi, fn)));
    const count = uint(rawCount), approvedGross = uint(approved), earnedFee = uint(earned);
    if (!same(sponsor, row.request) || !same(token, deployment.token) || !same(feeReceiver, router) || uint(rate) !== FEE_BPS || count < 1n || count > 8n || approvedGross > uint(budget) || earnedFee !== approvedGross * FEE_BPS / 10000n || uint(budget) > row.budget) throw new Error("V4 delivery provenance/accounting mismatch.");
    const application = tuple(await read(c, row.request, abis.SponsoredRequest as Abi, "getApplication", [row.selectedApplication]), ["executor", "proposalHash", "agreementHash", "scheduleHash", "price", "withdrawn"]);
    const authority = row.mode === "Jury" ? addr(await read(c, row.request, abis.SponsoredRequest as Abi, "deliveryPolicy")) : row.kind === "community" ? row.address : row.organizer;
    if (!same(application[0], addr(executor)) || uint(application[4]) !== uint(budget) || bool(application[5]) || !same(await read(c, row.escrow, abi, "decisionAuthority"), authority)) throw new Error("V4 selected application or delivery authority mismatch.");
    const milestones = await Promise.all(Array.from({ length: Number(count) }, async (_, i) => {
      const m = tuple(await read(c, row.escrow, abi, "getMilestone", [BigInt(i)]), ["requirementsHash", "grossAmount", "deliveryWindow"]);
      return { requirementsHash: hash(m[0]), grossAmount: uint(m[1]), deliveryWindow: uint(m[2]) };
    }));
    if (milestones.some((m) => !m.grossAmount || !m.deliveryWindow) || milestones.reduce((sum, m) => sum + m.grossAmount, 0n) !== uint(budget)) throw new Error("V4 delivery schedule does not match its budget.");
    const accounting = tuple(rawAccounting, ["actual", "reserved", "claimable", "surplus", "shortfall"]).map(uint);
    if ((accounting[3] > 0n && accounting[4] > 0n) || accounting[0] + accounting[4] !== accounting[1] + accounting[2] + accounting[3]) throw new Error("V4 custody accounting mismatch.");
    delivery = { address: row.escrow, executor: addr(executor), status: artifacts.enums.EscrowStatus[enumIndex(rawStatus, artifacts.enums.EscrowStatus)], approvedGross, earnedFee, remaining: uint(remaining), deadline: uint(deadline), accounting, milestones };
  }
  await finish(c);
  return { block: c.block, blockHash: c.hash, timestamp: c.timestamp, row, delivery };
}

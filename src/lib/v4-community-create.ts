import { decodeFunctionData, encodeFunctionData, getAddress, keccak256, stringToHex, type Abi, type Address, type Hex } from "viem";
import artifacts from "../abi/v4/contracts.json";
import { buildCreatePlan, type CreateClient, type DraftInput } from "./v4-create";
import { authenticateCommunity, communityHubAbi, communityOriginAbi, membershipHistoryAbi, readCommunitySetup, type CommunityPins } from "./v4-community";
import { matchingEvents } from "./v4-actions";
import { readV4Root, type V4ReadClient } from "./v4-read";
import type { V4Deployment } from "./v4-config";
import { v4IntentChain, v4WriteChain, type V4WriteChain } from "./v4-release";

const directoryAbi = artifacts.contracts.SponsoredCommunityRequestRegistry as Abi;
const requestAbi = artifacts.contracts.SponsoredRequest as Abi;
export type CommunityDraftInput = DraftInput & { hub: string; snapshot: string; consentHours: string };
type Context = {
  hub: Address; origin: Address; membership: Address; snapshot: string;
  population: string; initialEligible: string; requiredAdmins: string; expiresAt: string;
};
export type CommunityCreateIntent = {
  chainId: V4WriteChain; registry: Address; organizer: Address; data: Hex; briefJson: string;
  context: Context;
};
export type CommunityCreatePlan = CommunityCreateIntent & {
  block: bigint; terms: Record<string, Address | Hex | bigint | number>;
};
function uint(value: unknown): bigint {
  if (typeof value !== "bigint" || value < 0n || value >= 2n ** 256n) throw new Error("Invalid Community history integer.");
  return value;
}
function decimal(value: string): bigint {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,77})$/.test(value) || BigInt(value) >= 2n ** 256n) throw new Error("Use an exact unsigned snapshot block, not a date or exponent.");
  return BigInt(value);
}
function at(client: V4ReadClient, block: bigint): V4ReadClient {
  return { ...client, getChainId: () => client.getChainId(), getCode: (args) => client.getCode(args), readContract: (args) => client.readContract(args), getBlock: (args) => client.getBlock(args ?? { blockNumber: block }) };
}

/** Authenticates the fixed origin and counts historical conflicts once, never a current Member shortlist. */
async function inspect(client: V4ReadClient, deployment: V4Deployment, organizer: Address, hub: Address, snapshot: bigint, pins: CommunityPins, block?: bigint) {
  const chainId = v4WriteChain(deployment);
  if (await client.getChainId() !== chainId) throw new Error("Community creation network differs from the reviewed deployment.");
  const initial = await client.getBlock(block === undefined ? undefined : { blockNumber: block });
  if (initial.number === null || !initial.hash) throw new Error("Community preview has no confirmed block.");
  const root = { ...await readV4Root(at(client, initial.number), deployment), blockHash: initial.hash };
  const origin = await authenticateCommunity(client, deployment, pins, root.block);
  const read = (address: Address, abi: Abi, functionName: string, args?: readonly unknown[]) => client.readContract({ address, abi, functionName, args, blockNumber: root.block });
  const membership = getAddress(String(await read(origin, communityOriginAbi, "membershipOf", [hub])));
  const code = await client.getCode({ address: membership, blockNumber: root.block });
  if (!code || code === "0x") throw new Error("Hub has no authenticated historical membership at the fixed origin.");
  const start = uint(await read(membership, membershipHistoryAbi, "snapshotStartBlock"));
  if (snapshot < start || snapshot >= root.block) throw new Error("Snapshot must be a completed historical block at or after this membership's history start.");
  const population = uint(await read(membership, membershipHistoryAbi, "getPastEligibleMemberCount", [snapshot]));
  if (population < 3n) throw new Error("The historical Community needs at least three eligible Members.");
  let excluded = 0n;
  for (const account of new Set([organizer, root.router, ...root.payees].map((value) => getAddress(value)))) {
    const member = await read(membership, membershipHistoryAbi, "getPastEligibleMember", [account, snapshot]);
    if (typeof member !== "boolean") throw new Error("Invalid historical conflict membership response.");
    if (member) excluded++;
  }
  if (population < excluded + 3n) throw new Error("Fewer than three independent historical Members remain after sponsor and Treasury conflicts.");
  const status = await read(hub, communityHubAbi, "communityStatus");
  const requiredAdmins = uint(await read(hub, communityHubAbi, "adminApprovalThreshold"));
  if (status !== 0 && status !== 0n) throw new Error("Community must be Active for new consent.");
  if (requiredAdmins < 1n || requiredAdmins > 64n) throw new Error("Community Admin quorum must be between 1 and 64.");
  const header = await client.getBlock({ blockNumber: root.block });
  if (header.hash !== root.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Community creation snapshot changed blocks or networks.");
  return { root, origin, membership, population, initialEligible: population - excluded, requiredAdmins };
}

export async function prepareCommunityCreate(client: CreateClient, deployment: V4Deployment, organizer: Address, input: CommunityDraftInput, pins: CommunityPins): Promise<CommunityCreatePlan> {
  if (!deployment.communityRegistry) throw new Error("Community directory is not configured.");
  const hub = getAddress(input.hub), snapshot = decimal(input.snapshot);
  const s = await inspect(client, deployment, getAddress(organizer), hub, snapshot, pins);
  // Reuse the exact budget, text and window validator, not its direct-registry call.
  const base = buildCreatePlan(deployment, organizer, { ...input, mode: "Organizer", jurors: "" }, s.root, pins.registry as Hex);
  if (!/^[1-9]\d{0,3}$/.test(input.consentHours)) throw new Error("Consent window must be 1-2160 whole hours and no longer than intake.");
  const consentWindow = BigInt(input.consentHours) * 3600n;
  const expiresAt = s.root.timestamp + consentWindow;
  if (consentWindow > 90n * 86400n || expiresAt > BigInt(base.terms.applicationDeadline)) throw new Error("Consent cannot outlast intake or exceed 90 days.");
  const terms = { ...base.terms, mode: 2 };
  const context: Context = { hub, origin: s.origin, membership: s.membership, snapshot: snapshot.toString(), population: s.population.toString(), initialEligible: s.initialEligible.toString(), requiredAdmins: s.requiredAdmins.toString(), expiresAt: expiresAt.toString() };
  const data = encodeFunctionData({ abi: directoryAbi, functionName: "createRequest", args: [hub, snapshot, expiresAt, terms] });
  const plan: CommunityCreatePlan = { chainId: v4WriteChain(deployment), registry: getAddress(deployment.communityRegistry), organizer: getAddress(organizer), data, briefJson: base.briefJson, context, terms, block: s.root.block };
  await client.simulateContract({ ...communityCreationCall(plan), blockNumber: s.root.block });
  const header = await client.getBlock({ blockNumber: s.root.block });
  if (header.hash !== s.root.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Preview block or network changed during Community simulation.");
  return plan;
}

export function communityCreationCall(intent: CommunityCreateIntent) {
  const decoded = decodeFunctionData({ abi: directoryAbi, data: intent.data });
  if (decoded.functionName !== "createRequest" || !decoded.args) throw new Error("Not a Community creation call.");
  return { address: intent.registry, abi: directoryAbi, functionName: "createRequest" as const, args: decoded.args, account: intent.organizer, chainId: v4IntentChain(intent.chainId, intent.registry, true) };
}
export function communityCreationIntent(plan: CommunityCreatePlan): CommunityCreateIntent {
  const { chainId, registry, organizer, data, briefJson, context } = plan;
  return { chainId, registry, organizer, data, briefJson, context };
}
export function parseCommunityCreation(raw: unknown, deployment: V4Deployment): CommunityCreateIntent {
  if (!raw || typeof raw !== "object") throw new Error("Missing saved Community creation.");
  const v = raw as CommunityCreateIntent;
  const chainId = v4WriteChain(deployment, { recovery: true });
  if (v.chainId !== chainId || !deployment.communityRegistry || getAddress(v.registry) !== getAddress(deployment.communityRegistry) ||
    typeof v.data !== "string" || !/^0x([a-f0-9]{2})+$/i.test(v.data) || v.data.length > 20000 || typeof v.briefJson !== "string" || v.briefJson.length > 130000 || !v.context) throw new Error("Saved Community creation differs from this local directory.");
  const c = v.context;
  for (const field of [c.snapshot, c.population, c.initialEligible, c.requiredAdmins, c.expiresAt]) decimal(field);
  getAddress(c.origin); getAddress(c.membership);
  const [hub, snapshot, expiry, terms] = communityCreationCall(v).args as readonly [Address, bigint, bigint, Record<string, unknown>];
  const expectedBrief = keccak256(stringToHex(v.briefJson));
  if (getAddress(hub) !== getAddress(c.hub) || snapshot !== decimal(c.snapshot) || expiry !== decimal(c.expiresAt) || terms.mode !== 2 || getAddress(String(terms.token)) !== getAddress(deployment.token) || terms.feeBps !== 300n || terms.briefHash !== expectedBrief) throw new Error("Saved Community brief, cutoff or financial terms differ from calldata.");
  return { chainId, registry: getAddress(v.registry), organizer: getAddress(v.organizer), data: v.data, briefJson: v.briefJson, context: { ...c, hub: getAddress(c.hub), origin: getAddress(c.origin), membership: getAddress(c.membership) } };
}

export async function recheckCommunityCreate(client: CreateClient, deployment: V4Deployment, raw: CommunityCreateIntent, pins: CommunityPins) {
  const intent = parseCommunityCreation(raw, deployment), c = intent.context;
  const s = await inspect(client, deployment, intent.organizer, c.hub, BigInt(c.snapshot), pins);
  const terms = communityCreationCall(intent).args[3] as Record<string, unknown>;
  if (s.root.timestamp >= BigInt(c.expiresAt) || s.root.timestamp >= BigInt(String(terms.applicationDeadline))) throw new Error("Reviewed consent or intake deadline has expired. Prepare again.");
  if (s.origin !== c.origin || s.membership !== c.membership || s.population.toString() !== c.population || s.initialEligible.toString() !== c.initialEligible || s.requiredAdmins.toString() !== c.requiredAdmins || getAddress(String(terms.feeReceiver)) !== s.root.router) throw new Error("Community origin, electorate, Admin quorum or router changed after preview.");
  await client.simulateContract({ ...communityCreationCall(intent), blockNumber: s.root.block });
  const header = await client.getBlock({ blockNumber: s.root.block });
  if (header.hash !== s.root.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Community preflight block or network changed.");
}

export async function recoverCommunityCreation(client: CreateClient, deployment: V4Deployment, raw: CommunityCreateIntent, hash: Hex, pins: CommunityPins) {
  const intent = parseCommunityCreation(raw, deployment);
  if (!/^0x[a-f0-9]{64}$/i.test(hash)) throw new Error("Enter a complete transaction hash.");
  const receipt = await client.getTransactionReceipt({ hash });
  await authenticateCommunity(client, deployment, pins, receipt.blockNumber, true);
  const tx = await client.getTransaction({ hash });
  if (getAddress(tx.from) !== intent.organizer || !tx.to || getAddress(tx.to) !== intent.registry || tx.input.toLowerCase() !== intent.data.toLowerCase() || tx.value !== 0n || receipt.transactionHash.toLowerCase() !== hash.toLowerCase()) throw new Error("This transaction is not the saved Community creation intent.");
  const header = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (header.number !== receipt.blockNumber || header.hash !== receipt.blockHash) throw new Error("Community creation receipt is no longer canonical.");
  if (receipt.status === "reverted") return { status: "reverted" as const };
  if (receipt.status !== "success") throw new Error("Community creation outcome is not confirmed.");
  const events = matchingEvents(receipt.logs, intent.registry, directoryAbi, "CommunityRequestRegistered");
  if (events.length !== 1 || getAddress(String(events[0].organizer)) !== intent.organizer || uint(events[0].requestId) < 1n) throw new Error("No unique Community directory creation event.");
  const e = events[0], s = await readCommunitySetup(at(client, receipt.blockNumber), deployment, uint(e.requestId), intent.organizer), c = intent.context;
  const actual = await client.readContract({ address: s.row.request, abi: requestAbi, functionName: "getTerms", blockNumber: receipt.blockNumber });
  const terms = communityCreationCall(intent).args[3] as Record<string, unknown>;
  const encodeTerms = (value: unknown) => encodeFunctionData({ abi: artifacts.contracts.SponsoredRevenueRequestRegistry as Abi, functionName: "createRequest", args: [value, [], 0n] });
  const sameOriginAndCohort = s.origin === c.origin && s.membership === c.membership &&
    s.row.community!.hub === c.hub && s.row.community!.snapshotBlock.toString() === c.snapshot &&
    s.original.toString() === c.population && (s.original - s.excluded).toString() === c.initialEligible;
  const sameConsentAndTerms = s.required.toString() === c.requiredAdmins &&
    s.expiresAt.toString() === c.expiresAt && encodeTerms(actual) === encodeTerms({ ...terms, mode: 0 });
  const untouchedDraft = !s.funded && !s.consumed && s.row.status === 0 && s.row.applications === 0n;
  if (
    getAddress(String(e.policy)) !== s.row.address || s.row.organizer !== intent.organizer ||
    !sameOriginAndCohort || !sameConsentAndTerms || !untouchedDraft
  ) {
    throw new Error("Created Community policy does not match the reviewed unfunded terms, historical cohort and consent.");
  }
  const final = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (final.hash !== receipt.blockHash || await client.getChainId() !== intent.chainId) throw new Error("Community creation confirmation changed blocks or networks.");
  return { status: "confirmed" as const, id: uint(e.requestId), policy: s.row.address, request: s.row.request };
}

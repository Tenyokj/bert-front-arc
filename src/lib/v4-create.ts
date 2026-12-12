import {
  decodeEventLog, decodeFunctionData, encodeFunctionData, getAddress,
  keccak256, parseUnits, stringToHex, zeroAddress, type Abi, type Address, type Hex,
} from "viem";
import artifacts from "../abi/v4/contracts.json";
import { readV4Root, type V4ReadClient } from "./v4-read";
import type { V4Deployment } from "./v4-config";
import { authenticateV4Release, assertV4RuntimePin, v4IntentChain, v4WriteChain, type V4WriteChain } from "./v4-release";

export const createAbi = artifacts.contracts.SponsoredRevenueRequestRegistry as Abi;
const requestAbi = artifacts.contracts.SponsoredRequest as Abi;
const MAX_WINDOW = 90n * 86400n;
export const windowFields = ["applicationHours", "selectionHours", "acceptanceWindow", "reviewWindow", "reviewGraceWindow", "correctionWindow", "nextMilestoneStartWindow"] as const;
export type DraftInput = {
  title: string; requirements: string; budget: string; mode: "Organizer" | "Jury";
  jurors: string;
} & Record<typeof windowFields[number], string>;
export type CreateIntent = { chainId: V4WriteChain; registry: Address; organizer: Address; data: Hex; briefJson: string };
export type CreatePlan = CreateIntent & {
  block: bigint; rootHash: Hex; terms: Record<string, Address | Hex | bigint | number>;
  jurors: Address[]; threshold: bigint;
};
export type CreateCall = {
  address: Address; abi: Abi; functionName: "createRequest";
  args: readonly unknown[]; account: Address; chainId: V4WriteChain;
};
type Receipt = { status: string; transactionHash: Hex; blockNumber: bigint; blockHash: Hex; logs: { address: Address; data: Hex; topics: readonly Hex[] }[] };
export type CreateClient = V4ReadClient & {
  simulateContract(args: CreateCall & { blockNumber: bigint }): Promise<unknown>;
  getTransaction(args: { hash: Hex }): Promise<{ from: Address; to: Address | null; input: Hex; value: bigint }>;
  getTransactionReceipt(args: { hash: Hex }): Promise<Receipt>;
};

function normalizedAddress(value: string): Address {
  const result = getAddress(value);
  if (result === zeroAddress) throw new Error("Zero addresses are not allowed.");
  return result;
}

function hours(value: string): bigint {
  if (!/^[1-9]\d{0,3}$/.test(value)) throw new Error("Each window must be a whole number of hours between 1 and 2160.");
  const seconds = BigInt(value) * 3600n;
  if (seconds > MAX_WINDOW) throw new Error("A window cannot exceed 90 days.");
  return seconds;
}

export function draftDocument(input: DraftInput): string {
  const title = input.title.trim(), requirements = input.requirements.trim();
  if (title.length < 3 || title.length > 120 || requirements.length < 20 || requirements.length > 20000) {
    throw new Error("Use a 3-120 character title and 20-20000 characters of requirements and acceptance criteria.");
  }
  return JSON.stringify({ schema: "bert.v4.brief/1", title, requirements });
}

export function buildCreatePlan(
  deployment: V4Deployment, organizerValue: string, input: DraftInput,
  root: { block: bigint; timestamp: bigint; router: Address; payees: Address[] }, rootHash: Hex,
): CreatePlan {
  const chainId = v4WriteChain(deployment);
  const organizer = normalizedAddress(organizerValue);
  if (!/^(0|[1-9]\d{0,71})(\.\d{1,6})?$/.test(input.budget)) throw new Error("Budget must be a positive USDC amount with at most six decimals; no exponents or commas.");
  const budget = parseUnits(input.budget, 6);
  if (budget <= 0n || budget >= 2n ** 256n) throw new Error("Budget must be a positive uint256 USDC amount.");
  if (input.mode !== "Organizer" && input.mode !== "Jury") throw new Error("Community creation requires its separate Admin-consent workflow.");
  const jurors = input.jurors.trim() ? input.jurors.split(/[,\s]+/).filter(Boolean).map(normalizedAddress) : [];
  if (input.mode === "Organizer" && jurors.length) throw new Error("Organizer mode must not contain a Jury roster.");
  if (input.mode === "Jury" && (jurors.length < 3 || jurors.length > 16)) throw new Error("Jury mode requires 3-16 fixed addresses.");
  const conflicts = [organizer, deployment.registry, deployment.token, root.router, ...root.payees].map((value) => getAddress(value));
  if (new Set(jurors).size !== jurors.length || jurors.some((juror) => conflicts.includes(juror))) {
    throw new Error("Duplicate or conflicted juror: exclude organizer, protocol contracts and all Treasury payees.");
  }
  const windows = Object.fromEntries(windowFields.map((field) => [field, hours(input[field])])) as Record<typeof windowFields[number], bigint>;
  const briefJson = draftDocument(input);
  const terms = {
    token: deployment.token, feeReceiver: root.router, feeBps: 300n,
    briefHash: keccak256(stringToHex(briefJson)), mode: input.mode === "Jury" ? 1 : 0, budget,
    applicationDeadline: root.timestamp + windows.applicationHours,
    selectionDeadline: root.timestamp + windows.applicationHours + windows.selectionHours,
    ...Object.fromEntries(windowFields.slice(2).map((field) => [field, windows[field]])),
  };
  const threshold = input.mode === "Jury" ? BigInt(Math.floor(jurors.length / 2) + 1) : 0n;
  const data = encodeFunctionData({ abi: createAbi, functionName: "createRequest", args: [terms, jurors, threshold] });
  return { chainId, registry: deployment.registry, organizer, data, briefJson, block: root.block, rootHash, terms, jurors, threshold };
}

/** A build-time reviewed runtime pin, never a hash learned from an arbitrary RPC in the app. */
export function creationRuntimePin(value: string | undefined): Hex {
  if (!value || !/^0x[0-9a-f]{64}$/i.test(value) || /^0x0{64}$/i.test(value)) {
    throw new Error("Local creation is disabled: a reviewed V4 registry runtime hash is missing.");
  }
  return value.toLowerCase() as Hex;
}

async function assertPinnedRoot(client: V4ReadClient, deployment: V4Deployment, pin: Hex, block: bigint, recovery = false) {
  await authenticateV4Release(client, deployment, block, { recovery });
  assertV4RuntimePin(deployment, "registry", pin);
  const runtime = await client.getCode({ address: deployment.registry, blockNumber: block });
  if (!runtime || runtime === "0x" || keccak256(runtime) !== creationRuntimePin(pin)) throw new Error("V4 registry runtime does not match the reviewed local deployment.");
}

export async function prepareCreate(
  client: CreateClient, deployment: V4Deployment, account: Address, input: DraftInput, pinValue: string | undefined,
): Promise<CreatePlan> {
  const pin = creationRuntimePin(pinValue);
  v4WriteChain(deployment);
  const root = await readV4Root(client, deployment);
  await assertPinnedRoot(client, deployment, pin, root.block);
  const plan = buildCreatePlan(deployment, account, input, root, pin);
  await client.simulateContract({ ...creationCall(plan), blockNumber: root.block });
  return plan;
}

export function creationCall(plan: CreatePlan): CreateCall {
  const chainId = v4IntentChain(plan.chainId, plan.registry);
  if (encodeFunctionData({ abi: createAbi, functionName: "createRequest", args: [plan.terms, plan.jurors, plan.threshold] }).toLowerCase() !== plan.data.toLowerCase()) {
    throw new Error("The reviewed creation intent was changed. Prepare again.");
  }
  return { address: plan.registry, abi: createAbi, functionName: "createRequest", args: [plan.terms, plan.jurors, plan.threshold], account: plan.organizer, chainId };
}

/** Revalidates, but never silently updates the terms already reviewed by the user. */
export async function recheckCreate(client: CreateClient, deployment: V4Deployment, plan: CreatePlan, pin: string | undefined) {
  if (plan.chainId !== v4WriteChain(deployment) || getAddress(plan.registry) !== getAddress(deployment.registry) || plan.rootHash !== creationRuntimePin(pin)) throw new Error("Creation configuration changed. Prepare again.");
  const header = await client.getBlock();
  if (header.number === null || header.timestamp >= BigInt(plan.terms.applicationDeadline)) throw new Error("The prepared intake deadline has expired. Prepare a new draft.");
  await assertPinnedRoot(client, deployment, plan.rootHash, header.number);
  await client.simulateContract({ ...creationCall(plan), blockNumber: header.number });
}

export function intentFromPlan(plan: CreatePlan): CreateIntent {
  return { chainId: plan.chainId, registry: plan.registry, organizer: plan.organizer, data: plan.data, briefJson: plan.briefJson };
}

export function parseCreateIntent(raw: unknown, deployment: V4Deployment): CreateIntent {
  if (!raw || typeof raw !== "object") throw new Error("Invalid saved creation intent. Inspect wallet activity before creating another draft.");
  const item = raw as Record<string, unknown>;
  const chainId = v4WriteChain(deployment, { recovery: true });
  if (item.chainId !== chainId || typeof item.registry !== "string" ||
      normalizedAddress(item.registry) !== getAddress(deployment.registry) || typeof item.organizer !== "string" ||
      typeof item.data !== "string" || !/^0x([0-9a-f]{2})+$/i.test(item.data) || item.data.length > 20000 ||
      typeof item.briefJson !== "string" || item.briefJson.length > 130000) throw new Error("Saved V4 intent does not match this local deployment.");
  const decoded = decodeFunctionData({ abi: createAbi, data: item.data as Hex });
  if (decoded.functionName !== "createRequest" || !decoded.args) throw new Error("Saved intent is not a request creation.");
  const terms = decoded.args[0] as Record<string, unknown>;
  if (getAddress(String(terms.token)) !== getAddress(deployment.token) || terms.feeBps !== 300n || terms.briefHash !== keccak256(stringToHex(item.briefJson))) throw new Error("Saved brief or financial commitment does not match the calldata.");
  return { chainId, registry: getAddress(item.registry), organizer: normalizedAddress(item.organizer), data: item.data as Hex, briefJson: item.briefJson };
}

/** Success requires the original call, a successful receipt, the exact root event and its child binding. */
export async function recoverCreation(client: CreateClient, deployment: V4Deployment, intent: CreateIntent, hash: Hex, pin: string | undefined) {
  parseCreateIntent(intent, deployment);
  if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Enter a complete transaction hash.");
  const receipt = await client.getTransactionReceipt({ hash });
  await assertPinnedRoot(client, deployment, creationRuntimePin(pin), receipt.blockNumber, true);
  const transaction = await client.getTransaction({ hash });
  if (getAddress(transaction.from) !== intent.organizer || !transaction.to || getAddress(transaction.to) !== intent.registry || transaction.input.toLowerCase() !== intent.data.toLowerCase() || transaction.value !== 0n || receipt.transactionHash.toLowerCase() !== hash.toLowerCase()) throw new Error("This transaction is not the saved creation intent.");
  const receiptHeader = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (receiptHeader.number !== receipt.blockNumber || receiptHeader.hash !== receipt.blockHash) throw new Error("Creation receipt block is no longer canonical.");
  if (receipt.status === "reverted") return { status: "reverted" as const };
  if (receipt.status !== "success") throw new Error("Transaction outcome is not confirmed.");
  const events = receipt.logs.flatMap((log) => {
    if (getAddress(log.address) !== intent.registry) return [];
    try {
      const event = decodeEventLog({ abi: createAbi, eventName: "RequestCreated", data: log.data, topics: log.topics as [Hex, ...Hex[]], strict: true });
      return [event.args as unknown as { requestId: bigint; request: Address; organizer: Address; requestHash: Hex }];
    } catch { return []; }
  });
  if (events.length !== 1 || getAddress(events[0].organizer) !== intent.organizer || events[0].requestId < 1n) throw new Error("No unique matching RequestCreated event was confirmed.");
  const event = events[0];
  const at = { blockNumber: receipt.blockNumber };
  const [child, owner, parent, commitment] = await Promise.all([
    client.readContract({ address: intent.registry, abi: createAbi, functionName: "requests", args: [event.requestId], ...at }),
    ...["organizer", "registry", "requestHash"].map((functionName) => client.readContract({ address: event.request, abi: requestAbi, functionName, ...at })),
  ]);
  if (getAddress(String(child)) !== getAddress(event.request) || getAddress(String(owner)) !== intent.organizer || getAddress(String(parent)) !== intent.registry || commitment !== event.requestHash) throw new Error("Created child does not match its registry and receipt.");
  const header = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (header.number !== receipt.blockNumber || header.hash !== receipt.blockHash || await client.getChainId() !== intent.chainId) throw new Error("Creation confirmation network/block changed.");
  return { status: "confirmed" as const, id: event.requestId, request: event.request, block: receipt.blockNumber };
}

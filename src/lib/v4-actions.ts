import {
  decodeEventLog, decodeFunctionData, encodeAbiParameters, encodeFunctionData, getAddress,
  keccak256, parseAbi, parseUnits, stringToHex, zeroAddress, type Abi, type Address, type Hex,
} from "viem";
import artifacts from "../abi/v4/contracts.json";
import { authenticateV4Release, assertV4RuntimePin, v4WriteChain, type V4WriteChain } from "./v4-release";
import type { V4Deployment } from "./v4-config";
import { v4Id } from "./v4-config";
import { creationRuntimePin, type CreateClient } from "./v4-create";
import { readV4Detail, type V4ReadClient } from "./v4-read";

const requestAbi = artifacts.contracts.SponsoredRequest as Abi;
const registryAbi = artifacts.contracts.SponsoredRevenueRequestRegistry as Abi;
const escrowAbi = artifacts.contracts.SponsoredMilestoneEscrow as Abi;
export const actionTokenAbi = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "event Approval(address indexed owner, address indexed spender, uint256 value)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);
const scheduleParameters = [{ type: "tuple[]", components: [{ name: "requirementsHash", type: "bytes32" }, { name: "grossAmount", type: "uint256" }, { name: "deliveryWindow", type: "uint256" }] }] as const;
export type ContestKind = "select" | "vote" | "executeSelection" | "withdrawApplication" | "accept" | "decline";
export type ActionKind = "resetApproval" | "approve" | "fund" | "apply" | ContestKind;
export type ActionIntent = {
  chainId: V4WriteChain; registry: Address; requestId: string; request: Address; account: Address;
  kind: ActionKind; data: Hex; document: string; escrow?: Address;
};
export type ActionCall = { address: Address; abi: Abi; functionName: string; args: readonly unknown[]; account: Address; chainId: V4WriteChain };
export type ActionClient = V4ReadClient & Pick<CreateClient, "getTransaction" | "getTransactionReceipt"> & {
  simulateContract(args: ActionCall & { blockNumber: bigint }): Promise<unknown>;
};
export type ActionPins = { registry?: string; token?: string };
export type MilestoneInput = { requirements: string; amount: string; hours: string };
export type ApplicationInput = { approach: string; agreement: string; milestones: MilestoneInput[] };
export type ActionPlan = { intent: ActionIntent; block: bigint; budget: bigint; amount: bigint; balance: bigint; allowance: bigint };
type Milestone = { requirementsHash: Hex; grossAmount: bigint; deliveryWindow: bigint };

function address(value: unknown): Address {
  if (typeof value !== "string") throw new Error("Invalid action address.");
  const parsed = getAddress(value);
  if (parsed === zeroAddress) throw new Error("Missing action address.");
  return parsed;
}
function uint(value: unknown): bigint {
  if (typeof value !== "bigint" || value < 0n || value >= 2n ** 256n) throw new Error("Invalid action integer response.");
  return value;
}
function text(value: unknown, min: number, max: number): string {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) throw new Error(`Use ${min}-${max} characters for each proposal, agreement or milestone description.`);
  return value.trim();
}
export function milestoneAmount(value: string): bigint {
  const decimal = value.trim();
  if (!/^(0|[1-9]\d{0,71})(\.\d{1,6})?$/.test(decimal)) throw new Error("Use a positive USDC amount with a decimal point and at most six decimals, for example 0.30.");
  const amount = parseUnits(decimal, 6);
  if (amount <= 0n || amount >= 2n ** 256n) throw new Error("Stage amount exceeds uint256 or is zero.");
  return amount;
}
function commitment(value: unknown) { return keccak256(stringToHex(JSON.stringify(value))); }
const contestMethods = { select: "selectApplication", vote: "castSelectionVote", executeSelection: "executeSelection", withdrawApplication: "withdrawApplication", accept: "accept", decline: "decline" } as const;
export function isContestKind(kind: string): kind is ContestKind { return Object.hasOwn(contestMethods, kind); }
function candidateId(value: string) {
  if (!/^(0|[1-9]\d{0,77})$/.test(value) || BigInt(value) >= 2n ** 256n) throw new Error("Use an exact nonnegative application ID; 0 means reject all.");
  return BigInt(value);
}
function field(value: unknown, index: number, name: string) {
  if (Array.isArray(value)) return value[index];
  if (value && typeof value === "object" && name in value) return (value as Record<string, unknown>)[name];
  throw new Error(`Missing ${name} in the contract response.`);
}
function bytes32(value: unknown): Hex {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) throw new Error("Invalid commitment response.");
  return value as Hex;
}

/** Commits the full readable agreement and ordered schedule, not just anonymous hashes. */
export function applicationDocument(input: ApplicationInput, request: Address, briefHash: Hex, budget: bigint) {
  if (!Array.isArray(input.milestones) || input.milestones.length < 1 || input.milestones.length > 8) throw new Error("Choose 1-8 milestones.");
  const stages = input.milestones.map((stage, index) => {
    const requirements = text(stage.requirements, 10, 10000);
    if (!/^[1-9]\d{0,3}$/.test(stage.hours) || BigInt(stage.hours) > 2160n) throw new Error("Stage delivery must be 1-2160 whole hours.");
    return { index, requirements, grossAmount: milestoneAmount(stage.amount).toString(), deliverySeconds: (BigInt(stage.hours) * 3600n).toString() };
  });
  const price = stages.reduce((sum, stage) => sum + BigInt(stage.grossAmount), 0n);
  if (price > budget) throw new Error("The milestone gross total exceeds this request's budget.");
  const proposal = { schema: "bert.v4.proposal/1", request, briefHash, approach: text(input.approach, 20, 20000) };
  const agreement = { schema: "bert.v4.agreement/1", request, briefHash, conditions: text(input.agreement, 20, 20000), milestones: stages };
  const milestones: Milestone[] = stages.map((stage) => ({
    requirementsHash: commitment({ schema: "bert.v4.milestone/1", request, briefHash, index: stage.index, requirements: stage.requirements }),
    grossAmount: BigInt(stage.grossAmount), deliveryWindow: BigInt(stage.deliverySeconds),
  }));
  return { document: JSON.stringify({ proposal, agreement }), milestones, price, proposalHash: commitment(proposal), agreementHash: commitment(agreement), scheduleHash: keccak256(encodeAbiParameters(scheduleParameters, [milestones])) };
}

export function restoreApplication(document: string, request: Address, briefHash: Hex, budget: bigint) {
  const raw = JSON.parse(document);
  if (raw.proposal?.schema !== "bert.v4.proposal/1" || raw.agreement?.schema !== "bert.v4.agreement/1" ||
      address(raw.proposal.request) !== request || address(raw.agreement.request) !== request ||
      raw.proposal.briefHash !== briefHash || raw.agreement.briefHash !== briefHash || !Array.isArray(raw.agreement.milestones)) throw new Error("Application document belongs to another request or brief.");
  const input = {
    approach: raw.proposal.approach, agreement: raw.agreement.conditions,
    milestones: raw.agreement.milestones.map((stage: { requirements: string; grossAmount: string; deliverySeconds: string }, index: number) => {
      if (raw.agreement.milestones[index].index !== index || !/^[1-9]\d{0,77}$/.test(stage.grossAmount) || !/^[1-9]\d{0,7}$/.test(stage.deliverySeconds) || BigInt(stage.deliverySeconds) % 3600n !== 0n) throw new Error("Invalid saved milestone.");
      const units = BigInt(stage.grossAmount);
      return { requirements: stage.requirements, amount: `${units / 1000000n}.${(units % 1000000n).toString().padStart(6, "0")}`, hours: (BigInt(stage.deliverySeconds) / 3600n).toString() };
    }),
  };
  const restored = applicationDocument(input, request, briefHash, budget);
  if (restored.document !== document) throw new Error("Application document was changed or is not canonical.");
  return restored;
}

export async function authenticate(client: V4ReadClient, deployment: V4Deployment, pins: ActionPins, block: bigint, recovery = false) {
  await authenticateV4Release(client, deployment, block, { recovery });
  for (const [kind, target, pin] of [["registry", deployment.registry, pins.registry], ["token", deployment.token, pins.token]] as const) {
    const expected = creationRuntimePin(pin);
    assertV4RuntimePin(deployment, kind, expected);
    const code = await client.getCode({ address: target, blockNumber: block });
    if (!code || code === "0x" || keccak256(code) !== expected) throw new Error("Registry or token runtime differs from the reviewed local deployment.");
  }
}

async function context(client: ActionClient, deployment: V4Deployment, id: bigint, account: Address, pins: ActionPins) {
  v4WriteChain(deployment);
  const detail = await readV4Detail(client, deployment, "direct", id);
  await authenticate(client, deployment, pins, detail.block);
  const actor = address(account), request = detail.row.request;
  const at = { blockNumber: detail.block };
  const [balance, allowance] = await Promise.all([
    client.readContract({ address: deployment.token, abi: actionTokenAbi, functionName: "balanceOf", args: [actor], ...at }),
    client.readContract({ address: deployment.token, abi: actionTokenAbi, functionName: "allowance", args: [actor, request], ...at }),
  ]);
  return { detail, actor, request, balance: uint(balance), allowance: uint(allowance) };
}

export function actionCall(intent: ActionIntent, deployment: V4Deployment): ActionCall {
  const chainId = v4WriteChain(deployment, { recovery: true });
  if (intent.chainId !== chainId || address(intent.registry) !== getAddress(deployment.registry)) throw new Error("Action intent chain/root differs from its reviewed deployment.");
  const tokenAction = intent.kind === "approve" || intent.kind === "resetApproval";
  const escrowAction = intent.kind === "accept" || intent.kind === "decline";
  if (escrowAction !== Boolean(intent.escrow)) throw new Error("Saved action escrow target is missing or unexpected.");
  const abi = tokenAction ? actionTokenAbi : escrowAction ? escrowAbi : requestAbi;
  const decoded = decodeFunctionData({ abi, data: intent.data });
  const expected = tokenAction ? "approve" : isContestKind(intent.kind) ? contestMethods[intent.kind] : intent.kind === "fund" ? "fund" : "submitApplication";
  if (decoded.functionName !== expected) throw new Error("Saved action method does not match its intent.");
  if (tokenAction && (address(decoded.args?.[0]) !== intent.request || (intent.kind === "resetApproval" ? decoded.args?.[1] !== 0n : uint(decoded.args?.[1]) === 0n))) throw new Error("Approval targets another spender or amount.");
  return { address: tokenAction ? deployment.token : intent.escrow ?? intent.request, abi, functionName: expected, args: decoded.args ?? [], account: intent.account, chainId };
}

export function parseActionIntent(raw: unknown, deployment: V4Deployment): ActionIntent {
  if (!raw || typeof raw !== "object") throw new Error("Missing saved action intent.");
  const value = raw as Record<string, unknown>;
  const chainId = v4WriteChain(deployment, { recovery: true });
  if (value.chainId !== chainId || address(value.registry) !== getAddress(deployment.registry) ||
      typeof value.requestId !== "string" || typeof value.data !== "string" || !/^0x([0-9a-f]{2})+$/i.test(value.data) || value.data.length > 16000 ||
      typeof value.document !== "string" || value.document.length > 1000000 || !["approve", "resetApproval", "fund", "apply", ...Object.keys(contestMethods)].includes(String(value.kind))) throw new Error("Saved action does not match this local deployment.");
  v4Id(value.requestId);
  const intent: ActionIntent = { chainId, registry: getAddress(String(value.registry)), requestId: value.requestId, request: address(value.request), account: address(value.account), kind: value.kind as ActionKind, data: value.data as Hex, document: value.document };
  if (value.escrow !== undefined) intent.escrow = address(value.escrow);
  actionCall(intent, deployment);
  return intent;
}

export async function prepareFunding(client: ActionClient, deployment: V4Deployment, id: bigint, account: Address, pins: ActionPins, revoke = false): Promise<ActionPlan> {
  const c = await context(client, deployment, id, account, pins), row = c.detail.row;
  if (c.actor !== row.organizer) throw new Error("Only this request's original organizer can use this funding workflow.");
  if (revoke && c.allowance === 0n) throw new Error("This wallet has no allowance to revoke for this request.");
  if (!revoke) {
    if (row.status !== 0 || c.detail.timestamp >= row.applicationDeadline) throw new Error("This request cannot be funded now; recheck its state and intake deadline.");
    if (c.balance < row.budget) throw new Error("Insufficient ERC-20 USDC balance for this fixed budget. Native gas balance is separate.");
  }
  const kind: ActionKind = revoke || (c.allowance !== 0n && c.allowance !== row.budget) ? "resetApproval" : c.allowance === row.budget ? "fund" : "approve";
  const amount = kind === "resetApproval" ? 0n : row.budget;
  const data = kind === "fund" ? encodeFunctionData({ abi: requestAbi, functionName: "fund" }) : encodeFunctionData({ abi: actionTokenAbi, functionName: "approve", args: [c.request, amount] });
  const intent: ActionIntent = { chainId: v4WriteChain(deployment), registry: deployment.registry, requestId: id.toString(), request: c.request, account: c.actor, kind, data, document: "" };
  await client.simulateContract({ ...actionCall(intent, deployment), blockNumber: c.detail.block });
  return { intent, block: c.detail.block, budget: row.budget, amount, balance: c.balance, allowance: c.allowance };
}

export async function prepareApplication(client: ActionClient, deployment: V4Deployment, id: bigint, account: Address, pins: ActionPins, input: ApplicationInput): Promise<ActionPlan> {
  const c = await context(client, deployment, id, account, pins), row = c.detail.row;
  if (row.status !== 1 || c.detail.timestamp >= row.applicationDeadline) throw new Error("Applications are closed or the request is not funded.");
  const at = { blockNumber: c.detail.block };
  const [existing, juror, escrowHelper, juryHelper] = await Promise.all([
    client.readContract({ address: c.request, abi: requestAbi, functionName: "applicationOf", args: [c.actor], ...at }),
    client.readContract({ address: c.request, abi: requestAbi, functionName: "isJuror", args: [c.actor], ...at }),
    ...["escrowDeployer", "juryDeployer"].map((functionName) => client.readContract({ address: deployment.registry, abi: registryAbi, functionName, ...at })),
  ]);
  if (uint(existing) !== 0n) throw new Error("This wallet has already used its one application slot, even if withdrawn.");
  if (typeof juror !== "boolean") throw new Error("Applicant role could not be confirmed.");
  const terms = await client.readContract({ address: c.request, abi: requestAbi, functionName: "getTerms", ...at });
  const receiver = address(Array.isArray(terms) ? terms[1] : (terms as Record<string, unknown>).feeReceiver);
  if (juror || [row.organizer, receiver, deployment.token, deployment.registry, c.request, address(escrowHelper), address(juryHelper)].some((target) => getAddress(target) === c.actor)) throw new Error("This address conflicts with the organizer, fixed Jury or protocol contracts.");
  const application = applicationDocument(input, c.request, row.briefHash, row.budget);
  const data = encodeFunctionData({ abi: requestAbi, functionName: "submitApplication", args: [application.proposalHash, application.agreementHash, application.milestones] });
  const intent: ActionIntent = { chainId: v4WriteChain(deployment), registry: deployment.registry, requestId: id.toString(), request: c.request, account: c.actor, kind: "apply", data, document: application.document };
  await client.simulateContract({ ...actionCall(intent, deployment), blockNumber: c.detail.block });
  return { intent, block: c.detail.block, budget: row.budget, amount: application.price, balance: c.balance, allowance: c.allowance };
}

export type Candidate = { id: bigint; executor: Address; proposalHash: Hex; agreementHash: Hex; scheduleHash: Hex; price: bigint; withdrawn: boolean; votes: bigint };
export async function readCandidate(client: V4ReadClient, request: Address, id: bigint, block: bigint): Promise<Candidate> {
  const at = { address: request, abi: requestAbi, blockNumber: block };
  const value = await client.readContract({ ...at, functionName: "getApplication", args: [id] });
  const withdrawn = field(value, 5, "withdrawn");
  if (typeof withdrawn !== "boolean") throw new Error("Application withdrawal state is unknown.");
  return {
    id, executor: address(field(value, 0, "executor")), proposalHash: bytes32(field(value, 1, "proposalHash")),
    agreementHash: bytes32(field(value, 2, "agreementHash")), scheduleHash: bytes32(field(value, 3, "scheduleHash")),
    price: uint(field(value, 4, "price")), withdrawn,
    votes: uint(await client.readContract({ ...at, functionName: "selectionVotes", args: [id] })),
  };
}

/** Bounded application page. Failed records never disappear as an empty result. */
export async function readContest(client: V4ReadClient, deployment: V4Deployment, id: bigint, actor?: Address, requestedPage = 1n) {
  const detail = await readV4Detail(client, deployment, "direct", id);
  const header = await client.getBlock({ blockNumber: detail.block });
  const count = detail.row.applications, pages = count ? (count + 5n) / 6n : 1n;
  const page = requestedPage < 1n ? 1n : requestedPage > pages ? pages : requestedPage;
  const last = count - (page - 1n) * 6n;
  const candidates = await Promise.all(Array.from({ length: Number(last < 6n ? last : 6n) }, (_, index) => readCandidate(client, detail.row.request, last - BigInt(index), detail.block)));
  const at = { address: detail.row.request, abi: requestAbi, blockNumber: detail.block };
  const threshold = uint(await client.readContract({ ...at, functionName: "threshold" }));
  const ballot = actor ? uint(await client.readContract({ ...at, functionName: "selectionBallots", args: [actor] })) : 0n;
  const juror = actor ? await client.readContract({ ...at, functionName: "isJuror", args: [actor] }) : false;
  const ownApplication = actor ? uint(await client.readContract({ ...at, functionName: "applicationOf", args: [actor] })) : 0n;
  if (typeof juror !== "boolean") throw new Error("Jury permission could not be read.");
  const finalHeader = await client.getBlock({ blockNumber: detail.block });
  if (header.number !== detail.block || header.timestamp !== detail.timestamp || header.hash !== detail.blockHash || finalHeader.hash !== detail.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Contest snapshot changed; refresh before deciding.");
  return { ...detail, candidates, page, pages, threshold, ballot, juror, ownApplication };
}

function normalizedDocument(value: string) {
  if (value.length > 1000000) throw new Error("Application document is too large.");
  const parsed = JSON.parse(value);
  return typeof parsed?.intent?.document === "string" ? parsed.intent.document : value;
}
export async function verifyCandidate(client: V4ReadClient, request: Address, candidate: bigint, document: string, briefHash: Hex, budget: bigint, block: bigint) {
  const application = await readCandidate(client, request, candidate, block);
  if (application.withdrawn) throw new Error("This application was withdrawn and cannot be selected.");
  const restored = restoreApplication(normalizedDocument(document), request, briefHash, budget);
  if (restored.proposalHash !== application.proposalHash || restored.agreementHash !== application.agreementHash || restored.scheduleHash !== application.scheduleHash || restored.price !== application.price) throw new Error("Readable application does not match the onchain commitments and ordered schedule.");
  return { application, restored };
}

export type ContestInput = { kind: ContestKind; candidate: string; reason: string; applicationDocument: string };
export async function prepareContest(client: ActionClient, deployment: V4Deployment, id: bigint, actor: Address, pins: ActionPins, input: ContestInput): Promise<ActionPlan> {
  const c = await context(client, deployment, id, actor, pins), row = c.detail.row;
  const at = { blockNumber: c.detail.block }, kind = input.kind;
  const accepting = kind === "accept" || kind === "decline";
  const candidate = accepting ? row.selectedApplication : candidateId(input.candidate);
  if (!isContestKind(kind) || candidate > row.applications) throw new Error("Unknown contest action or application ID.");
  const reason = kind === "select" || kind === "vote" ? text(input.reason, 10, 10000) : "";
  const verified = candidate > 0n ? await verifyCandidate(client, c.request, candidate, input.applicationDocument, row.briefHash, row.budget, c.detail.block) : null;
  let configuration: Record<string, string> | null = null;
  let args: readonly unknown[];

  if (accepting) {
    if (row.status !== 2 || !c.detail.delivery || !verified || c.detail.delivery.executor !== c.actor) throw new Error("Only the selected executor can accept or decline this funded escrow.");
    if (c.detail.delivery.status !== "AwaitingAcceptance") throw new Error("The delivery is no longer awaiting acceptance.");
    const names = ["configurationHash", "agreementHash", "acceptBy", "reviewWindow", "reviewGraceWindow", "correctionWindow", "nextMilestoneStartWindow"];
    const values = await Promise.all(names.map((functionName) => client.readContract({ address: row.escrow, abi: escrowAbi, functionName, ...at })));
    configuration = Object.fromEntries(names.map((name, i) => [name, i < 2 ? bytes32(values[i]) : uint(values[i]).toString()]));
    if (configuration.agreementHash !== verified.application.agreementHash || (kind === "accept" && c.detail.timestamp >= BigInt(configuration.acceptBy))) throw new Error("Acceptance deadline passed or the selected agreement differs.");
    const actualMilestones = c.detail.delivery.milestones;
    if (keccak256(encodeAbiParameters(scheduleParameters, [actualMilestones])) !== verified.application.scheduleHash) throw new Error("Escrow milestones differ from the selected application.");
    args = kind === "accept" ? [configuration.configurationHash] : [];
  } else {
    if (row.status !== 1) throw new Error("The contest is not open.");
    if (kind === "withdrawApplication") {
      if (!verified || verified.application.executor !== c.actor || c.detail.timestamp >= row.applicationDeadline) throw new Error("Only the applicant can withdraw during intake; the slot remains used.");
      args = [candidate];
    } else {
      if (c.detail.timestamp < row.applicationDeadline || c.detail.timestamp >= row.selectionDeadline) throw new Error("Selection opens after intake and closes at its fixed deadline.");
      if (kind === "select") {
        if (row.mode !== "Organizer" || row.organizer !== c.actor) throw new Error("Only this Organizer can select directly.");
      } else {
        if (row.mode !== "Jury") throw new Error("This request does not use Jury selection.");
        if (kind === "vote") {
          const juror = await client.readContract({ address: c.request, abi: requestAbi, functionName: "isJuror", args: [c.actor], ...at });
          const ballot = uint(await client.readContract({ address: c.request, abi: requestAbi, functionName: "selectionBallots", args: [c.actor], ...at }));
          if (juror !== true || ballot !== 0n) throw new Error("Only an eligible Juror without a prior ballot can vote once.");
        } else {
          const threshold = uint(await client.readContract({ address: c.request, abi: requestAbi, functionName: "threshold", ...at }));
          const votes = uint(await client.readContract({ address: c.request, abi: requestAbi, functionName: "selectionVotes", args: [candidate], ...at }));
          if (threshold === 0n || votes < threshold) throw new Error("Full-roster Jury quorum has not been reached.");
        }
      }
      args = kind === "executeSelection" ? [candidate] : [candidate, commitment({ schema: "bert.v4.selection-reason/1", request: c.request, candidate: candidate.toString(), reason })];
    }
  }
  const document = JSON.stringify({ schema: "bert.v4.contest-intent/1", kind, candidate: candidate.toString(), reason, applicationDocument: verified?.restored.document ?? "", configuration });
  const intent: ActionIntent = { chainId: v4WriteChain(deployment), registry: deployment.registry, requestId: id.toString(), request: c.request, account: c.actor, kind, data: encodeFunctionData({ abi: accepting ? escrowAbi : requestAbi, functionName: contestMethods[kind], args }), document, ...(accepting ? { escrow: row.escrow } : {}) };
  await client.simulateContract({ ...actionCall(intent, deployment), blockNumber: c.detail.block });
  const finalHeader = await client.getBlock(at);
  if (finalHeader.hash !== c.detail.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Contest preflight changed blocks or networks.");
  return { intent, block: c.detail.block, budget: row.budget, amount: verified?.application.price ?? 0n, balance: c.balance, allowance: c.allowance };
}

export async function recheckAction(client: ActionClient, deployment: V4Deployment, plan: ActionPlan, pins: ActionPins) {
  const intent = parseActionIntent(plan.intent, deployment);
  let latest: ActionPlan;
  if (isContestKind(intent.kind)) {
    const document = JSON.parse(intent.document);
    latest = await prepareContest(client, deployment, v4Id(intent.requestId), intent.account, pins, { kind: intent.kind, candidate: document.candidate, reason: document.reason, applicationDocument: document.applicationDocument });
  } else if (intent.kind === "apply") {
    const detail = await readV4Detail(client, deployment, "direct", v4Id(intent.requestId));
    const restored = restoreApplication(intent.document, intent.request, detail.row.briefHash, detail.row.budget);
    // Rehydrate from the exact canonical document, not from editable form state.
    const raw = JSON.parse(restored.document);
    latest = await prepareApplication(client, deployment, v4Id(intent.requestId), intent.account, pins, {
      approach: raw.proposal.approach, agreement: raw.agreement.conditions,
      milestones: raw.agreement.milestones.map((stage: { requirements: string; grossAmount: string; deliverySeconds: string }) => ({ requirements: stage.requirements, amount: `${BigInt(stage.grossAmount) / 1000000n}.${(BigInt(stage.grossAmount) % 1000000n).toString().padStart(6, "0")}`, hours: (BigInt(stage.deliverySeconds) / 3600n).toString() })),
    });
  } else latest = await prepareFunding(client, deployment, v4Id(intent.requestId), intent.account, pins, intent.kind === "resetApproval");
  if (latest.intent.kind !== intent.kind || latest.intent.request !== intent.request || latest.intent.escrow !== intent.escrow || latest.intent.data !== intent.data || latest.intent.document !== intent.document) throw new Error("State or terms changed after preview. Prepare the next step explicitly.");
}

export function matchingEvents(logs: Awaited<ReturnType<ActionClient["getTransactionReceipt"]>>["logs"], target: Address, abi: Abi, eventName: string) {
  return logs.flatMap((log) => {
    if (getAddress(log.address) !== getAddress(target)) return [];
    try {
      const decoded = decodeEventLog({ abi, eventName, data: log.data, topics: log.topics as [Hex, ...Hex[]], strict: true });
      return decoded.eventName === eventName ? [decoded.args as unknown as Record<string, unknown>] : [];
    }
    catch { return []; }
  });
}

/** Effect verification only: callers must first authenticate the original transaction and registered child. */
export async function recoverContest(client: ActionClient, deployment: V4Deployment, intent: ActionIntent, receipt: Awaited<ReturnType<ActionClient["getTransactionReceipt"]>>) {
  if (!isContestKind(intent.kind)) throw new Error("Not a contest action.");
  const document = JSON.parse(intent.document), candidate = candidateId(document.candidate);
  if (document.schema !== "bert.v4.contest-intent/1" || document.kind !== intent.kind) throw new Error("Saved contest document differs from the action.");
  const at = { blockNumber: receipt.blockNumber };
  const read = (functionName: string, args?: readonly unknown[]) => client.readContract({ address: intent.request, abi: requestAbi, functionName, args, ...at });
  const terms = await read("getTerms");
  let application: Candidate | null = null;
  if (candidate > 0n) {
    application = await readCandidate(client, intent.request, candidate, receipt.blockNumber);
    const restored = restoreApplication(document.applicationDocument, intent.request, bytes32(field(terms, 3, "briefHash")), uint(field(terms, 5, "budget")));
    if (restored.proposalHash !== application.proposalHash || restored.agreementHash !== application.agreementHash || restored.scheduleHash !== application.scheduleHash || restored.price !== application.price) throw new Error("Saved application differs from the confirmed candidate.");
  } else if (document.applicationDocument !== "") throw new Error("Reject-all cannot contain another candidate's agreement.");
  const reasonHash = commitment({ schema: "bert.v4.selection-reason/1", request: intent.request, candidate: candidate.toString(), reason: document.reason });
  const method = contestMethods[intent.kind];
  const expectedArgs = intent.kind === "accept" ? [document.configuration?.configurationHash] : intent.kind === "decline" ? [] : intent.kind === "vote" || intent.kind === "select" ? [candidate, reasonHash] : [candidate];
  if (encodeFunctionData({ abi: intent.escrow ? escrowAbi : requestAbi, functionName: method, args: expectedArgs }) !== intent.data) throw new Error("Contest calldata differs from the saved candidate, reason or configuration.");
  const events = (target: Address, abi: Abi, name: string) => matchingEvents(receipt.logs, target, abi, name);
  if (intent.kind === "vote") {
    const matching = events(intent.request, requestAbi, "SelectionVoteCast").filter((event) => address(event.juror) === intent.account && event.applicationId === candidate && event.reasonHash === reasonHash);
    if (matching.length !== 1 || uint(await read("selectionBallots", [intent.account])) !== candidate + 1n) throw new Error("Exact Jury ballot was not confirmed.");
  } else if (intent.kind === "withdrawApplication") {
    const matching = events(intent.request, requestAbi, "ApplicationWithdrawn");
    if (!application?.withdrawn || application.executor !== intent.account || matching.length !== 1 || matching[0].applicationId !== candidate) throw new Error("Application withdrawal was not confirmed.");
  } else if (intent.kind === "select" || intent.kind === "executeSelection") {
    const decided = events(intent.request, requestAbi, "SelectionDecided");
    if (decided.length !== 1 || decided[0].applicationId !== candidate || (intent.kind === "select" && decided[0].reasonHash !== reasonHash)) throw new Error("Selection decision was not confirmed.");
    if (candidate === 0n) {
      if (events(intent.request, requestAbi, "RequestClosed").length !== 1 || await read("status") !== 3 || await read("selectedApplication") !== 0n) throw new Error("Reject-all closure was not confirmed.");
    } else {
      const awarded = events(intent.request, requestAbi, "RequestAwarded");
      const escrow = address(await read("deliveryEscrow"));
      if (!application || application.withdrawn || awarded.length !== 1 || awarded[0].applicationId !== candidate || address(awarded[0].escrow) !== escrow || awarded[0].price !== application.price || await read("selectedApplication") !== candidate) throw new Error("Selected escrow linkage was not confirmed.");
      const transfers = events(deployment.token, actionTokenAbi, "Transfer").filter((event) => address(event.from) === intent.request && address(event.to) === escrow && event.value === application.price);
      const funded = events(escrow, escrowAbi, "Funded");
      const escrowRead = (functionName: string) => client.readContract({ address: escrow, abi: escrowAbi, functionName, ...at });
      if (transfers.length !== 1 || funded.length !== 1 || address(funded[0].sponsor) !== intent.request || funded[0].grossBudget !== application.price || address(await escrowRead("sponsor")) !== intent.request || address(await escrowRead("executor")) !== application.executor || await escrowRead("agreementHash") !== application.agreementHash || await escrowRead("budget") !== application.price) throw new Error("Actual selected escrow funding and agreement were not confirmed.");
    }
  } else {
    const escrow = address(await read("deliveryEscrow"));
    if (escrow !== intent.escrow || !application || application.executor !== intent.account || await read("selectedApplication") !== candidate) throw new Error("Acceptance targets another selected escrow or executor.");
    const config = document.configuration;
    if (!config || typeof config !== "object") throw new Error("Missing reviewed escrow configuration.");
    const names = ["configurationHash", "agreementHash", "acceptBy", "reviewWindow", "reviewGraceWindow", "correctionWindow", "nextMilestoneStartWindow"];
    for (const name of names) {
      const value = await client.readContract({ address: escrow, abi: escrowAbi, functionName: name, ...at });
      if (String(value) !== config[name]) throw new Error("Escrow configuration differs from the saved acceptance.");
    }
    if (intent.kind === "accept") {
      const accepted = events(escrow, escrowAbi, "OrderAccepted"), started = events(escrow, escrowAbi, "MilestoneStarted");
      if (accepted.length !== 1 || address(accepted[0].executor) !== intent.account || accepted[0].agreementHash !== application.agreementHash || started.length !== 1 || started[0].milestone !== 0n) throw new Error("Executor acceptance and first milestone start were not confirmed.");
    } else {
      const terminated = events(escrow, escrowAbi, "OrderTerminated");
      if (terminated.length !== 1 || Number(terminated[0].reason) !== 0 || terminated[0].sponsorRefund !== application.price) throw new Error("Executor decline and sponsor credit were not confirmed.");
    }
  }
  return candidate;
}

/** No resend: successful recovery must prove the exact action and its own effect. */
export async function recoverAction(client: ActionClient, deployment: V4Deployment, raw: ActionIntent, hash: Hex, pins: ActionPins) {
  const intent = parseActionIntent(raw, deployment), call = actionCall(intent, deployment);
  if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Enter a complete transaction hash.");
  const receipt = await client.getTransactionReceipt({ hash });
  await authenticate(client, deployment, pins, receipt.blockNumber, true);
  const transaction = await client.getTransaction({ hash });
  if (address(transaction.from) !== intent.account || address(transaction.to) !== call.address || transaction.input.toLowerCase() !== intent.data.toLowerCase() || transaction.value !== 0n || receipt.transactionHash.toLowerCase() !== hash.toLowerCase()) throw new Error("This transaction is not the saved action intent.");
  const at = { blockNumber: receipt.blockNumber };
  const child = await client.readContract({ address: deployment.registry, abi: registryAbi, functionName: "requests", args: [v4Id(intent.requestId)], ...at });
  if (address(child) !== intent.request) throw new Error("Action child differs from the trusted registry entry.");
  const header = await client.getBlock(at);
  if (header.number !== receipt.blockNumber || header.hash !== receipt.blockHash) throw new Error("Action receipt block is no longer canonical.");
  if (receipt.status === "reverted") return { status: "reverted" as const };
  if (receipt.status !== "success") throw new Error("Action outcome is not confirmed.");
  let applicationId: bigint | undefined;
  if (isContestKind(intent.kind)) {
    applicationId = await recoverContest(client, deployment, intent, receipt);
  } else if (intent.kind === "approve" || intent.kind === "resetApproval") {
    const amount = uint(call.args[1]);
    const terms = await client.readContract({ address: intent.request, abi: requestAbi, functionName: "getTerms", ...at });
    const budget = uint(Array.isArray(terms) ? terms[5] : (terms as Record<string, unknown>).budget);
    if (intent.kind === "approve" && amount !== budget) throw new Error("Approval is not the exact fixed request budget.");
    const events = matchingEvents(receipt.logs, deployment.token, actionTokenAbi, "Approval").filter((event) => address(event.owner) === intent.account && address(event.spender) === intent.request && event.value === amount);
    const allowance = await client.readContract({ address: deployment.token, abi: actionTokenAbi, functionName: "allowance", args: [intent.account, intent.request], ...at });
    if (events.length !== 1 || uint(allowance) !== amount) throw new Error("Exact approval event and resulting allowance could not be confirmed.");
  } else if (intent.kind === "fund") {
    const events = matchingEvents(receipt.logs, intent.request, requestAbi, "RequestFunded");
    const reserved = uint(await client.readContract({ address: intent.request, abi: requestAbi, functionName: "reservedBudget", ...at }));
    const transfer = matchingEvents(receipt.logs, deployment.token, actionTokenAbi, "Transfer").filter((event) => address(event.from) === intent.account && address(event.to) === intent.request && event.value === reserved);
    if (events.length !== 1 || address(events[0].organizer) !== intent.account || events[0].budget !== reserved || reserved === 0n || transfer.length !== 1) throw new Error("Request funding and its actual token transfer could not be confirmed.");
  } else {
    const terms = await client.readContract({ address: intent.request, abi: requestAbi, functionName: "getTerms", ...at });
    const briefHash = (Array.isArray(terms) ? terms[3] : (terms as Record<string, unknown>).briefHash) as Hex;
    const budget = uint(Array.isArray(terms) ? terms[5] : (terms as Record<string, unknown>).budget);
    const application = restoreApplication(intent.document, intent.request, briefHash, budget);
    if (encodeFunctionData({ abi: requestAbi, functionName: "submitApplication", args: [application.proposalHash, application.agreementHash, application.milestones] }) !== intent.data) throw new Error("Saved proposal and schedule differ from the transaction.");
    const events = matchingEvents(receipt.logs, intent.request, requestAbi, "ApplicationSubmitted");
    applicationId = uint(await client.readContract({ address: intent.request, abi: requestAbi, functionName: "applicationOf", args: [intent.account], ...at }));
    if (events.length !== 1 || applicationId === 0n || events[0].applicationId !== applicationId || address(events[0].executor) !== intent.account || events[0].proposalHash !== application.proposalHash || events[0].agreementHash !== application.agreementHash || events[0].scheduleHash !== application.scheduleHash || events[0].price !== application.price) throw new Error("The exact application and ordered schedule could not be confirmed.");
  }
  const finalHeader = await client.getBlock(at);
  if (finalHeader.hash !== receipt.blockHash || await client.getChainId() !== intent.chainId) throw new Error("Action confirmation changed networks or blocks.");
  return { status: "confirmed" as const, kind: intent.kind, applicationId, block: receipt.blockNumber };
}

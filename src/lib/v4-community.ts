import { decodeFunctionData, encodeAbiParameters, encodeFunctionData, getAddress, keccak256, parseAbi, stringToHex, zeroAddress, type Abi, type Address, type Hex } from "viem";
import artifacts from "../abi/v4/contracts.json";
import { v4Id, type V4Deployment } from "./v4-config";
import { readV4Detail, readV4Root, type V4ReadClient } from "./v4-read";
import { applicationDocument, restoreApplication, verifyCandidate, readCandidate, recoverContest, authenticate, matchingEvents, actionTokenAbi, type ActionIntent, type ApplicationInput, type ActionCall, type ActionClient, type ActionPins } from "./v4-actions";
import { creationRuntimePin } from "./v4-create";
import { assertV4RuntimePin, v4IntentChain, v4WriteChain, type V4WriteChain } from "./v4-release";

const registryAbi = artifacts.contracts.SponsoredCommunityRequestRegistry as Abi;
const policyAbi = artifacts.contracts.SponsoredCommunityRequest as Abi;
const consentAbi = artifacts.contracts.SponsoredCommunityConsent as Abi;
const requestAbi = artifacts.contracts.SponsoredRequest as Abi;
const escrowAbi = artifacts.contracts.SponsoredMilestoneEscrow as Abi;
const scheduleParameters = [{ type: "tuple[]", components: [{ name: "requirementsHash", type: "bytes32" }, { name: "grossAmount", type: "uint256" }, { name: "deliveryWindow", type: "uint256" }] }] as const;
export const communityHubAbi = parseAbi([
  "function communityStatus() view returns (uint8)",
  "function adminApprovalThreshold() view returns (uint256)",
  "function isAdminAccount(address) view returns (bool)",
  "function adminRoleNonce(address) view returns (uint256)",
]);
export const communityOriginAbi = parseAbi(["function membershipOf(address) view returns (address)"]);
export const membershipHistoryAbi = parseAbi([
  "function snapshotStartBlock() view returns (uint256)",
  "function getPastEligibleMemberCount(uint256) view returns (uint256)",
  "function getPastEligibleMember(address,uint256) view returns (bool)",
]);
export type CommunityPins = ActionPins & { community?: string; origin?: string };
export const communityLabels = {
  "community:approve": "Approve exact Community terms", "community:revoke": "Revoke my Community consent",
  "community:reset": "Reset Community policy allowance", "community:allow": "Approve exact policy budget",
  "community:fund": "Fund consented Community request", "community:process": "Process next applicant exclusions",
  "community:apply": "Submit Community application", "community:withdraw": "Withdraw my Community application",
  "community:vote": "Cast Community selection vote", "community:executeSelection": "Execute Community selection",
  "community:accept": "Accept Community delivery agreement", "community:decline": "Decline Community delivery agreement",
} as const;
export type CommunityKind = keyof typeof communityLabels;
export type CommunityInput = { kind: "approve" | "revoke" | "funding" | "revokeAllowance" | "process" | "apply" | "withdraw" | "vote" | "executeSelection" | "accept" | "decline"; approvers?: string; batch?: string; application?: ApplicationInput; document?: string; candidate?: string; reason?: string };
export type CommunityIntent = { chainId: V4WriteChain; registry: Address; id: string; policy: Address; request: Address; account: Address; target: Address; kind: CommunityKind; data: Hex; document: string };
export type CommunityPlan = { intent: CommunityIntent; block: bigint; amount: bigint };

function address(value: unknown): Address {
  if (typeof value !== "string") throw new Error("Missing Community address.");
  const parsed = getAddress(value);
  if (parsed === zeroAddress) throw new Error("Zero Community address.");
  return parsed;
}
function uint(value: unknown): bigint {
  if (typeof value === "number" && Number.isSafeInteger(value)) value = BigInt(value);
  if (typeof value !== "bigint" || value < 0n || value >= 2n ** 256n) throw new Error("Invalid Community integer response.");
  return value;
}
function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("Invalid Community flag response.");
  return value;
}
function hash(value: unknown): Hex {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) throw new Error("Invalid Community commitment.");
  return value as Hex;
}
const json = (value: unknown) => JSON.stringify(value, (_, item) => typeof item === "bigint" ? item.toString() : item);

/** Supplies a fixed historical header without changing any contract/read parameters. */
function atBlock(client: V4ReadClient, block: bigint): V4ReadClient {
  return {
    getChainId: () => client.getChainId(), getBlock: (args) => client.getBlock(args ?? { blockNumber: block }),
    getCode: (args) => client.getCode(args), readContract: (args) => client.readContract(args),
  };
}

export async function authenticateCommunity(client: V4ReadClient, deployment: V4Deployment, pins: CommunityPins, block: bigint, recovery = false) {
  await authenticate(client, deployment, pins, block, recovery);
  assertV4RuntimePin(deployment, "community", creationRuntimePin(pins.community));
  assertV4RuntimePin(deployment, "origin", creationRuntimePin(pins.origin));
  if (!deployment.communityRegistry) throw new Error("Community registry is not configured.");
  const code = await client.getCode({ address: deployment.communityRegistry, blockNumber: block });
  if (!code || keccak256(code) !== creationRuntimePin(pins.community)) throw new Error("Community registry runtime differs from the reviewed local deployment.");
  const origin = address(await client.readContract({ address: deployment.communityRegistry, abi: registryAbi, functionName: "origin", blockNumber: block }));
  const originCode = await client.getCode({ address: origin, blockNumber: block });
  if (!originCode || keccak256(originCode) !== creationRuntimePin(pins.origin)) throw new Error("Community origin runtime differs from the reviewed local deployment.");
  return origin;
}

/** Full-cohort and exact-consent inspection. A provisional eligible wallet is NOT permission to vote. */
export async function readCommunitySetup(client: V4ReadClient, deployment: V4Deployment, id: bigint, actor?: Address) {
  const detail = await readV4Detail(client, deployment, "community", id);
  const c = detail.row.community!;
  const read = (target: Address, abi: Abi, functionName: string, args?: readonly unknown[]) => client.readContract({ address: target, abi, functionName, args, blockNumber: detail.block });
  const root = await readV4Root(atBlock(client, detail.block), deployment);
  const policy = detail.row.address;
  const origin = address(await read(policy, policyAbi, "origin"));
  const membership = address(await read(policy, policyAbi, "membership"));
  if (address(await read(origin, communityOriginAbi, "membershipOf", [c.hub])) !== membership || c.snapshotBlock < uint(await read(membership, membershipHistoryAbi, "snapshotStartBlock"))) throw new Error("Community membership history is not the recorded origin or cutoff.");
  const population = uint(await read(membership, membershipHistoryAbi, "getPastEligibleMemberCount", [c.snapshotBlock]));
  const original = uint(await read(policy, policyAbi, "originalPopulation"));
  const excluded = uint(await read(policy, policyAbi, "excludedPopulation"));
  if (population !== original || original < 3n || excluded > original || (c.sealed && c.population !== original - excluded)) throw new Error("Community historical electorate population is inconsistent.");
  const conflictsHash = keccak256(encodeAbiParameters([{ type: "address[]" }], [root.payees]));
  const requestHash = hash(await read(detail.row.request, requestAbi, "requestHash"));
  const expectedPolicy = keccak256(encodeAbiParameters(
    [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }, { type: "bytes32" }],
    ["BERT_V4_COMMUNITY_REQUEST_V1", BigInt(deployment.chainId), policy, deployment.communityRegistry!, detail.row.organizer, origin, c.hub, c.snapshotBlock, original, requestHash, conflictsHash],
  ));
  if (hash(await read(policy, policyAbi, "policyHash")) !== expectedPolicy || hash(await read(policy, policyAbi, "reviewConflictHash")) !== conflictsHash) throw new Error("Community policy does not commit the complete terms, snapshot and Treasury conflicts.");
  const consent = address(await read(policy, policyAbi, "consent"));
  const required = uint(await read(consent, consentAbi, "requiredApprovals"));
  const expiresAt = uint(await read(consent, consentAbi, "expiresAt"));
  const consentHash = hash(await read(consent, consentAbi, "consentHash"));
  const expectedConsent = keccak256(encodeAbiParameters(
    [{ type: "uint256" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "bytes32" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }],
    [BigInt(deployment.chainId), consent, c.hub, policy, expectedPolicy, c.snapshotBlock, expiresAt, required],
  ));
  if (required < 1n || required > 64n || expiresAt > detail.row.applicationDeadline || consentHash !== expectedConsent ||
      address(await read(consent, consentAbi, "community")) !== c.hub || address(await read(consent, consentAbi, "consumer")) !== policy ||
      await read(consent, consentAbi, "requestCommitment") !== expectedPolicy || uint(await read(consent, consentAbi, "snapshotBlock")) !== c.snapshotBlock) throw new Error("Admin consent is not bound to this exact Community policy.");
  const status = uint(await read(c.hub, communityHubAbi, "communityStatus"));
  if (status > 2n) throw new Error("Unknown Community status.");
  const adminThreshold = uint(await read(c.hub, communityHubAbi, "adminApprovalThreshold"));
  const funded = flag(await read(policy, policyAbi, "funded")), consumed = flag(await read(consent, consentAbi, "consumed"));
  if (funded !== consumed) throw new Error("Community funding and single-use consent disagree.");
  const balance = uint(await read(deployment.token, actionTokenAbi, "balanceOf", [detail.row.organizer]));
  const allowance = uint(await read(deployment.token, actionTokenAbi, "allowance", [detail.row.organizer, policy]));
  let actorState = null as null | { admin: boolean; approved: boolean; roleNonce: bigint; approvalNonce: bigint; provisionalEligible: boolean; applicationId: bigint; application: CommunityApplication | null };
  if (actor) {
    const who = address(actor);
    const isExcluded = flag(await read(policy, policyAbi, "excluded", [who]));
    const historical = flag(await read(membership, membershipHistoryAbi, "getPastEligibleMember", [who, c.snapshotBlock]));
    const eligible = flag(await read(policy, policyAbi, "isEligibleVoter", [who]));
    if (eligible !== (!isExcluded && historical)) throw new Error("Historical voter eligibility disagrees with exclusions.");
    actorState = {
      admin: flag(await read(c.hub, communityHubAbi, "isAdminAccount", [who])), approved: flag(await read(consent, consentAbi, "approved", [who])),
      roleNonce: uint(await read(c.hub, communityHubAbi, "adminRoleNonce", [who])), approvalNonce: uint(await read(consent, consentAbi, "approvalRoleNonce", [who])), provisionalEligible: eligible,
      applicationId: uint(await read(detail.row.request, requestAbi, "applicationOf", [who])), application: null,
    };
    if (actorState.applicationId > 0n) {
      if (actorState.applicationId > detail.row.applications) throw new Error("Wallet application slot exceeds the actual directory count.");
      actorState.application = await readCommunityApplication(client, detail.row.request, actorState.applicationId, detail.block);
      if (actorState.application.executor !== who) throw new Error("Wallet application slot belongs to a different executor.");
    }
  }
  const header = await client.getBlock({ blockNumber: detail.block });
  if (header.hash !== detail.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Community snapshot block or network changed.");
  return { ...detail, origin, membership, consent, consentHash, policyHash: expectedPolicy, required, expiresAt, original, excluded, status, adminThreshold, funded, consumed, balance, allowance, actorState };
}

type CommunityApplication = { executor: Address; proposalHash: Hex; agreementHash: Hex; scheduleHash: Hex; price: bigint; withdrawn: boolean };
async function readCommunityApplication(client: V4ReadClient, request: Address, id: bigint, block: bigint): Promise<CommunityApplication> {
  const raw = await client.readContract({ address: request, abi: requestAbi, functionName: "getApplication", args: [id], blockNumber: block });
  const names = ["executor", "proposalHash", "agreementHash", "scheduleHash", "price", "withdrawn"];
  const values = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? names.map((name) => (raw as Record<string, unknown>)[name]) : [];
  if (values.length !== 6) throw new Error("Incomplete Community application record.");
  return { executor: address(values[0]), proposalHash: hash(values[1]), agreementHash: hash(values[2]), scheduleHash: hash(values[3]), price: uint(values[4]), withdrawn: flag(values[5]) };
}
const methods = { "community:approve": "approve", "community:revoke": "revoke", "community:allow": "approve", "community:reset": "approve", "community:fund": "fund", "community:process": "processApplications", "community:apply": "submitApplication", "community:withdraw": "withdrawApplication", "community:vote": "castSelectionVote", "community:executeSelection": "executeSelection", "community:accept": "accept", "community:decline": "decline" } as const;
function abiFor(kind: CommunityKind): Abi {
  if (kind === "community:accept" || kind === "community:decline") return escrowAbi;
  if (kind === "community:apply" || kind === "community:withdraw") return requestAbi;
  return kind === "community:approve" || kind === "community:revoke" ? consentAbi : kind === "community:allow" || kind === "community:reset" ? actionTokenAbi : policyAbi;
}
export function communityCall(intent: CommunityIntent): ActionCall {
  const abi = abiFor(intent.kind), decoded = decodeFunctionData({ abi, data: intent.data });
  if (decoded.functionName !== methods[intent.kind]) throw new Error("Community intent method differs from its action.");
  return { address: intent.target, abi, functionName: decoded.functionName, args: decoded.args ?? [], account: intent.account, chainId: v4IntentChain(intent.chainId, intent.registry, true) };
}
export function parseCommunityIntent(raw: unknown, deployment: V4Deployment): CommunityIntent {
  if (!raw || typeof raw !== "object") throw new Error("Missing Community intent.");
  const v = raw as Record<string, unknown>;
  const chainId = v4WriteChain(deployment, { recovery: true });
  if (!deployment.communityRegistry || v.chainId !== chainId || address(v.registry) !== getAddress(deployment.communityRegistry) || typeof v.id !== "string" || typeof v.kind !== "string" || !Object.hasOwn(communityLabels, v.kind) || typeof v.data !== "string" || !/^0x([0-9a-f]{2})+$/i.test(v.data) || v.data.length > 20000 || typeof v.document !== "string" || v.document.length > 1000000) throw new Error("Saved Community intent differs from this reviewed deployment.");
  v4Id(v.id);
  const intent: CommunityIntent = { chainId, registry: getAddress(deployment.communityRegistry), id: v.id, policy: address(v.policy), request: address(v.request), account: address(v.account), target: address(v.target), kind: v.kind as CommunityKind, data: v.data as Hex, document: v.document };
  communityCall(intent);
  return intent;
}

/** Accept a shared application document or its exported intent, never invent text from a hash. */
function communityApplicationDocument(raw: string): string {
  if (raw.length > 1000000) throw new Error("Application document exceeds 1 MB.");
  let value = JSON.parse(raw);
  if (typeof value?.intent?.document === "string") value = JSON.parse(value.intent.document);
  if (value?.schema === "bert.v4.community-setup/1") {
    if (typeof value.input?.document !== "string") throw new Error("The exported intent has no readable application agreement.");
    return value.input.document;
  }
  return JSON.stringify(value);
}

/** Page only six actual applications; votes come from the Member policy, not its Organizer kernel. */
export async function readCommunityContest(client: V4ReadClient, deployment: V4Deployment, id: bigint, actor?: Address, requestedPage = 1n) {
  const s = await readCommunitySetup(client, deployment, id, actor);
  const count = s.row.applications, pages = count ? (count + 5n) / 6n : 1n;
  const page = requestedPage < 1n ? 1n : requestedPage > pages ? pages : requestedPage;
  const last = count - (page - 1n) * 6n;
  const read = (functionName: string, args?: readonly unknown[]) => client.readContract({ address: s.row.address, abi: policyAbi, functionName, args, blockNumber: s.block });
  const candidates = await Promise.all(Array.from({ length: Number(last < 6n ? last : 6n) }, async (_, i) => {
    const application = await readCandidate(client, s.row.request, last - BigInt(i), s.block);
    const votes = uint(await read("selectionVotes", [application.id]));
    if (votes > s.row.community!.population) throw new Error("Selection tally exceeds the sealed electorate.");
    return { ...application, votes };
  }));
  const ballot = actor ? uint(await read("selectionBallots", [actor])) : 0n;
  const rejectVotes = uint(await read("selectionVotes", [0n]));
  if (ballot > count + 1n || rejectVotes > s.row.community!.population) throw new Error("Unknown Community selection ballot or tally.");
  const header = await client.getBlock({ blockNumber: s.block });
  if (header.hash !== s.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Community contest snapshot changed.");
  return { ...s, candidates, page, pages, ballot, rejectVotes };
}

async function prepareCommunityDecision(client: ActionClient, s: Awaited<ReturnType<typeof readCommunitySetup>>, account: Address, input: CommunityInput) {
  const accepting = input.kind === "accept" || input.kind === "decline";
  if (!accepting && (!/^(0|[1-9]\d{0,77})$/.test(input.candidate ?? "") || BigInt(input.candidate!) >= 2n ** 256n)) throw new Error("Use an exact candidate ID; 0 means reject all.");
  const candidate = accepting ? s.row.selectedApplication : BigInt(input.candidate!);
  if (candidate > s.row.applications) throw new Error("Unknown Community candidate.");
  const verified = candidate > 0n ? await verifyCandidate(client, s.row.request, candidate, communityApplicationDocument(input.document ?? ""), s.row.briefHash, s.row.budget, s.block) : null;
  if (verified?.application.executor === s.row.organizer) throw new Error("The human sponsor cannot be selected as Community executor.");
  const read = (target: Address, abi: Abi, functionName: string, args?: readonly unknown[]) => client.readContract({ address: target, abi, functionName, args, blockNumber: s.block });
  let configuration: Record<string, string> | null = null;
  let target = s.row.address;
  let args: readonly unknown[];
  const state: Record<string, unknown> = { candidate, electorate: s.row.community };
  let reason = "";
  if (accepting) {
    if (s.row.status !== 2 || !verified || !s.delivery || s.delivery.executor !== account || s.delivery.status !== "AwaitingAcceptance") throw new Error("Only the selected executor can accept or decline an awaiting Community escrow.");
    const names = ["configurationHash", "agreementHash", "acceptBy", "reviewWindow", "reviewGraceWindow", "correctionWindow", "nextMilestoneStartWindow"];
    const values = await Promise.all(names.map((name) => read(s.row.escrow, escrowAbi, name)));
    configuration = Object.fromEntries(names.map((name, i) => [name, i < 2 ? hash(values[i]) : uint(values[i]).toString()]));
    if (configuration.agreementHash !== verified.application.agreementHash || (input.kind === "accept" && s.timestamp >= BigInt(configuration.acceptBy))) throw new Error("Acceptance deadline passed or agreement changed.");
    if (keccak256(encodeAbiParameters(scheduleParameters, [s.delivery.milestones])) !== verified.application.scheduleHash) throw new Error("Community escrow schedule differs from the selected application.");
    target = s.row.escrow;
    args = input.kind === "accept" ? [configuration.configurationHash] : [];
  } else {
    const c = s.row.community!;
    if (!s.funded || s.row.status !== 1 || !c.sealed || s.status !== 0n || s.timestamp < s.row.applicationDeadline || s.timestamp >= s.row.selectionDeadline) throw new Error("Member selection requires a sealed electorate, Active Community and the fixed selection window.");
    if (input.kind === "vote") {
      const ballot = uint(await read(s.row.address, policyAbi, "selectionBallots", [account]));
      if (!s.actorState?.provisionalEligible || ballot !== 0n) throw new Error("Only a non-conflicted historical Member with no prior ballot can vote once.");
      reason = input.reason?.trim() ?? "";
      if (reason.length < 10 || reason.length > 10000) throw new Error("Use 10-10000 characters of readable selection reasoning.");
      const reasonHash = keccak256(stringToHex(json({ schema: "bert.v4.community-selection-reason/1", policy: s.row.address, request: s.row.request, candidate, reason })));
      args = [candidate, reasonHash]; state.ballot = ballot; state.reasonHash = reasonHash;
    } else {
      const votes = uint(await read(s.row.address, policyAbi, "selectionVotes", [candidate]));
      if (c.threshold < 3n || votes < c.threshold || votes > c.population) throw new Error("Full historical-electorate quorum has not been reached.");
      state.votes = votes; state.digest = hash(await read(s.row.address, policyAbi, "selectionDigest"));
      args = [candidate];
    }
  }
  const normalized: CommunityInput = { kind: input.kind, candidate: candidate.toString(), reason, document: verified?.restored.document ?? "" };
  const contestDocument = json({ schema: "bert.v4.contest-intent/1", kind: accepting ? input.kind : "executeSelection", candidate, reason: "", applicationDocument: normalized.document, configuration });
  return { target, args, normalized, state: { ...state, configuration, contestDocument }, amount: verified?.application.price ?? 0n };
}

/** Only current approvals count, even if an old boolean survived Admin removal/readdition. */
async function witness(client: V4ReadClient, s: Awaited<ReturnType<typeof readCommunitySetup>>, raw: string) {
  if (raw.length > 10000) throw new Error("Admin witness is too large.");
  const approvers = raw.trim() ? raw.trim().split(/[,\s]+/).map(address) : [];
  if (BigInt(approvers.length) !== s.required || new Set(approvers).size !== approvers.length) throw new Error("Supply exactly the consent threshold of distinct current approved Admin addresses.");
  approvers.sort((a, b) => BigInt(a) < BigInt(b) ? -1 : 1);
  const nonces: string[] = [];
  for (const admin of approvers) {
    const read = (target: Address, abi: Abi, functionName: string) => client.readContract({ address: target, abi, functionName, args: [admin], blockNumber: s.block });
    const nonce = uint(await read(s.row.community!.hub, communityHubAbi, "adminRoleNonce"));
    if (!flag(await read(s.row.community!.hub, communityHubAbi, "isAdminAccount")) || !flag(await read(s.consent, consentAbi, "approved")) || uint(await read(s.consent, consentAbi, "approvalRoleNonce")) !== nonce) throw new Error("Admin witness is revoked, removed or has an obsolete role-incarnation nonce. Fresh consent is required.");
    nonces.push(nonce.toString());
  }
  return { approvers, nonces };
}

export async function prepareCommunitySetup(client: ActionClient, deployment: V4Deployment, id: bigint, actor: Address, pins: CommunityPins, input: CommunityInput): Promise<CommunityPlan> {
  v4WriteChain(deployment);
  const s = await readCommunitySetup(client, deployment, id, actor);
  await authenticateCommunity(client, deployment, pins, s.block);
  const account = address(actor), policy = s.row.address;
  let target = s.consent, kind: CommunityKind, args: readonly unknown[] = [], amount = 0n;
  const normalized: CommunityInput = { kind: input.kind };
  const state: Record<string, unknown> = { policyHash: s.policyHash, consentHash: s.consentHash, snapshotBlock: s.row.community!.snapshotBlock, required: s.required };
  if (["vote", "executeSelection", "accept", "decline"].includes(input.kind)) {
    const decision = await prepareCommunityDecision(client, s, account, input);
    kind = `community:${input.kind}` as CommunityKind;
    target = decision.target; args = decision.args; amount = decision.amount;
    Object.assign(normalized, decision.normalized); Object.assign(state, decision.state);
  } else if (input.kind === "approve") {
    if (s.consumed || s.timestamp >= s.expiresAt || s.status !== 0n || s.adminThreshold !== s.required || !s.actorState?.admin || (s.actorState.approved && s.actorState.approvalNonce === s.actorState.roleNonce)) throw new Error("Current Admin consent is unavailable or already approved for this role incarnation.");
    kind = "community:approve"; state.roleNonce = s.actorState.roleNonce; state.expiresAt = s.expiresAt;
  } else if (input.kind === "revoke") {
    if (s.consumed || !s.actorState?.approved) throw new Error("No unused personal consent approval to revoke.");
    kind = "community:revoke";
  } else if (input.kind === "process") {
    if (!s.funded || s.row.status !== 1 || s.row.community!.sealed || s.timestamp < s.row.applicationDeadline) throw new Error("Applicant exclusions require funded closed intake and an unsealed electorate.");
    if (!/^[1-9]\d?$/.test(input.batch ?? "") || BigInt(input.batch!) > 64n) throw new Error("Process a bounded batch of 1-64 application slots.");
    normalized.batch = input.batch; kind = "community:process"; target = policy; args = [BigInt(input.batch!)];
    Object.assign(state, { processed: s.row.community!.processed, applications: s.row.applications, excluded: s.excluded });
  } else if (input.kind === "apply" || input.kind === "withdraw") {
    if (!s.funded || s.row.status !== 1 || s.timestamp >= s.row.applicationDeadline) throw new Error("Community application intake is closed or not funded.");
    target = s.row.request;
    const mine = s.actorState!;
    if (input.kind === "apply") {
      if (mine.applicationId !== 0n) throw new Error("This wallet already used its one application slot, even if withdrawn.");
      const readHelper = (functionName: string) => client.readContract({ address: deployment.registry, abi: artifacts.contracts.SponsoredRevenueRequestRegistry as Abi, functionName, blockNumber: s.block });
      const [escrowHelper, juryHelper] = await Promise.all([readHelper("escrowDeployer"), readHelper("juryDeployer")]);
      const terms = await client.readContract({ address: s.row.request, abi: requestAbi, functionName: "getTerms", blockNumber: s.block });
      const receiver = address(Array.isArray(terms) ? terms[1] : (terms as Record<string, unknown>).feeReceiver);
      if ([policy, deployment.communityRegistry!, deployment.registry, deployment.token, s.row.request, receiver, address(escrowHelper), address(juryHelper)].map((value) => getAddress(value)).includes(account)) throw new Error("Protocol contracts cannot submit executor applications.");
      const application = input.document !== undefined
        ? restoreApplication(input.document, s.row.request, s.row.briefHash, s.row.budget)
        : input.application ? applicationDocument(input.application, s.row.request, s.row.briefHash, s.row.budget) : null;
      if (!application) throw new Error("Provide a readable approach, agreement and ordered milestones.");
      normalized.document = application.document;
      kind = "community:apply"; amount = application.price;
      args = [application.proposalHash, application.agreementHash, application.milestones];
      state.applicationId = "0";
    } else {
      if (mine.applicationId === 0n || !mine.application || mine.application.withdrawn) throw new Error("No active personal application to withdraw during intake.");
      kind = "community:withdraw"; args = [mine.applicationId]; amount = mine.application.price;
      state.applicationId = mine.applicationId; state.application = mine.application;
    }
  } else if (input.kind === "funding" || input.kind === "revokeAllowance") {
    if (account !== s.row.organizer) throw new Error("Only the original human sponsor can change its allowance or fund this policy.");
    target = deployment.token;
    if (input.kind === "revokeAllowance") {
      if (s.allowance === 0n) throw new Error("No policy allowance to revoke.");
      kind = "community:reset"; args = [policy, 0n]; state.allowance = s.allowance;
    } else {
      if (s.funded || s.consumed || s.row.status !== 0 || s.timestamp >= s.expiresAt || s.timestamp >= s.row.applicationDeadline || s.status !== 0n || s.adminThreshold !== s.required) throw new Error("This exact Community consent cannot fund an unfunded request now.");
      if (s.balance < s.row.budget) throw new Error("Sponsor ERC-20 USDC balance cannot cover the budget.");
      const approval = await witness(client, s, input.approvers ?? "");
      normalized.approvers = approval.approvers.join("\n");
      Object.assign(state, { allowance: s.allowance, balance: s.balance, expiresAt: s.expiresAt, approvingAdmins: approval.approvers, roleNonces: approval.nonces });
      if (s.allowance !== 0n && s.allowance !== s.row.budget) {
        kind = "community:reset"; args = [policy, 0n];
      } else if (s.allowance === 0n) {
        kind = "community:allow"; amount = s.row.budget; args = [policy, amount];
      } else {
        kind = "community:fund"; target = policy; amount = s.row.budget; args = [approval.approvers];
      }
    }
  } else throw new Error("Unknown Community setup action.");
  const intent: CommunityIntent = { chainId: v4WriteChain(deployment), registry: deployment.communityRegistry!, id: id.toString(), policy, request: s.row.request, account, target, kind, data: encodeFunctionData({ abi: abiFor(kind), functionName: methods[kind], args }), document: json({ schema: "bert.v4.community-setup/1", input: normalized, state }) };
  await client.simulateContract({ ...communityCall(intent), blockNumber: s.block });
  const header = await client.getBlock({ blockNumber: s.block });
  if (header.hash !== s.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Community preflight block or network changed.");
  return { intent, block: s.block, amount };
}

export async function recheckCommunitySetup(client: ActionClient, deployment: V4Deployment, plan: CommunityPlan, pins: CommunityPins) {
  const original = parseCommunityIntent(plan.intent, deployment), value = JSON.parse(original.document);
  const latest = await prepareCommunitySetup(client, deployment, v4Id(original.id), original.account, pins, value.input);
  if (json(latest.intent) !== json(original)) throw new Error("Consent, role nonce, allowance, applicant cursor or terms changed after preview. Prepare again.");
}

export async function recoverCommunitySetup(client: ActionClient, deployment: V4Deployment, raw: CommunityIntent, txHash: Hex, pins: CommunityPins) {
  const intent = parseCommunityIntent(raw, deployment), call = communityCall(intent);
  if (!/^0x[0-9a-f]{64}$/i.test(txHash)) throw new Error("Enter a complete transaction hash.");
  const receipt = await client.getTransactionReceipt({ hash: txHash });
  await authenticateCommunity(client, deployment, pins, receipt.blockNumber, true);
  const tx = await client.getTransaction({ hash: txHash });
  if (address(tx.from) !== intent.account || address(tx.to) !== intent.target || tx.input.toLowerCase() !== intent.data.toLowerCase() || tx.value !== 0n || receipt.transactionHash.toLowerCase() !== txHash.toLowerCase()) throw new Error("This transaction is not the saved Community intent.");
  const header = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (header.hash !== receipt.blockHash || header.number !== receipt.blockNumber) throw new Error("Community receipt block is no longer canonical.");
  const s = await readCommunitySetup(atBlock(client, receipt.blockNumber), deployment, v4Id(intent.id), intent.account);
  if (s.row.address !== intent.policy || s.row.request !== intent.request) throw new Error("Community receipt belongs to another policy or underlying child.");
  const expectedTarget = intent.kind === "community:accept" || intent.kind === "community:decline" ? s.row.escrow : intent.kind === "community:approve" || intent.kind === "community:revoke" ? s.consent : intent.kind === "community:allow" || intent.kind === "community:reset" ? getAddress(deployment.token) : intent.kind === "community:apply" || intent.kind === "community:withdraw" ? s.row.request : s.row.address;
  if (intent.target !== expectedTarget) throw new Error("Community action target differs from its canonical child.");
  if (receipt.status === "reverted") return { status: "reverted" as const };
  if (receipt.status !== "success") throw new Error("Community transaction outcome is unknown.");
  const value = JSON.parse(intent.document), state = value.state;
  if (value.schema !== "bert.v4.community-setup/1" || state?.policyHash !== s.policyHash || state?.consentHash !== s.consentHash || state?.snapshotBlock !== s.row.community!.snapshotBlock.toString()) throw new Error("Saved Community terms or cutoff differ.");
  const one = (target: Address, abi: Abi, name: string) => {
    const matches = matchingEvents(receipt.logs, target, abi, name);
    if (matches.length !== 1) throw new Error(`Exact ${name} event was not confirmed.`);
    return matches[0];
  };
  const transfer = (from: Address, to: Address, amount: bigint) => {
    const matches = matchingEvents(receipt.logs, deployment.token, actionTokenAbi, "Transfer").filter((e) => address(e.from) === from && address(e.to) === to && e.value === amount);
    if (matches.length !== 1) throw new Error("Actual Community budget transfer was not confirmed.");
  };
  if (intent.kind === "community:vote") {
    const candidate = BigInt(state.candidate);
    const reason = value.input?.reason;
    const reasonHash = keccak256(stringToHex(json({ schema: "bert.v4.community-selection-reason/1", policy: s.row.address, request: s.row.request, candidate, reason })));
    if (candidate > 0n) await verifyCandidate(client, s.row.request, candidate, value.input.document, s.row.briefHash, s.row.budget, receipt.blockNumber);
    const e = one(intent.policy, policyAbi, "CommunitySelectionVote");
    const ballot = uint(await client.readContract({ address: intent.policy, abi: policyAbi, functionName: "selectionBallots", args: [intent.account], blockNumber: receipt.blockNumber }));
    if (!s.row.community!.sealed || !s.actorState?.provisionalEligible || call.args[0] !== candidate || call.args[1] !== reasonHash || reasonHash !== state.reasonHash || e.applicationId !== candidate || e.reasonHash !== reasonHash || address(e.voter) !== intent.account || ballot !== candidate + 1n) throw new Error("Exact irrevocable Community selection ballot was not confirmed.");
  } else if (intent.kind === "community:executeSelection" || intent.kind === "community:accept" || intent.kind === "community:decline") {
    const kind = intent.kind === "community:executeSelection" ? "executeSelection" : intent.kind === "community:accept" ? "accept" : "decline";
    const document = JSON.parse(state.contestDocument);
    if (document.candidate !== state.candidate || document.applicationDocument !== value.input.document || document.kind !== kind || json(document.configuration) !== json(state.configuration)) throw new Error("Saved selected agreement or configuration differs.");
    if (kind === "executeSelection") {
      const candidate = BigInt(state.candidate), votes = BigInt(state.votes);
      if (call.args[0] !== candidate || votes < s.row.community!.threshold || s.row.community!.threshold < 3n) throw new Error("Saved Community quorum is invalid.");
      const decisionHash = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }], [s.policyHash, candidate, votes, hash(state.digest)]));
      const e = one(intent.policy, policyAbi, "CommunitySelectionExecuted"), child = one(intent.request, requestAbi, "SelectionDecided");
      if (e.applicationId !== candidate || e.decisionHash !== decisionHash || child.applicationId !== candidate || child.reasonHash !== decisionHash) throw new Error("Community execution does not match the reviewed quorum decision.");
      if (candidate > 0n) {
        const application = restoreApplication(value.input.document, s.row.request, s.row.briefHash, s.row.budget);
        if (!s.delivery || keccak256(encodeAbiParameters(scheduleParameters, [s.delivery.milestones])) !== application.scheduleHash) throw new Error("Awarded escrow does not preserve the complete selected milestone schedule.");
      }
    }
    const childIntent: ActionIntent = { chainId: intent.chainId, registry: deployment.registry, requestId: intent.id, request: intent.request, account: intent.account, kind, data: intent.data, document: state.contestDocument, ...(kind !== "executeSelection" ? { escrow: intent.target } : {}) };
    await recoverContest(client, deployment, childIntent, receipt);
  } else if (intent.kind === "community:approve" || intent.kind === "community:revoke") {
    const approved = intent.kind === "community:approve";
    const e = one(s.consent, consentAbi, approved ? "CommunityConsentApproved" : "CommunityConsentRevoked");
    if (address(e.admin) !== intent.account || s.actorState?.approved !== approved || (approved && s.actorState.approvalNonce.toString() !== state.roleNonce)) throw new Error("Personal consent or captured role nonce differs.");
  } else if (intent.kind === "community:allow" || intent.kind === "community:reset") {
    const e = one(deployment.token, actionTokenAbi, "Approval"), amount = intent.kind === "community:allow" ? s.row.budget : 0n;
    if (intent.account !== s.row.organizer || call.args[0] !== intent.policy || call.args[1] !== amount || address(e.owner) !== intent.account || address(e.spender) !== intent.policy || e.value !== amount || s.allowance !== amount) throw new Error("Exact sponsor allowance for this policy was not confirmed.");
  } else if (intent.kind === "community:fund") {
    const used = one(s.consent, consentAbi, "CommunityConsentUsed");
    const funded = one(intent.request, requestAbi, "RequestFunded");
    if (intent.account !== s.row.organizer || !s.funded || !s.consumed || used.consentHash !== s.consentHash || json(used.currentApprovers) !== json(call.args[0]) || json(call.args[0]) !== json(state.approvingAdmins) || address(funded.organizer) !== intent.policy || funded.budget !== s.row.budget) throw new Error("Consent consumption or original sponsor funding was not confirmed.");
    transfer(s.row.organizer, intent.policy, s.row.budget); transfer(intent.policy, intent.request, s.row.budget);
  } else if (intent.kind === "community:apply") {
    const application = restoreApplication(value.input?.document, s.row.request, s.row.briefHash, s.row.budget);
    const expected = encodeFunctionData({ abi: requestAbi, functionName: "submitApplication", args: [application.proposalHash, application.agreementHash, application.milestones] });
    const e = one(s.row.request, requestAbi, "ApplicationSubmitted"), mine = s.actorState!;
    if (expected !== intent.data || mine.applicationId === 0n || !mine.application || mine.application.withdrawn || e.applicationId !== mine.applicationId || address(e.executor) !== intent.account || e.proposalHash !== application.proposalHash || e.agreementHash !== application.agreementHash || e.scheduleHash !== application.scheduleHash || e.price !== application.price) throw new Error("The exact Community application and ordered schedule were not confirmed.");
    const record = mine.application;
    if (record.executor !== intent.account || record.proposalHash !== application.proposalHash || record.agreementHash !== application.agreementHash || record.scheduleHash !== application.scheduleHash || record.price !== application.price) throw new Error("Recorded Community application differs from the submitted agreement.");
    const schedule = await client.readContract({ address: s.row.request, abi: requestAbi, functionName: "getApplicationMilestones", args: [mine.applicationId], blockNumber: receipt.blockNumber });
    const encoded = encodeFunctionData({ abi: requestAbi, functionName: "submitApplication", args: [application.proposalHash, application.agreementHash, schedule] });
    if (encoded !== expected) throw new Error("Recorded Community milestone order differs from the submitted schedule.");
  } else if (intent.kind === "community:withdraw") {
    const mine = s.actorState!, e = one(s.row.request, requestAbi, "ApplicationWithdrawn");
    const original = state.application;
    if (!mine.application || !mine.application.withdrawn || mine.applicationId.toString() !== state.applicationId || call.args[0] !== mine.applicationId || e.applicationId !== mine.applicationId || !original || original.executor !== intent.account || original.withdrawn !== false) throw new Error("Personal Community withdrawal was not confirmed.");
    if (json({ ...mine.application, withdrawn: false }) !== json(original)) throw new Error("Withdrawn Community application differs from the saved original.");
  } else {
    const processed = BigInt(state.processed), count = BigInt(state.applications), end = processed + uint(call.args[0]);
    const expected = end > count ? count : end;
    const e = one(intent.policy, policyAbi, "ElectorateProgress");
    if (e.processedApplications !== expected || s.row.community!.processed !== expected || e.excludedPopulation !== s.excluded) throw new Error("The exact next applicant batch was not confirmed.");
    if (expected === count) {
      const sealed = one(intent.policy, policyAbi, "ElectorateSealed");
      if (!s.row.community!.sealed || sealed.eligiblePopulation !== s.row.community!.population || sealed.threshold !== s.row.community!.threshold) throw new Error("Complete historical electorate sealing was not confirmed.");
    }
  }
  const finalHeader = await client.getBlock({ blockNumber: receipt.blockNumber });
  if (finalHeader.hash !== receipt.blockHash || await client.getChainId() !== intent.chainId) throw new Error("Community confirmation changed blocks or networks.");
  return { status: "confirmed" as const, kind: intent.kind, applicationId: intent.kind === "community:apply" || intent.kind === "community:withdraw" ? s.actorState?.applicationId : undefined };
}

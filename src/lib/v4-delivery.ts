import { decodeFunctionData, encodeAbiParameters, encodeFunctionData, getAddress, keccak256, stringToHex, zeroAddress, type Abi, type Address, type Hex } from "viem";
import artifacts from "../abi/v4/contracts.json";
import { v4Id, type V4Deployment } from "./v4-config";
import { readV4Detail, type V4ReadClient } from "./v4-read";
import { authenticate, matchingEvents, actionTokenAbi, type ActionClient, type ActionCall } from "./v4-actions";
import { authenticateCommunity, readCommunitySetup, type CommunityPins } from "./v4-community";
import { v4IntentChain, v4WriteChain, type V4WriteChain } from "./v4-release";

const requestAbi = artifacts.contracts.SponsoredRequest as Abi;
const escrowAbi = artifacts.contracts.SponsoredMilestoneEscrow as Abi;
const juryAbi = artifacts.contracts.SponsoredJuryPolicy as Abi;
const routerAbi = artifacts.contracts.SponsoredFeeRouter as Abi;
const communityAbi = artifacts.contracts.SponsoredCommunityRequest as Abi;
export const deliveryLabels = {
  "delivery:proof": "Submit milestone proof", "delivery:start": "Start next milestone",
  "delivery:decide": "Confirm Organizer review", "delivery:vote": "Cast milestone Jury vote",
  "delivery:execute": "Execute milestone Jury decision", "delivery:expire": "Settle expired delivery",
  "delivery:withdraw": "Withdraw executor credit", "delivery:expireRequest": "Close expired contest",
  "delivery:collectRefund": "Collect delivery refund", "delivery:withdrawRefund": "Withdraw organizer refund",
  "delivery:collectFee": "Collect earned V4 fee", "delivery:forwardFee": "Forward recorded revenue",
} as const;
export const communityDeliveryLabels = { ...deliveryLabels, "delivery:vote": "Cast milestone Member vote", "delivery:execute": "Execute milestone Member decision" } as const;
export type DeliveryKind = keyof typeof deliveryLabels;
export function isDeliveryKind(value: unknown): value is DeliveryKind { return typeof value === "string" && Object.hasOwn(deliveryLabels, value); }
export type DeliveryInput = { kind: DeliveryKind; evidence?: string; decision?: "approve" | "reject"; reason?: string; proofDocument?: string; revenueRequestId?: string };
export type DeliveryDirectory = "direct" | "community";
export type DeliveryIntent = { chainId: V4WriteChain; registry: Address; requestId: string; request: Address; account: Address; kind: DeliveryKind; target: Address; data: Hex; document: string; directory?: "community"; policy?: Address };
export type DeliveryPlan = { intent: DeliveryIntent; block: bigint; budget: bigint; amount: bigint };
type DeliveryJury = { threshold: bigint; approvals: bigint; rejections: bigint; executed: boolean; ballot: bigint; eligible: boolean; digest?: Hex };
type LiveDelivery = {
  escrow: Address; milestone: bigint; reviewId: bigint; proofHash: Hex; correctionUsed: boolean;
  configurationHash: Hex; authority: Address; deliveryDeadline: bigint; reviewDueAt: bigint;
  reviewDeadline: bigint; startDeadline: bigint; acceptBy: bigint; executorCredit: bigint;
  sponsorCredit: bigint; feeCredit: bigint; collected: bigint; jury: DeliveryJury | null;
};

function address(value: unknown): Address {
  if (typeof value !== "string") throw new Error("Missing delivery address.");
  const parsed = getAddress(value);
  if (parsed === zeroAddress) throw new Error("Zero delivery address.");
  return parsed;
}
function uint(value: unknown): bigint {
  if (typeof value === "number" && Number.isSafeInteger(value)) value = BigInt(value);
  if (typeof value !== "bigint" || value < 0n || value >= 2n ** 256n) throw new Error("Invalid delivery integer response.");
  return value;
}
function hash(value: unknown): Hex {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) throw new Error("Invalid delivery commitment.");
  return value as Hex;
}
function bool(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("Invalid delivery flag response.");
  return value;
}
function field(value: unknown, index: number, name: string) {
  if (Array.isArray(value)) return value[index];
  if (value && typeof value === "object" && name in value) return (value as Record<string, unknown>)[name];
  throw new Error(`Missing delivery field ${name}.`);
}
function text(value: unknown, min: number, max: number) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) throw new Error(`Use ${min}-${max} characters of readable evidence or reasoning.`);
  return value.trim();
}
const commit = (value: string) => keccak256(stringToHex(value));

/** Fixed-payee balances and live review identity, all pinned to the same canonical block. */
export async function readDelivery(client: V4ReadClient, deployment: V4Deployment, id: bigint, actor?: Address, directory: DeliveryDirectory = "direct") {
  const communitySetup = directory === "community" ? await readCommunitySetup(client, deployment, id, actor) : null;
  const detail = communitySetup ?? await readV4Detail(client, deployment, "direct", id);
  const at = { blockNumber: detail.block };
  const read = (target: Address, abi: Abi, functionName: string, args?: readonly unknown[]) => client.readContract({ address: target, abi, functionName, args, ...at });
  const router = address(await read(deployment.registry, artifacts.contracts.SponsoredRevenueRequestRegistry as Abi, "feeRouter"));
  const reserved = uint(await read(detail.row.request, requestAbi, "reservedBudget"));
  const refundRecorded = uint(await read(detail.row.request, requestAbi, "deliveryRefundRecorded"));
  const totalCollected = uint(await read(router, routerAbi, "totalCollected")), totalForwarded = uint(await read(router, routerAbi, "totalForwarded"));
  const pendingRevenue = uint(await read(router, routerAbi, "pendingRevenue"));
  if (totalCollected < totalForwarded || pendingRevenue !== totalCollected - totalForwarded) throw new Error("Recorded router revenue is inconsistent.");
  const refundEntitlement = communitySetup ? uint(await read(detail.row.address, communityAbi, "organizerRefundEntitlement")) : 0n;
  const refunded = communitySetup ? uint(await read(detail.row.address, communityAbi, "refundedToOrganizer")) : 0n;
  if (refunded > refundEntitlement || refundEntitlement > detail.row.budget) throw new Error("Community refund entitlement is inconsistent.");
  const humanRefund = communitySetup ? refundEntitlement - refunded : detail.row.refundCredit;
  let live: LiveDelivery | null = null;
  if (detail.delivery) {
    const escrow = detail.delivery.address;
    const names = ["currentMilestone", "reviewId", "proofHash", "correctionUsed", "deliveryDeadline", "reviewDueAt", "reviewDeadline", "nextMilestoneStartDeadline", "acceptBy", "configurationHash", "decisionAuthority", "agreementHash"];
    const values = await Promise.all(names.map((fn) => read(escrow, escrowAbi, fn)));
    const milestone = uint(values[0]), reviewId = uint(values[1]);
    const proofHash = hash(values[2]), correctionUsed = bool(values[3]), configurationHash = hash(values[9]);
    const authority = address(values[10]);
    if (milestone >= BigInt(detail.delivery.milestones.length)) throw new Error("Unknown current milestone.");
    const application = await read(detail.row.request, requestAbi, "getApplication", [detail.row.selectedApplication]);
    const scheduleHash = keccak256(encodeAbiParameters([{ type: "tuple[]", components: [{ name: "requirementsHash", type: "bytes32" }, { name: "grossAmount", type: "uint256" }, { name: "deliveryWindow", type: "uint256" }] }], [detail.delivery.milestones]));
    if (hash(values[11]) !== field(application, 2, "agreementHash") || scheduleHash !== field(application, 3, "scheduleHash")) throw new Error("Delivery agreement or schedule differs from the selected application.");
    const [executorCredit, sponsorCredit, feeCredit, collected] = await Promise.all([
      read(escrow, escrowAbi, "credits", [detail.delivery.executor]), read(escrow, escrowAbi, "credits", [detail.row.request]),
      read(escrow, escrowAbi, "credits", [router]), read(router, routerAbi, "collectedFromEscrow", [escrow]),
    ]);
    if (uint(collected) > detail.delivery.earnedFee) throw new Error("Collected fee exceeds earned fee.");
    let jury: DeliveryJury | null = null;
    if (detail.row.mode === "Jury") {
      if (address(await read(authority, juryAbi, "escrow")) !== escrow) throw new Error("Jury policy points to another escrow.");
      const count = uint(await read(authority, juryAbi, "jurorCount"));
      const threshold = uint(await read(authority, juryAbi, "threshold"));
      if (count < 3n || count > 16n || threshold !== count / 2n + 1n || threshold !== uint(await read(detail.row.request, requestAbi, "threshold")) || count !== uint(await read(detail.row.request, requestAbi, "jurorCount"))) throw new Error("Invalid fixed Jury threshold or roster.");
      const roster: Address[] = [];
      for (let i = 0n; i < count; i++) {
        const juror = address(await read(authority, juryAbi, "jurorAt", [i]));
        if (roster.includes(juror) || address(await read(detail.row.request, requestAbi, "jurorAt", [i])) !== juror) throw new Error("Jury roster differs from the original request.");
        roster.push(juror);
      }
      const expected = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "address" }, { type: "bytes32" }, { type: "address[]" }, { type: "uint256" }], [BigInt(deployment.chainId), authority, escrow, configurationHash, roster, threshold]));
      if (expected !== hash(await read(authority, juryAbi, "policyHash"))) throw new Error("Jury policy commitment mismatch.");
      const tally = await read(authority, juryAbi, "tallies", [reviewId]);
      const approvals = uint(field(tally, 0, "approvals")), rejections = uint(field(tally, 1, "rejections"));
      if (approvals + rejections > count) throw new Error("Jury tally exceeds its fixed roster.");
      const ballot = actor ? uint(await read(authority, juryAbi, "ballots", [reviewId, actor])) : 0n;
      if (ballot > 2n) throw new Error("Unknown Jury ballot encoding.");
      jury = { threshold, approvals, rejections, executed: bool(field(tally, 3, "executed")), ballot, eligible: actor ? roster.includes(getAddress(actor)) : false };
    } else if (communitySetup) {
      const cohort = detail.row.community!;
      if (authority !== detail.row.address || !cohort.sealed || cohort.threshold < 3n) throw new Error("Community delivery authority or sealed electorate is invalid.");
      const tally = await read(authority, communityAbi, "tallies", [reviewId]);
      const approvals = uint(field(tally, 0, "approvals")), rejections = uint(field(tally, 1, "rejections"));
      const ballot = actor ? uint(await read(authority, communityAbi, "milestoneBallots", [reviewId, actor])) : 0n;
      if (approvals + rejections > cohort.population || ballot > 2n) throw new Error("Community proof tally exceeds the frozen electorate or has an unknown ballot.");
      jury = { threshold: cohort.threshold, approvals, rejections, ballot, eligible: communitySetup.actorState?.provisionalEligible ?? false, executed: bool(field(tally, 3, "executed")), digest: hash(field(tally, 2, "ballotDigest")) };
    }
    live = { escrow, milestone, reviewId, proofHash, correctionUsed, configurationHash, authority, deliveryDeadline: uint(values[4]), reviewDueAt: uint(values[5]), reviewDeadline: uint(values[6]), startDeadline: uint(values[7]), acceptBy: uint(values[8]), executorCredit: uint(executorCredit), sponsorCredit: uint(sponsorCredit), feeCredit: uint(feeCredit), collected: uint(collected), jury };
  }
  const header = await client.getBlock(at);
  if (header.hash !== detail.blockHash || header.number !== detail.block || await client.getChainId() !== deployment.chainId) throw new Error("Delivery snapshot changed blocks or networks.");
  return { ...detail, communitySetup, refundEntitlement, refunded, humanRefund, router, reserved, refundRecorded, totalCollected, totalForwarded, pendingRevenue, live };
}
export type DeliveryState = Awaited<ReturnType<typeof readDelivery>>;

function normalizedProof(raw: string): string {
  if (raw.length > 1000000) throw new Error("Proof document exceeds 1 MB.");
  let value = JSON.parse(raw);
  if (typeof value?.intent?.document === "string") value = JSON.parse(value.intent.document);
  return typeof value?.proof === "string" ? value.proof : JSON.stringify(value);
}
function checkedProof(raw: string, state: DeliveryState) {
  if (!state.live) throw new Error("No selected delivery.");
  const normalized = normalizedProof(raw), value = JSON.parse(normalized);
  const expected = JSON.stringify({ schema: "bert.v4.proof/1", request: state.row.request, escrow: state.live.escrow, milestone: state.live.milestone.toString(), reviewId: state.live.reviewId.toString(), evidence: text(value.evidence, 20, 50000) });
  if (expected !== normalized || commit(expected) !== state.live.proofHash) throw new Error("Readable proof does not match the live milestone, review ID and onchain evidence commitment.");
  return expected;
}
const methods = { "delivery:proof": "submitProof", "delivery:start": "startNextMilestone", "delivery:decide": "decide", "delivery:vote": "castVote", "delivery:execute": "executeDecision", "delivery:expire": "expire", "delivery:withdraw": "withdraw", "delivery:expireRequest": "expire", "delivery:collectRefund": "collectDeliveryRefund", "delivery:withdrawRefund": "withdrawRefund", "delivery:collectFee": "collect", "delivery:forwardFee": "forward" } as const;
function methodFor(kind: DeliveryKind, community = false) {
  if (community && kind === "delivery:vote") return "castMilestoneVote";
  if (community && kind === "delivery:execute") return "executeMilestoneDecision";
  if (community && kind === "delivery:withdrawRefund") return "withdrawOrganizerRefund";
  return methods[kind];
}
function abiFor(kind: DeliveryKind, community = false) {
  if (community && (kind === "delivery:vote" || kind === "delivery:execute" || kind === "delivery:withdrawRefund")) return communityAbi;
  if (kind === "delivery:vote" || kind === "delivery:execute") return juryAbi;
  if (kind === "delivery:collectFee" || kind === "delivery:forwardFee") return routerAbi;
  if (kind === "delivery:expireRequest" || kind === "delivery:collectRefund" || kind === "delivery:withdrawRefund") return requestAbi;
  return escrowAbi;
}
export function deliveryCall(intent: DeliveryIntent): ActionCall {
  const community = intent.directory === "community";
  const abi = abiFor(intent.kind, community), decoded = decodeFunctionData({ abi, data: intent.data });
  if (decoded.functionName !== methodFor(intent.kind, community)) throw new Error("Saved delivery method differs from its action.");
  return { address: intent.target, abi, functionName: decoded.functionName, args: decoded.args ?? [], account: intent.account, chainId: v4IntentChain(intent.chainId, intent.registry) };
}
export function parseDeliveryIntent(raw: unknown, deployment: V4Deployment): DeliveryIntent {
  if (!raw || typeof raw !== "object") throw new Error("Missing delivery intent.");
  const value = raw as Record<string, unknown>;
  const chainId = v4WriteChain(deployment, { recovery: true });
  if (value.chainId !== chainId || address(value.registry) !== getAddress(deployment.registry) || !isDeliveryKind(value.kind) || typeof value.requestId !== "string" || typeof value.data !== "string" || !/^0x([0-9a-f]{2})+$/i.test(value.data) || value.data.length > 4000 || typeof value.document !== "string" || value.document.length > 1000000) throw new Error("Saved delivery intent is not this reviewed deployment.");
  v4Id(value.requestId);
  const intent: DeliveryIntent = { chainId, registry: getAddress(deployment.registry), requestId: value.requestId, request: address(value.request), target: address(value.target), account: address(value.account), kind: value.kind, data: value.data as Hex, document: value.document };
  if (value.directory !== undefined) {
    if (value.directory !== "community" || !deployment.communityRegistry) throw new Error("Unknown delivery directory.");
    intent.directory = "community"; intent.policy = address(value.policy);
  } else if (value.policy !== undefined) throw new Error("A policy cannot be attached to a direct delivery journal.");
  deliveryCall(intent);
  return intent;
}

/** Plans one explicit action. Neither vote nor approval automatically sends a second transaction. */
export async function prepareDelivery(client: ActionClient, deployment: V4Deployment, id: bigint, actor: Address, pins: CommunityPins, input: DeliveryInput, directory: DeliveryDirectory = "direct"): Promise<DeliveryPlan> {
  v4WriteChain(deployment);
  if (!isDeliveryKind(input.kind)) throw new Error("Unknown delivery action.");
  const s = await readDelivery(client, deployment, id, actor, directory);
  if (s.communitySetup) await authenticateCommunity(client, deployment, pins, s.block);
  else await authenticate(client, deployment, pins, s.block);
  const account = address(actor), kind = input.kind, l = s.live, d = s.delivery;
  const state: Record<string, string | boolean> = { request: s.row.request };
  if (s.communitySetup) state.policyHash = s.communitySetup.policyHash;
  const normalized: DeliveryInput = { kind };
  let target = l?.escrow ?? s.row.request, args: readonly unknown[] = [], amount = 0n, proof = "";
  if (kind === "delivery:expireRequest") {
    const deadline = s.row.status === 0 ? s.row.applicationDeadline : s.row.selectionDeadline;
    if ((s.row.status !== 0 && s.row.status !== 1) || s.timestamp < deadline) throw new Error("The unfunded/intake contest deadline has not expired.");
    target = s.row.request; amount = s.reserved;
    Object.assign(state, { status: s.row.status.toString(), deadline: deadline.toString(), amount: amount.toString() });
  } else if (kind === "delivery:withdrawRefund") {
    if (s.humanRefund === 0n) throw new Error("No recorded organizer refund credit.");
    target = s.communitySetup ? s.row.address : s.row.request; amount = s.humanRefund;
    Object.assign(state, { payee: s.row.organizer, amount: amount.toString() });
    if (s.communitySetup) state.entitlement = s.refundEntitlement.toString();
  } else if (kind === "delivery:forwardFee") {
    if (s.pendingRevenue === 0n) throw new Error("No recorded revenue to forward; donations are not earned revenue.");
    target = s.router; amount = s.pendingRevenue; args = [amount];
    Object.assign(state, { payee: deployment.treasury, amount: amount.toString() });
  } else {
    if (!l || !d) throw new Error("No selected delivery escrow.");
    Object.assign(state, { escrow: l.escrow, configurationHash: l.configurationHash });
    if (kind === "delivery:withdraw") {
      if (l.executorCredit === 0n) throw new Error("No executor credit to withdraw.");
      args = [d.executor]; amount = l.executorCredit;
      Object.assign(state, { payee: d.executor, amount: amount.toString() });
    } else if (kind === "delivery:collectRefund") {
      const gross = d.milestones.reduce((sum, stage) => sum + stage.grossAmount, 0n);
      const total = gross - d.approvedGross;
      if (d.status !== "Terminated" || total <= s.refundRecorded) throw new Error("No new terminated delivery refund to recognize.");
      target = s.row.request; amount = total - s.refundRecorded;
      Object.assign(state, { amount: amount.toString(), refundTotal: total.toString(), previousRecorded: s.refundRecorded.toString() });
    } else if (kind === "delivery:collectFee") {
      if (d.earnedFee <= l.collected) throw new Error("No newly earned fee to collect.");
      const sourceId = s.communitySetup ? v4Id(input.revenueRequestId ?? "") : id;
      const source = await client.readContract({ address: deployment.registry, abi: artifacts.contracts.SponsoredRevenueRequestRegistry as Abi, functionName: "requests", args: [sourceId], blockNumber: s.block });
      if (address(source) !== s.row.request) throw new Error("Revenue request ID does not resolve this Community order's actual child.");
      if (s.communitySetup) normalized.revenueRequestId = sourceId.toString();
      target = s.router; amount = d.earnedFee - l.collected; args = [sourceId];
      state.sourceRequestId = sourceId.toString();
      Object.assign(state, { amount: amount.toString(), earned: d.earnedFee.toString(), previousCollected: l.collected.toString() });
    } else {
      Object.assign(state, { status: d.status, milestone: l.milestone.toString(), reviewId: l.reviewId.toString() });
      const stage = d.milestones[Number(l.milestone)];
      if (kind === "delivery:proof") {
        if (account !== d.executor || d.status !== "AwaitingProof" || s.timestamp >= l.deliveryDeadline) throw new Error("Only the executor can submit proof before the active delivery deadline.");
        normalized.evidence = text(input.evidence, 20, 50000);
        proof = JSON.stringify({ schema: "bert.v4.proof/1", request: s.row.request, escrow: l.escrow, milestone: l.milestone.toString(), reviewId: (l.reviewId + 1n).toString(), evidence: normalized.evidence });
        args = [commit(proof)]; state.deadline = l.deliveryDeadline.toString();
      } else if (kind === "delivery:start") {
        if (account !== d.executor || d.status !== "AwaitingNextMilestone" || s.timestamp >= l.startDeadline || l.executorCredit !== 0n) throw new Error("Executor must first withdraw prior credit and start the next stage before its deadline.");
        state.deadline = l.startDeadline.toString();
      } else if (kind === "delivery:expire") {
        const deadlines: Record<string, [bigint, number]> = { AwaitingAcceptance: [l.acceptBy, 1], AwaitingProof: [l.deliveryDeadline, 2], InReview: [l.reviewDeadline, 3], AwaitingNextMilestone: [l.startDeadline, 4] };
        const expiry = deadlines[d.status];
        if (!expiry || s.timestamp < expiry[0]) throw new Error("No active delivery deadline has expired.");
        Object.assign(state, { deadline: expiry[0].toString(), terminationReason: expiry[1].toString(), amount: d.remaining.toString() });
        amount = d.remaining;
      } else {
        if (d.status !== "InReview" || s.timestamp >= l.reviewDeadline) throw new Error("This proof is not in its live review window.");
        if (s.communitySetup && s.communitySetup.status !== 0n) throw new Error("Community must be Active for milestone decisions; expiry clocks are not paused.");
        proof = checkedProof(input.proofDocument ?? "", s); normalized.proofDocument = proof;
        Object.assign(state, { proofHash: l.proofHash, deadline: l.reviewDeadline.toString(), correctionUsed: l.correctionUsed, approvedGross: d.approvedGross.toString(), earnedFee: d.earnedFee.toString(), stageGross: stage.grossAmount.toString(), remaining: d.remaining.toString() });
        let decision: number;
        if (kind === "delivery:execute") {
          if (!l.jury || l.jury.executed || (l.jury.approvals < l.jury.threshold && l.jury.rejections < l.jury.threshold)) throw new Error("Live Jury full-roster quorum has not been reached.");
          decision = l.jury.approvals >= l.jury.threshold ? 0 : 1;
          target = l.authority; args = [l.milestone, l.reviewId];
          if (s.communitySetup) Object.assign(state, { approvals: l.jury.approvals.toString(), rejections: l.jury.rejections.toString(), digest: l.jury.digest });
        } else {
          if (input.decision !== "approve" && input.decision !== "reject") throw new Error("Choose approve or request correction/reject explicitly.");
          normalized.decision = input.decision; normalized.reason = text(input.reason, 10, 10000);
          decision = input.decision === "approve" ? 0 : 1;
          const reasonHash = commit(JSON.stringify({ schema: "bert.v4.review-reason/1", request: s.row.request, escrow: l.escrow, milestone: l.milestone.toString(), reviewId: l.reviewId.toString(), proofHash: l.proofHash, decision, reason: normalized.reason }));
          if (kind === "delivery:vote") {
            if (!l.jury?.eligible || l.jury.executed || l.jury.ballot !== 0n) throw new Error("Only a fixed Juror without a ballot can review this proof once.");
            target = l.authority;
          } else if (kind !== "delivery:decide" || s.row.mode !== "Organizer" || account !== s.row.organizer || l.authority !== account) throw new Error("Only the Organizer authority can decide directly.");
          args = [l.milestone, l.reviewId, decision, reasonHash];
        }
        state.decision = decision.toString();
        amount = stage.grossAmount;
      }
    }
  }
  const document = JSON.stringify({ schema: "bert.v4.delivery-intent/1", input: normalized, state, proof });
  const intent: DeliveryIntent = { chainId: v4WriteChain(deployment), registry: deployment.registry, requestId: id.toString(), request: s.row.request, account, kind, target, document, data: encodeFunctionData({ abi: abiFor(kind, Boolean(s.communitySetup)), functionName: methodFor(kind, Boolean(s.communitySetup)), args }), ...(s.communitySetup ? { directory: "community" as const, policy: s.row.address } : {}) };
  await client.simulateContract({ ...deliveryCall(intent), blockNumber: s.block });
  const header = await client.getBlock({ blockNumber: s.block });
  if (header.hash !== s.blockHash || await client.getChainId() !== deployment.chainId) throw new Error("Delivery preflight changed blocks or networks.");
  return { intent, block: s.block, budget: s.row.budget, amount };
}

export async function recheckDelivery(client: ActionClient, deployment: V4Deployment, plan: DeliveryPlan, pins: CommunityPins) {
  const intent = parseDeliveryIntent(plan.intent, deployment), value = JSON.parse(intent.document);
  const latest = await prepareDelivery(client, deployment, v4Id(intent.requestId), intent.account, pins, value.input, intent.directory);
  if (latest.intent.kind !== intent.kind || latest.intent.request !== intent.request || latest.intent.target !== intent.target || latest.intent.data !== intent.data || latest.intent.document !== intent.document) throw new Error("Milestone, proof, review, credit or deadline changed after preview. Prepare again.");
}

/** Proves the exact call and fixed-payee effects. Never resends, simulates or awards on timeout. */
export async function recoverDelivery(client: ActionClient, deployment: V4Deployment, raw: DeliveryIntent, transactionHash: Hex, pins: CommunityPins) {
  const intent = parseDeliveryIntent(raw, deployment), call = deliveryCall(intent);
  if (!/^0x[0-9a-f]{64}$/i.test(transactionHash)) throw new Error("Enter a complete transaction hash.");
  const receipt = await client.getTransactionReceipt({ hash: transactionHash });
  if (intent.directory === "community") await authenticateCommunity(client, deployment, pins, receipt.blockNumber, true);
  else await authenticate(client, deployment, pins, receipt.blockNumber, true);
  const transaction = await client.getTransaction({ hash: transactionHash });
  if (address(transaction.from) !== intent.account || address(transaction.to) !== intent.target || transaction.value !== 0n || transaction.input.toLowerCase() !== intent.data.toLowerCase() || receipt.transactionHash.toLowerCase() !== transactionHash.toLowerCase()) throw new Error("This transaction is not the saved delivery intent.");
  const at = { blockNumber: receipt.blockNumber };
  const read = (target: Address, abi: Abi, functionName: string, args?: readonly unknown[]) => client.readContract({ address: target, abi, functionName, args, ...at });
  const registryAbi = artifacts.contracts.SponsoredRevenueRequestRegistry as Abi;
  const historicalClient: V4ReadClient = { getChainId: () => client.getChainId(), getBlock: (args) => client.getBlock(args ?? at), getCode: (args) => client.getCode(args), readContract: (args) => client.readContract(args) };
  const communitySetup = intent.directory === "community" ? await readCommunitySetup(historicalClient, deployment, v4Id(intent.requestId), intent.account) : null;
  if ((communitySetup ? communitySetup.row.address !== intent.policy || communitySetup.row.request !== intent.request : address(await read(deployment.registry, registryAbi, "requests", [v4Id(intent.requestId)])) !== intent.request) || address(await read(intent.request, requestAbi, "registry")) !== getAddress(deployment.registry)) throw new Error("Delivery request differs from the original registry entry.");
  const router = address(await read(deployment.registry, registryAbi, "feeRouter"));
  const escrowValue = await read(intent.request, requestAbi, "deliveryEscrow");
  const escrow = typeof escrowValue === "string" && getAddress(escrowValue) !== zeroAddress ? address(escrowValue) : null;
  const authority = escrow ? address(await read(escrow, escrowAbi, "decisionAuthority")) : null;
  const kind = intent.kind;
  const expectedTarget = communitySetup && kind === "delivery:withdrawRefund" ? intent.policy : kind === "delivery:expireRequest" || kind === "delivery:collectRefund" || kind === "delivery:withdrawRefund" ? intent.request : kind === "delivery:collectFee" || kind === "delivery:forwardFee" ? router : kind === "delivery:vote" || kind === "delivery:execute" ? authority : escrow;
  if (intent.target !== expectedTarget) throw new Error("Saved action targets another delivery, Jury, router or request.");
  const header = await client.getBlock(at);
  if (header.number !== receipt.blockNumber || header.hash !== receipt.blockHash) throw new Error("Delivery receipt block is no longer canonical.");
  if (receipt.status === "reverted") return { status: "reverted" as const };
  if (receipt.status !== "success") throw new Error("Delivery outcome is unknown.");
  const value = JSON.parse(intent.document), state = value.state;
  if (value.schema !== "bert.v4.delivery-intent/1" || value.input?.kind !== kind || state?.request !== intent.request) throw new Error("Saved delivery document differs from this action.");
  if (communitySetup && (state.policyHash !== communitySetup.policyHash || (escrow && authority !== intent.policy))) throw new Error("Community delivery policy commitment or authority differs.");
  const events = (target: Address, abi: Abi, name: string) => matchingEvents(receipt.logs, target, abi, name);
  const one = (target: Address, abi: Abi, name: string) => {
    const matches = events(target, abi, name);
    if (matches.length !== 1) throw new Error(`Exact ${name} event was not confirmed.`);
    return matches[0];
  };
  const transfer = (from: Address, to: Address, amount: bigint) => {
    const matches = events(deployment.token, actionTokenAbi, "Transfer").filter((event) => address(event.from) === from && address(event.to) === to && event.value === amount);
    if (matches.length !== 1) throw new Error("Actual fixed-payee USDC transfer was not confirmed.");
  };
  const storedUint = (name: string) => {
    if (typeof state[name] !== "string" || !/^(0|[1-9]\d{0,77})$/.test(state[name])) throw new Error("Invalid saved delivery amount or identity.");
    return uint(BigInt(state[name]));
  };
  if (escrow && state.escrow) {
    if (address(state.escrow) !== escrow || await read(escrow, escrowAbi, "configurationHash") !== state.configurationHash || address(await read(escrow, escrowAbi, "sponsor")) !== intent.request || address(await read(escrow, escrowAbi, "usdc")) !== getAddress(deployment.token) || address(await read(escrow, escrowAbi, "feeReceiver")) !== router || uint(await read(escrow, escrowAbi, "feeBps")) !== 300n) throw new Error("Delivery provenance or fixed configuration differs.");
  }
  const stageEvent = (name: string) => {
    if (!escrow) throw new Error("No delivery escrow.");
    const event = one(escrow, escrowAbi, name);
    if (event.milestone !== storedUint("milestone")) throw new Error("Receipt belongs to another milestone.");
    return event;
  };
  if (kind === "delivery:decide" || kind === "delivery:vote" || kind === "delivery:execute") {
    const proof = JSON.parse(value.proof);
    const canonical = JSON.stringify({ schema: "bert.v4.proof/1", request: intent.request, escrow, milestone: state.milestone, reviewId: state.reviewId, evidence: text(proof.evidence, 20, 50000) });
    if (canonical !== value.proof || commit(canonical) !== state.proofHash || await read(escrow!, escrowAbi, "proofHash") !== state.proofHash) throw new Error("Reviewed proof text or onchain commitment differs.");
    if (kind !== "delivery:execute") {
      const decision = value.input.decision === "approve" ? 0 : value.input.decision === "reject" ? 1 : -1;
      const reasonHash = commit(JSON.stringify({ schema: "bert.v4.review-reason/1", request: intent.request, escrow, milestone: state.milestone, reviewId: state.reviewId, proofHash: state.proofHash, decision, reason: text(value.input.reason, 10, 10000) }));
      if (decision < 0 || BigInt(decision) !== storedUint("decision") || uint(call.args[0]) !== storedUint("milestone") || uint(call.args[1]) !== storedUint("reviewId") || uint(call.args[2]) !== storedUint("decision") || call.args[3] !== reasonHash) throw new Error("Readable review reason, decision or calldata differs.");
    } else if (uint(call.args[0]) !== storedUint("milestone") || uint(call.args[1]) !== storedUint("reviewId")) throw new Error("Jury execution targets another proof attempt.");
  }
  if (kind === "delivery:proof") {
    const proof = JSON.parse(value.proof);
    const expected = JSON.stringify({ schema: "bert.v4.proof/1", request: intent.request, escrow, milestone: state.milestone, reviewId: (storedUint("reviewId") + 1n).toString(), evidence: text(value.input.evidence, 20, 50000) });
    const event = stageEvent("ProofSubmitted");
    if (JSON.stringify(proof) !== expected || call.args[0] !== commit(expected) || event.proofHash !== commit(expected) || event.reviewId !== storedUint("reviewId") + 1n) throw new Error("Exact proof text, commitment and review ID were not confirmed.");
  } else if (kind === "delivery:start") {
    stageEvent("MilestoneStarted");
  } else if (kind === "delivery:vote") {
    const event = one(intent.target, communitySetup ? communityAbi : juryAbi, communitySetup ? "CommunityMilestoneVote" : "VoteCast");
    if ((!communitySetup && event.milestone !== storedUint("milestone")) || event.reviewId !== storedUint("reviewId") || address(communitySetup ? event.voter : event.juror) !== intent.account || uint(event.decision) !== storedUint("decision") || event.reasonHash !== call.args[3] || uint(await read(intent.target, communitySetup ? communityAbi : juryAbi, communitySetup ? "milestoneBallots" : "ballots", [storedUint("reviewId"), intent.account])) !== storedUint("decision") + 1n || (communitySetup && !communitySetup.actorState?.provisionalEligible)) throw new Error("Exact proof-attempt ballot was not confirmed.");
  } else if (kind === "delivery:decide" || kind === "delivery:execute") {
    const event = stageEvent("ReviewDecided");
    const decision = storedUint("decision"), reviewId = storedUint("reviewId");
    if (event.reviewId !== reviewId || uint(event.decision) !== decision || address(event.authority) !== authority) throw new Error("Exact live review decision was not confirmed.");
    if (kind === "delivery:decide" && (authority !== intent.account || event.reasonHash !== call.args[3])) throw new Error("Organizer review authority or reason differs.");
    if (kind === "delivery:execute") {
      const judgment = one(intent.target, communitySetup ? communityAbi : juryAbi, communitySetup ? "CommunityMilestoneExecuted" : "JudgmentExecuted");
      if ((!communitySetup && judgment.milestone !== storedUint("milestone")) || judgment.reviewId !== reviewId || uint(judgment.decision) !== decision || judgment.decisionHash !== event.reasonHash) throw new Error("Quorum execution does not match the escrow decision.");
      if (communitySetup) {
        const approvals = storedUint("approvals"), rejections = storedUint("rejections"), threshold = communitySetup.row.community!.threshold;
        const expected = keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }, { type: "uint8" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }], [communitySetup.policyHash, escrow!, storedUint("milestone"), reviewId, hash(state.proofHash), Number(decision), approvals, rejections, hash(state.digest)]));
        if (threshold < 3n || (decision === 0n ? approvals : rejections) < threshold || approvals + rejections > communitySetup.row.community!.population || expected !== judgment.decisionHash) throw new Error("Community execution does not match the reviewed full-cohort proof quorum.");
      }
    }
    if (decision === 0n) {
      const approved = stageEvent("MilestoneApproved"), gross = storedUint("stageGross");
      const fee = (storedUint("approvedGross") + gross) * 300n / 10000n - storedUint("earnedFee");
      if (approved.reviewId !== reviewId || approved.gross !== gross || approved.executorCredit !== gross - fee || approved.feeCredit !== fee) throw new Error("Accepted gross, cumulative fee and executor credit were not confirmed.");
    } else {
      const rejected = stageEvent("ProofRejected");
      if (rejected.reviewId !== reviewId || rejected.terminal !== state.correctionUsed) throw new Error("Correction/terminal rejection differs from the reviewed attempt.");
      if (state.correctionUsed === true) {
        const terminated = one(escrow!, escrowAbi, "OrderTerminated");
        if (uint(terminated.reason) !== 5n || terminated.sponsorRefund !== storedUint("remaining")) throw new Error("Terminal rejection refund was not confirmed.");
      } else stageEvent("CorrectionOpened");
    }
  } else if (kind === "delivery:expire") {
    const event = one(escrow!, escrowAbi, "OrderTerminated");
    if (uint(event.reason) !== storedUint("terminationReason") || event.sponsorRefund !== storedUint("amount")) throw new Error("Exact expiry and unapproved refund were not confirmed.");
  } else if (kind === "delivery:withdraw") {
    const payee = address(await read(escrow!, escrowAbi, "executor")), event = one(escrow!, escrowAbi, "CreditWithdrawn"), amount = storedUint("amount");
    if (payee !== address(state.payee) || address(event.payee) !== payee || event.amount !== amount) throw new Error("Executor credit payee or amount differs.");
    transfer(escrow!, payee, amount);
  } else if (kind === "delivery:expireRequest") {
    const event = one(intent.request, requestAbi, "RequestClosed");
    if (event.refund !== storedUint("amount") || uint(await read(intent.request, requestAbi, "status")) !== 3n) throw new Error("Expired contest refund was not confirmed.");
  } else if (kind === "delivery:collectRefund") {
    const event = one(intent.request, requestAbi, "DeliveryRefundCollected");
    if (event.amount !== storedUint("amount") || uint(await read(intent.request, requestAbi, "deliveryRefundRecorded")) !== storedUint("refundTotal")) throw new Error("Recorded delivery refund differs.");
  } else if (kind === "delivery:withdrawRefund") {
    const payee = communitySetup ? communitySetup.row.organizer : address(await read(intent.request, requestAbi, "organizer")), amount = storedUint("amount"), event = one(communitySetup ? intent.policy! : intent.request, communitySetup ? communityAbi : requestAbi, communitySetup ? "OrganizerRefundWithdrawn" : "RefundWithdrawn");
    if (payee !== address(state.payee) || address(event.organizer) !== payee || event.amount !== amount) throw new Error("Organizer refund payee or amount differs.");
    if (communitySetup && uint(await read(intent.policy!, communityAbi, "refundedToOrganizer")) !== storedUint("entitlement")) throw new Error("Cumulative sponsor refund was not confirmed.");
    transfer(communitySetup ? intent.policy! : intent.request, payee, amount);
  } else if (kind === "delivery:collectFee") {
    const event = one(router, routerAbi, "SponsoredFeeCollected");
    const sourceId = communitySetup ? storedUint("sourceRequestId") : v4Id(intent.requestId);
    if (call.args[0] !== sourceId || address(await read(deployment.registry, registryAbi, "requests", [sourceId])) !== intent.request || event.requestId !== sourceId || address(event.request) !== intent.request || address(event.escrow) !== escrow || event.amount !== storedUint("amount") || uint(await read(router, routerAbi, "collectedFromEscrow", [escrow!])) !== storedUint("earned")) throw new Error("Canonical earned V4 fee was not confirmed.");
  } else {
    const event = one(router, routerAbi, "SponsoredRevenueForwarded"), amount = storedUint("amount");
    if (address(event.treasury) !== getAddress(deployment.treasury) || event.amount !== amount || address(state.payee) !== getAddress(deployment.treasury)) throw new Error("Revenue targets another Treasury or amount.");
    transfer(router, getAddress(deployment.treasury), amount);
  }
  const finalHeader = await client.getBlock(at);
  if (finalHeader.hash !== receipt.blockHash || await client.getChainId() !== intent.chainId) throw new Error("Delivery confirmation changed blocks or networks.");
  return { status: "confirmed" as const, kind, block: receipt.blockNumber };
}

import {
  Address,
  BigInt,
  Bytes,
  DataSourceContext,
  dataSource,
  ethereum,
  Value,
} from "@graphprotocol/graph-ts";
import {
  V4Application,
  V4ContractState,
  V4Event,
  V4Index,
} from "../generated/schema";
import {
  SponsoredRequest as RequestTemplate,
  SponsoredCommunityRequest as CommunityTemplate,
  SponsoredCommunityConsent as ConsentTemplate,
  SponsoredMilestoneEscrow as EscrowTemplate,
  SponsoredJuryPolicy as JuryTemplate,
} from "../generated/templates";
import { SponsoredCommunityRequest as CommunityBinding } from "../generated/templates/SponsoredCommunityRequest/SponsoredCommunityRequest";

const ZERO = BigInt.zero();
function chain(): BigInt {
  return dataSource.context().getBigInt("chainId");
}
function root(): Bytes {
  return dataSource.context().getBytes("root");
}
function identity(address: Address): string {
  return chain().toString() + ":" + address.toHexString();
}
function param(event: ethereum.Event, name: string): ethereum.Value {
  for (let i = 0; i < event.parameters.length; i++)
    if (event.parameters[i].name == name) return event.parameters[i].value;
  // ABI/handler drift is an indexing error, never a fabricated zero.
  assert(false, "Missing event parameter " + name);
  return ethereum.Value.fromUnsignedBigInt(ZERO);
}
function index(event: ethereum.Event): V4Index {
  const id = chain().toString() + ":" + root().toHexString();
  let row = V4Index.load(id);
  if (row == null) {
    row = new V4Index(id);
    row.chainId = chain();
    row.registry = root();
    row.firstObservedBlock = event.block.number;
    row.observedRequests = ZERO;
    row.observedCompleted = ZERO;
    row.observedApprovedGross = ZERO;
    row.observedExecutorWithdrawn = ZERO;
    row.observedFeesCollected = ZERO;
    row.observedFeesForwarded = ZERO;
    row.coverage = "OBSERVED_EVENTS_ONLY";
  }
  row.updatedAtBlock = event.block.number;
  return row;
}
export function stateFor(
  address: Address,
  kind: string,
  event: ethereum.Event,
): V4ContractState {
  let row = V4ContractState.load(identity(address));
  if (row == null) {
    row = new V4ContractState(identity(address));
    row.address = address;
    row.kind = kind;
    row.root = root();
    row.chainId = chain();
    row.discoveredAtBlock = event.block.number;
    row.complete = false;
  }
  row.updatedAtBlock = event.block.number;
  row.updatedAt = event.block.timestamp;
  return row;
}
function track(
  address: Address,
  kind: string,
  event: ethereum.Event,
): V4ContractState {
  let existing = V4ContractState.load(identity(address));
  if (existing != null) return existing;
  let row = stateFor(address, kind, event);
  row.save();
  let context = new DataSourceContext();
  context.setBigInt("chainId", chain());
  context.setBytes("root", root());
  if (kind == "SponsoredRequest")
    RequestTemplate.createWithContext(address, context);
  else if (kind == "SponsoredCommunityRequest")
    CommunityTemplate.createWithContext(address, context);
  else if (kind == "SponsoredCommunityConsent")
    ConsentTemplate.createWithContext(address, context);
  else if (kind == "SponsoredMilestoneEscrow")
    EscrowTemplate.createWithContext(address, context);
  else if (kind == "SponsoredJuryPolicy")
    JuryTemplate.createWithContext(address, context);
  return row;
}

/** Discover only descendants of configured registries; never attach to arbitrary event addresses. */
export function discover(
  event: ethereum.Event,
  kind: string,
  name: string,
): void {
  if (kind == "SponsoredRevenueRequestRegistry" && name == "RequestCreated") {
    const address = param(event, "request").toAddress();
    let request = track(address, "SponsoredRequest", event);
    request.directoryId = param(event, "requestId").toBigInt();
    request.organizer = param(event, "organizer").toAddress();
    request.requestHash = param(event, "requestHash").toBytes();
    request.save();
  } else if (
    kind == "SponsoredCommunityRequestRegistry" &&
    name == "CommunityRequestRegistered"
  ) {
    const address = param(event, "policy").toAddress();
    const policy = CommunityBinding.bind(address);
    let row = track(address, "SponsoredCommunityRequest", event);
    row.directoryId = param(event, "requestId").toBigInt();
    row.humanOrganizer = param(event, "organizer").toAddress();
    const request = policy.try_request();
    const consent = policy.try_consent();
    if (!request.reverted) {
      row.request = request.value;
      let child = track(request.value, "SponsoredRequest", event);
      child.communityPolicy = address;
      child.humanOrganizer = row.humanOrganizer;
      child.save();
    }
    if (!consent.reverted) {
      row.consent = consent.value;
      track(consent.value, "SponsoredCommunityConsent", event);
    }
    row.save();
  } else if (kind == "SponsoredRequest" && name == "RequestAwarded") {
    let escrow = track(
      param(event, "escrow").toAddress(),
      "SponsoredMilestoneEscrow",
      event,
    );
    escrow.request = event.address;
    escrow.save();
    const policy = param(event, "policy").toAddress();
    if (policy.notEqual(Address.zero())) {
      let jury = track(policy, "SponsoredJuryPolicy", event);
      jury.request = event.address;
      jury.save();
    }
  }
}

export function processEvent(
  event: ethereum.Event,
  kind: string,
  name: string,
  names: string[],
  types: string[],
  values: string[],
): void {
  const id =
    chain().toString() +
    ":" +
    event.transaction.hash.toHexString() +
    ":" +
    event.logIndex.toString();
  // Reorgs are handled by graph-node's block store; replayed log identity is never accumulated twice.
  if (V4Event.load(id) != null) return;
  let row = new V4Event(id);
  row.chainId = chain();
  row.root = root();
  row.contract = event.address;
  row.contractKind = kind;
  row.name = name;
  row.parameterNames = names;
  row.parameterTypes = types;
  row.parameterValues = values;
  row.transactionHash = event.transaction.hash;
  row.logIndex = event.logIndex;
  row.blockNumber = event.block.number;
  row.blockHash = event.block.hash;
  row.timestamp = event.block.timestamp;
  row.save();
  let stats = index(event);
  if (kind == "SponsoredRevenueRequestRegistry" && name == "RequestCreated")
    stats.observedRequests = stats.observedRequests.plus(BigInt.fromI32(1));
  if (kind == "SponsoredMilestoneEscrow" && name == "OrderCompleted")
    stats.observedCompleted = stats.observedCompleted.plus(BigInt.fromI32(1));
  if (kind == "SponsoredMilestoneEscrow" && name == "MilestoneApproved")
    stats.observedApprovedGross = stats.observedApprovedGross.plus(
      param(event, "gross").toBigInt(),
    );
  if (kind == "SponsoredFeeRouter" && name == "SponsoredFeeCollected")
    stats.observedFeesCollected = stats.observedFeesCollected.plus(
      param(event, "amount").toBigInt(),
    );
  if (kind == "SponsoredFeeRouter" && name == "SponsoredRevenueForwarded")
    stats.observedFeesForwarded = stats.observedFeesForwarded.plus(
      param(event, "amount").toBigInt(),
    );
  if (kind == "SponsoredMilestoneEscrow" && name == "CreditWithdrawn") {
    // Executor and fee receiver credits use the same event. Do not count fee withdrawal as executor pay.
    const escrow = V4ContractState.load(identity(event.address));
    if (escrow != null) {
      const executor = escrow.executor;
      if (executor) {
        if (executor.equals(param(event, "payee").toAddress()))
          stats.observedExecutorWithdrawn =
            stats.observedExecutorWithdrawn.plus(
              param(event, "amount").toBigInt(),
            );
      }
    }
  }
  stats.save();
  if (kind == "SponsoredRequest" && name == "ApplicationSubmitted") {
    const appId = param(event, "applicationId").toBigInt();
    let application = new V4Application(
      identity(event.address) + ":" + appId.toString(),
    );
    application.request = event.address;
    application.applicationId = appId;
    application.executor = param(event, "executor").toAddress();
    application.proposalHash = param(event, "proposalHash").toBytes();
    application.agreementHash = param(event, "agreementHash").toBytes();
    application.scheduleHash = param(event, "scheduleHash").toBytes();
    application.price = param(event, "price").toBigInt();
    application.withdrawn = false;
    application.blockNumber = event.block.number;
    application.save();
  } else if (kind == "SponsoredRequest" && name == "ApplicationWithdrawn") {
    let application = V4Application.load(
      identity(event.address) +
        ":" +
        param(event, "applicationId").toBigInt().toString(),
    );
    // A deliberately late start is partial history, not a made-up application.
    if (application != null) {
      application.withdrawn = true;
      application.save();
    }
  }
}

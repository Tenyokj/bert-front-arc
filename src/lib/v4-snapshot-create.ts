import { decodeFunctionData, encodeAbiParameters, encodeFunctionData, formatUnits, getAddress, keccak256, parseAbi, parseUnits, toHex, zeroAddress, type Abi, type Address, type Hex } from "viem";
import bundle from "../abi/v4/snapshot.json";
import { matchingEvents } from "./v4-actions";
import { authenticateCommunity, type CommunityPins } from "./v4-community";
import { creationRuntimePin, type CreateClient } from "./v4-create";
import { reviewedV4Release, v4IntentChain, v4WriteChain, type V4WriteChain } from "./v4-release";
import type { V4Deployment } from "./v4-config";

export const snapshotAbis = Object.fromEntries(Object.entries(bundle.contracts).map(([name, abi]) => [name, abi as Abi]));
const factoryAbi = snapshotAbis.CommunityFactory, originAbi = snapshotAbis.CommunitySnapshotHubDeployer;
const hubAbi = snapshotAbis.CommunityHub, treasuryAbi = snapshotAbis.CommunityTreasury;
const membershipAbi = snapshotAbis.CommunityMembershipSnapshotModule;
const reserveAbi = parseAbi(["function fundingPool() view returns (address)"]);
export type SnapshotPins = CommunityPins & { factory?: string; implementation?: string };
export const snapshotAmounts = ["entryStakeUSDC", "proposalBondUSDC", "voteMinStakeUSDC"] as const;
export const snapshotAmountLabels = { entryStakeUSDC: "Membership stake (USDC)", proposalBondUSDC: "Member proposal bond (USDC)", voteMinStakeUSDC: "Minimum voting stake (USDC)" };
export const snapshotNumbers = {
  membershipExitCooldown: ["Membership exit cooldown (seconds)", "86400"],
  validatorApprovalThreshold: ["Validator approvals required", "1"],
  adminApprovalThreshold: ["Admin approvals required", "1"],
  binaryRejectionFeeBps: ["Binary rejection fee (bps)", "300"],
  validatorRewardShareBps: ["Validator reward share (bps)", "1500"],
  validationWindow: ["Proposal validation window (seconds)", "86400"],
  binaryVotingDuration: ["Binary voting duration (seconds)", "172800"],
  roundVotingDuration: ["Round voting duration (seconds)", "172800"],
  validatorRewardEpoch: ["Validator reward epoch (seconds)", "604800"],
  validatorActiveThresholdBps: ["Validator activity threshold (bps)", "6000"],
  validatorProposalPointsThreshold: ["Validator proposal points required", "15"],
  milestoneReviewDuration: ["Community milestone review (seconds, 1-14 days)", "1209600"],
  milestoneProofDuration: ["Community milestone proof window (seconds)", "604800"],
} as const;
export type SnapshotForm = Record<"name" | "metadataURI" | "admins" | "validators" | "executionRecipient" | typeof snapshotAmounts[number] | keyof typeof snapshotNumbers, string>;
export const snapshotDefaults: SnapshotForm = { name: "", metadataURI: "", admins: "", validators: "", executionRecipient: "", entryStakeUSDC: "10", proposalBondUSDC: "50", voteMinStakeUSDC: "10", ...Object.fromEntries(Object.entries(snapshotNumbers).map(([key, [, value]]) => [key, value])) } as SnapshotForm;
type SnapshotConfig = Record<string, string | bigint | Address[]>;
export type SnapshotStep = "reserve" | "hub" | "activate";
export type SnapshotHistory = Partial<Record<SnapshotStep, Hex>>;
export type SnapshotIntent = { chainId: V4WriteChain; registry: Address; creator: Address; factory: Address; origin: Address; step: SnapshotStep; config: string; data: Hex; id: string; hub: Address };
export type SnapshotPlan = { intent: SnapshotIntent; block: bigint; treasury: Address; active: boolean; membership: Address };
type SnapshotCall = { address: Address; abi: Abi; functionName: string; args: readonly unknown[]; account: Address; chainId: V4WriteChain };
export type SnapshotClient = Omit<CreateClient, "simulateContract"> & {
  simulateContract(args: SnapshotCall & { blockNumber: bigint }): Promise<unknown>;
  getStorageAt(args: { address: Address; slot: Hex; blockNumber: bigint }): Promise<Hex | undefined>;
};
const configInput = factoryAbi.find((v) => v.type === "function" && v.name === "createCommunity");
if (!configInput || configInput.type !== "function") throw new Error("Compiled Community config missing.");
const configParameters = configInput.inputs;
const text = (value: unknown) => { if (typeof value !== "string") throw new Error("Missing setup text."); return value; };
const address = (value: unknown) => {
  const parsed = getAddress(text(value));
  if (parsed === zeroAddress) throw new Error("Setup address must not be zero.");
  return parsed;
};
const uint = (value: unknown) => {
  if (typeof value !== "bigint" || value < 0n) throw new Error("Invalid setup integer response.");
  return value;
};
function whole(value: string) {
  if (!/^(0|[1-9]\d{0,77})$/.test(value) || BigInt(value) >= 2n ** 256n) throw new Error("Use an exact unsigned whole number, not an exponent.");
  return BigInt(value);
}
const json = (value: unknown) => JSON.stringify(value, (_, v) => typeof v === "bigint" ? v.toString() : v);
export function snapshotConfigHash(config: SnapshotConfig) { return keccak256(encodeAbiParameters(configParameters, [config])); }

/** Validate Hub/module constructor conditions before paying for the Treasury reservation. */
function validate(config: SnapshotConfig) {
  if (text(config.name).trim().length < 3 || text(config.name).length > 120 || text(config.metadataURI).length > 2000) throw new Error("Use a 3-120 character Community name and bounded metadata URI.");
  address(config.usdc); address(config.globalBertReserve); address(config.executionRecipient);
  const admins = config.initialAdmins as Address[], validators = config.initialValidators as Address[];
  if (!Array.isArray(admins) || !Array.isArray(validators) || !admins.length || admins.length > 64 || !validators.length || validators.length > 50) throw new Error("Use 1-64 Admins and 1-50 Validators.");
  const roster = [...admins, ...validators].map(address);
  if (new Set(roster).size !== roster.length) throw new Error("Roles must be unique; an Admin cannot also be a Validator.");
  for (const key of [...snapshotAmounts, ...Object.keys(snapshotNumbers)]) {
    const n = uint(config[key]);
    if (key !== "binaryRejectionFeeBps" && key !== "validatorRewardShareBps" && n === 0n) throw new Error(`${key} must be positive.`);
  }
  if (uint(config.adminApprovalThreshold) > BigInt(admins.length) || uint(config.validatorApprovalThreshold) > BigInt(validators.length)) throw new Error("Approval threshold exceeds its complete role roster.");
  if (uint(config.voteMinStakeUSDC) > 10_000_000_000n || uint(config.binaryRejectionFeeBps) > 1000n || uint(config.validatorRewardShareBps) >= 10000n || uint(config.validatorActiveThresholdBps) > 10000n) throw new Error("Voting or reward settings exceed contract limits.");
  if (uint(config.milestoneReviewDuration) < 86400n || uint(config.milestoneReviewDuration) > 1209600n || uint(config.milestoneProofDuration) >= 2n ** 64n) throw new Error("Milestone review must be 1-14 days and proof window must fit uint64.");
}
export function snapshotConfiguration(form: SnapshotForm, creator: Address, token: Address, reserve: Address): string {
  const roles = (value: string) => value.trim().split(/[,\s]+/).filter(Boolean).map(address);
  const config: SnapshotConfig = { name: form.name.trim(), metadataURI: form.metadataURI.trim(), usdc: token, globalBertReserve: reserve,
    initialAdmins: form.admins.trim() ? roles(form.admins) : [creator], initialValidators: roles(form.validators), executionRecipient: form.executionRecipient.trim() ? address(form.executionRecipient) : creator };
  for (const key of snapshotAmounts) {
    if (!/^(0|[1-9]\d{0,71})(\.\d{1,6})?$/.test(form[key])) throw new Error("USDC stakes require exact decimals with at most six digits.");
    config[key] = parseUnits(form[key], 6);
  }
  for (const key of Object.keys(snapshotNumbers) as (keyof typeof snapshotNumbers)[]) config[key] = whole(form[key]);
  validate(config);
  return json(config);
}
export function decodeSnapshotConfiguration(raw: string): SnapshotConfig {
  if (typeof raw !== "string" || raw.length > 30000) throw new Error("Saved configuration is missing or oversized.");
  const config = JSON.parse(raw);
  const expectedKeys = configParameters[0].type === "tuple" && "components" in configParameters[0] ? configParameters[0].components.map((v) => v.name) : [];
  if (!config || Array.isArray(config) || Object.keys(config).length !== expectedKeys.length || expectedKeys.some((key) => !key || !Object.hasOwn(config, key))) throw new Error("Saved setup configuration fields differ from the compiled tuple.");
  for (const key of [...snapshotAmounts, ...Object.keys(snapshotNumbers)]) config[key] = whole(config[key]);
  for (const key of ["usdc", "globalBertReserve", "executionRecipient"]) config[key] = address(config[key]);
  for (const key of ["initialAdmins", "initialValidators"]) {
    if (!Array.isArray(config[key])) throw new Error("Saved role roster is missing.");
    config[key] = config[key].map(address);
  }
  validate(config);
  if (json(config) !== raw) throw new Error("Saved configuration is not the exact canonical original.");
  return config;
}

/** Restore every visible field from the same immutable bytes used by recovery. */
export function snapshotFormFromConfig(raw: string): SnapshotForm {
  const c = decodeSnapshotConfiguration(raw);
  const form = { ...snapshotDefaults, name: text(c.name), metadataURI: text(c.metadataURI), admins: (c.initialAdmins as Address[]).join(", "), validators: (c.initialValidators as Address[]).join(", "), executionRecipient: address(c.executionRecipient) };
  for (const key of snapshotAmounts) form[key] = formatUnits(uint(c[key]), 6);
  for (const key of Object.keys(snapshotNumbers) as (keyof typeof snapshotNumbers)[]) form[key] = uint(c[key]).toString();
  return form;
}

export async function snapshotInfrastructure(client: SnapshotClient, deployment: V4Deployment, pins: SnapshotPins, block: bigint, recovery = false) {
  const origin = await authenticateCommunity(client, deployment, pins, block, recovery);
  const read = (target: Address, abi: Abi, functionName: string, args?: readonly unknown[]) => client.readContract({ address: target, abi, functionName, args, blockNumber: block });
  const factory = address(await read(origin, originAbi, "factory"));
  if (deployment.chainId === 5042002) {
    if (factory !== getAddress(reviewedV4Release(false).components.FactoryProxy.address)) throw new Error("Origin belongs to another reviewed Factory.");
  } else {
    const code = await client.getCode({ address: factory, blockNumber: block });
    const slot = toHex(BigInt(keccak256(new TextEncoder().encode("eip1967.proxy.implementation"))) - 1n, { size: 32 });
    const word = await client.getStorageAt({ address: factory, slot, blockNumber: block });
    if (!word || !/^0x[0-9a-f]{64}$/i.test(word)) throw new Error("Factory implementation slot unavailable.");
    const implementation = address(`0x${word.slice(-40)}`);
    const impl = await client.getCode({ address: implementation, blockNumber: block });
    if (!code || !impl || keccak256(code) !== creationRuntimePin(pins.factory) || keccak256(impl) !== creationRuntimePin(pins.implementation)) throw new Error("Local Factory proxy/implementation runtime differs from reviewed pins.");
  }
  const reserve = address(await read(deployment.treasury, reserveAbi, "fundingPool"));
  const helper = address(await read(origin, originAbi, "snapshotDeployer"));
  if (address(await read(factory, factoryAbi, "membershipModuleDeployer")) !== helper) throw new Error("Factory no longer uses the origin snapshot helper.");
  return { origin, factory, reserve, read };
}
function encoded(step: SnapshotStep, config: SnapshotConfig, id: bigint, hub: Address) {
  return step === "reserve" ? encodeFunctionData({ abi: factoryAbi, functionName: "createCommunity", args: [config] })
    : step === "hub" ? encodeFunctionData({ abi: originAbi, functionName: "deployHub", args: [id, config] })
      : encodeFunctionData({ abi: factoryAbi, functionName: "activateCommunity", args: [id, hub] });
}
export function parseSnapshotIntent(raw: unknown, deployment: V4Deployment): SnapshotIntent {
  if (!raw || typeof raw !== "object") throw new Error("Missing snapshot setup intent.");
  const v = raw as SnapshotIntent;
  if (v.chainId !== v4WriteChain(deployment, { recovery: true }) || address(v.registry) !== getAddress(deployment.registry) || !["reserve", "hub", "activate"].includes(v.step)) throw new Error("Saved setup network, registry or step differs.");
  const config = decodeSnapshotConfiguration(v.config), id = whole(v.id);
  address(v.creator); address(v.factory); address(v.origin);
  const hub = v.step === "activate" ? address(v.hub) : zeroAddress;
  if ((v.step === "reserve" ? id !== 0n : id === 0n) || v.hub !== hub || getAddress(String(config.usdc)) !== getAddress(deployment.token) || encoded(v.step, config, id, hub) !== v.data) throw new Error("Saved setup calldata or financial configuration was changed.");
  return { ...v, creator: address(v.creator), factory: address(v.factory), origin: address(v.origin), registry: address(v.registry), hub };
}
export function snapshotCall(intent: SnapshotIntent): SnapshotCall {
  const abi = intent.step === "hub" ? originAbi : factoryAbi;
  const decoded = decodeFunctionData({ abi, data: intent.data });
  const expected = { reserve: "createCommunity", hub: "deployHub", activate: "activateCommunity" }[intent.step];
  if (decoded.functionName !== expected) throw new Error("Setup method differs from the intended step.");
  return { address: intent.step === "hub" ? intent.origin : intent.factory, abi, functionName: expected, args: decoded.args ?? [], account: intent.creator, chainId: v4IntentChain(intent.chainId, intent.registry) };
}
async function stable(client: SnapshotClient, chainId: number, block: bigint, hash: Hex) {
  const header = await client.getBlock({ blockNumber: block });
  if (header.number !== block || header.hash !== hash || await client.getChainId() !== chainId) throw new Error("Setup confirmation changed blocks or networks.");
}

/** Prove exact calldata, unique origin events and original state. Never simulate or resend recovery. */
export async function recoverSnapshot(client: SnapshotClient, deployment: V4Deployment, pins: SnapshotPins, raw: SnapshotIntent, hash: Hex) {
  const intent = parseSnapshotIntent(raw, deployment), call = snapshotCall(intent);
  if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Enter a complete original setup transaction hash.");
  const receipt = await client.getTransactionReceipt({ hash });
  const infra = await snapshotInfrastructure(client, deployment, pins, receipt.blockNumber, true);
  if (intent.factory !== infra.factory || intent.origin !== infra.origin) throw new Error("Saved setup uses another Factory or origin.");
  const tx = await client.getTransaction({ hash });
  if (!tx.to || getAddress(tx.to) !== call.address || getAddress(tx.from) !== intent.creator || tx.input !== intent.data || tx.value !== 0n || receipt.transactionHash !== hash) throw new Error("Transaction is not the exact original setup intent.");
  await stable(client, intent.chainId, receipt.blockNumber, receipt.blockHash);
  if (receipt.status === "reverted") return { status: "reverted" as const };
  if (receipt.status !== "success") throw new Error("Setup result is not confirmed.");
  const eventName = { reserve: "CommunityTreasuryCreated", hub: "SnapshotHubDeployed", activate: "CommunityCreated" }[intent.step];
  const events = matchingEvents(receipt.logs, call.address, call.abi, eventName);
  if (events.length !== 1) throw new Error("No unique matching setup event.");
  const e = events[0], id = uint(e.communityId), config = decodeSnapshotConfiguration(intent.config);
  const record = await infra.read(infra.factory, factoryAbi, "getCommunity", [id]) as Record<string, unknown>;
  const treasury = address(record.treasury), configHash = snapshotConfigHash(config);
  if (address(e.creator) !== intent.creator || address(record.creator) !== intent.creator || (intent.step !== "reserve" && id !== whole(intent.id)) || await infra.read(infra.factory, factoryAbi, "configHashByCommunityId", [id]) !== configHash) throw new Error("Reservation creator, ID or exact configuration differs.");
  const hub = intent.step === "reserve" ? zeroAddress : address(e.hub);
  let membership: Address = zeroAddress;
  if (address(config.globalBertReserve) !== infra.reserve) throw new Error("Recovered setup reserve differs from the reviewed infrastructure.");
  if (intent.step === "reserve") {
    if (e.configHash !== configHash || address(e.treasury) !== treasury) throw new Error("Reserved Treasury or config differs from the event.");
  } else {
    if (intent.step === "activate" && (hub !== intent.hub || address(record.hub) !== hub || address(e.treasury) !== treasury)) throw new Error("Factory activation differs from the recorded Hub.");
    if (await infra.read(infra.origin, originAbi, "communityIdOf", [hub]) !== id || address(await infra.read(hub, hubAbi, "creator")) !== intent.creator || address(await infra.read(hub, hubAbi, "communityTreasury")) !== treasury || await infra.read(hub, hubAbi, "configHash") !== configHash) throw new Error("Hub identity/configuration is not the recorded origin deployment.");
    membership = address(await infra.read(hub, hubAbi, "membershipModule"));
    if (uint(await infra.read(membership, membershipAbi, "snapshotStartBlock")) > receipt.blockNumber) throw new Error("Membership history does not exist at this block.");
    if (intent.step === "hub" && (address(e.membership) !== membership || e.configurationHash !== configHash)) throw new Error("Origin did not record this exact membership/config.");
    if (intent.step === "activate" && (address(await infra.read(infra.origin, originAbi, "membershipOf", [hub])) !== membership || address(await infra.read(treasury, treasuryAbi, "communityHub")) !== hub || await infra.read(infra.factory, factoryAbi, "isActiveCommunityTreasury", [treasury]) !== true)) throw new Error("Factory/Treasury/origin activation is incomplete.");
  }
  await stable(client, intent.chainId, receipt.blockNumber, receipt.blockHash);
  return { status: "confirmed" as const, id, treasury, hub, membership };
}

export async function prepareSnapshot(client: SnapshotClient, deployment: V4Deployment, creator: Address, formOrConfig: SnapshotForm | string, history: SnapshotHistory, pins: SnapshotPins): Promise<SnapshotPlan> {
  const chainId = v4WriteChain(deployment);
  const header = await client.getBlock();
  if (header.number === null || !header.hash) throw new Error("Setup preview block unavailable.");
  const infra = await snapshotInfrastructure(client, deployment, pins, header.number);
  const config = typeof formOrConfig === "string" ? formOrConfig : snapshotConfiguration(formOrConfig, getAddress(creator), deployment.token, infra.reserve);
  const terms = decodeSnapshotConfiguration(config);
  if (getAddress(String(terms.usdc)) !== getAddress(deployment.token) || getAddress(String(terms.globalBertReserve)) !== infra.reserve) throw new Error("Setup asset or reserve differs from the reviewed infrastructure.");
  if ((!history.reserve && (history.hub || history.activate)) || (!history.hub && history.activate)) throw new Error("Setup history is incomplete; recover the earlier transaction first.");
  let id = 0n, active = false;
  let treasury: Address = zeroAddress, hub: Address = zeroAddress, membership: Address = zeroAddress;
  let step: SnapshotStep = "reserve";
  const make = (kind: SnapshotStep): SnapshotIntent => ({ chainId, registry: deployment.registry, creator: getAddress(creator), factory: infra.factory, origin: infra.origin, step: kind, config, id: id.toString(), hub: kind === "activate" ? hub : zeroAddress, data: encoded(kind, terms, id, hub) });
  for (const kind of ["reserve", "hub", "activate"] as const) {
    if (!history[kind]) break;
    const result = await recoverSnapshot(client, deployment, pins, make(kind), history[kind]);
    if (result.status !== "confirmed") throw new Error("Saved setup step reverted; resolve its journal before continuing.");
    id = result.id; treasury = result.treasury;
    if (kind !== "reserve") { hub = result.hub; membership = result.membership; }
    step = kind === "reserve" ? "hub" : "activate";
    active = kind === "activate";
  }
  if (id > 0n) {
    const record = await infra.read(infra.factory, factoryAbi, "getCommunity", [id]) as Record<string, unknown>;
    if (getAddress(text(record.hub)) !== zeroAddress) {
      if (hub === zeroAddress || address(record.hub) !== hub || address(await infra.read(infra.origin, originAbi, "membershipOf", [hub])) !== membership) throw new Error("Community activated outside this journal. Recover its original Hub/activation hashes; do not redeploy.");
      active = true;
    }
  }
  const intent = make(step);
  if (!active) await client.simulateContract({ ...snapshotCall(intent), blockNumber: header.number });
  await stable(client, chainId, header.number, header.hash);
  return { intent, block: header.number, treasury, active, membership };
}

export async function recheckSnapshot(client: SnapshotClient, deployment: V4Deployment, pins: SnapshotPins, plan: SnapshotPlan, history: SnapshotHistory) {
  const intent = parseSnapshotIntent(plan.intent, deployment);
  const latest = await prepareSnapshot(client, deployment, intent.creator, intent.config, history, pins);
  if (latest.active || json(latest.intent) !== json(intent)) throw new Error("Setup step or configuration changed after preview. Refresh before signing.");
}

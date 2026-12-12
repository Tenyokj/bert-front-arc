import { encodeFunctionData, getAddress, parseAbi, zeroAddress, type Abi, type Address, type Hex } from "viem";
import { actionTokenAbi, matchingEvents } from "./v4-actions";
import { snapshotAbis, snapshotInfrastructure, type SnapshotClient, type SnapshotPins } from "./v4-snapshot-create";
import { v4IntentChain, v4WriteChain, type V4WriteChain } from "./v4-release";
import type { V4Deployment } from "./v4-config";

const hubAbi = snapshotAbis.CommunityHub;
const membershipAbi = snapshotAbis.CommunityMembershipSnapshotModule;
const verifierAbi = parseAbi(["function isVerifiedHuman(address account) view returns (bool)"]);
export const membershipActions = {
  approve: "Approve exact entry stake", revoke: "Revoke entry allowance", join: "Join snapshot Community",
  requestExit: "Request membership exit", finalizeExit: "Return membership stake",
} as const;
export type MembershipAction = keyof typeof membershipActions;
export type MembershipIntent = {
  chainId: V4WriteChain; registry: Address; hub: Address; account: Address;
  token: Address; treasury: Address; kind: MembershipAction; amount: string; data: Hex;
};
type Member = { active: boolean; joinedAt: bigint; exitRequestedAt: bigint; membershipStake: bigint; proposalPoints: bigint };
export type MembershipState = {
  block: bigint; blockHash: Hex; factory: Address; origin: Address; hub: Address; account: Address;
  treasury: Address; membership: Address; id: bigint; name: string; member: Member;
  stake: bigint; cooldown: bigint; clock: bigint; status: number; governanceRole: boolean;
  verified: boolean; balance: bigint; allowance: bigint;
};
export type MembershipPlan = { intent: MembershipIntent; state: MembershipState };
const address = (raw: unknown): Address => {
  if (typeof raw !== "string") throw new Error("Missing membership address.");
  const value = getAddress(raw);
  if (value === zeroAddress) throw new Error("Zero membership address.");
  return value;
};
const uint = (raw: unknown): bigint => {
  if (typeof raw !== "bigint" || raw < 0n || raw >= 2n ** 256n) throw new Error("Invalid membership integer response.");
  return raw;
};
const bool = (raw: unknown): boolean => {
  if (typeof raw !== "boolean") throw new Error("Missing membership boolean response.");
  return raw;
};
function memberInfo(raw: unknown): Member {
  if (!raw || typeof raw !== "object") throw new Error("Membership state unavailable.");
  const value = raw as Member;
  return { active: bool(value.active), joinedAt: uint(value.joinedAt), exitRequestedAt: uint(value.exitRequestedAt), membershipStake: uint(value.membershipStake), proposalPoints: uint(value.proposalPoints) };
}
async function stable(client: SnapshotClient, deployment: V4Deployment, block: bigint, hash: Hex) {
  const header = await client.getBlock({ blockNumber: block });
  if (header.number !== block || header.hash !== hash || await client.getChainId() !== deployment.chainId) throw new Error("Membership block or network changed; refresh before signing.");
}

/** A URL is a candidate Hub, not authority to spend. Authenticate the active origin record first. */
export async function readSnapshotMembership(client: SnapshotClient, deployment: V4Deployment, pins: SnapshotPins, rawHub: string, rawActor: string, at?: bigint, recovery = true): Promise<MembershipState> {
  const hub = address(rawHub), actor = address(rawActor);
  const header = await client.getBlock(at === undefined ? undefined : { blockNumber: at });
  if (header.number === null || !header.hash) throw new Error("Membership block unavailable.");
  const { factory, origin, read } = await snapshotInfrastructure(client, deployment, pins, header.number, recovery);
  const id = uint(await read(origin, snapshotAbis.CommunitySnapshotHubDeployer, "communityIdOf", [hub]));
  if (id === 0n) throw new Error("Hub was not created by this reviewed origin.");
  const record = await read(factory, snapshotAbis.CommunityFactory, "getCommunity", [id]) as Record<string, unknown>;
  const treasury = address(record.treasury), membership = address(await read(origin, snapshotAbis.CommunitySnapshotHubDeployer, "membershipOf", [hub]));
  if (address(record.hub) !== hub || address(await read(hub, hubAbi, "creator")) !== address(record.creator)
    || address(await read(hub, hubAbi, "communityTreasury")) !== treasury
    || address(await read(hub, hubAbi, "membershipModule")) !== membership
    || address(await read(membership, membershipAbi, "hub")) !== hub
    || address(await read(membership, membershipAbi, "treasury")) !== treasury
    || address(await read(treasury, snapshotAbis.CommunityTreasury, "communityHub")) !== hub
    || address(await read(treasury, snapshotAbis.CommunityTreasury, "usdc")) !== address(deployment.token)
    || await read(factory, snapshotAbis.CommunityFactory, "isActiveCommunityTreasury", [treasury]) !== true
    || await read(hub, hubAbi, "configHash") !== await read(factory, snapshotAbis.CommunityFactory, "configHashByCommunityId", [id])) {
    throw new Error("Hub, membership, token or Treasury differs from the active origin reservation.");
  }
  if (uint(await read(membership, membershipAbi, "snapshotStartBlock")) > header.number) throw new Error("Snapshot history is not available at this block.");
  const verifier = address(await read(membership, membershipAbi, "humanVerifier"));
  const member = memberInfo(await read(hub, hubAbi, "getMember", [actor]));
  const status = await read(hub, hubAbi, "communityStatus");
  const name = `Snapshot Community #${id}`;
  if (typeof status !== "number" || ![0, 1, 2].includes(status)) throw new Error("Unknown Community status.");
  const state = {
    block: header.number, blockHash: header.hash, factory, origin, hub, account: actor, treasury, membership, id, name, member,
    stake: uint(await read(membership, membershipAbi, "entryStakeUSDC")),
    cooldown: uint(await read(membership, membershipAbi, "membershipExitCooldown")),
    clock: uint(await read(hub, hubAbi, "communityTime")), status,
    governanceRole: bool(await read(hub, hubAbi, "isAdminAccount", [actor])) || bool(await read(hub, hubAbi, "isValidatorAccount", [actor])),
    verified: bool(await read(verifier, verifierAbi, "isVerifiedHuman", [actor])),
    balance: uint(await read(deployment.token, actionTokenAbi, "balanceOf", [actor])),
    allowance: uint(await read(deployment.token, actionTokenAbi, "allowance", [actor, treasury])),
  };
  if (state.stake === 0n || state.cooldown === 0n) throw new Error("Invalid zero membership requirements.");
  await stable(client, deployment, state.block, state.blockHash);
  return state;
}
function calldata(kind: MembershipAction, treasury: Address, amount: bigint) {
  if (kind === "approve" || kind === "revoke") return encodeFunctionData({ abi: actionTokenAbi, functionName: "approve", args: [treasury, amount] });
  const functionName = { join: "joinCommunity", requestExit: "requestMembershipExit", finalizeExit: "finalizeMembershipExit" }[kind];
  return encodeFunctionData({ abi: hubAbi, functionName });
}
export function parseMembershipIntent(raw: unknown, deployment: V4Deployment): MembershipIntent {
  if (!raw || typeof raw !== "object") throw new Error("Missing membership intent.");
  const v = raw as MembershipIntent;
  if (!Object.hasOwn(membershipActions, v.kind) || v.chainId !== v4WriteChain(deployment, { recovery: true })
    || address(v.registry) !== address(deployment.registry) || address(v.token) !== address(deployment.token)
    || typeof v.amount !== "string" || !/^(0|[1-9]\d{0,77})$/.test(v.amount) || BigInt(v.amount) >= 2n ** 256n) throw new Error("Membership intent deployment, action or amount differs.");
  const amount = BigInt(v.amount);
  if ((v.kind === "revoke" || v.kind === "requestExit") ? amount !== 0n : amount === 0n) throw new Error("Invalid membership action amount.");
  if (v.data !== calldata(v.kind, address(v.treasury), amount)) throw new Error("Membership calldata was changed.");
  return { ...v, registry: address(v.registry), account: address(v.account), hub: address(v.hub), token: address(v.token), treasury: address(v.treasury) };
}
export function membershipCall(intent: MembershipIntent) {
  const tokenCall = intent.kind === "approve" || intent.kind === "revoke";
  const functionName = tokenCall ? "approve" : { join: "joinCommunity", requestExit: "requestMembershipExit", finalizeExit: "finalizeMembershipExit" }[intent.kind as "join" | "requestExit" | "finalizeExit"];
  return { address: tokenCall ? intent.token : intent.hub, abi: (tokenCall ? actionTokenAbi : hubAbi) as Abi,
    functionName, args: tokenCall ? [intent.treasury, BigInt(intent.amount)] : [], account: intent.account, chainId: v4IntentChain(intent.chainId, intent.registry) };
}
export async function prepareMembership(client: SnapshotClient, deployment: V4Deployment, pins: SnapshotPins, hub: string, actor: string, kind: MembershipAction): Promise<MembershipPlan> {
  const chainId = v4WriteChain(deployment);
  if (!Object.hasOwn(membershipActions, kind)) throw new Error("Unknown membership action.");
  const state = await readSnapshotMembership(client, deployment, pins, hub, actor, undefined, false);
  if (kind === "revoke") {
    if (state.allowance === 0n) throw new Error("No entry allowance to revoke.");
  } else if (kind === "join" || kind === "approve") {
    if (state.status !== 0 || state.member.active || state.governanceRole || !state.verified) throw new Error("Joining requires an active Community, an independent non-member and onchain verification.");
    if (state.balance < state.stake) throw new Error("Not enough ERC-20 USDC for the entry stake.");
    if (kind === "approve" && state.allowance !== 0n) throw new Error("Revoke the existing entry allowance before exact approval.");
    if (kind === "join" && state.allowance !== state.stake) throw new Error("Approve only the exact entry stake to this Treasury before joining.");
  } else {
    if (!state.member.active) throw new Error("This wallet is not an active Member.");
    if (kind === "requestExit" && (state.status !== 0 || state.member.exitRequestedAt !== 0n)) throw new Error("Exit request is unavailable or already recorded.");
    if (kind === "finalizeExit" && (state.member.exitRequestedAt === 0n || (state.status !== 2 && state.clock < state.member.exitRequestedAt + state.cooldown))) throw new Error("Request exit and wait for the pause-adjusted cooldown first.");
  }
  const amount = kind === "revoke" || kind === "requestExit" ? 0n : kind === "finalizeExit" ? state.member.membershipStake : state.stake;
  const intent: MembershipIntent = { chainId, registry: deployment.registry, hub: address(hub), account: address(actor), token: deployment.token, treasury: state.treasury, kind, amount: amount.toString(), data: calldata(kind, state.treasury, amount) };
  // Simulation also checks outstanding proposal/voting obligations; UI clocks do not override the Hub.
  await client.simulateContract({ ...membershipCall(intent), blockNumber: state.block });
  await stable(client, deployment, state.block, state.blockHash);
  return { intent, state };
}
export async function recheckMembership(client: SnapshotClient, deployment: V4Deployment, pins: SnapshotPins, plan: MembershipPlan) {
  const original = parseMembershipIntent(plan.intent, deployment);
  const next = await prepareMembership(client, deployment, pins, original.hub, original.account, original.kind);
  if (JSON.stringify(next.intent) !== JSON.stringify(original)) throw new Error("Membership intent changed; preview again.");
}

/** Receipt-block effects and transfer logs, never a current-state-only success guess. */
export async function recoverMembership(client: SnapshotClient, deployment: V4Deployment, pins: SnapshotPins, raw: MembershipIntent, hash: Hex) {
  const intent = parseMembershipIntent(raw, deployment), call = membershipCall(intent);
  if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Enter a complete original membership transaction hash.");
  const receipt = await client.getTransactionReceipt({ hash });
  const tx = await client.getTransaction({ hash });
  if (!tx.to || address(tx.to) !== call.address || address(tx.from) !== intent.account || tx.input !== intent.data || tx.value !== 0n
    || receipt.transactionHash.toLowerCase() !== hash.toLowerCase()) throw new Error("Receipt is not the exact canonical membership intent.");
  const state = await readSnapshotMembership(client, deployment, pins, intent.hub, intent.account, receipt.blockNumber);
  if (state.blockHash !== receipt.blockHash || state.treasury !== intent.treasury) throw new Error("Receipt is not the exact canonical membership intent.");
  if (receipt.status === "reverted") return { status: "reverted" as const, state };
  if (receipt.status !== "success") throw new Error("Membership transaction is not confirmed.");
  const amount = BigInt(intent.amount);
  if (intent.kind === "approve" || intent.kind === "revoke") {
    const approvals = matchingEvents(receipt.logs, intent.token, actionTokenAbi, "Approval").filter((e) => address(e.owner) === intent.account && address(e.spender) === intent.treasury && uint(e.value) === amount);
    if (approvals.length !== 1 || state.allowance !== amount) throw new Error("Exact Treasury allowance was not confirmed at the receipt block.");
  } else {
    const eventName = { join: "MemberJoined", requestExit: "MembershipExitRequested", finalizeExit: "MembershipExited" }[intent.kind];
    const events = matchingEvents(receipt.logs, state.membership, membershipAbi, eventName).filter((e) => address(e.member) === intent.account);
    if (events.length !== 1) throw new Error("No unique matching membership event.");
    if (intent.kind === "requestExit") {
      if (!state.member.active || state.member.exitRequestedAt === 0n || uint(events[0].availableAt) !== state.member.exitRequestedAt + state.cooldown) throw new Error("Exit request was not recorded.");
    } else {
      if (uint(events[0].stake) !== amount || (intent.kind === "join" ? !state.member.active || state.member.membershipStake !== amount || state.member.exitRequestedAt !== 0n : state.member.active || state.member.membershipStake !== 0n)) throw new Error("Membership stake effect differs from the original action.");
      const from = intent.kind === "join" ? intent.account : intent.treasury, to = intent.kind === "join" ? intent.treasury : intent.account;
      const transfers = matchingEvents(receipt.logs, intent.token, actionTokenAbi, "Transfer").filter((e) => address(e.from) === from && address(e.to) === to && uint(e.value) === amount);
      if (transfers.length !== 1) throw new Error("Exact membership stake transfer was not confirmed.");
    }
  }
  await stable(client, deployment, state.block, state.blockHash);
  return { status: "confirmed" as const, state };
}

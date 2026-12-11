import { getAddress, keccak256, parseAbi, stringToHex, toHex, zeroAddress, type Address, type Hex } from "viem";
import type { V4Deployment } from "./v4-config";
import type { V4ReadClient } from "./v4-read";
import { v4ArcRelease } from "./v4-release-manifest";

export type V4WriteChain = 31337 | 5042002;
export type V4RuntimePins = { registry?: string; token?: string; community?: string; origin?: string };
export const releaseComponents = ["CommunityAdminActions", "CommunityTreasuryDeployer",
  "CommunityMembershipSnapshotModuleDeployer", "CommunityProposalModuleDeployer", "CommunityVotingModuleDeployer",
  "CommunityMilestoneModuleDeployer", "CommunityFactory", "FactoryProxy", "CommunitySnapshotHubDeployer",
  "SponsoredEscrowDeployer", "SponsoredJuryDeployer", "SponsoredFeeRouter", "SponsoredRevenueRequestRegistry",
  "SponsoredCommunityRequestRegistry"] as const;
type Component = { address: Address; runtimeHash: Hex; transactionHash: Hex; blockNumber: number; blockHash: Hex };
type Release = { schemaVersion: 1; chainId: 5042002; publicWritesApproved: boolean; fingerprint: Hex;
  token: { address: Address; runtimeHash: Hex }; treasury: { address: Address; runtimeHash: Hex };
  components: Record<typeof releaseComponents[number], Component>;
  proxyAdmin: { address: Address; runtimeHash: Hex; owner: Address } };
type ReleaseClient = V4ReadClient & { getStorageAt?: (args: { address: Address; slot: Hex; blockNumber: bigint }) => Promise<Hex | undefined> };
const USDC = "0x3600000000000000000000000000000000000000";
const TREASURY = getAddress("0xeCF9D2fD1914D1aFa124498931fdAA976D4e143b");
const OWNER = getAddress("0xA4B0a01dB1d68D4CDB007F78bAB63Cb4ebd814bF");
const unavailable = () => new Error("V4 writes are local-only until a reviewed Arc Testnet release is installed and approved. Mainnet is not supported.");
const pilotHostAllowed = () => typeof window === "undefined"
  || /^bert-front-arc-ko8f-[a-z0-9]+-tenyokjs-projects\.vercel\.app$/.test(window.location.hostname);
const adminAbi = parseAbi(["function owner() view returns (address)"]);

function address(value: unknown): Address {
  if (typeof value !== "string") throw unavailable();
  const parsed = getAddress(value);
  if (parsed === zeroAddress) throw unavailable();
  return parsed;
}
function hash(value: unknown): Hex {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value) || /^0x0{64}$/i.test(value)) throw unavailable();
  return value.toLowerCase() as Hex;
}

/** An env address or RPC response is not a trusted release. Only this build's reviewed manifest is. */
export function reviewedV4Release(requireApproval = true): Release {
  const value = v4ArcRelease as Release | null;
  if (!value || value.schemaVersion !== 1 || value.chainId !== 5042002 || typeof value.publicWritesApproved !== "boolean"
    || (requireApproval && (!value.publicWritesApproved || !pilotHostAllowed()))) throw unavailable();
  hash(value.fingerprint);
  if (address(value.token?.address) !== USDC || address(value.treasury?.address) !== TREASURY
    || address(value.proxyAdmin?.owner) !== OWNER) throw unavailable();
  hash(value.token.runtimeHash); hash(value.treasury.runtimeHash); hash(value.proxyAdmin.runtimeHash);
  const addresses = [USDC, TREASURY, address(value.proxyAdmin.address)];
  const transactions = new Set<string>();
  if (!value.components || Object.keys(value.components).length !== releaseComponents.length) throw unavailable();
  for (const name of releaseComponents) {
    const component = value.components[name];
    if (!component || !Number.isSafeInteger(component.blockNumber) || component.blockNumber < 1) throw unavailable();
    addresses.push(address(component.address));
    hash(component.runtimeHash); hash(component.blockHash);
    const tx = hash(component.transactionHash);
    if (transactions.has(tx)) throw unavailable();
    transactions.add(tx);
  }
  if (new Set(addresses).size !== addresses.length) throw unavailable();
  return value;
}

export function v4WriteChain(deployment: V4Deployment, { recovery = false } = {}): V4WriteChain {
  if (deployment.chainId === 31337) return 31337;
  if (deployment.chainId !== 5042002) throw unavailable();
  const r = reviewedV4Release(!recovery);
  if (address(deployment.registry) !== address(r.components.SponsoredRevenueRequestRegistry.address)
    || address(deployment.communityRegistry) !== address(r.components.SponsoredCommunityRequestRegistry.address)
    || address(deployment.token) !== USDC || address(deployment.treasury) !== TREASURY) throw unavailable();
  return 5042002;
}

/** Call builders have no RPC client; still bind their chain/root to the installed release. */
export function v4IntentChain(chainId: number, registry: Address, community = false): V4WriteChain {
  if (chainId === 31337) return 31337;
  if (chainId !== 5042002) throw unavailable();
  const r = reviewedV4Release(false);
  const expected = community ? r.components.SponsoredCommunityRequestRegistry : r.components.SponsoredRevenueRequestRegistry;
  if (address(registry) !== address(expected.address)) throw unavailable();
  return 5042002;
}

export function v4WriteAccess(deployment: V4Deployment | null, readChain: number, localPins: V4RuntimePins) {
  try {
    if (!deployment || v4WriteChain(deployment, { recovery: true }) !== readChain) throw new Error("The configured read network does not match the reviewed V4 deployment.");
    if (deployment.chainId === 31337) return { enabled: true, reason: "Reviewed local deployment", pins: localPins };
    const r = reviewedV4Release(false);
    const enabled = r.publicWritesApproved && pilotHostAllowed();
    return { enabled, reason: enabled ? "Reviewed Arc Testnet pilot release" : "Arc pilot signatures require the dedicated Preview URL; exact read-only recovery remains available.", pins: {
      registry: hash(r.components.SponsoredRevenueRequestRegistry.runtimeHash), token: hash(r.token.runtimeHash),
      community: hash(r.components.SponsoredCommunityRequestRegistry.runtimeHash), origin: hash(r.components.CommunitySnapshotHubDeployer.runtimeHash),
    } as V4RuntimePins };
  } catch (error) {
    return { enabled: false, reason: error instanceof Error ? error.message : "V4 writes unavailable", pins: localPins };
  }
}

export function assertV4RuntimePin(deployment: V4Deployment, kind: keyof V4RuntimePins, value: string) {
  v4WriteChain(deployment, { recovery: true });
  if (deployment.chainId === 5042002) {
    const expected = v4WriteAccess(deployment, deployment.chainId, {}).pins[kind];
    if (hash(value) !== expected) throw new Error("Runtime pin differs from the reviewed Arc release.");
  }
}

const proofCache = new WeakMap<object, Map<string, Promise<void>>>();
const proxySlot = (name: string) => toHex(BigInt(keccak256(stringToHex(`eip1967.proxy.${name}`))) - 1n, { size: 32 });
const inSlot = (word: Hex | undefined) => {
  if (!word || !/^0x[0-9a-f]{64}$/i.test(word)) throw new Error("Proxy slot unavailable.");
  return address(`0x${word.slice(-40)}`);
};

/** Verify canonical creation blocks and current full runtime/Factory bindings before financial calls.
 * Cache only within one canonical block and client; fresh network/header checks are never cached.
 */
export async function authenticateV4Release(client: ReleaseClient, deployment: V4Deployment, block: bigint, { recovery = false } = {}) {
  const chain = v4WriteChain(deployment, { recovery });
  if (await client.getChainId() !== chain) throw new Error("V4 read/wallet network differs from the reviewed deployment.");
  if (chain === 31337) return;
  const r = reviewedV4Release(!recovery);
  const header = await client.getBlock({ blockNumber: block });
  if (header.number !== block || !header.hash) throw new Error("Release verification block unavailable.");
  const key = `${r.fingerprint}:${block}:${header.hash}`;
  let cache = proofCache.get(client);
  if (!cache) { cache = new Map(); proofCache.set(client, cache); }
  let proof = cache.get(key);
  if (!proof) {
    proof = (async () => {
      await Promise.all(releaseComponents.map(async (name) => {
        const c = r.components[name];
        if (BigInt(c.blockNumber) > block) throw new Error("Release was not deployed at this block.");
        const birth = await client.getBlock({ blockNumber: BigInt(c.blockNumber) });
        if (birth.number !== BigInt(c.blockNumber) || birth.hash?.toLowerCase() !== c.blockHash.toLowerCase()) throw new Error("Reviewed deployment block is not canonical.");
      }));
      const codes = [...releaseComponents.map((name) => r.components[name]), r.token, r.treasury, r.proxyAdmin];
      await Promise.all(codes.map(async (c) => {
        const code = await client.getCode({ address: address(c.address), blockNumber: block });
        if (!code || code === "0x" || keccak256(code) !== hash(c.runtimeHash)) throw new Error("Public runtime differs from the reviewed release.");
      }));
      if (!client.getStorageAt) throw new Error("Factory provenance requires EIP-1967 slot reads.");
      const factory = address(r.components.FactoryProxy.address);
      const [implementation, admin, owner] = await Promise.all([
        client.getStorageAt({ address: factory, slot: proxySlot("implementation"), blockNumber: block }),
        client.getStorageAt({ address: factory, slot: proxySlot("admin"), blockNumber: block }),
        client.readContract({ address: address(r.proxyAdmin.address), abi: adminAbi, functionName: "owner", blockNumber: block }),
      ]);
      if (inSlot(implementation) !== address(r.components.CommunityFactory.address)
        || inSlot(admin) !== address(r.proxyAdmin.address) || address(owner) !== OWNER) throw new Error("New Factory implementation/admin/owner differs from the reviewed release.");
    })();
    cache.set(key, proof);
    while (cache.size > 2) cache.delete(cache.keys().next().value!);
  }
  try { await proof; }
  catch (error) { cache.delete(key); throw error; }
  const final = await client.getBlock({ blockNumber: block });
  if (final.number !== block || final.hash !== header.hash || await client.getChainId() !== chain) throw new Error("Release verification changed blocks or networks.");
}

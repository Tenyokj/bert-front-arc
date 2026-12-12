import { getAddress, zeroAddress, type Address } from "viem";

export type V4Deployment = {
  chainId: number;
  registry: Address;
  communityRegistry?: Address;
  token: Address;
  treasury: Address;
};

function address(value: string | undefined, field: string): Address {
  try {
    if (!value || getAddress(value) === zeroAddress) throw new Error();
    return getAddress(value);
  } catch {
    throw new Error(`Invalid or missing ${field}; V4 reads are disabled.`);
  }
}

/** No guessed deployment, zero-address fallback or address supplied by a URL. */
export function parseV4Deployment(env: Record<string, string | undefined>): V4Deployment | null {
  const keys = ["registry", "communityRegistry", "chainId", "token", "treasury"];
  if (keys.every((key) => !env[key]?.trim())) return null;
  if (!env.chainId || !/^(31337|5042002)$/.test(env.chainId)) {
    throw new Error("V4 requires an explicit Arc Testnet or local chain ID. Mainnet is not supported.");
  }
  return {
    chainId: Number(env.chainId),
    registry: address(env.registry, "V4 revenue registry"),
    communityRegistry: env.communityRegistry ? address(env.communityRegistry, "V4 Community registry") : undefined,
    token: address(env.token, "V4 token"),
    treasury: address(env.treasury, "V4 Treasury"),
  };
}

export function configuredV4Deployment(): V4Deployment | null {
  return parseV4Deployment({
    chainId: process.env.NEXT_PUBLIC_V4_CHAIN_ID,
    registry: process.env.NEXT_PUBLIC_V4_REVENUE_REGISTRY_ADDRESS,
    communityRegistry: process.env.NEXT_PUBLIC_V4_COMMUNITY_REGISTRY_ADDRESS,
    token: process.env.NEXT_PUBLIC_V4_TOKEN_ADDRESS,
    treasury: process.env.NEXT_PUBLIC_V4_TREASURY_ADDRESS,
  });
}

export type V4DirectoryKind = "direct" | "community";
export function v4DirectoryKind(value: string): V4DirectoryKind {
  if (value !== "direct" && value !== "community") throw new Error("Unknown V4 directory.");
  return value;
}

export function v4Id(value: string): bigint {
  if (!/^[1-9]\d{0,77}$/.test(value)) throw new Error("Invalid V4 request ID.");
  const id = BigInt(value);
  if (id >= 2n ** 256n) throw new Error("V4 request ID exceeds uint256.");
  return id;
}

export function v4RequestHref(kind: V4DirectoryKind, id: bigint): string {
  return `/v4/requests/${v4DirectoryKind(kind)}/${v4Id(id.toString())}`;
}

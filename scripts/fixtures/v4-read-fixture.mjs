import { encodeAbiParameters, getAddress, keccak256, zeroAddress } from "viem";

export const address = (n) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);
export const hash = (n) => `0x${n.toString(16).padStart(64, "0")}`;

/** Isolated RPC test data, never imported by the application or published as chain evidence. */
export function v4Fixture({ community = false, delivered = false, count = 1n } = {}) {
  const [registry, communityRegistry, token, treasury, router, request, policy, organizer, hub, origin, executor, escrow, payee, jury] = Array.from({ length: 14 }, (_, i) => address(i + 1));
  const deployment = { chainId: 31337, registry, communityRegistry, token, treasury };
  const calls = [];
  const values = new Map();
  const set = (target, fn, value) => values.set(`${target.toLowerCase()}:${fn}`, value);
  for (const [fn, value] of Object.entries({ usdc: token, protocolFeeBps: 300n, feeRouter: router, requestCount: count, requests: request, reviewConflictCount: 1n, reviewConflictAt: payee })) set(registry, fn, value);
  for (const [fn, value] of Object.entries({ registry, usdc: token, treasury, feeBps: 300n, beneficiaryCount: 1n, beneficiaryAt: payee, beneficiaryHash: keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "uint256[]" }], [[payee], [10000n]])) })) set(router, fn, value);
  set(token, "decimals", 6); set(treasury, "usdc", token); set(treasury, "payeeCount", 1n); set(treasury, "payeeAt", payee); set(treasury, "shares", 10000n);
  set(communityRegistry, "requestsRegistry", registry); set(communityRegistry, "origin", origin); set(communityRegistry, "requestCount", count); set(communityRegistry, "requests", policy);
  for (const [fn, value] of Object.entries({ request, registry: communityRegistry, organizer, community: hub, snapshotBlock: 50n, eligiblePopulation: 8n, threshold: 5n, electorateSealed: true, processedApplications: 1n, origin })) set(policy, fn, value);
  for (const [fn, value] of Object.entries({ registry, organizer: community ? policy : organizer,
    getTerms: [token, router, 300n, hash(3), 0, 1000000000n, 300n, 400n, 100n, 100n, 100n, 100n, 100n],
    status: delivered ? 2 : 1, applicationCount: 1n, deliveryEscrow: delivered ? escrow : zeroAddress,
    refundCredit: delivered ? 200000000n : 0n, selectedApplication: delivered ? 1n : 0n, deliveryPolicy: jury,
    getApplication: [executor, hash(4), hash(5), hash(6), 800000000n, false],
  })) set(request, fn, value);
  for (const [fn, value] of Object.entries({ sponsor: request, usdc: token, feeReceiver: router, feeBps: 300n, executor, status: 2,
    approvedGross: 200000000n, earnedFee: 6000000n, remainingBudget: 600000000n, milestoneCount: 3n,
    accounting: [800000000n, 600000000n, 200000000n, 0n, 0n], deliveryDeadline: 350n, budget: 800000000n,
    decisionAuthority: community ? policy : organizer,
  })) set(escrow, fn, value);
  const milestones = [[hash(10), 200000000n, 100n], [hash(11), 300000000n, 100n], [hash(12), 300000000n, 100n]];
  const client = {
    getChainId: async () => 31337,
    getBlock: async () => ({ number: 100n, hash: hash(1), timestamp: 200n }),
    getCode: async (args) => { calls.push({ ...args, method: "getCode" }); return "0x60006000"; },
    readContract: async (args) => {
      calls.push(args);
      if (args.functionName === "getMilestone") return milestones[Number(args.args[0])];
      const key = `${args.address.toLowerCase()}:${args.functionName}`;
      if (!values.has(key)) throw new Error(`Unknown fixture read ${key}`);
      const value = values.get(key);
      if (value instanceof Error) throw value;
      return typeof value === "function" ? value(args) : value;
    },
  };
  return { client, calls, set, deployment, registry, communityRegistry, token, treasury, router, request, policy, organizer, hub, origin, executor, escrow, payee, jury, milestones };
}

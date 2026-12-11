import assert from "node:assert/strict";
import { createPublicClient, http } from "viem";
import { loadV4Client } from "./lib/load-v4-client.mjs";

// Public reads only: no env-file loading, signer, wallet, approval or deployment API.
const rpc = new URL(process.env.ARC_TESTNET_RPC_URL || "https://arc-testnet.drpc.org");
assert(rpc.protocol === "https:" && !rpc.username && !rpc.password, "Use an explicit HTTPS Arc RPC without URL credentials.");
const load = loadV4Client();
const release = load("v4-release");
const manifest = release.reviewedV4Release(false);
assert.equal(manifest.publicWritesApproved, false, "This pre-pilot check must not approve public writes.");
const deployment = {
  chainId: manifest.chainId,
  registry: manifest.components.SponsoredRevenueRequestRegistry.address,
  communityRegistry: manifest.components.SponsoredCommunityRequestRegistry.address,
  token: manifest.token.address,
  treasury: manifest.treasury.address,
};
const client = createPublicClient({ cacheTime: 0, transport: http(rpc.href, { timeout: 20_000, retryCount: 1 }) });
const block = await client.getBlockNumber();
await release.authenticateV4Release(client, deployment, block, { recovery: true });
const reader = load("v4-read");
const directories = {};
for (const kind of ["direct", "community"]) {
  const directory = await reader.readV4Directory(client, deployment, kind);
  assert.deepEqual(directory.errors, [], `${kind} directory contains read errors`);
  directories[kind] = { block: directory.block.toString(), total: directory.count.toString(), displayed: directory.rows.length };
}

const endpoint = "https://api.studio.thegraph.com/query/1742046/bert-v-4-arc-testnet/v4.0.0";
const rootId = `${manifest.chainId}:${deployment.registry.toLowerCase()}`;
const response = await fetch(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ query: "query Readiness($id: ID!) { _meta { deployment block { number hash } hasIndexingErrors } v4Index(id: $id) { id chainId registry coverage observedRequests } }", variables: { id: rootId } }),
  signal: AbortSignal.timeout(30_000),
});
assert(response.ok, `Graph HTTP ${response.status}`);
const payload = await response.json();
assert(!payload.errors?.length, JSON.stringify(payload.errors));
const { _meta: meta, v4Index: index } = payload.data || {};
assert(meta && index && meta.hasIndexingErrors === false, "Missing or failing V4 index");
assert.equal(index.id, rootId);
assert.equal(String(index.chainId), String(manifest.chainId));
assert.equal(index.registry.toLowerCase(), deployment.registry.toLowerCase());
assert.equal(index.coverage, "OBSERVED_EVENTS_ONLY");
assert(Number.isSafeInteger(meta.block.number) && meta.block.number > 0 && meta.block.hash, "Graph block unavailable");
const indexed = await client.getBlock({ blockNumber: BigInt(meta.block.number) });
assert.equal(indexed.hash?.toLowerCase(), meta.block.hash.toLowerCase(), "Graph block is not canonical");
const head = await client.getBlockNumber();
assert(head >= indexed.number && head - indexed.number <= 128n, "V4 Graph is ahead of RPC or over 128 blocks behind");

const sources = [];
for (const [name, component] of [...Object.entries(manifest.components), ["ProxyAdmin", manifest.proxyAdmin], ["ProtocolRevenueTreasury", manifest.treasury]]) {
  try {
    const result = await fetch(`https://explorer.testnet.arc.io/api/v2/smart-contracts/${component.address}`, { signal: AbortSignal.timeout(15_000) });
    assert(result.ok, `HTTP ${result.status}`);
    const value = await result.json();
    const published = value.is_verified === true && value.source_code && value.compiler_version;
    sources.push({ name, address: component.address,
      status: published ? (value.is_fully_verified === true ? "verified-full" : "verified-partial") : "source-not-published",
      compiler: published ? value.compiler_version : null });
  } catch (error) {
    sources.push({ name, address: component.address, status: "unavailable", error: error.message });
  }
}
console.log(JSON.stringify({
  checkedAt: new Date().toISOString(), chainId: manifest.chainId,
  runtimeVerifiedBlock: block.toString(), components: Object.keys(manifest.components).length,
  publicWritesApproved: false, directories,
  graph: { endpoint, rootId, deployment: meta.deployment, block: meta.block.number, coverage: index.coverage, observedRequests: index.observedRequests },
  sources,
  sourcePublicationComplete: sources.every((source) => ["verified-full", "verified-partial"].includes(source.status)),
  fullSourceMatchComplete: sources.every((source) => source.status === "verified-full"),
  status: "read-only-pre-pilot-check", nativeDeliveryPilotComplete: false,
  note: "No transactions sent. Published source is not an audit. Empty directories are not delivery-pilot evidence.",
}, null, 2));

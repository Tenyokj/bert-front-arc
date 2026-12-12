import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { zeroAddress } from "viem";

const exports = {};
const source = readFileSync(new URL("../src/lib/protocol-metrics.ts", import.meta.url), "utf8");
new Function("exports", "require", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(exports, () => ({ zeroAddress }));
const { sumGrantPayouts, roundsCreated, readProtocolMetrics } = exports;
const addr = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const row = (id, released, claimed = true) => [id, addr(8), 100n, released, claimed, false, false, 1n, 0n, false];
function fixture() {
  const calls = [];
  const client = {
    chain: { id: 31337 }, getChainId: async () => 31337,
    getBlock: async () => ({ number: 10n, timestamp: 100n, hash: "0xabc" }),
    readContract: async (call) => {
      calls.push(call);
      const { functionName: fn, args } = call;
      if (fn === "balanceOf") return 1000n;
      if (fn === "decimals") return 6;
      if (fn === "totalIdeas") return 7n;
      if (fn === "communityCount") return 2n;
      if (fn === "currentRoundId") return 3n;
      if (fn === "getGrantPayout") return row(args[0], args[0] === 1n ? 20n : 0n, args[0] === 1n);
      if (fn === "requestCount") return 2n;
      if (fn === "requests") return addr(Number(args[0]) + 20);
      if (fn === "deliveryEscrow") return call.address === addr(21) ? addr(30) : zeroAddress;
      if (fn === "status") return 5;
      throw new Error("Unexpected call");
    },
  };
  const addresses = Object.fromEntries(["fundingPool", "usdc", "ideaRegistry", "votingSystem", "grantManager", "factory", "v4Registry"].map((key, index) => [key, addr(index + 1)]));
  return { client, addresses, calls };
}
test("created rounds exclude the next unused ID without inventing an uninitialized zero", () => {
  assert.equal(roundsCreated(1n), 0n); assert.equal(roundsCreated(5n), 4n);
  for (const value of [undefined, 0n, -1n, 2]) assert.throws(() => roundsCreated(value));
});
test("funded ideas require actual releases; distinct ideas and earlier cancelled payouts count once", () => {
  assert.deepEqual(sumGrantPayouts([row(1n, 20n), row(1n, 40n), row(2n, 0n, false)]), { funded: 1n, released: 60n });
  assert.throws(() => sumGrantPayouts([row(1n, 200n)]));
  assert.throws(() => sumGrantPayouts([row(1n, 20n, false)]));
});
test("all counters and complete grant/V4 scans use one canonical block", async () => {
  const f = fixture(); const data = await readProtocolMetrics(f.client, f.addresses);
  assert.equal(data.values.custody.value, 1000n);
  assert.equal(data.values.rounds.value, 2n);
  assert.equal(data.values.funded.value, 1n);
  assert.equal(data.values.released.value, 20n);
  assert.equal(data.values.completedRequests.value, 1n);
  assert(f.calls.every((call) => call.blockNumber === 10n));
});
test("missing V4 configuration is unavailable, not zero", async () => {
  const f = fixture(); delete f.addresses.v4Registry;
  const data = await readProtocolMetrics(f.client, f.addresses);
  assert.equal(data.values.completedRequests.value, null);
  assert.match(data.values.completedRequests.note, /not configured/);
});
test("Community totals include deduplicated historical Factories and reject a partial generation", async () => {
  const f = fixture(); f.addresses.factories = [addr(7), addr(8), addr(7).toUpperCase().replace("0X", "0x")];
  assert.equal((await readProtocolMetrics(f.client, f.addresses)).values.communities.value, 4n);
  const original = f.client.readContract;
  f.client.readContract = (call) => call.functionName === "communityCount" && call.address === addr(8) ? Promise.reject(new Error("Old Factory unavailable")) : original(call);
  assert.equal((await readProtocolMetrics(f.client, f.addresses)).values.communities.value, null);
});
test("one failed grant read invalidates the entire aggregate, not a partial total", async () => {
  const f = fixture(), original = f.client.readContract;
  f.client.readContract = (call) => call.functionName === "getGrantPayout" && call.args[0] === 2n ? Promise.reject(new Error("RPC failed")) : original(call);
  const data = await readProtocolMetrics(f.client, f.addresses);
  assert.equal(data.values.funded.value, null); assert.equal(data.values.released.value, null);
  assert.equal(data.values.ideas.value, 7n);
});
test("bounded scans never present page sizes as totals", async () => {
  const f = fixture(), original = f.client.readContract;
  f.client.readContract = (call) => call.functionName === "currentRoundId" ? Promise.resolve(202n) : call.functionName === "requestCount" ? Promise.resolve(201n) : original(call);
  const data = await readProtocolMetrics(f.client, f.addresses);
  assert.equal(data.values.rounds.value, 201n); assert.equal(data.values.funded.value, null); assert.equal(data.values.completedRequests.value, null);
});
test("a zero-custody result is distinguished from a failed custody read", async () => {
  const f = fixture(), original = f.client.readContract;
  f.client.readContract = (call) => call.functionName === "balanceOf" ? Promise.resolve(0n) : original(call);
  assert.equal((await readProtocolMetrics(f.client, f.addresses)).values.custody.value, 0n);
  f.client.readContract = (call) => call.functionName === "balanceOf" ? Promise.reject(new Error("RPC failed")) : original(call);
  assert.equal((await readProtocolMetrics(f.client, f.addresses)).values.custody.value, null);
});
test("wrong network and canonical hash changes reject the whole snapshot", async () => {
  const f = fixture(); f.client.getChainId = async () => 5042002;
  await assert.rejects(() => readProtocolMetrics(f.client, f.addresses), /chain/);
  f.client.getChainId = async () => 31337;
  f.client.getBlock = async (args) => ({ number: 10n, timestamp: 100n, hash: args ? "0xdef" : "0xabc" });
  await assert.rejects(() => readProtocolMetrics(f.client, f.addresses), /block or network changed/);
});
test("token amounts are not formatted as USDC when six decimals cannot be confirmed", async () => {
  const f = fixture(), original = f.client.readContract;
  f.client.readContract = (call) => call.functionName === "decimals" ? Promise.resolve(18) : original(call);
  const data = await readProtocolMetrics(f.client, f.addresses);
  assert.equal(data.values.custody.value, null); assert.equal(data.values.released.value, null);
  assert.equal(data.values.rounds.value, 2n);
});
test("new pages expose three layers, honest completion scope and a no-signature official faucet link", () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const how = read("src/app/how-it-works/page.tsx");
  for (const value of ["id: \"v2\"", "id: \"v3\"", "id: \"v4\"", "PUBLIC ARC TESTNET", "NO BUILT-IN ARBITRATION", "74359134", "wall-clock"]) assert(how.includes(value));
  assert(!how.includes("NO PUBLIC V4 DEPLOYMENT"));
  assert(!how.includes("how-flow-arc.svg"));
  const faucet = read("src/components/dapp/TestnetFaucet.tsx");
  assert.match(faucet, /https:\/\/faucet.circle.com\//);
  assert.match(faucet, /noopener noreferrer/); assert.doesNotMatch(faucet, /writeContract|wallet_|sendTransaction/);
});

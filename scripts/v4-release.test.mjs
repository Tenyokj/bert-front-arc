import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { encodeAbiParameters, getAddress, keccak256, stringToHex, toHex } from "viem";
import { address, hash, v4Fixture } from "./fixtures/v4-read-fixture.mjs";

const require = createRequire(import.meta.url);
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const artifacts = JSON.parse(read("src/abi/v4/contracts.json"));
// Test-only manifest injection. The shipped application has no env/RPC override.
function load(manifest = null) {
  const cache = new Map();
  function module(name) {
    if (name === "v4-release-manifest") return { v4ArcRelease: manifest };
    if (cache.has(name)) return cache.get(name);
    const exports = {}; cache.set(name, exports);
    const code = ts.transpileModule(read(`src/lib/${name}.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
    new Function("exports", "require", code)(exports, (value) => value.startsWith("./v4-") ? module(value.slice(2)) : value.endsWith("contracts.json") ? artifacts : require(value));
    return exports;
  }
  return module;
}
const code = "0x60006000", runtimeHash = keccak256(code);
const token = getAddress("0x3600000000000000000000000000000000000000");
const treasury = getAddress("0xeCF9D2fD1914D1aFa124498931fdAA976D4e143b");
const owner = getAddress("0xA4B0a01dB1d68D4CDB007F78bAB63Cb4ebd814bF");
const slot = (field) => toHex(BigInt(keccak256(stringToHex(`eip1967.proxy.${field}`))) - 1n, { size: 32 });
function fixture(approved = true) {
  const f = v4Fixture(), names = load()("v4-release").releaseComponents;
  const roots = { SponsoredRevenueRequestRegistry: f.registry, SponsoredCommunityRequestRegistry: f.communityRegistry, SponsoredFeeRouter: f.router, CommunitySnapshotHubDeployer: f.origin };
  const manifest = { schemaVersion: 1, chainId: 5042002, publicWritesApproved: approved, fingerprint: hash(3000),
    token: { address: token, runtimeHash }, treasury: { address: treasury, runtimeHash },
    proxyAdmin: { address: address(42), runtimeHash, owner },
    components: Object.fromEntries(names.map((name, i) => [name, { address: roots[name] ?? address(100 + i), runtimeHash, transactionHash: hash(1000 + i), blockNumber: 10 + i, blockHash: hash(10 + i) }])) };
  const deployment = { ...f.deployment, chainId: 5042002, token, treasury };
  f.set(f.router, "beneficiaryHash", keccak256(encodeAbiParameters([{ type: "address[]" }, { type: "uint256[]" }], [[owner], [10000n]])));
  const remap = (v) => typeof v === "string" ? ({ [f.token]: token, [f.treasury]: treasury, [f.payee]: owner }[v] ?? v) : Array.isArray(v) ? v.map(remap) : v;
  const readContract = f.client.readContract;
  const simulations = [], client = { ...f.client,
    getChainId: async () => 5042002,
    getBlock: async (args) => ({ number: args?.blockNumber ?? 100n, hash: hash(Number(args?.blockNumber ?? 100n)), timestamp: 200n }),
    getStorageAt: async ({ slot: key }) => toHex(BigInt(key === slot("admin") ? manifest.proxyAdmin.address : manifest.components.CommunityFactory.address), { size: 32 }),
    readContract: async (args) => {
      if (args.address === manifest.proxyAdmin.address && args.functionName === "owner") return owner;
      const target = args.address === token ? f.token : args.address === treasury ? f.treasury : args.address;
      return remap(await readContract({ ...args, address: target }));
    },
    simulateContract: async (args) => { simulations.push(args); return {}; },
  };
  const module = load(manifest);
  return { ...f, manifest, deployment, client, simulations, api: module("v4-release"), create: module("v4-create"), actions: module("v4-actions") };
}
const input = { title: "A reviewed testnet brief", requirements: "Working code and reproducible acceptance tests are required.", budget: "1000", mode: "Organizer", jurors: "", applicationHours: "168", selectionHours: "72", acceptanceWindow: "72", reviewWindow: "168", reviewGraceWindow: "48", correctionWindow: "168", nextMilestoneStartWindow: "72" };

test("shipped null release cannot be enabled by Arc addresses, local runtime env pins or mainnet", () => {
  const f = fixture(), api = load()("v4-release");
  for (const chainId of [5042002, 1]) {
    assert.throws(() => api.v4WriteChain({ ...f.deployment, chainId }), /local-only/);
    assert.equal(api.v4WriteAccess({ ...f.deployment, chainId }, chainId, { registry: runtimeHash }).enabled, false);
  }
  assert.equal(api.v4WriteChain({ ...f.deployment, chainId: 31337 }), 31337);
});

test("installed release binds chain, both registries, official USDC, existing Treasury and independent pins", () => {
  const f = fixture();
  assert.equal(f.api.v4WriteChain(f.deployment), 5042002);
  assert.equal(f.api.v4WriteAccess(f.deployment, 5042002, { registry: hash(99) }).pins.registry, runtimeHash);
  assert.equal(f.api.v4WriteAccess(f.deployment, 31337, {}).enabled, false);
  for (const field of ["registry", "communityRegistry", "token", "treasury"]) assert.throws(() => f.api.v4WriteChain({ ...f.deployment, [field]: address(99) }));
  assert.throws(() => f.api.assertV4RuntimePin(f.deployment, "token", hash(99)), /pin differs/);
  assert.throws(() => f.api.v4IntentChain(5042002, f.communityRegistry), /local-only/);
  assert.equal(f.api.v4IntentChain(5042002, f.communityRegistry, true), 5042002);
});

test("incomplete, duplicated, zero-hash or changed owner manifests fail closed", () => {
  for (const mutate of [
    (m) => { delete m.components.FactoryProxy; },
    (m) => { m.components.FactoryProxy.address = m.components.CommunityFactory.address; },
    (m) => { m.components.FactoryProxy.transactionHash = m.components.CommunityFactory.transactionHash; },
    (m) => { m.components.FactoryProxy.runtimeHash = hash(0); },
    (m) => { m.components.FactoryProxy.blockNumber = 0; },
    (m) => { m.proxyAdmin.owner = address(50); },
    (m) => { m.token.address = address(50); },
  ]) {
    const f = fixture(); mutate(f.manifest);
    assert.throws(() => f.api.v4WriteChain(f.deployment));
  }
});

test("public preflight authenticates all runtimes, canonical births, slots and ProxyAdmin owner before simulation", async () => {
  const f = fixture();
  const plan = await f.create.prepareCreate(f.client, f.deployment, f.organizer, input, runtimeHash);
  assert.equal(plan.chainId, 5042002);
  assert.equal(f.simulations.length, 1);
  assert.equal(f.simulations[0].chainId, 5042002);
  assert.equal(f.create.creationCall(plan).chainId, 5042002);
  assert.equal(f.create.parseCreateIntent(f.create.intentFromPlan(plan), f.deployment).chainId, 5042002);
  await f.create.recheckCreate(f.client, f.deployment, plan, runtimeHash);
  assert.throws(() => f.create.creationCall({ ...plan, chainId: 1 }));
  await assert.rejects(() => f.create.recheckCreate(f.client, f.deployment, { ...plan, chainId: 31337 }, runtimeHash));
});

test("switching off new signatures retains exact installed-release parsing and read-only provenance checks", async () => {
  const f = fixture();
  const plan = await f.create.prepareCreate(f.client, f.deployment, f.organizer, input, runtimeHash);
  f.manifest.publicWritesApproved = false;
  assert.equal(f.api.v4WriteAccess(f.deployment, 5042002, {}).enabled, false);
  assert.equal(f.api.v4WriteAccess(f.deployment, 5042002, {}).pins.registry, runtimeHash);
  assert.equal(f.create.parseCreateIntent(f.create.intentFromPlan(plan), f.deployment).chainId, 5042002);
  await f.api.authenticateV4Release(f.client, f.deployment, 100n, { recovery: true });
  const intent = f.create.intentFromPlan(plan), txHash = hash(7000);
  f.client.getTransactionReceipt = async () => ({ status: "reverted", transactionHash: txHash, blockNumber: 100n, blockHash: hash(100), logs: [] });
  f.client.getTransaction = async () => ({ from: intent.organizer, to: intent.registry, input: intent.data, value: 0n });
  assert.deepEqual(await f.create.recoverCreation(f.client, f.deployment, intent, txHash, runtimeHash), { status: "reverted" });
  await assert.rejects(() => f.create.recheckCreate(f.client, f.deployment, plan, runtimeHash), /local-only/);
  assert.equal(f.simulations.length, 1);
});

test("Arc funding uses the exact USDC spender and chain; a saved local intent cannot be relabelled as Arc", async () => {
  const f = fixture(), pins = { registry: runtimeHash, token: runtimeHash };
  f.set(f.request, "status", 0); f.set(f.request, "applicationCount", 0n);
  f.set(f.token, "balanceOf", 2000000000n); f.set(f.token, "allowance", 0n);
  const plan = await f.actions.prepareFunding(f.client, f.deployment, 1n, f.organizer, pins);
  const call = f.actions.actionCall(plan.intent, f.deployment);
  assert.equal(call.chainId, 5042002);
  assert.equal(call.address, token);
  assert.equal(plan.intent.kind, "approve");
  assert.deepEqual(call.args, [f.request, 1000000000n]);
  assert.equal(f.simulations.length, 1);
  assert.throws(() => f.actions.parseActionIntent({ ...plan.intent, chainId: 31337 }, f.deployment));
  assert.throws(() => f.actions.actionCall({ ...plan.intent, chainId: 31337 }, f.deployment));
  f.manifest.publicWritesApproved = false;
  assert.equal(f.actions.parseActionIntent(plan.intent, f.deployment).chainId, 5042002);
  await assert.rejects(() => f.actions.recheckAction(f.client, f.deployment, plan.intent, pins));
  assert.equal(f.simulations.length, 1);
});

test("wrong runtime, missing provenance, reorg, slots or admin owner stop before financial simulation", async () => {
  for (const mutate of [
    (f) => { f.client.getCode = async () => "0x6001"; },
    (f) => { f.client.getStorageAt = undefined; },
    (f) => { f.client.getStorageAt = async () => toHex(999n, { size: 32 }); },
    (f) => { const read = f.client.readContract; f.client.readContract = (a) => a.functionName === "owner" ? address(99) : read(a); },
    (f) => { const read = f.client.getBlock; f.client.getBlock = (a) => a?.blockNumber === 10n ? { number: 10n, hash: hash(999), timestamp: 200n } : read(a); },
    (f) => { f.client.getChainId = async () => 31337; },
  ]) {
    const f = fixture(); mutate(f);
    await assert.rejects(() => f.create.prepareCreate(f.client, f.deployment, f.organizer, input, runtimeHash));
    assert.equal(f.simulations.length, 0);
  }
});

test("failed proofs are not cached; cached proofs still recheck current network and canonical header", async () => {
  const f = fixture(), original = f.client.getCode;
  f.client.getCode = async () => "0x";
  await assert.rejects(() => f.api.authenticateV4Release(f.client, f.deployment, 100n));
  f.client.getCode = original;
  await f.api.authenticateV4Release(f.client, f.deployment, 100n);
  let calls = 0;
  f.client.getChainId = async () => ++calls === 1 ? 5042002 : 31337;
  await assert.rejects(() => f.api.authenticateV4Release(f.client, f.deployment, 100n), /networks/);
  f.client.getChainId = async () => 5042002;
  let headers = 0;
  f.client.getBlock = async () => ({ number: 100n, hash: hash(++headers === 1 ? 100 : 999), timestamp: 200n });
  await assert.rejects(() => f.api.authenticateV4Release(f.client, f.deployment, 100n), /blocks/);
});

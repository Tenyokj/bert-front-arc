import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { encodeAbiParameters, encodeEventTopics, keccak256, toHex, zeroAddress } from "viem";
import { address, hash, v4Fixture } from "./fixtures/v4-read-fixture.mjs";

const require = createRequire(import.meta.url), cache = new Map();
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const exports = {}; cache.set(name, exports);
  const code = ts.transpileModule(read(`src/lib/${name}.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("exports", "require", code)(exports, (value) => value.startsWith("./v4-") ? load(value.slice(2)) : value.endsWith(".json") ? JSON.parse(read(`src/abi/v4/${value.split("/").at(-1)}`)) : require(value));
  return exports;
}
const api = load("v4-snapshot-create"), code = "0x60006000", pin = keccak256(code);
const pins = { registry: pin, token: pin, community: pin, origin: pin, factory: pin, implementation: pin };
function fixture() {
  const f = v4Fixture(), factory = address(44), implementation = address(45), reserve = address(46), helper = address(47), hub = address(48), membership = address(49), treasury = address(50);
  const form = { ...api.snapshotDefaults, name: "Snapshot Community", admins: f.organizer, validators: address(30) };
  const config = api.snapshotConfiguration(form, f.organizer, f.token, reserve);
  const configHash = api.snapshotConfigHash(api.decodeSnapshotConfiguration(config));
  f.set(f.origin, "factory", factory); f.set(f.origin, "snapshotDeployer", helper);
  f.set(f.treasury, "fundingPool", reserve); f.set(factory, "membershipModuleDeployer", helper);
  f.set(factory, "configHashByCommunityId", configHash);
  f.set(factory, "getCommunity", { creator: f.organizer, treasury, hub: zeroAddress, createdAt: 1n });
  f.set(hub, "creator", f.organizer); f.set(hub, "communityTreasury", treasury); f.set(hub, "configHash", configHash); f.set(hub, "membershipModule", membership);
  f.set(f.origin, "communityIdOf", 1n); f.set(f.origin, "membershipOf", membership);
  f.set(membership, "snapshotStartBlock", 100n); f.set(treasury, "communityHub", hub); f.set(factory, "isActiveCommunityTreasury", true);
  const transactions = new Map(), receipts = new Map(), simulations = [];
  f.client.getBlock = async (args) => { const n = args?.blockNumber ?? 200n; return { number: n, hash: hash(Number(n)), timestamp: 1000n }; };
  f.client.getStorageAt = async () => toHex(BigInt(implementation), { size: 32 });
  f.client.simulateContract = async (call) => { simulations.push(call); return {}; };
  f.client.getTransaction = async ({ hash }) => transactions.get(hash);
  f.client.getTransactionReceipt = async ({ hash }) => receipts.get(hash);
  async function mined(intent, reverted = false) {
    const call = api.snapshotCall(intent), txHash = hash(700 + receipts.size), eventName = { reserve: "CommunityTreasuryCreated", hub: "SnapshotHubDeployed", activate: "CommunityCreated" }[intent.step];
    const args = { communityId: 1n, creator: f.organizer, treasury, hub, membership, configHash, configurationHash: configHash, name: form.name, metadataURI: "" };
    const event = call.abi.find((v) => v.type === "event" && v.name === eventName);
    const nonindexed = event.inputs.filter((v) => !v.indexed);
    const log = { address: call.address, topics: encodeEventTopics({ abi: call.abi, eventName, args }), data: encodeAbiParameters(nonindexed, nonindexed.map((v) => args[v.name])) };
    transactions.set(txHash, { from: f.organizer, to: call.address, input: intent.data, value: 0n });
    receipts.set(txHash, { status: reverted ? "reverted" : "success", transactionHash: txHash, blockNumber: 100n, blockHash: hash(100), logs: reverted ? [] : [log] });
    if (!reverted && intent.step === "activate") f.set(factory, "getCommunity", { creator: f.organizer, treasury, hub, createdAt: 1n });
    return txHash;
  }
  return { ...f, factory, reserve, hub, treasury, membership, form, config, configHash, transactions, receipts, simulations, mined };
}

test("snapshot configuration preserves all 23 compiled fields, exact decimals and constructor limits", () => {
  const f = fixture(), config = api.decodeSnapshotConfiguration(f.config);
  assert.equal(Object.keys(config).length, 23);
  assert.equal(config.entryStakeUSDC, 10000000n);
  const restored = api.snapshotFormFromConfig(f.config);
  assert.equal(restored.name, f.form.name); assert.equal(restored.validators, f.form.validators);
  assert.equal(api.snapshotConfiguration(restored, f.organizer, f.token, f.reserve), f.config);
  assert.equal(api.snapshotConfigHash(config), f.configHash);
  for (const change of [{ validators: "" }, { validators: f.organizer }, { admins: `${f.organizer},${f.organizer}` }, { adminApprovalThreshold: "2" }, { entryStakeUSDC: "1e3" }, { voteMinStakeUSDC: "10001" }, { binaryRejectionFeeBps: "1001" }, { validatorRewardShareBps: "10000" }, { validatorProposalPointsThreshold: "0" }, { milestoneReviewDuration: "86399" }, { milestoneProofDuration: "0" }]) assert.throws(() => api.snapshotConfiguration({ ...f.form, ...change }, f.organizer, f.token, f.reserve));
  assert.throws(() => api.decodeSnapshotConfiguration(JSON.stringify({ ...JSON.parse(f.config), extra: "ignored" })));
});

test("three separately simulated steps preserve original calldata/config and prove origin activation without approvals", async () => {
  const f = fixture(), history = {};
  for (const step of ["reserve", "hub", "activate"]) {
    const plan = await api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, history, pins);
    assert.equal(plan.intent.step, step); assert.equal(plan.intent.config, f.config);
    const call = api.snapshotCall(plan.intent);
    assert.equal(call.address, step === "hub" ? f.origin : f.factory);
    assert(!("value" in call)); assert.notEqual(call.functionName, "approve");
    await api.recheckSnapshot(f.client, f.deployment, pins, plan, history);
    history[step] = await f.mined(plan.intent);
    const result = await api.recoverSnapshot(f.client, f.deployment, pins, plan.intent, history[step]);
    assert.equal(result.status, "confirmed"); assert.equal(result.id, 1n);
  }
  const before = f.simulations.length;
  const complete = await api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, history, pins);
  assert.equal(complete.active, true); assert.equal(complete.membership, f.membership);
  assert.equal(f.simulations.length, before);
});

test("wrong network, local implementation or origin pins, changed reserve and invalid roles fail before a reservation simulation", async () => {
  for (const mutate of [f => { f.deployment.chainId = 5042002; }, f => { f.client.getChainId = async () => 1; }, f => { f.client.getStorageAt = async () => "0x"; }, f => { f.client.getCode = async () => "0x6001"; }, f => { f.form.validatorApprovalThreshold = "2"; }]) {
    const f = fixture(); mutate(f);
    await assert.rejects(() => api.prepareSnapshot(f.client, f.deployment, f.organizer, f.form, {}, pins));
    assert.equal(f.simulations.length, 0);
  }
  const f = fixture(); f.set(f.deployment.treasury, "fundingPool", address(90));
  await assert.rejects(() => api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, {}, pins), /reserve/);
});

test("recovery is read-only and refuses foreign calldata, sender, value, missing events and reorgs", async () => {
  for (const mutate of [
    (f, tx) => { f.transactions.get(tx).from = address(90); },
    (f, tx) => { f.transactions.get(tx).input = "0x1234"; },
    (f, tx) => { f.transactions.get(tx).value = 1n; },
    (f, tx) => { f.receipts.get(tx).logs = []; },
    (f, tx) => { f.receipts.get(tx).blockHash = hash(999); },
  ]) {
    const f = fixture(), plan = await api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, {}, pins), txHash = await f.mined(plan.intent);
    mutate(f, txHash);
    await assert.rejects(() => api.recoverSnapshot(f.client, f.deployment, pins, plan.intent, txHash));
    assert.equal(f.simulations.length, 1);
  }
});

test("a matching reverted step is not success; altered journals and incomplete histories cannot advance", async () => {
  const f = fixture(), plan = await api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, {}, pins);
  const txHash = await f.mined(plan.intent, true);
  assert.deepEqual(await api.recoverSnapshot(f.client, f.deployment, pins, plan.intent, txHash), { status: "reverted" });
  for (const change of [{ chainId: 1 }, { id: "1" }, { data: "0x1234" }, { hub: f.hub }, { creator: zeroAddress }]) assert.throws(() => api.parseSnapshotIntent({ ...plan.intent, ...change }, f.deployment));
  await assert.rejects(() => api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, { hub: txHash }, pins), /incomplete/);
  await assert.rejects(() => api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, { reserve: txHash }, pins), /reverted/);
});

test("externally activated or changed identity cannot trigger a duplicate Hub deployment", async () => {
  const f = fixture(), plan = await api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, {}, pins), reserve = await f.mined(plan.intent);
  f.set(f.factory, "getCommunity", { creator: f.organizer, treasury: f.treasury, hub: f.hub, createdAt: 1n });
  await assert.rejects(() => api.prepareSnapshot(f.client, f.deployment, f.organizer, f.config, { reserve }, pins), /outside this journal/);
  assert.equal(f.simulations.length, 1);
});

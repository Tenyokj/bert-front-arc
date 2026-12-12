import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { encodeAbiParameters, encodeEventTopics, keccak256, zeroAddress } from "viem";
import { v4Fixture, address, hash } from "./fixtures/v4-read-fixture.mjs";

const require = createRequire(import.meta.url);
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const artifacts = JSON.parse(read("src/abi/v4/contracts.json"));
function load(name) {
  const exports = {};
  new Function("exports", "require", ts.transpileModule(read(`src/lib/${name}.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText)(exports, (value) => value.startsWith("./v4-") ? load(value.slice(2)) : value.endsWith("contracts.json") ? artifacts : require(value));
  return exports;
}
const api = load("v4-create");
const input = {
  title: "A precise local brief", requirements: "Deliver working code and reproducible acceptance tests.", budget: "1000.000001", mode: "Organizer", jurors: "",
  applicationHours: "168", selectionHours: "72", acceptanceWindow: "72", reviewWindow: "168", reviewGraceWindow: "48", correctionWindow: "168", nextMilestoneStartWindow: "72",
};
const pin = keccak256("0x60006000");
function fixture() {
  const f = v4Fixture();
  f.simulations = [];
  f.client.simulateContract = async (call) => { f.simulations.push(call); return {}; };
  return f;
}
async function prepared(f = fixture(), changes = {}) {
  return { f, plan: await api.prepareCreate(f.client, f.deployment, f.organizer, { ...input, ...changes }, pin) };
}

test("creation is local-only, requires an explicit reviewed runtime pin, and never derives trust from the RPC", async () => {
  for (const value of [undefined, "", hash(0), "0x123"]) assert.throws(() => api.creationRuntimePin(value));
  for (const chainId of [1, 5042002]) {
    const f = fixture(); f.deployment.chainId = chainId;
    await assert.rejects(() => api.prepareCreate(f.client, f.deployment, f.organizer, input, pin), /local-only/);
    assert.equal(f.simulations.length, 0);
  }
  const f = fixture();
  await assert.rejects(() => api.prepareCreate(f.client, f.deployment, f.organizer, input, hash(99)), /runtime/);
  assert.equal(f.simulations.length, 0);
});

test("preview keeps exact USDC precision, immutable 3% routing, full text and chain-time deadlines", async () => {
  const { f, plan } = await prepared();
  assert.equal(plan.terms.budget, 1000000001n);
  assert.equal(plan.terms.feeBps, 300n);
  assert.equal(plan.terms.feeReceiver, f.router);
  assert.equal(plan.terms.applicationDeadline, 200n + 168n * 3600n);
  assert.equal(plan.threshold, 0n);
  assert.equal(JSON.parse(plan.briefJson).requirements, input.requirements);
  assert.equal(f.simulations.length, 1);
  assert.equal(f.simulations[0].blockNumber, 100n);
  assert.equal(f.simulations[0].account, f.organizer);
  assert(!("value" in f.simulations[0]));
});

test("malformed amounts, text, windows and unsupported Community mode fail before simulation", async () => {
  for (const changes of [{ budget: "0" }, { budget: "1e3" }, { budget: "1.0000001" }, { budget: "-1" }, { budget: "0x10" }, { title: "a" }, { requirements: "too short" }, { mode: "Community" }, { reviewWindow: "0" }, { applicationHours: "2161" }, { selectionHours: "1.5" }]) {
    const f = fixture();
    await assert.rejects(() => api.prepareCreate(f.client, f.deployment, f.organizer, { ...input, ...changes }, pin));
    assert.equal(f.simulations.length, 0);
  }
});

test("Jury preview requires a complete unique nonconflicted roster and computes full-roster majority", async () => {
  const { plan } = await prepared(fixture(), { mode: "Jury", jurors: [address(30), address(31), address(32), address(33)].join(", ") });
  assert.equal(plan.threshold, 3n);
  for (const roster of [[address(30), address(31)], [address(30), address(30), address(32)], [zeroAddress, address(31), address(32)], [address(13), address(31), address(32)], [address(8), address(31), address(32)]]) {
    await assert.rejects(() => prepared(fixture(), { mode: "Jury", jurors: roster.join("\n") }));
  }
});

test("recheck rejects changed terms, expired deadlines, runtime and network changes without altering the preview", async () => {
  const { f, plan } = await prepared();
  await api.recheckCreate(f.client, f.deployment, plan, pin);
  const mutated = { ...plan, terms: { ...plan.terms, budget: 1n } };
  assert.throws(() => api.creationCall(mutated), /intent was changed/);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: plan.terms.applicationDeadline });
  await assert.rejects(() => api.recheckCreate(f.client, f.deployment, plan, pin), /expired/);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 200n });
  f.client.getChainId = async () => 5042002;
  await assert.rejects(() => api.recheckCreate(f.client, f.deployment, plan, pin), /network/);
});

test("saved journal is recovery-only and rejects changed chain, root, method or brief commitment", async () => {
  const { f, plan } = await prepared();
  const intent = api.intentFromPlan(plan);
  assert.deepEqual(api.parseCreateIntent(JSON.parse(JSON.stringify(intent)), f.deployment), intent);
  for (const changes of [{ chainId: 1 }, { registry: address(90) }, { data: "0x1234" }, { briefJson: "changed" }]) {
    assert.throws(() => api.parseCreateIntent({ ...intent, ...changes }, f.deployment));
  }
});

async function receiptFixture() {
  const { f, plan } = await prepared();
  f.set(f.request, "requestHash", hash(77));
  const transactionHash = hash(22);
  const transaction = { from: f.organizer, to: f.registry, input: plan.data, value: 0n };
  const log = { address: f.registry, topics: encodeEventTopics({ abi: api.createAbi, eventName: "RequestCreated", args: { requestId: 1n, request: f.request, organizer: f.organizer } }), data: encodeAbiParameters([{ type: "bytes32" }], [hash(77)]) };
  const receipt = { transactionHash, status: "success", blockNumber: 100n, blockHash: hash(1), logs: [log] };
  f.client.getTransaction = async () => transaction;
  f.client.getTransactionReceipt = async () => receipt;
  return { f, plan, transactionHash, transaction, receipt, log };
}

test("creation success is verified from exact call, original root event and the deployed child, not simulation prediction", async () => {
  const s = await receiptFixture();
  const result = await api.recoverCreation(s.f.client, s.f.deployment, api.intentFromPlan(s.plan), s.transactionHash, pin);
  assert.equal(result.status, "confirmed"); assert.equal(result.request, s.f.request); assert.equal(result.id, 1n);
  assert.equal(s.f.simulations.length, 1, "Recovery must not simulate/resubmit a new creation");
});

test("wrong transaction, event, child, reorg and reverted receipts cannot become successful creation", async () => {
  for (const mutate of [s => s.transaction.from = address(90), s => s.transaction.to = address(90), s => s.transaction.input = "0x1234", s => s.transaction.value = 1n, s => s.receipt.logs = [], s => s.receipt.logs.push(s.log), s => s.log.address = address(90), s => s.f.set(s.f.request, "registry", address(90)), s => s.receipt.blockHash = hash(90)]) {
    const s = await receiptFixture(); mutate(s);
    await assert.rejects(() => api.recoverCreation(s.f.client, s.f.deployment, api.intentFromPlan(s.plan), s.transactionHash, pin));
  }
  const s = await receiptFixture(); s.receipt.status = "reverted";
  assert.equal((await api.recoverCreation(s.f.client, s.f.deployment, api.intentFromPlan(s.plan), s.transactionHash, pin)).status, "reverted");
});

test("creation surface has no approvals, fund calls, manual nonce or automatic resubmission", () => {
  const source = read("src/components/v4/SponsoredCreate.tsx") + read("src/lib/v4-create.ts");
  assert.doesNotMatch(source, /functionName:\s*["'](?:approve|fund)["']|nonce\s*:|wallet_switchEthereumChain|setInterval/);
  assert.match(source, /Persist before opening the wallet/);
  assert.match(source, /unknown/);
});

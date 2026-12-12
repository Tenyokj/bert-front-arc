import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { decodeFunctionResult, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, keccak256, stringToHex } from "viem";
import { v4Fixture, address, hash } from "./fixtures/v4-read-fixture.mjs";

const require = createRequire(import.meta.url);
const source = (name) => readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8");
const artifacts = JSON.parse(readFileSync(new URL("../src/abi/v4/contracts.json", import.meta.url), "utf8"));
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const exports = {}; cache.set(name, exports);
  new Function("exports", "require", ts.transpileModule(source(name), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText)(exports, (value) => value.startsWith("./v4-") ? load(value.slice(2)) : value.endsWith("contracts.json") ? artifacts : require(value));
  return exports;
}
const api = load("v4-delivery"), tokenAbi = load("v4-actions").actionTokenAbi;
const pins = { registry: keccak256("0x60006000"), token: keccak256("0x60006000") };
const commit = (text) => keccak256(stringToHex(text));
const scheduleType = [{ type: "tuple[]", components: [{ name: "requirementsHash", type: "bytes32" }, { name: "grossAmount", type: "uint256" }, { name: "deliveryWindow", type: "uint256" }] }];

function fixture({ jury = false, status = 2 } = {}) {
  const f = v4Fixture({ delivered: true });
  const scheduleHash = keccak256(encodeAbiParameters(scheduleType, [f.milestones]));
  f.set(f.request, "getApplication", [f.executor, hash(4), hash(5), scheduleHash, 800000000n, false]);
  f.set(f.request, "reservedBudget", 0n); f.set(f.request, "deliveryRefundRecorded", 0n);
  f.set(f.request, "refundCredit", 200000000n);
  const terms = [f.token, f.router, 300n, hash(3), jury ? 1 : 0, 1000000000n, 300n, 400n, 100n, 100n, 100n, 100n, 100n];
  f.set(f.request, "getTerms", terms);
  for (const [fn, value] of Object.entries({ status, currentMilestone: 0n, reviewId: 0n, proofHash: hash(0), correctionUsed: false, reviewDueAt: 0n, reviewDeadline: 400n, nextMilestoneStartDeadline: 400n, acceptBy: 400n, configurationHash: hash(8), agreementHash: hash(5), approvedGross: 0n, earnedFee: 0n, remainingBudget: 800000000n, accounting: [800000000n, 800000000n, 0n, 0n, 0n], credits: 0n })) f.set(f.escrow, fn, value);
  for (const [fn, value] of Object.entries({ collectedFromEscrow: 0n, totalCollected: 0n, totalForwarded: 0n, pendingRevenue: 0n })) f.set(f.router, fn, value);
  if (jury) {
    f.set(f.escrow, "decisionAuthority", f.jury);
    for (const target of [f.jury, f.request]) { f.set(target, "jurorCount", 3n); f.set(target, "threshold", 2n); f.set(target, "jurorAt", (call) => address(20 + Number(call.args[0]))); }
    f.set(f.jury, "escrow", f.escrow); f.set(f.jury, "ballots", 0);
    f.set(f.jury, "tallies", [0n, 0n, hash(0), false]);
    f.set(f.jury, "policyHash", keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "address" }, { type: "bytes32" }, { type: "address[]" }, { type: "uint256" }], [31337n, f.jury, f.escrow, hash(8), [address(20), address(21), address(22)], 2n])));
  }
  f.simulations = [];
  f.client.simulateContract = async (call) => { f.simulations.push(call); return {}; };
  const original = f.client.readContract;
  f.client.readContract = async (call) => decodeFunctionResult({ abi: call.abi, functionName: call.functionName, data: encodeFunctionResult({ abi: call.abi, functionName: call.functionName, result: await original(call) }) });
  f.proof = JSON.stringify({ schema: "bert.v4.proof/1", request: f.request, escrow: f.escrow, milestone: "0", reviewId: "1", evidence: "Reproducible source, tests and a completed acceptance checklist." });
  f.review = () => { f.set(f.escrow, "status", 3); f.set(f.escrow, "reviewId", 1n); f.set(f.escrow, "proofHash", commit(f.proof)); };
  f.prepare = (kind, input = {}, actor = f.executor) => api.prepareDelivery(f.client, f.deployment, 1n, actor, pins, { kind, ...input });
  return f;
}
const reviewInput = (f, decision = "approve") => ({ proofDocument: f.proof, decision, reason: "The evidence matches the fixed acceptance criteria." });

test("proof preflight binds readable evidence to the exact escrow, stage and next monotonic review ID", async () => {
  const f = fixture(), plan = await f.prepare("delivery:proof", { evidence: JSON.parse(f.proof).evidence });
  const value = JSON.parse(plan.intent.document), call = api.deliveryCall(plan.intent);
  assert.equal(value.proof, f.proof); assert.deepEqual(call.args, [commit(f.proof)]);
  assert.equal(call.address, f.escrow); assert.equal(call.functionName, "submitProof");
  assert(!("value" in call)); assert(!("balance" in plan)); assert.equal(f.simulations.length, 1);
  await assert.rejects(() => f.prepare("delivery:proof", { evidence: "short" }));
  await assert.rejects(() => f.prepare("delivery:proof", { evidence: JSON.parse(f.proof).evidence }, f.organizer), /Only the executor/);
});

test("Organizer review verifies full proof, rejects wrong attempts and commits readable reasoning", async () => {
  const f = fixture(); f.review();
  const plan = await f.prepare("delivery:decide", reviewInput(f), f.organizer);
  assert.deepEqual(api.deliveryCall(plan.intent).args.slice(0, 3), [0n, 1n, 0]);
  assert.equal(plan.amount, 200000000n);
  for (const proofDocument of [f.proof.replace('"reviewId":"1"', '"reviewId":"2"'), f.proof.replace("completed", "incomplete"), "{}"]) await assert.rejects(() => f.prepare("delivery:decide", { ...reviewInput(f), proofDocument }, f.organizer));
  await assert.rejects(() => f.prepare("delivery:decide", reviewInput(f)), /Only the Organizer/);
  await assert.rejects(() => f.prepare("delivery:decide", { ...reviewInput(f), reason: "" }, f.organizer));
});

test("Jury review uses the original roster, majority, attempt-specific ballot and separate quorum execution", async () => {
  const f = fixture({ jury: true }); f.review();
  const p = await f.prepare("delivery:vote", reviewInput(f, "reject"), address(20));
  assert.equal(p.intent.target, f.jury); assert.equal(api.deliveryCall(p.intent).args[2], 1);
  await assert.rejects(() => f.prepare("delivery:execute", reviewInput(f)), /quorum/);
  await assert.rejects(() => f.prepare("delivery:vote", reviewInput(f)), /fixed Juror/);
  f.set(f.jury, "ballots", 1);
  await assert.rejects(() => f.prepare("delivery:vote", reviewInput(f), address(20)), /without a ballot/);
  f.set(f.jury, "tallies", [2n, 0n, hash(10), false]);
  assert.equal(api.deliveryCall((await f.prepare("delivery:execute", reviewInput(f))).intent).functionName, "executeDecision");
  f.set(f.jury, "jurorAt", address(20));
  await assert.rejects(() => api.readDelivery(f.client, f.deployment, 1n), /roster/);
});

test("fresh preview rejects changed attempts, correction state, network and either runtime pin", async () => {
  const f = fixture(); f.review();
  const plan = await f.prepare("delivery:decide", reviewInput(f), f.organizer);
  await api.recheckDelivery(f.client, f.deployment, plan, pins);
  f.set(f.escrow, "correctionUsed", true);
  await assert.rejects(() => api.recheckDelivery(f.client, f.deployment, plan, pins), /changed after preview/);
  for (const field of ["registry", "token"]) await assert.rejects(() => api.recheckDelivery(f.client, f.deployment, plan, { ...pins, [field]: hash(99) }), /runtime/);
  f.client.getChainId = async () => 5042002;
  await assert.rejects(() => api.recheckDelivery(f.client, f.deployment, plan, pins));
});

test("executor credit must be withdrawn before starting another stage; relayer cannot change its beneficiary", async () => {
  const f = fixture({ status: 4 }); f.set(f.escrow, "credits", (call) => call.args[0] === f.executor ? 194000000n : 0n);
  await assert.rejects(() => f.prepare("delivery:start"), /withdraw prior credit/);
  const plan = await f.prepare("delivery:withdraw", {}, address(90));
  assert.deepEqual(api.deliveryCall(plan.intent).args, [f.executor]); assert.equal(plan.amount, 194000000n);
  f.set(f.escrow, "credits", 0n);
  assert.equal(api.deliveryCall((await f.prepare("delivery:start")).intent).functionName, "startNextMilestone");
  await assert.rejects(() => f.prepare("delivery:start", {}, f.organizer));
});

test("exclusive expiry boundaries never auto-approve, and completed/terminated delivery cannot expire twice", async () => {
  for (const [status, deadline, reason] of [[1, "acceptBy", "1"], [2, "deliveryDeadline", "2"], [3, "reviewDeadline", "3"], [4, "nextMilestoneStartDeadline", "4"]]) {
    const f = fixture({ status }); f.set(f.escrow, deadline, 200n);
    const p = await f.prepare("delivery:expire");
    assert.equal(JSON.parse(p.intent.document).state.terminationReason, reason);
    assert.equal(api.deliveryCall(p.intent).functionName, "expire");
    if (status === 2) await assert.rejects(() => f.prepare("delivery:proof", { evidence: JSON.parse(f.proof).evidence }));
  }
  for (const status of [5, 6]) { const f = fixture({ status }); await assert.rejects(() => f.prepare("delivery:expire"), /No active/); }
});

test("refund collection excludes previously accepted gross and request withdrawals have a fixed organizer", async () => {
  const f = fixture({ status: 6 }); f.set(f.escrow, "approvedGross", 200000000n); f.set(f.escrow, "earnedFee", 6000000n); f.set(f.request, "deliveryRefundRecorded", 100000000n);
  assert.equal((await f.prepare("delivery:collectRefund")).amount, 500000000n);
  const p = await f.prepare("delivery:withdrawRefund", {}, address(90));
  assert.equal(JSON.parse(p.intent.document).state.payee, f.organizer); assert.deepEqual(api.deliveryCall(p.intent).args, []);
  f.set(f.request, "refundCredit", 0n);
  await assert.rejects(() => f.prepare("delivery:withdrawRefund"), /No recorded/);
});

test("fees collect only earned accepted-stage delta, and forwarding only recorded router pending, not donations", async () => {
  const f = fixture(); f.set(f.escrow, "approvedGross", 200000000n); f.set(f.escrow, "earnedFee", 6000000n); f.set(f.router, "collectedFromEscrow", 2000000n);
  assert.equal((await f.prepare("delivery:collectFee")).amount, 4000000n);
  await assert.rejects(() => f.prepare("delivery:forwardFee"), /donations/);
  f.set(f.router, "totalCollected", 6000000n); f.set(f.router, "totalForwarded", 1000000n); f.set(f.router, "pendingRevenue", 5000000n);
  const p = await f.prepare("delivery:forwardFee");
  assert.deepEqual(api.deliveryCall(p.intent).args, [5000000n]); assert.equal(JSON.parse(p.intent.document).state.payee, f.treasury);
  f.set(f.router, "pendingRevenue", 5000001n);
  await assert.rejects(() => f.prepare("delivery:forwardFee"), /inconsistent/);
});

function event(target, name, args) {
  const abi = name === "Transfer" ? tokenAbi : artifacts.contracts.SponsoredMilestoneEscrow;
  const definition = abi.find((e) => e.type === "event" && e.name === name), plain = definition.inputs.filter((i) => !i.indexed);
  return { address: target, topics: encodeEventTopics({ abi, eventName: name, args }), data: encodeAbiParameters(plain, plain.map((i) => args[i.name])) };
}
async function recovery(kind, decision = "approve", correction = false) {
  const f = fixture(); let input = {};
  if (kind === "delivery:proof") input = { evidence: JSON.parse(f.proof).evidence };
  if (kind === "delivery:decide") { f.review(); f.set(f.escrow, "correctionUsed", correction); input = reviewInput(f, decision); }
  if (kind === "delivery:withdraw") f.set(f.escrow, "credits", 194000000n);
  const plan = await f.prepare(kind, input, kind === "delivery:decide" ? f.organizer : f.executor), txHash = hash(22);
  const receipt = { transactionHash: txHash, blockNumber: 100n, blockHash: hash(1), status: "success", logs: [] };
  const transaction = { from: plan.intent.account, to: plan.intent.target, input: plan.intent.data, value: 0n };
  if (kind === "delivery:proof") receipt.logs = [event(f.escrow, "ProofSubmitted", { milestone: 0n, reviewId: 1n, proofHash: commit(f.proof), reviewDueAt: 300n, reviewDeadline: 400n })];
  if (kind === "delivery:withdraw") receipt.logs = [event(f.escrow, "CreditWithdrawn", { payee: f.executor, amount: 194000000n }), event(f.token, "Transfer", { from: f.escrow, to: f.executor, value: 194000000n })];
  if (kind === "delivery:decide") {
    receipt.logs = [event(f.escrow, "ReviewDecided", { milestone: 0n, reviewId: 1n, authority: f.organizer, decision: decision === "approve" ? 0 : 1, reasonHash: api.deliveryCall(plan.intent).args[3] })];
    if (decision === "approve") receipt.logs.push(event(f.escrow, "MilestoneApproved", { milestone: 0n, reviewId: 1n, gross: 200000000n, executorCredit: 194000000n, feeCredit: 6000000n }));
    else {
      receipt.logs.push(event(f.escrow, "ProofRejected", { milestone: 0n, reviewId: 1n, reasonHash: api.deliveryCall(plan.intent).args[3], terminal: correction }));
      receipt.logs.push(correction ? event(f.escrow, "OrderTerminated", { reason: 5, sponsorRefund: 800000000n }) : event(f.escrow, "CorrectionOpened", { milestone: 0n, deliveryDeadline: 400n }));
    }
  }
  f.client.getTransaction = async () => transaction; f.client.getTransactionReceipt = async () => receipt;
  const recover = () => api.recoverDelivery(f.client, f.deployment, plan.intent, txHash, pins);
  return { f, plan, receipt, transaction, recover };
}

test("read-only recovery confirms proof identity, genuine accepted credits and actual fixed-payee withdrawal", async () => {
  for (const kind of ["delivery:proof", "delivery:decide", "delivery:withdraw"]) {
    const s = await recovery(kind); assert.equal((await s.recover()).status, "confirmed"); assert.equal(s.f.simulations.length, 1);
  }
});

test("wrong transaction, event emitter, absent transfer, altered proof/reason and reorg never become confirmation", async () => {
  for (const kind of ["delivery:proof", "delivery:decide", "delivery:withdraw"]) {
    for (const mutate of [s => s.transaction.from = address(90), s => s.transaction.input = "0x1234", s => s.receipt.logs[0].address = address(90), s => s.receipt.blockHash = hash(90)]) {
      const s = await recovery(kind); mutate(s); await assert.rejects(s.recover);
    }
  }
  const s = await recovery("delivery:withdraw"); s.receipt.logs.pop(); await assert.rejects(s.recover, /USDC transfer/);
  const r = await recovery("delivery:decide"); r.plan.intent.document = r.plan.intent.document.replace("The evidence matches", "The evidence contradicts"); await assert.rejects(r.recover, /reason/);
  const p = await recovery("delivery:proof"); p.plan.intent.document = p.plan.intent.document.replaceAll("completed acceptance", "unverified acceptance"); await assert.rejects(p.recover, /proof text/);
});

test("a matching reverted receipt is not success and saved intents cannot cross deployment or methods", async () => {
  const s = await recovery("delivery:proof"); s.receipt.status = "reverted";
  assert.equal((await s.recover()).status, "reverted");
  assert.throws(() => api.parseDeliveryIntent({ ...s.plan.intent, chainId: 5042002 }, s.f.deployment));
  assert.throws(() => api.parseDeliveryIntent({ ...s.plan.intent, kind: "delivery:withdraw" }, s.f.deployment), /method/);
});

test("first rejection confirms one correction, second rejection confirms only unapproved refund, not payment", async () => {
  for (const correction of [false, true]) {
    const s = await recovery("delivery:decide", "reject", correction);
    assert.equal((await s.recover()).status, "confirmed");
    s.receipt.logs.pop();
    await assert.rejects(s.recover, correction ? /OrderTerminated/ : /CorrectionOpened/);
  }
});

test("unfunded and open contest expiry use distinct canonical deadlines; stale refund and revenue previews stop", async () => {
  for (const status of [0, 1]) {
    const f = fixture(); f.set(f.request, "status", status);
    f.set(f.request, "deliveryEscrow", address(0)); f.set(f.request, "selectedApplication", 0n); f.set(f.request, "applicationCount", 0n);
    await assert.rejects(() => f.prepare("delivery:expireRequest"), /not expired/);
    f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: status === 0 ? 300n : 400n });
    assert.equal(api.deliveryCall((await f.prepare("delivery:expireRequest")).intent).functionName, "expire");
  }
  const f = fixture(), plan = await f.prepare("delivery:withdrawRefund");
  f.set(f.request, "refundCredit", 199999999n);
  await assert.rejects(() => api.recheckDelivery(f.client, f.deployment, plan, pins), /changed after preview/);
});

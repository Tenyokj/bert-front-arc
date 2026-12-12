import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { decodeFunctionData, decodeFunctionResult, encodeAbiParameters, encodeEventTopics, encodeFunctionData, encodeFunctionResult, keccak256 } from "viem";
import { v4Fixture, address, hash } from "./fixtures/v4-read-fixture.mjs";

const require = createRequire(import.meta.url);
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const artifacts = JSON.parse(read("src/abi/v4/contracts.json"));
function load(name) {
  const exports = {};
  new Function("exports", "require", ts.transpileModule(read(`src/lib/${name}.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText)(exports, (value) => value.startsWith("./v4-") ? load(value.slice(2)) : value.endsWith("contracts.json") ? artifacts : require(value));
  return exports;
}
const api = load("v4-actions"), abi = artifacts.contracts.SponsoredRequest;
const pins = { registry: keccak256("0x60006000"), token: keccak256("0x60006000") };
const input = { approach: "Build a reproducible working implementation with tests.", agreement: "Acceptance follows the fixed brief and the stage checklist.", milestones: [
  { requirements: "Working proof of concept and integration tests", amount: "400", hours: "24" },
  { requirements: "Finished delivery with complete documentation", amount: "500", hours: "48" },
] };

test("milestone amounts trim only surrounding whitespace without rounding or accepting ambiguous notation", () => {
  for (const value of ["0.30", "\t0.30", " 0.30 ", "\u00a00.30\u00a0"]) assert.equal(api.milestoneAmount(value), 300000n);
  for (const value of ["", " ", "0", "-0.30", "+0.30", "0,30", "0. 30", "1e3", "0.3000001", "01.30", "0x10", "1\t2"]) assert.throws(() => api.milestoneAmount(value));
  const clean = api.applicationDocument(input, address(6), hash(3), 1000000000n);
  const pasted = api.applicationDocument({ ...input, milestones: input.milestones.map(stage => ({ ...stage, amount: `\t${stage.amount} ` })) }, address(6), hash(3), 1000000000n);
  assert.deepEqual(pasted, clean);
});
function fixture(status = 0, allowance = 0n) {
  const f = v4Fixture();
  f.set(f.request, "status", status); f.set(f.request, "applicationCount", 0n);
  f.set(f.token, "balanceOf", 2000000000n); f.set(f.token, "allowance", allowance);
  f.set(f.request, "applicationOf", 0n); f.set(f.request, "isJuror", false);
  f.set(f.registry, "escrowDeployer", address(40)); f.set(f.registry, "juryDeployer", address(41));
  f.simulations = [];
  f.client.simulateContract = async (call) => { f.simulations.push(call); return {}; };
  return f;
}

test("funding plans exact child approval, reset nonzero differences, and never auto-fund after approval", async () => {
  for (const [allowance, kind, amount] of [[0n, "approve", 1000000000n], [1n, "resetApproval", 0n], [2000000000n, "resetApproval", 0n], [1000000000n, "fund", 1000000000n]]) {
    const f = fixture(0, allowance);
    const p = await api.prepareFunding(f.client, f.deployment, 1n, f.organizer, pins);
    assert.equal(p.intent.kind, kind); assert.equal(p.amount, amount);
    const call = api.actionCall(p.intent, f.deployment);
    assert.equal(call.address, kind === "fund" ? f.request : f.token);
    if (kind !== "fund") assert.deepEqual(call.args, [f.request, amount]);
    assert.equal(f.simulations.length, 1);
    assert.equal(call.account, f.organizer); assert(!("value" in call));
  }
});

test("no funding preflight accepts public chain, wrong runtime, actor, expired state or insufficient tokens", async () => {
  for (const mutate of [f => f.deployment.chainId = 5042002, f => f.client.getChainId = async () => 1, f => f.set(f.token, "balanceOf", 1n), f => f.set(f.request, "status", 1), f => f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 300n })]) {
    const f = fixture(); mutate(f);
    await assert.rejects(() => api.prepareFunding(f.client, f.deployment, 1n, f.organizer, pins));
    assert.equal(f.simulations.length, 0);
  }
  const f = fixture();
  await assert.rejects(() => api.prepareFunding(f.client, f.deployment, 1n, f.executor, pins), /original organizer/);
  await assert.rejects(() => api.prepareFunding(f.client, f.deployment, 1n, f.organizer, { ...pins, token: hash(90) }), /runtime/);
});

test("allowance revocation remains available after expiry and when balance cannot fund the budget", async () => {
  const f = fixture(3, 5n); f.set(f.token, "balanceOf", 0n);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 999n });
  assert.equal((await api.prepareFunding(f.client, f.deployment, 1n, f.organizer, pins, true)).intent.kind, "resetApproval");
  f.set(f.token, "allowance", 0n);
  await assert.rejects(() => api.prepareFunding(f.client, f.deployment, 1n, f.organizer, pins, true), /no allowance/);
});

test("application document binds full texts, ordered milestones, exact amounts and gross ceiling", () => {
  const a = api.applicationDocument(input, address(6), hash(3), 1000000000n);
  assert.equal(a.price, 900000000n); assert.equal(a.milestones.length, 2);
  const b = api.applicationDocument({ ...input, milestones: [...input.milestones].reverse() }, address(6), hash(3), 1000000000n);
  assert.notEqual(a.scheduleHash, b.scheduleHash); assert.notEqual(a.agreementHash, b.agreementHash);
  assert.equal(JSON.parse(a.document).agreement.milestones[0].grossAmount, "400000000");
  for (const changes of [{ milestones: [] }, { milestones: Array(9).fill(input.milestones[0]) }, { approach: "short" }, { milestones: [{ ...input.milestones[0], amount: "1000.000001" }] }, { milestones: [{ ...input.milestones[0], hours: "2161" }] }, { milestones: [{ ...input.milestones[0], amount: "1e3" }] }, { milestones: [{ ...input.milestones[0], amount: "1.0000001" }] }]) assert.throws(() => api.applicationDocument({ ...input, ...changes }, address(6), hash(3), 1000000000n));
});

test("applicant gates reject existing/withdrawn slots, Jury and protocol conflicts, but do not assume payees cannot work", async () => {
  for (const [field, value] of [["applicationOf", 1n], ["isJuror", true], ["isJuror", 0n]]) {
    const f = fixture(1); f.set(f.request, field, value);
    await assert.rejects(() => api.prepareApplication(f.client, f.deployment, 1n, f.executor, pins, input));
  }
  const f = fixture(1);
  for (const actor of [f.organizer, f.router, f.token, f.registry, f.request, address(40), address(41)]) await assert.rejects(() => api.prepareApplication(f.client, f.deployment, 1n, actor, pins, input), /conflicts/);
  assert.equal((await api.prepareApplication(f.client, f.deployment, 1n, f.payee, pins, input)).intent.kind, "apply");
  f.set(f.request, "status", 0);
  await assert.rejects(() => api.prepareApplication(f.client, f.deployment, 1n, f.executor, pins, input), /not funded/);
});

test("every application preflight read exists in the real ABI and requires no token payment", async () => {
  const f = fixture(1), original = f.client.readContract;
  f.client.readContract = async (call) => decodeFunctionResult({ abi: call.abi, functionName: call.functionName, data: encodeFunctionResult({ abi: call.abi, functionName: call.functionName, result: await original(call) }) });
  const plan = await api.prepareApplication(f.client, f.deployment, 1n, f.executor, pins, input);
  const call = api.actionCall(plan.intent, f.deployment);
  assert.equal(call.address, f.request); assert.equal(call.functionName, "submitApplication");
  assert.equal(f.simulations.length, 1); assert(!("value" in call));
});

test("changed allowance or application slot invalidates the reviewed action instead of silently switching steps", async () => {
  const f = fixture(), plan = await api.prepareFunding(f.client, f.deployment, 1n, f.organizer, pins);
  f.set(f.token, "allowance", 1000000000n);
  await assert.rejects(() => api.recheckAction(f.client, f.deployment, plan, pins), /State or terms changed/);
  const g = fixture(1), application = await api.prepareApplication(g.client, g.deployment, 1n, g.executor, pins, input);
  await api.recheckAction(g.client, g.deployment, application, pins);
  g.set(g.request, "applicationOf", 1n);
  await assert.rejects(() => api.recheckAction(g.client, g.deployment, application, pins), /already used/);
});

async function recoveryFixture(kind) {
  const f = fixture(kind === "apply" ? 1 : 0, kind === "fund" ? 1000000000n : 0n);
  const plan = kind === "apply" ? await api.prepareApplication(f.client, f.deployment, 1n, f.executor, pins, input) : await api.prepareFunding(f.client, f.deployment, 1n, f.organizer, pins);
  const intent = plan.intent, call = api.actionCall(intent, f.deployment), transactionHash = hash(22);
  const receipt = { transactionHash, status: "success", blockNumber: 100n, blockHash: hash(1), logs: [] };
  const transaction = { from: intent.account, to: call.address, input: intent.data, value: 0n };
  const event = (target, abi, eventName, args, dataTypes, values) => ({ address: target, topics: encodeEventTopics({ abi, eventName, args }), data: encodeAbiParameters(dataTypes.map((type) => ({ type })), values) });
  if (kind === "approve") {
    f.set(f.token, "allowance", plan.amount);
    receipt.logs = [event(f.token, api.actionTokenAbi, "Approval", { owner: f.organizer, spender: f.request }, ["uint256"], [plan.amount])];
  } else if (kind === "fund") {
    f.set(f.request, "reservedBudget", plan.amount);
    receipt.logs = [event(f.request, abi, "RequestFunded", { organizer: f.organizer }, ["uint256"], [plan.amount]), event(f.token, api.actionTokenAbi, "Transfer", { from: f.organizer, to: f.request }, ["uint256"], [plan.amount])];
  } else {
    const a = api.applicationDocument(input, f.request, hash(3), plan.budget);
    f.set(f.request, "applicationOf", 1n);
    receipt.logs = [event(f.request, abi, "ApplicationSubmitted", { applicationId: 1n, executor: f.executor }, ["bytes32", "bytes32", "bytes32", "uint256"], [a.proposalHash, a.agreementHash, a.scheduleHash, a.price])];
  }
  f.client.getTransaction = async () => transaction; f.client.getTransactionReceipt = async () => receipt;
  return { f, plan, receipt, transaction, transactionHash };
}

test("approval, funding and application recovery prove exact original effects without sending or simulating again", async () => {
  for (const kind of ["approve", "fund", "apply"]) {
    const s = await recoveryFixture(kind);
    const result = await api.recoverAction(s.f.client, s.f.deployment, s.plan.intent, s.transactionHash, pins);
    assert.equal(result.status, "confirmed"); assert.equal(result.kind, kind);
    if (kind === "apply") assert.equal(result.applicationId, 1n);
    assert.equal(s.f.simulations.length, 1);
  }
});

test("wrong transaction, approval spender, missing Transfer, altered proposal and reorg never become confirmation", async () => {
  for (const kind of ["approve", "fund", "apply"]) {
    for (const mutate of [s => s.transaction.from = address(90), s => s.transaction.input = "0x1234", s => s.receipt.logs = [], s => s.receipt.blockHash = hash(90), s => s.f.set(s.f.registry, "requests", address(90))]) {
      const s = await recoveryFixture(kind); mutate(s);
      await assert.rejects(() => api.recoverAction(s.f.client, s.f.deployment, s.plan.intent, s.transactionHash, pins));
    }
  }
  const fund = await recoveryFixture("fund"); fund.receipt.logs.pop();
  await assert.rejects(() => api.recoverAction(fund.f.client, fund.f.deployment, fund.plan.intent, fund.transactionHash, pins), /actual token transfer/);
  const app = await recoveryFixture("apply"); app.plan.intent.document = app.plan.intent.document.replace("working", "broken");
  await assert.rejects(() => api.recoverAction(app.f.client, app.f.deployment, app.plan.intent, app.transactionHash, pins));
  const approve = await recoveryFixture("approve");
  approve.plan.intent.data = encodeFunctionData({ abi: api.actionTokenAbi, functionName: "approve", args: [address(90), 1000000000n] });
  assert.throws(() => api.parseActionIntent(approve.plan.intent, approve.f.deployment), /another spender/);
});

function contestFixture(mode = "Jury", awarded = false) {
  const f = fixture(awarded ? 2 : 1), original = f.client.readContract;
  const document = api.applicationDocument(input, f.request, hash(3), 1000000000n);
  const terms = [f.token, f.router, 300n, hash(3), mode === "Jury" ? 1 : 0, 1000000000n, 300n, 400n, 100n, 100n, 100n, 100n, 100n];
  f.set(f.request, "getTerms", terms); f.set(f.request, "applicationCount", 1n);
  const application = [f.executor, document.proposalHash, document.agreementHash, document.scheduleHash, document.price, false];
  f.set(f.request, "getApplication", application); f.set(f.request, "selectionVotes", 2n);
  f.set(f.request, "threshold", 2n); f.set(f.request, "selectionBallots", 0n); f.set(f.request, "isJuror", true);
  if (awarded) {
    f.set(f.request, "deliveryEscrow", f.escrow); f.set(f.request, "selectedApplication", 1n);
    f.set(f.escrow, "status", 1); f.set(f.escrow, "approvedGross", 0n); f.set(f.escrow, "earnedFee", 0n);
    f.set(f.escrow, "budget", document.price); f.set(f.escrow, "remainingBudget", document.price);
    f.set(f.escrow, "accounting", [document.price, document.price, 0n, 0n, 0n]);
    f.set(f.escrow, "milestoneCount", 2n); f.set(f.escrow, "decisionAuthority", mode === "Jury" ? f.jury : f.organizer);
    f.set(f.escrow, "configurationHash", hash(70)); f.set(f.escrow, "agreementHash", document.agreementHash);
    f.set(f.escrow, "acceptBy", 450n);
    for (const name of ["reviewWindow", "reviewGraceWindow", "correctionWindow", "nextMilestoneStartWindow"]) f.set(f.escrow, name, 100n);
  }
  f.client.readContract = async (call) => call.functionName === "getMilestone" && awarded ? document.milestones[Number(call.args[0])] : original(call);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 350n });
  return { ...f, document, terms, application, input: { kind: "vote", candidate: "1", reason: "The proposal meets our fixed acceptance checklist.", applicationDocument: document.document } };
}

test("contest pages are bounded, keep bigint IDs and report real ballots instead of inferred votes", async () => {
  const f = contestFixture(); f.set(f.request, "applicationCount", 2n ** 100n);
  f.set(f.request, "applicationOf", 7n);
  const result = await api.readContest(f.client, f.deployment, 1n, f.executor, 2n);
  assert.equal(result.candidates.length, 6); assert.equal(result.candidates[0].id, 2n ** 100n - 6n);
  assert.equal(result.threshold, 2n); assert.equal(result.ballot, 0n); assert.equal(result.juror, true);
  assert.equal(result.ownApplication, 7n, "The wallet's slot is read independently of the visible candidate page.");
  f.set(f.request, "getApplication", new Error("Record unavailable"));
  await assert.rejects(() => api.readContest(f.client, f.deployment, 1n), /Record unavailable/);
});

test("Organizer selection and Jury voting/execution are separate exact simulated calls", async () => {
  for (const [mode, kind] of [["Organizer", "select"], ["Jury", "vote"], ["Jury", "executeSelection"]]) {
    const f = contestFixture(mode), actor = mode === "Organizer" ? f.organizer : f.executor;
    const p = await api.prepareContest(f.client, f.deployment, 1n, actor, pins, { ...f.input, kind });
    assert.equal(p.intent.kind, kind); assert.equal(p.amount, 900000000n);
    assert.equal(api.actionCall(p.intent, f.deployment).address, f.request);
    assert.equal(f.simulations.length, 1);
    assert.equal(JSON.parse(p.intent.document).applicationDocument, f.document.document);
    assert(!("value" in api.actionCall(p.intent, f.deployment)));
  }
});

test("reject-all uses candidate zero without fabricating an application and still requires a reason", async () => {
  for (const kind of ["select", "vote", "executeSelection"]) {
    const f = contestFixture(kind === "select" ? "Organizer" : "Jury");
    const p = await api.prepareContest(f.client, f.deployment, 1n, f.organizer, pins, { ...f.input, kind, candidate: "0", applicationDocument: "" });
    assert.equal(p.amount, 0n); assert.equal(JSON.parse(p.intent.document).candidate, "0");
    assert.equal(JSON.parse(p.intent.document).applicationDocument, "");
  }
  const f = contestFixture();
  await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, candidate: "0", reason: "" }), /characters/);
});

test("selection rejects early/late, wrong actor/mode, prior ballot, insufficient quorum and withdrawn applicants", async () => {
  for (const mutate of [f => f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 299n }), f => f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 400n }), f => f.set(f.request, "isJuror", false), f => f.set(f.request, "selectionBallots", 2n), f => f.application[5] = true]) {
    const f = contestFixture(); mutate(f);
    await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, f.input));
    assert.equal(f.simulations.length, 0);
  }
  const f = contestFixture("Organizer");
  await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, kind: "select" }), /Only this Organizer/);
  await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.organizer, pins, f.input), /does not use Jury/);
  const g = contestFixture(); g.set(g.request, "selectionVotes", 1n);
  await assert.rejects(() => api.prepareContest(g.client, g.deployment, 1n, g.executor, pins, { ...g.input, kind: "executeSelection" }), /quorum/);
});

test("selection verifies readable exports, exact amounts and ordered stage commitments", async () => {
  const f = contestFixture();
  const exported = JSON.stringify({ intent: { document: f.document.document } });
  await api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, applicationDocument: exported });
  for (const document of [f.document.document.replace("working", "broken"), f.document.document.replace("400000000", "400000001"), "{}", "not json"]) {
    await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, applicationDocument: document }));
  }
  for (const candidate of ["01", "-1", "1e3", (2n ** 256n).toString(), "2"]) await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, candidate }));
});

test("withdrawal only belongs to the actual executor during intake; the permanent slot is not reset", async () => {
  const f = contestFixture(); f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 200n });
  const p = await api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, kind: "withdrawApplication" });
  assert.equal(api.actionCall(p.intent, f.deployment).functionName, "withdrawApplication");
  await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.organizer, pins, { ...f.input, kind: "withdrawApplication" }), /Only the applicant/);
  await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, kind: "withdrawApplication", candidate: "0", applicationDocument: "" }), /Only the applicant/);
});

test("acceptance targets the selected escrow and exact configuration, never another candidate or wallet", async () => {
  for (const kind of ["accept", "decline"]) {
    const f = contestFixture("Organizer", true);
    const p = await api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, kind, candidate: "0" });
    assert.equal(p.intent.escrow, f.escrow); assert.equal(api.actionCall(p.intent, f.deployment).address, f.escrow);
    assert.equal(JSON.parse(p.intent.document).candidate, "1");
    if (kind === "accept") assert.deepEqual(api.actionCall(p.intent, f.deployment).args, [hash(70)]);
    await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.organizer, pins, { ...f.input, kind }), /selected executor/);
  }
  const f = contestFixture("Organizer", true); f.set(f.escrow, "acceptBy", 350n);
  await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, kind: "accept" }), /deadline/);
  f.set(f.escrow, "acceptBy", 450n); f.set(f.escrow, "configurationHash", "bad");
  await assert.rejects(() => api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, kind: "accept" }), /commitment/);
});

test("fresh preflight invalidates a used ballot or changed acceptance configuration", async () => {
  const f = contestFixture(), p = await api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, f.input);
  await api.recheckAction(f.client, f.deployment, p, pins);
  f.set(f.request, "selectionBallots", 2n);
  await assert.rejects(() => api.recheckAction(f.client, f.deployment, p, pins), /prior ballot/);
  const g = contestFixture("Organizer", true), q = await api.prepareContest(g.client, g.deployment, 1n, g.executor, pins, { ...g.input, kind: "accept" });
  g.set(g.escrow, "configurationHash", hash(71));
  await assert.rejects(() => api.recheckAction(g.client, g.deployment, q, pins), /State or terms changed/);
});

test("contest preflight reads encode/decode against real compiled ABIs", async () => {
  for (const awarded of [false, true]) {
    const f = contestFixture("Jury", awarded), original = f.client.readContract;
    f.client.readContract = async (call) => decodeFunctionResult({ abi: call.abi, functionName: call.functionName, data: encodeFunctionResult({ abi: call.abi, functionName: call.functionName, result: await original(call) }) });
    await api.prepareContest(f.client, f.deployment, 1n, f.executor, pins, { ...f.input, kind: awarded ? "accept" : "vote" });
    await api.readContest(f.client, f.deployment, 1n, f.executor);
  }
});

async function contestRecovery(kind, rejectAll = false) {
  const f = contestFixture(kind === "select" ? "Organizer" : "Jury", kind === "accept" || kind === "decline");
  if (kind === "withdrawApplication") f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 200n });
  const actor = kind === "select" ? f.organizer : f.executor;
  const plan = await api.prepareContest(f.client, f.deployment, 1n, actor, pins, { ...f.input, kind, candidate: rejectAll ? "0" : "1", applicationDocument: rejectAll ? "" : f.document.document });
  const call = api.actionCall(plan.intent, f.deployment), txHash = hash(22);
  const tx = { from: actor, to: call.address, input: plan.intent.data, value: 0n };
  const receipt = { transactionHash: txHash, blockNumber: 100n, blockHash: hash(1), status: "success", logs: [] };
  const event = (target, abi, eventName, args, dataTypes, values) => ({ address: target, topics: encodeEventTopics({ abi, eventName, args }), data: encodeAbiParameters(dataTypes.map((type) => ({ type })), values) });
  const escrowAbi = artifacts.contracts.SponsoredMilestoneEscrow;
  const candidate = rejectAll ? 0n : 1n;
  if (kind === "vote") {
    receipt.logs = [event(f.request, abi, "SelectionVoteCast", { juror: actor, applicationId: candidate }, ["bytes32"], [call.args[1]])];
    f.set(f.request, "selectionBallots", candidate + 1n);
  } else if (kind === "withdrawApplication") {
    f.application[5] = true;
    receipt.logs = [event(f.request, abi, "ApplicationWithdrawn", { applicationId: candidate }, [], [])];
  } else if (kind === "select" || kind === "executeSelection") {
    receipt.logs = [event(f.request, abi, "SelectionDecided", { applicationId: candidate }, ["bytes32"], [kind === "select" ? call.args[1] : hash(61)])];
    if (rejectAll) {
      f.set(f.request, "status", 3); f.set(f.request, "selectedApplication", 0n);
      receipt.logs.push(event(f.request, abi, "RequestClosed", {}, ["uint256"], [1000000000n]));
    } else {
      f.set(f.request, "deliveryEscrow", f.escrow); f.set(f.request, "selectedApplication", candidate);
      f.set(f.escrow, "agreementHash", f.document.agreementHash); f.set(f.escrow, "budget", f.document.price);
      receipt.logs.push(event(f.request, abi, "RequestAwarded", { applicationId: candidate, escrow: f.escrow, policy: f.jury }, ["uint256"], [f.document.price]));
      receipt.logs.push(event(f.escrow, escrowAbi, "Funded", { sponsor: f.request }, ["uint256"], [f.document.price]));
      receipt.logs.push(event(f.token, api.actionTokenAbi, "Transfer", { from: f.request, to: f.escrow }, ["uint256"], [f.document.price]));
    }
  } else if (kind === "accept") {
    receipt.logs = [event(f.escrow, escrowAbi, "OrderAccepted", { executor: actor }, ["bytes32"], [f.document.agreementHash]), event(f.escrow, escrowAbi, "MilestoneStarted", { milestone: 0n }, ["uint256"], [1000n])];
  } else receipt.logs = [event(f.escrow, escrowAbi, "OrderTerminated", {}, ["uint8", "uint256"], [0, f.document.price])];
  f.client.getTransaction = async () => tx; f.client.getTransactionReceipt = async () => receipt;
  return { f, plan, tx, txHash, receipt };
}

test("contest recovery proves ballots, rejection, funded award and acceptance without resending", async () => {
  for (const [kind, rejectAll] of [["vote", false], ["vote", true], ["select", false], ["executeSelection", false], ["select", true], ["executeSelection", true], ["withdrawApplication", false], ["accept", false], ["decline", false]]) {
    const s = await contestRecovery(kind, rejectAll);
    const result = await api.recoverAction(s.f.client, s.f.deployment, s.plan.intent, s.txHash, pins);
    assert.equal(result.status, "confirmed"); assert.equal(result.applicationId, rejectAll ? 0n : 1n);
    assert.equal(s.f.simulations.length, 1, "Recovery must not simulate/resend");
  }
});

test("contest recovery rejects missing/wrong events, wrong escrow, value and changed saved text", async () => {
  for (const kind of ["vote", "select", "executeSelection", "withdrawApplication", "accept", "decline"]) {
    for (const mutate of [s => s.receipt.logs = [], s => s.tx.to = address(90), s => s.tx.value = 1n, s => s.receipt.blockHash = hash(90), s => s.plan.intent.document = s.plan.intent.document.replace("bert.v4.contest-intent/1", "other")]) {
      const s = await contestRecovery(kind); mutate(s);
      await assert.rejects(() => api.recoverAction(s.f.client, s.f.deployment, s.plan.intent, s.txHash, pins));
    }
  }
  const s = await contestRecovery("select"); s.receipt.logs.pop();
  await assert.rejects(() => api.recoverAction(s.f.client, s.f.deployment, s.plan.intent, s.txHash, pins), /Actual selected escrow funding/);
  const a = await contestRecovery("accept"); a.plan.intent.escrow = address(90);
  await assert.rejects(() => api.recoverAction(a.f.client, a.f.deployment, a.plan.intent, a.txHash, pins));
});

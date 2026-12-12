import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { decodeFunctionResult, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, keccak256, stringToHex } from "viem";
import { v4Fixture, address, hash } from "./fixtures/v4-read-fixture.mjs";

const require = createRequire(import.meta.url);
const artifacts = JSON.parse(readFileSync(new URL("../src/abi/v4/contracts.json", import.meta.url), "utf8"));
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const exports = {}; cache.set(name, exports);
  const source = readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8");
  new Function("exports", "require", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText)(exports, (value) => value.startsWith("./v4-") ? load(value.slice(2)) : value.endsWith("contracts.json") ? artifacts : require(value));
  return exports;
}
const api = load("v4-community"), tokenAbi = load("v4-actions").actionTokenAbi;
const creationApi = load("v4-community-create");
const pins = Object.fromEntries(["registry", "token", "community", "origin"].map((key) => [key, keccak256("0x60006000")]));
const commitment = (types, values) => keccak256(encodeAbiParameters(types.map((type) => ({ type })), values));
function fixture() {
  const f = v4Fixture({ community: true });
  const consent = address(30), membership = address(31);
  const admins = [address(20), address(21)];
  const approved = new Map(), nonces = new Map(admins.map((admin) => [admin, 1n])), approvalNonces = new Map();
  const conflictsHash = commitment(["address[]"], [[f.payee]]);
  const policyHash = commitment(["string", "uint256", "address", "address", "address", "address", "address", "uint256", "uint256", "bytes32", "bytes32"], ["BERT_V4_COMMUNITY_REQUEST_V1", 31337n, f.policy, f.communityRegistry, f.organizer, f.origin, f.hub, 50n, 8n, hash(99), conflictsHash]);
  const consentHash = commitment(["uint256", "address", "address", "address", "bytes32", "uint256", "uint256", "uint256"], [31337n, consent, f.hub, f.policy, policyHash, 50n, 250n, 2n]);
  for (const [fn, value] of Object.entries({ membership, consent, policyHash, reviewConflictHash: conflictsHash, originalPopulation: 8n, excludedPopulation: 0n, eligiblePopulation: 0n, threshold: 0n, electorateSealed: false, processedApplications: 0n, funded: false, excluded: false, selectionBallots: 0n, selectionVotes: 0n, selectionDigest: hash(40), isEligibleVoter: (call) => admins.includes(call.args[0]) })) f.set(f.policy, fn, value);
  f.set(f.origin, "membershipOf", membership);
  f.set(membership, "snapshotStartBlock", 10n); f.set(membership, "getPastEligibleMemberCount", 8n);
  f.set(membership, "getPastEligibleMember", (call) => admins.includes(call.args[0]));
  for (const [fn, value] of Object.entries({ community: f.hub, consumer: f.policy, requestCommitment: policyHash, snapshotBlock: 50n, expiresAt: 250n, requiredApprovals: 2n, consentHash, consumed: false,
    approved: (call) => approved.get(call.args[0]) ?? false, approvalRoleNonce: (call) => approvalNonces.get(call.args[0]) ?? 0n })) f.set(consent, fn, value);
  f.set(f.hub, "communityStatus", 0); f.set(f.hub, "adminApprovalThreshold", 2n);
  f.set(f.hub, "isAdminAccount", (call) => nonces.has(call.args[0])); f.set(f.hub, "adminRoleNonce", (call) => nonces.get(call.args[0]) ?? 0n);
  f.set(f.token, "balanceOf", 2000000000n); f.set(f.token, "allowance", 0n);
  f.set(f.request, "status", 0); f.set(f.request, "requestHash", hash(99)); f.set(f.request, "applicationOf", 0n);
  f.set(f.registry, "escrowDeployer", address(90)); f.set(f.registry, "juryDeployer", address(91));
  f.simulations = []; f.client.simulateContract = async (call) => { f.simulations.push(call); return {}; };
  const original = f.client.readContract;
  f.client.readContract = async (call) => decodeFunctionResult({ abi: call.abi, functionName: call.functionName, data: encodeFunctionResult({ abi: call.abi, functionName: call.functionName, result: await original(call) }) });
  const prepare = (kind, actor = f.organizer, extra = {}) => api.prepareCommunitySetup(f.client, f.deployment, 1n, actor, pins, { kind, approvers: admins.join("\n"), batch: "64", ...extra });
  const approveAll = () => { for (const admin of admins) { approved.set(admin, true); approvalNonces.set(admin, nonces.get(admin)); } };
  return { ...f, consent, membership, admins, approved, nonces, approvalNonces, prepare, approveAll, policyHash, consentHash };
}

test("Community setup authenticates full historical cohort and exact policy/consent/conflict commitments", async () => {
  const f = fixture(), s = await api.readCommunitySetup(f.client, f.deployment, 1n, f.admins[0]);
  assert.equal(s.row.mode, "Community"); assert.equal(s.original, 8n); assert.equal(s.required, 2n);
  assert.equal(s.row.request, f.request); assert.notEqual(s.row.organizer, f.policy);
  assert.equal(s.actorState.provisionalEligible, true); assert.equal(s.row.community.sealed, false);
  for (const [target, fn, value] of [[f.policy, "policyHash", hash(80)], [f.policy, "reviewConflictHash", hash(80)], [f.consent, "requestCommitment", hash(80)], [f.origin, "membershipOf", address(90)], [f.membership, "getPastEligibleMemberCount", 9n]]) {
    const g = fixture(); g.set(target, fn, value); await assert.rejects(() => api.readCommunitySetup(g.client, g.deployment, 1n));
  }
});

test("Admin consent is non-custodial, role-specific and duplicate/expired/paused/threshold-changed approvals fail", async () => {
  const f = fixture(), p = await f.prepare("approve", f.admins[0]);
  assert.equal(p.intent.target, f.consent); assert.equal(p.amount, 0n); assert.deepEqual(api.communityCall(p.intent).args, []);
  assert(!("value" in api.communityCall(p.intent)));
  await assert.rejects(() => f.prepare("approve"), /Current Admin/);
  for (const mutate of [g => g.approveAll(), g => g.set(g.hub, "communityStatus", 1), g => g.set(g.hub, "adminApprovalThreshold", 1n), g => g.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 250n })]) {
    const g = fixture(); mutate(g); await assert.rejects(() => g.prepare("approve", g.admins[0]));
  }
});

test("an Admin removed and readded needs fresh consent despite the old boolean; stale witness cannot fund", async () => {
  const f = fixture(); f.approveAll(); f.nonces.set(f.admins[0], 2n);
  await assert.rejects(() => f.prepare("funding"), /obsolete role-incarnation/);
  assert.equal((await f.prepare("approve", f.admins[0])).intent.kind, "community:approve");
  const p = await f.prepare("revoke", f.admins[0]); assert.equal(p.intent.kind, "community:revoke");
  f.set(f.consent, "consumed", true); f.set(f.policy, "funded", true);
  await assert.rejects(() => f.prepare("revoke", f.admins[0]), /No unused/);
});

test("sponsor funding uses exact policy spender, sorted current witness and separate reset/approval/funding calls", async () => {
  for (const [allowance, expected, amount] of [[5n, "community:reset", 0n], [0n, "community:allow", 1000000000n], [1000000000n, "community:fund", 1000000000n]]) {
    const f = fixture(); f.approveAll(); f.set(f.token, "allowance", allowance);
    const p = await f.prepare("funding", f.organizer, { approvers: [...f.admins].reverse().join(",") });
    assert.equal(p.intent.kind, expected); assert.equal(p.amount, amount);
    const call = api.communityCall(p.intent);
    assert.deepEqual(call.args, expected === "community:fund" ? [f.admins] : [f.policy, amount]);
    assert.equal(call.address, expected === "community:fund" ? f.policy : f.token); assert.equal(f.simulations.length, 1);
  }
});

test("funding refuses non-sponsor, missing/duplicate witnesses, low balance and every missing/wrong runtime pin", async () => {
  const f = fixture(); f.approveAll();
  await assert.rejects(() => f.prepare("funding", f.admins[0]), /original human sponsor/);
  for (const approvers of ["", f.admins[0], `${f.admins[0]},${f.admins[0]}`, `${f.admins[0]},${address(90)}`]) await assert.rejects(() => f.prepare("funding", f.organizer, { approvers }));
  for (const key of Object.keys(pins)) for (const value of [undefined, hash(99)]) await assert.rejects(() => api.prepareCommunitySetup(f.client, f.deployment, 1n, f.organizer, { ...pins, [key]: value }, { kind: "funding", approvers: f.admins.join(",") }));
  f.set(f.token, "balanceOf", 1n); await assert.rejects(() => f.prepare("funding"), /balance/);
});

test("allowance revocation remains available after consent expiry, unlike funding", async () => {
  const f = fixture(); f.set(f.token, "allowance", 5n); f.set(f.token, "balanceOf", 0n);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 999n });
  assert.equal((await f.prepare("revokeAllowance")).intent.kind, "community:reset");
  await assert.rejects(() => f.prepare("funding"), /cannot fund/);
});

test("applicant processing is bounded, follows closed intake, and never pretends provisional eligibility is a vote", async () => {
  const f = fixture(); f.set(f.policy, "funded", true); f.set(f.consent, "consumed", true); f.set(f.request, "status", 1);
  await assert.rejects(() => f.prepare("process"), /closed intake/);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 300n });
  const p = await f.prepare("process"); assert.deepEqual(api.communityCall(p.intent).args, [64n]);
  for (const batch of ["0", "65", "1e2", "-1"]) await assert.rejects(() => f.prepare("process", f.organizer, { batch }), /bounded batch/);
  assert.equal(JSON.parse(p.intent.document).state.processed, "0");
});

test("fresh review rejects Admin nonce, allowance and processing-cursor changes instead of silently changing steps", async () => {
  const f = fixture(); const p = await f.prepare("approve", f.admins[0]);
  await api.recheckCommunitySetup(f.client, f.deployment, p, pins);
  f.nonces.set(f.admins[0], 2n); await assert.rejects(() => api.recheckCommunitySetup(f.client, f.deployment, p, pins), /changed after preview/);
  const g = fixture(); g.approveAll(); const funding = await g.prepare("funding");
  g.set(g.token, "allowance", 1000000000n); await assert.rejects(() => api.recheckCommunitySetup(g.client, g.deployment, funding, pins), /changed after preview/);
  const h = fixture(); h.set(h.policy, "funded", true); h.set(h.consent, "consumed", true); h.set(h.request, "status", 1);
  h.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 300n });
  const processing = await h.prepare("process", h.organizer, { batch: "1" });
  h.set(h.policy, "processedApplications", 1n);
  await assert.rejects(() => api.recheckCommunitySetup(h.client, h.deployment, processing, pins), /changed after preview/);
});

function event(target, abi, name, args) {
  const definition = abi.find((e) => e.type === "event" && e.name === name), plain = definition.inputs.filter((i) => !i.indexed);
  return { address: target, topics: encodeEventTopics({ abi, eventName: name, args }), data: encodeAbiParameters(plain, plain.map((i) => args[i.name])) };
}
async function recovery(kind) {
  const f = fixture(); f.approveAll();
  if (kind === "approve") f.approved.set(f.admins[0], false);
  if (kind === "funding") f.set(f.token, "allowance", 1000000000n);
  const p = await f.prepare(kind, kind === "approve" ? f.admins[0] : f.organizer);
  const txHash = hash(22), receipt = { transactionHash: txHash, blockHash: hash(1), blockNumber: 100n, status: "success", logs: [] };
  const transaction = { from: p.intent.account, to: p.intent.target, input: p.intent.data, value: 0n };
  const consentAbi = artifacts.contracts.SponsoredCommunityConsent;
  if (kind === "approve") {
    f.approved.set(f.admins[0], true);
    receipt.logs = [event(f.consent, consentAbi, "CommunityConsentApproved", { admin: f.admins[0] })];
  } else {
    f.set(f.policy, "funded", true); f.set(f.consent, "consumed", true); f.set(f.request, "status", 1);
    receipt.logs = [event(f.consent, consentAbi, "CommunityConsentUsed", { consentHash: f.consentHash, currentApprovers: f.admins }), event(f.request, artifacts.contracts.SponsoredRequest, "RequestFunded", { organizer: f.policy, budget: 1000000000n }), event(f.token, tokenAbi, "Transfer", { from: f.organizer, to: f.policy, value: 1000000000n }), event(f.token, tokenAbi, "Transfer", { from: f.policy, to: f.request, value: 1000000000n })];
  }
  f.client.getTransaction = async () => transaction; f.client.getTransactionReceipt = async () => receipt;
  return { f, p, receipt, transaction, recover: () => api.recoverCommunitySetup(f.client, f.deployment, p.intent, txHash, pins) };
}

test("read-only recovery proves exact personal consent and both actual funding transfers without resending", async () => {
  for (const kind of ["approve", "funding"]) { const s = await recovery(kind); assert.equal((await s.recover()).status, "confirmed"); assert.equal(s.f.simulations.length, 1); }
});

test("wrong hash effects, missing transfers/consent, unrelated emitter, altered terms and reorg never confirm", async () => {
  for (const kind of ["approve", "funding"]) for (const mutate of [s => s.transaction.from = address(90), s => s.transaction.to = address(90), s => s.transaction.value = 1n, s => s.receipt.logs.shift(), s => s.receipt.blockHash = hash(90), s => s.p.intent.document = s.p.intent.document.replace(s.f.policyHash, hash(90))]) {
    const s = await recovery(kind); mutate(s); await assert.rejects(s.recover);
  }
  const s = await recovery("funding"); s.receipt.logs.pop(); await assert.rejects(s.recover, /budget transfer/);
  const g = await recovery("approve"); g.receipt.status = "reverted"; assert.equal((await g.recover()).status, "reverted");
});

test("processing recovery verifies the exact cursor, exclusion count and final sealed full-cohort quorum", async () => {
  const f = fixture(); f.set(f.policy, "funded", true); f.set(f.consent, "consumed", true); f.set(f.request, "status", 1);
  f.set(f.request, "applicationCount", 2n);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 300n });
  const p = await f.prepare("process");
  f.set(f.policy, "processedApplications", 2n); f.set(f.policy, "excludedPopulation", 1n);
  f.set(f.policy, "eligiblePopulation", 7n); f.set(f.policy, "threshold", 4n); f.set(f.policy, "electorateSealed", true);
  const abi = artifacts.contracts.SponsoredCommunityRequest;
  const progress = (excludedPopulation) => event(f.policy, abi, "ElectorateProgress", { processedApplications: 2n, excludedPopulation });
  const sealed = event(f.policy, abi, "ElectorateSealed", { eligiblePopulation: 7n, threshold: 4n });
  const receipt = { transactionHash: hash(22), blockHash: hash(1), blockNumber: 100n, status: "success", logs: [progress(1n), sealed] };
  f.client.getTransaction = async () => ({ from: p.intent.account, to: p.intent.target, input: p.intent.data, value: 0n });
  f.client.getTransactionReceipt = async () => receipt;
  const recover = () => api.recoverCommunitySetup(f.client, f.deployment, p.intent, hash(22), pins);
  assert.equal((await recover()).status, "confirmed");
  receipt.logs = [progress(0n), sealed]; await assert.rejects(recover, /exact next applicant batch/);
  receipt.logs = [progress(1n)]; await assert.rejects(recover, /ElectorateSealed/);
});

const draft = (f) => ({ title: "Independent Community work", requirements: "Deliver the agreed implementation and reproducible acceptance evidence.", budget: "1000", mode: "Organizer", jurors: "", hub: f.hub, snapshot: "50", consentHours: "1", applicationHours: "2", selectionHours: "1", acceptanceWindow: "1", reviewWindow: "1", reviewGraceWindow: "1", correctionWindow: "1", nextMilestoneStartWindow: "1" });
const preview = (f, input = draft(f), p = pins) => creationApi.prepareCommunityCreate(f.client, f.deployment, f.organizer, input, p);

test("Community creation commits a past full-cohort cutoff and separate consent; no token allowance or native value", async () => {
  const f = fixture(), p = await preview(f), call = creationApi.communityCreationCall(p);
  assert.equal(call.address, f.communityRegistry); assert.equal(p.context.population, "8"); assert.equal(p.context.initialEligible, "8");
  assert.equal(p.context.requiredAdmins, "2"); assert.equal(call.args[1], 50n); assert.equal(call.args[2], 3800n);
  assert.equal(call.args[3].mode, 2); assert.equal(p.terms.feeBps, 300n);
  assert(!("value" in call)); assert.equal(f.simulations.length, 1);
  assert.equal(f.simulations[0].functionName, "createRequest"); assert.equal(f.simulations[0].address, f.communityRegistry);
  assert.deepEqual(creationApi.parseCommunityCreation(creationApi.communityCreationIntent(p), f.deployment), creationApi.communityCreationIntent(p));
});

test("creation excludes historical sponsor/router/payees once; insufficient independent Members fail", async () => {
  const f = fixture(); f.set(f.membership, "getPastEligibleMember", (call) => [f.organizer, f.payee].includes(call.args[0]));
  assert.equal((await preview(f)).context.initialEligible, "6");
  f.set(f.membership, "getPastEligibleMemberCount", 4n);
  await assert.rejects(() => preview(f), /three independent/);
});

test("creation refuses current/future/pre-history cutoffs, unknown origins, paused Hubs, impossible quorum and stale consent windows", async () => {
  for (const snapshot of ["100", "101", "9", "1e2", "-1", "01"]) {
    const f = fixture(); await assert.rejects(() => preview(f, { ...draft(f), snapshot })); assert.equal(f.simulations.length, 0);
  }
  for (const mutate of [f => f.set(f.origin, "membershipOf", address(90)), f => f.set(f.hub, "communityStatus", 1), f => f.set(f.hub, "adminApprovalThreshold", 0n), f => f.set(f.hub, "adminApprovalThreshold", 65n)]) {
    const f = fixture(); mutate(f); await assert.rejects(() => preview(f));
  }
  for (const consentHours of ["0", "3", "2161", "1.5"]) { const f = fixture(); await assert.rejects(() => preview(f, { ...draft(f), consentHours })); }
  for (const key of Object.keys(pins)) { const f = fixture(); await assert.rejects(() => preview(f, draft(f), { ...pins, [key]: undefined })); }
  const f = fixture(); await assert.rejects(() => creationApi.prepareCommunityCreate(f.client, { ...f.deployment, chainId: 5042002 }, f.organizer, draft(f), pins), /local-only/);
});

test("Community creation fresh preflight rejects changed Admin quorum, provenance and expired fixed deadlines", async () => {
  const f = fixture(), p = await preview(f);
  await creationApi.recheckCommunityCreate(f.client, f.deployment, p, pins);
  f.set(f.hub, "adminApprovalThreshold", 3n);
  await assert.rejects(() => creationApi.recheckCommunityCreate(f.client, f.deployment, p, pins), /changed after preview/);
  f.set(f.hub, "adminApprovalThreshold", 2n);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 3800n });
  await assert.rejects(() => creationApi.recheckCommunityCreate(f.client, f.deployment, p, pins), /expired/);
});

async function creationRecovery() {
  const f = fixture(), p = await preview(f), c = p.context;
  f.set(f.request, "getTerms", { ...p.terms, mode: 0 }); f.set(f.request, "applicationCount", 0n);
  f.set(f.consent, "expiresAt", BigInt(c.expiresAt));
  f.set(f.consent, "consentHash", commitment(["uint256", "address", "address", "address", "bytes32", "uint256", "uint256", "uint256"], [31337n, f.consent, f.hub, f.policy, f.policyHash, 50n, BigInt(c.expiresAt), 2n]));
  const receipt = { transactionHash: hash(22), blockHash: hash(1), blockNumber: 100n, status: "success", logs: [event(f.communityRegistry, artifacts.contracts.SponsoredCommunityRequestRegistry, "CommunityRequestRegistered", { requestId: 1n, policy: f.policy, organizer: f.organizer })] };
  const transaction = { from: f.organizer, to: f.communityRegistry, input: p.data, value: 0n };
  f.client.getTransaction = async () => transaction; f.client.getTransactionReceipt = async () => receipt;
  return { f, p, receipt, transaction, recover: () => creationApi.recoverCommunityCreation(f.client, f.deployment, p, hash(22), pins) };
}

test("Community creation recovery checks actual policy, consent, full terms and human sponsor without a resend", async () => {
  const s = await creationRecovery(), result = await s.recover();
  assert.equal(result.status, "confirmed"); assert.equal(result.policy, s.f.policy); assert.equal(result.request, s.f.request);
  assert.equal(s.f.simulations.length, 1);
  for (const mutate of [v => v.transaction.from = address(90), v => v.transaction.to = v.f.registry, v => v.transaction.value = 1n, v => v.receipt.blockHash = hash(90), v => v.receipt.logs = [], v => v.p.context.requiredAdmins = "3", v => v.f.set(v.f.request, "getTerms", { ...v.p.terms, mode: 0, reviewWindow: 7200n })]) {
    const v = await creationRecovery(); mutate(v); await assert.rejects(v.recover);
  }
  const v = await creationRecovery(); v.receipt.status = "reverted"; assert.equal((await v.recover()).status, "reverted");
});

test("malformed or altered Community creation journal never becomes a valid retry", async () => {
  const f = fixture(), p = await preview(f);
  for (const mutate of [v => v.briefJson += " ", v => v.context.snapshot = "51", v => v.context.expiresAt = "999", v => v.chainId = 5042002, v => v.registry = f.registry]) {
    const value = structuredClone(p); mutate(value); assert.throws(() => creationApi.parseCommunityCreation(value, f.deployment));
  }
});

const applicationInput = { approach: "Build a reproducible server and provide its test evidence.", agreement: "Acceptance requires the agreed configuration, tests and reproducible delivery.", milestones: [{ requirements: "Working server and passing acceptance tests", amount: "400", hours: "24" }, { requirements: "Deployment instructions and final handover", amount: "400", hours: "48" }] };
function intake() {
  const f = fixture(); f.set(f.policy, "funded", true); f.set(f.consent, "consumed", true); f.set(f.request, "status", 1);
  return f;
}
const applicationPreview = (f, actor = f.admins[0], application = applicationInput) => f.prepare("apply", actor, { application });

test("Community applicant targets the real child with canonical milestones and no USDC allowance/payment", async () => {
  const f = intake(), p = await applicationPreview(f);
  const call = api.communityCall(p.intent);
  assert.equal(p.intent.target, f.request); assert.notEqual(p.intent.target, f.policy);
  assert.equal(call.functionName, "submitApplication"); assert.equal(p.amount, 800000000n); assert(!("value" in call));
  assert.equal(call.args[2].length, 2); assert.equal(f.simulations.length, 1);
  assert.equal(f.calls.filter((call) => call.functionName === "approve").length, 0);
  assert.equal(JSON.parse(JSON.parse(p.intent.document).input.document).agreement.milestones[1].grossAmount, "400000000");
  await api.recheckCommunitySetup(f.client, f.deployment, p, pins);
});

test("Community application validates exact budget/windows/full text and refuses used slots and closed intake", async () => {
  for (const application of [{ ...applicationInput, approach: "short" }, { ...applicationInput, milestones: [] }, { ...applicationInput, milestones: [{ ...applicationInput.milestones[0], amount: "1000.000001" }] }, { ...applicationInput, milestones: [{ ...applicationInput.milestones[0], amount: "1.0000001" }] }, { ...applicationInput, milestones: [{ ...applicationInput.milestones[0], hours: "0" }] }]) {
    const f = intake(); await assert.rejects(() => applicationPreview(f, f.admins[0], application)); assert.equal(f.simulations.length, 0);
  }
  const f = intake(); f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 300n });
  await assert.rejects(() => applicationPreview(f), /intake is closed/);
  const g = fixture(); await assert.rejects(() => applicationPreview(g), /not funded/);
  const h = intake(); h.set(h.request, "applicationOf", 1n); h.set(h.request, "getApplication", [h.admins[0], hash(4), hash(5), hash(6), 800000000n, true]);
  await assert.rejects(() => applicationPreview(h), /one application slot/);
});

test("historical Members and Treasury payees may apply but cannot be treated as independent reviewers; protocol targets cannot apply", async () => {
  const f = intake();
  assert.equal((await applicationPreview(f, f.admins[0])).intent.kind, "community:apply");
  assert.equal((await applicationPreview(f, f.payee)).intent.kind, "community:apply");
  assert.equal((await applicationPreview(f, f.organizer)).intent.kind, "community:apply");
  for (const actor of [f.policy, f.request, f.registry, f.communityRegistry, f.token, f.router, address(90), address(91)]) await assert.rejects(() => applicationPreview(f, actor), /Protocol contracts/);
  for (const key of Object.keys(pins)) await assert.rejects(() => api.prepareCommunitySetup(f.client, f.deployment, 1n, f.admins[0], { ...pins, [key]: undefined }, { kind: "apply", application: applicationInput }));
});

async function applicationRecovery(withdraw = false) {
  const f = intake(), actor = f.admins[0], submitted = await applicationPreview(f);
  const doc = JSON.parse(submitted.intent.document).input.document;
  const app = load("v4-actions").restoreApplication(doc, f.request, hash(3), 1000000000n);
  const record = [actor, app.proposalHash, app.agreementHash, app.scheduleHash, app.price, false];
  f.set(f.request, "applicationOf", (call) => call.args[0] === actor ? 1n : 0n);
  f.set(f.request, "getApplication", record); f.set(f.request, "getApplicationMilestones", app.milestones);
  const p = withdraw ? await f.prepare("withdraw", actor) : submitted;
  const abi = artifacts.contracts.SponsoredRequest;
  const receipt = { transactionHash: hash(22), blockHash: hash(1), blockNumber: 100n, status: "success", logs: [withdraw ? event(f.request, abi, "ApplicationWithdrawn", { applicationId: 1n }) : event(f.request, abi, "ApplicationSubmitted", { applicationId: 1n, executor: actor, proposalHash: app.proposalHash, agreementHash: app.agreementHash, scheduleHash: app.scheduleHash, price: app.price })] };
  if (withdraw) record[5] = true;
  const transaction = { from: actor, to: f.request, input: p.intent.data, value: 0n };
  f.client.getTransaction = async () => transaction; f.client.getTransactionReceipt = async () => receipt;
  return { f, p, receipt, record, transaction, recover: () => api.recoverCommunitySetup(f.client, f.deployment, p.intent, hash(22), pins) };
}

test("application recovery proves actual owner, slot, complete ordered schedule and exact event without a resend", async () => {
  const s = await applicationRecovery(); assert.equal((await s.recover()).applicationId, 1n); assert.equal(s.f.simulations.length, 1);
  for (const mutate of [s => s.record[0] = address(50), s => s.record[1] = hash(50), s => s.receipt.logs = [], s => s.transaction.value = 1n, s => s.transaction.to = s.f.policy, s => s.f.set(s.f.request, "getApplicationMilestones", [])]) {
    const g = await applicationRecovery(); mutate(g); await assert.rejects(g.recover);
  }
  const g = await applicationRecovery(); g.receipt.status = "reverted"; assert.equal((await g.recover()).status, "reverted");
});

test("withdrawal resolves only this wallet's original slot, preserving its commitments and used-slot status", async () => {
  const s = await applicationRecovery(true), call = api.communityCall(s.p.intent);
  assert.equal(call.address, s.f.request); assert.deepEqual(call.args, [1n]);
  assert.equal((await s.recover()).status, "confirmed");
  await assert.rejects(() => s.f.prepare("withdraw", s.f.admins[0]), /No active personal/);
  await assert.rejects(() => applicationPreview(s.f), /one application slot/);
  for (const mutate of [s => s.record[5] = false, s => s.record[3] = hash(60), s => s.receipt.logs = []]) {
    const g = await applicationRecovery(true); mutate(g); await assert.rejects(g.recover);
  }
});

test("a competing application or withdrawal after preview invalidates the shared Community intent", async () => {
  const s = await applicationRecovery();
  await assert.rejects(() => api.recheckCommunitySetup(s.f.client, s.f.deployment, s.p, pins), /one application slot/);
  const g = await applicationRecovery(true);
  await assert.rejects(() => api.recheckCommunitySetup(g.f.client, g.f.deployment, g.p, pins), /No active personal/);
});

function selection(awarded = false) {
  const f = intake();
  const app = load("v4-actions").applicationDocument(applicationInput, f.request, hash(3), 1000000000n);
  const record = [f.executor, app.proposalHash, app.agreementHash, app.scheduleHash, app.price, false];
  f.set(f.request, "getApplication", record); f.set(f.request, "selectionVotes", 0n);
  f.set(f.request, "getApplicationMilestones", app.milestones);
  f.set(f.policy, "electorateSealed", true); f.set(f.policy, "eligiblePopulation", 7n);
  f.set(f.policy, "excludedPopulation", 1n); f.set(f.policy, "threshold", 4n); f.set(f.policy, "processedApplications", 1n);
  f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 300n });
  const decision = (kind, actor = f.admins[0], extra = {}) => f.prepare(kind, actor, { candidate: "1", reason: "The proposed solution meets the fixed acceptance criteria.", document: app.document, ...extra });
  if (awarded) {
    f.set(f.request, "status", 2); f.set(f.request, "selectedApplication", 1n); f.set(f.request, "deliveryEscrow", f.escrow);
    f.set(f.escrow, "status", 1); f.set(f.escrow, "approvedGross", 0n); f.set(f.escrow, "earnedFee", 0n);
    f.set(f.escrow, "remainingBudget", app.price); f.set(f.escrow, "milestoneCount", 2n);
    f.set(f.escrow, "accounting", [app.price, app.price, 0n, 0n, 0n]);
    f.set(f.escrow, "configurationHash", hash(70)); f.set(f.escrow, "agreementHash", app.agreementHash);
    for (const fn of ["acceptBy", "reviewWindow", "reviewGraceWindow", "correctionWindow", "nextMilestoneStartWindow"]) f.set(f.escrow, fn, 450n);
    f.milestones.splice(0, f.milestones.length, ...app.milestones.map(m => [m.requirementsHash, m.grossAmount, m.deliveryWindow]));
  }
  return { ...f, app, record, decision };
}

test("Member selection targets only the ownerless policy; full-roster quorum execution is separate", async () => {
  const f = selection(), p = await f.decision("vote");
  assert.equal(p.intent.target, f.policy); assert.equal(api.communityCall(p.intent).functionName, "castSelectionVote");
  assert.equal(p.amount, 800000000n); assert(!("value" in api.communityCall(p.intent)));
  await assert.rejects(() => f.decision("executeSelection"), /quorum/);
  f.set(f.policy, "selectionVotes", 4n);
  assert.equal((await f.decision("executeSelection", address(90))).intent.target, f.policy);
  await assert.rejects(() => f.decision("vote", f.organizer), /non-conflicted historical/);
});

test("Community voting fails closed for unsealed/paused/deadline/prior ballot/withdrawn/sponsor or mismatched agreement", async () => {
  for (const mutate of [f => { f.set(f.policy, "electorateSealed", false); f.set(f.policy, "eligiblePopulation", 0n); f.set(f.policy, "threshold", 0n); }, f => f.set(f.hub, "communityStatus", 1), f => f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp: 400n }), f => f.set(f.policy, "selectionBallots", 2n), f => f.record[5] = true, f => f.record[0] = f.organizer, f => f.record[1] = hash(99)]) {
    const f = selection(); mutate(f); await assert.rejects(() => f.decision("vote")); assert.equal(f.simulations.length, 0);
  }
  const f = selection();
  for (const candidate of ["01", "-1", "1e2", "2", (2n ** 256n).toString()]) await assert.rejects(() => f.decision("vote", f.admins[0], { candidate }));
  const reject = await f.decision("vote", f.admins[0], { candidate: "0", document: "" });
  assert.equal(api.communityCall(reject.intent).args[0], 0n);
});

test("Community application pages use policy tallies, preserve bigint IDs and reject unavailable or overpopulation votes", async () => {
  const f = selection(); f.set(f.policy, "selectionVotes", 3n);
  const page = await api.readCommunityContest(f.client, f.deployment, 1n, f.admins[0], 99999999999999999n);
  assert.equal(page.page, 1n); assert.equal(page.candidates[0].votes, 3n); assert.equal(page.candidates[0].id, 1n);
  f.set(f.policy, "selectionVotes", 8n); await assert.rejects(() => api.readCommunityContest(f.client, f.deployment, 1n), /exceeds|Unknown/);
  f.set(f.policy, "selectionVotes", new Error("RPC unavailable")); await assert.rejects(() => api.readCommunityContest(f.client, f.deployment, 1n), /unavailable/);
});

test("Community agreement acceptance resolves actual selected escrow, exact configuration and complete milestones", async () => {
  const f = selection(true), p = await f.decision("accept", f.executor, { candidate: "999" });
  assert.equal(p.intent.target, f.escrow); assert.deepEqual(api.communityCall(p.intent).args, [hash(70)]);
  await api.recheckCommunitySetup(f.client, f.deployment, p, pins);
  f.set(f.escrow, "configurationHash", hash(71)); await assert.rejects(() => api.recheckCommunitySetup(f.client, f.deployment, p, pins), /changed after preview/);
  const g = selection(true); await assert.rejects(() => g.decision("accept", g.organizer), /selected executor/);
  g.set(g.escrow, "acceptBy", 300n); await assert.rejects(() => g.decision("accept", g.executor), /deadline/);
  assert.equal((await g.decision("decline", g.executor)).intent.kind, "community:decline");
});

async function selectionRecovery(kind, reject = false) {
  const f = selection(kind === "accept" || kind === "decline");
  if (kind === "executeSelection") f.set(f.policy, "selectionVotes", 4n);
  const p = await f.decision(kind, kind === "accept" || kind === "decline" ? f.executor : f.admins[0], reject ? { candidate: "0", document: "" } : {});
  const state = JSON.parse(p.intent.document).state, candidate = reject ? 0n : 1n;
  const requestAbi = artifacts.contracts.SponsoredRequest, policyAbi = artifacts.contracts.SponsoredCommunityRequest, escrowAbi = artifacts.contracts.SponsoredMilestoneEscrow;
  const receipt = { transactionHash: hash(22), blockHash: hash(1), blockNumber: 100n, status: "success", logs: [] };
  if (kind === "vote") {
    f.set(f.policy, "selectionBallots", candidate + 1n);
    receipt.logs = [event(f.policy, policyAbi, "CommunitySelectionVote", { voter: f.admins[0], applicationId: candidate, reasonHash: state.reasonHash })];
  } else if (kind === "executeSelection") {
    const decisionHash = commitment(["bytes32", "uint256", "uint256", "bytes32"], [f.policyHash, candidate, 4n, hash(40)]);
    receipt.logs = [event(f.policy, policyAbi, "CommunitySelectionExecuted", { applicationId: candidate, decisionHash }), event(f.request, requestAbi, "SelectionDecided", { applicationId: candidate, reasonHash: decisionHash })];
    if (reject) {
      f.set(f.request, "status", 3);
      receipt.logs.push(event(f.request, requestAbi, "RequestClosed", { refund: 1000000000n }));
    } else {
      f.set(f.request, "status", 2); f.set(f.request, "selectedApplication", 1n); f.set(f.request, "deliveryEscrow", f.escrow);
      f.set(f.escrow, "status", 1); f.set(f.escrow, "approvedGross", 0n); f.set(f.escrow, "earnedFee", 0n); f.set(f.escrow, "agreementHash", f.app.agreementHash);
      f.set(f.escrow, "milestoneCount", 2n);
      f.milestones.splice(0, f.milestones.length, ...f.app.milestones.map(m => [m.requirementsHash, m.grossAmount, m.deliveryWindow]));
      receipt.logs.push(event(f.request, requestAbi, "RequestAwarded", { applicationId: 1n, escrow: f.escrow, policy: f.policy, price: f.app.price }), event(f.token, tokenAbi, "Transfer", { from: f.request, to: f.escrow, value: f.app.price }), event(f.escrow, escrowAbi, "Funded", { sponsor: f.request, grossBudget: f.app.price }));
    }
  } else if (kind === "accept") {
    receipt.logs = [event(f.escrow, escrowAbi, "OrderAccepted", { executor: f.executor, agreementHash: f.app.agreementHash }), event(f.escrow, escrowAbi, "MilestoneStarted", { milestone: 0n, deliveryDeadline: 900n })];
    f.set(f.escrow, "status", 2);
  } else {
    receipt.logs = [event(f.escrow, escrowAbi, "OrderTerminated", { reason: 0, sponsorRefund: f.app.price })];
    f.set(f.escrow, "status", 6);
  }
  const transaction = { from: p.intent.account, to: p.intent.target, input: p.intent.data, value: 0n };
  f.client.getTransaction = async () => transaction; f.client.getTransactionReceipt = async () => receipt;
  return { f, p, receipt, transaction, recover: () => api.recoverCommunitySetup(f.client, f.deployment, p.intent, hash(22), pins) };
}

test("Community selection recovery proves exact policy ballot and rejects unrelated sender, emitter, reason, receipt or prior intent", async () => {
  const s = await selectionRecovery("vote"); assert.equal((await s.recover()).status, "confirmed");
  for (const mutate of [s => s.transaction.to = s.f.request, s => s.transaction.from = s.f.executor, s => s.receipt.logs = [], s => s.receipt.logs[0].address = s.f.request, s => s.f.set(s.f.policy, "selectionBallots", 0n), s => s.receipt.blockHash = hash(77), s => s.transaction.value = 1n, s => s.p.intent.document = s.p.intent.document.replace("The proposed solution", "A changed decision")]) {
    const s = await selectionRecovery("vote"); mutate(s); await assert.rejects(s.recover);
  }
});

test("Community award recovery proves quorum event, child decision and actual escrow funding, including reject-all", async () => {
  for (const reject of [false, true]) {
    const s = await selectionRecovery("executeSelection", reject); assert.equal((await s.recover()).status, "confirmed");
  }
  for (const mutate of [s => s.receipt.logs.shift(), s => s.receipt.logs.pop(), s => s.f.set(s.f.escrow, "agreementHash", hash(77)), s => s.f.set(s.f.escrow, "executor", s.f.organizer), s => s.f.milestones.reverse(), s => s.p.intent.document = s.p.intent.document.replace('"votes":"4"', '"votes":"3"')]) {
    const s = await selectionRecovery("executeSelection"); mutate(s); await assert.rejects(s.recover);
  }
});

test("Community accept/decline recovery verifies selected executor, fixed config and actual first-stage start or refund credit", async () => {
  for (const kind of ["accept", "decline"]) {
    const s = await selectionRecovery(kind); assert.equal((await s.recover()).status, "confirmed");
    for (const mutate of [s => s.receipt.logs = [], s => s.transaction.from = s.f.organizer, s => s.transaction.to = s.f.policy, s => s.f.set(s.f.escrow, "configurationHash", hash(90))]) {
      const s = await selectionRecovery(kind); mutate(s); await assert.rejects(s.recover);
    }
  }
});

test("Member preflight invalidates changed ballots, quorum/digest or application commitments before wallet", async () => {
  const f = selection(), vote = await f.decision("vote");
  f.set(f.policy, "selectionBallots", 2n); await assert.rejects(() => api.recheckCommunitySetup(f.client, f.deployment, vote, pins), /vote once/);
  const g = selection(); g.set(g.policy, "selectionVotes", 4n); const execute = await g.decision("executeSelection");
  g.set(g.policy, "selectionDigest", hash(99)); await assert.rejects(() => api.recheckCommunitySetup(g.client, g.deployment, execute, pins), /changed after preview/);
});

const deliveryApi = load("v4-delivery");
const commitText = (value) => keccak256(stringToHex(value));
function communityDelivery(status = 2) {
  const f = selection(true);
  for (const [fn, value] of Object.entries({ status, currentMilestone: 0n, reviewId: 0n, proofHash: hash(0), correctionUsed: false, deliveryDeadline: 600n, reviewDueAt: 600n, reviewDeadline: 700n, nextMilestoneStartDeadline: 600n, credits: 0n })) f.set(f.escrow, fn, value);
  f.set(f.request, "reservedBudget", 0n); f.set(f.request, "deliveryRefundRecorded", 0n); f.set(f.request, "refundCredit", 200000000n);
  f.set(f.registry, "requests", (call) => call.args[0] === 9n ? f.request : address(99));
  for (const [fn, value] of Object.entries({ collectedFromEscrow: 0n, totalCollected: 0n, totalForwarded: 0n, pendingRevenue: 0n })) f.set(f.router, fn, value);
  f.set(f.policy, "organizerRefundEntitlement", 200000000n); f.set(f.policy, "refundedToOrganizer", 0n);
  f.set(f.policy, "tallies", [0n, 0n, hash(0), false]); f.set(f.policy, "milestoneBallots", 0);
  const proof = JSON.stringify({ schema: "bert.v4.proof/1", request: f.request, escrow: f.escrow, milestone: "0", reviewId: "1", evidence: "Reproducible server implementation, tests and acceptance evidence." });
  const review = () => { f.set(f.escrow, "status", 3); f.set(f.escrow, "reviewId", 1n); f.set(f.escrow, "proofHash", commitText(proof)); };
  const prepare = (kind, input = {}, actor = f.admins[0], runtimePins = pins) => deliveryApi.prepareDelivery(f.client, f.deployment, 1n, actor, runtimePins, { kind, ...input }, "community");
  const input = { proofDocument: proof, decision: "approve", reason: "The evidence matches the exact agreed acceptance checklist." };
  return { ...f, proof, review, prepare, input };
}

test("Community proof uses the shared kernel but Member review uses only the historical policy", async () => {
  const f = communityDelivery();
  const proof = await f.prepare("delivery:proof", { evidence: JSON.parse(f.proof).evidence }, f.executor);
  assert.equal(proof.intent.directory, "community"); assert.equal(proof.intent.target, f.escrow); assert.equal(JSON.parse(proof.intent.document).proof, f.proof);
  f.review(); const vote = await f.prepare("delivery:vote", f.input);
  assert.equal(vote.intent.target, f.policy); assert.equal(deliveryApi.deliveryCall(vote.intent).functionName, "castMilestoneVote");
  await assert.rejects(() => f.prepare("delivery:decide", f.input, f.organizer), /Only the Organizer/);
  await assert.rejects(() => f.prepare("delivery:vote", f.input, f.executor), /without a ballot/);
  for (const key of Object.keys(pins)) await assert.rejects(() => f.prepare("delivery:vote", f.input, f.admins[0], { ...pins, [key]: undefined }));
});

test("Community review enforces Active full-cohort quorum, one ballot per attempt, and exact proof identity", async () => {
  const f = communityDelivery(); f.review();
  await assert.rejects(() => f.prepare("delivery:execute", f.input), /quorum/);
  for (const proofDocument of [f.proof.replace('"reviewId":"1"', '"reviewId":"2"'), f.proof.replace("Reproducible", "Wrong evidence"), "{}"]) await assert.rejects(() => f.prepare("delivery:vote", { ...f.input, proofDocument }));
  f.set(f.policy, "milestoneBallots", 1); await assert.rejects(() => f.prepare("delivery:vote", f.input), /without a ballot/);
  f.set(f.policy, "milestoneBallots", 0); f.set(f.policy, "tallies", [4n, 0n, hash(80), false]);
  assert.equal(deliveryApi.deliveryCall((await f.prepare("delivery:execute", f.input, address(90))).intent).functionName, "executeMilestoneDecision");
  f.set(f.hub, "communityStatus", 1); await assert.rejects(() => f.prepare("delivery:execute", f.input), /Active/);
  f.set(f.escrow, "credits", (call) => call.args[0] === f.executor ? 100000000n : 0n);
  assert.equal((await f.prepare("delivery:withdraw")).amount, 100000000n, "A paused Hub must not freeze vested credit");
});

test("Community refunds use cumulative original-sponsor entitlement, including funds already relayed to policy", async () => {
  const f = communityDelivery(); f.set(f.request, "refundCredit", 0n);
  f.set(f.policy, "refundedToOrganizer", 50000000n);
  const p = await f.prepare("delivery:withdrawRefund", {}, address(90));
  assert.equal(p.amount, 150000000n); assert.equal(p.intent.target, f.policy);
  assert.equal(deliveryApi.deliveryCall(p.intent).functionName, "withdrawOrganizerRefund");
  assert.deepEqual(deliveryApi.deliveryCall(p.intent).args, []);
  assert.equal(JSON.parse(p.intent.document).state.payee, f.organizer);
  f.set(f.policy, "refundedToOrganizer", 200000000n); await assert.rejects(() => f.prepare("delivery:withdrawRefund"), /No recorded/);
  f.set(f.policy, "refundedToOrganizer", 200000001n); await assert.rejects(() => deliveryApi.readDelivery(f.client, f.deployment, 1n, undefined, "community"), /inconsistent/);
});

test("Community fee collection resolves the exact separate revenue ID, never assumes the Community ID", async () => {
  const f = communityDelivery(4); f.set(f.escrow, "approvedGross", 400000000n); f.set(f.escrow, "earnedFee", 12000000n);
  await assert.rejects(() => f.prepare("delivery:collectFee"));
  await assert.rejects(() => f.prepare("delivery:collectFee", { revenueRequestId: "1" }), /actual child/);
  const p = await f.prepare("delivery:collectFee", { revenueRequestId: "9" });
  assert.equal(p.intent.requestId, "1"); assert.deepEqual(deliveryApi.deliveryCall(p.intent).args, [9n]); assert.equal(p.amount, 12000000n);
});

test("Community preflight invalidates changed review quorum, deadline, correction and sponsor refund", async () => {
  const f = communityDelivery(); f.review(); f.set(f.policy, "tallies", [4n, 0n, hash(80), false]);
  const p = await f.prepare("delivery:execute", f.input);
  await deliveryApi.recheckDelivery(f.client, f.deployment, p, pins);
  f.set(f.policy, "tallies", [5n, 0n, hash(81), false]); await assert.rejects(() => deliveryApi.recheckDelivery(f.client, f.deployment, p, pins), /changed after preview/);
  const g = communityDelivery(), refund = await g.prepare("delivery:withdrawRefund");
  g.set(g.policy, "refundedToOrganizer", 1n); await assert.rejects(() => deliveryApi.recheckDelivery(g.client, g.deployment, refund, pins), /changed after preview/);
  for (const mutate of [g => g.set(g.escrow, "reviewId", 2n), g => g.set(g.escrow, "correctionUsed", true), g => g.set(g.escrow, "reviewDeadline", 300n)]) {
    const g = communityDelivery(); g.review(); const vote = await g.prepare("delivery:vote", g.input); mutate(g);
    await assert.rejects(() => deliveryApi.recheckDelivery(g.client, g.deployment, vote, pins));
  }
});

async function communityDeliveryRecovery(kind, decision = "approve", terminal = false) {
  const f = communityDelivery();
  if (["delivery:vote", "delivery:execute"].includes(kind)) { f.review(); f.set(f.escrow, "correctionUsed", terminal); }
  if (kind === "delivery:execute") f.set(f.policy, "tallies", decision === "approve" ? [4n, 0n, hash(80), false] : [0n, 4n, hash(80), false]);
  if (kind === "delivery:withdraw") f.set(f.escrow, "credits", (call) => call.args[0] === f.executor ? 388000000n : 0n);
  if (kind === "delivery:collectFee") { f.set(f.escrow, "approvedGross", 400000000n); f.set(f.escrow, "earnedFee", 12000000n); }
  const p = await f.prepare(kind, { ...f.input, decision, revenueRequestId: "9", evidence: JSON.parse(f.proof).evidence }, kind === "delivery:proof" ? f.executor : f.admins[0]);
  const state = JSON.parse(p.intent.document).state, abi = artifacts.contracts.SponsoredMilestoneEscrow, policyAbi = artifacts.contracts.SponsoredCommunityRequest;
  const receipt = { transactionHash: hash(22), blockHash: hash(1), blockNumber: 100n, status: "success", logs: [] };
  const call = deliveryApi.deliveryCall(p.intent), result = decision === "approve" ? 0 : 1;
  if (kind === "delivery:proof") {
    f.review(); receipt.logs = [event(f.escrow, abi, "ProofSubmitted", { milestone: 0n, reviewId: 1n, proofHash: commitText(f.proof), reviewDueAt: 600n, reviewDeadline: 700n })];
  } else if (kind === "delivery:vote") {
    f.set(f.policy, "milestoneBallots", result + 1);
    receipt.logs = [event(f.policy, policyAbi, "CommunityMilestoneVote", { voter: f.admins[0], reviewId: 1n, decision: result, reasonHash: call.args[3] })];
  } else if (kind === "delivery:execute") {
    const decisionHash = commitment(["bytes32", "address", "uint256", "uint256", "bytes32", "uint8", "uint256", "uint256", "bytes32"], [f.policyHash, f.escrow, 0n, 1n, commitText(f.proof), result, decision === "approve" ? 4n : 0n, decision === "approve" ? 0n : 4n, hash(80)]);
    receipt.logs = [event(f.policy, policyAbi, "CommunityMilestoneExecuted", { reviewId: 1n, decision: result, decisionHash }), event(f.escrow, abi, "ReviewDecided", { milestone: 0n, reviewId: 1n, decision: result, reasonHash: decisionHash, authority: f.policy })];
    if (result === 0) {
      f.set(f.escrow, "status", 4); f.set(f.escrow, "approvedGross", 400000000n); f.set(f.escrow, "earnedFee", 12000000n);
      receipt.logs.push(event(f.escrow, abi, "MilestoneApproved", { milestone: 0n, reviewId: 1n, gross: 400000000n, executorCredit: 388000000n, feeCredit: 12000000n }));
    } else {
      receipt.logs.push(event(f.escrow, abi, "ProofRejected", { milestone: 0n, reviewId: 1n, reasonHash: decisionHash, terminal }));
      if (terminal) { f.set(f.escrow, "status", 6); receipt.logs.push(event(f.escrow, abi, "OrderTerminated", { reason: 5, sponsorRefund: 800000000n })); }
      else { f.set(f.escrow, "status", 2); receipt.logs.push(event(f.escrow, abi, "CorrectionOpened", { milestone: 0n, deliveryDeadline: 900n })); }
    }
  } else if (kind === "delivery:withdrawRefund") {
    f.set(f.policy, "refundedToOrganizer", 200000000n);
    receipt.logs = [event(f.policy, policyAbi, "OrganizerRefundWithdrawn", { organizer: f.organizer, amount: 200000000n }), event(f.token, tokenAbi, "Transfer", { from: f.policy, to: f.organizer, value: 200000000n })];
  } else if (kind === "delivery:withdraw") {
    f.set(f.escrow, "credits", 0n);
    receipt.logs = [event(f.escrow, abi, "CreditWithdrawn", { payee: f.executor, amount: 388000000n }), event(f.token, tokenAbi, "Transfer", { from: f.escrow, to: f.executor, value: 388000000n })];
  } else {
    f.set(f.router, "collectedFromEscrow", 12000000n);
    receipt.logs = [event(f.router, artifacts.contracts.SponsoredFeeRouter, "SponsoredFeeCollected", { requestId: 9n, request: f.request, escrow: f.escrow, amount: 12000000n })];
  }
  const transaction = { from: p.intent.account, to: p.intent.target, input: p.intent.data, value: 0n };
  f.client.getTransaction = async () => transaction; f.client.getTransactionReceipt = async () => receipt;
  return { f, p, receipt, transaction, state, recover: () => deliveryApi.recoverDelivery(f.client, f.deployment, p.intent, hash(22), pins) };
}

test("Community delivery receipt recovery proves exact proof and historical Member ballot, without resending", async () => {
  for (const kind of ["delivery:proof", "delivery:vote"]) {
    const s = await communityDeliveryRecovery(kind); assert.equal((await s.recover()).status, "confirmed");
    for (const mutate of [s => s.transaction.from = address(90), s => s.transaction.value = 1n, s => s.receipt.logs = [], s => s.receipt.blockHash = hash(99), s => s.p.intent.policy = s.f.request]) {
      const s = await communityDeliveryRecovery(kind); mutate(s); await assert.rejects(s.recover);
    }
  }
});

test("Community quorum execution verifies the aggregate proof decision, vested credits and one correction/terminal refund", async () => {
  for (const [decision, terminal] of [["approve", false], ["reject", false], ["reject", true]]) {
    const s = await communityDeliveryRecovery("delivery:execute", decision, terminal); assert.equal((await s.recover()).status, "confirmed");
  }
  for (const mutate of [s => s.receipt.logs.shift(), s => s.receipt.logs.pop(), s => s.p.intent.document = s.p.intent.document.replace('"approvals":"4"', '"approvals":"3"'), s => s.f.set(s.f.escrow, "proofHash", hash(99)), s => s.receipt.logs[0].address = s.f.jury]) {
    const s = await communityDeliveryRecovery("delivery:execute"); mutate(s); await assert.rejects(s.recover);
  }
});

test("Community recovery proves actual fixed-payee executor and human sponsor transfers and exact fee source ID", async () => {
  for (const kind of ["delivery:withdraw", "delivery:withdrawRefund", "delivery:collectFee"]) {
    const s = await communityDeliveryRecovery(kind); assert.equal((await s.recover()).status, "confirmed");
    for (const mutate of [s => s.receipt.logs.pop(), s => s.transaction.to = address(90), s => s.transaction.value = 1n]) {
      const s = await communityDeliveryRecovery(kind); mutate(s); await assert.rejects(s.recover);
    }
  }
  const fee = await communityDeliveryRecovery("delivery:collectFee"); fee.f.set(fee.f.registry, "requests", address(90)); await assert.rejects(fee.recover);
  const refund = await communityDeliveryRecovery("delivery:withdrawRefund"); refund.f.set(refund.f.policy, "refundedToOrganizer", 0n); await assert.rejects(refund.recover);
});

test("Community expiry and vested credits remain available during Hub pause; settled delivery cannot expire twice", async () => {
  for (const [status, deadline] of [[1, "acceptBy"], [2, "deliveryDeadline"], [3, "reviewDeadline"], [4, "nextMilestoneStartDeadline"]]) {
    const f = communityDelivery(status); f.set(f.hub, "communityStatus", 1); f.set(f.escrow, deadline, 300n);
    assert.equal(deliveryApi.deliveryCall((await f.prepare("delivery:expire")).intent).functionName, "expire");
  }
  for (const status of [5, 6]) { const f = communityDelivery(status); await assert.rejects(() => f.prepare("delivery:expire"), /No active/); }
});

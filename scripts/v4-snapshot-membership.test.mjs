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
const api = load("v4-snapshot-membership"), snapshots = load("v4-snapshot-create");
const pin = keccak256("0x60006000"), pins = { registry: pin, token: pin, community: pin, origin: pin, factory: pin, implementation: pin };
function fixture() {
  const f = v4Fixture(), factory = address(44), implementation = address(45), reserve = address(46), helper = address(47), membership = address(49), treasury = address(50), verifier = address(51);
  const set = (target, values) => { for (const [fn, value] of Object.entries(values)) f.set(target, fn, value); };
  set(f.origin, { factory, snapshotDeployer: helper, communityIdOf: 2n, membershipOf: membership });
  f.set(f.treasury, "fundingPool", reserve);
  set(factory, { membershipModuleDeployer: helper, getCommunity: { creator: address(52), hub: f.hub, treasury, createdAt: 1n }, configHashByCommunityId: hash(4), isActiveCommunityTreasury: true });
  set(f.hub, { creator: address(52), communityTreasury: treasury, membershipModule: membership, configHash: hash(4), communityStatus: 0, communityTime: 1000n, isAdminAccount: false, isValidatorAccount: false,
    getMember: { active: false, joinedAt: 0n, exitRequestedAt: 0n, membershipStake: 0n, proposalPoints: 0n } });
  set(membership, { hub: f.hub, treasury, snapshotStartBlock: 1n, humanVerifier: verifier, entryStakeUSDC: 10n, membershipExitCooldown: 100n });
  set(treasury, { communityHub: f.hub, usdc: f.token }); set(verifier, { isVerifiedHuman: true });
  set(f.token, { balanceOf: 100n, allowance: 0n });
  const simulations = [], receipts = new Map(), transactions = new Map();
  f.client.getBlock = async (args) => ({ number: args?.blockNumber ?? 100n, hash: hash(100), timestamp: 1000n });
  f.client.getStorageAt = async () => toHex(BigInt(implementation), { size: 32 });
  f.client.simulateContract = async (call) => { simulations.push(call); return {}; };
  f.client.getTransaction = async ({ hash }) => transactions.get(hash);
  f.client.getTransactionReceipt = async ({ hash }) => receipts.get(hash);
  const active = (exitRequestedAt = 0n) => f.set(f.hub, "getMember", { active: true, joinedAt: 900n, exitRequestedAt, membershipStake: 10n, proposalPoints: 0n });
  function log(abi, target, name, args) {
    const event = abi.find((v) => v.type === "event" && v.name === name), fields = event.inputs.filter((v) => !v.indexed);
    return { address: target, topics: encodeEventTopics({ abi, eventName: name, args }), data: encodeAbiParameters(fields, fields.map((v) => args[v.name])) };
  }
  function mined(intent, reverted = false) {
    const call = api.membershipCall(intent), txHash = hash(700 + receipts.size), amount = BigInt(intent.amount), logs = [];
    if (!reverted) {
      if (intent.kind === "approve" || intent.kind === "revoke") {
        f.set(f.token, "allowance", amount);
        logs.push(log(load("v4-actions").actionTokenAbi, f.token, "Approval", { owner: f.organizer, spender: treasury, value: amount }));
      } else {
        if (intent.kind === "join") active();
        if (intent.kind === "requestExit") active(1000n);
        if (intent.kind === "finalizeExit") f.set(f.hub, "getMember", { active: false, joinedAt: 0n, exitRequestedAt: 0n, membershipStake: 0n, proposalPoints: 0n });
        const eventName = { join: "MemberJoined", requestExit: "MembershipExitRequested", finalizeExit: "MembershipExited" }[intent.kind];
        logs.push(log(snapshots.snapshotAbis.CommunityMembershipSnapshotModule, membership, eventName, { member: f.organizer, stake: amount, availableAt: 1100n }));
        if (intent.kind !== "requestExit") logs.push(log(load("v4-actions").actionTokenAbi, f.token, "Transfer", { from: intent.kind === "join" ? f.organizer : treasury, to: intent.kind === "join" ? treasury : f.organizer, value: amount }));
      }
    }
    transactions.set(txHash, { from: f.organizer, to: call.address, input: intent.data, value: 0n });
    receipts.set(txHash, { status: reverted ? "reverted" : "success", transactionHash: txHash, blockNumber: 100n, blockHash: hash(100), logs });
    return txHash;
  }
  return { ...f, factory, membership, treasury, verifier, active, simulations, receipts, transactions, mined };
}

test("snapshot Member entry uses exact Treasury approval, separate join, explicit revoke and canonical effect recovery", async () => {
  const f = fixture();
  for (const kind of ["approve", "revoke", "approve", "join", "requestExit", "finalizeExit"]) {
    if (kind === "finalizeExit") f.set(f.hub, "communityTime", 1100n);
    const plan = await api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, kind);
    const call = api.membershipCall(plan.intent);
    assert.equal(call.address, ["approve", "revoke"].includes(kind) ? f.token : f.hub);
    assert(!("value" in call)); assert.equal(call.chainId, 31337);
    if (kind === "approve") assert.deepEqual(call.args, [f.treasury, 10n]);
    await api.recheckMembership(f.client, f.deployment, pins, plan);
    const tx = f.mined(plan.intent), before = f.simulations.length;
    assert.equal((await api.recoverMembership(f.client, f.deployment, pins, plan.intent, tx)).status, "confirmed");
    assert.equal(f.simulations.length, before, "Recovery did not simulate/resend");
  }
});

test("untrusted Hub/origin, unactivated Treasury, changed module/token, wrong chain and unavailable reads fail before wallet", async () => {
  for (const mutate of [f => f.set(f.origin, "communityIdOf", 0n), f => f.set(f.factory, "isActiveCommunityTreasury", false), f => f.set(f.hub, "membershipModule", address(90)), f => f.set(f.treasury, "usdc", address(90)), f => { f.client.getChainId = async () => 1; }, f => f.set(f.verifier, "isVerifiedHuman", undefined)]) {
    const f = fixture(); mutate(f);
    await assert.rejects(() => api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "approve"));
    assert.equal(f.simulations.length, 0);
  }
  const f = fixture(); f.deployment.chainId = 5042002;
  await assert.rejects(() => api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "approve"));
});

test("verification, governance conflicts, balance, membership and exact allowance checks precede approval/join", async () => {
  for (const [kind, mutate] of [["approve", f => f.set(f.verifier, "isVerifiedHuman", false)], ["approve", f => f.set(f.hub, "isAdminAccount", true)], ["approve", f => f.set(f.hub, "isValidatorAccount", true)], ["approve", f => f.set(f.token, "balanceOf", 9n)], ["approve", f => f.active()], ["approve", f => f.set(f.token, "allowance", 1n)], ["join", f => f.set(f.token, "allowance", 11n)], ["join", () => {}]]) {
    const f = fixture(); mutate(f);
    await assert.rejects(() => api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, kind));
    assert.equal(f.simulations.length, 0);
  }
  const f = fixture(); f.set(f.token, "allowance", 100n); f.set(f.verifier, "isVerifiedHuman", false); f.set(f.hub, "communityStatus", 1);
  assert.equal((await api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "revoke")).intent.amount, "0");
});

test("exit uses the Community clock, archive waiver only, and real Hub simulation for unresolved obligations", async () => {
  const f = fixture(); f.active(950n);
  await assert.rejects(() => api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "finalizeExit"), /cooldown/);
  f.set(f.hub, "communityStatus", 2);
  await api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "finalizeExit");
  f.client.simulateContract = async () => { throw new Error("MembershipExitBlocked"); };
  await assert.rejects(() => api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "finalizeExit"), /MembershipExitBlocked/);
  await assert.rejects(() => api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "requestExit"));
});

test("membership recovery rejects unrelated hashes, calldata/value/sender, missing stake transfer and block reorg", async () => {
  for (const mutate of [(f, tx) => { f.transactions.get(tx).from = address(90); }, (f, tx) => { f.transactions.get(tx).input = "0x1234"; }, (f, tx) => { f.transactions.get(tx).value = 1n; }, (f, tx) => { f.receipts.get(tx).logs = f.receipts.get(tx).logs.slice(0, 1); }, (f, tx) => { f.receipts.get(tx).blockHash = hash(999); }]) {
    const f = fixture(); f.set(f.token, "allowance", 10n);
    const plan = await api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "join"), tx = f.mined(plan.intent);
    mutate(f, tx); await assert.rejects(() => api.recoverMembership(f.client, f.deployment, pins, plan.intent, tx));
  }
});

test("stale actors/calldata/deployment/amounts fail, and a matching reverted receipt is not successful membership", async () => {
  const f = fixture(), plan = await api.prepareMembership(f.client, f.deployment, pins, f.hub, f.organizer, "approve");
  for (const change of [{ chainId: 1 }, { registry: address(90) }, { token: address(90) }, { amount: "0" }, { amount: "11" }, { data: "0x1234" }, { kind: "unknown" }, { account: zeroAddress }]) assert.throws(() => api.parseMembershipIntent({ ...plan.intent, ...change }, f.deployment));
  f.set(f.token, "allowance", 10n);
  await assert.rejects(() => api.recheckMembership(f.client, f.deployment, pins, plan));
  const tx = f.mined(plan.intent, true);
  assert.equal((await api.recoverMembership(f.client, f.deployment, pins, plan.intent, tx)).status, "reverted");
});

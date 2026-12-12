import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { encodeFunctionResult, decodeFunctionResult, zeroAddress } from "viem";
import { v4Fixture, address, hash } from "./fixtures/v4-read-fixture.mjs";

const require = createRequire(import.meta.url);
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const artifacts = JSON.parse(read("src/abi/v4/contracts.json"));
function load(name) {
  const api = {};
  new Function("exports", "require", ts.transpileModule(read(`src/lib/${name}.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText)(api, (name) => name === "./v4-config" ? load("v4-config") : name.endsWith("contracts.json") ? artifacts : require(name));
  return api;
}
const config = load("v4-config"), api = load("v4-read");

test("V4 has no guessed deployment and partial/mainnet/zero configs fail closed", () => {
  assert.equal(config.parseV4Deployment({}), null);
  const valid = { chainId: "31337", registry: address(1), token: address(3), treasury: address(4) };
  assert.equal(config.parseV4Deployment(valid).chainId, 31337);
  for (const changes of [{ registry: zeroAddress }, { chainId: "1" }, { token: "bad" }, { treasury: "" }, { chainId: "31337.0" }]) assert.throws(() => config.parseV4Deployment({ ...valid, ...changes }));
  assert.throws(() => config.parseV4Deployment({ communityRegistry: address(2) }));
});
test("V4 directory-qualified IDs stay exact beyond Number.MAX_SAFE_INTEGER", () => {
  const id = 2n ** 200n;
  assert.equal(config.v4Id(id.toString()), id);
  assert.equal(config.v4RequestHref("community", id), `/v4/requests/community/${id}`);
  for (const value of ["0", "-1", "01", "1.5", "1e3", (2n ** 256n).toString()]) assert.throws(() => config.v4Id(value));
  assert.throws(() => config.v4DirectoryKind("other"));
});
test("all committed V4 ABI hashes agree and stable enums come from the contract source", () => {
  for (const [name, abi] of Object.entries(artifacts.contracts)) assert.equal(createHash("sha256").update(JSON.stringify(abi)).digest("hex"), artifacts.abiSha256[name]);
  assert.deepEqual(artifacts.enums.RequestStatus, ["AwaitingFunding", "Open", "Awarded", "Closed"]);
  assert.equal(artifacts.enums.EscrowStatus[6], "Terminated");
});
test("real ABI encoded getTerms decodes to the named tuple read by the model", async () => {
  const f = v4Fixture(), original = f.client.readContract;
  f.client.readContract = async (call) => {
    const value = await original(call);
    if (call.functionName !== "getTerms") return value;
    const abi = artifacts.contracts.SponsoredRequest;
    return decodeFunctionResult({ abi, functionName: "getTerms", data: encodeFunctionResult({ abi, functionName: "getTerms", result: value }) });
  };
  const result = await api.readV4Directory(f.client, f.deployment, "direct");
  assert.equal(result.rows[0].budget, 1000000000n);
  assert.equal(result.rows[0].mode, "Organizer");
  assert(f.calls.every((call) => call.blockNumber === 100n));
});
test("every read binds to the real ABI and decodes for Organizer, Jury and Community delivery", async () => {
  for (const mode of ["Organizer", "Jury", "Community"]) {
    const f = v4Fixture({ community: mode === "Community", delivered: true });
    const original = f.client.readContract;
    if (mode === "Jury") {
      const terms = await original({ address: f.request, functionName: "getTerms" });
      terms[4] = 1;
      f.set(f.request, "getTerms", terms);
      f.set(f.escrow, "decisionAuthority", f.jury);
    }
    f.client.readContract = async (call) => {
      const value = await original(call);
      const data = encodeFunctionResult({ abi: call.abi, functionName: call.functionName, result: value });
      return decodeFunctionResult({ abi: call.abi, functionName: call.functionName, data });
    };
    const kind = mode === "Community" ? "community" : "direct";
    const result = await api.readV4Detail(f.client, f.deployment, kind, 1n);
    assert.equal(result.row.mode, mode);
    assert.equal(result.delivery.milestones.length, 3);
    assert.equal(result.delivery.accounting[0], 800000000n);
  }
});
test("unavailable RPC and missing code are errors, never empty directories", async () => {
  const f = v4Fixture(); f.set(f.registry, "requestCount", new Error("RPC offline"));
  await assert.rejects(() => api.readV4Directory(f.client, f.deployment, "direct"), /RPC offline/);
  f.client.getCode = async () => "0x";
  await assert.rejects(() => api.readV4Directory(f.client, f.deployment, "direct"), /No contract code/);
});
test("wrong network stops before any financial reads; a reorg invalidates the snapshot", async () => {
  const f = v4Fixture(); f.client.getChainId = async () => 1;
  await assert.rejects(() => api.readV4Directory(f.client, f.deployment, "direct"), /chain/);
  assert.equal(f.calls.length, 0);
  const g = v4Fixture(); let calls = 0;
  g.client.getBlock = async () => ({ number: 100n, hash: hash(++calls), timestamp: 200n });
  await assert.rejects(() => api.readV4Directory(g.client, g.deployment, "direct"), /block or network changed/);
});
test("reciprocal router, fee, token and complete beneficiary commitments are mandatory", async () => {
  for (const [target, field, value] of [["router", "registry", address(90)], ["registry", "protocolFeeBps", 301n], ["token", "decimals", 18], ["router", "beneficiaryCount", 17n], ["treasury", "shares", 9999n], ["router", "beneficiaryHash", hash(9)], ["registry", "reviewConflictAt", address(90)]]) {
    const f = v4Fixture(); f.set(f[target], field, value);
    await assert.rejects(() => api.readV4Directory(f.client, f.deployment, "direct"));
  }
});
test("pagination bounds reads and never converts large directory counts into JS numbers", async () => {
  const f = v4Fixture({ count: 2n ** 100n });
  const first = await api.readV4Directory(f.client, f.deployment, "direct");
  assert.equal(first.rows.length, 6); assert.equal(first.rows[0].id, 2n ** 100n);
  assert.equal(f.calls.filter((call) => call.functionName === "requests").length, 6);
  const last = await api.readV4Directory(f.client, f.deployment, "direct", first.pages + 99n);
  assert.equal(last.page, first.pages); assert.equal(last.rows.at(-1).id, 1n);
});
test("confirmed zero is distinct from partial failures and unknown enum statuses", async () => {
  const empty = v4Fixture({ count: 0n });
  assert.equal((await api.readV4Directory(empty.client, empty.deployment, "direct")).count, 0n);
  assert(!empty.calls.some((c) => c.functionName === "requests"));
  const f = v4Fixture(); f.set(f.request, "status", 99);
  const partial = await api.readV4Directory(f.client, f.deployment, "direct");
  assert.equal(partial.count, 1n); assert.equal(partial.rows.length, 0); assert.match(partial.errors[0], /Unknown V4/);
});
test("onchain deadlines distinguish funded intake, selection and expiry without asserting settlement", async () => {
  for (const [timestamp, phase] of [[299n, "Applications open"], [300n, "Selection open"], [400n, "Selection expired - settlement needed"]]) {
    const f = v4Fixture(); f.client.getBlock = async () => ({ number: 100n, hash: hash(1), timestamp });
    assert.equal((await api.readV4Directory(f.client, f.deployment, "direct")).rows[0].phase, phase);
  }
});
test("Community reads the actual policy child, human sponsor and full cohort, never an assumed equal ID", async () => {
  const f = v4Fixture({ community: true });
  const result = await api.readV4Detail(f.client, f.deployment, "community", 1n);
  assert.equal(result.row.address, f.policy); assert.equal(result.row.request, f.request);
  assert.equal(result.row.organizer, f.organizer); assert.equal(result.row.mode, "Community");
  assert.equal(result.row.community.threshold, 5n);
  assert(!f.calls.some((c) => c.address === f.registry && c.functionName === "requests"));
});
test("Community registry/authority/history mismatches fail instead of granting sponsor authority", async () => {
  for (const [target, field, value] of [["communityRegistry", "requestsRegistry", address(90)], ["policy", "origin", address(90)], ["policy", "snapshotBlock", 100n], ["request", "organizer", address(90)]]) {
    const f = v4Fixture({ community: true }); f.set(f[target], field, value);
    await assert.rejects(() => api.readV4Detail(f.client, f.deployment, "community", 1n));
  }
  const f = v4Fixture(); delete f.deployment.communityRegistry;
  await assert.rejects(() => api.readV4Directory(f.client, f.deployment, "community"), /not configured/);
});
test("Community intake has no finalized denominator until every applicant is processed", async () => {
  const f = v4Fixture({ community: true });
  f.set(f.policy, "electorateSealed", false);
  f.set(f.policy, "eligiblePopulation", 0n);
  f.set(f.policy, "threshold", 0n);
  f.set(f.policy, "processedApplications", 0n);
  assert.equal((await api.readV4Detail(f.client, f.deployment, "community", 1n)).row.community.sealed, false);
  for (const [field, value] of [["threshold", 1n], ["processedApplications", 2n], ["eligiblePopulation", 10n]]) {
    const g = v4Fixture({ community: true }); g.set(g.policy, field, value);
    await assert.rejects(() => api.readV4Detail(g.client, g.deployment, "community", 1n));
  }
});
test("delivery checks selected executor, fixed authority, schedule and exact cumulative fee", async () => {
  const f = v4Fixture({ delivered: true });
  const result = await api.readV4Detail(f.client, f.deployment, "direct", 1n);
  assert.equal(result.delivery.milestones.length, 3); assert.equal(result.delivery.earnedFee, 6000000n);
  for (const [field, value] of [["decisionAuthority", address(90)], ["earnedFee", 7n], ["sponsor", address(90)], ["budget", 799000000n], ["status", 99]]) {
    const g = v4Fixture({ delivered: true }); g.set(g.escrow, field, value);
    await assert.rejects(() => api.readV4Detail(g.client, g.deployment, "direct", 1n));
  }
});
test("custody shortfall stays visible, but inconsistent accounting is rejected", async () => {
  const f = v4Fixture({ delivered: true });
  f.set(f.escrow, "accounting", [790000000n, 600000000n, 200000000n, 0n, 10000000n]);
  assert.equal((await api.readV4Detail(f.client, f.deployment, "direct", 1n)).delivery.accounting[4], 10000000n);
  f.set(f.escrow, "accounting", [800000000n, 600000000n, 200000000n, 10n, 10n]);
  await assert.rejects(() => api.readV4Detail(f.client, f.deployment, "direct", 1n), /custody accounting mismatch/);
});
test("unknown IDs and malformed tuple/boolean values never become valid empty records", async () => {
  const f = v4Fixture();
  await assert.rejects(() => api.readV4Detail(f.client, f.deployment, "direct", 2n), /does not exist/);
  f.set(f.request, "getTerms", [0n]);
  await assert.rejects(() => api.readV4Detail(f.client, f.deployment, "direct", 1n), /tuple/);
  const g = v4Fixture({ community: true }); g.set(g.policy, "electorateSealed", 1);
  await assert.rejects(() => api.readV4Detail(g.client, g.deployment, "community", 1n), /boolean/);
});
test("read-only foundation cannot request approval, signature or transaction submission", () => {
  for (const file of ["src/lib/v4-read.ts", "src/components/v4/SponsoredWorkspace.tsx"]) assert.doesNotMatch(read(file), /writeContract|sendTransaction|signMessage|useWalletClient|useWriteContract|eth_send|wallet_switch/);
  assert.match(read("src/components/v4/SponsoredWorkspace.tsx"), /no onchain directory has been read/);
  assert.match(read("src/app/(dapp)/layout.tsx"), /href: "\/v4"/);
});

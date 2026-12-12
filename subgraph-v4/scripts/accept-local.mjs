import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "node_modules/.bin/graph");
const project = `bert-v4-local-${process.pid}`;
const compose = (args) => execFileSync("docker", ["compose", "-p", project, "-f", path.join(root, "docker-compose.local.yml"), ...args], { encoding: "utf8", timeout: 180_000, maxBuffer: 8e6 });
const run = (args) => promisify(execFile)(cli, args, { cwd: root, encoding: "utf8", timeout: 180_000, maxBuffer: 8e6 });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const query = `{ _meta { deployment block { number hash } hasIndexingErrors }
  v4Indices: v4Indexes(first:100,orderBy:id) { id observedRequests observedCompleted observedApprovedGross observedExecutorWithdrawn observedFeesCollected observedFeesForwarded coverage }
  v4ContractStates(first:100,orderBy:id) { id kind address request directoryId communityPolicy status approvedGross earnedFee totalCredits refundedToOrganizer eligiblePopulation threshold complete }
  v4Applications(first:100,orderBy:id) { id withdrawn price }
  v4Events(first:1000,orderBy:id) { id name contract transactionHash logIndex blockNumber }
}`;

export async function acceptV4Graph({ provider, registry, directory, router, escrow, policy, output }) {
  const checks = [], runId = Date.now().toString(36);
  const primary = `bert-v4-${runId}`, replay = `${primary}-replay`;
  const report = { scope: "Owned local 31337 Graph Node + real compiled V4 + mock USDC. Not public Arc or an audit.", fixtureMode: process.env.V4_GRAPH_CONTRACT_FIXTURE === "1" ? "contract-only; not a browser acceptance result" : "browser settlement", publicTransactionsSent: false, checks };
  const config = { chainId: 31337, network: "hardhat" };
  for (const [key, contract] of [["registry", registry], ["communityRegistry", directory], ["router", router]]) config[key] = { address: await contract.getAddress(), startBlock: (await contract.deploymentTransaction().wait()).blockNumber };
  assert.equal((await provider.getNetwork()).chainId, 31337n);
  fs.mkdirSync(path.join(root, ".local"), { recursive: true });
  const configFile = path.join(root, ".local/acceptance.json"); fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
  const rpcLog = path.join(root, ".local/rpc-bridge.log");
  fs.writeFileSync(rpcLog, "Local fixture RPC requests only; no wallet secrets.\n");
  // Graph's RPC serializer can repeat `data`; Hardhat's strict parser rejects it.
  // Normalize calldata aliases and respect EDR's eth_call gas cap. No writes or
  // synthetic responses: a getter exceeding that budget remains a failed read.
  const rpcBridge = createServer(async (request, response) => {
    try {
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 1_000_000) throw new Error("Local RPC request too large");
      }
      const payload = JSON.parse(body);
      for (const call of Array.isArray(payload) ? payload : [payload]) {
        if (!/^(eth_(call|get|chainId|blockNumber)|net_version|web3_clientVersion)/.test(call.method)) throw new Error("Read-only Graph bridge");
        const tx = call.method === "eth_call" ? call.params?.[0] : null;
        if (tx?.input !== undefined) {
          if (tx.data !== undefined && tx.data !== tx.input) throw new Error("Conflicting RPC calldata aliases");
          tx.data = tx.input;
          delete tx.input;
        }
        if (tx?.gas !== undefined && BigInt(tx.gas) > 16777216n) tx.gas = "0x1000000";
        if (call.method === "eth_call") fs.appendFileSync(rpcLog, `${JSON.stringify(call)}\n`);
      }
      const upstream = await fetch("http://127.0.0.1:18546", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(30_000) });
      response.writeHead(upstream.status, { "content-type": "application/json" });
      const result = await upstream.text();
      if (result.includes('"error"')) fs.appendFileSync(rpcLog, `Upstream: ${result}\n`);
      response.end(result);
    } catch { response.writeHead(502); response.end("Local Graph RPC bridge failed"); }
  });
  execFileSync(process.execPath, [path.join(root, "scripts/prepare.mjs"), configFile], { cwd: root });
  await run(["codegen", "subgraph.yaml"]); await run(["build", "subgraph.yaml"]);
  const graph = async (name, request = query, variables = {}) => {
    const response = await fetch(`http://127.0.0.1:19600/subgraphs/name/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: request, variables }), signal: AbortSignal.timeout(10_000) });
    const payload = await response.json();
    assert(!payload.errors, JSON.stringify(payload.errors)); assert(payload.data); assert.equal(payload.data._meta.hasIndexingErrors, false);
    return payload.data;
  };
  const indexed = async (name, predicate) => {
    let last;
    for (let i = 0; i < 180; i++) {
      try {
        const data = await graph(name); const block = await provider.getBlock(data._meta.block.number);
        if (block?.hash?.toLowerCase() === data._meta.block.hash?.toLowerCase() && predicate(data)) return data;
        last = JSON.stringify(data._meta);
      } catch (error) { last = error.message; }
      await sleep(1000);
    }
    throw new Error(`Local V4 Graph failed to sync: ${last}`);
  };
  const deploy = async (name) => {
    await run(["create", "--node", "http://127.0.0.1:19620", name]);
    await run(["deploy", "--version-label", "local", "--node", "http://127.0.0.1:19620", "--ipfs", "http://127.0.0.1:19601/api/v0", name, "subgraph.yaml"]);
  };
  try {
    await new Promise((resolve, reject) => { rpcBridge.once("error", reject); rpcBridge.listen(18547, "127.0.0.1", resolve); });
    compose(["up", "-d"]);
    for (let i = 0; i < 90; i++) {
      try { await fetch("http://127.0.0.1:19620", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "local_probe", params: [] }), signal: AbortSignal.timeout(1000) }); break; }
      catch { if (i === 89) throw new Error("Owned Graph Node unavailable"); await sleep(1000); }
    }
    await deploy(primary);
    const height = await provider.getBlockNumber();
    const first = await indexed(primary, (data) => data._meta.block.number >= height && data.v4Indices.length === 1);
    const totals = first.v4Indices[0];
    assert.equal(totals.observedRequests, "1"); assert.equal(totals.observedCompleted, "1");
    assert.equal(totals.observedApprovedGross, "800000000"); assert.equal(totals.observedExecutorWithdrawn, "776000000");
    assert.equal(totals.observedFeesCollected, "24000000"); assert.equal(totals.observedFeesForwarded, "24000000");
    assert.equal(first.v4Applications.length, 2); assert.equal(first.v4Applications.filter((entry) => entry.withdrawn).length, 1);
    const escrowRow = first.v4ContractStates.find((entry) => entry.address === escrow.target.toLowerCase());
    assert.equal(escrowRow.status, 5); assert.equal(escrowRow.totalCredits, "0"); assert.equal(escrowRow.complete, true);
    const policyRow = first.v4ContractStates.find((entry) => entry.address === policy.target.toLowerCase());
    assert.equal(policyRow.eligiblePopulation, "7"); assert.equal(policyRow.threshold, "4"); assert.equal(policyRow.refundedToOrganizer, "200000000");
    checks.push("Actual Graph deployment, same-block child/consent/escrow discovery, both applications, correction, Member review and final credit/refund/fee state agree with RPC");
    const abi = JSON.parse(fs.readFileSync(path.join(root, "../src/abi/v4/contracts.json"))).contracts;
    const ethers = createRequire(path.join(root, "../../bert-core/package.json"))("ethers");
    const allAddresses = new Set([...Object.values(config).filter((value) => value?.address).map((value) => value.address.toLowerCase()), ...first.v4ContractStates.map((entry) => entry.address)]);
    const logs = await provider.getLogs({ address: [...allAddresses], fromBlock: 0, toBlock: height });
    const interfaces = Object.values(abi).map((value) => new ethers.Interface(value));
    const expected = logs.filter((log) => interfaces.some((iface) => { try { return Boolean(iface.parseLog(log)); } catch { return false; } })).map((log) => `31337:${log.transactionHash}:${log.index}`).sort();
    assert.deepEqual(first.v4Events.map((entry) => entry.id).sort(), expected);
    checks.push(`All ${expected.length} emitted V4 logs reconcile by chain/transaction/log ID; no duplicate constructor/template events`);

    // Exercise a disposable reorg without changing the prior settlement.
    const snapshot = await provider.send("evm_snapshot", []);
    const childAddress = await policy.request();
    const child = new ethers.Contract(childAddress, abi.SponsoredRequest, await provider.getSigner(0));
    const terms = (await child.getTerms()).toObject();
    const now = BigInt((await provider.getBlock("latest")).timestamp);
    terms.applicationDeadline = now + 3600n; terms.selectionDeadline = now + 7200n;
    const extra = await (await registry.createRequest(terms, [], 0)).wait();
    await indexed(primary, (data) => data._meta.block.number >= extra.blockNumber && data.v4Indices[0]?.observedRequests === "2");
    assert.equal(await provider.send("evm_revert", [snapshot]), true);
    await provider.send("evm_increaseTime", [17]); await provider.send("evm_mine", []); await provider.send("evm_mine", []);
    const finalHeight = await provider.getBlockNumber();
    const reverted = await indexed(primary, (data) => data._meta.block.number >= finalHeight && data.v4Indices[0]?.observedRequests === "1");
    assert(!reverted.v4Events.some((entry) => entry.transactionHash === extra.hash));
    checks.push("Actual snapshot/revert/replacement blocks remove orphan request/event and restore observed counters");
    // A second name with the same CID aliases the same deployment, not a replay.
    // Change only generated manifest metadata to force a distinct deployment CID.
    fs.appendFileSync(path.join(root, "subgraph.yaml"), `\ndescription: "Independent local replay ${runId}"\n`);
    await deploy(replay);
    const clean = await indexed(replay, (data) => data._meta.block.number >= finalHeight && data.v4Indices[0]?.observedRequests === "1");
    assert.notEqual(clean._meta.deployment, reverted._meta.deployment);
    const withoutMeta = ({ _meta, ...data }) => data;
    assert.deepEqual(withoutMeta(reverted), withoutMeta(clean));
    checks.push("Independent clean replay equals reorg-corrected entity and event state");

    // Execute the actual Console reader, not a second hand-written reconciliation.
    const consoleRoot = path.resolve(root, "../../bert-console");
    const consoleRequire = createRequire(path.join(consoleRoot, "package.json"));
    const ts = consoleRequire("typescript"), viem = consoleRequire("viem"), exports = {};
    const code = ts.transpileModule(fs.readFileSync(path.join(consoleRoot, "src/lib/v4-indexer.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    new Function("exports", "require", code)(exports, consoleRequire);
    const verified = await exports.readV4Index({ endpoint: `http://127.0.0.1:19600/subgraphs/name/${primary}`, rpc: "http://127.0.0.1:18546", registry: registry.target, chainId: 31337 }, viem.createPublicClient({ transport: viem.http("http://127.0.0.1:18546") }));
    assert.equal(verified.status, "verified"); assert.equal(verified.requests.length, 1);
    assert.equal(verified.observed.observedExecutorWithdrawn, "776000000");
    checks.push("Actual Console block-pinned reader verifies Graph identity/hash and each displayed request against RPC");
    report.status = "passed"; report.events = expected.length; report.snapshot = verified;
    report.deployments = { primary: reverted._meta.deployment, replay: clean._meta.deployment };
  } catch (error) {
    report.status = "failed"; report.error = error.message;
    throw error;
  } finally {
    try { fs.writeFileSync(path.join(root, ".local/graph-node.log"), compose(["logs", "--no-color", "graph-node"])); } catch { /* Preserve primary failure. */ }
    // These volumes were created by this invocation, never a shared/user stack.
    try { compose(["down", "--volumes"]); }
    catch (error) {
      report.cleanupError = error.message;
      if (report.status !== "failed") {
        report.status = "failed";
        report.error = "Owned Graph stack cleanup failed; inspect its named project before retrying";
      }
    }
    if (rpcBridge.listening) await new Promise((resolve) => rpcBridge.close(resolve));
    fs.writeFileSync(path.join(output, "v4-graph-acceptance.json"), JSON.stringify(report, null, 2));
  }
  assert.equal(report.status, "passed", report.error);
  console.log(JSON.stringify(report, null, 2));
}

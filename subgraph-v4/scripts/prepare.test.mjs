import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "node_modules/package.json"));
const { parse } = require("yaml");
const bundle = JSON.parse(fs.readFileSync(path.join(root, "../src/abi/v4/contracts.json")));
const example = JSON.parse(fs.readFileSync(path.join(root, "local.example.json")));

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "bert-v4-manifest-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const target = path.join(temp, "subgraph-v4");
  fs.mkdirSync(path.join(target, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(temp, "src/abi/v4"), { recursive: true });
  fs.copyFileSync(path.join(root, "scripts/prepare.mjs"), path.join(target, "scripts/prepare.mjs"));
  fs.copyFileSync(path.join(root, "../src/abi/v4/contracts.json"), path.join(temp, "src/abi/v4/contracts.json"));
  fs.symlinkSync(fs.realpathSync(path.join(root, "node_modules")), path.join(target, "node_modules"));
  return {
    target,
    prepare(config) {
      const file = path.join(temp, "config.json");
      fs.writeFileSync(file, JSON.stringify(config));
      return execFileSync(process.execPath, [path.join(target, "scripts/prepare.mjs"), file], { encoding: "utf8", stdio: "pipe" });
    },
  };
}

test("explicit roots and every reviewed ABI event are represented exactly once", (t) => {
  const f = fixture(t);
  f.prepare(example);
  const manifest = parse(fs.readFileSync(path.join(f.target, "subgraph.yaml"), "utf8"));
  assert.equal(manifest.dataSources.length, 3);
  assert.equal(manifest.templates.length, 5);
  const all = [...manifest.dataSources, ...manifest.templates];
  assert.deepEqual(all.map((entry) => entry.name).sort(), Object.keys(bundle.contracts).sort());
  for (const entry of all) {
    const expected = bundle.contracts[entry.name].filter((item) => item.type === "event").map((event) => `${event.name}(${event.inputs.map((input) => `${input.indexed ? "indexed " : ""}${input.type}`).join(",")})`).sort();
    assert.deepEqual(entry.mapping.eventHandlers.map((item) => item.event).sort(), expected);
    assert.equal(new Set(entry.mapping.eventHandlers.map((item) => item.handler)).size, expected.length);
  }
  const evidence = JSON.parse(fs.readFileSync(path.join(f.target, "prepared.json")));
  assert.match(evidence.abiSha256, /^[a-f0-9]{64}$/);
  assert.equal(evidence.eventHandlers, Object.values(bundle.contracts).flat().filter((item) => item.type === "event").length);
  const handlers = fs.readFileSync(path.join(f.target, "src/generated/handlers.ts"), "utf8");
  assert.match(handlers, /refreshSponsoredRequest\(event, event.params.request\)/);
  assert.match(handlers, /refreshSponsoredCommunityConsent\(event, consent.value\)/);
});

for (const [name, mutate] of [
  ["mainnet", (c) => { c.chainId = 1; }],
  ["mismatched network", (c) => { c.network = "arc-testnet"; }],
  ["zero registry", (c) => { c.registry.address = `0x${"0".repeat(40)}`; }],
  ["duplicate roots", (c) => { c.router.address = c.registry.address; }],
  ["missing start block", (c) => { delete c.router.startBlock; }],
  ["negative start block", (c) => { c.registry.startBlock = -1; }],
]) test(`rejects ${name} before emitting a manifest`, (t) => {
  const f = fixture(t), config = structuredClone(example);
  mutate(config);
  assert.throws(() => f.prepare(config));
  assert.equal(fs.existsSync(path.join(f.target, "subgraph.yaml")), false);
});

test("journal identity and coverage guards remain explicit", () => {
  const source = fs.readFileSync(path.join(root, "src/mapping.ts"), "utf8");
  assert.match(source, /transaction.hash/);
  assert.match(source, /logIndex/);
  assert.match(source, /OBSERVED_EVENTS_ONLY/);
  assert.match(source, /V4Event.load/);
  assert.doesNotMatch(source, /Math.random|Date.now/);
});

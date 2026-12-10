import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url)));
test("transport/build patches preserve ws major versions and the Viem 2 wallet stack", () => {
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (name.endsWith("node_modules/cross-spawn")) assert.equal(entry.version, "7.1.1", name);
    if (name.endsWith("node_modules/ws")) assert.ok(["7.5.14", "8.23.1"].includes(entry.version), name);
    if (name.endsWith("node_modules/viem")) assert.equal(entry.version, "2.58.11", name);
    if (name.endsWith("node_modules/follow-redirects")) assert.equal(entry.version, "1.16.3", name);
  }
  assert.equal(require("cross-spawn/package.json").version, "7.1.1");
  assert.equal(lock.packages["node_modules/wagmi"].version, "2.19.5");
  assert.equal(lock.packages["node_modules/@rainbow-me/rainbowkit"].version, "2.2.11");
});

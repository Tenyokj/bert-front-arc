import assert from "node:assert/strict";
import test from "node:test";
import { loadV4Client } from "./lib/load-v4-client.mjs";

test("pilot is approved only for the exact Arc infrastructure; mainnet and changed roots fail closed", () => {
  const api = loadV4Client()("v4-release");
  const manifest = api.reviewedV4Release(false);
  const deployment = {
    chainId: manifest.chainId,
    registry: manifest.components.SponsoredRevenueRequestRegistry.address,
    communityRegistry: manifest.components.SponsoredCommunityRequestRegistry.address,
    token: manifest.token.address, treasury: manifest.treasury.address,
  };
  assert.equal(manifest.publicWritesApproved, true);
  assert.equal(manifest.components.SponsoredRevenueRequestRegistry.address, "0xB8Fe319064978bf88C008AeAEEE28d00D7271102");
  assert.equal(manifest.components.FactoryProxy.address, "0x5bc6651CBa454EC5511e7b6ba16c55e562b37E20");
  assert.equal(api.releaseComponents.length, 14);
  assert.equal(api.reviewedV4Release().publicWritesApproved, true);
  assert.equal(api.v4WriteChain(deployment), 5042002);
  assert.equal(api.v4WriteChain(deployment, { recovery: true }), 5042002);
  assert.equal(api.v4WriteAccess(deployment, 5042002, {}).enabled, true);
  assert.equal(api.v4WriteAccess(deployment, 31337, {}).enabled, false);
  assert.equal(api.v4WriteChain({ ...deployment, chainId: 31337 }), 31337);
  for (const chainId of [1, 8453]) assert.throws(() => api.v4WriteChain({ ...deployment, chainId }));
  for (const field of ["registry", "communityRegistry", "token", "treasury"]) {
    const changed = { ...deployment, [field]: manifest.proxyAdmin.address };
    assert.throws(() => api.v4WriteChain(changed, { recovery: true }));
    assert.equal(api.v4WriteAccess(changed, 5042002, {}).enabled, false);
  }
  try {
    for (const hostname of ["bert-front-arc-ko8f.vercel.app", "bertdao.org", "localhost", "evil.example"]) {
      globalThis.window = { location: { hostname } };
      assert.throws(() => api.v4WriteChain(deployment), /local-only/);
      assert.equal(api.v4WriteAccess(deployment, 5042002, {}).enabled, false);
      assert.equal(api.v4WriteChain(deployment, { recovery: true }), 5042002);
    }
    globalThis.window = { location: { hostname: "bert-front-arc-ko8f-abc123def-tenyokjs-projects.vercel.app" } };
    assert.equal(api.v4WriteChain(deployment), 5042002);
  } finally { delete globalThis.window; }
});

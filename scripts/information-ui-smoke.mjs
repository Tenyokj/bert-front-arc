import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const base = process.env.PREVIEW_URL || "http://127.0.0.1:3034";
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const output = new URL("../.e2e-results/information/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [], writes = [], checks = [];
try {
  for (const [name, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    await context.route("**/*", (route) => {
      let payload;
      try { payload = route.request().postDataJSON(); } catch { /* HTML or binary resource. */ }
      if ((Array.isArray(payload) ? payload : [payload]).some((call) => /^(eth_send|eth_sign|personal_sign|wallet_)/.test(call?.method || ""))) {
        writes.push(route.request().url()); return route.abort();
      }
      // Deterministically exercise unavailable-service UX, not a live-data assertion.
      if (new URL(route.request().url()).origin !== new URL(base).origin) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(`${name}: ${error.message}`));
    for (const route of ["/", "/how-it-works", "/developer-guide", "/protocol-stats", "/faq", "/governance-stack", "/policy-docs", "/on-chain-votes", "/treasury-policies", "/security-roadmap", "/v4"]) {
      const response = await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 90_000 });
      assert.equal(response.status(), 200, route);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      if (route === "/") {
        await expect(page.getByRole("region", { name: "funding protocol activity" })).toBeVisible();
        assert.equal(await page.getByRole("region", { name: "delivery protocol activity" }).count(), 1);
        await page.screenshot({ path: new URL(`${name}-landing.png`, output).pathname });
      }
      if (route === "/how-it-works") {
        for (const id of ["v2", "v3", "v4"]) assert.equal(await page.locator(`section#${id}`).count(), 1);
        await page.screenshot({ path: new URL(`${name}-flow.png`, output).pathname, fullPage: true });
      }
      if (route === "/protocol-stats") {
        await expect(page.getByRole("region", { name: "all protocol activity" }).getByText("Unavailable", { exact: true }).first()).toBeVisible({ timeout: 45_000 });
        await page.screenshot({ path: new URL(`${name}-metrics.png`, output).pathname, fullPage: true });
      }
      if (route === "/faq") {
        await page.getByLabel("Search all FAQ sections").fill("arbitration");
        await expect(page.getByText("What if reviewers reject good work or remain silent?", { exact: true })).toBeVisible();
      }
      if (route === "/v4") {
        const faucet = page.getByRole("link", { name: /Get test USDC/ });
        await expect(faucet).toHaveAttribute("href", "https://faucet.circle.com/");
        await expect(faucet).toHaveAttribute("rel", "noopener noreferrer");
        if (name === "mobile") assert.equal(await faucet.locator("..").evaluate((element) => getComputedStyle(element).position), "static");
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${name}${route}: horizontal overflow`);
      checks.push(`${name}${route}: HTTP 200, heading, no horizontal overflow`);
    }
    await context.close();
  }
  assert.deepEqual(errors, []); assert.deepEqual(writes, []);
} finally {
  await browser.close();
  await writeFile(new URL("report.json", output), JSON.stringify({ scope: "Owned local preview; external requests blocked; not a public RPC/Graph data verification", checks, errors, writes }, null, 2));
}
console.log(`Information smoke passed: ${checks.length} page/viewports; no wallet writes.`);

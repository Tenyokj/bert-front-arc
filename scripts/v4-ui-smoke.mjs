import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const base = process.env.PREVIEW_URL || "http://127.0.0.1:3034";
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const output = new URL("../.e2e-results/v4-client/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [], writes = [], checks = [];

try {
  for (const [name, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    await context.route("**/*", (route) => {
      let payload;
      try { payload = route.request().postDataJSON(); } catch { /* Non-JSON resource. */ }
      const calls = Array.isArray(payload) ? payload : [payload];
      if (calls.some((call) => /^(eth_send|eth_sign|personal_sign|wallet_)/.test(call?.method || ""))) {
        writes.push("Blocked signing/write method");
        return route.abort();
      }
      // This test checks only the unconfigured UI, not availability of external services.
      if (new URL(route.request().url()).origin !== new URL(base).origin) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.setDefaultTimeout(30_000);
    await page.goto(`${base}/v4`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.getByTestId("v4-unconfigured").waitFor();
    // SSR text can appear before hydration. The existing connector exposes mounted readiness.
    await page.getByRole("button", { name: "Connect Wallet", exact: true }).waitFor();
    await page.getByRole("heading", { name: /Accountable delivery/ }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Refresh", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("link", { name: /Inspect terms and delivery/ }).count(), 0);
    await page.getByRole("button", { name: "Community requests", exact: true }).click();
    await expect(page.getByRole("button", { name: "Community requests", exact: true })).toHaveAttribute("aria-pressed", "true");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `${name}: unexpected horizontal overflow`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: new URL(`${name}-directory.png`, output).pathname, fullPage: true });
    checks.push(`${name}: unconfigured state, mode tabs, disabled refresh, no invented orders, no horizontal overflow`);
    await page.goto(`${base}/v4/requests/community/9007199254740993`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Request #9007199254740993", exact: true }).waitFor();
    await page.getByTestId("v4-unconfigured").waitFor();
    await page.screenshot({ path: new URL(`${name}-detail.png`, output).pathname, fullPage: true });
    checks.push(`${name}: bigint detail route keeps the exact ID`);
    await page.goto(`${base}/v4/create`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Create a sponsored brief.", exact: true }).waitFor();
    await page.getByRole("button", { name: "Connect Wallet", exact: true }).waitFor();
    await page.getByLabel("Title", { exact: true }).fill("A clear local brief");
    await page.getByRole("combobox", { name: "Who decides?", exact: true }).selectOption("Jury");
    await page.getByLabel("Fixed Jury addresses", { exact: false }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Check terms and preview", exact: true }).isDisabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: new URL(`${name}-create.png`, output).pathname, fullPage: true });
    checks.push(`${name}: creation form remains editable but signing unavailable without reviewed local roots`);
    await page.goto(`${base}/v4/create/community`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Create a Community brief.", exact: true }).waitFor();
    await page.getByRole("button", { name: "Connect Wallet", exact: true }).waitFor();
    await page.getByLabel("Community Hub address", { exact: false }).fill("0x0000000000000000000000000000000000000001");
    assert.equal(await page.getByRole("button", { name: "Check Community terms and preview", exact: true }).isDisabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    checks.push(`${name}: Community creation route, editable fields, no signing without all reviewed roots, no overflow`);
    const badId = await page.goto(`${base}/v4/requests/direct/01`, { waitUntil: "domcontentloaded" });
    assert.equal(badId.status(), 404);
    const badKind = await page.goto(`${base}/v4/requests/unknown/1`, { waitUntil: "domcontentloaded" });
    assert.equal(badKind.status(), 404);
    checks.push(`${name}: malformed IDs and unknown directories return 404`);
    await context.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  const report = {
    scope: "Local unconfigured V4 browser smoke only; no onchain fixture, wallet E2E or public acceptance claim. External services blocked.",
    checks, errors, writes,
  };
  await writeFile(new URL("report.json", output), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}

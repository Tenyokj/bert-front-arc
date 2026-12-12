import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const base = process.env.PREVIEW_URL || "http://127.0.0.1:3038";
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
const output = new URL("../.e2e-results/landing-layers/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const checks = [];
try {
  for (const width of [1440, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const tabs = page.getByRole("tablist", { name: "Protocol layer" });
    await expect(tabs.getByRole("tab")).toHaveCount(3);
    const v4 = tabs.getByRole("tab", { name: /Sponsored work/ });
    await v4.click();
    await expect(v4).toHaveAttribute("aria-selected", "true");
    const panel = page.getByRole("tabpanel", { name: /Sponsored work/ });
    await expect(panel).toContainText("3% fee on accepted gross only");
    await expect(panel.getByRole("link", { name: /Explore sponsored requests/ })).toHaveAttribute("href", "/v4");
    await v4.press("ArrowRight");
    await expect(tabs.getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
    await tabs.getByRole("tab").first().press("End");
    await expect(v4).toBeFocused();
    await v4.press("Home");
    await expect(tabs.getByRole("tab").first()).toBeFocused();
    await v4.click();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px overflow`);
    await tabs.scrollIntoViewIfNeeded();
    await page.screenshot({ path: new URL(`${width}.png`, output).pathname });
    checks.push(`${width}px: three tabs, V4 copy/link, wraparound/Home/End, no overflow`);
    await context.close();
  }
  await writeFile(new URL("result.json", output), JSON.stringify({ checks, signingAttempted: false }, null, 2));
  console.log(checks.join("\n"));
} finally {
  await browser.close();
}

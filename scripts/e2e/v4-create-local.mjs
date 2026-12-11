import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect as baseExpect } from "@playwright/test";
import { installWallet } from "./wallet.mjs";
import { launchFixtureNext } from "./next-fixture.mjs";

const expect = baseExpect.configure({ timeout: 30_000 });

const root = fileURLToPath(new URL("../../", import.meta.url));
const core = path.resolve(root, process.env.BERT_CORE_PATH || "../bert-core");
const output = path.join(root, ".e2e-results/v4-client");
const rpc = "http://127.0.0.1:18545", baseURL = "http://127.0.0.1:13000";
const require = createRequire(path.join(core, "package.json"));
const { ContractFactory, JsonRpcProvider, getCreateAddress, keccak256, toUtf8Bytes, Contract } = require("ethers");
const children = [], receipts = [], errors = [];
let browser, provider, page;
const nextEnv = await readFile(path.join(root, "next-env.d.ts"), "utf8");

async function free(port) {
  const server = net.createServer(); server.listen(port, "127.0.0.1");
  await Promise.race([once(server, "listening"), once(server, "error").then(([error]) => { throw error; })]);
  await new Promise((resolve) => server.close(resolve));
}
function start(name, args, cwd, env) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  child.log = ""; child.name = name;
  child.stdout.on("data", (value) => { child.log += value; }); child.stderr.on("data", (value) => { child.log += value; });
  children.push(child); return child;
}
async function ready(check, child) {
  for (let i = 0; i < 180; i++) {
    if (child.exitCode !== null) throw new Error(child.log.slice(-4000));
    try { if (await check()) return; } catch { /* owned local process is starting */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${child.name} readiness timed out: ${child.log.slice(-3000)}`);
}
async function artifact(name) {
  async function find(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) { const match = await find(target); if (match) return match; }
      else if (entry.name === `${name}.json`) return JSON.parse(await readFile(target, "utf8"));
    }
  }
  const value = await find(path.join(core, "artifacts/contracts"));
  assert(value?.bytecode?.startsWith("0x"), `Compile Core first: missing ${name}`);
  return value;
}
async function deploy(name, args = []) {
  const a = await artifact(name);
  const contract = await new ContractFactory(a.abi, a.bytecode, await provider.getSigner(0)).deploy(...args);
  await contract.waitForDeployment();
  return contract;
}

try {
  await mkdir(output, { recursive: true }); await free(18545); await free(13000);
  const cleanEnv = { ...process.env, DEPLOYER_KEY: "", ARC_TESTNET_RPC_URL: "", SEPOLIA_RPC_URL: "", LOCAL_RPC_URL: rpc };
  const node = start("v4-node", [path.join(core, "node_modules/hardhat/dist/src/cli.js"), "node", "--network", "hardhat", "--hostname", "127.0.0.1", "--port", "18545"], core, cleanEnv);
  provider = new JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 }); provider.pollingInterval = 100;
  await ready(async () => (await provider.getNetwork()).chainId === 31337n, node);
  const accounts = await provider.send("eth_accounts", []);
  const token = await deploy("MockUSDC");
  const pool = await deploy("MockV4RevenuePool", [await token.getAddress()]);
  const treasury = await deploy("ProtocolRevenueTreasury", [await pool.getAddress(), await token.getAddress(), [accounts[3]], [10000]]);
  const escrowDeployer = await deploy("SponsoredEscrowDeployer"), juryDeployer = await deploy("SponsoredJuryDeployer");
  const futureRegistry = getCreateAddress({ from: accounts[0], nonce: await provider.getTransactionCount(accounts[0]) + 1 });
  const router = await deploy("SponsoredFeeRouter", [futureRegistry, await treasury.getAddress(), await token.getAddress(), 300]);
  const registry = await deploy("SponsoredRevenueRequestRegistry", [await escrowDeployer.getAddress(), await juryDeployer.getAddress(), await router.getAddress()]);
  assert.equal((await registry.getAddress()).toLowerCase(), futureRegistry.toLowerCase());
  const runtimeHash = keccak256(await provider.getCode(futureRegistry));
  const config = JSON.parse(await readFile(path.join(root, "tsconfig.json"), "utf8"));
  await writeFile(path.join(output, "tsconfig.json"), JSON.stringify({ ...config, compilerOptions: { ...config.compilerOptions, baseUrl: "../.." }, include: config.include.map((value) => path.resolve(root, value)), exclude: config.exclude.map((value) => path.resolve(root, value)) }, null, 2));
  const frontend = await launchFixtureNext(start, "v4-next", root, {
    ...cleanEnv, BERT_V4_E2E: "1", NEXT_PUBLIC_DEFAULT_CHAIN: "hardhat", NEXT_PUBLIC_HARDHAT_RPC_URL: rpc,
    NEXT_PUBLIC_V4_CHAIN_ID: "31337", NEXT_PUBLIC_V4_REVENUE_REGISTRY_ADDRESS: futureRegistry,
    NEXT_PUBLIC_V4_COMMUNITY_REGISTRY_ADDRESS: "", NEXT_PUBLIC_V4_TOKEN_ADDRESS: await token.getAddress(),
    NEXT_PUBLIC_V4_TREASURY_ADDRESS: await treasury.getAddress(), NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH: runtimeHash,
    NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH: keccak256(await provider.getCode(await token.getAddress())),
  }, "13000");
  await ready(async () => frontend.log.includes("Ready"), frontend);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(installWallet, { account: accounts[1], accounts, rpc });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.hostname === "127.0.0.1" ? route.continue() : route.abort();
  });
  page = await context.newPage(); page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(30_000);
  await page.goto(`${baseURL}/v4/create`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const connected = page.getByText("Connected", { exact: true });
  const connect = page.getByRole("button", { name: "Connect Wallet", exact: true });
  await expect.poll(async () => await connected.isVisible() || await connect.isVisible(), { timeout: 60_000 }).toBe(true);
  if (await connect.isVisible()) {
    try { await connect.click({ timeout: 5000 }); }
    catch (error) { if (!await connected.isVisible()) throw error; }
    const metaMask = page.getByRole("button", { name: "MetaMask", exact: true });
    await expect.poll(async () => await connected.isVisible() || await metaMask.isVisible(), { timeout: 30_000 }).toBe(true);
    if (!await connected.isVisible()) await metaMask.click();
  }
  await expect(page.getByText("Connected", { exact: true })).toBeVisible({ timeout: 30_000 });

  async function fill(mode, title) {
    await expect(page.getByText("Connected", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Check terms and preview", exact: true })).toBeEnabled();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Requirements and acceptance criteria", { exact: false }).fill("Deliver reproducible source code, tests and a clear acceptance checklist for this local rehearsal.");
    await page.getByRole("combobox", { name: "Who decides?", exact: true }).selectOption(mode);
    if (mode === "Jury") await page.getByLabel("Fixed Jury addresses", { exact: false }).fill(accounts.slice(4, 7).join("\n"));
    await expect(page.getByLabel("Title", { exact: true })).toHaveValue(title);
    await page.getByRole("button", { name: "Check terms and preview", exact: true }).click();
    await expect(page.getByText("Preview ready. Nothing has been submitted.", { exact: true })).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download brief and exact intent", exact: true }).click();
    const file = await download; await file.saveAs(path.join(output, `${mode.toLowerCase()}-brief.json`));
    await page.getByRole("checkbox", { name: /I saved the brief/ }).check();
    await page.getByRole("checkbox", { name: /I reviewed the fixed windows/ }).check();
  }

  await fill("Organizer", "Organizer creation native test");
  await page.evaluate(() => { window.__e2eRejectNext = true; });
  await page.getByRole("button", { name: "Create unfunded draft", exact: true }).click();
  await expect(page.getByText("Request rejected in wallet; no successful creation is confirmed.", { exact: true })).toBeVisible();
  assert.equal(await registry.requestCount(), 0n);
  await page.getByRole("button", { name: "Check terms and preview", exact: true }).click();
  await expect(page.getByText("Preview ready. Nothing has been submitted.", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: /I saved the brief/ }).check();
  await page.getByRole("checkbox", { name: /I reviewed the fixed windows/ }).check();
  await page.getByRole("button", { name: "Create unfunded draft", exact: true }).click();
  await expect(page.getByText("Unfunded draft confirmed onchain. No USDC was transferred.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Inspect confirmed draft #1", exact: true })).toBeVisible();
  assert.equal(await registry.requestCount(), 1n);
  const firstHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  receipts.push({ mode: "Organizer", hash: firstHash, status: (await provider.getTransactionReceipt(firstHash)).status });
  await page.screenshot({ path: path.join(output, "native-organizer-create.png"), fullPage: true });

  await page.goto(`${baseURL}/v4/create`, { waitUntil: "domcontentloaded" });
  await fill("Jury", "Jury creation native test");
  // Lose only the wallet return value after a real local broadcast; recover from the saved intent after reload.
  await page.evaluate(() => {
    const original = window.ethereum.request.bind(window.ethereum);
    window.ethereum.request = async (call) => {
      const result = await original(call);
      if (call.method === "eth_sendTransaction") throw new Error("Intentional local test: broadcast result lost");
      return result;
    };
  });
  await page.getByRole("button", { name: "Create unfunded draft", exact: true }).click();
  await expect(page.getByText(/Outcome unconfirmed. Do not create another draft/)).toBeVisible();
  assert.equal(await registry.requestCount(), 2n);
  const secondHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText(/Outcome unconfirmed. Do not create another draft/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Check terms and preview", exact: true })).toBeDisabled();
  await page.getByLabel("Original creation transaction hash", { exact: true }).fill(firstHash);
  await page.getByRole("button", { name: "Check transaction (read-only)", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not the saved creation intent" })).toBeVisible();
  await page.getByLabel("Original creation transaction hash", { exact: true }).fill(secondHash);
  await page.getByRole("button", { name: "Check transaction (read-only)", exact: true }).click();
  await expect(page.getByRole("link", { name: "Inspect confirmed draft #2", exact: true })).toBeVisible();
  assert.equal(await registry.requestCount(), 2n, "Recovery must not create another draft");
  receipts.push({ mode: "Jury", hash: secondHash, status: (await provider.getTransactionReceipt(secondHash)).status });
  const child = new Contract(await registry.requests(2), (await artifact("SponsoredRequest")).abi, provider);
  assert.equal(await child.threshold(), 2n);
  assert.equal(await child.status(), 0n);
  assert.equal(await token.allowance(accounts[1], await child.getAddress()), 0n);
  assert.equal(await token.balanceOf(await child.getAddress()), 0n);
  await page.getByRole("link", { name: "Inspect confirmed draft #2", exact: true }).click();
  await page.waitForURL(`${baseURL}/v4/requests/direct/2`, { timeout: 120_000 });
  await expect(page.getByText("Awaiting funding", { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: path.join(output, "native-jury-draft-detail.png"), fullPage: true });
  assert.deepEqual(errors, []);
  const report = { scope: "Owned local chain 31337 with real compiled V4 contracts, mock USDC/V2 source, real Treasury/router, injected EIP-1193 TEST wallet (not real MetaMask). No public deployment or public funds.", registry: futureRegistry, runtimeHash, receipts, checks: ["Organizer and Jury draft creation", "Wallet rejection without creation", "Lost broadcast result, reload, wrong-hash rejection and exact-intent recovery", "No duplicate creation, USDC transfer or allowance", "Real detail read of the confirmed Jury child"], errors };
  await writeFile(path.join(output, "native-creation-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  const actionReceipts = [];
  const requestAddress = await child.getAddress();
  await (await token.mint(accounts[1], 1000000000n)).wait();
  await (await token.connect(await provider.getSigner(accounts[1])).approve(requestAddress, 5n)).wait();
  const panel = () => page.getByRole("region", { name: "Request actions", exact: true });
  async function previewFunding() {
    await panel().getByRole("button", { name: "Preview funding step", exact: true }).click();
    await expect(panel().getByText("Action preview ready. No transaction submitted.", { exact: true })).toBeVisible({ timeout: 15_000 });
  }
  async function acknowledgeAction(name) {
    const download = page.waitForEvent("download");
    await panel().getByRole("button", { name: "Download action intent", exact: true }).click();
    await (await download).saveAs(path.join(output, `${name}-intent.json`));
    await panel().getByRole("checkbox", { name: /I saved this action intent/ }).check();
    await panel().getByRole("checkbox", { name: /I checked the actor, spender/ }).check();
  }
  async function loseBroadcastResult() {
    await page.evaluate(() => {
      const original = window.ethereum.request.bind(window.ethereum);
      window.ethereum.request = async (call) => {
        const value = await original(call);
        if (call.method === "eth_sendTransaction") throw new Error("Intentional local test: action response lost after broadcast");
        return value;
      };
    });
  }
  async function recoverAction(hash, wrongHash) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(panel().getByText(/Outcome unconfirmed. Do not send this action again/)).toBeVisible({ timeout: 30_000 });
    if (wrongHash) {
      await panel().getByLabel("Original action transaction hash", { exact: true }).fill(wrongHash);
      await panel().getByRole("button", { name: "Recover action (read-only)", exact: true }).click();
      await expect(panel().getByRole("alert").filter({ hasText: /not the saved (action|delivery) intent/ })).toBeVisible({ timeout: 15_000 });
    }
    await panel().getByLabel("Original action transaction hash", { exact: true }).fill(hash);
    await panel().getByRole("button", { name: "Recover action (read-only)", exact: true }).click();
  }
  await previewFunding();
  await acknowledgeAction("reset");
  await panel().getByRole("button", { name: "Confirm approval reset", exact: true }).click();
  await expect(panel().getByText("Allowance reset confirmed. No budget was transferred.", { exact: true })).toBeVisible({ timeout: 20_000 });
  assert.equal(await token.allowance(accounts[1], requestAddress), 0n);
  await previewFunding(); await acknowledgeAction("approve");
  await loseBroadcastResult();
  await panel().getByRole("button", { name: "Confirm exact approval", exact: true }).click();
  await expect(panel().getByText(/Outcome unconfirmed. Do not send this action again/)).toBeVisible({ timeout: 15_000 });
  const approvalHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  assert.equal(await token.allowance(accounts[1], requestAddress), 1000000000n);
  assert.equal(await child.status(), 0n, "Approval must not fund the request");
  await recoverAction(approvalHash, secondHash);
  await expect(panel().getByText("Exact approval confirmed. The budget is NOT funded yet. Preview and confirm funding separately.", { exact: true })).toBeVisible({ timeout: 15_000 });
  actionReceipts.push({ action: "approve", hash: approvalHash });
  await previewFunding(); await acknowledgeAction("fund");
  await page.evaluate(() => { window.__e2eRejectNext = true; });
  await panel().getByRole("button", { name: "Fund this request", exact: true }).click();
  await expect(panel().getByText("Rejected in wallet. No successful action is confirmed.", { exact: true })).toBeVisible({ timeout: 15_000 });
  assert.equal(await child.status(), 0n);
  await previewFunding(); await acknowledgeAction("fund-retry");
  await panel().getByRole("button", { name: "Fund this request", exact: true }).click();
  await expect(panel().getByText("Request funding confirmed onchain, including the actual USDC transfer.", { exact: true })).toBeVisible({ timeout: 20_000 });
  const fundingHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  actionReceipts.push({ action: "fund", hash: fundingHash });
  assert.equal(await token.allowance(accounts[1], requestAddress), 0n);
  assert.equal(await token.balanceOf(requestAddress), 1000000000n);
  assert.equal(await child.reservedBudget(), 1000000000n);
  assert.equal(await child.status(), 1n);

  await page.evaluate((account) => window.__e2eSetAccount(account), accounts[2]);
  await page.setViewportSize({ width: 390, height: 844 });
  await panel().getByLabel("Your approach", { exact: true }).fill("Implement a reproducible server with integration tests and deployment documentation.");
  await panel().getByLabel("Delivery agreement and acceptance criteria", { exact: true }).fill("Acceptance requires working code, passing tests, and delivery of the fixed checklist for each milestone.");
  await panel().getByLabel("Milestone 1 requirements", { exact: true }).fill("A working proof of concept with automated tests.");
  await expect(panel().getByLabel("Candidate ID (0 = reject all)", { exact: true })).not.toBeVisible();
  await expect(panel().getByRole("button", { name: "Preview executor acceptance", exact: true })).not.toBeVisible();
  await expect(panel().getByRole("button", { name: "Preview organizer refund withdrawal", exact: true })).not.toBeVisible();
  await panel().getByLabel("Milestone 1 gross USDC", { exact: true }).fill("0,30");
  await expect(panel().getByLabel("Milestone 1 gross USDC", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(panel().getByText(/Use a positive USDC amount/)).toBeVisible();
  await panel().getByLabel("Milestone 1 gross USDC", { exact: true }).fill("1100");
  const beforeInvalid = await page.evaluate(() => window.__e2eTransactions.length);
  await panel().getByRole("button", { name: "Preview application", exact: true }).click();
  await expect(panel().getByRole("alert").filter({ hasText: "exceeds this request's budget" })).toBeVisible({ timeout: 15_000 });
  assert.equal(await page.evaluate(() => window.__e2eTransactions.length), beforeInvalid);
  await panel().getByLabel("Milestone 1 gross USDC", { exact: true }).fill("\t400 ");
  await expect(panel().getByLabel("Milestone 1 gross USDC", { exact: true })).toHaveAttribute("aria-invalid", "false");
  await panel().getByRole("button", { name: "Add milestone", exact: true }).click();
  await panel().getByLabel("Milestone 2 requirements", { exact: true }).fill("A completed server and documented production handover.");
  await panel().getByLabel("Milestone 2 gross USDC", { exact: true }).fill("500");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Mobile milestone form must not overflow horizontally");
  await page.screenshot({ path: path.join(output, "native-application-mobile-form.png"), fullPage: true });
  await panel().getByRole("button", { name: "Preview application", exact: true }).click();
  await expect(panel().getByText("Action preview ready. No transaction submitted.", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(panel().getByRole("region", { name: "Action preview", exact: true })).toBeFocused();
  await expect(panel().getByRole("region", { name: "Your application summary", exact: true })).toBeVisible();
  await acknowledgeAction("application"); await loseBroadcastResult();
  await panel().getByRole("button", { name: "Submit application", exact: true }).click();
  await expect(panel().getByText(/Outcome unconfirmed. Do not send this action again/)).toBeVisible({ timeout: 15_000 });
  const applicationHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  assert.equal(await child.applicationCount(), 1n);
  await recoverAction(applicationHash, fundingHash);
  await expect(panel().getByText("Application #1 confirmed onchain. No USDC payment was requested.", { exact: true })).toBeVisible({ timeout: 15_000 });
  assert.equal(await child.applicationCount(), 1n);
  assert.equal(await child.applicationOf(accounts[2]), 1n);
  assert.equal((await child.getApplication(1)).price, 900000000n);
  assert.equal(await token.balanceOf(requestAddress), 1000000000n);
  assert.equal(await token.balanceOf(accounts[2]), 0n);
  assert.equal(await token.allowance(accounts[2], requestAddress), 0n);
  assert.equal(await token.balanceOf(await treasury.getAddress()), 0n);
  actionReceipts.push({ action: "apply", hash: applicationHash });
  await page.screenshot({ path: path.join(output, "native-funding-application.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel().getByRole("heading", { name: "Apply to this request", exact: true })).toBeVisible();
  await expect(panel().getByRole("button", { name: "Preview application", exact: true })).not.toBeVisible();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Mobile action layout must not overflow horizontally");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: path.join(output, "native-funding-application-mobile.png"), fullPage: true });
  assert.deepEqual(errors, []);
  const actionReport = { scope: report.scope, request: requestAddress, actionReceipts, checks: ["Nonzero unequal allowance reset before exact approval", "Approval is separate from funding", "Lost approval result, reload, wrong hash and read-only recovery", "Funding rejection then explicit retry", "Actual budget transfer and exhausted exact allowance", "Over-budget proposal rejected before signing", "Two-stage application with lost-result/reload recovery and no duplicate", "No applicant token transfer/allowance or earned fee at submission", "Mobile 390px form, submission and recovery without horizontal overflow"], errors };
  await writeFile(path.join(output, "native-funding-applications-report.json"), JSON.stringify(actionReport, null, 2));
  console.log(JSON.stringify(actionReport, null, 2));

  // Fixture setup for the separate Organizer contest; selection/decline themselves use the UI.
  const firstChild = new Contract(await registry.requests(1), (await artifact("SponsoredRequest")).abi, provider);
  const firstAddress = await firstChild.getAddress(), firstTerms = await firstChild.getTerms();
  const exportedApplication = JSON.parse(await readFile(path.join(output, "application-intent.json"), "utf8"));
  const appText = exportedApplication.intent.document, appOne = JSON.parse(appText);
  for (const section of [appOne.proposal, appOne.agreement]) { section.request = firstAddress; section.briefHash = firstTerms.briefHash; }
  const hashDocument = (value) => keccak256(toUtf8Bytes(JSON.stringify(value)));
  const firstStages = appOne.agreement.milestones.map((stage) => ({
    requirementsHash: hashDocument({ schema: "bert.v4.milestone/1", request: firstAddress, briefHash: firstTerms.briefHash, index: stage.index, requirements: stage.requirements }),
    grossAmount: BigInt(stage.grossAmount), deliveryWindow: BigInt(stage.deliverySeconds),
  }));
  await (await token.mint(accounts[1], 1000000000n)).wait();
  await (await token.connect(await provider.getSigner(accounts[1])).approve(firstAddress, 1000000000n)).wait();
  await (await firstChild.connect(await provider.getSigner(accounts[1])).fund()).wait();
  await (await firstChild.connect(await provider.getSigner(accounts[2])).submitApplication(hashDocument(appOne.proposal), hashDocument(appOne.agreement), firstStages)).wait();

  const contestReceipts = [];
  const terms = await child.getTerms();
  await provider.send("evm_setNextBlockTimestamp", [Number(terms.applicationDeadline)]);
  await provider.send("evm_mine", []);
  async function setContest(actor, document = appText, chosen = "1") {
    // The existing mobile connector intentionally hides its text label, not its account state.
    await expect(page.getByText("Connected", { exact: true })).toBeAttached({ timeout: 30_000 });
    await page.evaluate((account) => window.__e2eSetAccount(account), actor);
    const selection = panel().locator("details").filter({ has: page.locator('section[aria-label="Contest selection"]') }).first();
    if (!await selection.evaluate(element => element.open)) await selection.locator("summary").first().click();
    await panel().getByRole("button", { name: "Refresh applications", exact: true }).click();
    await panel().getByLabel("Candidate ID (0 = reject all)", { exact: true }).fill(chosen);
    await panel().getByLabel("Application document or exported intent JSON", { exact: true }).fill(document);
    await panel().getByLabel("Reason for selection or rejection", { exact: true }).fill("This decision follows the fixed delivery checklist and proposed milestone agreement.");
  }
  async function previewContest(button) {
    await panel().getByRole("button", { name: button, exact: true }).click();
    await expect(panel().getByText("Action preview ready. No transaction submitted.", { exact: true })).toBeVisible({ timeout: 20_000 });
  }
  await setContest(accounts[4]);
  await previewContest("Preview Jury vote"); await acknowledgeAction("jury-first-vote");
  await loseBroadcastResult();
  await panel().getByRole("button", { name: "Cast Jury selection vote", exact: true }).click();
  await expect(panel().getByText(/Outcome unconfirmed. Do not send this action again/)).toBeVisible({ timeout: 20_000 });
  const voteHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  await recoverAction(voteHash, fundingHash);
  await expect(panel().getByText("Jury ballot confirmed. A vote alone does not award the request.", { exact: true })).toBeVisible({ timeout: 20_000 });
  assert.equal(await child.selectionVotes(1), 1n); assert.equal(await child.deliveryEscrow(), "0x0000000000000000000000000000000000000000");
  await setContest(accounts[1]);
  const sendsBeforeQuorum = await page.evaluate(() => window.__e2eTransactions.length);
  await panel().getByRole("button", { name: "Preview quorum execution", exact: true }).click();
  await expect(panel().getByRole("alert").filter({ hasText: "quorum has not been reached" })).toBeVisible();
  assert.equal(await page.evaluate(() => window.__e2eTransactions.length), sendsBeforeQuorum);
  await setContest(accounts[5]);
  await previewContest("Preview Jury vote"); await acknowledgeAction("jury-second-vote");
  await panel().getByRole("button", { name: "Cast Jury selection vote", exact: true }).click();
  await expect(panel().getByText("Jury ballot confirmed. A vote alone does not award the request.", { exact: true })).toBeVisible({ timeout: 20_000 });
  assert.equal(await child.selectionVotes(1), 2n); assert.equal(await child.status(), 1n);
  await setContest(accounts[1]);
  await previewContest("Preview quorum execution"); await acknowledgeAction("jury-award");
  await panel().getByRole("button", { name: "Execute Jury selection", exact: true }).click();
  await expect(panel().getByText("Application #1 awarded and its delivery escrow funded. Executor acceptance is still required.", { exact: true })).toBeVisible({ timeout: 20_000 });
  const awardHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  const escrowAddress = await child.deliveryEscrow();
  const escrow = new Contract(escrowAddress, (await artifact("SponsoredMilestoneEscrow")).abi, provider);
  assert.equal(await token.balanceOf(escrowAddress), 900000000n);
  assert.equal(await child.refundCredit(), 100000000n); assert.equal(await escrow.status(), 1n);
  await setContest(accounts[2], appText.replace("Implement", "Changed"));
  await panel().getByRole("button", { name: "Preview executor acceptance", exact: true }).click();
  await expect(panel().getByRole("alert").filter({ hasText: /does not match|not canonical/ })).toBeVisible();
  await setContest(accounts[2]);
  await previewContest("Preview executor acceptance"); await acknowledgeAction("executor-accept");
  await loseBroadcastResult();
  await panel().getByRole("button", { name: "Accept exact agreement", exact: true }).click();
  await expect(panel().getByText(/Outcome unconfirmed. Do not send this action again/)).toBeVisible({ timeout: 20_000 });
  const acceptHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  await recoverAction(acceptHash, awardHash);
  await expect(panel().getByText("Exact agreement accepted. The first milestone delivery clock has started.", { exact: true })).toBeVisible({ timeout: 20_000 });
  assert.equal(await escrow.status(), 2n); assert.equal(await escrow.currentMilestone(), 0n);
  assert((await escrow.deliveryDeadline()) > BigInt((await provider.getBlock("latest")).timestamp));
  assert.equal(await token.balanceOf(accounts[2]), 0n);
  contestReceipts.push({ action: "jury-vote", hash: voteHash }, { action: "jury-award", hash: awardHash }, { action: "executor-accept", hash: acceptHash });

  await page.goto(`${baseURL}/v4/requests/direct/1`, { waitUntil: "domcontentloaded" });
  await setContest(accounts[1], JSON.stringify(appOne));
  await previewContest("Preview Organizer selection"); await acknowledgeAction("organizer-award");
  await panel().getByRole("button", { name: "Confirm Organizer selection", exact: true }).click();
  await expect(panel().getByText("Application #1 awarded and its delivery escrow funded. Executor acceptance is still required.", { exact: true })).toBeVisible({ timeout: 20_000 });
  contestReceipts.push({ action: "organizer-award", hash: await page.evaluate(() => window.__e2eTransactions.at(-1)) });
  const declinedEscrow = new Contract(await firstChild.deliveryEscrow(), (await artifact("SponsoredMilestoneEscrow")).abi, provider);
  await setContest(accounts[2], JSON.stringify(appOne));
  await previewContest("Preview executor decline"); await acknowledgeAction("executor-decline");
  await panel().getByRole("button", { name: "Decline selected order", exact: true }).click();
  await expect(panel().getByText("Order declined. Unapproved funds became sponsor credit; no executor payment is asserted.", { exact: true })).toBeVisible({ timeout: 20_000 });
  assert.equal(await declinedEscrow.status(), 6n); assert.equal(await declinedEscrow.credits(firstAddress), 900000000n);
  contestReceipts.push({ action: "executor-decline", hash: await page.evaluate(() => window.__e2eTransactions.at(-1)) });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: path.join(output, "native-contest-mobile.png"), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
  const contestReport = { scope: report.scope, fixtureSetup: "The additional Organizer request was funded/applied through owned-node fixture calls; its award and decline were browser actions. Jury creation/funding/application/ballots/award/acceptance used the UI.", contestReceipts, checks: ["Fixed Jury two-of-three, one vote does not award", "Quorum failure stops before wallet", "Lost ballot result/reload/wrong-hash recovery", "Separate quorum execution with actual escrow funding and price savings", "Tampered application blocks executor acceptance", "Lost acceptance result/reload/exact recovery starts first milestone once", "Organizer selection and executor decline create sponsor refund credit", "No executor wallet payment before accepted milestone", "Mobile contest form and recovery without horizontal overflow"], errors };
  await writeFile(path.join(output, "native-contest-report.json"), JSON.stringify(contestReport, null, 2));
  console.log(JSON.stringify(contestReport, null, 2));

  const deliveryReceipts = [];
  async function deliveryActor(actor) {
    await expect(page.getByText("Connected", { exact: true })).toBeAttached({ timeout: 30_000 });
    await page.evaluate((account) => window.__e2eSetAccount(account), actor);
    await panel().getByRole("button", { name: "Refresh delivery", exact: true }).click();
  }
  async function deliveryAction(preview, send, name, { lost = false } = {}) {
    await expect(panel().getByRole("button", { name: preview, exact: true })).toBeEnabled({ timeout: 30_000 });
    await previewContest(preview); await acknowledgeAction(name);
    if (lost) await loseBroadcastResult();
    await panel().getByRole("button", { name: send, exact: true }).click();
    if (lost) {
      await expect(panel().getByText(/Outcome unconfirmed. Do not send this action again/)).toBeVisible({ timeout: 30_000 });
      const tx = await page.evaluate(() => window.__e2eTransactions.at(-1));
      await recoverAction(tx, acceptHash);
    }
    await expect(panel().getByRole("heading", { name: "Action status", exact: true }).locator("..")).toContainText(/confirmed onchain|Milestone Jury ballot confirmed\.|actual fixed-payee USDC transfer is confirmed|actual fixed-Treasury USDC transfer is confirmed|collected and recorded by its canonical router|recorded as organizer credit|started onchain|settled onchain/, { timeout: 30_000 });
    const tx = await page.evaluate(() => window.__e2eTransactions.at(-1));
    assert.equal((await provider.getTransactionReceipt(tx)).status, 1);
    deliveryReceipts.push({ action: name, hash: tx });
    await panel().getByRole("button", { name: "Refresh delivery", exact: true }).click();
  }
  // The declined Organizer request returns only its original unused budget to its fixed sponsor.
  await deliveryActor(accounts[7]);
  const organizerBeforeRefund = await token.balanceOf(accounts[1]);
  await deliveryAction("Preview collect delivery refund", "Collect delivery refund", "declined-refund-collect");
  assert.equal(await firstChild.refundCredit(), 1000000000n);
  await deliveryAction("Preview organizer refund withdrawal", "Withdraw organizer refund", "declined-refund-withdraw");
  assert.equal(await token.balanceOf(accounts[1]), organizerBeforeRefund + 1000000000n);
  assert.equal(await firstChild.refundCredit(), 0n);

  await page.goto(`${baseURL}/v4/requests/direct/2`, { waitUntil: "domcontentloaded" });
  await deliveryActor(accounts[2]);
  await panel().getByLabel("Milestone evidence and delivery links", { exact: true }).fill("First delivery: reproducible source and tests; reviewers should request the missing checklist.");
  await deliveryAction("Preview milestone proof", "Submit milestone proof", "milestone-proof-first", { lost: true });
  const firstProofIntent = await readFile(path.join(output, "milestone-proof-first-intent.json"), "utf8");
  assert.equal(await escrow.reviewId(), 1n); assert.equal(await escrow.status(), 3n);
  async function juryProof(document, decision, prefix) {
    for (const [i, actor] of accounts.slice(4, 6).entries()) {
      await deliveryActor(actor);
      await panel().getByLabel("Proof document or exported proof intent JSON", { exact: true }).fill(document);
      await panel().getByLabel("Milestone review decision", { exact: true }).selectOption(decision);
      await panel().getByLabel("Milestone review reason", { exact: true }).fill("I checked the reproducible delivery against the fixed checklist and agree with this review.");
      await deliveryAction("Preview milestone Jury vote", "Cast milestone Jury vote", `${prefix}-vote-${i + 1}`);
      if (i === 0) assert.equal(await escrow.status(), 3n, "A single ballot must not decide the stage");
    }
    await deliveryActor(accounts[7]);
    await panel().getByLabel("Proof document or exported proof intent JSON", { exact: true }).fill(document);
    await deliveryAction("Preview milestone quorum execution", "Execute milestone Jury decision", `${prefix}-execute`);
  }
  await juryProof(firstProofIntent, "reject", "first-correction");
  assert.equal(await escrow.correctionUsed(), true); assert.equal(await escrow.status(), 2n);
  assert.equal(await escrow.earnedFee(), 0n); assert.equal(await token.balanceOf(accounts[2]), 0n);
  await deliveryActor(accounts[2]);
  await panel().getByLabel("Milestone evidence and delivery links", { exact: true }).fill("Corrected first delivery: full reproducible source, tests and the previously missing acceptance checklist.");
  await deliveryAction("Preview milestone proof", "Submit milestone proof", "milestone-proof-corrected");
  const correctedProof = await readFile(path.join(output, "milestone-proof-corrected-intent.json"), "utf8");
  assert.equal(await escrow.reviewId(), 2n);
  await deliveryActor(accounts[4]);
  await panel().getByLabel("Proof document or exported proof intent JSON", { exact: true }).fill(firstProofIntent);
  await panel().getByLabel("Milestone review reason", { exact: true }).fill("This deliberately references the obsolete proof attempt.");
  await panel().getByRole("button", { name: "Preview milestone Jury vote", exact: true }).click();
  await expect(panel().getByRole("alert").filter({ hasText: "does not match the live milestone" })).toBeVisible();
  await juryProof(correctedProof, "approve", "corrected-approval");
  assert.equal(await escrow.approvedGross(), 400000000n); assert.equal(await escrow.earnedFee(), 12000000n);
  assert.equal(await escrow.credits(accounts[2]), 388000000n); assert.equal(await token.balanceOf(accounts[2]), 0n);
  await deliveryActor(accounts[2]);
  await expect(panel().getByRole("button", { name: "Preview start next milestone", exact: true })).toBeDisabled();
  await deliveryAction("Preview executor withdrawal", "Withdraw executor credit", "first-executor-withdraw", { lost: true });
  assert.equal(await token.balanceOf(accounts[2]), 388000000n);
  await deliveryAction("Preview collect earned fee", "Collect earned V4 fee", "first-fee-collect");
  await deliveryAction("Preview forward recorded revenue", "Forward recorded revenue", "first-fee-forward");
  assert.equal(await token.balanceOf(await treasury.getAddress()), 12000000n);
  await deliveryAction("Preview start next milestone", "Start next milestone", "second-milestone-start");
  await panel().getByLabel("Milestone evidence and delivery links", { exact: true }).fill("Final delivery: integrated working source, regression tests and complete reproducible documentation.");
  await deliveryAction("Preview milestone proof", "Submit milestone proof", "milestone-proof-final");
  await juryProof(await readFile(path.join(output, "milestone-proof-final-intent.json"), "utf8"), "approve", "final-approval");
  assert.equal(await escrow.status(), 5n); assert.equal(await escrow.earnedFee(), 27000000n);
  await deliveryActor(accounts[7]);
  await deliveryAction("Preview executor withdrawal", "Withdraw executor credit", "final-executor-withdraw");
  assert.equal(await token.balanceOf(accounts[2]), 873000000n);
  await deliveryAction("Preview collect earned fee", "Collect earned V4 fee", "final-fee-collect");
  await deliveryAction("Preview forward recorded revenue", "Forward recorded revenue", "final-fee-forward");
  assert.equal(await token.balanceOf(await treasury.getAddress()), 27000000n);
  assert.equal(await escrow.totalCredits(), 0n); assert.equal(await token.balanceOf(escrowAddress), 0n);
  await page.screenshot({ path: path.join(output, "native-delivery-mobile.png"), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
  const deliveryReport = { scope: report.scope, deliveryReceipts, checks: ["Declined delivery refund recognized and withdrawn by relayer to fixed organizer", "Real proof broadcast with lost response/reload/read-only recovery", "Two Jury rejections open one correction without earning fees", "Corrected proof increments review ID; obsolete proof is refused before signing", "Full quorum execution vests 388 net and 12 fee for first 400 gross without wallet transfer", "Next stage disabled until executor credit withdrawn", "Actual executor transfer with lost response and exact recovery", "Separate fee collection and actual fixed Treasury forwarding", "Second stage completion: 900 gross, 873 executor and 27 Treasury", "Mobile delivery form without horizontal overflow"], errors };
  await writeFile(path.join(output, "native-delivery-report.json"), JSON.stringify(deliveryReport, null, 2));
  console.log(JSON.stringify(deliveryReport, null, 2));

  // An additional fixed Organizer fixture isolates its positive delivery lane;
  // selection, agreement acceptance, proof, review and settlement remain UI calls.
  const now = (await provider.getBlock("latest")).timestamp;
  const positiveTerms = { ...firstTerms.toObject(), applicationDeadline: now + 120, selectionDeadline: now + 3600 };
  const positiveRegistry = registry.connect(await provider.getSigner(accounts[1]));
  await (await positiveRegistry.createRequest(positiveTerms, [], 0)).wait();
  const positiveId = await registry.requestCount();
  const positiveAddress = await registry.requests(positiveId);
  const positiveChild = new Contract(positiveAddress, (await artifact("SponsoredRequest")).abi, provider);
  const positiveDocument = structuredClone(appOne);
  for (const section of [positiveDocument.proposal, positiveDocument.agreement]) section.request = positiveAddress;
  positiveDocument.agreement.milestones = positiveDocument.agreement.milestones.slice(0, 1);
  const positiveStages = [{ ...firstStages[0], requirementsHash: hashDocument({ schema: "bert.v4.milestone/1",
    request: positiveAddress, briefHash: firstTerms.briefHash, index: 0,
    requirements: positiveDocument.agreement.milestones[0].requirements }) }];
  await (await token.mint(accounts[1], 1000000000n)).wait();
  await (await token.connect(await provider.getSigner(accounts[1])).approve(positiveAddress, 1000000000n)).wait();
  await (await positiveChild.connect(await provider.getSigner(accounts[1])).fund()).wait();
  await (await positiveChild.connect(await provider.getSigner(accounts[2])).submitApplication(
    hashDocument(positiveDocument.proposal), hashDocument(positiveDocument.agreement), positiveStages)).wait();
  await provider.send("evm_setNextBlockTimestamp", [positiveTerms.applicationDeadline]);
  await provider.send("evm_mine", []);
  await page.goto(`${baseURL}/v4/requests/direct/${positiveId}`, { waitUntil: "domcontentloaded" });
  await setContest(accounts[1], JSON.stringify(positiveDocument));
  await previewContest("Preview Organizer selection"); await acknowledgeAction("positive-organizer-award");
  await panel().getByRole("button", { name: "Confirm Organizer selection", exact: true }).click();
  await expect(panel().getByText("Application #1 awarded and its delivery escrow funded. Executor acceptance is still required.", { exact: true })).toBeVisible();
  await setContest(accounts[2], JSON.stringify(positiveDocument));
  await previewContest("Preview executor acceptance"); await acknowledgeAction("positive-organizer-accept");
  await panel().getByRole("button", { name: "Accept exact agreement", exact: true }).click();
  await expect(panel().getByText("Exact agreement accepted. The first milestone delivery clock has started.", { exact: true })).toBeVisible();
  const positiveEscrow = new Contract(await positiveChild.deliveryEscrow(), (await artifact("SponsoredMilestoneEscrow")).abi, provider);
  const positiveStart = deliveryReceipts.length;
  const executorBefore = await token.balanceOf(accounts[2]);
  const treasuryBefore = await token.balanceOf(await treasury.getAddress());
  const sponsorBefore = await token.balanceOf(accounts[1]);
  await deliveryActor(accounts[2]);
  await panel().getByLabel("Milestone evidence and delivery links", { exact: true }).fill("Completed Organizer delivery: reproducible source, tests and the exact fixed acceptance checklist.");
  await deliveryAction("Preview milestone proof", "Submit milestone proof", "positive-organizer-proof");
  await deliveryActor(accounts[1]);
  await panel().getByLabel("Proof document or exported proof intent JSON", { exact: true }).fill(
    await readFile(path.join(output, "positive-organizer-proof-intent.json"), "utf8"));
  await panel().getByLabel("Milestone review reason", { exact: true }).fill("I verified the delivered source and tests against the agreed checklist.");
  await panel().getByLabel("Milestone review decision", { exact: true }).selectOption("approve");
  await deliveryAction("Preview Organizer review", "Confirm Organizer review", "positive-organizer-review", { lost: true });
  assert.equal(await positiveEscrow.status(), 5n);
  assert.equal(await positiveEscrow.approvedGross(), 400000000n);
  assert.equal(await token.balanceOf(accounts[2]), executorBefore, "Approval must only vest credit, never transfer automatically");
  await deliveryActor(accounts[7]);
  await deliveryAction("Preview executor withdrawal", "Withdraw executor credit", "positive-organizer-withdraw");
  await deliveryAction("Preview collect earned fee", "Collect earned V4 fee", "positive-organizer-fee");
  await deliveryAction("Preview forward recorded revenue", "Forward recorded revenue", "positive-organizer-forward");
  await deliveryAction("Preview organizer refund withdrawal", "Withdraw organizer refund", "positive-organizer-savings");
  assert.equal(await token.balanceOf(accounts[2]), executorBefore + 388000000n);
  assert.equal(await token.balanceOf(await treasury.getAddress()), treasuryBefore + 12000000n);
  assert.equal(await token.balanceOf(accounts[1]), sponsorBefore + 600000000n);
  assert.equal(await token.balanceOf(await positiveEscrow.getAddress()), 0n);
  assert.equal(await positiveEscrow.totalCredits(), 0n);
  assert.equal(await positiveChild.refundCredit(), 0n);
  assert.deepEqual(errors, []);
  const organizerReport = { scope: report.scope, buildMode: process.env.V4_BROWSER_PRODUCTION === "1" ? "production-webpack" : "development",
    fixtureSetup: "Additional Organizer creation/funding/application use owned-node calls. Selection, acceptance, proof, Organizer review, withdrawals, earned fees and savings refund use the real browser controls.",
    deliveryReceipts: deliveryReceipts.slice(positiveStart), checks: ["Organizer approves its exact current proof with lost result/reload/exact recovery",
      "Approval vests credit without automatic transfer", "400 MockUSDC gross =388 executor +12 Treasury; 600 original sponsor savings returned",
      "Permissionless relayer cannot redirect executor/refund/Treasury funds", "Completed escrow has zero balance and outstanding credits"], errors };
  await writeFile(path.join(output, "native-organizer-delivery-report.json"), JSON.stringify(organizerReport, null, 2));
  console.log(JSON.stringify(organizerReport, null, 2));
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(output, "native-failure.png"), fullPage: true }).catch(() => {});
    await writeFile(path.join(output, "native-failure.txt"), `${page.url()}\n${await page.locator("body").innerText()}\nPage errors: ${JSON.stringify(errors)}`).catch(() => {});
  }
  throw error;
} finally {
  await browser?.close(); provider?.destroy();
  for (const child of children.reverse()) {
    if (child.exitCode === null) { child.kill("SIGTERM"); await Promise.race([once(child, "exit"), new Promise((resolve) => setTimeout(resolve, 5000))]); }
    await writeFile(path.join(output, `${child.name}.log`), child.log);
  }
  await writeFile(path.join(root, "next-env.d.ts"), nextEnv);
}

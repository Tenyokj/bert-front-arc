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
const output = path.join(root, ".e2e-results/v4-community");
const rpc = "http://127.0.0.1:18546", baseURL = "http://127.0.0.1:13001";
const require = createRequire(path.join(core, "package.json"));
const { Contract, ContractFactory, JsonRpcProvider, getCreateAddress, keccak256, id } = require("ethers");
const children = [], receipts = [], errors = [];
let provider, browser, page;
const nextEnv = await readFile(path.join(root, "next-env.d.ts"), "utf8");
async function free(port) {
  const server = net.createServer(); server.listen(port, "127.0.0.1");
  await Promise.race([once(server, "listening"), once(server, "error").then(([error]) => { throw error; })]);
  await new Promise((resolve) => server.close(resolve));
}
function start(name, args, cwd, env) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  child.name = name; child.log = "";
  child.stdout.on("data", (value) => { child.log += value; }); child.stderr.on("data", (value) => { child.log += value; });
  children.push(child); return child;
}
async function ready(check, child) {
  for (let i = 0; i < 180; i++) {
    if (child.exitCode !== null) throw new Error(child.log.slice(-4000));
    try { if (await check()) return; } catch { /* owned local process is starting */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${child.name} readiness timed out`);
}
async function artifact(name) {
  async function find(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) { const match = await find(target); if (match) return match; }
      else if (entry.name === `${name}.json`) return JSON.parse(await readFile(target, "utf8"));
    }
  }
  const result = await find(path.join(core, "artifacts/contracts"));
  assert(result?.bytecode?.startsWith("0x"), `Compile Core first: missing ${name}`);
  return result;
}
async function deploy(name, args = [], libraries = {}) {
  const a = await artifact(name); let bytecode = a.bytecode;
  for (const file of Object.values(a.linkReferences ?? {})) for (const [library, references] of Object.entries(file)) {
    assert(libraries[library], `Missing reviewed local library ${library}`);
    for (const { start, length } of references) bytecode = bytecode.slice(0, 2 + start * 2) + libraries[library].slice(2).padStart(length * 2, "0") + bytecode.slice(2 + (start + length) * 2);
  }
  const contract = await new ContractFactory(a.abi, bytecode, await provider.getSigner(0)).deploy(...args);
  await contract.waitForDeployment(); return contract;
}

try {
  await mkdir(output, { recursive: true }); await free(18546); await free(13001);
  const cleanEnv = { ...process.env, DEPLOYER_KEY: "", ARC_TESTNET_RPC_URL: "", SEPOLIA_RPC_URL: "", LOCAL_RPC_URL: rpc };
  const node = start("community-node", [path.join(core, "node_modules/hardhat/dist/src/cli.js"), "node", "--network", "hardhat", "--hostname", "127.0.0.1", "--port", "18546"], core, cleanEnv);
  provider = new JsonRpcProvider(rpc, undefined, { cacheTimeout: -1 }); provider.pollingInterval = 100;
  await ready(async () => (await provider.getNetwork()).chainId === 31337n, node);
  const accounts = await provider.send("eth_accounts", []);
  const token = await deploy("MockUSDC"), verifier = await deploy("MockHumanVerifier");
  const reserve = await deploy("MockV3GlobalBertReserve", [await token.getAddress()]);
  const helpers = [];
  for (const name of ["CommunityTreasuryDeployer", "CommunityMembershipSnapshotModuleDeployer", "CommunityProposalModuleDeployer", "CommunityVotingModuleDeployer", "CommunityMilestoneModuleDeployer"]) helpers.push(await deploy(name));
  const implementation = await deploy("CommunityFactory");
  const init = implementation.interface.encodeFunctionData("initialize", [await helpers[0].getAddress(), await verifier.getAddress(), ...(await Promise.all(helpers.slice(1).map((value) => value.getAddress())))]);
  const proxyArtifact = require("@openzeppelin/contracts/build/contracts/TransparentUpgradeableProxy.json");
  const proxy = await new ContractFactory(proxyArtifact.abi, proxyArtifact.bytecode, await provider.getSigner(0)).deploy(await implementation.getAddress(), accounts[0], init);
  await proxy.waitForDeployment();
  const factory = new Contract(await proxy.getAddress(), implementation.interface, await provider.getSigner(0));
  const actions = await deploy("CommunityAdminActions");
  const origin = await deploy("CommunitySnapshotHubDeployer", [await factory.getAddress()], { CommunityAdminActions: await actions.getAddress() });
  const communityConfig = {
    name: "V4 native Community - LOCAL ONLY", metadataURI: "ipfs://local-only", usdc: await token.getAddress(), globalBertReserve: await reserve.getAddress(),
    initialAdmins: accounts.slice(0, 2), initialValidators: [accounts[2]], entryStakeUSDC: 10n, proposalBondUSDC: 5n, voteMinStakeUSDC: 1n,
    membershipExitCooldown: 1n, validatorApprovalThreshold: 1n, adminApprovalThreshold: 2n, binaryRejectionFeeBps: 0n, validatorRewardShareBps: 0n,
    validationWindow: 1n, binaryVotingDuration: 3600n, roundVotingDuration: 3600n, validatorRewardEpoch: 1n, validatorActiveThresholdBps: 5000n,
    validatorProposalPointsThreshold: 1n, executionRecipient: accounts[0], milestoneReviewDuration: 259200n, milestoneProofDuration: 1209600n,
  };
  await (await verifier.setVerified(accounts[0], true)).wait();
  const [communityId, treasuryAddress] = await factory.createCommunity.staticCall(communityConfig);
  await (await factory.createCommunity(communityConfig)).wait();
  let hubAddress = await origin.deployHub.staticCall(communityId, communityConfig);
  await (await origin.deployHub(communityId, communityConfig)).wait();
  await (await factory.activateCommunity(communityId, hubAddress)).wait();
  let hub = new Contract(hubAddress, (await artifact("CommunityHub")).abi, await provider.getSigner(0));
  for (const who of accounts.slice(8, 16)) {
    await (await verifier.setVerified(who, true)).wait(); await (await token.mint(who, 10n)).wait();
    await (await token.connect(await provider.getSigner(who)).approve(treasuryAddress, 10n)).wait();
    await (await hub.connect(await provider.getSigner(who)).joinCommunity()).wait();
  }
  let cutoff = BigInt(await provider.getBlockNumber()); await provider.send("evm_mine", []);
  const pool = await deploy("MockV4RevenuePool", [await token.getAddress()]);
  const treasury = await deploy("ProtocolRevenueTreasury", [await pool.getAddress(), await token.getAddress(), [accounts[4]], [10000]]);
  const escrowDeployer = await deploy("SponsoredEscrowDeployer"), juryDeployer = await deploy("SponsoredJuryDeployer");
  const futureRegistry = getCreateAddress({ from: accounts[0], nonce: await provider.getTransactionCount(accounts[0]) + 1 });
  const router = await deploy("SponsoredFeeRouter", [futureRegistry, await treasury.getAddress(), await token.getAddress(), 300]);
  const registry = await deploy("SponsoredRevenueRequestRegistry", [await escrowDeployer.getAddress(), await juryDeployer.getAddress(), await router.getAddress()]);
  const directory = await deploy("SponsoredCommunityRequestRegistry", [await registry.getAddress(), await origin.getAddress()]);
  const fixtureMint = await (await token.mint(accounts[3], 1000000000n)).wait();
  if (process.env.V4_GRAPH_CONTRACT_FIXTURE === "1") {
    const { settleGraphFixture } = await import("../../subgraph-v4/scripts/settle-fixture.mjs");
    const { escrow, policy } = await settleGraphFixture({ provider, token, registry, directory, router, treasury, accounts, hubAddress, cutoff, Contract, id });
    const { acceptV4Graph } = await import("../../subgraph-v4/scripts/accept-local.mjs");
    await acceptV4Graph({ provider, registry, directory, router, escrow, policy, output });
  } else {
  const tsconfig = JSON.parse(await readFile(path.join(root, "tsconfig.json"), "utf8"));
  await writeFile(path.join(output, "tsconfig.json"), JSON.stringify({ ...tsconfig, compilerOptions: { ...tsconfig.compilerOptions, baseUrl: "../.." }, include: tsconfig.include.map((value) => path.resolve(root, value)), exclude: tsconfig.exclude.map((value) => path.resolve(root, value)) }, null, 2));
  const frontend = await launchFixtureNext(start, "community-next", root, {
    ...cleanEnv, BERT_V4_COMMUNITY_E2E: "1", BERT_V4_E2E: "", NEXT_PUBLIC_DEFAULT_CHAIN: "hardhat", NEXT_PUBLIC_HARDHAT_RPC_URL: rpc,
    NEXT_PUBLIC_V4_CHAIN_ID: "31337", NEXT_PUBLIC_V4_REVENUE_REGISTRY_ADDRESS: await registry.getAddress(), NEXT_PUBLIC_V4_COMMUNITY_REGISTRY_ADDRESS: await directory.getAddress(),
    NEXT_PUBLIC_V4_TOKEN_ADDRESS: await token.getAddress(), NEXT_PUBLIC_V4_TREASURY_ADDRESS: await treasury.getAddress(),
    NEXT_PUBLIC_V4_CREATE_RUNTIME_HASH: keccak256(await provider.getCode(await registry.getAddress())), NEXT_PUBLIC_V4_TOKEN_RUNTIME_HASH: keccak256(await provider.getCode(await token.getAddress())),
    NEXT_PUBLIC_V4_COMMUNITY_RUNTIME_HASH: keccak256(await provider.getCode(await directory.getAddress())), NEXT_PUBLIC_V4_ORIGIN_RUNTIME_HASH: keccak256(await provider.getCode(await origin.getAddress())),
    NEXT_PUBLIC_V4_SNAPSHOT_FACTORY_RUNTIME_HASH: keccak256(await provider.getCode(await factory.getAddress())),
    NEXT_PUBLIC_V4_SNAPSHOT_IMPLEMENTATION_RUNTIME_HASH: keccak256(await provider.getCode(await implementation.getAddress())),
  }, "13001");
  await ready(async () => frontend.log.includes("Ready"), frontend);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(installWallet, { account: accounts[3], accounts, rpc });
  await context.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  page = await context.newPage(); page.on("pageerror", (error) => errors.push(error.message)); page.setDefaultTimeout(30_000);
  await page.goto(`${baseURL}/v4/create/community`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const connected = page.getByText("Connected", { exact: true }), connect = page.getByRole("button", { name: "Connect Wallet", exact: true });
  await expect.poll(async () => await connected.isVisible() || await connect.isVisible(), { timeout: 60_000 }).toBe(true);
  if (await connect.isVisible()) {
    try { await connect.click({ timeout: 5000 }); } catch (error) { if (!await connected.isVisible()) throw error; }
    const metamask = page.getByRole("button", { name: "MetaMask", exact: true });
    await expect.poll(async () => await connected.isVisible() || await metamask.isVisible()).toBe(true);
    if (!await connected.isVisible()) await metamask.click();
  }
  await expect(connected).toBeVisible({ timeout: 30_000 });
  // Create a SECOND Community through the real UI. The older fixture and its
  // Member stake custody remain untouched; the following V4 order uses this new Hub.
  await page.evaluate((account) => window.__e2eSetAccount(account), accounts[0]);
  await page.goto(`${baseURL}/v4/community/create`, { waitUntil: "domcontentloaded" });
  await page.setViewportSize({ width: 390, height: 844 });
  const setupForm = page.getByRole("form", { name: "Snapshot Community setup", exact: true });
  await expect(setupForm.getByRole("button", { name: "Preview next setup step", exact: true })).toBeEnabled();
  await setupForm.getByLabel("Community name", { exact: true }).fill("UI-created snapshot Community");
  await setupForm.getByLabel("Admin addresses (blank = creator)", { exact: true }).fill(accounts.slice(0, 2).join(","));
  await setupForm.getByLabel("Validator addresses", { exact: true }).fill(accounts[2]);
  await setupForm.getByLabel("Membership stake (USDC)", { exact: true }).fill("0.00001");
  await setupForm.getByLabel("Member proposal bond (USDC)", { exact: true }).fill("0.000005");
  await setupForm.getByLabel("Minimum voting stake (USDC)", { exact: true }).fill("0.000001");
  await setupForm.getByText("Advanced governance and timing", { exact: true }).click();
  await setupForm.getByLabel("Admin approvals required", { exact: true }).fill("2");
  await setupForm.getByLabel("Binary rejection fee (bps)", { exact: true }).fill("1001");
  await expect(setupForm.getByLabel("Community name", { exact: true })).toHaveValue("UI-created snapshot Community");
  await setupForm.getByRole("button", { name: "Preview next setup step", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "contract limits" })).toBeVisible();
  assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, 0);
  await setupForm.getByLabel("Binary rejection fee (bps)", { exact: true }).fill("300");
  const setupReceipts = [];
  for (const [step, label] of [["reserve", "1. Reserve Treasury"], ["hub", "2. Create snapshot Hub"], ["activate", "3. Activate Community"]]) {
    await setupForm.getByRole("button", { name: "Preview next setup step", exact: true }).click();
    await expect(page.getByText("Snapshot setup preview ready. Nothing submitted.", { exact: true })).toBeVisible();
    const preview = page.getByRole("region", { name: "Snapshot setup preview", exact: true });
    const download = page.waitForEvent("download");
    await preview.getByRole("button", { name: "Download original setup backup", exact: true }).click();
    await (await download).saveAs(path.join(output, `snapshot-${step}-backup.json`));
    await preview.getByRole("checkbox", { name: "I saved the original configuration and exact intent.", exact: true }).check();
    await preview.getByRole("checkbox", { name: "I reviewed the roles, timings, gas cost and separate activation.", exact: true }).check();
    // Lose the response after the real Hub transaction, then reload and recover
    // the exact receipt. The UI must not expose a second deploy button.
    if (step === "hub") await page.evaluate(() => {
      const request = window.ethereum.request.bind(window.ethereum);
      window.ethereum.request = async (call) => { const result = await request(call); if (call.method === "eth_sendTransaction") throw new Error("Intentional snapshot Hub response loss after broadcast"); return result; };
    });
    await preview.getByRole("button", { name: label, exact: true }).click();
    if (step === "hub") {
      await expect(page.getByText("Setup outcome unconfirmed", { exact: true })).toBeVisible();
      await expect.poll(async () => (await page.evaluate(() => window.__e2eTransactions)).length).toBe(2);
      const tx = await page.evaluate(() => window.__e2eTransactions.at(-1));
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(setupForm.getByLabel("Community name", { exact: true })).toHaveValue("UI-created snapshot Community");
      await expect(setupForm.getByLabel("Membership stake (USDC)", { exact: true })).toHaveValue("0.00001");
      await expect(setupForm.getByRole("button", { name: "Preview next setup step", exact: true })).toBeDisabled();
      await page.getByLabel("Original snapshot setup hash", { exact: true }).fill(fixtureMint.hash);
      await page.getByRole("button", { name: "Recover setup (read-only)", exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: "exact original setup intent" })).toBeVisible();
      await page.getByLabel("Original snapshot setup hash", { exact: true }).fill(tx);
      await page.getByRole("button", { name: "Recover setup (read-only)", exact: true }).click();
    }
    await expect(page.getByRole("status").filter({ hasText: `${label} confirmed onchain.` })).toBeVisible({ timeout: 90000 });
    const tx = await page.evaluate(() => window.__e2eTransactions.at(-1));
    assert.equal((await provider.getTransactionReceipt(tx)).status, 1);
    setupReceipts.push({ step, hash: tx });
  }
  assert.equal(setupReceipts.length, 3);
  assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, 3, "Recovery did not resend a Hub deployment");
  assert.equal(await factory.communityCount(), 2n);
  const createdCommunity = await factory.getCommunity(2n);
  hubAddress = createdCommunity.hub;
  assert.equal(await origin.communityIdOf(hubAddress), 2n);
  assert.notEqual(await origin.membershipOf(hubAddress), "0x0000000000000000000000000000000000000000");
  await setupForm.getByRole("button", { name: "Preview next setup step", exact: true }).click();
  await expect(page.getByText("Origin-authenticated Community is active. No setup transaction is needed.", { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: path.join(output, "snapshot-setup-mobile.png"), fullPage: true });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await writeFile(path.join(output, "native-snapshot-creation-report.json"), JSON.stringify({ scope: "Local 31337/MockUSDC/injected TEST wallet, production-browser setup", setupReceipts, factory: await factory.getAddress(), origin: await origin.getAddress(), hub: hubAddress, communityId: "2", checks: ["Invalid Hub config rejected before reservation", "Three distinct UI transactions", "Lost Hub response/reload/wrong hash/exact read-only recovery", "No duplicate Hub send", "Canonical Factory activation and origin membership", "Mobile without horizontal overflow"], errors }, null, 2));
  if (process.env.V4_SNAPSHOT_SETUP_ONLY !== "1") {
  hub = new Contract(hubAddress, (await artifact("CommunityHub")).abi, await provider.getSigner(0));
  const membershipReceipts = [];
  const memberURL = `${baseURL}/v4/community/${hubAddress}/membership`;
  const memberLabels = { approve: "Approve exact entry stake", revoke: "Revoke entry allowance", join: "Join snapshot Community", requestExit: "Request membership exit", finalizeExit: "Return membership stake" };
  async function membershipAction(kind, loseResponse = false) {
    const label = memberLabels[kind], before = (await page.evaluate(() => window.__e2eTransactions)).length;
    await page.getByRole("button", { name: `Preview: ${label}`, exact: true }).click();
    const preview = page.getByRole("region", { name: "Membership transaction preview", exact: true });
    await expect(preview.getByRole("heading", { name: label, exact: true })).toBeVisible({ timeout: 60000 });
    const download = page.waitForEvent("download");
    await preview.getByRole("button", { name: "Download membership intent", exact: true }).click();
    await (await download).saveAs(path.join(output, `member-${membershipReceipts.length}-${kind}.json`));
    await preview.getByRole("checkbox", { name: "I saved this exact membership intent.", exact: true }).check();
    await preview.getByRole("checkbox", { name: "I reviewed the Community, spender, stake and exit rules.", exact: true }).check();
    if (loseResponse) await page.evaluate(() => {
      const request = window.ethereum.request.bind(window.ethereum);
      window.ethereum.request = async (call) => { const result = await request(call); if (call.method === "eth_sendTransaction") throw new Error("Intentional membership response loss after broadcast"); return result; };
    });
    await preview.getByRole("button", { name: label, exact: true }).click();
    if (loseResponse) {
      await expect(page.getByRole("heading", { name: "Membership outcome unconfirmed", exact: true })).toBeVisible();
      await expect.poll(async () => (await page.evaluate(() => window.__e2eTransactions)).length).toBe(before + 1);
      const tx = await page.evaluate(() => window.__e2eTransactions.at(-1));
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByRole("button", { name: `Preview: ${label}`, exact: true })).toBeDisabled();
      await page.getByLabel("Original membership hash", { exact: true }).fill(fixtureMint.hash);
      await page.getByRole("button", { name: "Recover membership (read-only)", exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: "exact canonical membership intent" })).toBeVisible();
      await page.getByLabel("Original membership hash", { exact: true }).fill(tx);
      await page.getByRole("button", { name: "Recover membership (read-only)", exact: true }).click();
    }
    await expect(page.getByRole("status").filter({ hasText: `${label} confirmed onchain.` })).toBeVisible({ timeout: 60000 });
    assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, before + 1, "Membership recovery did not resend");
    const tx = await page.evaluate(() => window.__e2eTransactions.at(-1));
    assert.equal((await provider.getTransactionReceipt(tx)).status, 1);
    membershipReceipts.push({ kind, hash: tx });
  }
  // Neither a forged Hub link nor an Admin role may cause a token approval.
  await page.goto(`${baseURL}/v4/community/${accounts[19]}/membership`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Preview: Approve exact entry stake", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "reviewed origin" })).toBeVisible();
  assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, 3);
  await page.goto(memberURL, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Preview: Approve exact entry stake", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "independent non-member" })).toBeVisible();
  assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, 3);
  for (const who of accounts.slice(8, 16)) {
    await (await token.mint(who, 10n)).wait();
    await page.evaluate((account) => window.__e2eSetAccount(account), who);
    await page.goto(memberURL, { waitUntil: "domcontentloaded" });
    if (who === accounts[8]) {
      // Fixture pre-existing wrong allowance: the UI must explicitly revoke, not overwrite it.
      await (await token.connect(await provider.getSigner(who)).approve(createdCommunity.treasury, 1n)).wait();
      await membershipAction("revoke");
    }
    await membershipAction("approve");
    assert.equal((await hub.getMember(who)).active, false, "Approval did not join automatically");
    await membershipAction("join", who === accounts[8]);
    assert.equal((await hub.getMember(who)).active, true);
    assert.equal(await token.allowance(who, createdCommunity.treasury), 0n);
  }
  // A separate probe exercises the complete stake-return path without reducing the order electorate.
  const exitProbe = accounts[17];
  await (await verifier.setVerified(exitProbe, true)).wait(); await (await token.mint(exitProbe, 10n)).wait();
  await page.evaluate((account) => window.__e2eSetAccount(account), exitProbe);
  await page.goto(memberURL, { waitUntil: "domcontentloaded" });
  await membershipAction("approve"); await membershipAction("join"); await membershipAction("requestExit");
  await page.getByRole("button", { name: "Preview: Return membership stake", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "cooldown" })).toBeVisible();
  await provider.send("evm_increaseTime", [86401]); await provider.send("evm_mine", []);
  await membershipAction("finalizeExit", true);
  assert.equal((await hub.getMember(exitProbe)).active, false); assert.equal(await token.balanceOf(exitProbe), 10n);
  assert.equal(await token.balanceOf(createdCommunity.treasury), 80n); assert.equal(await token.balanceOf(treasuryAddress), 80n);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: path.join(output, "snapshot-membership-mobile.png"), fullPage: true });
  assert.deepEqual(errors, []);
  const memberReport = { scope: "Local 31337/MockUSDC/injected TEST wallet, production-browser Member entry and exit", receipts: membershipReceipts, hub: hubAddress, membersJoinedThroughUI: 8, snapshotSetupReceipts: setupReceipts.length,
    checks: ["Forged Hub and governance role rejected before approval", "Explicit revoke of wrong allowance", "Separate exact approval and join for eight independent Members", "Lost join response/reload/wrong hash/exact read-only recovery, no resend", "Approval never auto-joins and no residual allowance after joins", "Separate probe exit request, early return blocked, active-time cooldown then actual stake return", "Lost stake-return response recovered without duplicate sends", "New Treasury retains eight Member stakes and old Treasury custody is untouched", "Mobile without horizontal overflow"], errors };
  await writeFile(path.join(output, "native-snapshot-membership-report.json"), JSON.stringify(memberReport, null, 2));
  console.log(JSON.stringify({ membershipReceipts: membershipReceipts.length, membersJoinedThroughUI: 8, errors }));
  if (process.env.V4_SNAPSHOT_MEMBERSHIP_ONLY !== "1") {
  cutoff = BigInt(await provider.getBlockNumber()); await provider.send("evm_mine", []);
  await page.evaluate((account) => { window.__e2eSetAccount(account); window.__e2eTransactions = []; sessionStorage.setItem("bert-e2e-transactions", "[]"); }, accounts[3]);
  await page.goto(`${baseURL}/v4/create/community`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.setViewportSize({ width: 390, height: 844 });
  const form = page.getByRole("form", { name: "Community brief creation", exact: true });
  await expect(form.getByRole("button", { name: "Check Community terms and preview", exact: true })).toBeEnabled();
  await form.getByLabel("Title", { exact: true }).fill("Independent Community server");
  await form.getByLabel("Requirements and acceptance criteria", { exact: true }).fill("Deliver the tested server configuration, reproducible deployment steps and passing acceptance evidence.");
  await form.getByLabel("Community Hub address", { exact: false }).fill(hubAddress);
  await form.getByLabel("Historical snapshot block", { exact: false }).fill("999999999");
  await form.getByLabel("Admin consent window (hours)", { exact: false }).fill("1");
  for (const label of ["Applications open for", "Selection window after intake", "Executor acceptance window", "Primary proof review", "Additional review grace", "One correction per stage", "Start next milestone within"]) await form.getByLabel(label, { exact: true }).fill("1");
  await expect(form.getByLabel("Title", { exact: true })).toHaveValue("Independent Community server");
  await form.getByRole("button", { name: "Check Community terms and preview", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "completed historical block" })).toBeVisible();
  assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, 0);
  await form.getByLabel("Historical snapshot block", { exact: false }).fill(cutoff.toString());
  async function creationPreview() {
    await form.getByRole("button", { name: "Check Community terms and preview", exact: true }).click();
    await expect(page.getByText("Community creation preview ready. Nothing submitted.", { exact: true })).toBeVisible();
    const downloading = page.waitForEvent("download"); await page.getByRole("button", { name: "Download Community brief and intent", exact: true }).click();
    await (await downloading).saveAs(path.join(output, "community-creation-intent.json"));
    await page.getByRole("checkbox", { name: /I saved the Community brief and exact intent/ }).check();
    await page.getByRole("checkbox", { name: /I reviewed the historical cutoff/ }).check();
  }
  await creationPreview(); await page.evaluate(() => { window.__e2eRejectNext = true; });
  await page.getByRole("button", { name: "Create unfunded Community draft", exact: true }).click();
  await expect(page.getByText("Rejected in wallet. No successful creation asserted.", { exact: true })).toBeVisible();
  assert.equal(await directory.requestCount(), 0n);
  await creationPreview();
  await page.evaluate(() => {
    const original = window.ethereum.request.bind(window.ethereum);
    window.ethereum.request = async (call) => { const result = await original(call); if (call.method === "eth_sendTransaction") throw new Error("Intentional local creation response loss after broadcast"); return result; };
  });
  await page.getByRole("button", { name: "Create unfunded Community draft", exact: true }).click();
  await expect(page.getByText(/Community creation outcome unconfirmed/)).toBeVisible();
  const creationHash = await page.evaluate(() => window.__e2eTransactions.at(-1));
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText(/Community creation outcome unconfirmed/)).toBeVisible();
  await expect(form.getByRole("button", { name: "Check Community terms and preview", exact: true })).toBeDisabled();
  await page.getByLabel("Original Community creation hash", { exact: true }).fill(fixtureMint.hash);
  await page.getByRole("button", { name: "Recover Community creation (read-only)", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not the saved Community creation intent" })).toBeVisible();
  await page.getByLabel("Original Community creation hash", { exact: true }).fill(creationHash);
  await page.getByRole("button", { name: "Recover Community creation (read-only)", exact: true }).click();
  await expect(page.getByText(/Unfunded Community draft confirmed/)).toBeVisible();
  assert.equal(await directory.requestCount(), 1n); assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, 1);
  const creation = await provider.getTransactionReceipt(creationHash);
  receipts.push({ action: "community-creation-with-read-only-recovery", hash: creationHash });
  const policy = new Contract(await directory.requests(1), (await artifact("SponsoredCommunityRequest")).abi, provider);
  const request = new Contract(await policy.request(), (await artifact("SponsoredRequest")).abi, provider);
  const consent = new Contract(await policy.consent(), (await artifact("SponsoredCommunityConsent")).abi, provider);
  const terms = await request.getTerms();
  assert.equal(await policy.funded(), false); assert.equal(await consent.consumed(), false);
  assert.equal(await token.balanceOf(accounts[3]), 1000000000n); assert.equal(await token.balanceOf(await request.getAddress()), 0n);
  assert.equal(await token.allowance(accounts[3], await policy.getAddress()), 0n);
  assert.equal(creation.logs.filter((log) => log.address.toLowerCase() === token.target.toLowerCase()).length, 0);
  await page.screenshot({ path: path.join(output, "community-creation-mobile.png"), fullPage: true });
  await page.getByRole("link", { name: "Inspect Community draft #1", exact: true }).click();
  const panel = () => page.getByRole("region", { name: "Community setup actions", exact: true });
  async function actor(who) {
    await expect(connected).toBeAttached(); await page.evaluate((account) => window.__e2eSetAccount(account), who);
    await panel().getByRole("button", { name: "Refresh Community setup", exact: true }).click();
  }
  async function action(preview, send, name, lost = false) {
    await expect(panel().getByRole("button", { name: preview, exact: true })).toBeEnabled();
    await panel().getByRole("button", { name: preview, exact: true }).click();
    await expect(panel().getByText("Community preview ready. No transaction submitted.", { exact: true })).toBeVisible();
    const downloading = page.waitForEvent("download"); await panel().getByRole("button", { name: "Download Community intent", exact: true }).click();
    await (await downloading).saveAs(path.join(output, `${name}.json`));
    await panel().getByRole("checkbox", { name: "I saved this Community intent.", exact: true }).check();
    await panel().getByRole("checkbox", { name: /I checked the exact terms/ }).check();
    if (lost) await page.evaluate(() => {
      const original = window.ethereum.request.bind(window.ethereum);
      window.ethereum.request = async (call) => { const result = await original(call); if (call.method === "eth_sendTransaction") throw new Error("Intentional local Community response loss after broadcast"); return result; };
    });
    await panel().getByRole("button", { name: send, exact: true }).click();
    if (lost) {
      await expect(panel().getByText(/Community outcome unconfirmed/)).toBeVisible();
      const tx = await page.evaluate(() => window.__e2eTransactions.at(-1));
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(panel().getByText(/Community outcome unconfirmed/)).toBeVisible();
      await expect(panel().getByRole("button", { name: "Preview applicant exclusions", exact: true })).toBeDisabled();
      await panel().getByLabel("Original Community transaction hash", { exact: true }).fill(creation.hash);
      await panel().getByRole("button", { name: "Recover Community action (read-only)", exact: true }).click();
      await expect(panel().getByRole("alert").filter({ hasText: /not the saved (Community|delivery) intent/ })).toBeVisible();
      await panel().getByLabel("Original Community transaction hash", { exact: true }).fill(tx);
      await panel().getByRole("button", { name: "Recover Community action (read-only)", exact: true }).click();
    }
      await expect(panel().getByRole("heading", { name: "Community action status", exact: true }).locator("..")).toContainText(/is confirmed for this Admin|allowance confirmed|funding confirmed:|exclusions confirmed onchain|revoked onchain|reset confirmed|Community application #\d+ confirmed|Community application withdrawal confirmed|Community selection ballot confirmed|Community selection execution confirmed|Community agreement acceptance confirmed|Community delivery confirmed:/, { timeout: 90_000 });
    const tx = await page.evaluate(() => window.__e2eTransactions.at(-1)); assert.equal((await provider.getTransactionReceipt(tx)).status, 1);
    receipts.push({ action: name, hash: tx }); console.log(`Community UI confirmed: ${name}`); await panel().getByRole("button", { name: "Refresh Community setup", exact: true }).click();
  }
  await actor(accounts[0]);
  await action("Preview Admin consent approval", "Approve exact Community terms", "admin-one-consent", true);
  assert.equal(await consent.approved(accounts[0]), true); assert.equal(await consent.consumed(), false);
  await actor(accounts[1]); await action("Preview Admin consent approval", "Approve exact Community terms", "admin-two-consent");
  await page.setViewportSize({ width: 390, height: 844 });
  await actor(accounts[3]);
  await panel().getByLabel("Approved current Admin addresses", { exact: true }).fill(accounts[0]);
  await panel().getByRole("button", { name: "Preview Community funding step", exact: true }).click();
  await expect(panel().getByRole("alert").filter({ hasText: "exactly the consent threshold" })).toBeVisible();
  await panel().getByLabel("Approved current Admin addresses", { exact: true }).fill(accounts.slice(0, 2).reverse().join("\n"));
  await action("Preview Community funding step", "Approve exact policy budget", "policy-token-approval");
  assert.equal(await policy.funded(), false); assert.equal(await consent.consumed(), false); assert.equal(await token.balanceOf(await request.getAddress()), 0n);
  await action("Preview Community funding step", "Fund consented Community request", "consented-funding", true);
  assert.equal(await policy.funded(), true); assert.equal(await consent.consumed(), true);
  assert.equal(await token.balanceOf(await policy.getAddress()), 0n); assert.equal(await token.balanceOf(await request.getAddress()), 1000000000n);
  assert.equal(await token.allowance(accounts[3], await policy.getAddress()), 0n); assert.equal(await token.allowance(await policy.getAddress(), await request.getAddress()), 0n);
  assert.equal(await token.balanceOf(treasuryAddress), 80n, "Existing Member stake custody must not pay the sponsored order");
  for (const [index, who] of [accounts[8], accounts[16]].entries()) {
    await actor(who);
    const applicationForm = panel().getByRole("form", { name: "Community executor application", exact: true });
    await applicationForm.getByLabel("Your approach", { exact: true }).fill(`Executor ${index}: build a reproducible server and provide acceptance evidence.`);
    await applicationForm.getByLabel("Delivery agreement and acceptance criteria", { exact: true }).fill("Acceptance requires agreed server behavior, reproducible tests and deployment instructions.");
    await applicationForm.getByLabel("Milestone 1 requirements", { exact: true }).fill("Deliver the working server configuration and passing tests.");
    await applicationForm.getByLabel("Milestone 1 gross USDC", { exact: true }).fill("1001");
    await applicationForm.getByRole("button", { name: "Preview Community application", exact: true }).click();
    await expect(panel().getByRole("alert").filter({ hasText: "exceeds this request's budget" })).toBeVisible();
    assert.equal(await request.applicationOf(who), 0n);
    await applicationForm.getByLabel("Milestone 1 gross USDC", { exact: true }).fill("400");
    await applicationForm.getByRole("button", { name: "Add milestone", exact: true }).click();
    await applicationForm.getByLabel("Milestone 2 requirements", { exact: true }).fill("Deliver the final deployment documentation and handover.");
    await applicationForm.getByLabel("Milestone 2 gross USDC", { exact: true }).fill("400");
    const before = (await page.evaluate(() => window.__e2eTransactions)).length;
    await action("Preview Community application", "Submit Community application", index === 0 ? "member-application" : "nonmember-application", index === 0);
    assert.equal((await page.evaluate(() => window.__e2eTransactions)).length, before + 1);
    assert.equal(await request.applicationOf(who), BigInt(index + 1));
    const applicationReceipt = await provider.getTransactionReceipt(await page.evaluate(() => window.__e2eTransactions.at(-1)));
    assert.equal(applicationReceipt.logs.filter((log) => log.address.toLowerCase() === token.target.toLowerCase()).length, 0);
    assert.equal(await token.allowance(who, await request.getAddress()), 0n);
    if (index === 0) {
      await action("Preview withdraw Community application", "Withdraw my Community application", "member-withdrawal", true);
      assert.equal((await request.getApplication(1n)).withdrawn, true); assert.equal(await request.applicationOf(who), 1n);
      await expect(panel().getByText(/Your application slot is already used/)).toBeVisible();
      await expect(panel().getByRole("button", { name: "Preview Community application", exact: true })).toHaveCount(0);
      await page.screenshot({ path: path.join(output, "community-application-mobile.png"), fullPage: true });
    }
  }
  assert.equal(await token.balanceOf(await request.getAddress()), 1000000000n);
  assert.equal(await token.balanceOf(treasuryAddress), 80n);
  await provider.send("evm_setNextBlockTimestamp", [Number(terms.applicationDeadline)]); await provider.send("evm_mine", []);
  await actor(accounts[7]); await panel().getByLabel("Applicant exclusion batch (1-64)", { exact: true }).fill("1");
  await action("Preview applicant exclusions", "Process next applicant exclusions", "exclude-first-withdrawn");
  assert.equal(await policy.processedApplications(), 1n); assert.equal(await policy.excluded(accounts[8]), true); assert.equal(await policy.electorateSealed(), false); assert.equal(await policy.threshold(), 0n);
  await action("Preview applicant exclusions", "Process next applicant exclusions", "exclude-final-and-seal");
  assert.equal(await policy.processedApplications(), 2n); assert.equal(await policy.electorateSealed(), true); assert.equal(await policy.eligiblePopulation(), 7n); assert.equal(await policy.threshold(), 4n);
  await actor(accounts[8]); await expect(panel().getByText("Not eligible for this snapshot/order", { exact: true })).toBeVisible();
  const contest = () => panel().getByRole("region", { name: "Community selection and acceptance", exact: true });
  await expect(contest().getByRole("button", { name: "Preview Member selection vote", exact: true })).toBeDisabled();
  const candidateDocument = await readFile(path.join(output, "nonmember-application.json"), "utf8");
  async function inspectCandidate() {
    await contest().getByLabel("Candidate ID (0 = reject all)", { exact: true }).fill("2");
    await contest().getByLabel("Readable candidate agreement or exported application intent", { exact: true }).fill(candidateDocument);
    await contest().getByLabel("Why this selection or rejection?", { exact: true }).fill("The proposed server and handover meet our fixed acceptance criteria.");
  }
  for (const [i, who] of accounts.slice(9, 13).entries()) {
    await actor(who); await inspectCandidate();
    if (i === 0) {
      await contest().getByRole("button", { name: "Preview Community selection execution", exact: true }).click();
      await expect(panel().getByRole("alert").filter({ hasText: "quorum has not been reached" })).toBeVisible();
    }
    await action("Preview Member selection vote", "Cast Community selection vote", `member-selection-${i + 1}`, i === 0);
    assert.equal(await policy.selectionBallots(who), 3n); assert.equal(await policy.selectionVotes(2n), BigInt(i + 1));
    assert.equal(await request.selectedApplication(), 0n, "A ballot is not automatic execution");
  }
  await actor(accounts[7]); await inspectCandidate();
  await action("Preview Community selection execution", "Execute Community selection", "member-quorum-award", true);
  assert.equal(await request.selectedApplication(), 2n);
  const escrow = new Contract(await request.deliveryEscrow(), (await artifact("SponsoredMilestoneEscrow")).abi, provider);
  assert.equal(await token.balanceOf(escrow.target), 800000000n); assert.equal(await request.refundCredit(), 200000000n);
  assert.equal(await token.balanceOf(accounts[16]), 0n, "An award is not an executor payout");
  assert.equal((await escrow.decisionAuthority()).toLowerCase(), policy.target.toLowerCase());
  await actor(accounts[16]); await inspectCandidate();
  await action("Preview Community agreement acceptance", "Accept Community delivery agreement", "community-executor-acceptance", true);
  assert.equal(await escrow.status(), 2n); assert((await escrow.deliveryDeadline()) > 0n);
  assert.equal(await token.balanceOf(treasuryAddress), 80n);
  const delivery = () => panel().getByRole("region", { name: "Milestone delivery", exact: true });
  async function refreshDelivery() {
    await delivery().getByRole("button", { name: "Refresh delivery", exact: true }).click();
    await expect(delivery().getByText("Reading the canonical delivery and fixed-payee credits…", { exact: true })).toHaveCount(0);
  }
  await delivery().getByLabel("Milestone evidence and delivery links", { exact: true }).fill("Initial reproducible server, tests and deployment checklist for the first stage.");
  await action("Preview milestone proof", "Submit milestone proof", "community-proof-initial", true);
  assert.equal(await escrow.status(), 3n); assert.equal(await escrow.reviewId(), 1n);
  const initialProof = await readFile(path.join(output, "community-proof-initial.json"), "utf8");
  async function memberReview(proof, decision, prefix) {
    for (const [i, who] of accounts.slice(9, 13).entries()) {
      await actor(who); await refreshDelivery();
      await delivery().getByLabel("Proof document or exported proof intent JSON", { exact: true }).fill(proof);
      await delivery().getByLabel("Milestone review decision", { exact: true }).selectOption(decision);
      await delivery().getByLabel("Milestone review reason", { exact: true }).fill(decision === "approve" ? "The delivered evidence meets the agreed requirements and reproducible acceptance tests." : "The evidence is missing a required reproducibility step; submit the one allowed correction.");
      await action("Preview milestone Member vote", "Cast milestone Member vote", `${prefix}-member-${i + 1}`, i === 0 && prefix === "correction");
      assert.equal((await policy.tallies(await escrow.reviewId())).executed, false, "Ballots must not execute a decision automatically");
    }
    await actor(accounts[7]); await refreshDelivery();
    await delivery().getByLabel("Proof document or exported proof intent JSON", { exact: true }).fill(proof);
    await action("Preview milestone quorum execution", "Execute milestone Member decision", `${prefix}-execute`, prefix === "corrected-approval");
  }
  await memberReview(initialProof, "reject", "correction");
  assert.equal(await escrow.status(), 2n); assert.equal(await escrow.correctionUsed(), true);
  await actor(accounts[16]); await refreshDelivery();
  await delivery().getByLabel("Milestone evidence and delivery links", { exact: true }).fill("Corrected reproducible server, full test instructions and completed acceptance checklist.");
  await action("Preview milestone proof", "Submit milestone proof", "community-proof-corrected");
  assert.equal(await escrow.reviewId(), 2n);
  const correctedProof = await readFile(path.join(output, "community-proof-corrected.json"), "utf8");
  await actor(accounts[9]); await refreshDelivery();
  await delivery().getByLabel("Proof document or exported proof intent JSON", { exact: true }).fill(initialProof);
  await delivery().getByLabel("Milestone review reason", { exact: true }).fill("This stale proof must not approve the corrected attempt.");
  await delivery().getByRole("button", { name: "Preview milestone Member vote", exact: true }).click();
  await expect(panel().getByRole("alert").filter({ hasText: "does not match the live milestone" })).toBeVisible();
  await memberReview(correctedProof, "approve", "corrected-approval");
  assert.equal(await escrow.status(), 4n); assert.equal(await escrow.credits(accounts[16]), 388000000n);
  assert.equal(await token.balanceOf(accounts[16]), 0n);
  await actor(accounts[16]); await refreshDelivery();
  await expect(delivery().getByRole("button", { name: "Preview start next milestone", exact: true })).toBeDisabled();
  await action("Preview executor withdrawal", "Withdraw executor credit", "community-first-withdrawal", true);
  assert.equal(await token.balanceOf(accounts[16]), 388000000n);
  const revenueId = await registry.requestCount();
  assert.equal((await registry.requests(revenueId)).toLowerCase(), request.target.toLowerCase());
  await refreshDelivery();
  await delivery().getByLabel("Underlying revenue-registry request ID (fee collection only)", { exact: true }).fill(revenueId.toString());
  await action("Preview collect earned fee", "Collect earned V4 fee", "community-first-fee");
  await action("Preview forward recorded revenue", "Forward recorded revenue", "community-first-forward");
  assert.equal(await token.balanceOf(treasury.target), 12000000n);
  await actor(accounts[7]); await refreshDelivery();
  await action("Preview organizer refund withdrawal", "Withdraw organizer refund", "community-sponsor-savings", true);
  assert.equal(await token.balanceOf(accounts[3]), 200000000n); assert.equal(await policy.refundedToOrganizer(), 200000000n);
  assert.equal(await token.balanceOf(policy.target), 0n);
  await actor(accounts[16]); await refreshDelivery();
  await action("Preview start next milestone", "Start next milestone", "community-final-start");
  assert.equal(await escrow.currentMilestone(), 1n);
  await refreshDelivery();
  await delivery().getByLabel("Milestone evidence and delivery links", { exact: true }).fill("Final deployment instructions, working server and complete handover with passing tests.");
  await action("Preview milestone proof", "Submit milestone proof", "community-proof-final");
  await memberReview(await readFile(path.join(output, "community-proof-final.json"), "utf8"), "approve", "final-approval");
  assert.equal(await escrow.status(), 5n);
  await actor(accounts[16]); await refreshDelivery();
  await action("Preview executor withdrawal", "Withdraw executor credit", "community-final-withdrawal");
  await refreshDelivery();
  await delivery().getByLabel("Underlying revenue-registry request ID (fee collection only)", { exact: true }).fill(revenueId.toString());
  await action("Preview collect earned fee", "Collect earned V4 fee", "community-final-fee");
  await action("Preview forward recorded revenue", "Forward recorded revenue", "community-final-forward");
  assert.equal(await token.balanceOf(accounts[16]), 776000000n); assert.equal(await token.balanceOf(treasury.target), 24000000n);
  assert.equal(await token.balanceOf(accounts[3]), 200000000n); assert.equal(await token.balanceOf(treasuryAddress), 80n);
  assert.equal(await escrow.totalCredits(), 0n); assert.equal(await token.balanceOf(escrow.target), 0n);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: path.join(output, "community-setup-mobile.png"), fullPage: true });
  assert.deepEqual(errors, []);
  const report = { scope: "Owned local 31337: real compiled Factory/proxy/Hub/origin/snapshot/V4/consent/router/Treasury; mock token/verifier/V2 reserve; injected TEST wallet, not real MetaMask. No public transactions.", fixtureSetup: "Infrastructure, token minting/verification and the older protected Community are owned-node fixtures. NEW Community setup, eight Member joins and V4 order lifecycle use the browser UI; see snapshot creation/membership reports.", receipts, checks: ["Community draft creation: exact historical cutoff, wallet rejection, lost response/reload/wrong-hash/read-only recovery, no duplicate, token approval or transfer", "Two current Admin approvals; approval has no token transfer", "Lost Admin approval response/reload/wrong-hash/read-only recovery", "Incomplete witness blocks funding before wallet", "Exact sorted witness, policy spender and separate approval/funding", "Lost funding response/reload/exact recovery; both actual USDC transfers", "Member and non-member submit two-stage applications; overbudget blocked, no token approval/payment", "Lost application and withdrawal responses/reload/exact recovery; one slot remains used, no duplicate", "No Community Treasury/Member stake spending, no residual policy allowances", "Bounded exclusion of withdrawn Member and non-member applicants", "No sealed denominator until every slot processed; final 7-member threshold is 4", "Excluded applicant cannot vote; four independent Member ballots, no award before separate execution", "Insufficient quorum rejected before wallet; lost ballot/award/acceptance responses recovered read-only after reload without duplicates", "800 MockUSDC escrow award, 200 savings credit, no executor payout; exact Community authority and executor agreement acceptance", "Mobile layout has no horizontal overflow"], errors };
  report.checks.push("Two-stage Community delivery: one correction, new monotonic proof ID, stale proof rejected before signing", "Four historical Members per proof decision, separate quorum execution, no payment on ballots or approval", "Lost proof/review/execution/executor withdrawal and policy refund responses recover after reload without duplicate sends", "Actual fixed-payee executor withdrawals, cumulative human sponsor savings refund and earned-only fee collect/forward", "Completed order: 800 gross = 776 MockUSDC executor +24 Treasury; 200 savings to sponsor, zero escrow balance/credits, original Member stake custody untouched");
  report.settlement = { gross: (await escrow.approvedGross()).toString(), executor: (await token.balanceOf(accounts[16])).toString(), treasury: (await token.balanceOf(treasury.target)).toString(), sponsorRefund: (await token.balanceOf(accounts[3])).toString(), escrowBalance: (await token.balanceOf(escrow.target)).toString(), escrowCredits: (await escrow.totalCredits()).toString(), existingMemberStakeCustody: (await token.balanceOf(treasuryAddress)).toString() };
  await writeFile(path.join(output, "native-community-setup-report.json"), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
  if (process.env.V4_GRAPH_ACCEPTANCE === "1") {
    const { acceptV4Graph } = await import("../../subgraph-v4/scripts/accept-local.mjs");
    await acceptV4Graph({ provider, registry, directory, router, escrow, policy, output });
  }
  }
  }
  }
} catch (error) {
  if (page) { await page.screenshot({ path: path.join(output, "failure.png"), fullPage: true }).catch(() => {}); await writeFile(path.join(output, "failure.txt"), `${page.url()}\n${await page.locator("body").innerText()}\n${JSON.stringify(errors)}`).catch(() => {}); }
  throw error;
} finally {
  await browser?.close(); provider?.destroy();
  for (const child of children.reverse()) {
    if (child.exitCode === null) { child.kill("SIGTERM"); await Promise.race([once(child, "exit"), new Promise((resolve) => setTimeout(resolve, 5000))]); }
    await writeFile(path.join(output, `${child.name}.log`), child.log);
  }
  await writeFile(path.join(root, "next-env.d.ts"), nextEnv);
}

import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const core = process.env.BERT_CORE_PATH || path.resolve(root, "../bert-core");
const locations = {
  SponsoredRevenueRequestRegistry: "requests",
  SponsoredRequest: "requests",
  SponsoredCommunityRequestRegistry: "requests",
  SponsoredCommunityRequest: "requests",
  SponsoredMilestoneEscrow: "escrow",
  SponsoredJuryPolicy: "policies",
  SponsoredCommunityConsent: "policies",
  SponsoredFeeRouter: "revenue",
};
const contracts = {};
const abiSha256 = {};
for (const [name, directory] of Object.entries(locations)) {
  const file = path.join(core, `artifacts/contracts/BERT/V4/${directory}/${name}.sol/${name}.json`);
  const { abi } = JSON.parse(await readFile(file, "utf8"));
  if (!Array.isArray(abi) || !abi.some((item) => item.type === "function")) {
    throw new Error(`Missing compiled ABI for ${name}; clean-compile Core first.`);
  }
  contracts[name] = abi;
  abiSha256[name] = createHash("sha256").update(JSON.stringify(abi)).digest("hex");
}
const enums = {};
for (const [file, names] of Object.entries({
  RequestEnums: ["DecisionMode", "RequestStatus"],
  EscrowEnums: ["EscrowStatus"],
})) {
  const source = (await readFile(path.join(core, `contracts/BERT/V4/utils/${file}.sol`), "utf8"))
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  for (const name of names) {
    const body = source.match(new RegExp(`enum\\s+${name}\\s*\\{([^}]+)\\}`))?.[1];
    const members = body?.split(",").map((item) => item.trim()).filter(Boolean);
    if (!members?.length || members.some((item) => !/^[A-Za-z]+$/.test(item))) throw new Error(`Invalid ${name}`);
    enums[name] = members;
  }
}
const destination = path.join(root, "src/abi/v4/contracts.json");
const content = JSON.stringify({ schemaVersion: 1, contracts, abiSha256, enums }, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (await readFile(destination, "utf8") !== content) throw new Error("V4 ABIs/enums drifted from Core; resync and review.");
} else {
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, content);
}
console.log(`V4 ABI ${process.argv.includes("--check") ? "check" : "sync"}: ${Object.keys(contracts).length} contracts; no bytecode or deployment addresses copied.`);

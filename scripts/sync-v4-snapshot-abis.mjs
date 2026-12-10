import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const core = process.env.BERT_CORE_PATH || path.resolve(root, "../bert-core");
const contracts = {}, abiSha256 = {};
for (const [name, directory] of Object.entries({ CommunityFactory: "community", CommunitySnapshotHubDeployer: "community", CommunityHub: "community", CommunityTreasury: "community", CommunityMembershipSnapshotModule: "modules" })) {
  const { abi } = JSON.parse(await readFile(path.join(core, `artifacts/contracts/BERT/V3/${directory}/${name}.sol/${name}.json`), "utf8"));
  if (!Array.isArray(abi) || !abi.some((v) => v.type === "function")) throw new Error(`Missing compiled ${name}`);
  contracts[name] = abi;
  abiSha256[name] = createHash("sha256").update(JSON.stringify(abi)).digest("hex");
}
const destination = path.join(root, "src/abi/v4/snapshot.json");
const content = JSON.stringify({ schemaVersion: 1, contracts, abiSha256 }, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (await readFile(destination, "utf8") !== content) throw new Error("Snapshot creation ABI drift; resync and review.");
} else await writeFile(destination, content);
console.log(`Snapshot setup ABI ${process.argv.includes("--check") ? "check" : "sync"}: 5 compiled contracts; no bytecode/addresses.`);

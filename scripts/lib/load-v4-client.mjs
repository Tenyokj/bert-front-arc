import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);

/** Execute the actual checked-in client modules, without replacing their manifest. */
export function loadV4Client() {
  const cache = new Map();
  function load(name) {
    if (!/^v4-[a-z-]+$/.test(name)) throw new Error("Unsupported client module.");
    if (cache.has(name)) return cache.get(name);
    const source = readFileSync(new URL(`../../src/lib/${name}.ts`, import.meta.url), "utf8");
    const code = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    }).outputText;
    const exports = {};
    cache.set(name, exports);
    new Function("exports", "require", code)(exports, (specifier) => {
      if (specifier.startsWith("./v4-")) return load(specifier.slice(2));
      if (specifier === "../abi/v4/contracts.json") {
        return JSON.parse(readFileSync(new URL("../../src/abi/v4/contracts.json", import.meta.url), "utf8"));
      }
      if (specifier !== "viem") throw new Error(`Unsupported client import: ${specifier}`);
      return require(specifier);
    });
    return exports;
  }
  return load;
}

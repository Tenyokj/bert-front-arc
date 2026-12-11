import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const allowed = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "pilot/v4-arc-native", VERCEL_PROJECT_ID: "prj_8CZt9UqKA6YfWWqvmPvnmYYgPXpK" };
const run = (env) => new Function("exports", "process", code)({}, { env });
test("pilot build refuses production, local, other branches and other Vercel projects", () => {
  assert.doesNotThrow(() => run(allowed));
  for (const env of [{}, { ...allowed, VERCEL_ENV: "production" }, { ...allowed, VERCEL_GIT_COMMIT_REF: "arc-front-migration" }, { ...allowed, VERCEL_PROJECT_ID: "other" }]) {
    assert.throws(() => run(env), /Production is prohibited/);
  }
});

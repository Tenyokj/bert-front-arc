import type { NextConfig } from "next";

// Owner-approved pilot only. Never merge this branch into a production branch.
if (process.env.VERCEL_ENV !== "preview"
  || process.env.VERCEL_GIT_COMMIT_REF !== "pilot/v4-arc-native"
  || process.env.VERCEL_PROJECT_ID !== "prj_8CZt9UqKA6YfWWqvmPvnmYYgPXpK") {
  throw new Error("V4 pilot may build only in its dedicated Vercel Preview branch/project. Production is prohibited.");
}

const nextConfig: NextConfig = {
  ...(process.env.BERT_V4_COMMUNITY_E2E === "1" ? {
    distDir: ".next-v4-community-e2e",
    typescript: { tsconfigPath: ".e2e-results/v4-community/tsconfig.json" },
  } : {}),
  ...(process.env.BERT_V4_E2E === "1" ? {
    distDir: ".next-v4-e2e",
    typescript: { tsconfigPath: ".e2e-results/v4-client/tsconfig.json" },
  } : {}),
  ...(process.env.BERT_E2E === "1" ? {
    distDir: ".next-e2e",
    typescript: { tsconfigPath: ".e2e-results/tsconfig.json" },
  } : {}),
};

export default nextConfig;

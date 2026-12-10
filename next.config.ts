import type { NextConfig } from "next";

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

import { defineConfig } from "vitest/config";
import path from "node:path";

// Live end-to-end tests (network, real Supabase project). Not part of `npm test`.
export default defineConfig({
  test: {
    environment: "node",
    include: ["e2e/**/*.live.test.ts"],
    testTimeout: 30_000,
    sequence: { concurrent: false },
  },
  resolve: { alias: { "@": path.resolve(__dirname, "../src") } },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  server: { fs: { allow: [".."] } },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["src/**/*.test.ts"] } },
      // Talks to Stellar testnet with fresh accounts. Run on demand, not in CI.
      { extends: true, test: { name: "testnet", include: ["src/**/*.testnet.ts"], testTimeout: 240_000 } },
    ],
  },
});

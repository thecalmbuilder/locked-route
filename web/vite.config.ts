import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served from https://<user>.github.io/locked-route/ on GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    // The contract ID is read from ../deployments/testnet.json.
    fs: { allow: [".."] },
  },
  build: {
    chunkSizeWarningLimit: 4000,
  },
});

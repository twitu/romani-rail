import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// base "./" lets the built folder be served from any path (GitHub Pages, S3, file server).
export default defineConfig({
  base: "./",
  plugins: [preact()],
  build: { target: "es2022", chunkSizeWarningLimit: 1200 },
  test: { include: ["src/**/*.test.ts"] },
});

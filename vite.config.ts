/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** Groups modules into stable, cacheable chunks: React vendor code and the JSON data under src/data. */
export function chunkFor(id: string): string | undefined {
  const path = id.replace(/\\/g, "/");
  if (/\/node_modules\/(react|react-dom|scheduler)\//.test(path)) return "vendor-react";
  if (path.includes("/src/data/") && path.endsWith(".json")) return "scenario-data";
  return undefined;
}

// GitHub Pages serves the app at https://sjonnala.github.io/inflection/
export default defineConfig({
  base: "/inflection/",
  plugins: [react()],
  worker: { format: "es" },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 800,
    // GS-803: split the one 849 kB bundle into React vendor code, the scenario and narrative data, and the app,
    // so every chunk stays under the 800 kB limit with zero warnings. All three still load on first paint.
    rollupOptions: { output: { manualChunks: chunkFor } },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});

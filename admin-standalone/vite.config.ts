// Samostatný build admin ovládača (napr. vlastný Vercel projekt): npx vite build -c admin-standalone/vite.config.ts
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
// @ts-expect-error JS plugin
import { parkAssetsPlugin } from "../scripts/park-assets-plugin.mjs";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  root: at("."),
  publicDir: at("../public"),
  define: { __PARK_BUILD__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || "local") },
  resolve: { alias: { "@": at("../src") } },
  build: { outDir: at("./dist"), emptyOutDir: true },
  plugins: [(() => { const p = parkAssetsPlugin(); return { ...p, configResolved: () => p.configResolved({ root: at("..") }) }; })(), viteReact()],
});

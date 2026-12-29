// Webová časť Android aplikácie Parkizmus Ovládač. Spúšťa ju admin-android/build.sh.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import viteReact from "@vitejs/plugin-react";
// @ts-expect-error JS plugin
import { parkAssetsPlugin } from "../scripts/park-assets-plugin.mjs";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
/** Len pre testovací build proti lokálnej kópii databázy. Ostrý build ide vždy na produkciu. */
const testApi = process.env.PARK_TEST_API || "";

export default defineConfig({
  root: at("./web"),
  publicDir: false,
  define: { __PARK_BUILD__: JSON.stringify("android"), __PARK_PREVIEW__: JSON.stringify(process.env.PARK_PREVIEW === "1") },
  resolve: { alias: { "@": at("../src") } },
  build: { outDir: process.env.PARK_WEB_OUT || at("./dist/web"), emptyOutDir: true, target: "chrome98" },
  plugins: [
    (() => { const p = parkAssetsPlugin(); return { ...p, configResolved: () => p.configResolved({ root: at("..") }) }; })(),
    viteReact(),
    {
      name: "park:android",
      enforce: "pre" as const,
      transform(code: string, id: string) {
        let out = code;
        // Klávesnica na tablete nesmie prepnúť rozloženie na „mobil na šírku“.
        if (id.endsWith("admin.css")) out = out.replace("@media (max-height:500px) and (min-width:600px)", "@media (max-height:500px) and (min-width:600px) and (min-aspect-ratio:17/10)");
        if (testApi) out = out.split("https://xgpnmxkquxzbhgktjipa.supabase.co").join(testApi);
        return out === code ? null : { code: out, map: null };
      },
    },
  ],
});

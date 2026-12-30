// ULT-212: manifest pre Ovládač. Pri builde hry zapíše .vercel/output/static/admin/deck-manifest.json
// priamo z deck.ts, sound-events.ts a katalógu zvukov Ovládača. Obsahuje len verejné herné dáta, žiadne kľúče.
// Ručne: node scripts/admin-deck-manifest.mjs [výstupný súbor]
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MANIFEST_PATH = "admin/deck-manifest.json";
export const GAME_ORIGIN = "https://parkizmus.vercel.app";

export async function buildManifest(root = ROOT) {
  const { createServer } = await import("vite");
  const server = await createServer({
    root, configFile: false, logLevel: "silent", appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { "@": join(root, "src") } },
  });
  try {
    const deck = await server.ssrLoadModule("/src/lib/slot/deck.ts");
    const cat = await server.ssrLoadModule("/src/admin/catalog.ts");
    const slots = await server.ssrLoadModule("/src/admin/slots.ts");
    const abs = (src) => (typeof src === "string" && src.startsWith("/") ? GAME_ORIGIN + src : src);
    const data = {
      symbols: deck.DECK_SYMBOLS.map((s) => ({ id: s.id, slot: s.slot, tierIndex: s.tierIndex, name: s.name, src: abs(s.src), quip: s.quip ?? "" })),
      tiers: deck.DECK_TIERS.map((t) => ({ index: t.index, id: t.id, name: t.name, color: t.color, ink: t.ink })),
      parts: Object.fromEntries(Object.entries(deck.DECK_PARTS).map(([k, p]) => [k, { id: p.id, name: p.name, src: abs(p.src) }])),
      dropDefaults: deck.DROP_DEFAULTS,
      dropRules: Object.fromEntries(Object.entries(deck.DROP_RULES).map(([k, r]) => [k, { part: r.part, extraChance: r.extraChance, tokenChance: r.tokenChance }])),
      token: { ...deck.TOKEN, src: abs(deck.TOKEN.src) },
      quips: deck.QUIP_DEFAULTS,
      sounds: {
        catalog: cat.CATALOG.map((c) => ({ id: c.id, name: c.name, group: c.group, when: c.when ?? "", ...(c.loop ? { loop: true } : {}), ...(c.base !== undefined ? { base: c.base } : {}), ...(c.event ? { event: true } : {}) })),
        groups: [...cat.GROUPS],
        slots: slots.SLOTS.map((s) => ({ id: s.id, name: s.name, group: s.group, when: s.when, members: [...s.members] })),
      },
    };
    const hash = createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 16);
    return { v: 1, hash, generatedAt: new Date().toISOString(), origin: GAME_ORIGIN, ...data };
  } finally {
    await server.close();
  }
}

export async function writeManifest(out, root = ROOT) {
  const m = await buildManifest(root);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(m));
  return m;
}

export function adminDeckManifestPlugin() {
  return {
    name: "parkizmus:admin-deck-manifest",
    apply: "build",
    async closeBundle() {
      if (this.environment && this.environment.name !== "client") return;
      const out = join(ROOT, ".vercel/output/static", MANIFEST_PATH);
      const m = await writeManifest(out);
      console.log("[admin-manifest] " + MANIFEST_PATH + " · " + m.symbols.length + " symbolov · " + m.sounds.catalog.length + " zvukov · " + m.hash);
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = resolve(process.argv[2] || join(ROOT, ".vercel/output/static", MANIFEST_PATH));
  const m = await writeManifest(out);
  console.log(out, m.symbols.length, m.hash);
}

// Pribali len tie súbory z public/, ktoré ovládač naozaj používa (zvuky a obrázky symbolov).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, "..", "public");
const out = process.argv[2];
let code = readdirSync(join(out, "assets")).map((f) => readFileSync(join(out, "assets", f), "utf8")).join("\n");
// Zoznamy veľkostí a md5 z virtual:park-public-assets nie sú použitie.
code = code.replace(/["'\x60]\/[^"'\x60{}]+["'\x60]:(?:["'\x60][a-f0-9]{32}["'\x60]|\d[\d.e]*)(?=[,}])/g, "");
const want = new Set();
const addDir = (d) => { for (const f of readdirSync(join(pub, d))) if (statSync(join(pub, d, f)).isFile()) want.add("/" + d + "/" + f); };
for (const m of code.matchAll(/["'\x60(](\/[A-Za-z0-9_\-\/.]+)([\x24"'\x60)?])/g)) {
  const p = m[1], f = join(pub, p);
  if (existsSync(f) && statSync(f).isFile()) want.add(p);
  else if (!/\.[a-z0-9]{2,4}$/.test(p) && p !== "/sfx/pack/" && p.split("/").length > 2) {
    const d = p.slice(1, p.lastIndexOf("/"));
    if (existsSync(join(pub, d)) && statSync(join(pub, d)).isDirectory()) addDir(d);
  }
}
// Obrázky balíčkov ovládač nezobrazuje.
for (const p of [...want]) if (p.startsWith("/deck/packs/")) want.delete(p);
if (![...want].some((p) => p.startsWith("/sfx/")) || ![...want].some((p) => p.startsWith("/deck/symbols/"))) throw new Error("Nenašli sa súbory ovládača");
let bytes = 0;
for (const p of want) { mkdirSync(dirname(join(out, p)), { recursive: true }); cpSync(join(pub, p), join(out, p)); bytes += statSync(join(pub, p)).size; }
console.log("Pribalené súbory: " + want.size + " (" + (bytes / 1048576).toFixed(1) + " MB)");

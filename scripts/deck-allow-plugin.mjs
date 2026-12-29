// ULT-205: pred produkčným buildom overí, že produkčný server pozná všetky karty Zostavy z deck.ts.
// Iba čítanie cez RPC board_deck_check s verejným kľúčom. Na Verceli zastaví build pri odmietnutej karte,
// výpadok siete iba varuje. Lokálny build sa nikdy nezastaví.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function deckAllowPlugin() {
  return {
    name: "parkizmus:deck-allow-check",
    apply: "build",
    buildStart() {
      const script = join(dirname(fileURLToPath(import.meta.url)), "board-deck-allow.mjs");
      const r = spawnSync(process.execPath, [script, "--check"], { stdio: "inherit", timeout: 120000 });
      if (r.status && process.env.VERCEL === "1") {
        this.error("[deck-allow] produkcia nepozná kartu Zostavy z deck.ts, nasadenie zastavené.");
      }
    },
  };
}

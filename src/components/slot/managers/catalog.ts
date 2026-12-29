/**
 * MANAŽÉRI (ULT-150): lokálna kópia katalógu pre obrazovku zbierky.
 *
 * Ak existuje src/lib/slot/managers.ts (pravidlá) a exportuje katalóg, panel ho použije.
 * Kým neexistuje, platí táto kópia s rovnakými id a cestami /managers/<id>-t<n>.webp,
 * takže sa dá neskôr prepojiť bez zmeny UI. Súbor je čistý: žiadna sieť, žiadny Supabase.
 */

export type ManagerRoleId = "peniaze" | "kontraband" | "pro" | "tikety" | "bonusy" | "versus" | "zasah";

export interface ManagerRole {
  id: ManagerRoleId;
  label: string;
  /** Krátky popis časti automatu, ktorú manažér vylepšuje. */
  part: string;
  color: string;
}

export interface ManagerTier {
  /** 1..9 */
  n: number;
  id: string;
  name: string;
  color: string;
  ink: string;
}

export interface ManagerDef {
  id: string;
  name: string;
  role: ManagerRoleId;
  /** Pôvodný art z Nočnej smeny, použitý keď /managers/<id>-t<n>.webp chýba. */
  fallbackArt: string;
  /** Jedna veta, čo manažér robí. */
  trait: string;
  /** Text trvalého bonusu pre tier n (1..9). */
  bonus: (tier: number) => string;
}

export const MANAGER_ROLES: readonly ManagerRole[] = [
  { id: "peniaze", label: "PENIAZE", part: "výhry v eurách", color: "#f0c419" },
  { id: "kontraband", label: "KONTRABAND", part: "plechovky a kontraband", color: "#ff7a3d" },
  { id: "pro", label: "PRO ZBER", part: "zber PRO výhier na symboly, ktoré postupujú na PRO", color: "#3ec6e0" },
  { id: "tikety", label: "TIKETY", part: "tikety a ich výplaty", color: "#e8e2cf" },
  { id: "bonusy", label: "BONUSY", part: "bonusové hry", color: "#c86bff" },
  { id: "versus", label: "VERSUS", part: "súboje Versus", color: "#ff3b4e" },
  { id: "zasah", label: "ZÁSAH", part: "zásah", color: "#7ddea0" },
];

/** Rovnaké poradie a farby ako DECK_TIERS v src/lib/slot/deck.ts. */
export const MANAGER_TIERS: readonly ManagerTier[] = [
  { n: 1, id: "kredit", name: "KREDIT", color: "#8d939b", ink: "#e8eaee" },
  { n: 2, id: "sloboda", name: "SLOBODA", color: "#c47a3a", ink: "#ffe1c0" },
  { n: 3, id: "smart", name: "SMART", color: "#b7c2ce", ink: "#f4f7fb" },
  { n: 4, id: "telka", name: "4KA TV", color: "#e2b01a", ink: "#fff4c4" },
  { n: 5, id: "optika", name: "OPTIKA", color: "#3ec6e0", ink: "#d9f7ff" },
  { n: 6, id: "duo", name: "DUO", color: "#6ea8ff", ink: "#e7f0ff" },
  { n: 7, id: "fiveg", name: "5G NA DOMA", color: "#c86bff", ink: "#f6e5ff" },
  { n: 8, id: "nekonecno", name: "NEKONEČNO", color: "#ff3b4e", ink: "#ffe3b0" },
  { n: 9, id: "fttb4", name: "4-FTTB", color: "#ff9f1c", ink: "#fff0c8" },
];

const pct = (base: number, step: number, tier: number) => {
  const v = base + step * (Math.min(24, Math.max(1, tier)) - 1);
  return (Math.round(v * 10) / 10).toLocaleString("sk-SK");
};

export const LOCAL_MANAGERS: readonly ManagerDef[] = [
  { id: "inkasak", name: "Inkasák", role: "peniaze", fallbackArt: "/nocna/enemies/enemy-inkasak.webp", trait: "Vyberie aj to, čo automat nechcel vyplatiť.", bonus: (t) => `+${pct(3, 1, t)} % k peňažným výhram` },
  { id: "neplatic", name: "Neplatič", role: "peniaze", fallbackArt: "/nocna/enemies/enemy-neplatic.webp", trait: "Z peňažnej výhry vytiahne ešte niečo navyše.", bonus: (t) => `+${pct(2, 0.75, t)} % k peňažným výhram` },
  { id: "myto", name: "Kontrolór diaľničnej", role: "peniaze", fallbackArt: "/nocna/enemies/elite-vyberca-myta.webp", trait: "Z každej výhry si nevyberie nič, pridá.", bonus: (t) => `+${pct(1.5, 0.5, t)} % k peňažným výhram` },
  { id: "zlodej", name: "Zlodej paragónov", role: "kontraband", fallbackArt: "/nocna/enemies/enemy-zlodej-paragonov.webp", trait: "Paragón za paragónom, plechovka za plechovkou.", bonus: (t) => `+${pct(5, 1.5, t)} % šanca na drop kontrabandu` },
  { id: "ozran", name: "Ožran z mriežky", role: "kontraband", fallbackArt: "/nocna/enemies/enemy-ozran.webp", trait: "Plechovky pri mriežke mu nikdy neujdú.", bonus: (t) => `+${pct(3, 1, t)} % šanca na drop kontrabandu` },
  { id: "krovinorez", name: "KrovinoŠejker", role: "pro", fallbackArt: "/nocna/enemies/elite-krovinorez.webp", trait: "Zvyšuje zber PRO výhier na symboly, ktoré postupujú na PRO.", bonus: (t) => `${pct(6, 1.5, t)} % šanca, že výhra symbolom sa do postupu na PRO započíta 2×` },
  { id: "general", name: "Generál podateľne", role: "pro", fallbackArt: "/nocna/bosses/boss-4-general-podatelne.webp", trait: "Zvyšuje zber PRO výhier na symboly, ktoré postupujú na PRO.", bonus: (t) => `${pct(4, 1, t)} % šanca, že výhra symbolom sa do postupu na PRO započíta 2×` },
  { id: "pokutomat", name: "Pokutomat", role: "tikety", fallbackArt: "/nocna/enemies/enemy-pokutomat.webp", trait: "Tiket vytlačí skôr, než stihneš zaparkovať.", bonus: (t) => `${pct(8, 1.5, t)} % šanca, že pridá jeden krok tiketu` },
  { id: "kurier", name: "Pekelný kuriér", role: "tikety", fallbackArt: "/nocna/bosses/boss-1-pekelny-kurier.webp", trait: "Doručí tiket aj tomu, kto nie je doma.", bonus: (t) => `${pct(6, 1.25, t)} % šanca, že pridá jeden krok tiketu` },
  { id: "uradnicka", name: "Úradníčka za prepážkou", role: "tikety", fallbackArt: "/nocna/enemies/enemy-uradnicka.webp", trait: "Opečiatkuje tiket a posunie ho ďalej.", bonus: (t) => `${pct(4.5, 1, t)} % šanca, že pridá jeden krok tiketu` },
  { id: "demon", name: "Démon žiariviek", role: "bonusy", fallbackArt: "/nocna/bosses/boss-2-demon-ziariviek.webp", trait: "Pod jeho svetlom bonus bliká častejšie.", bonus: (t) => `+${pct(3, 1, t)} % šanca na bonusovú hru · pasívne` },
  { id: "prednosta", name: "Prednosta", role: "bonusy", fallbackArt: "/nocna/bosses/boss-5-prednosta.webp", trait: "Podpíše bonus a pridá k nemu pečiatku.", bonus: (t) => `+${pct(4, 1.5, t)} % k výhre z bonusovej hry · pasívne` },
  { id: "motorka", name: "Motorka smrti", role: "versus", fallbackArt: "/nocna/enemies/elite-motorka-smrti.webp", trait: "Do súboja príde skôr ako súper.", bonus: (t) => `+${pct(4, 1, t)} % HP · +${pct(2, 0.5, t)} % Damage` },
  { id: "anjel", name: "Anjel exekúcie", role: "versus", fallbackArt: "/nocna/bosses/boss-3-anjel-exekucie.webp", trait: "Súperovi zoberie aj to posledné.", bonus: (t) => `+${pct(2, 0.5, t)} % HP · +${pct(5, 1.25, t)} % Damage` },
  // Separ: časť ZÁSAH. 4 % na KREDITE, +1 za vyšší tier.
  { id: "separ", name: "Separ", role: "zasah", fallbackArt: "/managers/separ.png", trait: "Šanca zastaviť hit Finančnej správy a anulovať 1 hit.", bonus: (t) => `${pct(4, 1, t)} % šanca zastaviť hit Finančnej správy a anulovať 1 hit` },
  { id: "magda", name: "Magda od vedľa", role: "kontraband", fallbackArt: "/managers/magda.webp", trait: "Cez kukátko vidí každú zlú plechovku a na všetko má antivírus z roku 2003. Platí pre farebné plechovky Spektra v základnej hre.", bonus: (t) => `${pct(8, 2, t)} % šanca zmeniť negatívnu plechovku na kladnú` },
];

export function managerArtPath(id: string, tier: number): string {
  // Separ nemá tierové varianty: všetkých 9 tierov ukazuje ten istý PNG.
  if (id === "separ") return "/managers/separ.png";
  return `/managers/${id}-t${tier}.webp`;
}

export function managerKey(id: string, tier: number): string {
  return `${id}-t${tier}`;
}

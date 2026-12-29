/**
 * Úlohy DR. MAX BET (29. 12. 2026). Každý tiket = jedna samostatná úloha, točenia sú čas (najviac 100).
 * Bežný výkup stojí 29 výkupných bodov a za 100 točení padne len okolo 11, preto má tiket vlastnú OBJEDNÁVKU:
 * presné množstvo kontrabandu, ktoré hráč predá v lekárni a zaplatí mu ho výplata tiketu.
 * Tiket sa na zásobu hráča nepozerá. Najprv sa vylosuje požiadavka (tovar, počet, kombinácia) a až z jej šance
 * nazbierať všetko od nuly v limite sa určí pásmo ľahký / stredný / ťažký.
 */
import { DECK_PARTS, DROP_RULES, PART_IDS, bagPunishValue, emptyParts, formatPredpis, partPunishValue, rollTicketPart, type PartBag, type PartId } from "./deck.ts";
import { FLOOR_RATE } from "./bet-ticket.ts";
import { gameConfig, cfgModeWeight } from "./game-config.ts";
import type { JobFloor } from "./spend.ts";

export type DrMaxTask = "drmaxKus" | "drmaxMix" | "drmaxPredpis" | "drmaxZber";
export const DRMAX_TASKS: readonly DrMaxTask[] = ["drmaxKus", "drmaxMix", "drmaxPredpis", "drmaxZber"];
export const isDrMaxTask = (t: string | undefined): t is DrMaxTask => (DRMAX_TASKS as readonly string[]).includes(t ?? "");
export const isOrder = (t: string | undefined) => t === "drmaxKus" || t === "drmaxMix";

/* ───── Model prítoku (nameraný na skutočných bonusoch) ───── */
export const FLOW = { spinsPerBonus: 53.5, spinsPerFs: 390, fsPieces: 0.61 };
type Mode = { id: "kontrola" | "koleso" | "zbox" | "zvratene"; main: PartId | null; tok: number; side: number; sideTok: number };
/** Priemer na jeden bonus: hlavný kus + šanca na druhý, Predpis, vedľajšie kusy podľa tiketových váh. */
const MODES: readonly Mode[] = [
  { id: "kontrola", main: "paas", tok: 0.25, side: 0.19, sideTok: 0.02 }, // KONTROLA
  { id: "koleso", main: "pokuta", tok: 0.25, side: 0.16, sideTok: 0.02 }, // KOLESO
  { id: "zbox", main: "zlaty_rj45", tok: 0.3, side: 0.36, sideTok: 0.055 }, // Ž-BOX
  { id: "zvratene", main: null, tok: 0.05, side: 0.3, sideTok: 0.02 }, // ZVRÁTENÉ (predpoklad ~5 % 4/4)
];

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const WINDOWS = [40, 50, 60, 70, 80, 90, 100] as const;
type Gain = { parts: number[]; n: number; pp: number; tok: number };
const RUNS = 1500;
const flowCache = new Map<number, Gain[][]>();
let flowCfg = "";
/** Nastavenia dropov a bonusov z admin ovládača. Pri ich zmene sa model prepočíta. */
export function flowVersion(): string {
  const c = gameConfig();
  const v = JSON.stringify([c.modes, c.drops]);
  if (v !== flowCfg) { flowCfg = v; flowCache.clear(); }
  return v;
}

/** Rozdelenie prítoku za každé okno. Zásah a bonus prichádzajú z náhodného stavu baru. */
export function flowSamples(perZasah: number): Gain[][] {
  flowVersion();
  const key = Math.max(20, Math.round(perZasah / 10) * 10);
  const hit = flowCache.get(key);
  if (hit) return hit;
  const rng = seeded(1880 + key);
  const out: Gain[][] = WINDOWS.map(() => []);
  const weights = MODES.map((m) => Math.max(0, cfgModeWeight(m.id, 1)));
  const totalW = weights.reduce((a, b) => a + b, 0);
  const drawMode = () => {
    let r = rng() * totalW;
    for (let i = 0; i < MODES.length; i++) { r -= weights[i]!; if (r < 0) return MODES[i]!; }
    return MODES[MODES.length - 1]!;
  };
  const z = DROP_RULES.zasah;
  for (let r = 0; r < RUNS; r++) {
    const g: Gain = { parts: [0, 0, 0, 0, 0, 0], n: 0, pp: 0, tok: 0 };
    const add = (id: PartId, c = 1) => { g.parts[PART_IDS.indexOf(id)]! += c; g.n += c; g.pp += c * partPunishValue(id); };
    let nb = rng() * FLOW.spinsPerBonus * 1.1;
    let nz = rng() * key * 1.3;
    let nf = -Math.log(1 - rng()) * FLOW.spinsPerFs;
    WINDOWS.forEach((w, wi) => {
      while (nb <= w) {
        const m = drawMode();
        const rule = m.main ? DROP_RULES[m.id] : null;
        if (m.main) add(m.main, rng() < rule!.extraChance ? 2 : 1);
        if (rng() < (rule ? rule.tokenChance : m.tok) + m.sideTok) g.tok++;
        if (rng() < m.side) add(rollTicketPart(rng));
        nb += FLOW.spinsPerBonus * (0.6 + 0.8 * rng());
      }
      while (nz <= w) {
        add("pervitin", rng() < z.extraChance ? 2 : 1);
        if (z.tokenChance >= 1 || rng() < z.tokenChance) g.tok++;
        nz += key * (0.6 + 0.8 * rng());
      }
      while (nf <= w) {
        if (rng() < FLOW.fsPieces) add(rollTicketPart(rng));
        nf += -Math.log(1 - rng()) * FLOW.spinsPerFs;
      }
      out[wi]!.push({ parts: g.parts.slice(), n: g.n, pp: g.pp, tok: g.tok });
    });
  }
  flowCache.set(key, out);
  return out;
}

export function gainOdds(perZasah: number, w: number, pick: (g: Gain) => number, gap: number): number {
  if (gap <= 0) return 1;
  const wi = Math.max(0, WINDOWS.indexOf(w as (typeof WINDOWS)[number]));
  const s = flowSamples(perZasah)[wi]!;
  let c = 0;
  for (const g of s) if (pick(g) + 1e-9 >= gap) c++;
  return c / s.length;
}

/** Referenčné okno, v ktorom sa z požiadavky určí pásmo. */
export const TASK_SPINS = 100;
/** Hranice pásiem podľa šance nazbierať všetko od nuly a najväčšia odchýlka od cieľa pásma po doladení limitu. */
export const BAND = { lacna: 0.7, stred: 0.5, slack: 0.12 };

export function bandOf(p: number): JobFloor {
  return p >= BAND.lacna ? "lacna" : p >= BAND.stred ? "stred" : "draha";
}

/** Dvojica tovarov: "or" = kusy z jedného alebo druhého, "and" = po jednom kuse z oboch. */
export type Combo = "or" | "and";
export interface TaskReq { task: DrMaxTask; need: number; partId?: PartId; partB?: PartId; combo?: Combo }
export interface TaskPlan extends TaskReq {
  limit: number;
  /** Šanca nazbierať všetko od nuly. */
  p: number;
  floor: JobFloor;
}

const NEEDS: Record<Exclude<DrMaxTask, "drmaxKus">, number[]> = {
  drmaxMix: [3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 33, 36, 40, 45, 50],
  drmaxPredpis: [1, 2, 3, 4],
  drmaxZber: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};

/**
 * Dodávka pre tiket: Čip od vchodu a Gastráče padajú hlavne z iných tiketov, preto počas aktívnej objednávky,
 * ktorá ich žiada, má každé započítané točenie túto šancu na 1 kus navyše. Len požadovaný tovar a najviac toľko kusov,
 * koľko objednávka žiada. Na poslednom točení nepadá, lebo by sa už nedal predať.
 */
export const TASK_DROP: Readonly<Partial<Record<PartId, number>>> = { cip: 0.013, gastrace: 0.014 };

/** Tovar, ktorý tento tiket dostáva navyše, a strop kusov na každý. */
export function taskDrops(r: { task: string; need: number; partId?: string; partB?: string; combo?: Combo }): { id: PartId; cap: number }[] {
  if (r.task !== "drmaxKus") return [];
  const ids = (r.combo && r.partB ? [r.partId, r.partB] : [r.partId]) as PartId[];
  return ids.filter((id) => TASK_DROP[id]).map((id) => ({ id, cap: r.combo === "and" ? 1 : r.need }));
}

/** Hod dodávky na jedno točenie. got = koľko kusov už tiket dodal. */
export function rollTaskDrop(r: { task: string; need: number; partId?: string; partB?: string; combo?: Combo }, got: Partial<PartBag> | undefined, rng: () => number): PartBag | null {
  let out: PartBag | null = null;
  for (const { id, cap } of taskDrops(r)) {
    if ((got?.[id] ?? 0) >= cap || rng() >= TASK_DROP[id]!) continue;
    (out ??= emptyParts())[id] = 1;
  }
  return out;
}

/** Rozdelenie počtu dodaných kusov za n točení, orezané stropom. */
function dropDist(q: number, n: number, cap: number): number[] {
  const d = [1, ...Array<number>(cap).fill(0)];
  for (let i = 0; i < n; i++) {
    for (let k = cap; k >= 1; k--) d[k] = (k === cap ? d[k]! : d[k]! * (1 - q)) + d[k - 1]! * q;
    d[0] = d[0]! * (1 - q);
  }
  return d;
}

/** Šanca splniť požiadavku od nuly. */
export function reqOdds(r: TaskReq, perZasah: number, spins: number = TASK_SPINS): number {
  const a = r.partId ? PART_IDS.indexOf(r.partId) : -1;
  const b = r.partB ? PART_IDS.indexOf(r.partB) : -1;
  const extra = taskDrops(r);
  if (extra.length) {
    const dist = (id?: PartId) => { const e = extra.find((x) => x.id === id); return e ? dropDist(TASK_DROP[e.id]!, spins - 1, e.cap) : [1]; };
    const da = dist(r.partId), db = r.combo ? dist(r.partB) : [1];
    const wi = Math.max(0, WINDOWS.indexOf(spins as (typeof WINDOWS)[number]));
    const s = flowSamples(perZasah)[wi]!;
    const memo = new Map<number, number>();
    let sum = 0;
    for (const g of s) {
      const x = Math.min(r.need, g.parts[a]!), y = r.combo ? Math.min(r.need, g.parts[b]!) : 0;
      const key = x * 10 + y;
      let v = memo.get(key);
      if (v === undefined) {
        let acc = 0;
        da.forEach((pa, i) => db.forEach((pb, j) => {
          if (r.combo === "and" ? x + i >= 1 && y + j >= 1 : x + y + i + j >= r.need) acc += pa * pb;
        }));
        v = acc;
        memo.set(key, v);
      }
      sum += v;
    }
    return sum / s.length;
  }
  const pick = (g: Gain): number => {
    if (r.task === "drmaxMix") return g.pp;
    if (r.task === "drmaxPredpis") return g.tok;
    if (r.task === "drmaxZber") return g.n;
    if (r.combo === "and") return g.parts[a]! >= 1 && g.parts[b]! >= 1 ? r.need : 0;
    return g.parts[a]! + (r.combo === "or" ? g.parts[b]! : 0);
  };
  return gainOdds(perZasah, spins, pick, r.need);
}

function requests(task: DrMaxTask): TaskReq[] {
  if (task !== "drmaxKus") return NEEDS[task].map((need) => ({ task, need }));
  const out: TaskReq[] = [];
  PART_IDS.forEach((partId, i) => {
    for (const need of [1, 2, 3]) out.push({ task, need, partId });
    for (const partB of PART_IDS.slice(i + 1)) {
      for (const need of [1, 2, 3]) out.push({ task, need, partId, partB, combo: "or" });
      out.push({ task, need: 2, partId, partB, combo: "and" });
    }
  });
  return out;
}

const catCache = new Map<string, TaskPlan[]>();
let catVer = "";
/** Všetky ponúkateľné požiadavky daného druhu aj s pásmom. */
export function taskCatalog(task: DrMaxTask, perZasah: number): TaskPlan[] {
  const v = flowVersion();
  if (v !== catVer) { catVer = v; catCache.clear(); }
  const key = task + ":" + Math.max(20, Math.round(perZasah / 10) * 10);
  const hit = catCache.get(key);
  if (hit) return hit;
  const out: TaskPlan[] = [];
  for (const r of requests(task)) {
    const floor = bandOf(reqOdds(r, perZasah));
    const target = FLOOR_RATE[floor];
    let limit = TASK_SPINS;
    let p = +reqOdds(r, perZasah).toFixed(3);
    // Pásmo ostáva, limit sa len doladí bližšie k cieľu pásma.
    for (const w of WINDOWS) {
      const q = +reqOdds(r, perZasah, w).toFixed(3);
      if (Math.abs(q - target) < Math.abs(p - target) - 0.02) { limit = w; p = q; }
    }
    if (Math.abs(p - target) > BAND.slack) continue;
    out.push({ ...r, limit, p, floor });
  }
  catCache.set(key, out);
  return out;
}

const any = <T,>(a: readonly T[], rng: () => number): T => a[Math.min(a.length - 1, Math.floor(rng() * a.length))]!;
const SHAPE: Record<string, number> = { one: 0.5, or: 0.38, and: 0.12 };

/**
 * Vylosuje požiadavku; pásmo z nej vyplynie. free obmedzí výber len vtedy, keď je niektoré miesto v ponuke obsadené.
 * Pri konkrétnom tovare sa najprv losuje tvar (jeden tovar / jeden z dvoch / oba) a potom tovar.
 */
export function drawTask(task: DrMaxTask, perZasah: number, rng: () => number, free?: readonly JobFloor[]): TaskPlan | null {
  const cat = taskCatalog(task, perZasah).filter((t) => !free || free.includes(t.floor));
  if (!cat.length) return null;
  // Vyváženie losovania: každá skupina požiadaviek má rovnaký podiel, inak by prevážili početné ťažké kombinácie.
  const group = any([...new Set(cat.map((t) => t.floor))], rng);
  const all = cat.filter((t) => t.floor === group);
  if (task !== "drmaxKus") return any(all, rng);
  const shapes = Object.keys(SHAPE).filter((s) => all.some((t) => (t.combo ?? "one") === s));
  let r = rng() * shapes.reduce((a, s) => a + SHAPE[s]!, 0);
  const shape = shapes.find((s) => (r -= SHAPE[s]!) < 0) ?? shapes[0]!;
  const list = all.filter((t) => (t.combo ?? "one") === shape);
  if (shape !== "one") return any(list, rng);
  const id = any([...new Set(list.map((t) => t.partId))], rng);
  return any(list.filter((t) => t.partId === id), rng);
}

const word = (n: number, a: string, b: string, c: string) => (n === 1 ? a : n >= 2 && n <= 4 ? b : c);
const pname = (id?: string) => DECK_PARTS[(id ?? "paas") as PartId]?.name ?? "kontraband";

export function taskGoal(task: string, need: number, partId?: string, partB?: string, combo?: Combo): string {
  switch (task) {
    case "drmaxKus":
      if (partB && combo === "and") return `Predaj 1× ${pname(partId)} + 1× ${pname(partB)} v DR. MAX BET`;
      if (partB && combo === "or") return `Predaj ${need}× ${pname(partId)} alebo ${pname(partB)} v DR. MAX BET`;
      return `Predaj ${need}× ${pname(partId)} v DR. MAX BET`;
    case "drmaxMix": return `Zmiešaný výkup kontrabandu za ${need} ${word(need, "bod", "body", "bodov")} v DR. MAX BET`;
    case "drmaxPredpis": return `Použi ${formatPredpis(need)} v DR. MAX BET`;
    case "drmaxZber": return `Získaj ${need} ks kontrabandu z hrania`;
    default: return `${need}×`;
  }
}

export function taskHint(task: string, partId?: string, partB?: string, combo?: Combo): string {
  const end = " Keď dôjdu točenia, tiket je neúspešný.";
  switch (task) {
    case "drmaxKus": {
      const more = taskDrops({ task, need: 1, partId, partB, combo }).map((x) => pname(x.id)).join(" a ");
      const boost = more ? ` Kým tiket beží, častejšie získavaš: ${more}.` : "";
      if (partB && combo === "and") return "Predaj oba kusy naraz v paneli tiketu v lekárni, platí ti výplata tiketu." + boost + end;
      if (partB && combo === "or") return "Ráta sa ktorýkoľvek z oboch tovarov. Predaj ho v paneli tiketu v lekárni, platí ti výplata tiketu." + boost + end;
      if (boost) return "Predaj kusy v paneli tiketu v lekárni, platí ti výplata tiketu." + boost + end;
      const d = DECK_PARTS[partId as PartId];
      return `Predaj kusy v paneli tiketu v lekárni, platí ti výplata tiketu.${d ? ` Zdroj: ${d.source}.` : ""}${end}`;
    }
    case "drmaxMix": return "Predaj ľubovoľnú zmes v paneli tiketu v lekárni. Vzácnejší kus má viac bodov, platí ti výplata tiketu." + end;
    case "drmaxPredpis": return "Ráta sa každý minutý Predpis: výdaj u lekárnika aj liek z regálu. Predpisy padajú z bonusov a ZÁSAHU." + end;
    case "drmaxZber": return "Ráta sa kontraband z Cashback bonusov, ZÁSAHU a plechoviek v 4KA TV. Balíčky z lekárne nie." + end;
    default: return "";
  }
}

/** Čo sa predá jedným ťuknutím na objednávku: toľko, koľko hráč má, najviac zvyšok objednávky. Dvojica „oba“ len naraz. */
export function orderQuote(task: string, partId: string | undefined, left: number, parts: PartBag, partB?: string, combo?: Combo): { take: PartBag; credit: number } {
  const take = emptyParts();
  if (left <= 0) return { take, credit: 0 };
  if (task === "drmaxKus") {
    const id = partId as PartId;
    const idB = partB as PartId;
    if (!PART_IDS.includes(id)) return { take, credit: 0 };
    if (combo && PART_IDS.includes(idB)) {
      if (combo === "and") {
        if ((parts[id] ?? 0) < 1 || (parts[idB] ?? 0) < 1) return { take, credit: 0 };
        take[id] = 1; take[idB] = 1;
        return { take, credit: left };
      }
      // Najprv tovar, ktorého má hráč viac.
      const order = (parts[idB] ?? 0) > (parts[id] ?? 0) ? [idB, id] : [id, idB];
      let n = 0;
      for (const x of order) { take[x] = Math.min(left - n, parts[x] ?? 0); n += take[x]; }
      return { take, credit: n };
    }
    take[id] = Math.min(left, parts[id] ?? 0);
    return { take, credit: take[id] };
  }
  if (task !== "drmaxMix") return { take, credit: 0 };
  let acc = 0;
  const total = bagPunishValue(parts);
  if (total + 1e-9 < left) {
    // Čiastočný predaj: len celé body.
    const whole = Math.floor(total + 1e-9);
    if (whole < 1) return { take, credit: 0 };
    for (const id of PART_IDS) take[id] = parts[id] ?? 0;
    return { take, credit: whole };
  }
  // Najprv kusy, ktoré sa zmestia, od najlacnejšieho; zvyšok dorovná najlacnejší dostupný kus.
  const bag = { ...parts };
  for (const id of PART_IDS) {
    const v = partPunishValue(id);
    while (bag[id] > 0 && acc + v <= left + 1e-9) { bag[id]--; take[id]++; acc += v; }
  }
  if (acc + 1e-9 < left) {
    const id = PART_IDS.find((x) => bag[x] > 0)!;
    take[id]++; acc += partPunishValue(id);
    // Vráť prebytočné lacné kusy.
    for (const x of [...PART_IDS].reverse()) {
      const v = partPunishValue(x);
      while (take[x] > 0 && acc - v + 1e-9 >= left) { take[x]--; acc -= v; }
    }
  }
  return { take, credit: left };
}


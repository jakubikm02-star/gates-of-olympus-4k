/** Živé efekty vlastných manažérov. Bez nich vracajú funkcie neutrálne hodnoty a nehádžu. */
import { emptyParts, formatKontraDrop, mergeKontraDrops, type KontraDropSummary, type PartBag, type PartId } from "./deck.ts";
import { activeCustomManagers, loadManagers, type CustomPower } from "./managers.ts";
import { CURRENCIES, currencyText, customArt, customList, headlineOf, noticeLine, pickQuip, type TemplateId } from "./custom-managers.ts";
import type { PickTile } from "./pick-bonus.ts";

export interface CustomNotice { id?: string; name?: string; key: number; face: string; title: string; from?: string; to: string; quip: string; icon?: string; template: TemplateId }
export const CUSTOM_NOTICE_EVENT = "parkizmus:custom-manager-notice";
export const CUSTOM_PICK_NOTICE_EVENT = "parkizmus:custom-manager-pick-notice";

const active = (t?: TemplateId): CustomPower[] => (customList().length ? activeCustomManagers(loadManagers(), t) : []);
let seq = 0;
const lastShown = new Map<string, number>();

export function noticeFor(c: CustomPower, over: { from?: string; to?: string } = {}): CustomNotice {
  const line = { ...noticeLine(c.def, c.chance * 100), ...over };
  return { id: c.def.id, name: c.def.name, key: ++seq, face: customArt(c.def.id, c.version.tierIndex, "face"), title: headlineOf(c.def), ...line, quip: pickQuip(c.def), template: c.def.template, icon: c.def.template === "odtah" ? CURRENCIES[c.def.currency].src : undefined };
}
/** Oznam nad hrou. Vo Versus sa neukazuje. gap obmedzí časté oznamy. */
function announce(c: CustomPower, gap = 0, over?: { from?: string; to?: string }): void {
  if (typeof window === "undefined" || inDuel()) return;
  const now = Date.now();
  if (gap && now - (lastShown.get(c.def.id) ?? 0) < gap) return;
  lastShown.set(c.def.id, now);
  window.dispatchEvent(new CustomEvent(CUSTOM_NOTICE_EVENT, { detail: noticeFor(c, over) }));
}
let inDuel: () => boolean = () => false;
export function bindCustomDuel(f: () => boolean): void { inDuel = f; }

/* Trvalé prirážky */
const sum = (t: TemplateId) => active(t).reduce((a, c) => a + c.chance, 0);
export const customMoneyBonus = () => sum("peniaze");
export const customBonusWin = () => sum("bonus");
export const customContraband = () => (inDuel() ? 0 : sum("kontraband"));
export const customVersusHp = () => active().reduce((a, c) => a + c.hp, 0);
export const customVersusDmg = () => active().reduce((a, c) => a + c.dmg, 0);
export const customVersusWho = () => active().find((c) => c.dmg > 0)?.def.id ?? "";

/** Volá sa, keď hra uplatní prirážku. Vráti id pre záblesk. */
export function customBoostFired(t: TemplateId): string {
  const list = active(t).filter((c) => c.chance > 0);
  for (const c of list) announce(c, 90_000);
  return list[0]?.def.id ?? "";
}

/* Šancové efekty: každý aktívny hádže samostatne. */
let lastHit = "";
export const customLastHit = () => lastHit;
export const clearCustomHit = () => { lastHit = ""; };
function roll(list: CustomPower[], used: Map<string, number> | null, rng: () => number): CustomPower | null {
  for (const c of list) {
    if (!(c.chance > 0) || (used && (used.get(c.def.id) ?? 0) >= c.def.maxUses)) continue;
    if (rng() < c.chance) { used?.set(c.def.id, (used.get(c.def.id) ?? 0) + 1); lastHit = c.def.id; return c; }
  }
  return null;
}
export function customRoll(t: "tiket" | "pro", rng: () => number = Math.random): boolean {
  const c = roll(active(t), null, rng);
  if (c) announce(c, 20_000);
  return !!c;
}

/* Spektrum */
let specHit: CustomPower | null = null;
export function customSpectrum(magda: number, rng: () => number): { any: boolean; rescue: () => boolean; force: () => boolean } {
  const list = active("spektrum").filter((c) => c.chance > 0);
  const used = new Map<string, number>();
  specHit = null;
  return { any: list.length > 0, force: () => { specHit = list[0] ?? null; return !!specHit; }, rescue: () => {
    if (magda > 0 && rng() < magda) return true;
    const c = roll(list, used, rng);
    if (c) specHit ??= c;
    return !!c;
  } };
}
/** Meno autora premeny, keď ju urobil vlastný manažér. */
export function customSpectrumFired(from: string, to: string, delay = 0): string | null {
  const c = specHit;
  if (!c) return null;
  if (delay > 0) setTimeout(() => announce(c, 0, { from, to }), delay); else announce(c, 0, { from, to });
  return c.def.name.toUpperCase();
}

/* ZÁSAH */
const zasahUsed = new Map<string, number>();
const zasahQueue: (CustomPower | null)[] = [];
export function customZasah(separ: number, fresh: boolean): (() => boolean) | undefined {
  const list = active("zasah").filter((c) => c.chance > 0);
  if (fresh) zasahUsed.clear();
  zasahQueue.length = 0;
  if (!list.length) return undefined;
  return () => {
    if (separ > 0 && Math.random() < separ) { zasahQueue.push(null); return true; }
    const c = roll(list, zasahUsed, Math.random);
    if (c) zasahQueue.push(c);
    return !!c;
  };
}
export function customZasahFired(): string {
  const c = zasahQueue.shift();
  if (!c) return "separ";
  announce(c);
  return c.def.id;
}

/* Kontrola */
export interface CustomRescue { notice: CustomNotice; label: string; short: string; icon: string }
let pick = { list: [] as CustomPower[], used: new Map<string, number>(), drop: { parts: emptyParts(), tokens: 0 } as { parts: PartBag; tokens: number }, done: [] as (CustomRescue & { tileId: number; name: string })[] };
const pickSubs = new Set<() => void>();
export const customPickState = () => pick.done;
export function onCustomPick(f: () => void): () => void { pickSubs.add(f); return () => { pickSubs.delete(f); }; }
export function startCustomPick(allowed: boolean, tiles: readonly PickTile[]): void {
  let list = allowed ? active("odtah") : [];
  if (import.meta.env && import.meta.env.DEV && typeof window !== "undefined") {
    // Len vývoj: ?cmgr=1 vynúti úspech hodu.
    if (new URLSearchParams(window.location.search).get("cmgr") === "1") list = list.map((c) => ({ ...c, chance: 1 }));
    (window as unknown as { __cmPickBoard?: readonly PickTile[] }).__cmPickBoard = tiles;
  }
  pick = { list, used: new Map(), drop: { parts: emptyParts(), tokens: 0 }, done: [] };
  pickSubs.forEach((f) => f());
}
export function rollCustomRescue(tile: PickTile, rng: () => number = Math.random): { tile: PickTile; who: string } | null {
  const c = roll(pick.list, pick.used, rng);
  if (!c) return null;
  const { currency, amount } = c.def;
  const add = { parts: emptyParts(), tokens: 0 };
  if (currency === "predpis") add.tokens = amount; else add.parts[currency as PartId] = amount;
  pick.drop = mergeKontraDrops(pick.drop, add);
  const cur = CURRENCIES[currency];
  const notice = noticeFor(c);
  pick.done = [...pick.done, { tileId: tile.id, name: c.def.name, notice, label: currencyText(currency, amount), short: cur.short, icon: cur.src }];
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CUSTOM_PICK_NOTICE_EVENT, { detail: notice }));
  pickSubs.forEach((f) => f());
  return { who: c.def.id, tile: { ...tile, cmSaved: cur.short, title: cur.name.toUpperCase(), note: notice.title, zone: c.def.name } };
}
export function withCustomPickDrop<T extends { parts: PartBag; tokens: number }>(d: T): T | KontraDropSummary {
  if (!pick.list.length || !pick.done.length) return d;
  const m = mergeKontraDrops(d, pick.drop);
  pick.drop = { parts: emptyParts(), tokens: 0 };
  pick.list = [];
  return { ...m, label: formatKontraDrop(m) };
}

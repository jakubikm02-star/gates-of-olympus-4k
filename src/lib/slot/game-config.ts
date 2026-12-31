/**
 * Globálne nastavenia hry z admin ovládača (public.game_config). Čistý modul bez siete: herná logika
 * sa pýta tu a bez nastavenia beží presne ako doteraz. Ukladajú sa len odchýlky od predvolených hodnôt.
 */

export const FLAG_IDS = ["zlaty", "spektrum", "versus", "vianoce"] as const;
export type FlagId = (typeof FLAG_IDS)[number];
export const MODE_IDS = ["kontrola", "zbox", "koleso", "zvratene"] as const;
export const DROP_IDS = ["ticket", "kontrola", "koleso", "zbox", "zasah"] as const;
export const LINE_IDS = ["swap", "gift", "done", "fail", "idle"] as const;
export type LineId = (typeof LINE_IDS)[number];

export const LIMITS = { weightMax: 10, lines: 40, lineLen: 140, quipLen: 120, news: 12, newsTitle: 40, newsText: 240 };

export interface NewsItem { id: string; title: string; text: string; from: string; to: string; on: boolean }
export interface DropOverride { extra?: number; token?: number }
export interface GameConfig {
  flags: Partial<Record<FlagId, boolean>>;
  vianoceTo: string;
  modes: Record<string, number>;
  drops: Record<string, DropOverride>;
  hidden: string[];
  quips: Record<string, string>;
  managerClose?: Record<string, string>;
  lines: Partial<Record<LineId, string[]>>;
  news: NewsItem[];
}

export const emptyConfig = (): GameConfig => ({ flags: {}, vianoceTo: "", modes: {}, drops: {}, hidden: [], quips: {}, lines: {}, news: [] });

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v: unknown, max: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(Math.max(0, Math.min(max, v)) * 100) / 100 : undefined;
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const idOk = (v: unknown): v is string => typeof v === "string" && /^[\w.:-]{1,80}$/.test(v);

export function sanitizeConfig(raw: unknown): GameConfig {
  const r = obj(raw);
  const c = emptyConfig();
  const flags = obj(r.flags);
  for (const f of FLAG_IDS) if (typeof flags[f] === "boolean") c.flags[f] = flags[f] as boolean;
  const to = day(r.vianoceTo);
  if (to >= "2026-12-25" && to <= "2027-02-28") c.vianoceTo = to;
  const modes = obj(r.modes);
  for (const m of MODE_IDS) { const w = num(modes[m], LIMITS.weightMax); if (w !== undefined) c.modes[m] = w; }
  if (MODE_IDS.every((m) => (c.modes[m] ?? 1) <= 0)) c.modes = {};
  const drops = obj(r.drops);
  for (const d of DROP_IDS) {
    const o = obj(drops[d]);
    const extra = num(o.extra, 1), token = num(o.token, 1);
    if (extra !== undefined || token !== undefined) c.drops[d] = { ...(extra !== undefined ? { extra } : {}), ...(token !== undefined ? { token } : {}) };
  }
  if (Array.isArray(r.hidden)) c.hidden = [...new Set(r.hidden.filter(idOk))].slice(0, 400);
  for (const [k, v] of Object.entries(obj(r.quips)).slice(0, 400)) { const q = str(v, LIMITS.quipLen); if (idOk(k) && q) c.quips[k] = q; }
  const closes = Object.entries(obj(r.managerClose)).slice(0, 100);
  for (const [k, v] of closes) {
    const label = str(v, 32);
    if (idOk(k) && label) (c.managerClose ??= {})[k] = label;
  }
  const lines = obj(r.lines);
  for (const l of LINE_IDS) {
    const arr = lines[l];
    if (!Array.isArray(arr)) continue;
    const clean = arr.map((x) => str(x, LIMITS.lineLen)).filter(Boolean).slice(0, LIMITS.lines);
    if (clean.length) c.lines[l] = clean;
  }
  if (Array.isArray(r.news)) {
    for (const n of r.news.slice(0, LIMITS.news)) {
      const o = obj(n);
      const title = str(o.title, LIMITS.newsTitle), text = str(o.text, LIMITS.newsText);
      if (!idOk(o.id) || (!title && !text)) continue;
      c.news.push({ id: o.id, title, text, from: day(o.from), to: day(o.to), on: o.on !== false });
    }
  }
  return c;
}

let current: GameConfig = emptyConfig();
let hiddenSet = new Set<string>();
const subs = new Set<(c: GameConfig) => void>();

export function gameConfig(): GameConfig { return current; }
export function setGameConfig(raw: unknown): void {
  current = sanitizeConfig(raw);
  hiddenSet = new Set(current.hidden);
  for (const fn of subs) fn(current);
}
/** Calls `fn` now and after every change. */
export function onGameConfig(fn: (c: GameConfig) => void): () => void {
  subs.add(fn);
  fn(current);
  return () => { subs.delete(fn); };
}
export const cfgFlag = (id: FlagId, fallback: boolean): boolean => current.flags[id] ?? fallback;
export const cfgModeWeight = (id: string, fallback: number): number => current.modes[id] ?? fallback;
export const cfgHidden = (id: string): boolean => hiddenSet.has(id);
export const cfgLines = (id: LineId, fallback: readonly string[]): readonly string[] => current.lines[id] ?? fallback;
export function activeNews(today: string, c: GameConfig = current): NewsItem[] {
  return c.news.filter((n) => n.on && (!n.from || n.from <= today) && (!n.to || today <= n.to));
}

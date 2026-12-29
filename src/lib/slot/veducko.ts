/**
 * VEDÚCKO (ULT-33): a WhatsApp-style message that drops in at a random moment of play.
 *
 * Timing is pure clockwork, never tied to what happens on the reels or to a ticket:
 * - after every 10–20 taken tickets (drawn anew each time) the clock arms,
 * - then a fuse of 1–25 paid spins (drawn) burns down, one tick per paid spin start,
 * - Vedúcko speaks on the spin where the fuse hits 0 (if a ticket runs then; else on the next spin that has one);
 *   a fuse still burning when the next ticket is taken is cut to that ticket's first spin.
 * Wins, losses, ticket progress, payouts and 4KA TV never feed this clock.
 *
 * Effect: "swap" trades the running ticket for another one (same floor, same paid stake), "gift" adds a
 * second ticket next to it for free, so the player fills two at once.
 */
import type { Span } from "./spend.ts";
import { cfgLines } from "./game-config.ts";

export const VEDUCKO_GAP: Span = [10, 20];
export const VEDUCKO_FUSE: Span = [1, 25];
export const VEDUCKO_NAME = "Vedúcko";

export interface VeduckoClock {
  /** Tickets to take before the clock arms (10–20). */
  gap: number;
  /** Tickets taken since Vedúcko last spoke. */
  seen: number;
  /** Paid spins left on the fuse once armed; null = not armed yet. */
  fuse: number | null;
}

export type VeduckoEffect = "swap" | "gift";

function drawInt(rng: () => number, s: Span): number {
  const n = s[1] - s[0] + 1;
  return s[0] + Math.min(n - 1, Math.floor(rng() * n));
}

export function freshVeducko(rng: () => number): VeduckoClock {
  return { gap: drawInt(rng, VEDUCKO_GAP), seen: 0, fuse: null };
}

/**
 * A ticket was taken. Only counts; never fires. If the fuse is still burning from the previous ticket,
 * it is cut to the next spin, so Vedúcko never slips past the drawn 10–20 ticket span.
 */
export function veduckoTicket(c: VeduckoClock): VeduckoClock {
  if (c.seen >= c.gap && c.fuse != null) return { ...c, fuse: Math.min(c.fuse, 1) };
  return { ...c, seen: Math.min(c.gap, c.seen + 1) };
}

/**
 * Start of a paid spin. `ready` = a ticket is running and nothing blocks a change (no duel, no 4KA TV,
 * no sealed ticket). It is about the game state only, never about this spin's outcome (not known yet).
 */
export function veduckoSpin(c: VeduckoClock, rng: () => number, ready: boolean): { clock: VeduckoClock; fire: boolean } {
  if (c.seen < c.gap) return { clock: c, fire: false };
  const fuse = Math.max(0, (c.fuse ?? drawInt(rng, VEDUCKO_FUSE)) - 1);
  if (fuse === 0 && ready) return { clock: freshVeducko(rng), fire: true };
  return { clock: { ...c, fuse }, fire: false };
}

export function veduckoEffect(rng: () => number, hasSecond: boolean): VeduckoEffect {
  if (hasSecond) return "swap";
  return rng() < 0.5 ? "swap" : "gift";
}

export function sanitizeVeducko(raw: unknown, rng: () => number): VeduckoClock {
  if (!raw || typeof raw !== "object") return freshVeducko(rng);
  const r = raw as Record<string, unknown>;
  const gap = Math.round(Number(r.gap));
  const seen = Math.round(Number(r.seen));
  const fuse = r.fuse == null ? null : Math.round(Number(r.fuse));
  if (!Number.isFinite(gap) || gap < VEDUCKO_GAP[0] || gap > VEDUCKO_GAP[1]) return freshVeducko(rng);
  return {
    gap,
    seen: Number.isFinite(seen) ? Math.max(0, Math.min(gap, seen)) : 0,
    fuse: fuse == null || !Number.isFinite(fuse) ? null : Math.max(0, Math.min(VEDUCKO_FUSE[1], fuse)),
  };
}

/**
 * Vedúcko's lines, paraphrased from a real work chat. "{nick}" is filled with the player's board nick
 * when the bubble shows (fillNick).
 */
// Lines paraphrased from a real work chat (style, words and habits only; no names, numbers or addresses).
// Short, lowercase-ish, "{nick}" where he would use a name, "nerieš", "ok super 👍", a lot of 😂 and 🤣.

/** He swaps your ticket for another one. */
export const VEDUCKO_SWAP: readonly string[] = [
  "{nick}, nechaj to, toto je teraz dôležitejšie. Ten tvoj počká do pondelka.",
  "ok zmena, ty ideš sem a ten druhý tam. nerieš, ja to zatvorím 👍",
  "volal zákazník, je doma len do pol jednej. tak toto ako prvé",
  "toto som ti dohodol. ten starý tiket som prehodil inému",
  "nechaj to tak, to bude mikrotik na 99 %. choď radšej sem 😂",
  "nerieš to, ja už nemám na to nervy. máš nový, starý je preč",
  "ahoj, prehodil som ti to. tam ide servis, ty ideš na toto",
  "zasa tá UPS… nechaj tak, sprav radšej toto 🙄",
  "jasne že máš, ale nevadí, toto má prednosť. starý zatvorím ja",
];

/** He adds a second ticket next to yours. */
export const VEDUCKO_GIFT: readonly string[] = [
  "zanes mikrotik, to máš cestou 👍",
  "keď už tam budeš, zober aj toto, je to hneď vedľa",
  "ešte čakajte, veď máte čas. pribalil som vám ešte jeden",
  "ok aspoň sa nenudíte 😁 máte tam ešte jeden navyše",
  "dajte aj toto do toho tiketu, nech nejazdíte dvakrát",
  "mám tam nejaké veci, čo by ste mohli urobiť, kým ste tam",
  "kľudne aj zajtra, ale keby sa dalo, sprav aj toto popri tom",
  "toto je navyše, zaplatené je. len na to nezabudni 😉",
];

/** His ticket got done. */
export const VEDUCKO_DONE: readonly string[] = [
  "ok super 👍",
  "jasne, pekne. zatvorím to 👌",
  "vidíš že to ide. mám to zatvorené 😄",
  "ok dik, hotové. papiere hoď do krabice",
  "super, konečne niečo, čo funguje ako má 💪",
];

/** His ticket failed. */
export const VEDUCKO_FAIL: readonly string[] = [
  "ako to dopadlo? nič nie je zatvorené 🙄",
  "dosť dlho to riešiš na takú základnú vec 🤣",
  "no to je na nič. nevadí, zajtra to dorieš",
  "debilko 😂 ok nevadí, nechaj to na mňa",
  "ach jaj. ja tomu neverím, to malo byť hotové dávno",
];

/** Small talk he sometimes sends first, before the actual order. */
export const VEDUCKO_IDLE: readonly string[] = [
  "ahoj {nick}, ako to ide?",
  "kde si, {nick}? 🤣",
  "{nick}, jazdíte tak rýchlo? 😂",
  "ahoj, koľko je pred tebou?",
  "zajtra choďte všade skôr a pomaly",
  "si ešte tam?",
];

/** What a bubble is about: a Vedúcko action, or the end of one of his tickets. */
export type VeduckoNote = VeduckoEffect | "done" | "fail";

const POOLS: Record<VeduckoNote, readonly string[]> = { swap: VEDUCKO_SWAP, gift: VEDUCKO_GIFT, done: VEDUCKO_DONE, fail: VEDUCKO_FAIL };

export function veduckoLine(note: VeduckoNote, rng: () => number, avoid?: string | null): string {
  const pool = cfgLines(note, POOLS[note]);
  const ok = pool.filter((l) => l !== avoid);
  const bag = ok.length ? ok : pool;
  return bag[Math.min(bag.length - 1, Math.floor(rng() * bag.length))] ?? pool[0]!;
}

/** Optional small-talk message before a swap or gift (about 1 in 3). Text only; it changes nothing. */
export function veduckoLead(rng: () => number): string | null {
  if (rng() >= 0.35) return null;
  const idle = cfgLines("idle", VEDUCKO_IDLE);
  return idle[Math.min(idle.length - 1, Math.floor(rng() * idle.length))] ?? null;
}

/** Placeholder in Vedúcko's lines for the player's board nick. */
export const NICK_SLOT = "{nick}";

/**
 * Puts the board nick into a line, as typed (no vocative). Without a nick the placeholder goes away with its
 * comma and space: "ahoj {nick}, ako to ide?" -> "ahoj, ako to ide?", "{nick}, nechaj to" -> "Nechaj to".
 */
export function fillNick(line: string, nick?: string | null): string {
  const name = (nick ?? "").replace(/\s+/g, " ").trim();
  if (!line.includes(NICK_SLOT)) return line;
  if (name) return line.split(NICK_SLOT).join(name);
  const lead = line.startsWith(NICK_SLOT);
  let out = line
    .replace(/^\{nick\},?\s*/, "")
    .replace(/,\s*\{nick\}(?=[?!.,;:]|\s|$)/g, "")
    .replace(/\s+\{nick\}/g, "")
    .replace(/\{nick\},?\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (lead && out) out = out.charAt(0).toLocaleUpperCase("sk") + out.slice(1);
  return out;
}

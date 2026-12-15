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
 * Vedúcko's lines. Written to the brief (the WhatsApp sample on Drive was a 585 MB export and could not be
 * read): short, bossy, a plan where you go here, he goes there and you meet somewhere, a "while you are at it",
 * work-van slang, the odd emoji. No real names, numbers or addresses.
 */
export const VEDUCKO_SWAP: readonly string[] = [
  "Toto som ti dohodol. 👍",
  "Ty choď sem, on pôjde tam a potom sa tam stretnete.",
  "Zmena plánu. Toto nechaj tak, ideš na iné.",
  "Nechaj to tak, prehodil som ti to. Toto je dôležitejšie.",
  "Volal zákazník. Toto má prednosť, ten tvoj počká.",
  "Toto som ti vybavil, len tam choď a sprav to.",
  "Prehoď sa. Ty ideš tam, kolega príde za tebou.",
  "Pozor, mení sa to. Máš nový tiket, starý som dal preč.",
  "Dohodol som. Ty to spravíš, ja to potom nejak podpíšem.",
  "Ty to nechaj, toto je teraz súrne. 🔥",
  "Toto ti sedí lepšie, je to po ceste. Prehodil som.",
  "Nerieš, vymenil som ti to. Peniaze ostávajú, robota iná.",
  "Ten tvoj počká do zajtra. Teraz toto.",
  "Zrušené, nový plán: tam, potom späť, a hotovo.",
  "Choď tam, odfoť to a pošli. Starý tiket je preč.",
  "Šéf chce toto. Ja nič, ja len posielam. 🤷",
  "Prehodené. Kľúče sú u vrátnika.",
  "Toto je lepší kšeft. Daj to tam a hotovo.",
];

export const VEDUCKO_GIFT: readonly string[] = [
  "Zanes Mikrotik, to máš cestou.",
  "Keď už si tam, zober aj toto.",
  "Toto ti prihodím, to je na päť minút. 😉",
  "Po ceste skoč ešte sem, to je hneď vedľa.",
  "Zanes aj router, aj tak ideš okolo.",
  "Máš to po ceste, sprav aj toto, nič to nie je.",
  "Keď budeš hotový, zober aj tento, je to na tom istom poschodí.",
  "Pribalil som ti ešte jeden. Rovno to spoj. 📦",
  "To je tam pri tebe. Dva v jednom, nech nejazdíš dvakrát.",
  "Zober so sebou aj ONT-čko, zákazník čaká.",
  "Toto je zadarmo, len to sprav popri tom. 👍",
  "Hoď tam aj patch kábel, keď už tam si.",
  "Ešte toto, a potom môžeš ísť na obed.",
  "Daj aj toto, vybavil som, že to máš ako bonus.",
  "Popri tom skontroluj aj rozvádzač, je to na ceste.",
  "Ber aj tento, zaplatené je, len to dokonči.",
];

export function veduckoLine(effect: VeduckoEffect, rng: () => number, avoid?: string | null): string {
  const pool = effect === "swap" ? VEDUCKO_SWAP : VEDUCKO_GIFT;
  const ok = pool.filter((l) => l !== avoid);
  const bag = ok.length ? ok : pool;
  return bag[Math.min(bag.length - 1, Math.floor(rng() * bag.length))] ?? pool[0]!;
}

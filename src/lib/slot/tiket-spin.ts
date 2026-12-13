/**
 * TIKET SPIN (replaces the 10x autospin preset).
 *
 * Spins on its own until the tracked ticket resolves as úspešný or neúspešný, and stops before a spin
 * that could run the player dry. Pure decision logic; the hook owns the refs and the auto loop.
 */

export type TiketSpinStop = "ticket_won" | "ticket_lost" | "ticket_changed" | "low_balance" | "no_ticket";

export type TiketSpinDecision = { go: true } | { go: false; stop: TiketSpinStop };

export interface TiketSpinInput {
  /** Ticket tracked by this Tiket spin (the one active at start). */
  trackedId: string | null;
  /** Ticket active right now, null if none. */
  activeId: string | null;
  /** Last sealed (resolved) ticket, if the UI still holds one. */
  sealed: { id: string; verdict: "ok" | "fail" } | null;
  balance: number;
  /** What the next paid spin costs (bet, or bet × ante). */
  stake: number;
  /** Next spin is free (4KA TV / free spin session): costs nothing, so no dry check. */
  freeSpin: boolean;
  /** Smallest bet in the game. EXEKÚCIA opens only below this. */
  minBet: number;
}

const EPS = 1e-9;

/**
 * Dry protection: the next paid spin must not be able to leave the player dry.
 * - cannot afford the spin (balance < stake)
 * - after paying, even the smallest bet is out of reach (balance - stake < minBet) → EXEKÚCIA
 * - after paying, the same stake can no longer be paid again (balance - stake < stake): the game
 *   would lower the bet ("do sucha") or the ticket would fail for lack of credit.
 */
export function tiketSpinDry(balance: number, stake: number): boolean {
  const b = +balance.toFixed(2);
  const s = +stake.toFixed(2);
  if (!(s > 0)) return false;
  if (b + EPS < s) return true;
  const left = +(b - s).toFixed(2);
  return left + EPS < s;
}

export function tiketSpinDecide(i: TiketSpinInput): TiketSpinDecision {
  if (!i.trackedId) return { go: false, stop: "no_ticket" };
  if (i.activeId !== i.trackedId) {
    if (i.activeId) return { go: false, stop: "ticket_changed" };
    if (i.sealed && i.sealed.id === i.trackedId) {
      return { go: false, stop: i.sealed.verdict === "ok" ? "ticket_won" : "ticket_lost" };
    }
    // Resolved (or dropped) without a matching seal: treat as done, never spin on.
    return { go: false, stop: "ticket_lost" };
  }
  if (!i.freeSpin && tiketSpinDry(i.balance, i.stake)) return { go: false, stop: "low_balance" };
  return { go: true };
}

export function tiketSpinReason(stop: TiketSpinStop): string {
  switch (stop) {
    case "ticket_won":
      return "TIKET SPIN STOP · TIKET ÚSPEŠNÝ";
    case "ticket_lost":
      return "TIKET SPIN STOP · TIKET NEÚSPEŠNÝ";
    case "ticket_changed":
      return "TIKET SPIN STOP · TIKET SA ZMENIL";
    case "low_balance":
      return "TIKET SPIN STOP · NÍZKY KREDIT (OCHRANA PRED SUCHOM)";
    case "no_ticket":
      return "TIKET SPIN · NAJPRV SI VEZMI TIKET";
  }
}

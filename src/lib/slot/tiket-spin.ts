import { jobBaseDone, jobBonusDone, jobSplit, jobTriesLeft, type JobCard } from "./spend.ts";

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
  /** Second ticket (Vedúcko) tracked by this Tiket spin, and the second ticket active now. */
  trackedB?: string | null;
  activeB?: string | null;
  /** Last sealed second ticket, if any. */
  sealedB?: { id: string; verdict: "ok" | "fail" } | null;
  /** Buy-bonus mode: ticket requires buying 4KA TV instead of normal spinning. */
  buyMode?: boolean;
  /** Cost of one 4KA TV bonus buy at the current bet. */
  buyCost?: number;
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

/** Did a tracked ticket leave its slot? Null = still running. */
function leftSlot(
  tracked: string,
  active: string | null,
  others: (string | null | undefined)[],
  seals: ({ id: string; verdict: "ok" | "fail" } | null | undefined)[],
): TiketSpinStop | null {
  if (active === tracked) return null;
  // Promoted from the second slot to the first: still the same ticket running.
  if (others.includes(tracked)) return null;
  const seal = seals.find((x) => x && x.id === tracked);
  if (seal) return seal.verdict === "ok" ? "ticket_won" : "ticket_lost";
  if (active) return "ticket_changed";
  return "ticket_lost";
}

/** With two tickets running it stops as soon as either one resolves (or changes). */
export function tiketSpinDecide(i: TiketSpinInput): TiketSpinDecision {
  if (!i.trackedId) return { go: false, stop: "no_ticket" };
  if (i.trackedB) {
    const seals = [i.sealed, i.sealedB];
    const a = leftSlot(i.trackedId, i.activeId, [i.activeB], seals);
    if (a) return { go: false, stop: a };
    const b = leftSlot(i.trackedB, i.activeB ?? null, [i.activeId], seals);
    if (b) return { go: false, stop: b };
    if (!i.freeSpin) {
      if (i.buyMode) {
        const bc = +(i.buyCost ?? 0).toFixed(2);
        if (!(bc > 0) || +i.balance.toFixed(2) + EPS < bc) return { go: false, stop: "low_balance" };
      } else if (tiketSpinDry(i.balance, i.stake)) return { go: false, stop: "low_balance" };
    }
    return { go: true };
  }
  if (i.activeId !== i.trackedId) {
    if (i.activeId) return { go: false, stop: "ticket_changed" };
    if (i.sealed && i.sealed.id === i.trackedId) {
      return { go: false, stop: i.sealed.verdict === "ok" ? "ticket_won" : "ticket_lost" };
    }
    // Resolved (or dropped) without a matching seal: treat as done, never spin on.
    return { go: false, stop: "ticket_lost" };
  }
  if (!i.freeSpin) {
    if (i.buyMode) {
      const bc = +(i.buyCost ?? 0).toFixed(2);
      if (!(bc > 0) || +i.balance.toFixed(2) + EPS < bc) return { go: false, stop: "low_balance" };
    } else if (tiketSpinDry(i.balance, i.stake)) return { go: false, stop: "low_balance" };
  }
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

/** Does the active ticket require buying a 4KA TV bonus right now? */
export function tiketNeedsBuy(job: JobCard | null | undefined): boolean {
  if (!job) return false;
  if (job.kind === "buy") return true;
  if (jobSplit(job) && job.kindB === "buy" && !jobBonusDone(job) && jobBaseDone(job)) return true;
  return false;
}

/** Estimate minimum buys and credit needed to run a buy-bonus ticket with Tiket spin. */
export function tiketBuyEstimate(job: JobCard, buyCost: number): { buysNeeded: number; minCredit: number } {
  const cost = Math.max(0, +buyCost.toFixed(2));
  let buysNeeded = 1;
  if (jobSplit(job) && job.kindB === "buy" && !jobBonusDone(job)) {
    const leftNeed = Math.max(1, (job.needB ?? 1) - (job.haveB ?? 0));
    const triesLeft = Math.max(1, jobTriesLeft(job));
    buysNeeded = Math.max(1, Math.min(triesLeft, Math.ceil(leftNeed / 3)));
  } else if (job.kind === "buy") {
    const leftNeed = Math.max(1, (job.need || 0) - (job.have || 0));
    // One bought 4KA TV typically lands ~3–4 winning spins; estimate conservatively, at least 1 buy.
    buysNeeded = Math.max(1, Math.ceil(leftNeed / 4));
  }
  return { buysNeeded, minCredit: +(buysNeeded * cost).toFixed(2) };
}

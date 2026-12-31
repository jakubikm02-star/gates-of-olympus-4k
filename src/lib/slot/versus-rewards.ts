import { flashManager, liveBuiltinContrabandBonus, liveRoleCharacter } from "./manager-live.ts";
import { grantManagerFromPack, withManagerReveal, type ManagerPackDrop } from "./managers.ts";
import type { LobbyPack } from "./versus-live.ts";
/**
 * VERSUS rewards (2026-12-25). Pure rules, no React, no storage.
 *
 * Normal finished match with one winner:
 * - the winner gets 3 random pharmacist packs, rolled like openRandomRxPack (rxRandomPackTable of the
 *   player's deck tier, same part counts and blueprint chance) but free (no Predpis spent);
 * - every other seat that finished (not forfeited / out) gets random contraband like a ticket
 *   (rollDrop("ticket"): 1 piece by ticket weights, 25 % a second piece, 18 % a Predpis).
 * Tie at the top, aborted duel, unfinished duel, or a 2-seat duel ended by a forfeit: no rewards.
 * Hot-seat (Pri stole) plays all seats on one device and one deck: every seat's reward goes into it.
 * Online: this device gets only its own seat's reward.
 */
import { duelLeaders, type Duel } from "./duel.ts";
import { VERSUS_EXTRA_PACK_CAP } from "./versus-effects.ts";
import {
  PART_IDS,
  applyDrop,
  emptyParts,
  packRevealItems,
  rollDrop,
  rollFreeRxPack,
  deckTier,
  type DeckDrop,
  type DeckState,
  type PackDef,
  type PackLoot,
  type PartBag,
  type RevealItem,
} from "./deck.ts";

export const VERSUS_WINNER_PACKS = 3;

export type VersusRewardRole = "winner" | "loser";

export interface VersusSeatReward {
  seat: number;
  role: VersusRewardRole;
  /** Winner: the 3 packs (with precomputed RevealItem[] for PackOpeningOverlay). */
  packs: VersusWinnerPack[];
  /** Loser: the ticket-style contraband. */
  drop: DeckDrop | null;
}

export interface VersusWinnerPack {
  pack: PackDef;
  loot: PackLoot;
  items: RevealItem[];
  /** Manažér, ktorý bol pri konci súboja pripísaný do zbierky víťaza. */
  manager?: ManagerPackDrop | null;
}

/** Poradie odhalenia: kontraband, blueprint, nakoniec manažér. Iba zobrazuje už udelenú odmenu. */
export function versusPackRevealItems(p: VersusWinnerPack): RevealItem[] {
  const before = p.items.find((i): i is Extract<RevealItem, { kind: "manager" }> => i.kind === "manager");
  const manager = p.manager ?? (before ? { id: before.id, duplicate: before.duplicate } : null);
  const base = p.items.filter((i) => i.kind !== "manager");
  const ordered = [...base.filter((i) => i.kind === "part"), ...base.filter((i) => i.kind !== "part")];
  return withManagerReveal(ordered, manager);
}

export function versusLobbyPacks(packs: readonly VersusWinnerPack[]): LobbyPack[] {
  return packs.map((p) => {
    const manager = versusPackRevealItems(p).find((i): i is Extract<RevealItem, { kind: "manager" }> => i.kind === "manager");
    return {
      id: p.pack.id,
      parts: { ...p.loot.parts },
      bp: p.loot.blueprint,
      ...(manager ? { mgr: { id: manager.id, duplicate: manager.duplicate } } : {}),
    };
  });
}

export interface VersusRewards {
  /** Seats whose reward went into this device's deck. */
  seats: VersusSeatReward[];
}

/** Which seats get what, without rolling anything. */
export function versusRewardPlan(d: Duel): { seat: number; role: VersusRewardRole }[] {
  if (d.phase !== "done" || d.aborted) return [];
  // 2 seats: a forfeit ends the duel, that is not a normal finish.
  if (d.seats.length <= 2 && d.forfeit != null) return [];
  const leaders = duelLeaders(d);
  if (leaders.length !== 1) return [];
  const w = leaders[0]!;
  const plan: { seat: number; role: VersusRewardRole }[] = [{ seat: w, role: "winner" }];
  d.seats.forEach((s, i) => {
    if (i !== w && !s.out) plan.push({ seat: i, role: "loser" });
  });
  // Online: only my own seat is rewarded on this device.
  return d.kind === "online" ? plan.filter((p) => p.seat === d.you) : plan;
}

/** Roll and apply the rewards into the deck. Returns the new deck and what was granted. */
export function grantVersusRewards(d: Duel, deck: DeckState, rng: () => number): { deck: DeckState; rewards: VersusRewards } {
  let state = deck;
  const seats: VersusSeatReward[] = [];
  for (const p of versusRewardPlan(d)) {
    if (p.role === "winner") {
      const packs: VersusWinnerPack[] = [];
      const extra = Math.min(VERSUS_EXTRA_PACK_CAP, Math.max(0, Math.floor(d.seats[p.seat]?.fx?.extraPacks ?? 0)));
      for (let i = 0; i < VERSUS_WINNER_PACKS + extra; i++) {
        const r = rollFreeRxPack(state, rng);
        const manager = grantManagerFromPack(r.pack.tierIndex, deckTier(state).subTier);
        const items = withManagerReveal(packRevealItems(r.loot, state.owned, state.blueprints), manager);
        state = r.state;
        packs.push({ pack: r.pack, loot: r.loot, items, manager });
      }
      seats.push({ seat: p.seat, role: "winner", packs, drop: null });
    } else {
      const drop = rollDrop("ticket", rng, liveBuiltinContrabandBonus());
      state = applyDrop(state, drop);
      seats.push({ seat: p.seat, role: "loser", packs: [], drop });
    }
  }
  return { deck: state, rewards: { seats } };
}

/** Sum of contraband + Predpisy over the packs of one winner reward. */
export function packTotals(packs: { loot: PackLoot }[]): { parts: PartBag; blueprints: string[] } {
  const parts = emptyParts();
  const blueprints: string[] = [];
  for (const p of packs) {
    for (const id of PART_IDS) parts[id] += p.loot.parts[id] ?? 0;
    if (p.loot.blueprint) blueprints.push(p.loot.blueprint);
  }
  return { parts, blueprints };
}

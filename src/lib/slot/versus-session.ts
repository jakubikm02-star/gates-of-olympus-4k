/** Glue between the game hook and one online HP match. */
import { duelFinishHp, duelPollTimed, type DuelSnap } from "./duel-api.ts";
import { commitHpSpin, type Duel, type HpQueuedSpin } from "./duel.ts";
import { applyHpResult, commitLogged, resultFromRoom, seatTierBet, type HpResult, type LobbyPack, type TurnRec } from "./versus-live.ts";
import { VersusNet } from "./versus-net.ts";
import { bindPackSink, getVersusUi, resetVersusUi, setVersusUi } from "./versus-store.ts";

export const isLiveHp = (d: Duel | null | undefined): boolean => Boolean(d && d.mode === "hp" && d.kind === "online" && d.room && d.seats.length === 2);

let net: VersusNet | null = null;
let base: Duel | null = null;
let onTurns: ((t: TurnRec[], d: Duel) => void) | null = null;
let settleToken = 0;

export function liveNet() {
  return net;
}

export function openVersus(d: Duel, cb: { get: () => Duel | null; set: (d: Duel) => void; end: (d: Duel) => void; adopt: (s: DuelSnap) => void }) {
  closeVersus();
  resetVersusUi();
  const round = d.round ?? 1;
  const mine = () => {
    const c = cb.get();
    return c && isLiveHp(c) && c.room === d.room && (c.round ?? 1) === round ? c : null;
  };
  let checking = false;
  const n: VersusNet = new VersusNet(d.room!, round, d.you, d.seats[d.you]?.maxHp ?? 1, {
    onMaxHp: (seat, max, tierBet) => {
      const c = mine();
      if (!c || c.phase !== "play" || c.hpPending) return;
      const fix = (x: Duel): Duel => ({
        ...x,
        seats: x.seats.map((s, i) => (i !== seat ? s : { ...s, maxHp: max, hp: Math.max(0, +((s.hp ?? max) + (max - (s.maxHp ?? max))).toFixed(2)), ...(tierBet ? { tierBet } : {}) })),
      });
      if (base) base = fix(base);
      cb.set(fix(c));
    },
    onSpin: (seat, _n, spin) => {
      const c = mine();
      if (!c || c.phase !== "play" || c.hpPending) return;
      const next = commitTurn(c, seat, spin, false);
      cb.set(next);
      if (next.phase === "done") cb.end(next);
    },
    onChange: () => {
      const v = n.view();
      setVersusUi({ mine: v.mine, peer: v.peer, peerAgo: v.peerAgo == null ? null : Math.round(v.peerAgo / 2000) * 2000, offline: v.offline });
    },
    onEnded: () => {
      if (checking) return;
      checking = true;
      void duelPollTimed(d.room!)
        .then((s) => net === n && cb.adopt(s))
        .catch(() => {})
        .finally(() => (checking = false));
    },
  }, seatTierBet(d.seats[d.you]));
  net = n;
  if (import.meta.env?.DEV && (window as unknown as { __versusTest?: unknown }).__versusTest) {
    // Local test hook (dev server only): play a scripted spin for my seat.
    (window as unknown as { __versusTest: unknown }).__versusTest = {
      get: cb.get,
      net: n,
      spin: (damage: number) => {
        const c = mine();
        if (!c || c.phase !== "play" || c.hpPending) return false;
        const next = commitTurn(c, c.you, { steps: [{ meters: [1, 0, 2, 0, 0, 3, 0, 0, 1], damage }] }, false);
        cb.set(next);
        if (next.phase === "done") cb.end(next);
        return true;
      },
    };
  }
  setVersusUi({ mine: n.mine });
  bindPackSink((opening, opened) => n.setLive({ opening, opened: Math.max(n.mine.opened, opened) }));
}

export function closeVersus() {
  settleToken++;
  net?.close();
  net = null;
  base = null;
  bindPackSink(null);
  resetVersusUi();
}

export function watchTurns(f: typeof onTurns) {
  onTurns = f;
}

/** A local spin starts. */
export function beginTurn(d: Duel, live: boolean) {
  base = live ? d : null;
  if (isLiveHp(d)) net?.setLive({ spinning: true });
}

export function commitTurn(d: Duel, seat: number, spin: HpQueuedSpin, live: boolean): Duel {
  if (d.hpPending) return d;
  if (d.phase !== "play") return commitHpSpin(d, seat, spin, live);
  const from = live && base ? base : d;
  if (live) base = null;
  const { next, turns } = commitLogged(d, from, seat, spin, live);
  if (isLiveHp(d) && seat === d.you && net && net.room === d.room) net.pushSpin(spin);
  if (turns.length) {
    setVersusUi({ log: [...getVersusUi().log, ...turns].slice(-40) });
    onTurns?.(turns, next);
  }
  return next;
}

export function sharePacks(packs: LobbyPack[]) {
  net?.setLive({ packs, spinning: false });
}

export function adoptResult(d: Duel, snap: DuelSnap): Duel | null {
  if (!isLiveHp(d) || snap.code !== d.room) return null;
  const r = resultFromRoom(d, snap);
  return r ? applyHpResult(d, r) : null;
}

/**
 * Propose a result and resolve with the one the room holds. Never pays a private result while
 * the network is merely slow. null = superseded.
 */
export async function settleVersus(d: Duel, proposal: HpResult, api = duelFinishHp, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<Duel | null> {
  const token = ++settleToken;
  setVersusUi({ confirming: true });
  const t0 = Date.now();
  let gone = 0;
  for (let i = 0; ; i++) {
    try {
      const snap = await api(d.room!, proposal);
      if (token !== settleToken) return null;
      const fin = adoptResult(d, snap);
      if (fin) {
        setVersusUi({ confirming: false });
        net?.markEnded();
        return fin;
      }
      // The room moved on without us (reset or a later round): nothing authoritative to pay.
      if (snap.phase !== "play" || snap.round !== proposal.round) break;
    } catch (e) {
      if (token !== settleToken) return null;
      if (e instanceof Error && e.message.includes("neexistuje") && ++gone >= 3) break;
      // Long outage on a fold / exit: let the player go. A K.O. always waits for the room.
      if (proposal.kind !== "ko" && Date.now() - t0 > 60_000) {
        setVersusUi({ confirming: false });
        return applyHpResult(d, proposal);
      }
    }
    await wait(Math.min(3000, 500 + i * 500));
    if (token !== settleToken) return null;
  }
  setVersusUi({ confirming: false });
  return applyHpResult(d, { ...proposal, kind: "abort", winner: null, out: null });
}

export function cancelSettle() {
  settleToken++;
  setVersusUi({ confirming: false });
}

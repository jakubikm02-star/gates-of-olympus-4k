/**
 * VERSUS live layer (pure): authoritative match result, per-turn history, the shared spin strip
 * and the post-match lobby state.
 */
import { commitHpSpin, duelWinner, resolveHpQueue, type Duel, type HpQueuedSpin, type HpQueuedStep } from "./duel.ts";
import { classifyQueueKind, cloneSeatFx, codeToEffect, summarizeQueuedSpin, type QueueCellKind, type VersusEffectId } from "./versus-effects.ts";
import type { SlotMeters } from "./duel-hp.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;
const fin = (v: unknown, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

/* ---------- wire format ---------- */

export type WireStep = { meters: number[]; damage: number; [extra: string]: unknown };

/** Keep extra numeric step fields (e.g. percent damage / heal) so the transport never strips combat data. */
function extras(st: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  let k = 0;
  for (const key of Object.keys(st)) {
    if (key === "meters" || key === "damage" || !/^[A-Za-z][A-Za-z0-9]{0,15}$/.test(key)) continue;
    const v = st[key];
    if (typeof v === "number" && Number.isFinite(v)) {
      out[key] = v;
      if (++k >= 6) break;
    }
  }
  return out;
}

export function toWire(spin: HpQueuedSpin): WireStep[] {
  return spin.steps.map((st) => ({ ...extras(st as unknown as Record<string, unknown>), meters: [...st.meters], damage: st.damage }));
}

export function fromWire(raw: unknown): HpQueuedSpin {
  const list = Array.isArray(raw) ? raw.slice(0, 60) : [];
  return {
    steps: list
      .filter((st): st is Record<string, unknown> => Boolean(st) && typeof st === "object")
      .map((st) => ({
        ...extras(st),
        meters: (Array.isArray(st.meters) ? st.meters.slice(0, 9).map((n) => fin(n)) : []) as unknown as SlotMeters,
        damage: Math.max(0, fin(st.damage)),
      }) as unknown as HpQueuedStep),
  };
}

/** Seat tier bet used by combat rules that scale damage per seat; 0 when absent. */
export const seatTierBet = (s: object | undefined): number => Math.max(0, fin((s as { tierBet?: number } | undefined)?.tierBet));

/* ---------- authoritative result ---------- */

export type HpEndKind = "ko" | "forfeit" | "abort";
export interface HpResultSeat {
  hp: number;
  maxHp: number;
  score: number;
  have: number;
}
export interface HpResult {
  v: 1;
  round: number;
  kind: HpEndKind;
  winner: number | null;
  /** Forfeited seat. */
  out: number | null;
  seats: HpResultSeat[];
}

export function makeHpResult(d: Duel, kind: HpEndKind = "ko", out: number | null = null): HpResult {
  const seats = d.seats.slice(0, 2).map((s) => ({ hp: r2(Math.max(0, s.hp ?? 0)), maxHp: r2(s.maxHp ?? 1), score: r2(Math.max(0, s.score)), have: s.have }));
  const winner = kind === "abort" ? null : kind === "forfeit" ? (out === 0 ? 1 : 0) : duelWinner({ ...d, phase: "done" });
  return { v: 1, round: d.round ?? 1, kind, winner, out: kind === "forfeit" ? out : null, seats };
}

export function parseHpResult(raw: unknown): HpResult | null {
  let v = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.v !== 1 || !Array.isArray(o.seats) || o.seats.length !== 2) return null;
  const kind = o.kind;
  if (kind !== "ko" && kind !== "forfeit" && kind !== "abort") return null;
  const seatOf = (x: unknown) => (x === 0 || x === 1 ? x : null);
  const out = seatOf(o.out);
  if (kind === "forfeit" && out == null) return null;
  return {
    v: 1,
    round: Math.max(1, Math.floor(fin(o.round, 1))),
    kind,
    winner: kind === "abort" ? null : kind === "forfeit" ? 1 - out! : seatOf(o.winner),
    out: kind === "forfeit" ? out : null,
    seats: o.seats.map((s: Record<string, unknown>) => ({
      hp: Math.max(0, fin(s?.hp)),
      maxHp: Math.max(1, fin(s?.maxHp, 1)),
      score: Math.max(0, fin(s?.score)),
      have: Math.max(0, Math.floor(fin(s?.have))),
    })),
  };
}

/** Both phones render exactly this. */
export function applyHpResult(d: Duel, r: HpResult): Duel {
  const seats = d.seats.map((s, i) => {
    const x = r.seats[i];
    if (!x) return s;
    let hp = x.hp;
    // duelLeaders reads HP; make sure it agrees with the recorded winner.
    if (r.kind === "ko") {
      if (r.winner == null) hp = 0;
      else if (i !== r.winner) hp = 0;
      else if (hp <= 0) hp = 0.01;
    }
    return { ...s, hp, maxHp: x.maxHp, score: x.score, have: x.have, queue: [], out: r.out === i };
  });
  return {
    ...d,
    seats,
    phase: "done",
    held: 0,
    have: seats[d.you]?.have ?? 0,
    hpMatch: null,
    peerNet: false,
    forfeit: r.kind === "forfeit" ? r.out : null,
    aborted: r.kind === "abort",
    hpPending: false,
  };
}

/** Result of a finished room row. Rows ended by an older client carry no snapshot. */
export function resultFromRoom(
  d: Duel,
  room: { phase: string; round: number; forfeit: number | null; hpResult?: HpResult | null; hostHave: number; hostScore: number; guestHave: number; guestScore: number },
): HpResult | null {
  if (room.phase !== "done" || room.round !== (d.round ?? 1)) return null;
  if (room.hpResult && room.hpResult.round === room.round) return room.hpResult;
  if (room.forfeit != null) return makeHpResult(d, "forfeit", room.forfeit);
  const score = [room.hostScore, room.guestScore];
  const have = [room.hostHave, room.guestHave];
  const seats = d.seats.map((s, i) => ({ ...s, score: score[i] ?? 0, have: have[i] ?? 0, hp: Math.max(0, r2((s.maxHp ?? 1) - (score[1 - i] ?? 0))) }));
  return makeHpResult({ ...d, seats, phase: "done", forfeit: null, aborted: false });
}

/* ---------- turn history ---------- */

export interface TurnRec {
  /** 1-based index on the shared strip. */
  t: number;
  seat: number;
  /** This seat's n-th turn. */
  n: number;
  dmg: number;
  heal: number;
  /** Typ okna vo fronte: damage, brutal, healing, nothing. */
  kind?: QueueCellKind;
  /** 4KA bonus efekt spustený v tomto ťahu (ak bol). */
  fx?: VersusEffectId | null;
  /** Ťah s Posledným dychom zo 4KA bonusu. */
  bonusLastBreath?: boolean;
}

export const turnsDone = (d: Duel) => d.seats.reduce((a, s) => a + (s.have || 0), 0);

/**
 * Turns resolved between two states. `base` is the state before the local live spin started
 * (its damage was already applied board by board).
 */
export function turnsBetween(base: Duel, next: Duel): TurnRec[] {
  const out: TurnRec[] = [];
  const count = base.seats.map((s) => s.have);
  const dmg = base.seats.map((s, i) => Math.max(0, r2((next.seats[i]?.score ?? 0) - s.score)));
  const taken = base.seats.map((_, i) => dmg.reduce((a, v, j) => (j === i ? a : a + v), 0));
  let t = turnsDone(base);
  const total = turnsDone(next);
  let seat = base.hpNext ?? 0;
  const left = base.seats.map((s, i) => Math.max(0, (next.seats[i]?.have ?? 0) - s.have));
  const first = new Set<number>();
  for (let g = 0; t < total && g < 2000; g++) {
    if (!left[seat]) {
      seat = (seat + 1) % left.length;
      continue;
    }
    left[seat]!--;
    count[seat]!++;
    t++;
    const once = !first.has(seat);
    first.add(seat);
    const after = next.seats[seat]?.hp ?? 0;
    const heal = once && after > 0 ? Math.max(0, r2(after - ((base.seats[seat]!.hp ?? 0) - taken[seat]!))) : 0;
    const dealt = once ? dmg[seat]! : 0;
    const opp = next.seats[1 - seat] ?? next.seats[0];
    const kind = classifyQueueKind(dealt, heal, opp?.maxHp ?? 1);
    let fx: VersusEffectId | null = null;
    if (once) {
      const bf = base.seats[seat]?.fx;
      const nf = next.seats[seat]?.fx;
      if ((nf?.extraPacks ?? 0) > (bf?.extraPacks ?? 0)) fx = "extra_pack";
      else if ((nf?.doubleDmg ?? 0) === 15 && (bf?.doubleDmg ?? 0) < 15) fx = "double_dmg";
      else if ((nf?.poisonLeft ?? 0) === 15 && (bf?.poisonLeft ?? 0) < 15) fx = "poison";
      else if ((nf?.reflectLeft ?? 0) === 15 && (bf?.reflectLeft ?? 0) < 15) fx = "reflect";
    }
    const bonusLastBreath = once && dealt > 0 && (base.seats[seat]?.fx?.lastBreathLeft ?? 0) > 0 && (base.seats[seat]?.hp ?? 0) > 0;
    if (once && !fx) {
      const bf = base.seats[seat]?.fx;
      const nf = next.seats[seat]?.fx;
      if ((nf?.lastBreathLeft ?? 0) === 15 && (bf?.lastBreathLeft ?? 0) < 15) fx = "last_breath";
    }
    out.push({ t, seat, n: count[seat]!, dmg: dealt, heal, kind, ...(fx ? { fx } : {}), ...(bonusLastBreath ? { bonusLastBreath: true } : {}) });
    seat = (seat + 1) % left.length;
  }
  return out;
}

/** commitHpSpin, recording every resolved turn on its own. */
export function commitLogged(d: Duel, base: Duel, seat: number, spin: HpQueuedSpin, live: boolean): { next: Duel; turns: TurnRec[] } {
  const next = commitHpSpin(d, seat, spin, live);
  const quick = turnsBetween(base, next);
  if (quick.length <= 2) return { next, turns: quick };
  const turns: TurnRec[] = [];
  // Replay one turn at a time from the pre-spin state.
  const queues = base.seats.map((s, i) => [...(s.queue ?? []), ...(i === seat ? [spin] : [])]);
  let cur: Duel = { ...base, seats: base.seats.map((s) => ({ ...s, queue: [] })) };
  for (let g = 0; g < quick.length && cur.phase === "play"; g++) {
    const who = cur.hpNext ?? 0;
    const one = queues[who]?.shift();
    if (!one) return { next, turns: quick };
    const after = resolveHpQueue(commitHpSpin(cur, who, one, false));
    turns.push(...turnsBetween(cur, after));
    cur = after;
  }
  return { next, turns: turns.length === quick.length ? turns : quick };
}

/* ---------- shared strip ---------- */

export type StripState = "done" | "queued" | "spinning" | "wait" | "next";
export interface StripCell {
  t: number;
  seat: number;
  state: StripState;
  dmg: number;
  heal: number;
  /** Typ okna vo fronte (pre hotové aj čakajúce spiny). */
  kind?: QueueCellKind;
  /** 4KA bonus efekt v tomto spine (ak padol). */
  fx?: VersusEffectId | null;
  /** The turn the fight is waiting for. */
  head: boolean;
}

/**
 * One shared strip in alternating order: the last resolved turns, then every slot up to the
 * furthest spin either player has made. A finished spin that waits for its turn fills its slot early.
 */
export function buildStrip(d: Duel, log: readonly TurnRec[], spinning: readonly boolean[], size = 7, back = 2): StripCell[] {
  const n = Math.max(2, d.seats.length);
  const done = turnsDone(d);
  const cells: StripCell[] = [];
  const byT = new Map(log.map((r) => [r.t, r]));
  const head = d.hpNext ?? 0;
  const queued = d.seats.map((s) => s.queue?.length ?? 0);
  const pending = d.seats.map((_, i) => queued[i]! + (spinning[i] ? 1 : 0));
  let reach = 0;
  for (let k = 0; k < 400; k++) {
    const seat = (head + k) % n;
    if (Math.floor(k / n) < pending[seat]!) reach = k + 1;
    else if (k > n * (Math.max(...pending) + 1)) break;
  }
  const showBack = d.phase === "done" ? size : Math.min(done, reach > size - back ? Math.min(1, back) : back);
  for (let t = Math.max(1, done - showBack + 1); t <= done; t++) {
    const r = byT.get(t);
    const sIdx = r?.seat ?? (t - 1) % n;
    const oppMax = d.seats[(sIdx + 1) % n]?.maxHp ?? 1;
    const dmg = r?.dmg ?? 0;
    const heal = r?.heal ?? 0;
    const kind = r?.kind ?? classifyQueueKind(dmg, heal, oppMax);
    cells.push({ t, seat: sIdx, state: "done", dmg, heal, kind, fx: r?.fx ?? null, head: false });
  }
  if (d.phase !== "play") return cells;
  // Pre queued spiny priebežne odhadneme doubleDmg stav pozdĺž fronty sedadla.
  const dblTrack = d.seats.map((s) => cloneSeatFx(s.fx).doubleDmg);
  const qSummaries = d.seats.map((s, si) => {
    const oppMax = d.seats[(si + 1) % n]?.maxHp ?? 1;
    let dbl = dblTrack[si] ?? 0;
    let lbLeft = cloneSeatFx(s.fx).lastBreathLeft ?? 0;
    return (s.queue ?? []).map((sp) => {
      const sum = summarizeQueuedSpin(sp.steps, s.maxHp ?? 1, oppMax, dbl > 0, lbLeft > 0 && (s.hp ?? 0) > 0);
      if (sp.steps.some((st) => codeToEffect(st.fxId) === "last_breath")) lbLeft = 15;
      else if (lbLeft > 0) lbLeft -= 1;
      const triggeredDbl = sp.steps.some((st) => codeToEffect(st.fxId) === "double_dmg");
      if (triggeredDbl) dbl = 15;
      else if (dbl > 0) dbl -= 1;
      return sum;
    });
  });
  const room = size - cells.length;
  for (let k = 0; k < room; k++) {
    const seat = (head + k) % n;
    const idx = Math.floor(k / n);
    const state: StripState = idx < queued[seat]! ? "queued" : idx === queued[seat]! && spinning[seat] ? "spinning" : k === 0 ? "wait" : "next";
    const qs = state === "queued" ? qSummaries[seat]?.[idx] : undefined;
    cells.push({
      t: done + 1 + k,
      seat,
      state,
      dmg: qs?.damage ?? 0,
      heal: qs?.heal ?? 0,
      kind: qs?.kind,
      fx: qs?.fx ?? null,
      head: k === 0,
    });
  }
  return cells;
}

/* ---------- lobby ---------- */

export interface LobbyPack {
  id: string;
  parts: Record<string, number>;
  bp: string | null;
  /** Už pripísaný manažér víťaza. Len zobrazenie, nikdy ďalšie pridelenie. */
  mgr?: { id: string; duplicate: boolean };
}
export interface SeatLive {
  /** Monotonic per seat, drops stale / duplicate states. */
  rev: number;
  spinning: boolean;
  /** Winner's packs. */
  packs: LobbyPack[];
  /** Index of the pack being opened now, -1 none. */
  opening: number;
  /** How many packs are revealed. */
  opened: number;
  /** Tier bet of this seat, when the combat rules use one. */
  tierBet?: number;
}

export const emptyLive = (): SeatLive => ({ rev: 0, spinning: false, packs: [], opening: -1, opened: 0 });

export function parseLive(raw: unknown): SeatLive | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = (v: unknown) => (typeof v === "string" && /^[\w.:-]{1,48}$/.test(v) ? v : null);
  const packs: LobbyPack[] = (Array.isArray(o.packs) ? o.packs.slice(0, 6) : []).flatMap((p: Record<string, unknown>) => {
    const pid = id(p?.id);
    if (!pid) return [];
    const parts: Record<string, number> = {};
    if (p.parts && typeof p.parts === "object")
      for (const [k, v] of Object.entries(p.parts as Record<string, unknown>).slice(0, 16)) {
        const c = Math.floor(fin(v));
        if (id(k) && c > 0) parts[k] = Math.min(9999, c);
      }
    const rawMgr = p.mgr && typeof p.mgr === "object" ? p.mgr as Record<string, unknown> : null;
    const mgrId = rawMgr ? id(rawMgr.id) : null;
    return [{ id: pid, parts, bp: id(p.bp), ...(mgrId && mgrId.startsWith("mgr-") ? { mgr: { id: mgrId, duplicate: rawMgr!.duplicate === true } } : {}) }];
  });
  return {
    rev: Math.max(0, Math.floor(fin(o.rev))),
    spinning: o.spinning === true,
    packs,
    opening: Math.max(-1, Math.min(packs.length - 1, Math.floor(fin(o.opening, -1)))),
    opened: Math.max(0, Math.min(packs.length, Math.floor(fin(o.opened)))),
    ...(fin(o.tierBet) > 0 ? { tierBet: fin(o.tierBet) } : {}),
  };
}

export const LOBBY_AWAY_MS = 12_000;
export type LobbyStatus = "here" | "vote" | "left" | "away";

export function lobbyStatus(vote: string | null | undefined, seenAgoMs: number | null): LobbyStatus {
  if (vote === "port") return "left";
  if (seenAgoMs != null && seenAgoMs > LOBBY_AWAY_MS) return "away";
  return vote === "rematch" ? "vote" : "here";
}

export const LOBBY_LABEL: Record<LobbyStatus, string> = {
  here: "V LOBBY",
  vote: "CHCE ĎALŠIE KOLO",
  left: "ODIŠIEL Z LOBBY",
  away: "SPOJENIE VYPADLO",
};

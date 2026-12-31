import { cloneSlotMeters, emptySlotMeters, hpFromPieces, type SlotMeters } from "./duel-hp.ts";
import { combatFields, healHp, LAST_BREATH_BONUS, type CombatStep } from "./versus-combat.ts";
import {
  cloneSeatFx,
  codeToEffect,
  emptySeatFx,
  MAX_VS_QUEUE,
  poisonTickDamage,
  REFLECT_SHARE,
  VERSUS_EXTRA_PACK_CAP,
  VERSUS_FX_SPINS,
  type SeatVersusFx,
  type VersusEffectId,
} from "./versus-effects.ts";
export { MAX_VS_QUEUE };
import { VERSUS_T } from "./versus-timing.ts";
export type DuelMode = "spins" | "live" | "hp";

export function isHpDuel(d: Pick<Duel, "mode"> | null | undefined): boolean {
  return d?.mode === "hp";
}
export type DuelPhase = "play" | "swap" | "done";
export type DuelKind = "hotseat" | "online";

/** VERSUS sizes: DUEL (2), TRIPLE THREAT (3), FANTASTIC FOUR (4). */
export type VersusSize = 2 | 3 | 4;
export const MAX_SEATS = 4;
export const VERSUS_MODES: readonly { n: VersusSize; id: "duel" | "triple" | "four"; label: string; short: string }[] = [
  { n: 2, id: "duel", label: "DUEL", short: "DUEL" },
  { n: 3, id: "triple", label: "TRIPLE THREAT", short: "TRIPLE" },
  { n: 4, id: "four", label: "FANTASTIC FOUR", short: "FOUR" },
];

export function clampPlayers(n: unknown): VersusSize {
  const v = Math.round(Number(n));
  return v >= 4 ? 4 : v === 3 ? 3 : 2;
}

export function versusMode(n: number) {
  return VERSUS_MODES.find((m) => m.n === clampPlayers(n))!;
}

export interface DuelSeat {
  name: string;
  score: number;
  have: number;
  /** This seat forfeited (VZDAŤ, idle, declared out): it can no longer win, its stack stays in the bank. */
  out?: boolean;
  /** HP battle mode: current machine HP. */
  hp?: number;
  /** HP battle mode: starting max machine HP. */
  maxHp?: number;
  /** HP battle mode: celková sila zostavy (pre strop pomeru damage 2,5×). */
  deckPower?: number;
  /** HP battle mode: 9 slot damage meters (indexed 0..8 via SLOT_PAY_IDS). */
  meters?: SlotMeters;
  /** HP battle: finished spins that are not yet resolved as turns (waiting for the alternating order). */
  queue?: HpQueuedSpin[];
  /** HP battle: meter state after this seat's last queued spin (so queued spins chain correctly). */
  meterCursor?: SlotMeters;
  /** HP battle: aktívne 4KA bonus efekty pre toto sedadlo (2× dmg, extra balík, poison, reflect). */
  fx?: SeatVersusFx;
  /** HP battle: predpokladaný stav efektov po poslednom spine vo fronte (pre správne párovanie ďalších spinov). */
  fxCursor?: SeatVersusFx;
}

/** One finished spin, stored until it becomes a turn. Damage is applied only then. */
export interface HpQueuedStep extends CombatStep {
  meters: SlotMeters;
  damage: number;
}
export interface HpQueuedSpin {
  steps: HpQueuedStep[];
}

export interface Duel {
  kind: DuelKind;
  mode: DuelMode;
  need: number;
  have: number;
  /** Hot-seat: the seat on the phone now. */
  turn: number;
  /** Online: my seat (0 = host). */
  you: number;
  /** 2..4 seats, seat 0 = host / HRÁČ 1. */
  seats: DuelSeat[];
  phase: DuelPhase;
  bet: number;
  room?: string;
  /** Online match number in this room (odveta bumps it). */
  round?: number;
  /** My last spin, hidden until the opponent reaches the same k. */
  held: number;
  /** Last seat that forfeited (2 seats: the forfeit that ended the duel). */
  forfeit: number | null;
  /** Opponent is inside PARKNET on the current spin (2 seats). */
  peerNet?: boolean;
  /** Per seat "busy" heartbeat flag (3-4 seats). */
  nets?: boolean[];
  /** The game (not a player) ended the duel early, e.g. the room vanished: each seat keeps its own stack. */
  aborted?: boolean;
  /** HP battle: seat whose spin is the next turn to resolve (alternating order, seat 0 first). */
  hpNext?: number;
  /** HP battle: the KO'd seat still owes its matching turn; later queued spins will not be resolved. */
  hpMatch?: number | null;
  /** Online HP: the local end waits for the room's authoritative result. */
  hpPending?: boolean;
}

export interface DuelLink {
  room: string;
  role: "host" | "guest";
  /** Seat in the room (0 = host). Known for a guest once the join claimed a slot. */
  seat?: number;
  /** Room size (2 when missing: rooms of older builds). */
  players?: number;
  name: string;
  mode: DuelMode;
  bet: number;
  need: number;
  ante: boolean;
  /** Online match number. Odveta keeps the room and bumps this. */
  round?: number;
  /** Paired by HĽADAŤ: the room code stays hidden and the guest retries until the host creates the room. */
  matched?: boolean;
}

const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeRoomCode(): string {
  let out = "";
  for (let i = 0; i < 4; i++) out += CODE[Math.floor(Math.random() * CODE.length)]!;
  return out;
}

export function rtcRoom(code: string): string {
  return `duel${code.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8)}`.slice(0, 64);
}

function seat(name: string): DuelSeat {
  return { name: name.trim().slice(0, 16) || "HRÁČ", score: 0, have: 0 };
}

const copySeats = (d: Duel): DuelSeat[] =>
  d.seats.map((s) => ({
    ...s,
    ...(s.meters ? { meters: cloneSlotMeters(s.meters) } : {}),
    ...(s.fx ? { fx: cloneSeatFx(s.fx) } : {}),
    ...(s.fxCursor ? { fxCursor: cloneSeatFx(s.fxCursor) } : {}),
  }));

export function startDuel(opts: {
  mode: DuelMode;
  a?: string;
  b?: string;
  /** All seat names (3-4 player VERSUS); overrides a/b. */
  names?: string[];
  bet: number;
  kind?: DuelKind;
  you?: number;
  room?: string;
  need?: number;
  round?: number;
  /** HP battle mode: starting max HP per seat (defaults to 9 pieces = 2400). */
  seatHp?: readonly number[];
  /** HP battle mode: celková sila zostavy na sedadlo (predvolene 9 000). */
  seatPower?: readonly number[];
}): Duel {
  const need = opts.need && opts.need > 0 ? Math.round(opts.need) : opts.mode === "live" ? 1 : 10;
  const list = opts.names && opts.names.length >= 2 ? opts.names.slice(0, MAX_SEATS) : [opts.a ?? "", opts.b ?? ""];
  const bet = Math.max(0.01, opts.bet);
  const defaultHp = hpFromPieces(9);
  const seats = list.map((n, i) => {
    const base = seat(n || `HRÁČ ${i + 1}`);
    if (opts.mode !== "hp") return base;
    const rawHp = opts.seatHp?.[i] ?? opts.seatHp?.[0] ?? defaultHp;
    const maxHp = Math.max(1, Math.round(rawHp * 100) / 100);
    const rawPw = opts.seatPower?.[i] ?? opts.seatPower?.[0] ?? 9000;
    const deckPower = Math.max(1, Math.round(rawPw));
    return { ...base, hp: maxHp, maxHp, deckPower, meters: emptySlotMeters(), fx: emptySeatFx() };
  });
  return {
    kind: opts.kind ?? "hotseat",
    mode: opts.mode,
    need,
    have: 0,
    turn: 0,
    you: opts.you ?? 0,
    seats,
    phase: "play",
    bet,
    room: opts.room,
    round: opts.round,
    held: 0,
    forfeit: null,
    peerNet: false,
    ...(opts.mode === "hp" ? { hpNext: 0, hpMatch: null } : {}),
  };
}

function actor(d: Duel, seatN?: number): number {
  if (seatN !== undefined) return seatN;
  return d.kind === "online" ? d.you : d.turn;
}

/** Seats still able to win. */
export function liveSeats(d: Duel): number[] {
  return d.seats.map((_, i) => i).filter((i) => !d.seats[i]!.out);
}

/** Every seat has played its spins (an out seat counts as finished), or only one seat is left standing. */

function seatDead(s: DuelSeat): boolean {
  return Boolean(s.out) || (s.hp ?? 0) <= 0;
}

/** HP battle end condition: one machine reached 0 HP (or both on the same spin -> tie). */
export function hpBattleDone(d: Pick<Duel, "mode" | "kind" | "seats">): boolean {
  if (d.mode !== "hp") return false;
  const n = d.seats.length;
  if (n <= 2) {
    const s0 = d.seats[0];
    const s1 = d.seats[1];
    if (!s0 || !s1) return true;
    const d0 = seatDead(s0);
    const d1 = seatDead(s1);
    if (!d0 && !d1) return false;
    if (d0 && d1) return true;
    if (d.kind === "hotseat") return true;
    // Online simultaneous play: if one seat hit 0 HP on spin k, let the other seat finish spin k
    // so a same-spin double KO is fairly resolved as a tie.
    if (d0 && !s0.out && s0.have < s1.have) return false;
    if (d1 && !s1.out && s1.have < s0.have) return false;
    return true;
  }
  const standing = d.seats.filter((s) => !seatDead(s));
  return standing.length <= 1;
}

/**
 * Apply one stopped board's meter update and damage inside a live HP battle spin.
 * Does not increment the spin count yet — call finishHpSpin when the paid spin ends.
 */
export function applyHpBoardStep(d: Duel, meters: readonly number[], damage: number, seatN?: number, fx?: CombatStep): Duel {
  if (d.mode !== "hp" || d.phase !== "play") return d;
  const who = actor(d, seatN);
  const seats = copySeats(d);
  const cur = seats[who];
  if (!cur) return d;
  const { healPct, fxId, toluen, towed } = combatFields(fx);
  const ownFx = cloneSeatFx(cur.fx);
  // Posledný dych zo 4KA bonusu platí od nasledujúceho spinu, rovnako pri živom aj uloženom ťahu.
  const bonusLastBreath = (ownFx.lastBreathLeft ?? 0) > 0;

  // 4KA bonus náhodný efekt sa aktivuje hneď na doske, kde padol.
  const trig = codeToEffect(fxId);
  if (trig === "double_dmg") ownFx.doubleDmg = VERSUS_FX_SPINS;
  else if (trig === "extra_pack") ownFx.extraPacks = Math.min(VERSUS_EXTRA_PACK_CAP, ownFx.extraPacks + 1);
  else if (trig === "poison") {
    if (ownFx.poisonLeft <= 0) ownFx.poisonCans = 0;
    ownFx.poisonLeft = VERSUS_FX_SPINS;
  } else if (trig === "reflect") ownFx.reflectLeft = VERSUS_FX_SPINS;
  else if (trig === "last_breath") ownFx.lastBreathLeft = VERSUS_FX_SPINS;

  if (toluen && toluen > 0 && ownFx.poisonLeft > 0) {
    ownFx.poisonCans += toluen;
  }

  const baseDmg = Math.max(0, +(damage || 0).toFixed(2));
  // Nekumuluje sa s prirodzeným Posledným dychom pod 25 % HP.
  const rawDmg = bonusLastBreath && fx?.lastBreath !== 1 && (cur.hp ?? 0) > 0
    ? +(baseDmg * (1 + LAST_BREATH_BONUS)).toFixed(2)
    : baseDmg;
  const effDmg = ownFx.doubleDmg > 0 ? +(rawDmg * 2).toFixed(2) : rawDmg;

  seats[who] = {
    ...cur,
    meters: cloneSlotMeters(meters),
    fx: ownFx,
  };

  // Liečenie: najviac po max HP, vyradený automat (0 HP) už neožije.
  if (healPct && (cur.hp ?? 0) > 0) {
    const max = cur.maxHp ?? 0;
    seats[who] = { ...seats[who]!, hp: Math.min(max, +((cur.hp ?? 0) + healHp(max, healPct)).toFixed(2)) };
  }

  // PIKER PARKER pasív: odtiahne súperovi 1 kus z najplnšieho metra.
  if (towed && towed > 0) {
    for (let i = 0; i < seats.length; i++) {
      if (i === who || seats[i]!.out) continue;
      const om = cloneSlotMeters(seats[i]!.meters);
      let bestIdx = -1;
      let bestVal = 0;
      for (let k = 0; k < om.length; k++) {
        if (om[k]! > bestVal) { bestVal = om[k]!; bestIdx = k; }
      }
      if (bestIdx >= 0) {
        om[bestIdx] = Math.max(0, om[bestIdx]! - towed);
        seats[i] = { ...seats[i]!, meters: om };
      }
    }
  }

  if (effDmg > 0) {
    let dealtTotal = 0;
    let bouncedTotal = 0;
    for (let i = 0; i < seats.length; i++) {
      if (i === who || seats[i]!.out) continue;
      const opp = seats[i]!;
      const oppFx = cloneSeatFx(opp.fx);
      if (oppFx.reflectLeft > 0) {
        // „VIEŠ KTO SOM?“: súper berie polovicu damage a druhú polovicu vracia útočníkovi.
        const taken = +(effDmg * (1 - REFLECT_SHARE)).toFixed(2);
        const reflected = +(effDmg - taken).toFixed(2);
        const oppHp = Math.max(0, +((opp.hp ?? 0) - taken).toFixed(2));
        seats[i] = { ...opp, hp: oppHp, score: +(opp.score + reflected).toFixed(2) };
        dealtTotal = +(dealtTotal + taken).toFixed(2);
        bouncedTotal = +(bouncedTotal + reflected).toFixed(2);
      } else {
        const oppHp = Math.max(0, +((opp.hp ?? 0) - effDmg).toFixed(2));
        seats[i] = { ...opp, hp: oppHp };
        dealtTotal = +(dealtTotal + effDmg).toFixed(2);
      }
    }
    const meNow = seats[who]!;
    const meHp = bouncedTotal > 0 ? Math.max(0, +((meNow.hp ?? 0) - bouncedTotal).toFixed(2)) : meNow.hp;
    seats[who] = { ...meNow, hp: meHp, score: +(meNow.score + dealtTotal).toFixed(2) };
  }
  return { ...d, seats };
}

/** Koniec vyhodnoteného ťahu sedadla: tik jedu (Toluén Poison) a odpočet 15-spinových efektov. */
function tickSeatVersusFx(d: Duel, seatN: number, triggered: ReadonlySet<VersusEffectId>): Duel {
  const seats = copySeats(d);
  const cur = seats[seatN];
  if (!cur) return d;
  const fx = cloneSeatFx(cur.fx);

  // Poison tick: za každú nazbieranú plechovku Toluén počas 15 spinov.
  if (fx.poisonLeft > 0 && fx.poisonCans > 0) {
    let poisonDealt = 0;
    for (let i = 0; i < seats.length; i++) {
      if (i === seatN || seats[i]!.out) continue;
      const opp = seats[i]!;
      const tick = poisonTickDamage(opp.maxHp ?? 0, fx.poisonCans);
      if (tick > 0) {
        seats[i] = { ...opp, hp: Math.max(0, +((opp.hp ?? 0) - tick).toFixed(2)) };
        poisonDealt = +(poisonDealt + tick).toFixed(2);
      }
    }
    if (poisonDealt > 0) {
      seats[seatN] = { ...seats[seatN]!, score: +(seats[seatN]!.score + poisonDealt).toFixed(2) };
    }
  }

  if (fx.doubleDmg > 0 && !triggered.has("double_dmg")) fx.doubleDmg -= 1;
  if (fx.poisonLeft > 0 && !triggered.has("poison")) {
    fx.poisonLeft -= 1;
    if (fx.poisonLeft <= 0) fx.poisonCans = 0;
  }
  if (fx.reflectLeft > 0 && !triggered.has("reflect")) fx.reflectLeft -= 1;
  countDownLastBreath(fx, triggered);

  seats[seatN] = { ...seats[seatN]!, fx };
  return { ...d, seats };
}

function spinTriggeredEffects(steps: readonly HpQueuedStep[]): Set<VersusEffectId> {
  const out = new Set<VersusEffectId>();
  for (const st of steps) {
    const id = codeToEffect(st.fxId);
    if (id) out.add(id);
  }
  return out;
}

/** Predpokladaný stav efektov pre ďalší spin sedadla (po poslednom spine vo fronte). */
export function hpSpinBaseFx(d: Duel, seatN: number): SeatVersusFx {
  const s = d.seats[seatN];
  if (s?.queue?.length && s.fxCursor) return cloneSeatFx(s.fxCursor);
  return cloneSeatFx(s?.fx);
}

function advanceFxCursor(base: SeatVersusFx, steps: readonly HpQueuedStep[]): SeatVersusFx {
  const fx = cloneSeatFx(base);
  const triggered = new Set<VersusEffectId>();
  for (const st of steps) {
    const trig = codeToEffect(st.fxId);
    if (trig) {
      triggered.add(trig);
      if (trig === "double_dmg") fx.doubleDmg = VERSUS_FX_SPINS;
      else if (trig === "extra_pack") fx.extraPacks = Math.min(VERSUS_EXTRA_PACK_CAP, fx.extraPacks + 1);
      else if (trig === "poison") {
        if (fx.poisonLeft <= 0) fx.poisonCans = 0;
        fx.poisonLeft = VERSUS_FX_SPINS;
      } else if (trig === "reflect") fx.reflectLeft = VERSUS_FX_SPINS;
      else if (trig === "last_breath") fx.lastBreathLeft = VERSUS_FX_SPINS;
    }
    if (st.toluen && st.toluen > 0 && fx.poisonLeft > 0) fx.poisonCans += st.toluen;
  }
  if (fx.doubleDmg > 0 && !triggered.has("double_dmg")) fx.doubleDmg -= 1;
  if (fx.poisonLeft > 0 && !triggered.has("poison")) {
    fx.poisonLeft -= 1;
    if (fx.poisonLeft <= 0) fx.poisonCans = 0;
  }
  if (fx.reflectLeft > 0 && !triggered.has("reflect")) fx.reflectLeft -= 1;
  countDownLastBreath(fx, triggered);
  return fx;
}

function countDownLastBreath(fx: SeatVersusFx, triggered: ReadonlySet<VersusEffectId>): void {
  if ((fx.lastBreathLeft ?? 0) > 0 && !triggered.has("last_breath")) {
    const left = fx.lastBreathLeft! - 1;
    if (left > 0) fx.lastBreathLeft = left;
    else delete fx.lastBreathLeft;
  }
}

/** Complete the active paid spin in an HP battle, checking KO / tie / hot-seat turn switch. */
export function finishHpSpin(d: Duel, seatN?: number): Duel {
  if (d.mode !== "hp" || d.phase !== "play") return d;
  const who = actor(d, seatN);
  const seats = copySeats(d);
  const cur = seats[who];
  if (!cur) return d;
  seats[who] = { ...cur, have: cur.have + 1 };
  const done = hpBattleDone({ mode: d.mode, kind: d.kind, seats });
  if (done) {
    return { ...d, seats, have: seats[d.kind === "online" ? d.you : who]!.have, held: 0, phase: "done" };
  }
  if (d.kind === "online") {
    return { ...d, seats, have: seats[d.you]!.have, held: 0, phase: "play" };
  }
  // Hot-seat HP battle: alternate to the next standing seat smoothly without blocking swap modal.
  let nextTurn = who;
  for (let offset = 1; offset <= seats.length; offset++) {
    const idx = (who + offset) % seats.length;
    if (!seatDead(seats[idx]!)) {
      nextTurn = idx;
      break;
    }
  }
  return { ...d, seats, turn: nextTurn, have: seats[nextTurn]!.have, phase: "play" };
}

/** Convenience: apply damage + meters and finish the spin in one step. */
export function tickHpDuel(d: Duel, damage: number, meters?: readonly number[], seatN?: number): Duel {
  if (d.mode !== "hp" || d.phase !== "play") return d;
  const who = actor(d, seatN);
  const m = meters ?? d.seats[who]?.meters ?? emptySlotMeters();
  return finishHpSpin(applyHpBoardStep(d, m, damage, seatN), seatN);
}

/** Meters this seat's next spin starts from: after its last queued spin, else its resolved meters. */
export function hpSpinBaseMeters(d: Duel, seatN: number): SlotMeters {
  const s = d.seats[seatN];
  if (s?.queue?.length && s.meterCursor) return cloneSlotMeters(s.meterCursor);
  return cloneSlotMeters(s?.meters ?? emptySlotMeters());
}

/** True when this seat's next finished spin is the next turn and can be applied as it is played. */
export function hpSpinResolvesNow(d: Duel, seatN: number): boolean {
  if (d.mode !== "hp" || d.phase !== "play") return false;
  const next = d.hpNext ?? 0;
  if (next !== seatN) return false;
  return (d.seats[seatN]?.queue?.length ?? 0) === 0;
}

function hpNextStanding(d: Duel, from: number): number {
  const n = d.seats.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (from + offset) % n;
    if (!d.seats[idx]!.out) return idx;
  }
  return from;
}

function hpEnd(d: Duel): Duel {
  const seats = copySeats(d).map((s) => ({ ...s, queue: [] }));
  return { ...d, seats, phase: "done", held: 0, hpMatch: null };
}

/**
 * Resolve queued spins in alternating order (seat 0, seat 1, seat 0, ...).
 * A spin's meters and damage apply only when it becomes a turn.
 * When a turn drops a machine to 0 HP, the KO'd seat may still resolve its one matching turn
 * (same-turn tie). Any further queued spins are dropped and do not extend the battle.
 */
export function resolveHpQueue(d: Duel): Duel {
  if (d.mode !== "hp" || d.phase !== "play") return d;
  let cur: Duel = { ...d, seats: copySeats(d), hpNext: d.hpNext ?? 0, hpMatch: d.hpMatch ?? null };
  for (let guard = 0; guard < 500; guard++) {
    if (cur.phase !== "play") return cur;
    const standing = cur.seats.filter((s) => !s.out);
    if (cur.seats.length > 2 && standing.length <= 1) return hpEnd(cur);
    if (cur.seats.some((s) => s.out) && cur.seats.length <= 2) return hpEnd(cur);

    const dead = cur.seats.map((s, i) => (!s.out && (s.hp ?? 0) <= 0 ? i : -1)).filter((i) => i >= 0);
    if (dead.length === cur.seats.filter((s) => !s.out).length && dead.length > 0) return hpEnd(cur);

    if (dead.length > 0 && cur.seats.length <= 2) {
      const deadSeat = dead[0]!;
      const alive = deadSeat === 0 ? 1 : 0;
      const owes = (cur.seats[deadSeat]!.have ?? 0) < (cur.seats[alive]!.have ?? 0);
      if (!owes) return hpEnd(cur);
      // The KO'd seat still gets its matching turn, if that spin is already queued.
      if ((cur.hpNext ?? 0) !== deadSeat) cur = { ...cur, hpNext: deadSeat };
      const q = cur.seats[deadSeat]!.queue ?? [];
      if (!q.length) return { ...cur, hpMatch: deadSeat };
      cur = applyQueuedTurn(cur, deadSeat);
      return hpEnd(cur);
    }

    if (dead.length > 0 && cur.seats.length > 2) {
      const standingAlive = cur.seats.filter((s) => !seatDead(s));
      if (standingAlive.length <= 1) return hpEnd(cur);
    }

    const next = cur.hpNext ?? 0;
    const q = cur.seats[next]?.queue ?? [];
    if (!q.length) return { ...cur, hpMatch: null };
    cur = applyQueuedTurn(cur, next);
  }
  return cur;
}

function applyQueuedTurn(d: Duel, seatN: number): Duel {
  const seats = copySeats(d);
  const seat = seats[seatN]!;
  const q = [...(seat.queue ?? [])];
  const spin = q.shift();
  seats[seatN] = { ...seat, queue: q };
  let cur: Duel = { ...d, seats };
  if (spin) {
    for (const step of spin.steps) {
      cur = applyHpBoardStep(cur, step.meters, step.damage, seatN, step);
    }
    cur = tickSeatVersusFx(cur, seatN, spinTriggeredEffects(spin.steps));
  }
  const after = copySeats(cur);
  after[seatN] = { ...after[seatN]!, have: after[seatN]!.have + 1 };
  if (!(after[seatN]!.queue?.length)) {
    after[seatN] = { ...after[seatN]!, meterCursor: cloneSlotMeters(after[seatN]!.meters), fxCursor: cloneSeatFx(after[seatN]!.fx) };
  }
  const next = hpNextStanding({ ...cur, seats: after }, seatN);
  return { ...cur, seats: after, hpNext: next, have: after[seatN]!.have };
}

/**
 * A finished spin of `seatN`. If it is the next turn and nothing of this seat is waiting,
 * pass `alreadyApplied` when its boards were applied live during the spin.
 * Otherwise the spin waits in that seat's queue until the alternating order reaches it.
 */
export function commitHpSpin(d: Duel, seatN: number, spin: HpQueuedSpin, alreadyApplied = false): Duel {
  if (d.mode !== "hp" || d.phase !== "play") return d;
  if (alreadyApplied) {
    const ticked = tickSeatVersusFx(d, seatN, spinTriggeredEffects(spin.steps));
    const seats = copySeats(ticked);
    const seat = seats[seatN];
    if (!seat) return d;
    seats[seatN] = { ...seat, have: seat.have + 1, meterCursor: cloneSlotMeters(seat.meters), fxCursor: cloneSeatFx(seat.fx) };
    const next = hpNextStanding({ ...ticked, seats }, seatN);
    return resolveHpQueue({ ...ticked, seats, hpNext: next, have: seats[d.kind === "online" ? d.you : seatN]!.have });
  }
  const seats = copySeats(d);
  const seat = seats[seatN];
  if (!seat) return d;
  // Strop fronty: najviac MAX_VS_QUEUE (15) čakajúcich spinov.
  if ((seat.queue?.length ?? 0) >= MAX_VS_QUEUE) return d;
  const cleanSteps = spin.steps.map((st) => ({ meters: cloneSlotMeters(st.meters), damage: st.damage, ...combatFields(st) }));
  const last = cleanSteps.length ? cleanSteps[cleanSteps.length - 1]!.meters : hpSpinBaseMeters(d, seatN);
  const nextFxCursor = advanceFxCursor(hpSpinBaseFx(d, seatN), cleanSteps);
  seats[seatN] = {
    ...seat,
    queue: [...(seat.queue ?? []), { steps: cleanSteps }],
    meterCursor: cloneSlotMeters(last),
    fxCursor: nextFxCursor,
  };
  return resolveHpQueue({ ...d, seats });
}

export function hpQueuedCount(d: Duel, seatN: number): number {
  return d.seats[seatN]?.queue?.length ?? 0;
}

export function hpQueueFull(d: Duel | null | undefined, seatN?: number): boolean {
  if (!d || d.mode !== "hp" || d.phase !== "play") return false;
  const who = seatN ?? (d.kind === "online" ? d.you : 0);
  return hpQueuedCount(d, who) >= MAX_VS_QUEUE;
}

/**
 * Resolve a simultaneous spin for all seats in a 2-player HP battle (e.g. both players finish spin k).
 * If both machines reach 0 HP on the same spin, the battle ends in a tie.
 */
export function resolveSimultaneousHpSpin(
  d: Duel,
  damages: readonly number[],
  metersList?: readonly (readonly number[])[],
): Duel {
  if (d.mode !== "hp" || d.phase !== "play") return d;
  const seats = copySeats(d);
  const n = seats.length;
  for (let i = 0; i < n; i++) {
    const s = seats[i]!;
    if (s.out) continue;
    const dmg = Math.max(0, +(damages[i] ?? 0).toFixed(2));
    s.have += 1;
    s.score = +(s.score + dmg).toFixed(2);
    if (metersList?.[i]) s.meters = cloneSlotMeters(metersList[i]);
  }
  for (let i = 0; i < n; i++) {
    const dmg = Math.max(0, +(damages[i] ?? 0).toFixed(2));
    if (dmg <= 0 || seats[i]!.out) continue;
    for (let j = 0; j < n; j++) {
      if (j === i || seats[j]!.out) continue;
      seats[j]!.hp = Math.max(0, +((seats[j]!.hp ?? 0) - dmg).toFixed(2));
    }
  }
  const done = hpBattleDone({ mode: d.mode, kind: d.kind, seats });
  return {
    ...d,
    seats,
    have: seats[d.kind === "online" ? d.you : d.turn]!.have,
    held: 0,
    phase: done ? "done" : "play",
  };
}

export function allFinished(d: Pick<Duel, "seats" | "need">): boolean {
  const standing = d.seats.filter((s) => !s.out);
  if (d.seats.length > 2 && standing.length <= 1) return true;
  return d.seats.every((s) => s.out || s.have >= d.need);
}

/** Hot-seat: the next seat (after `from`) that still has to play, or null. */
export function nextSeat(d: Duel, from = d.turn): number | null {
  for (let i = from + 1; i < d.seats.length; i++) {
    const s = d.seats[i]!;
    if (!s.out && s.have < d.need) return i;
  }
  return null;
}

export function tickDuel(d: Duel, cash: number, seatN?: number): Duel {
  if (d.phase !== "play") return d;
  const who = actor(d, seatN);
  const seats = copySeats(d);
  seats[who] = {
    ...seats[who]!,
    score: +(seats[who]!.score + Math.max(0, cash)).toFixed(2),
    have: seats[who]!.have + 1,
  };
  if (d.kind === "online") {
    const done = allFinished({ seats, need: d.need });
    return {
      ...d,
      seats,
      have: seats[d.you]!.have,
      held: 0,
      phase: done ? "done" : "play",
    };
  }
  const have = seats[who]!.have;
  if (have < d.need) return { ...d, seats, have };
  const next = { ...d, seats, have };
  return nextSeat(next, who) == null ? { ...next, phase: "done" } : { ...next, phase: "swap" };
}

/** A peer seat's progress from the room (2 seats: `seatN` defaults to the other seat). */
export function applyPeerTick(d: Duel, have: number, score: number, seatN?: number): Duel {
  if (d.kind !== "online") return d;
  // HP battles sync turns, meters, score and HP exclusively via versus-hp-sync (commitHpSpin).
  // Legacy room polling must not overwrite seat.have or seat.score mid-battle.
  if (d.mode === "hp") return d;
  const other = seatN ?? (d.you === 0 ? 1 : 0);
  if (other === d.you || !d.seats[other]) return d;
  const seats = copySeats(d);
  seats[other] = { ...seats[other]!, have: Math.max(seats[other]!.have, have), score };
  const done = allFinished({ seats, need: d.need });
  return {
    ...d,
    seats,
    held: 0,
    phase: d.phase === "play" && done ? "done" : d.phase,
  };
}

export function confirmSwap(d: Duel): Duel {
  if (d.phase !== "swap") return d;
  const next = nextSeat(d);
  if (next == null) return { ...d, phase: "done" };
  return { ...d, turn: next, have: d.seats[next]!.have, phase: "play" };
}

/** Seats with the top score among those still standing (2+ = a tie at the top). Empty before the end. */
export function duelLeaders(d: Duel): number[] {
  if (d.phase !== "done") return [];
  const live = liveSeats(d);
  if (live.length === 0) return [];
  if (d.mode === "hp") {
    const survivors = live.filter((i) => (d.seats[i]!.hp ?? 0) > 0);
    if (survivors.length === 1) return survivors;
    // Both reached 0 HP on the same spin -> tie among all non-forfeited seats.
    if (survivors.length === 0) return live;
    const topHp = Math.max(...survivors.map((i) => d.seats[i]!.hp ?? 0));
    return survivors.filter((i) => (d.seats[i]!.hp ?? 0) === topHp);
  }
  const top = Math.max(...live.map((i) => d.seats[i]!.score));
  return live.filter((i) => d.seats[i]!.score === top);
}

/** The single winner, or null (tie at the top / not finished / aborted). */
export function duelWinner(d: Duel): number | null {
  if (d.aborted) return null;
  const l = duelLeaders(d);
  return l.length === 1 ? l[0]! : null;
}

export function duelPot(d: Duel): number {
  return +d.seats.reduce((a, s) => a + s.score, 0).toFixed(2);
}

/** Result-bar numbers: the sum of every stack, and how far the winner is ahead of the next standing seat. */
export function duelMargin(d: Duel): { leader: number | null; by: number; total: number } {
  const total = duelPot(d);
  if (d.aborted || d.phase !== "done") return { leader: null, by: 0, total };
  const leaders = duelLeaders(d);
  if (leaders.length !== 1) return { leader: null, by: 0, total };
  const w = leaders[0]!;
  const others = liveSeats(d).filter((i) => i !== w);
  const next = others.length ? Math.max(...others.map((i) => d.seats[i]!.score)) : 0;
  return { leader: w, by: +Math.max(0, d.seats[w]!.score - next).toFixed(2), total };
}

/**
 * VERSUS spins are free and only deal damage. HP battles store damage in the seat score,
 * so the old credit bank turned that damage into KREDIT at the end. No VERSUS mode pays KREDIT:
 * rewards are packs and contraband. Entry refunds are handled separately by the deposit.
 */
export function duelCreditDelta(_d: Duel, _seatN: number): number {
  return 0;
}

/**
 * A seat forfeits. 2 seats: the duel ends, the other seat takes the bank. 3-4 seats: that seat is out
 * (its stack stays in the bank) and the rest play on; the duel ends when one seat is left standing.
 * Online, my own forfeit ends the duel for me (I am out, nothing to collect).
 */
export function forfeitDuel(d: Duel, seatN: number): Duel {
  const n = d.seats.length;
  if (n <= 2) {
    const seats = d.seats.map((s, i) => ({ ...s, have: Math.max(s.have, d.need), ...(i === seatN ? { out: true } : {}) }));
    return { ...d, seats, have: d.need, phase: "done", held: 0, forfeit: seatN, peerNet: false };
  }
  const seats = copySeats(d);
  if (!seats[seatN]) return d;
  seats[seatN] = { ...seats[seatN]!, out: true, have: Math.max(seats[seatN]!.have, d.need) };
  const base: Duel = { ...d, seats, held: 0, forfeit: seatN };
  if (allFinished(base) || (d.kind === "online" && seatN === d.you)) {
    return {
      ...base,
      seats: allFinished(base) ? seats.map((s) => ({ ...s, have: Math.max(s.have, d.need) })) : seats,
      have: d.need,
      phase: "done",
      peerNet: false,
    };
  }
  if (d.kind === "hotseat" && seatN === d.turn && d.phase === "play") {
    const next = nextSeat(base, seatN);
    return next == null ? { ...base, phase: "done" } : { ...base, phase: "swap" };
  }
  return base;
}

export function canDuelSpin(d: Duel): boolean {
  if (d.phase !== "play") return false;
  if (d.mode === "hp") {
    if (d.hpPending) return false;
    if (d.kind !== "online") {
      // Hot-seat preview: the local player is seat 0 and may spin without waiting for the opponent.
      const cur = d.seats[0];
      if (!cur || cur.out) return false;
      if ((cur.hp ?? 0) > 0) return true;
      return d.hpMatch === 0;
    }
    const me = d.seats[d.you];
    if (!me || me.out) return false;
    if ((me.hp ?? 0) <= 0) return d.hpMatch === d.you;
    // Spins are free to continue even when earlier spins are queued for the opponent.
    return true;
  }
  if (d.kind !== "online") return !d.seats[d.turn]?.out;
  const me = d.seats[d.you];
  return Boolean(me && !me.out && me.have < d.need);
}

/** Your spins, your score, the best other score. Waiting only after you finish and another seat still plays. */
export function duelView(d: Duel): { k: number; mine: number; peer: number; waiting: boolean } {
  const me = d.kind === "online" ? d.you : d.turn;
  const k = d.seats[me]?.have ?? 0;
  const mine = d.seats[me]?.score ?? 0;
  const others = d.seats.filter((_, i) => i !== me);
  const peerScore = others.length ? Math.max(...others.map((s) => s.score)) : 0;
  const waiting =
    d.mode === "hp"
      ? d.kind === "online" && d.phase === "play" && !canDuelSpin(d)
      : d.kind === "online" &&
        d.phase === "play" &&
        (d.seats[d.you]?.have ?? 0) >= d.need &&
        others.some((s) => !s.out && s.have < d.need);
  return { k, mine, peer: peerScore, waiting };
}

export function duelLeft(d: Duel): number {
  if (d.mode === "hp") return Number.POSITIVE_INFINITY;
  const who = d.kind === "online" ? d.you : d.turn;
  return Math.max(0, d.need - (d.seats[who]?.have ?? 0));
}

export function duelMineDone(d: Duel): boolean {
  return (d.seats[d.you]?.have ?? 0) >= d.need;
}

/** Server view of a room, enough to reconcile a local duel (subset of DuelSnap). */
export interface DuelRoomView {
  /** 2-seat rooms: the seat the row marks out (host_out / guest_out). */
  forfeit: number | null;
  hostHave: number;
  hostScore: number;
  guestHave: number;
  guestScore: number;
  /** 3-4 seat rooms: every seat (out = forfeited). */
  seats?: { have: number; score: number; out?: boolean }[];
}

/**
 * Bring a local online duel in line with the room row. A forfeit recorded on the server wins over
 * a local finish (the row is the single place all clients write to), otherwise the peer seats are
 * refreshed from the row. Hot-seat duels are returned unchanged.
 */
export function reconcileDuel(d: Duel, room: DuelRoomView): Duel {
  if (d.kind !== "online") return d;
  if (d.seats.length > 2 && room.seats && room.seats.length >= d.seats.length) {
    let next: Duel = { ...d, seats: copySeats(d) };
    room.seats.slice(0, d.seats.length).forEach((r, i) => {
      if (i === d.you) return;
      next.seats[i] = { ...next.seats[i]!, have: Math.max(next.seats[i]!.have, r.have), score: r.score };
    });
    const mine = room.seats[d.you];
    if (mine?.out && !next.seats[d.you]!.out) next.seats[d.you] = { ...next.seats[d.you]!, score: mine.score };
    for (let i = 0; i < room.seats.length && i < d.seats.length; i++) {
      if (room.seats[i]!.out && !next.seats[i]!.out) next = forfeitDuel({ ...next, phase: next.phase === "done" ? "play" : next.phase }, i);
    }
    if (next.phase === "done" && next.seats[d.you]!.out) return next;
    const done = next.mode === "hp" ? hpBattleDone({ mode: next.mode, kind: next.kind, seats: next.seats }) : allFinished(next);
    return { ...next, phase: done ? "done" : next.phase === "done" ? "play" : next.phase, held: 0 };
  }
  const peer = d.you === 0 ? 1 : 0;
  const peerHave = peer === 0 ? room.hostHave : room.guestHave;
  const peerScore = peer === 0 ? room.hostScore : room.guestScore;
  const seats = copySeats(d);
  seats[peer] = { ...seats[peer]!, have: Math.max(seats[peer]!.have, peerHave), score: peerScore };
  if (d.mode === "hp") {
    const myMax = seats[d.you]!.maxHp ?? 1;
    seats[d.you] = { ...seats[d.you]!, hp: Math.max(0, +(myMax - Math.max(0, peerScore)).toFixed(2)) };
    const peerMax = seats[peer]!.maxHp ?? 1;
    seats[peer] = { ...seats[peer]!, hp: Math.max(0, +(peerMax - Math.max(0, seats[d.you]!.score)).toFixed(2)) };
  }
  const synced: Duel = { ...d, seats };
  if (room.forfeit != null) return forfeitDuel({ ...synced, phase: "play", forfeit: null, seats: seats.map((s) => ({ ...s, out: false })) }, room.forfeit);
  if (d.forfeit != null) return synced;
  const done = d.mode === "hp" ? hpBattleDone({ mode: d.mode, kind: d.kind, seats }) : seats[0]!.have >= d.need && seats[1]!.have >= d.need;
  return { ...synced, phase: done ? "done" : d.phase === "done" ? "play" : d.phase, held: 0 };
}

/** One id per duel and seat, so a duel is credited at most once per player. */
export function duelSettleKey(d: Duel, startedAt: number): string {
  return `${d.kind}:${d.room ?? "local"}:${d.you}:${startedAt}`;
}

/** Result of a finished duel from the `you` seat (hot-seat: seat 0 = HRÁČ 1). */
export function duelOutcome(d: Duel): {
  result: "win" | "loss" | "draw";
  forfeit: "me" | "peer" | null;
  pot: number;
  credit: number;
} {
  const pot = duelPot(d);
  const meOut = Boolean(d.seats[d.you]?.out);
  const forfeit = d.forfeit == null ? null : meOut ? "me" : "peer";
  const leaders = d.aborted ? [] : duelLeaders(d);
  const result = d.aborted ? "draw" : leaders.length === 1 ? (leaders[0] === d.you ? "win" : "loss") : leaders.includes(d.you) ? "draw" : leaders.length === 0 ? "draw" : "loss";
  // Online aj pri jednom stole: koniec súboja nepripíše žiadny KREDIT.
  const credit = duelCreditDelta(d, d.you);
  return { result, forfeit, pot, credit };
}

/** The idle timer: blanks 1..limit-1 score a 0 spin, the limit-th blank forfeits. */
export function blankStep(blanks: number, limit = 3): { blanks: number; forfeit: boolean } {
  const next = Math.max(0, blanks) + 1;
  return { blanks: next, forfeit: next >= limit };
}

/** Peer liveness: the 90 s no-progress clock only runs while the peer is idle (not busy in a round/banner). */
export function peerFrozen(opts: {
  now: number;
  idleSince: number;
  peerBusy: boolean;
  mine: number;
  theirs: number;
  need: number;
  limitMs?: number;
}): boolean {
  if (opts.peerBusy) return false;
  if (opts.theirs >= opts.need) return false;
  if (!(opts.mine > opts.theirs)) return false;
  if (!(opts.idleSince > 0)) return false;
  return opts.now - opts.idleSince > (opts.limitMs ?? 90_000);
}

/** How long a win banner stays inside a duel round. Never "wait for a tap": a duel round must not stall. */
export function duelBannerMs(kind: string | null | undefined): number {
  if (kind === "massive" || kind === "max") return VERSUS_T.bannerBig;
  if (kind === "fsTotal") return VERSUS_T.bannerFs;
  return VERSUS_T.banner;
}

/**
 * The new-build reload must wait for a duel: the duel is not saved, so a reload mid-duel loses the held-back
 * wins and ends in a forfeit. It is held while a duel round runs, while the lobby is open, and until a started
 * duel is finished and paid out on this device.
 */
export function duelHoldsReload(s: { duel: Duel | null; lobby: boolean; paid: boolean; roundRunning: boolean }): boolean {
  if (s.roundRunning) return true;
  if (s.lobby) return true;
  if (!s.duel) return false;
  return !(s.duel.phase === "done" && s.paid);
}

/** The game failed (not a player): end the duel, each seat keeps its own stack (like a tie). */
export function abortDuel(d: Duel): Duel {
  if (d.phase === "done") return d;
  return { ...d, phase: "done", held: 0, forfeit: null, peerNet: false, aborted: true };
}

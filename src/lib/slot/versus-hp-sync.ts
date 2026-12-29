/**
 * Online HP battle sync over Supabase Realtime broadcast.
 * No new table: each phone broadcasts its finished spins and its machine max HP,
 * and repeats the full log so a missed message is recovered while the sender is online.
 */
import type { HpQueuedSpin, HpQueuedStep } from "./duel.ts";
import type { SlotMeters } from "./duel-hp.ts";
import { combatFields, type CombatStep } from "./versus-combat.ts";

const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

type SpinMsg = {
  kind: "spin";
  seat: number;
  n: number;
  steps: ({ meters: number[]; damage: number } & CombatStep)[];
};
type HpMsg = { kind: "hp"; seat: number; maxHp: number; tierBet?: number };
type HelloMsg = { kind: "hello"; seat: number };
type Msg = SpinMsg | HpMsg | HelloMsg;

export interface HpSyncHandlers {
  onSpin: (seat: number, n: number, spin: HpQueuedSpin) => void;
  onMaxHp: (seat: number, maxHp: number, tierBet?: number) => void;
}

export interface HpOrderTracker {
  seen: Set<string>;
  pending: Map<number, Map<number, HpQueuedSpin>>;
  nextExpected: Map<number, number>;
}

export function createHpOrderTracker(): HpOrderTracker {
  return {
    seen: new Set(),
    pending: new Map(),
    nextExpected: new Map(),
  };
}

/**
 * Deliver per-seat spins strictly in order (n = 1, 2, 3, ...), buffering out-of-order
 * arrivals and ignoring duplicates / retransmits of already-delivered sequence numbers.
 */
export function deliverOrderedHpSpin(
  tracker: HpOrderTracker,
  seat: number,
  n: number,
  spin: HpQueuedSpin,
  onSpin: (seat: number, n: number, spin: HpQueuedSpin) => void,
): void {
  const seq = Math.floor(Number(n));
  if (!Number.isFinite(seq) || seq < 1) return;
  const expected = tracker.nextExpected.get(seat) ?? 1;
  if (seq < expected) return;
  const key = seat + ":" + seq;
  if (tracker.seen.has(key)) return;
  let bag = tracker.pending.get(seat);
  if (!bag) {
    bag = new Map();
    tracker.pending.set(seat, bag);
  }
  bag.set(seq, spin);
  let next = expected;
  while (bag.has(next)) {
    const one = bag.get(next)!;
    bag.delete(next);
    tracker.seen.add(seat + ":" + next);
    tracker.nextExpected.set(seat, next + 1);
    onSpin(seat, next, one);
    next += 1;
  }
}

interface Session extends HpOrderTracker {
  room: string;
  round: number;
  seat: number;
  spins: HpQueuedSpin[];
  maxHp: number;
  tierBet?: number;
  ws: WebSocket | null;
  joined: boolean;
  ref: number;
  beat: number | null;
  handlers: HpSyncHandlers;
  closed: boolean;
}

let session: Session | null = null;

function topic(room: string, round: number): string {
  return "realtime:versus-hp-" + room + (round > 1 ? "-r" + round : "");
}

function send(s: Session, event: string, payload: unknown): void {
  if (!s.ws || s.ws.readyState !== WebSocket.OPEN || !s.joined) return;
  s.ref += 1;
  s.ws.send(JSON.stringify({ topic: topic(s.room, s.round), event, payload, ref: String(s.ref), join_ref: "1" }));
}

function broadcast(s: Session, msg: Msg): void {
  send(s, "broadcast", { type: "broadcast", event: "hp", payload: msg });
}

function publishAll(s: Session): void {
  broadcast(s, { kind: "hp", seat: s.seat, maxHp: s.maxHp, tierBet: s.tierBet });
  s.spins.forEach((spin, i) => {
    broadcast(s, {
      kind: "spin",
      seat: s.seat,
      n: i + 1,
      steps: spin.steps.map((st) => ({ meters: [...st.meters], damage: st.damage, ...combatFields(st) })),
    });
  });
}

function handle(s: Session, msg: Msg): void {
  if (!msg || typeof msg !== "object") return;
  if (msg.kind === "hello") {
    if (msg.seat !== s.seat) publishAll(s);
    return;
  }
  if (msg.seat === s.seat) return;
  if (msg.kind === "hp") {
    if (Number.isFinite(msg.maxHp) && msg.maxHp > 0) s.handlers.onMaxHp(msg.seat, msg.maxHp, Number.isFinite(msg.tierBet) && msg.tierBet! > 0 ? msg.tierBet : undefined);
    return;
  }
  if (msg.kind === "spin") {
    const steps: HpQueuedStep[] = (msg.steps ?? []).map((st) => ({
      meters: (Array.isArray(st.meters) ? st.meters.map((n) => Number(n) || 0) : []) as unknown as SlotMeters,
      damage: Math.max(0, Number(st.damage) || 0),
      ...combatFields(st),
    }));
    deliverOrderedHpSpin(s, msg.seat, msg.n, { steps }, (seat, n, spin) => s.handlers.onSpin(seat, n, spin));
  }
}

function connect(s: Session): void {
  if (s.closed) return;
  const ws = new WebSocket(SUPA_URL.replace("https", "wss") + "/realtime/v1/websocket?apikey=" + SUPA_ANON + "&vsn=1.0.0");
  s.ws = ws;
  s.joined = false;
  ws.addEventListener("open", () => {
    if (s.closed) return;
    ws.send(
      JSON.stringify({
        topic: topic(s.room, s.round),
        event: "phx_join",
        payload: { config: { broadcast: { self: false, ack: false }, presence: { key: "" }, private: false } },
        ref: "1",
        join_ref: "1",
      }),
    );
  });
  ws.addEventListener("message", (ev) => {
    if (s.closed) return;
    let m: { event?: string; ref?: string; payload?: { status?: string; payload?: Msg } };
    try {
      m = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (m.event === "phx_reply" && m.ref === "1" && m.payload?.status === "ok" && !s.joined) {
      s.joined = true;
      broadcast(s, { kind: "hello", seat: s.seat });
      publishAll(s);
      return;
    }
    if (m.event === "broadcast") {
      const inner = m.payload?.payload;
      if (inner) handle(s, inner);
    }
  });
  ws.addEventListener("close", () => {
    if (s.closed || s.ws !== ws) return;
    s.joined = false;
    window.setTimeout(() => connect(s), 1500);
  });
}

export function startHpSync(room: string, seat: number, maxHp: number, handlers: HpSyncHandlers, round = 1, tierBet?: number): void {
  if (session && session.room === room && session.round === round && session.seat === seat && !session.closed) {
    session.handlers = handlers;
    session.maxHp = maxHp;
    return;
  }
  stopHpSync();
  const tracker = createHpOrderTracker();
  const s: Session = {
    room,
    round,
    seat,
    spins: [],
    maxHp,
    tierBet,
    ...tracker,
    ws: null,
    joined: false,
    ref: 1,
    beat: null,
    handlers,
    closed: false,
  };
  session = s;
  connect(s);
  s.beat = window.setInterval(() => {
    if (!s.joined) return;
    s.ref += 1;
    s.ws?.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(s.ref) }));
    publishAll(s);
  }, 2000);
}

export function noteLocalHpSpin(room: string, spin: HpQueuedSpin, round = 1): void {
  const s = session;
  if (!s || s.closed || s.room !== room || s.round !== round) return;
  s.spins.push({ steps: spin.steps.map((st) => ({ meters: [...st.meters], damage: st.damage, ...combatFields(st) })) });
  broadcast(s, {
    kind: "spin",
    seat: s.seat,
    n: s.spins.length,
    steps: spin.steps.map((st) => ({ meters: [...st.meters], damage: st.damage, ...combatFields(st) })),
  });
}

export function stopHpSync(): void {
  const s = session;
  if (!s) return;
  s.closed = true;
  if (s.beat != null) window.clearInterval(s.beat);
  try {
    s.ws?.close();
  } catch {
    /* ignore */
  }
  session = null;
}

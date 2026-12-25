/**
 * Online HP battle sync over Supabase Realtime broadcast.
 * No new table: each phone broadcasts its finished spins and its machine max HP,
 * and repeats the full log so a missed message is recovered while the sender is online.
 */
import type { HpQueuedSpin, HpQueuedStep } from "./duel.ts";
import type { SlotMeters } from "./duel-hp.ts";

const SUPA_URL = "https://xgpnmxkquxzbhgktjipa.supabase.co";
const SUPA_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo";

type SpinMsg = {
  kind: "spin";
  seat: number;
  n: number;
  steps: { meters: number[]; damage: number }[];
};
type HpMsg = { kind: "hp"; seat: number; maxHp: number };
type HelloMsg = { kind: "hello"; seat: number };
type Msg = SpinMsg | HpMsg | HelloMsg;

export interface HpSyncHandlers {
  onSpin: (seat: number, n: number, spin: HpQueuedSpin) => void;
  onMaxHp: (seat: number, maxHp: number) => void;
}

interface Session {
  room: string;
  seat: number;
  spins: HpQueuedSpin[];
  maxHp: number;
  seen: Set<string>;
  pending: Map<number, Map<number, HpQueuedSpin>>;
  ws: WebSocket | null;
  joined: boolean;
  ref: number;
  beat: number | null;
  handlers: HpSyncHandlers;
  closed: boolean;
}

let session: Session | null = null;

function topic(room: string): string {
  return "realtime:versus-hp-" + room;
}

function send(s: Session, event: string, payload: unknown): void {
  if (!s.ws || s.ws.readyState !== WebSocket.OPEN || !s.joined) return;
  s.ref += 1;
  s.ws.send(JSON.stringify({ topic: topic(s.room), event, payload, ref: String(s.ref), join_ref: "1" }));
}

function broadcast(s: Session, msg: Msg): void {
  send(s, "broadcast", { type: "broadcast", event: "hp", payload: msg });
}

function publishAll(s: Session): void {
  broadcast(s, { kind: "hp", seat: s.seat, maxHp: s.maxHp });
  s.spins.forEach((spin, i) => {
    broadcast(s, {
      kind: "spin",
      seat: s.seat,
      n: i + 1,
      steps: spin.steps.map((st) => ({ meters: [...st.meters], damage: st.damage })),
    });
  });
}

function deliver(s: Session, seat: number, n: number, spin: HpQueuedSpin): void {
  const key = seat + ":" + n;
  if (s.seen.has(key)) return;
  let bag = s.pending.get(seat);
  if (!bag) {
    bag = new Map();
    s.pending.set(seat, bag);
  }
  bag.set(n, spin);
  let next = 1;
  while (bag.has(next)) {
    const one = bag.get(next)!;
    bag.delete(next);
    s.seen.add(seat + ":" + next);
    s.handlers.onSpin(seat, next, one);
    next += 1;
  }
}

function handle(s: Session, msg: Msg): void {
  if (!msg || typeof msg !== "object") return;
  if (msg.kind === "hello") {
    if (msg.seat !== s.seat) publishAll(s);
    return;
  }
  if (msg.seat === s.seat) return;
  if (msg.kind === "hp") {
    if (Number.isFinite(msg.maxHp) && msg.maxHp > 0) s.handlers.onMaxHp(msg.seat, msg.maxHp);
    return;
  }
  if (msg.kind === "spin") {
    const steps: HpQueuedStep[] = (msg.steps ?? []).map((st) => ({
      meters: (Array.isArray(st.meters) ? st.meters.map((n) => Number(n) || 0) : []) as unknown as SlotMeters,
      damage: Math.max(0, Number(st.damage) || 0),
    }));
    deliver(s, msg.seat, msg.n, { steps });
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
        topic: topic(s.room),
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

export function startHpSync(room: string, seat: number, maxHp: number, handlers: HpSyncHandlers): void {
  if (session && session.room === room && session.seat === seat && !session.closed) {
    session.handlers = handlers;
    session.maxHp = maxHp;
    return;
  }
  stopHpSync();
  const s: Session = {
    room,
    seat,
    spins: [],
    maxHp,
    seen: new Set(),
    pending: new Map(),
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

export function noteLocalHpSpin(room: string, spin: HpQueuedSpin): void {
  const s = session;
  if (!s || s.closed || s.room !== room) return;
  s.spins.push({ steps: spin.steps.map((st) => ({ meters: [...st.meters], damage: st.damage })) });
  broadcast(s, {
    kind: "spin",
    seat: s.seat,
    n: s.spins.length,
    steps: spin.steps.map((st) => ({ meters: [...st.meters], damage: st.damage })),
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

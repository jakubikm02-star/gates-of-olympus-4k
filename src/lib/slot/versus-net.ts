import { VERSUS_T } from "./versus-timing.ts";
/**
 * VERSUS transport for one online HP match (fight + post-match lobby).
 * Fast path: Supabase Realtime broadcast with acks (only missing spins are resent, in one batch).
 * Durable path: versus_hp_sync RPC, so spins and lobby state survive a dead socket or a peer that left.
 * Replaces the old full-log rebroadcast (one message per spin every 2 s).
 */
import { duelRpc } from "./duel-api.ts";
import type { HpQueuedSpin } from "./duel.ts";
import { createHpOrderTracker, deliverOrderedHpSpin, type HpOrderTracker } from "./versus-hp-sync.ts";
import { emptyLive, fromWire, parseLive, toWire, type SeatLive, type WireStep } from "./versus-live.ts";

const WS_URL = "wss://xgpnmxkquxzbhgktjipa.supabase.co/realtime/v1/websocket?apikey=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncG5teGtxdXh6Ymhna3RqaXBhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYzMzI1MDgsImV4cCI6MjEwMTkwODUwOH0.KrNERJS8gxc1663oN73CaZ2ZqXZOQTX-AnoMwCmWQUo&vsn=1.0.0";

export interface NetHandlers {
  onMaxHp: (seat: number, maxHp: number, tierBet?: number) => void;
  onSpin: (seat: number, n: number, spin: HpQueuedSpin) => void;
  /** Peer live state or link health changed. */
  onChange: () => void;
  /** The peer says the match ended: read the room now. */
  onEnded: () => void;
}

type Msg =
  | { k: "beat"; seat: number; maxHp: number; total: number; ack: number; live: SeatLive; ended?: boolean; hi?: boolean }
  | { k: "spins"; seat: number; maxHp: number; tierBet?: number; from: number; spins: WireStep[][] };

interface SyncRow {
  stored: number;
  peer_max_hp: number | null;
  peer_total: number;
  peer_from: number;
  peer_spins: unknown[];
  peer_state: unknown;
  peer_age_ms: number | null;
}

export interface NetView {
  room: string;
  round: number;
  mine: SeatLive;
  peer: SeatLive;
  /** ms since the peer was last heard, null if never. */
  peerAgo: number | null;
  /** This phone has no working link. */
  offline: boolean;
}

const BATCH = 20;

export class VersusNet {
  readonly room: string;
  readonly round: number;
  readonly seat: number;
  maxHp: number;
  h: NetHandlers;
  spins: WireStep[][] = [];
  tracker: HpOrderTracker = createHpOrderTracker();
  mine: SeatLive = { ...emptyLive(), rev: 1 };
  peer: SeatLive = emptyLive();
  peerMax = 0;
  peerSeen = 0;
  acked = 0;
  stored = 0;
  ended = false;
  closed = false;
  durable = true;
  private ws: WebSocket | null = null;
  private joined = false;
  private ref = 1;
  private wsRx = 0;
  private wsAt = 0;
  private restOk = Date.now();
  private syncing = false;
  private again = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private tickN = 0;
  private topic: string;

  constructor(room: string, round: number, seat: number, maxHp: number, h: NetHandlers, tierBet = 0) {
    this.room = room;
    this.round = round;
    this.seat = seat;
    this.maxHp = maxHp;
    this.h = h;
    if (tierBet > 0) this.mine = { ...this.mine, tierBet };
    this.topic = `realtime:versus-live-${room}-r${round}`;
    this.connect();
    void this.sync();
    this.timer = setInterval(() => this.tick(), VERSUS_T.sync);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.wake);
    if (typeof window !== "undefined") window.addEventListener("online", this.wake);
  }

  private wake = () => {
    if (this.closed || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
    if (Date.now() - this.wsRx > 5000) this.reconnect(0);
    void this.sync();
  };

  private get known(): number {
    return (this.tracker.nextExpected.get(1 - this.seat) ?? 1) - 1;
  }

  view(): NetView {
    const now = Date.now();
    const wsOk = this.joined && now - this.wsRx < 7000;
    const restOk = this.durable && now - this.restOk < 7000;
    return { room: this.room, round: this.round, mine: this.mine, peer: this.peer, peerAgo: this.peerSeen ? now - this.peerSeen : null, offline: !wsOk && !restOk && now - this.restOk > 7000 };
  }

  /* ----- local input ----- */

  pushSpin(spin: HpQueuedSpin) {
    this.spins.push(toWire(spin));
    this.mine = { ...this.mine, spinning: false, rev: this.mine.rev + 1 };
    this.sendSpins();
    this.beat();
    void this.sync();
  }

  setLive(patch: Partial<Omit<SeatLive, "rev">>) {
    const next = { ...this.mine, ...patch };
    if (JSON.stringify(next) === JSON.stringify(this.mine)) return;
    this.mine = { ...next, rev: this.mine.rev + 1 };
    this.beat();
    void this.sync();
    this.h.onChange();
  }

  markEnded() {
    this.ended = true;
    this.beat();
    void this.sync();
  }

  /* ----- incoming ----- */

  private takeMax(v: unknown, tb?: unknown) {
    const m = Number(v);
    if (this.peerMax || !(m > 0) || !Number.isFinite(m)) return;
    this.peerMax = m;
    const t = Number(tb);
    this.h.onMaxHp(1 - this.seat, m, t > 0 && Number.isFinite(t) ? t : undefined);
  }

  private takeSpins(from: number, list: unknown) {
    if (!this.peerMax || !Array.isArray(list) || !Number.isInteger(from) || from < 0) return;
    list.slice(0, 60).forEach((raw, i) => {
      if (this.closed) return;
      deliverOrderedHpSpin(this.tracker, 1 - this.seat, from + i + 1, fromWire(raw), (s, n, sp) => this.h.onSpin(s, n, sp));
    });
  }

  private takeLive(raw: unknown) {
    const l = parseLive(raw);
    if (l && l.rev > this.peer.rev) this.peer = l;
  }

  private onMsg(m: Msg) {
    if (!m || typeof m !== "object" || m.seat !== 1 - this.seat) return;
    this.peerSeen = Date.now();
    this.takeMax(m.maxHp, m.k === "beat" ? m.live?.tierBet : m.tierBet);
    if (m.k === "spins") {
      this.takeSpins(m.from, m.spins);
      this.beat();
    } else if (m.k === "beat") {
      const ack = Math.floor(Number(m.ack) || 0);
      if (ack > this.acked) this.acked = Math.min(this.spins.length, ack);
      this.takeLive(m.live);
      if (this.acked < this.spins.length) this.sendSpins();
      if (m.hi) this.beat();
      if (m.ended && !this.ended) this.h.onEnded();
    }
    if (!this.closed) this.h.onChange();
  }

  /* ----- realtime ----- */

  private send(event: string, payload: unknown, topic = this.topic) {
    if (!this.ws || this.ws.readyState !== 1) return;
    this.ref += 1;
    try {
      this.ws.send(JSON.stringify({ topic, event, payload, ref: String(this.ref), join_ref: "1" }));
    } catch {
      /* reconnect handles it */
    }
  }

  private cast(msg: Msg) {
    if (this.joined) this.send("broadcast", { type: "broadcast", event: "v", payload: msg });
  }

  private beat(hi = false) {
    this.cast({ k: "beat", seat: this.seat, maxHp: this.maxHp, total: this.spins.length, ack: this.known, live: this.mine, ended: this.ended, hi });
  }

  private sendSpins() {
    if (this.acked >= this.spins.length) return;
    this.cast({ k: "spins", seat: this.seat, maxHp: this.maxHp, tierBet: this.mine.tierBet, from: this.acked, spins: this.spins.slice(this.acked, this.acked + BATCH) });
  }

  private connect() {
    if (this.closed) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(WS_URL);
    } catch {
      this.reconnect(2000);
      return;
    }
    this.ws = ws;
    this.joined = false;
    this.wsAt = Date.now();
    ws.addEventListener("open", () => {
      if (this.ws !== ws) return;
      ws.send(JSON.stringify({ topic: this.topic, event: "phx_join", payload: { config: { broadcast: { self: false, ack: false }, presence: { key: "" }, private: false } }, ref: "1", join_ref: "1" }));
    });
    ws.addEventListener("message", (ev) => {
      if (this.closed || this.ws !== ws) return;
      let m: { event?: string; ref?: string; topic?: string; payload?: { status?: string; payload?: Msg } };
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      this.wsRx = Date.now();
      if (m.event === "phx_reply" && m.ref === "1") {
        if (m.payload?.status !== "ok") return this.reconnect(1500);
        this.joined = true;
        this.beat(true);
        this.sendSpins();
      } else if (m.event === "phx_error" || m.event === "phx_close" || (m.event === "system" && m.payload?.status === "error")) {
        this.reconnect(1000);
      } else if (m.event === "broadcast" && m.payload?.payload) this.onMsg(m.payload.payload);
    });
    ws.addEventListener("close", () => {
      if (!this.closed && this.ws === ws) this.reconnect(1000);
    });
  }

  private drop() {
    const ws = this.ws;
    this.ws = null;
    this.joined = false;
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
  }

  private reconnect(ms: number) {
    this.drop();
    if (this.retry) clearTimeout(this.retry);
    if (!this.closed) this.retry = setTimeout(() => ((this.retry = null), this.connect()), ms);
  }

  private tick() {
    this.tickN++;
    const now = Date.now();
    // Half-open sockets and joins that never answer.
    if (this.ws && now - Math.max(this.wsRx, this.wsAt) > 6500) this.reconnect(0);
    else if (this.joined) {
      this.send("heartbeat", {}, "phoenix");
      this.beat();
    }
    const healthy = this.joined && now - this.peerSeen < 4000;
    if (!healthy || this.stored < this.spins.length || this.tickN % VERSUS_T.durableEvery === 0) void this.sync();
    this.h.onChange();
  }

  /* ----- durable ----- */

  async sync(): Promise<void> {
    if (!this.durable || this.closed) return;
    if (this.syncing) {
      this.again = true;
      return;
    }
    this.syncing = true;
    const from = this.stored;
    try {
      const rows = await duelRpc<SyncRow>("versus_hp_sync", {
        p_code: this.room,
        p_round: this.round,
        p_seat: this.seat,
        p_max_hp: this.maxHp,
        p_from: from,
        p_spins: this.spins.slice(from, from + BATCH),
        p_known: this.known,
        p_state: this.mine,
      });
      const r = rows[0];
      this.restOk = Date.now();
      if (r && !this.closed) {
        this.stored = Math.max(0, Number(r.stored) || 0);
        if (this.stored < this.spins.length) this.again = true;
        if (r.peer_max_hp != null) {
          this.peerSeen = Math.max(this.peerSeen, Date.now() - Math.max(0, Number(r.peer_age_ms) || 0));
          this.takeMax(r.peer_max_hp, (r.peer_state as { tierBet?: number } | null)?.tierBet);
          const before = this.known;
          this.takeSpins(Number(r.peer_from) || 0, r.peer_spins);
          if (this.known > before && this.known < (Number(r.peer_total) || 0)) this.again = true;
          this.takeLive(r.peer_state);
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      // Migration not applied: realtime only.
      if (/could not find|does not exist|schema cache/i.test(msg)) this.durable = false;
    } finally {
      this.syncing = false;
      if (!this.closed) {
        this.h.onChange();
        if (this.again) {
          this.again = false;
          void this.sync();
        }
      }
    }
  }

  close() {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    if (this.retry) clearTimeout(this.retry);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.wake);
    if (typeof window !== "undefined") window.removeEventListener("online", this.wake);
    this.drop();
  }
}

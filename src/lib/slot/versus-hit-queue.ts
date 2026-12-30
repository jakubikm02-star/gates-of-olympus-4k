/** VISUAL queue of VERSUS hits: one callout at a time, in turn order. HP itself never waits for it. */
import { VERSUS_T, versusHitMs } from "./versus-timing.ts";

export interface TimedHit {
  attacker: number;
  severity: string;
  durationMs?: number;
}

export interface HitClock {
  now: () => number;
  set: (fn: () => void, ms: number) => unknown;
  clear: (id: unknown) => void;
}

export class VersusHitQueue<T extends TimedHit> {
  private current: T | null = null;
  private pending: T[] = [];
  private ends = 0;
  private timer: unknown = null;
  private started = 0;

  private render: (hit: T | null) => void;
  private clock: HitClock;

  constructor(
    render: (hit: T | null) => void,
    clock: HitClock = {
      now: () => Date.now(),
      set: (fn, ms) => window.setTimeout(fn, ms),
      clear: (id) => window.clearTimeout(id as number),
    },
  ) {
    this.render = render;
    this.clock = clock;
  }

  /** When the shown hit and everything waiting finish. */
  until(): number {
    if (!this.current) return 0;
    let t = this.ends;
    this.pending.forEach((h, i) => {
      const full = h.durationMs ?? versusHitMs(h.severity);
      t += i < this.pending.length - 1 ? Math.min(full, VERSUS_T.hitQueued) : full;
    });
    return Math.max(0, t);
  }

  live(hit: T): void {
    const active = this.current && this.ends > this.clock.now();
    // Further cascades of the same attacker continue on the board at once.
    if (active && (this.current!.attacker !== hit.attacker || this.pending.length)) {
      this.enqueue(hit);
      return;
    }
    this.show(hit);
  }

  resolved(hit: T): void {
    if (this.current && this.ends > this.clock.now()) this.enqueue(hit);
    else this.show(hit);
  }

  clear(): void {
    this.stop();
    this.current = null;
    this.pending = [];
    this.ends = 0;
    this.started = 0;
    this.render(null);
  }

  private enqueue(hit: T): void {
    // Never fall behind the real HP by more than two callouts: keep the first waiting one and the newest.
    if (this.pending.length >= 2) this.pending.splice(1, 1, hit);
    else this.pending.push(hit);
    const now = this.clock.now();
    const limit = Math.max(now, this.started + VERSUS_T.hitQueued);
    if (this.ends > limit) {
      this.ends = limit;
      this.arm(limit - now);
    }
  }

  private show(hit: T): void {
    const ms = this.pending.length ? Math.min(versusHitMs(hit.severity), VERSUS_T.hitQueued) : versusHitMs(hit.severity);
    this.current = { ...hit, durationMs: ms };
    this.started = this.clock.now();
    this.ends = this.started + ms;
    this.render(this.current);
    this.arm(ms);
  }

  private stop(): void {
    if (this.timer != null) this.clock.clear(this.timer);
    this.timer = null;
  }

  private arm(ms: number): void {
    this.stop();
    this.timer = this.clock.set(() => {
      this.timer = null;
      const next = this.pending.shift();
      if (next) this.show(next);
      else {
        this.current = null;
        this.ends = 0;
        this.render(null);
      }
    }, ms);
  }
}

/**
 * Boot preloader (browser). Two-stage loading for fast, stutter-free startup even on low-end PCs:
 * 1. Critical stage (blocks HRAŤ): only the minimal boot + 6×5 reel art (~24 files, ~2 MB), core fonts
 *    and start data, loaded with gentle concurrency (POOL = 4) and main-thread yields between image decodes.
 * 2. Background stage (after HRAŤ unlocks): remaining poses, bonus screens (KOLESO / Ž-BOX / ZLATÝ / ZÁSAH /
 *    Zvrátené karty), rank cabinets, bundled art, extra font weights and the audio bank (short cues first,
 *    large music beds last) trickle in silently via requestIdleCallback with concurrency 2.
 */
import assets from "virtual:park-public-assets";
import * as sfx from "./audio";
import { contractTitlesReady } from "./job-titles";
import { ticketNamesReady } from "./ticket-names";
import { gameConfigReady } from "./game-config-api";
import { holdImage } from "./predecode";
import type { CueRow } from "./sfx-cache";
import {
  CRITICAL_FONT_FACES,
  FONT_FACES,
  FONT_SAMPLE,
  STALL_MS,
  criticalImages,
  failMessage,
  imageTimeout,
  pathOf,
  progressOf,
  publicImages,
  retryDelay,
  showSlowHint,
  type ItemState,
  type PreloadItem,
  type Progress,
} from "./preload-plan";
import { filterGfxPreload } from "./gfx-quality";

/** Art imported from src/assets (hashed by Vite): KOLESO host poses, VERSUS cards. Same URLs the components get. */
const BUNDLED = Object.values(
  import.meta.glob("/src/assets/**/*.{webp,png,jpg,jpeg,svg}", { eager: true, query: "?url", import: "default" }) as Record<
    string,
    string
  >,
);
const BUNDLED_GUESS = 28 * 1024;

export type BootPhase = "list" | "load" | "error" | "ready";

export interface BootSnapshot {
  phase: BootPhase;
  progress: Progress;
  elapsedMs: number;
  slow: boolean;
  failMsg: string | null;
  /** Manual retries already done after an error. */
  rounds: number;
}

interface Task extends PreloadItem {
  run: (onBytes: (n: number) => void, signal: AbortSignal) => Promise<unknown>;
  /** Called once after the last retry failed (non-critical fallbacks). */
  giveUp?: () => void;
  /** Abort when no byte arrived for this long (streams); fixed timeout for the rest. */
  stall: number;
  /** One try only (start data and fonts have their own fallback; retrying a hung promise is pointless). */
  once?: boolean;
  streamed: boolean;
}

export interface DataSource {
  id: string;
  run: () => Promise<unknown>;
}

const DATA_TIMEOUT_MS = 4_000;
const FONT_TIMEOUT_MS = 6_000;
const POOL = 4;
const BG_POOL = 2;

/** Yield control briefly so the browser can paint smooth progress bar updates on 2-core CPUs. */
function yieldMainThread(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

function scheduleIdle(fn: () => void, fallbackMs = 120): void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof w.requestIdleCallback === "function") {
    w.requestIdleCallback(fn, { timeout: 1500 });
  } else {
    window.setTimeout(fn, fallbackMs);
  }
}

function loadImage(src: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    const off = () => {
      img.onload = null;
      img.onerror = null;
      signal.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      off();
      img.src = "";
      reject(new Error(`timeout ${src}`));
    };
    signal.addEventListener("abort", onAbort);
    img.onload = () => {
      off();
      const keep = () => {
        holdImage(src, img);
        resolve();
      };
      // Yield a tick before decoding so multiple images finishing together don't freeze the main thread.
      void yieldMainThread().then(() => {
        if (signal.aborted) return;
        if (typeof img.decode === "function") img.decode().then(keep, keep);
        else keep();
      });
    };
    img.onerror = () => {
      off();
      reject(new Error(`image ${src}`));
    };
    img.src = src;
  });
}

export class BootPreloader {
  private tasks: Task[] = [];
  private states = new Map<string, ItemState>();
  private listeners = new Set<(s: BootSnapshot) => void>();
  private t0 = 0;
  private phase: BootPhase = "list";
  private rounds = 0;
  private started = false;
  private bgStarted = false;
  private queue: Task[] = [];
  private active = 0;
  private emitTimer = 0;
  private slowTimer = 0;
  private data: DataSource[];
  /** Built-in file URL → slots playing it. */
  private builtinKeys = new Map<string, string[]>();
  private planned = false;

  constructor(data: DataSource[] = []) {
    this.data = data;
  }

  subscribe(fn: (s: BootSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  snapshot(): BootSnapshot {
    const progress = progressOf(this.tasks, this.states);
    const elapsedMs = this.t0 ? performance.now() - this.t0 : 0;
    return {
      phase: this.phase,
      progress,
      elapsedMs,
      slow: showSlowHint(elapsedMs, this.phase === "ready"),
      failMsg: this.phase === "error" ? failMessage(progress.blocking.length) : null,
      rounds: this.rounds,
    };
  }

  /** Items in the critical plan (for tests / the debug HUD). */
  items(): readonly PreloadItem[] {
    return this.tasks;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.t0 = performance.now();
    // The slow hint must appear even while no byte moves the bar.
    this.slowTimer = window.setInterval(() => this.emit(), 500);
    this.planCritical();
  }

  /** "Skúsiť znova": failed critical items start over (fresh retry budget). */
  retry(): void {
    if (this.phase !== "error") return;
    this.rounds += 1;
    this.phase = "load";
    for (const t of this.tasks) {
      const st = this.states.get(t.id);
      if (st?.status === "fail" && t.critical) {
        this.states.set(t.id, { status: "wait", loaded: 0, attempts: 0 });
        this.queue.push(t);
      }
    }
    this.emit(true);
    this.pump();
  }

  private add(t: Task): void {
    if (this.states.has(t.id)) return;
    this.tasks.push(t);
    this.states.set(t.id, { status: "wait", loaded: 0, attempts: 0 });
    this.queue.push(t);
  }

  private planCritical(): void {
    sfx.setShippedSfx(assets.md5, assets.sizes);
    // Prepare suspended audio context early; decoding itself happens silently in the background stage.
    try {
      sfx.prepareAudio();
    } catch {
      /* no Web Audio: the game plays silent */
    }
    for (const src of criticalImages()) {
      this.addImage(src, assets.sizes[pathOf(src)] || 0);
    }
    for (const face of CRITICAL_FONT_FACES) {
      this.add({
        id: `font:${face}`,
        kind: "font",
        bytes: 20 * 1024,
        critical: false,
        once: true,
        stall: FONT_TIMEOUT_MS,
        streamed: false,
        run: () => (document.fonts ? document.fonts.load(face, FONT_SAMPLE) : Promise.resolve()),
      });
    }
    const data: DataSource[] = [
      { id: "volumes", run: () => sfx.volumesReady },
      { id: "fades", run: () => sfx.fadesReady },
      { id: "job-titles", run: () => contractTitlesReady },
      { id: "ticket-names", run: () => ticketNamesReady },
      { id: "game-config", run: () => gameConfigReady.then(() => undefined) },
      ...this.data,
    ];
    for (const d of data) {
      this.add({
        id: `data:${d.id}`,
        kind: "data",
        bytes: 2 * 1024,
        critical: false,
        once: true,
        stall: DATA_TIMEOUT_MS,
        streamed: false,
        run: d.run,
      });
    }
    this.phase = "load";
    this.planned = true;
    this.emit(true);
    this.pump();
  }

  private addImage(src: string, bytes: number): void {
    this.add({
      id: `img:${src}`,
      kind: "image",
      bytes,
      critical: true,
      stall: imageTimeout(bytes),
      streamed: false,
      run: (_b, signal) => loadImage(src, signal),
    });
  }

  private pump(): void {
    while (this.active < POOL && this.queue.length) {
      const t = this.queue.shift()!;
      this.active += 1;
      void this.runTask(t).finally(() => {
        this.active -= 1;
        this.pump();
        this.check();
      });
    }
    this.check();
  }

  private async runTask(t: Task): Promise<void> {
    const st = this.states.get(t.id)!;
    for (;;) {
      st.status = "load";
      st.attempts += 1;
      st.loaded = 0;
      const ac = new AbortController();
      let timer = 0;
      const arm = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => ac.abort(), t.stall);
      };
      arm();
      try {
        const work = t.run((n) => {
          st.loaded = n;
          if (t.streamed) arm();
          this.emit();
        }, ac.signal);
        // Promises that cannot take a signal (fonts, data) still give up at the deadline.
        await new Promise<unknown>((resolve, reject) => {
          ac.signal.addEventListener("abort", () => reject(new Error("stalled")), { once: true });
          work.then(resolve, reject);
        });
        window.clearTimeout(timer);
        st.status = "ok";
        st.error = undefined;
        this.emit();
        return;
      } catch (e) {
        window.clearTimeout(timer);
        st.error = e instanceof Error ? e.message : String(e);
        const wait = t.once ? null : retryDelay(st.attempts);
        if (wait == null) {
          st.status = "fail";
          t.giveUp?.();
          this.emit(true);
          return;
        }
        st.status = "wait";
        this.emit();
        await new Promise((r) => window.setTimeout(r, wait));
      }
    }
  }

  private check(): void {
    if (!this.planned || this.phase === "ready") return;
    if (this.active > 0 || this.queue.length > 0) return;
    const p = progressOf(this.tasks, this.states);
    if (!p.settled) return;
    if (p.blocking.length) this.phase = "error";
    else {
      this.phase = "ready";
      window.clearInterval(this.slowTimer);
      this.startBackground();
    }
    this.emit(true);
  }

  /** Silent background warm-up after HRAŤ unlocks: never blocks the UI or progress bar. */
  private startBackground(): void {
    if (this.bgStarted) return;
    this.bgStarted = true;

    const critImgs = new Set(criticalImages());
    const critFonts = new Set(CRITICAL_FONT_FACES);

    const bgJobs: Array<() => Promise<unknown>> = [];

    // 1. Remaining public images (secondary Paas poses, FTTB variants, bonus screens, rank cabinets)
    for (const src of filterGfxPreload(publicImages())) {
      if (critImgs.has(src)) continue;
      const bytes = assets.sizes[pathOf(src)] || 0;
      bgJobs.push(async () => {
        const ac = new AbortController();
        const t = window.setTimeout(() => ac.abort(), imageTimeout(bytes));
        try {
          await loadImage(src, ac.signal);
        } catch {
          /* non-blocking background warm-up */
        } finally {
          window.clearTimeout(t);
        }
      });
    }

    // 2. Bundled src/assets art (KOLESO host poses, VERSUS cards)
    for (const src of BUNDLED) {
      bgJobs.push(async () => {
        const ac = new AbortController();
        const t = window.setTimeout(() => ac.abort(), imageTimeout(BUNDLED_GUESS));
        try {
          await loadImage(src, ac.signal);
        } catch {
          /* non-blocking background warm-up */
        } finally {
          window.clearTimeout(t);
        }
      });
    }

    // 3. Remaining font weights
    for (const face of FONT_FACES) {
      if (critFonts.has(face)) continue;
      bgJobs.push(async () => {
        try {
          if (document.fonts) await document.fonts.load(face, FONT_SAMPLE);
        } catch {
          /* ignore */
        }
      });
    }

    // 4. Audio bank (short cues first, large music beds last)
    const scheduleAudio = async () => {
      try {
        let rows: CueRow[] | null = null;
        for (let attempt = 0; attempt < 2 && !rows; attempt += 1) {
          rows = await sfx.listCues();
          if (!rows) await new Promise((r) => window.setTimeout(r, 700));
        }
        const remotes = sfx.remotePlan();
        const builtins = sfx.builtinPlan();
        // Sort built-ins: short SFX first, heavy music beds (fs-bed.flac, zasah-bed.mp3) last.
        builtins.sort((a, b) => Number(a.music) - Number(b.music) || a.bytes - b.bytes);

        const audioJobs: Array<() => Promise<unknown>> = [];
        for (const row of remotes) {
          audioJobs.push(async () => {
            try {
              await sfx.pullCue(row);
              await sfx.decodeCue(row.key);
            } catch {
              sfx.dropRemote(row.key);
            }
          });
        }
        for (const b of builtins) {
          const keys = this.builtinKeys.get(b.url);
          if (keys) {
            if (!keys.includes(b.key)) keys.push(b.key);
            continue;
          }
          this.builtinKeys.set(b.url, [b.key]);
          audioJobs.push(async () => {
            const ac = new AbortController();
            const t = window.setTimeout(() => ac.abort(), STALL_MS * 2);
            try {
              for (const k of this.builtinKeys.get(b.url) ?? []) {
                await sfx.preloadBuiltin(k, undefined, ac.signal);
                await yieldMainThread();
              }
            } catch {
              /* fallback to on-demand / synth */
            } finally {
              window.clearTimeout(t);
            }
          });
        }
        await runIdlePool(audioJobs, 1);
      } finally {
        sfx.markCuesHydrated();
      }
    };

    const runIdlePool = (jobs: Array<() => Promise<unknown>>, concurrency: number): Promise<void> =>
      new Promise((resolve) => {
        let idx = 0;
        let running = 0;
        const next = () => {
          if (idx >= jobs.length && running === 0) {
            resolve();
            return;
          }
          while (running < concurrency && idx < jobs.length) {
            const job = jobs[idx++]!;
            running += 1;
            scheduleIdle(() => {
              void job().finally(() => {
                running -= 1;
                next();
              });
            }, 40);
          }
        };
        next();
      });

    scheduleIdle(() => {
      void runIdlePool(bgJobs, BG_POOL).then(() => scheduleAudio());
    }, 250);
  }

  /** Skip the asset that keeps failing (offered after two manual rounds): the game starts without it. */
  skipFailed(): void {
    if (this.phase !== "error") return;
    for (const t of this.tasks) if (this.states.get(t.id)?.status === "fail") t.critical = false;
    this.check();
  }

  private emit(now = false): void {
    if (now) {
      window.clearTimeout(this.emitTimer);
      this.emitTimer = 0;
      this.flush();
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = window.setTimeout(() => {
      this.emitTimer = 0;
      this.flush();
    }, 100);
  }

  private flush(): void {
    const s = this.snapshot();
    for (const fn of this.listeners) fn(s);
  }
}

let shared: BootPreloader | null = null;

/** One preloader per page (StrictMode mounts twice). */
export function bootPreloader(data: DataSource[] = []): BootPreloader {
  if (!shared) {
    shared = new BootPreloader(data);
    if (typeof window !== "undefined") window.__parkBoot = shared;
  }
  return shared;
}

declare global {
  interface Window {
    __parkBoot?: BootPreloader;
  }
}

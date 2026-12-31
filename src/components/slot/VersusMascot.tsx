import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { duelWinner, type Duel } from "@/lib/slot/duel";
import type { HpHitCue, VsEffectCue } from "@/hooks/use-slot-game";
import { isLastBreath } from "@/lib/slot/versus-combat";
import { subscribeVersusFx } from "@/lib/slot/versus-wallet";
import "./versus-mascot.css";
import "./versus-anime.css";

const ROOT = "/versus-mascot";
type Art = "crit" | "lastbreath" | "poison" | "reflect" | "trio";
const ART_NAMES: Art[] = ["crit", "lastbreath", "poison", "reflect", "trio"];
const artUrl = (art: Art) => ROOT + "/cutins/" + art + ".webp";

type Kind =
  | "last_breath_bonus"
  | "spin"
  | "small_win"
  | "big_win"
  | "near_miss"
  | "crit"
  | "brutal"
  | "last_breath"
  | "poison"
  | "reflect"
  | "opp_hit"
  | "hit"
  | "heal"
  | "victory"
  | "loss"
  | "draw"
  | "double_dmg"
  | "extra_pack";

interface Meta {
  art: Art;
  title: string;
  sub: string;
  accent: string;
  duration: number;
  priority: number;
  major: boolean;
  /** Sliced manga entrance for cooperative trio attacks. */
  split?: boolean;
  insert?: Art;
}

const META: Record<Kind, Meta> = {
  spin: {
    art: "trio",
    title: "KOLEKTÍV NASTUPUJE",
    sub: "TIENE SÚ PRIPRAVENÉ",
    accent: "#7dd3fc",
    duration: 700,
    priority: 1,
    major: false,
  },
  small_win: {
    art: "trio",
    title: "DOBRÝ ŤAH!",
    sub: "DYNAMICKÝ KOLEKTÍV JE V POHYBE",
    accent: "#fde68a",
    duration: 900,
    priority: 3,
    major: false,
  },
  near_miss: {
    art: "reflect",
    title: "LEN O VLAS!",
    sub: "ĎALŠÍ ŤAH BUDE NÁŠ",
    accent: "#94a3b8",
    duration: 850,
    priority: 2,
    major: false,
  },
  hit: {
    art: "crit",
    title: "ÚDER KOLEKTÍVU!",
    sub: "DYNAMICKÝ KOLEKTÍV ÚTOČÍ",
    accent: "#fbbf24",
    duration: 800,
    priority: 2,
    major: false,
  },
  heal: {
    art: "reflect",
    title: "SPÄŤ V HRE!",
    sub: "DYNAMICKÝ KOLEKTÍV OBNOVUJE SILU",
    accent: "#5eead4",
    duration: 950,
    priority: 3,
    major: false,
  },
  opp_hit: {
    art: "lastbreath",
    title: "DRŽTE POZÍCIE!",
    sub: "ZÁSAH OD SÚPERA · KOLEKTÍV SA NEVZDÁ",
    accent: "#fb7185",
    duration: 900,
    priority: 3,
    major: false,
  },
  big_win: {
    art: "trio",
    title: "VEĽKÁ VÝHRA!",
    sub: "JEDEN ÚDER · CELÝ KOLEKTÍV",
    accent: "#facc15",
    duration: 1450,
    priority: 6,
    major: true,
    split: true,
    insert: "crit",
  },
  poison: {
    art: "poison",
    title: "TOLUÉN POISON!",
    sub: "4KA · TOXICKÁ AURA · PRIEBEŽNÝ JED",
    accent: "#4ade80",
    duration: 1150,
    priority: 5,
    major: true,
  },
  reflect: {
    art: "reflect",
    title: "VIEŠ KTO SOM?!",
    sub: "ZRKADLOVÝ ŠTÍT · ODRAZ ÚTOKU",
    accent: "#a78bfa",
    duration: 1150,
    priority: 5,
    major: true,
  },
  double_dmg: {
    art: "crit",
    title: "4KA · 2× DAMAGE!",
    sub: "ČERVENÉ BLESKY · DVOJNÁSOBNÝ ÚDER",
    accent: "#f87171",
    duration: 1150,
    priority: 5,
    major: true,
  },
  extra_pack: {
    art: "trio",
    title: "4KA · +1 BALÍK!",
    sub: "ZLATÁ AURA · EXTRA BALÍK",
    accent: "#facc15",
    duration: 1150,
    priority: 5,
    major: true,
  },
  last_breath: {
    art: "lastbreath",
    title: "POSLEDNÝ DYCH!",
    sub: "HP POD 25 % · +15 % DAMAGE",
    accent: "#ef4444",
    duration: 1300,
    priority: 7,
    major: true,
  },
  last_breath_bonus: {
    art: "lastbreath",
    title: "POSLEDNÝ DYCH!",
    sub: "4KA BONUS · +15 % DAMAGE · 15 SPINOV",
    accent: "#ef4444",
    duration: 1300,
    priority: 7,
    major: true,
  },
  crit: {
    art: "crit",
    title: "KRITICKÝ ZÁSAH!",
    sub: "×1.5 DAMAGE · PORTÁLOVÝ ÚDER",
    accent: "#fbbf24",
    duration: 1250,
    priority: 8,
    major: true,
    insert: "trio",
  },
  brutal: {
    art: "trio",
    title: "BRUTAL HIT!",
    sub: "≥25 % MAX HP · SPOLOČNÉ KOMBO TRIA",
    accent: "#fb923c",
    duration: 1350,
    priority: 8,
    major: true,
    split: true,
    insert: "crit",
  },
  victory: {
    art: "trio",
    title: "VÍŤAZSTVO!",
    sub: "FATALITY · K.O. · DYNAMICKÝ KOLEKTÍV",
    accent: "#fcd34d",
    duration: 1700,
    priority: 10,
    major: true,
    split: true,
  },
  loss: {
    art: "lastbreath",
    title: "K.O.",
    sub: "KOLEKTÍV PADOL · ODVETA SA BLÍŽI",
    accent: "#f87171",
    duration: 1600,
    priority: 10,
    major: true,
  },
  draw: {
    art: "reflect",
    title: "REMÍZA",
    sub: "VYROVNANÝ DUEL DO POSLEDNÉHO HP",
    accent: "#cbd5e1",
    duration: 1500,
    priority: 10,
    major: true,
  },
};

type Variant = "main" | "water" | "shadow";
type ActionName = "idle" | "attack" | "special" | "block" | "hit" | "victory" | "victory_b" | "ko";
const FW = 320;
const FH = 240;
const COLS = 4;
const FRAMES = 12;
const CLONE_ACTIONS = new Set<ActionName>(["idle", "attack", "special", "block", "victory_b"]);
const sheetCache = new Map<string, HTMLImageElement>();
const sheetLoading = new Set<string>();

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}
function gfxSafe(): boolean {
  return (
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("gfxsafe") === "1"
  );
}
function sheetUrl(variant: Variant, action: ActionName): string {
  const actualVar: Variant = variant !== "main" && !CLONE_ACTIONS.has(action) ? "main" : variant;
  return ROOT + "/sprites/" + actualVar + "/" + action + ".webp";
}
function getSheet(variant: Variant, action: ActionName): HTMLImageElement | null {
  const url = sheetUrl(variant, action);
  const hit = sheetCache.get(url);
  if (hit && hit.complete && hit.naturalWidth > 0) return hit;
  if (!sheetLoading.has(url)) {
    sheetLoading.add(url);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      sheetCache.set(url, img);
      sheetLoading.delete(url);
    };
    img.onerror = () => sheetLoading.delete(url);
    img.src = url;
  }
  return sheetCache.get(sheetUrl(variant, "idle")) ?? null;
}
function drawFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  frameIdx: number,
  cx: number,
  by: number,
  scale: number,
  alpha: number,
) {
  if (!img || alpha <= 0.01) return;
  const f = ((frameIdx % FRAMES) + FRAMES) % FRAMES;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(
    img,
    (f % COLS) * FW,
    Math.floor(f / COLS) * FH,
    FW,
    FH,
    cx - (FW * scale) / 2,
    by - FH * scale,
    FW * scale,
    FH * scale,
  );
  ctx.restore();
}

export interface VersusMascotProps {
  duel: Duel;
  mode: "pc" | "mobile" | "portrait" | "land";
  hit: HpHitCue | null;
  effectCue: VsEffectCue | null;
  queueWait: number;
  busy?: boolean;
  winTier?: number;
  spinWin?: number;
  message?: string;
  anticipate?: boolean;
}

interface Scene {
  id: number;
  kind: Kind;
  sub?: string;
  startedAt: number;
}
interface Pending {
  kind: Kind;
  sub?: string;
  at: number;
}

const isKind = (k: unknown): k is Kind =>
  typeof k === "string" && Object.prototype.hasOwnProperty.call(META, k);
const amount = (n: number) => Math.round(n).toLocaleString("sk-SK");
const isFinal = (k: Kind) => k === "victory" || k === "loss" || k === "draw";

/** Versus: iba krátke anime cut-iny nad obrazovkou. Pri automate nie je žiadna postava. */
export default function VersusMascotStage({
  duel,
  hit,
  effectCue,
  queueWait,
  busy = false,
  winTier = 0,
  spinWin = 0,
  message = "",
  anticipate = false,
}: VersusMascotProps) {
  const [safe, setSafe] = useState(() => reducedMotion() || gfxSafe());
  const safeRef = useRef(safe);
  const [scene, setScene] = useState<Scene | null>(null);
  const [mgrFlash, setMgrFlash] = useState<{ id: number; text: string; tow: boolean } | null>(null);
  const current = useRef<Scene | null>(null);
  const queue = useRef<Pending[]>([]);
  const timer = useRef<number | null>(null);
  const mgrTimer = useRef<number | null>(null);
  const seq = useRef(0);
  const recent = useRef<Partial<Record<Kind, number>>>({});
  const skippedAt = useRef(-Infinity);

  const me = duel.kind === "online" ? duel.you : 0;
  const mySeat = duel.seats[me];
  const inLastBreath = isLastBreath(mySeat?.hp, mySeat?.maxHp);
  const phase = duel.phase;

  const clearTimer = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const start = useCallback(function begin(kind: Kind, sub?: string) {
    clearTimer();
    const now = performance.now();
    const next: Scene = { id: ++seq.current, kind, sub, startedAt: now };
    current.current = next;
    recent.current[kind] = now;
    setScene(next);
    const duration = safeRef.current ? Math.min(META[kind].duration, 1100) : META[kind].duration;
    timer.current = window.setTimeout(() => {
      if (current.current?.id !== next.id) return;
      current.current = null;
      timer.current = null;
      const t = performance.now();
      const pending = queue.current
        .filter((p) => t - p.at < 2600)
        .sort((a, b) => META[b.kind].priority - META[a.kind].priority);
      queue.current = pending;
      const following = pending.shift();
      if (following) begin(following.kind, following.sub);
      else setScene(null);
    }, duration);
  }, []);

  const play = useCallback(
    (kind: Kind, sub?: string, force = false) => {
      const now = performance.now();
      const meta = META[kind];
      const cur = current.current;
      if (force) {
        queue.current = [];
        start(kind, sub);
        return;
      }
      if (safeRef.current && !meta.major) return;
      if (recent.current[kind] != null && now - recent.current[kind]! < (meta.major ? 1800 : 1200))
        return;
      if (queue.current.some((p) => p.kind === kind)) return;
      if (!meta.major) {
        if (now - skippedAt.current < 900) return;
        // The opening shot of a spin plays at most every few seconds.
        if (kind === "spin" && recent.current.spin != null && now - recent.current.spin < 3500)
          return;
      }
      if (cur) {
        if (isFinal(cur.kind)) return;
        const cp = META[cur.kind].priority;
        if (isFinal(kind)) {
          queue.current = [];
          start(kind, sub);
          return;
        }
        if (meta.priority <= cp) {
          if (meta.major && META[cur.kind].major) {
            queue.current.push({ kind, sub, at: now });
            queue.current = queue.current
              .sort((a, b) => META[b.kind].priority - META[a.kind].priority)
              .slice(0, 2);
          }
          return;
        }
        // Do not lose an important scene that was interrupted almost immediately.
        if (META[cur.kind].major && now - cur.startedAt < 450) {
          queue.current.push({ kind: cur.kind, sub: cur.sub, at: now });
          queue.current = queue.current.slice(-2);
        }
      }
      start(kind, sub);
    },
    [start],
  );

  const skip = useCallback(() => {
    if (!current.current) return;
    clearTimer();
    current.current = null;
    queue.current = [];
    skippedAt.current = performance.now();
    setScene(null);
  }, []);

  useEffect(() => {
    for (const art of ART_NAMES) {
      const img = new Image();
      img.decoding = "async";
      img.src = artUrl(art);
    }
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const change = () => {
      const next = reducedMotion() || gfxSafe();
      safeRef.current = next;
      setSafe(next);
      skip();
    };
    mq?.addEventListener?.("change", change);

    const onPointer = () => skip();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skip();
    };
    const onDemo = (e: Event) => {
      let k = (e as CustomEvent<{ kind?: string }>).detail?.kind;
      if (k === "ko") k = "victory";
      if (k === "combo_hold") k = "brutal";
      if (k === "combo_portal") k = "crit";
      if (k === "combo_throw") k = "big_win";
      if (isKind(k)) play(k, undefined, true);
    };
    window.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("parkizmus:mascot-demo", onDemo);
    window.addEventListener("parkizmus:mascot-react", onDemo);
    const unsubscribe = subscribeVersusFx((fx) => {
      if (fx.kind === "heal" && !fx.full)
        play("heal", "+" + amount(fx.hp) + " HP · DYNAMICKÝ KOLEKTÍV");
    });
    return () => {
      mq?.removeEventListener?.("change", change);
      window.removeEventListener("pointerdown", onPointer, { capture: true });
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("parkizmus:mascot-demo", onDemo);
      window.removeEventListener("parkizmus:mascot-react", onDemo);
      unsubscribe();
    };
  }, [play, skip]);

  useEffect(
    () => () => {
      clearTimer();
      if (mgrTimer.current != null) window.clearTimeout(mgrTimer.current);
      current.current = null;
      queue.current = [];
    },
    [],
  );

  // Read the result while the spin is running: the game resets winTier before the spin ends.
  const spin = useRef({ busy: false, tier: 0, won: false, near: false });
  useEffect(() => {
    const s = spin.current;
    if (phase !== "play") return;
    if (busy && !s.busy) {
      spin.current = { busy: true, tier: 0, won: false, near: false };
      if (!current.current) play("spin");
    }
    const state = spin.current;
    if (state.busy) {
      if (message === "SKORO" || anticipate) state.near = true;
      if (spinWin > 0) state.won = true;
      if (winTier > state.tier) state.tier = winTier;
      if (state.tier >= 2) play("big_win");
      else if (state.tier === 1) play("small_win");
      if (!busy) {
        state.busy = false;
        if (state.tier === 0) {
          if (state.near && !state.won) play("near_miss");
          else if (state.won) play("small_win");
        }
      }
    }
  }, [busy, winTier, spinWin, message, anticipate, phase, play]);

  const lastLb = useRef(false);
  useEffect(() => {
    if (inLastBreath && !lastLb.current && phase === "play") play("last_breath");
    lastLb.current = inLastBreath;
  }, [inLastBreath, phase, play]);

  const flash = useCallback((text: string, tow: boolean) => {
    setMgrFlash({ id: ++seq.current, text, tow });
    if (mgrTimer.current != null) window.clearTimeout(mgrTimer.current);
    mgrTimer.current = window.setTimeout(() => setMgrFlash(null), 760);
  }, []);

  const hitKey = hit?.key;
  const hitRef = useRef(hit);
  const seatRef = useRef({ me, reflect: 0 });
  useEffect(() => {
    hitRef.current = hit;
    seatRef.current = { me, reflect: mySeat?.fx?.reflectLeft ?? 0 };
  });

  useEffect(() => {
    const h = hitRef.current;
    if (hitKey == null || !h) return;
    const { me: mineSeat, reflect } = seatRef.current;
    const mine = h.attacker === mineSeat;
    const ratio = h.targetMaxHp > 0 ? h.damage / h.targetMaxHp : 0;
    const finish = h.severity === "finish" || h.targetHpAfter <= 0;
    const dmg = amount(h.damage) + " DAMAGE";
    if (finish) {
      play(
        mine ? "victory" : "loss",
        dmg + " · " + (mine ? "DYNAMICKÝ KOLEKTÍV ROZHODOL" : "KOLEKTÍV PADOL"),
      );
    } else if (mine) {
      if (h.crit) play("crit", "×1.5 DAMAGE · " + dmg);
      else if (h.severity === "brutal" || ratio >= 0.25)
        play("brutal", dmg + " · SPOLOČNÉ KOMBO TRIA");
      else if (h.lastBreath) play("last_breath", dmg + " · +15 % DAMAGE");
      else play("hit", dmg + " · DYNAMICKÝ KOLEKTÍV");
    } else if (reflect > 0) {
      play("reflect");
    } else {
      play("opp_hit", "−" + amount(h.damage) + " HP · KOLEKTÍV SA NEVZDÁ");
    }

    // Manager passive proc / PIKER PARKER tow — strictly a non-modal flash. Magda never triggers.
    if (mine) {
      if (h.towed) flash("PIKER PARKER · ODTIAHOL −1 KS", true);
      else if (h.managerFlash && h.managerFlash !== "magda") flash("PASÍVNY BLESK MANAŽÉRA", false);
    }
  }, [hitKey, play, flash]);

  const effectKey = effectCue?.key;
  const effect = effectCue?.effect;
  useEffect(() => {
    if (effectKey == null || !effect) return;
    if (
      effect === "poison" ||
      effect === "reflect" ||
      effect === "last_breath" ||
      effect === "double_dmg" ||
      effect === "extra_pack"
    )
      play(effect === "last_breath" ? "last_breath_bonus" : effect);
  }, [effectKey, effect, play]);

  useEffect(() => {
    if (queueWait > 0) flash("ČAKAJ · FRONTA 15/15", false);
  }, [queueWait, flash]);

  // The final result is shown even when the authoritative end arrives after the last hit.
  const prevPhase = useRef(phase);
  const duelRef = useRef(duel);
  useEffect(() => {
    duelRef.current = duel;
  });
  useEffect(() => {
    const before = prevPhase.current;
    prevPhase.current = phase;
    if (phase === "play" && before === "done") {
      skip();
      recent.current = {};
      return;
    }
    if (phase !== "done" || before !== "play") return;
    const d = duelRef.current;
    if (d.aborted) return;
    const winner = duelWinner(d);
    const self = d.kind === "online" ? d.you : 0;
    const result: Kind = winner == null ? "draw" : winner === self ? "victory" : "loss";
    const cur = current.current;
    if (cur?.kind === result) return;
    if (recent.current[result] != null && performance.now() - recent.current[result]! < 4000)
      return;
    start(result);
  }, [phase, skip, start]);

  if (typeof document === "undefined") return null;
  const meta = scene ? META[scene.kind] : null;

  return createPortal(
    <>
      {mgrFlash ? (
        <div
          key={"m" + mgrFlash.id}
          className={
            "vm-mgr-flash va-mgr-flash" +
            (mgrFlash.tow ? " is-tow" : "") +
            (safe ? " is-still" : "")
          }
          role="status"
          aria-live="polite"
        >
          <span>⚡</span>
          <span>{mgrFlash.text}</span>
        </div>
      ) : null}
      {scene && meta ? (
        <div
          key={scene.id}
          className={
            "va-overlay " +
            (meta.major ? "is-major" : "is-minor") +
            " is-" +
            scene.kind +
            (meta.insert ? " has-insert" : "") +
            " artmain-" +
            meta.art +
            (safe ? " is-still" : "")
          }
          data-scene={scene.kind}
          aria-live="polite"
          style={
            {
              "--va-accent": meta.accent,
              "--va-dur": (safe ? Math.min(meta.duration, 1100) : meta.duration) + "ms",
            } as CSSProperties
          }
        >
          <div className="va-backdrop" aria-hidden="true">
            {meta.major ? <img src={artUrl(meta.art)} alt="" draggable={false} /> : null}
          </div>
          {meta.major ? (
            <>
              <div className="va-bar va-bar-top" aria-hidden="true" />
              <div className="va-bar va-bar-bottom" aria-hidden="true" />
            </>
          ) : null}
          <div className="va-frame">
            <div className="va-art" aria-hidden="true">
              {meta.split && !safe ? (
                [0, 1, 2].map((i) => (
                  <div key={i} className={"va-slice va-slice-" + i}>
                    <img
                      className={"va-img art-" + meta.art}
                      src={artUrl(meta.art)}
                      alt=""
                      draggable={false}
                    />
                  </div>
                ))
              ) : (
                <img
                  className={"va-img art-" + meta.art}
                  src={artUrl(meta.art)}
                  alt=""
                  draggable={false}
                />
              )}
              <div className="va-speed" />
              <div className="va-shade" />
              <div className="va-sweep" />
            </div>
            {meta.major ? (
              <div className="va-insert" aria-hidden="true">
                <img
                  className={"art-" + (meta.insert ?? (meta.art === "trio" ? "crit" : "trio"))}
                  src={artUrl(meta.insert ?? (meta.art === "trio" ? "crit" : "trio"))}
                  alt=""
                  draggable={false}
                />
              </div>
            ) : null}
            <div className="va-top">
              <span className="va-emblem" aria-hidden="true">
                ◆
              </span>
              <span>DYNAMICKÝ KOLEKTÍV</span>
              <span className="va-skip">ŤUKNI · PRESKOČIŤ</span>
            </div>
            <div className="va-caption">
              <div className="va-line" aria-hidden="true" />
              <p className="va-title">{meta.title}</p>
              <p className="va-sub">{scene.sub ?? meta.sub}</p>
            </div>
          </div>
        </div>
      ) : null}
    </>,
    document.body,
  );
}

/** Compact Trio Victory / K.O. showcase inside VersusLobby after match ends. */
export function VersusLobbyMascot({ outcome }: { outcome: "win" | "loss" | "draw" }) {
  const safe = reducedMotion() || gfxSafe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const mainAct: ActionName = outcome === "win" ? "victory" : outcome === "loss" ? "ko" : "idle";
    const cloneAct: ActionName = outcome === "win" ? "victory_b" : "idle";
    getSheet("main", mainAct);
    if (outcome !== "loss") {
      getSheet("water", cloneAct);
      getSheet("shadow", cloneAct);
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = 152;
    const h = 92;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    let raf = 0;
    const t0 = performance.now();
    const render = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const elapsed = (now - t0) / 1000;
      const fi = safe
        ? outcome === "loss"
          ? FRAMES - 1
          : 6
        : Math.min(FRAMES - 1, Math.floor(elapsed * 10));
      const loopFi = safe ? 0 : Math.floor(elapsed * 5.5) % FRAMES;
      const f = outcome === "draw" ? loopFi : fi;
      if (outcome !== "loss") {
        drawFrame(ctx, getSheet("water", cloneAct), f, w * 0.22, h - 4, 0.26, 0.85);
        drawFrame(ctx, getSheet("shadow", cloneAct), f, w * 0.78, h - 4, 0.26, 0.88);
      }
      drawFrame(ctx, getSheet("main", mainAct), f, w * 0.5, h - 2, 0.34, 1);
      if (!safe && (outcome === "draw" || fi < FRAMES - 1)) {
        raf = window.requestAnimationFrame(render);
      }
    };
    raf = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(raf);
  }, [outcome, safe]);

  return (
    <div className={`vm-lobby is-${outcome}`} aria-hidden="true">
      <canvas ref={canvasRef} className="vm-lobby-canvas" />
      <div className="vm-lobby-meta">
        <b>
          {outcome === "win"
            ? "DYNAMICKÝ KOLEKTÍV · VÍŤAZSTVO!"
            : outcome === "loss"
              ? "DYNAMICKÝ KOLEKTÍV · K.O."
              : "DYNAMICKÝ KOLEKTÍV · REMÍZA"}
        </b>
        <span>
          {outcome === "win"
            ? "Trio oslavuje — hlavný bojovník aj oba klony ovládli arénu."
            : outcome === "loss"
              ? "Klony sa rozpadli, čas na odvetu v ďalšom kole."
              : "Vyrovnaný duel do posledného HP."}
        </span>
      </div>
    </div>
  );
}

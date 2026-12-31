import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Duel } from "@/lib/slot/duel";
import type { HpHitCue, VsEffectCue } from "@/hooks/use-slot-game";
import type { VersusEffectId } from "@/lib/slot/versus-effects";
import { isLastBreath } from "@/lib/slot/versus-combat";
import { subscribeVersusFx } from "@/lib/slot/versus-wallet";
function reducedMotion(): boolean { return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; }
function gfxSafe(): boolean { return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("gfxsafe") === "1"; }
import "./versus-mascot.css";

type Variant = "main" | "water" | "shadow";
type ActionName = "idle" | "attack" | "special" | "block" | "hit" | "victory" | "victory_b" | "ko";
type CutinKind = "crit" | "brutal" | "last_breath" | "ko" | "double_dmg" | "extra_pack" | "poison" | "reflect";
type AuraKind = "none" | "wait" | "heal" | "last_breath" | "double_dmg" | "extra_pack" | "poison" | "reflect" | "tow";

const FW = 320;
const FH = 240;
const COLS = 4;
const FRAMES = 12;
const ASSET_ROOT = "/versus-mascot";
const CLONE_ACTIONS = new Set<ActionName>(["idle", "attack", "special", "block", "victory_b"]);

const sheetCache = new Map<string, HTMLImageElement>();
const sheetLoading = new Set<string>();

function sheetUrl(variant: Variant, action: ActionName): string {
  const actualVar: Variant = variant !== "main" && !CLONE_ACTIONS.has(action) ? "main" : variant;
  return `${ASSET_ROOT}/sprites/${actualVar}/${action}.webp`;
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
    img.onerror = () => {
      sheetLoading.delete(url);
    };
    img.src = url;
  }
  return sheetCache.get(sheetUrl(variant, "idle")) ?? null;
}

interface CutinSpec {
  id: number;
  kind: CutinKind;
  img: string;
  title: string;
  sub: string;
  accent: string;
  glow: string;
  durationMs: number;
}

const CUTIN_META: Record<CutinKind, Omit<CutinSpec, "id" | "kind">> = {
  crit:        { img: `${ASSET_ROOT}/cutins/crit.webp`,       title: "KRITICKÝ ZÁSAH!",     sub: "×1.5 DAMAGE · DYNAMICKÝ KOLEKTÍV", accent: "#fbbf24", glow: "rgba(251,191,36,0.65)", durationMs: 920 },
  brutal:      { img: `${ASSET_ROOT}/cutins/trio.webp`,       title: "BRUTAL HIT!",         sub: "≥25 % MAX HP · KOMBO TRIA",        accent: "#f59e0b", glow: "rgba(245,158,11,0.65)", durationMs: 960 },
  last_breath: { img: `${ASSET_ROOT}/cutins/lastbreath.webp`, title: "POSLEDNÝ DYCH!",      sub: "HP POD 25 % · +15 % DAMAGE",       accent: "#ef4444", glow: "rgba(239,68,68,0.7)",   durationMs: 960 },
  ko:          { img: `${ASSET_ROOT}/cutins/trio.webp`,       title: "FATALITY · K.O.!",    sub: "DYNAMICKÝ KOLEKTÍV ROZHODOL",      accent: "#ef4444", glow: "rgba(239,68,68,0.72)",  durationMs: 1120 },
  double_dmg:  { img: `${ASSET_ROOT}/cutins/trio.webp`,       title: "4KA · 2× DAMAGE!",    sub: "ČERVENÉ BLESKY · DVOJNÁSOBNÝ ÚDER",accent: "#f87171", glow: "rgba(248,113,113,0.68)",durationMs: 880 },
  extra_pack:  { img: `${ASSET_ROOT}/cutins/trio.webp`,       title: "4KA · +1 BALÍK!",     sub: "ZLATÁ AURA · EXTRA BALÍK",         accent: "#facc15", glow: "rgba(250,204,21,0.68)", durationMs: 880 },
  poison:      { img: `${ASSET_ROOT}/cutins/poison.webp`,     title: "4KA · TOLUÉN POISON!",sub: "TOXICKÁ AURA · PRIEBEŽNÝ JED",     accent: "#4ade80", glow: "rgba(74,222,128,0.68)", durationMs: 920 },
  reflect:     { img: `${ASSET_ROOT}/cutins/reflect.webp`,    title: "VIEŠ KTO SOM?!",      sub: "ZRKADLOVÝ ŠTÍT · ODRAZ ÚTOKU",     accent: "#a78bfa", glow: "rgba(167,139,250,0.68)",durationMs: 920 },
};

interface FlyoverSpec {
  id: number;
  variant: Variant;
  action: ActionName;
}

interface MgrFlashSpec {
  id: number;
  text: string;
  tow: boolean;
}

export interface VersusMascotProps {
  duel: Duel;
  mode: "pc" | "mobile" | "land";
  hit: HpHitCue | null;
  effectCue: VsEffectCue | null;
  queueWait: number;
}

interface AnimState {
  mainAction: ActionName;
  waterAction: ActionName;
  shadowAction: ActionName;
  until: number;
  startedAt: number;
  aura: AuraKind;
  auraUntil: number;
  lunge: number;
  dissolve: boolean;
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
  const r = Math.floor(f / COLS);
  const c = f % COLS;
  const dw = FW * scale;
  const dh = FH * scale;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, c * FW, r * FH, FW, FH, cx - dw / 2, by - dh, dw, dh);
  ctx.restore();
}

function drawAuraFx(ctx: CanvasRenderingContext2D, w: number, h: number, aura: AuraKind, t: number) {
  if (aura === "none") return;
  const cx = w * 0.5;
  const cy = h * 0.6;
  ctx.save();
  if (aura === "last_breath") {
    for (let i = 0; i < 10; i++) {
      const x = cx + Math.sin(t * 4.5 + i * 1.9) * (w * 0.34);
      const y = h - (((t * 140 + i * 31) % (h * 0.85)) + 10);
      ctx.fillStyle = i % 2 === 0 ? "rgba(255, 62, 54, 0.52)" : "rgba(255, 168, 42, 0.45)";
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x - 10, y + 10);
      ctx.lineTo(x + 10, y + 10);
      ctx.closePath();
      ctx.fill();
    }
  } else if (aura === "heal") {
    for (let i = 0; i < 10; i++) {
      const x = cx + Math.sin(t * 2.4 + i * 1.6) * (w * 0.32);
      const y = h - (((t * 95 + i * 28) % (h * 0.8)) + 14);
      ctx.fillStyle = "rgba(74, 245, 148, 0.72)";
      ctx.beginPath();
      ctx.arc(x, y, 4 + (i % 3) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (aura === "poison") {
    for (let i = 0; i < 12; i++) {
      const x = cx + Math.cos(t * 2.2 + i * 1.4) * (w * 0.36);
      const y = h - (((t * 78 + i * 26) % (h * 0.78)) + 12);
      ctx.strokeStyle = "rgba(134, 255, 110, 0.8)";
      ctx.fillStyle = "rgba(64, 215, 72, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 5 + (i % 4) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (aura === "double_dmg") {
    ctx.strokeStyle = "rgba(255, 72, 72, 0.88)";
    ctx.lineWidth = 2.5;
    for (let b = 0; b < 3; b++) {
      ctx.beginPath();
      const bx = cx + (b - 1) * (w * 0.24);
      ctx.moveTo(bx, 18);
      for (let s = 1; s <= 5; s++) {
        ctx.lineTo(bx + Math.sin(t * 28 + b * 5 + s * 3) * 18, 18 + (h * 0.75 * s) / 5);
      }
      ctx.stroke();
    }
  } else if (aura === "extra_pack") {
    ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
    ctx.lineWidth = 2;
    for (let k = 0; k < 8; k++) {
      const a = t * 1.8 + (k * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28);
      ctx.lineTo(cx + Math.cos(a) * (w * 0.44), cy + Math.sin(a) * (h * 0.44));
      ctx.stroke();
    }
  } else if (aura === "reflect") {
    ctx.strokeStyle = "rgba(167, 139, 250, 0.88)";
    ctx.fillStyle = "rgba(125, 211, 252, 0.14)";
    ctx.lineWidth = 3;
    const rad = Math.min(w, h) * 0.34;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + t * 0.6;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (aura === "wait") {
    const rad = Math.min(w, h) * 0.3;
    ctx.strokeStyle = "rgba(250, 204, 21, 0.75)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    const a = t * 4.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * rad * 0.85, cy + Math.sin(a) * rad * 0.85);
    ctx.stroke();
  } else if (aura === "tow") {
    ctx.strokeStyle = "rgba(249, 115, 22, 0.9)";
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(12, cy - 16);
    ctx.lineTo(w - 12, cy + 16);
    ctx.stroke();
  }
  ctx.restore();
}

const IDLE_FPS = 6; // Pôvodne 11 snímok/s; útoky a efekty majú pôvodnú rýchlosť.

type MascotBox = { left: number; top: number; width: number; height: number };
type MascotRect = { l: number; t: number; r: number; b: number };

function intersects(a: MascotRect, b: MascotRect): boolean {
  return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
}

function alphaVisible(color: string): boolean {
  if (!color || color === "transparent") return false;
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return true;
  const parts = m[1].split(/[,/]/);
  if (color.includes("/")) return Number.parseFloat(color.split("/")[1]) > 0.05;
  if (parts.length < 4) return true;
  const a = parts[3].trim();
  return (a.endsWith("%") ? Number.parseFloat(a) / 100 : Number.parseFloat(a)) > 0.05;
}

/** Visible game UI to the right of the cabinet. Background decoration is not an obstacle. */
function mascotObstacles(host: HTMLElement, area: MascotRect): MascotRect[] {
  const stage = host.closest<HTMLElement>(".stage");
  if (!stage) return [];
  const out: MascotRect[] = [];
  const rootRect = stage.getBoundingClientRect();

  const visit = (el: Element) => {
    if (el === host || el.matches(".vm-stage, .vm-flyover, .vm-cutin, .vm-mgr-flash, .stage-bg, .bs, script, style, defs")) return;
    const s = getComputedStyle(el);
    if (s.display === "none" || Number(s.opacity) < 0.05) return;

    const r = el.getBoundingClientRect();
    const own: MascotRect = { l: r.left, t: r.top, r: r.right, b: r.bottom };
    const containsHost = el.contains(host);
    const bgLayer = typeof el.className === "string" && /(^|\s)(tier-bg|tier-background|aurora|stage-bg)([-_\s]|$)/.test(el.className);
    if (bgLayer) return;

    if (!containsHost && s.visibility !== "hidden" && s.visibility !== "collapse" && r.width > 1 && r.height > 1 && intersects(own, area)) {
      const control = el.matches("button, a[href], input, select, textarea, [role=button], [role=dialog], [role=progressbar], .board-job.has-job, .chase-ticket");
      const border = (name: "Top" | "Right" | "Bottom" | "Left") =>
        Number.parseFloat(s.getPropertyValue("border-" + name.toLowerCase() + "-width")) > 0 &&
        !["none", "hidden"].includes(s.getPropertyValue("border-" + name.toLowerCase() + "-style")) &&
        alphaVisible(s.getPropertyValue("border-" + name.toLowerCase() + "-color"));
      const panel = alphaVisible(s.backgroundColor) || s.backgroundImage !== "none" || border("Top") || border("Right") || border("Bottom") || border("Left");
      const media = el.matches("img, canvas, video, svg");
      const text = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && Boolean(n.textContent?.trim()));

      // Ignore decorative layers covering almost the entire screen.
      const fullScreen = r.width >= rootRect.width * 0.85 && r.height >= rootRect.height * 0.75 && !control;
      if (!fullScreen) {
        if (control || panel || media) {
          out.push(own);
          // Children can still be ignored when enclosed by a solid panel.
          if (control || panel) return;
        } else if (text) {
          const range = document.createRange();
          range.selectNodeContents(el);
          const tr = range.getBoundingClientRect();
          out.push(tr.width > 0 && tr.height > 0 ? { l: tr.left, t: tr.top, r: tr.right, b: tr.bottom } : own);
        }
      }
    }
    if (el instanceof SVGElement) return;
    for (const child of Array.from(el.children)) visit(child);
  };
  for (const child of Array.from(stage.children)) visit(child);

  // Portaled game panels (outside .stage) should also remain readable.
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("body [role=dialog], body .board-job.has-job, body .chase-ticket"))) {
    if (stage.contains(el) || el.closest(".bs, .vm-stage")) continue;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (r.width > 1 && r.height > 1 && s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) >= 0.05) {
      const own = { l: r.left, t: r.top, r: r.right, b: r.bottom };
      if (intersects(own, area)) out.push(own);
    }
  }
  return out;
}

function locateMascot(host: HTMLElement): MascotBox | null {
  const frame = host.querySelector<HTMLElement>(".mf");
  const fr = frame?.getBoundingClientRect();
  const hr = host.getBoundingClientRect();
  const r = fr && fr.width > 1 && fr.height > 1 ? fr : hr;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const availRight = vw - r.right - 12;
  if (availRight < 150 || r.height < 180) return null;

  const head = document.querySelector<HTMLElement>(".table-head")?.getBoundingClientRect();
  const area: MascotRect = {
    l: r.right + 8,
    t: Math.max(8, head && head.height > 0 ? head.bottom + 6 : 8),
    r: vw - 8,
    b: Math.min(vh - 8, r.bottom + 24),
  };
  if (area.r <= area.l || area.b <= area.t) return null;

  const gap = 8;
  const obstacles = mascotObstacles(host, area).map((o) => ({
    l: o.l - gap, t: o.t - gap, r: o.r + gap, b: o.b + gap,
  }));
  const free = (b: MascotRect) =>
    b.l >= area.l - 1 && b.t >= area.t - 1 && b.r <= area.r + 1 && b.b <= area.b + 1 &&
    !obstacles.some((o) => intersects(b, o));

  // Preserve the original position whenever the desktop has enough free space.
  const originalW = Math.min(310, Math.max(180, Math.floor(availRight - 10)));
  const originalH = Math.min(340, Math.max(200, Math.floor(r.height * 0.62)));
  const original: MascotBox = {
    left: Math.round(r.right + Math.max(10, (availRight - originalW) * 0.35)),
    top: Math.round(r.bottom - originalH - 8),
    width: originalW,
    height: originalH,
  };
  if (availRight >= 170 && free({ l: original.left, t: original.top, r: original.left + original.width, b: original.top + original.height })) return original;

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const ys = [...new Set([
    area.t, area.b,
    ...obstacles.flatMap((o) => [clamp(o.t, area.t, area.b), clamp(o.b, area.t, area.b)]),
  ])].sort((a, b) => a - b);

  let best: MascotBox | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < ys.length; i++) {
    for (let j = i + 1; j < ys.length; j++) {
      const top = ys[i], bottom = ys[j];
      if (bottom - top < 120) continue;
      const blocked = obstacles.filter((o) => o.t < bottom && o.b > top).sort((a, b) => a.l - b.l);
      const segments: [number, number][] = [];
      let cursor = area.l;
      for (const o of blocked) {
        if (o.l > cursor) segments.push([cursor, Math.min(o.l, area.r)]);
        cursor = Math.max(cursor, o.r);
        if (cursor >= area.r) break;
      }
      if (cursor < area.r) segments.push([cursor, area.r]);

      for (const [left, right] of segments) {
        const w0 = Math.min(310, Math.floor(right - left));
        const h0 = Math.min(originalH, Math.floor(bottom - top));
        if (w0 < 140 || h0 < 120) continue;
        const scale = Math.min((w0 * 0.72) / FW, (h0 * 0.76) / FH);
        // Trim unused transparent canvas, while keeping room for the label.
        const w = Math.min(w0, Math.max(160, Math.ceil((scale * FW) / 0.72)));
        const h = Math.min(h0, Math.max(140, Math.ceil((scale * FH) / 0.76)));
        if (w > right - left || h > bottom - top) continue;
        const x = Math.ceil(left + Math.max(0, (right - left - w) * 0.35));
        const y = Math.floor(clamp(r.bottom - h - 8, top, bottom - h));
        const box = { left: x, top: y, width: w, height: h };
        if (!free({ l: x, t: y, r: x + w, b: y + h })) continue;
        const distance = Math.abs(y + h - (r.bottom - 8)) + Math.abs(x - original.left) * 0.25;
        const score = scale * 1000 - distance * 0.025;
        if (score > bestScore) {
          bestScore = score;
          best = box;
        }
      }
    }
  }
  return best;
}

export default function VersusMascotStage({ duel, mode, hit, effectCue, queueWait }: VersusMascotProps) {
  const safe = reducedMotion() || gfxSafe();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [box, setBox] = useState<MascotBox | null>(null);
  const boxRef = useRef<MascotBox | null>(null);
  const [cutin, setCutin] = useState<CutinSpec | null>(null);
  const [flyover, setFlyover] = useState<FlyoverSpec | null>(null);
  const [mgrFlash, setMgrFlash] = useState<MgrFlashSpec | null>(null);
  const [tagText, setTagText] = useState<string>("DYNAMICKÝ KOLEKTÍV");
  const seqRef = useRef(0);
  const lastLbRef = useRef(false);
  const cutinTimer = useRef<number | null>(null);
  const flyTimer = useRef<number | null>(null);
  const mgrTimer = useRef<number | null>(null);

  const animRef = useRef<AnimState>({
    mainAction: "idle",
    waterAction: "idle",
    shadowAction: "idle",
    until: 0,
    startedAt: 0,
    aura: "none",
    auraUntil: 0,
    lunge: 0,
    dissolve: false,
  });

  const mySeat = duel.seats[duel.me];
  const inLastBreath = isLastBreath(mySeat?.hp, mySeat?.maxHp);

  function triggerCutin(kind: CutinKind) {
    if (safe) return;
    const meta = CUTIN_META[kind];
    seqRef.current += 1;
    const id = seqRef.current;
    setCutin({ id, kind, ...meta });
    if (cutinTimer.current != null) window.clearTimeout(cutinTimer.current);
    cutinTimer.current = window.setTimeout(() => {
      setCutin((cur) => (cur && cur.id === id ? null : cur));
    }, meta.durationMs + 40);
  }

  function triggerFlyover(variant: Variant, action: ActionName) {
    if (safe || (mode === "pc" && boxRef.current)) return;
    seqRef.current += 1;
    const id = seqRef.current;
    setFlyover({ id, variant, action });
    if (flyTimer.current != null) window.clearTimeout(flyTimer.current);
    flyTimer.current = window.setTimeout(() => {
      setFlyover((cur) => (cur && cur.id === id ? null : cur));
    }, 760);
  }

  function triggerMgrFlash(text: string, tow: boolean) {
    if (safe) return;
    seqRef.current += 1;
    const id = seqRef.current;
    setMgrFlash({ id, text, tow });
    if (mgrTimer.current != null) window.clearTimeout(mgrTimer.current);
    mgrTimer.current = window.setTimeout(() => {
      setMgrFlash((cur) => (cur && cur.id === id ? null : cur));
    }, 760);
  }

  function playAction(
    mainAction: ActionName,
    waterAction: ActionName,
    shadowAction: ActionName,
    ms: number,
    aura: AuraKind = "none",
    lunge = 0,
    dissolve = false,
  ) {
    const now = performance.now();
    // Pre-fetch needed sheets lazily on demand
    getSheet("main", mainAction);
    getSheet("water", waterAction);
    getSheet("shadow", shadowAction);
    animRef.current = {
      mainAction,
      waterAction,
      shadowAction,
      startedAt: now,
      until: now + ms,
      aura,
      auraUntil: aura !== "none" ? now + Math.max(ms, 1200) : 0,
      lunge,
      dissolve,
    };
  }

  // Lazy-load idle sheets only when Versus is active
  useEffect(() => {
    getSheet("main", "idle");
    getSheet("water", "idle");
    getSheet("shadow", "idle");
  }, []);

  // Measure free space strictly to the RIGHT of the cabinet; never shrink or shift the slot machine.
  useEffect(() => {
    const update = (next: MascotBox | null) => {
      const prev = boxRef.current;
      if (prev === next || (prev && next && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.height === next.height)) return;
      boxRef.current = next;
      setBox(next);
    };
    if (mode !== "pc") {
      update(null);
      return;
    }
    const ro = new ResizeObserver(() => measure());
    let observed: HTMLElement | null = null;
    function measure() {
      const host = document.querySelector<HTMLElement>(".reel-host");
      if (host !== observed) {
        if (observed) ro.unobserve(observed);
        observed = host;
        if (host) ro.observe(host);
      }
      if (!host) {
        update(null);
        return;
      }
      if (host.closest(".stage.is-shake") && boxRef.current && boxRef.current.left >= host.getBoundingClientRect().right) return;
      update(locateMascot(host));
    }
    measure();
    const timer = window.setInterval(measure, 400);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [mode]);

  // React to Last Breath entry (<25% HP)
  useEffect(() => {
    if (inLastBreath && !lastLbRef.current && duel.phase === "play") {
      lastLbRef.current = true;
      setTagText("POSLEDNÝ DYCH +15 %");
      playAction("special", "idle", "idle", 1100, "last_breath");
      triggerCutin("last_breath");
    } else if (!inLastBreath) {
      lastLbRef.current = false;
    }
  }, [inLastBreath, duel.phase]);

  // React to HP hits (attack, brutal, crit, lastBreath, block/hit, KO, managerFlash, PIKER PARKER tow)
  useEffect(() => {
    if (!hit) return;
    const mine = hit.attacker === duel.me;
    const ratio = hit.targetMaxHp > 0 ? hit.damage / hit.targetMaxHp : 0;
    const isBrutal = hit.severity === "brutal" || ratio >= 0.25;
    const isFinish = hit.severity === "finish" || hit.targetHpAfter <= 0;

    if (mine) {
      if (isFinish) {
        setTagText("FATALITY · K.O.!");
        playAction("victory", "victory_b", "victory_b", 2200, "extra_pack");
        triggerCutin("ko");
      } else if (hit.crit) {
        setTagText("KRITICKÝ ZÁSAH ×1.5");
        playAction("attack", "attack", "attack", 1000, "double_dmg", 18);
        triggerCutin("crit");
      } else if (isBrutal) {
        setTagText("BRUTAL HIT!");
        playAction("special", "attack", "attack", 1100, "extra_pack", 16);
        triggerCutin("brutal");
      } else if (hit.lastBreath) {
        setTagText("POSLEDNÝ DYCH +15 %");
        playAction("special", "attack", "idle", 1000, "last_breath", 14);
        triggerCutin("last_breath");
      } else if (hit.severity === "heavy") {
        setTagText("SILNÝ ZÁSAH · KOMBO");
        playAction("attack", "attack", "idle", 900, "none", 14);
        triggerFlyover("water", "attack");
      } else {
        setTagText("ZÁSAH!");
        playAction("attack", "idle", "idle", 780, "none", 10);
        triggerFlyover("main", "attack");
      }

      // Manager passive proc / PIKER PARKER tow — STRICTLY non-modal flash (Magda never triggers)
      if (hit.towed) {
        playAction("attack", "idle", "attack", 950, "tow", 12);
        triggerMgrFlash("PIKER PARKER · ODTIAHOL −1 KS", true);
        triggerFlyover("shadow", "attack");
      } else if (hit.managerFlash && hit.managerFlash !== "magda") {
        triggerMgrFlash("PASÍVNY BLESK MANAŽÉRA", false);
      }
    } else {
      // Opponent hit us -> KO / reflect block / hit recoil
      const hasReflect = (mySeat?.fx?.reflectLeft ?? 0) > 0;
      if (isFinish) {
        setTagText("K.O.");
        playAction("ko", "idle", "idle", 2600, "none", 0, true);
        triggerCutin("ko");
      } else if (hasReflect) {
        setTagText("BLOK · ODRAZ");
        playAction("block", "block", "block", 950, "reflect");
        triggerFlyover("water", "block");
      } else {
        setTagText("ZÁSAH OD SÚPERA");
        playAction("hit", "block", "block", 850, "none", -10);
      }
    }
  }, [hit?.key]);

  // React to 4KA Versus effects
  useEffect(() => {
    if (!effectCue) return;
    const eff: VersusEffectId = effectCue.effect;
    if (eff === "double_dmg") {
      setTagText("4KA · 2× DAMAGE");
      playAction("attack", "attack", "attack", 1100, "double_dmg");
      triggerCutin("double_dmg");
    } else if (eff === "extra_pack") {
      setTagText("4KA · +1 BALÍK");
      playAction("victory", "victory_b", "victory_b", 1100, "extra_pack");
      triggerCutin("extra_pack");
    } else if (eff === "poison") {
      setTagText("4KA · TOLUÉN POISON");
      playAction("special", "idle", "attack", 1150, "poison");
      triggerCutin("poison");
    } else if (eff === "reflect") {
      setTagText("VIEŠ KTO SOM?");
      playAction("block", "block", "block", 1150, "reflect");
      triggerCutin("reflect");
    }
  }, [effectCue?.key]);

  // React to Queue Wait (15/15 full)
  useEffect(() => {
    if (queueWait <= 0) return;
    setTagText("ČAKAJ · FRONTA 15/15");
    playAction("special", "idle", "idle", 1200, "wait");
  }, [queueWait]);

  // Subscribe to Versus Heal events
  useEffect(() => {
    return subscribeVersusFx((fx) => {
      if (fx.kind !== "heal") return;
      setTagText(`LIEČENIE +${Math.round(fx.hp)} HP`);
      playAction("special", "idle", "idle", 1050, "heal");
      triggerFlyover("water", "idle");
    });
  }, [mode, safe]);

  // Optional demo trigger hook for deterministic preview & QA verification
  useEffect(() => {
    const onDemo = (e: Event) => {
      const detail = (e as CustomEvent<{ kind?: string }>).detail ?? {};
      const k = detail.kind;
      if (k === "crit" || k === "brutal" || k === "last_breath" || k === "ko" || k === "double_dmg" || k === "extra_pack" || k === "poison" || k === "reflect") {
        triggerCutin(k);
        if (k === "poison") playAction("special", "idle", "attack", 1400, "poison");
        else if (k === "reflect") playAction("block", "block", "block", 1400, "reflect");
        else if (k === "ko") playAction("ko", "idle", "idle", 2200, "none", 0, true);
        else playAction("attack", "attack", "attack", 1400, k === "last_breath" ? "last_breath" : "double_dmg", 14);
      } else if (k === "tow") {
        triggerMgrFlash("PIKER PARKER · ODTIAHOL −1 KS", true);
        playAction("attack", "idle", "attack", 1200, "tow", 12);
        triggerFlyover("shadow", "attack");
      } else if (k === "heal") {
        setTagText("LIEČENIE +25 %");
        playAction("special", "idle", "idle", 1200, "heal");
        triggerFlyover("water", "idle");
      }
    };
    window.addEventListener("parkizmus:mascot-demo", onDemo);
    return () => window.removeEventListener("parkizmus:mascot-demo", onDemo);
  }, [mode, safe]);

  // Canvas animation loop for PC side stage
  useEffect(() => {
    if (!box) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);

    let raf = 0;
    const render = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, box.width, box.height);

      const st = animRef.current;
      const active = now < st.until;
      const mAct: ActionName = active ? st.mainAction : "idle";
      const wAct: ActionName = active ? st.waterAction : "idle";
      const sAct: ActionName = active ? st.shadowAction : "idle";
      const aura: AuraKind = now < st.auraUntil ? st.aura : inLastBreath ? "last_breath" : "none";

      const t = now * 0.001;
      const fps = mAct === "idle" || mAct === "block" || mAct === "victory" || mAct === "ko" ? 12 : 15;
      const fMain = safe ? 0 : active ? Math.min(FRAMES - 1, Math.floor(((now - st.startedAt) / 1000) * fps)) : Math.floor(t * IDLE_FPS) % FRAMES;
      const fClone = safe ? 0 : active ? fMain : Math.floor(t * IDLE_FPS + 4) % FRAMES;
      const fWater = safe ? 0 : active && wAct === "idle" ? Math.floor(t * IDLE_FPS + 4) % FRAMES : fClone;
      const fShadow = safe ? 0 : active && sAct === "idle" ? Math.floor(t * IDLE_FPS + 4) % FRAMES : fClone;

      const prog = active ? Math.min(1, (now - st.startedAt) / Math.max(1, st.until - st.startedAt)) : 0;
      const lungePx = safe || !active ? 0 : Math.sin(prog * Math.PI) * st.lunge;
      const cloneAlpha = active && st.dissolve ? Math.max(0, 0.85 * (1 - prog * 1.6)) : 0.86;

      // Ground energy glow
      const baseY = box.height - 22;
      const grad = ctx.createRadialGradient(box.width * 0.5, baseY - 6, 8, box.width * 0.5, baseY - 6, box.width * 0.44);
      grad.addColorStop(0, inLastBreath ? "rgba(255, 72, 72, 0.42)" : "rgba(56, 178, 255, 0.36)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(box.width * 0.5, baseY - 4, box.width * 0.44, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      if (!safe) drawAuraFx(ctx, box.width, box.height, aura, t);

      const scaleMain = Math.min((box.width * 0.72) / FW, (box.height * 0.76) / FH);
      const scaleClone = scaleMain * 0.78;

      // Water Clone (left back) + Shadow Clone (right back) + Main Fighter (front center)
      drawFrame(ctx, getSheet("water", wAct), fWater, box.width * 0.25 + lungePx * 0.6, baseY - 8, scaleClone, cloneAlpha);
      drawFrame(ctx, getSheet("shadow", sAct), fShadow, box.width * 0.75 - lungePx * 0.4, baseY - 8, scaleClone, cloneAlpha);
      drawFrame(ctx, getSheet("main", mAct), fMain, box.width * 0.5 + lungePx, baseY, scaleMain, 1);

      if (!safe) raf = window.requestAnimationFrame(render);
    };

    raf = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(raf);
  }, [box, safe, inLastBreath]);

  return (
    <>
      {box ? (
        <aside
          className="vm-stage"
          aria-hidden="true"
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        >
          <canvas ref={canvasRef} className="vm-stage-canvas" />
          <span className={"vm-stage-tag" + (inLastBreath ? " is-lb" : queueWait > 0 ? " is-wait" : "")}>
            {tagText}
          </span>
        </aside>
      ) : null}

      {flyover && !safe ? (
        <div className="vm-flyover" aria-hidden="true">
          <div
            key={flyover.id}
            className={`vm-flyover-sprite is-${flyover.variant}`}
            style={{
              backgroundImage: `url(${sheetUrl(flyover.variant, flyover.action)})`,
              backgroundPosition: "33.33% 33.33%",
            }}
          />
        </div>
      ) : null}

      {mgrFlash && !safe ? (
        <div key={mgrFlash.id} className={"vm-mgr-flash" + (mgrFlash.tow ? " is-tow" : "")} role="status" aria-live="polite">
          <span>⚡</span>
          <span>{mgrFlash.text}</span>
        </div>
      ) : null}

      {cutin && !safe ? (
        <div className="vm-cutin" aria-live="polite">
          <div className="vm-cutin-impact" aria-hidden="true" />
          <div
            key={cutin.id}
            className="vm-cutin-band"
            role="button"
            tabIndex={0}
            aria-label={`${cutin.title} — ťukni pre preskočenie`}
            onClick={() => setCutin(null)}
            onKeyDown={(e) => {
              if (e.key === "Escape" || e.key === "Enter" || e.key === " ") setCutin(null);
            }}
            style={
              {
                "--vm-accent": cutin.accent,
                "--vm-glow": cutin.glow,
                "--vm-dur": `${cutin.durationMs}ms`,
              } as CSSProperties
            }
          >
            <img className="vm-cutin-img" src={cutin.img} alt="" decoding="async" draggable={false} />
            <div className="vm-cutin-vignette" aria-hidden="true" />
            <div className="vm-cutin-text">
              <p className="vm-cutin-title">{cutin.title}</p>
              <p className="vm-cutin-sub">{cutin.sub}</p>
            </div>
            <span className="vm-cutin-skip">ŤUKNI · PRESKOČIŤ</span>
          </div>
        </div>
      ) : null}
    </>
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
      const fi = safe ? (outcome === "loss" ? FRAMES - 1 : 6) : Math.min(FRAMES - 1, Math.floor(elapsed * 10));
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
        <b>{outcome === "win" ? "DYNAMICKÝ KOLEKTÍV · VÍŤAZSTVO!" : outcome === "loss" ? "DYNAMICKÝ KOLEKTÍV · K.O." : "DYNAMICKÝ KOLEKTÍV · REMÍZA"}</b>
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

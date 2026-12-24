import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatMoney } from "@/lib/slot/format";
import { MIRROR_MS, ripTimes, shownStash, type FttbRipFx, type MirrorFx } from "@/lib/slot/fttb-rip";
import "./fttb-rip.css";

/**
 * 1-FTTB pot of the header: the shown pot is the shared pool plus the player's own stash (PRÍPLATOK / ECHO EXEKÚCIA take).
 * The stash is raised only when the ripped packet lands, to the cent: pot after = pot before + rip.amount.
 */
export function useFttbPot(pending: number, rip: FttbRipFx | null, reduced: boolean) {
  const [landed, setLanded] = useState(0);
  const [pulse, setPulse] = useState<{ key: number; amount: number; cls: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const onLand = useCallback(
    (r: FttbRipFx) => {
      setLanded(r.id);
      setPulse({ key: r.id, amount: r.amount, cls: reduced ? "is-flash" : "is-stuffed" });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setPulse(null), 2400);
    },
    [reduced],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // The swell class is state (not a DOM tweak), so a re-render of the pot row cannot wipe it.
  return { stash: shownStash(pending, rip, landed), pulse, onLand, potClass: pulse ? pulse.cls : "" };
}

/** Keeps a centred fixed plate fully inside the viewport (it is positioned by its centre x). */
function useKeepInside(ref: React.RefObject<HTMLDivElement | null>, x: number | undefined, dep: unknown) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || x == null) return;
    const w = el.getBoundingClientRect().width;
    el.style.left = Math.min(Math.max(x, w / 2 + 6), window.innerWidth - w / 2 - 6) + "px";
  }, [ref, x, dep]);
}

const POT = "[data-fttb-pot]";
const SRC = "[data-win-src]";

function centre(el: Element | null): { x: number; y: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 && r.height <= 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * The rip: the stolen amount is torn out of the win readout (tug + glowing badge "−X,XX € → 1-FTTB"), flies in an arc into the
 * real rect of the 1-FTTB pot, and on impact the pot swells (useFttbPot raises the number and shows "+X,XX €").
 * reduced motion: no flight, the badge flashes at the win and the pot flashes with the exact "+X,XX €".
 */
export function FttbRipLayer({ rip, reduced, onLand, potLabel = "1-FTTB" }: { rip: FttbRipFx | null; reduced: boolean; onLand: (r: FttbRipFx) => void; potLabel?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const landRef = useRef(onLand);
  landRef.current = onLand;
  // ULT-106: portál až po mount; server aj prvý klientský render = null (bez hydration #418).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useLayoutEffect(() => {
    const root = host.current;
    if (!rip || !root || typeof document === "undefined") return;
    const t = ripTimes(rip.scale);
    const src = document.querySelector<HTMLElement>(SRC);
    const pot = document.querySelector<HTMLElement>(POT);
    const from = centre(src) ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const to = centre(pot);
    const timers: number[] = [];
    const anims: Animation[] = [];
    const nodes: HTMLElement[] = [];
    const mk = (cls: string, text = "") => {
      const el = document.createElement("div");
      el.className = cls;
      el.textContent = text;
      root.appendChild(el);
      nodes.push(el);
      return el;
    };
    const land = () => landRef.current(rip);
    src?.classList.add("is-ripped");
    timers.push(window.setTimeout(() => src?.classList.remove("is-ripped"), t.tug + 260));
    const badge = mk("fttb-rip-badge", "−" + formatMoney(rip.amount) + " → " + potLabel);
    badge.style.left = from.x + "px";
    badge.style.top = from.y + "px";
    if (rip.scale <= 0.01 || !to) {
      badge.style.opacity = "0";
      timers.push(window.setTimeout(land, 0));
    } else if (reduced) {
      badge.classList.add("is-still");
      timers.push(window.setTimeout(land, Math.min(500, t.fly)));
      timers.push(window.setTimeout(() => (badge.style.opacity = "0"), Math.max(700, t.end)));
    } else {
      // Tug: the win readout jolts while the badge swells out of it.
      anims.push(src?.animate?.([{ transform: "translateX(0)" }, { transform: "translateX(-5px) rotate(-1.2deg)" }, { transform: "translateX(5px) rotate(1deg)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }], { duration: Math.max(60, t.tug) }) as Animation);
      // Arc path (quadratic bezier through a control point above both ends), sampled into keyframes.
      const cx = (from.x + to.x) / 2;
      const cy = Math.min(from.y, to.y) - Math.max(60, Math.abs(from.y - to.y) * 0.5);
      const at = (u: number) => ({
        x: (1 - u) * (1 - u) * from.x + 2 * (1 - u) * u * cx + u * u * to.x,
        y: (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * cy + u * u * to.y,
      });
      const total = Math.max(1, t.fly);
      const tugF = t.tug / total;
      const steps = 14;
      const frames: Keyframe[] = [
        { offset: 0, transform: "translate(-50%, -50%) scale(0.5)", opacity: 0 },
        { offset: Math.max(0.01, tugF * 0.6), transform: "translate(-50%, -50%) scale(1.25)", opacity: 1 },
        { offset: tugF, transform: "translate(-50%, -50%) scale(1.1)", opacity: 1 },
      ];
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const p = at(u * u * (3 - 2 * u));
        frames.push({
          offset: tugF + (1 - tugF) * u,
          transform: "translate(calc(-50% + " + (p.x - from.x).toFixed(1) + "px), calc(-50% + " + (p.y - from.y).toFixed(1) + "px)) scale(" + (1.1 - 0.55 * u).toFixed(2) + ")",
          opacity: u > 0.92 ? 0 : 1,
        });
      }
      anims.push(badge.animate(frames, { duration: total, fill: "forwards", easing: "linear" }));
      // Sparks trail the packet along the same arc.
      for (let i = 0; i < 10; i++) {
        const sp = mk("fttb-rip-spark");
        sp.style.left = from.x + "px";
        sp.style.top = from.y + "px";
        const jitter = (i % 2 ? 1 : -1) * (6 + (i % 5) * 4);
        const kf: Keyframe[] = [{ offset: 0, opacity: 0, transform: "translate(-50%, -50%) scale(0.4)" }];
        for (let j = 1; j <= 8; j++) {
          const u = Math.max(0, j / 8 - 0.06 * (i % 4));
          const p = at(u * u * (3 - 2 * u));
          kf.push({
            offset: tugF + (1 - tugF) * (j / 8),
            opacity: j === 8 ? 0 : 0.85,
            transform: "translate(calc(-50% + " + (p.x - from.x + jitter).toFixed(1) + "px), calc(-50% + " + (p.y - from.y + jitter * 0.6).toFixed(1) + "px)) scale(" + (0.9 - j * 0.07).toFixed(2) + ")",
          });
        }
        anims.push(sp.animate(kf, { duration: total + i * 28, delay: i * 16, fill: "forwards", easing: "linear" }));
      }
      timers.push(window.setTimeout(land, t.fly));
    }
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      anims.forEach((a) => a?.cancel?.());
      nodes.forEach((n) => n.remove());
      src?.classList.remove("is-ripped");
    };
  }, [rip, reduced]);

  if (!mounted) return null;
  return createPortal(<div ref={host} className="fttb-rip-layer" aria-hidden="true" />, document.body);
}

/** The delta chip floating on the 1-FTTB pot after the impact: "+X,XX €". */
export function FttbDelta({ pulse }: { pulse: { key: number; amount: number; cls: string } | null }) {
  if (!pulse) return null;
  return (
    <i key={pulse.key} className="jp-delta" role="status">
      +{formatMoney(pulse.amount)}
    </i>
  );
}

/**
 * Persistent pill while a ZRKADLO waits for the next win: fixed next to the win readout (the carton chip can sit under
 * neighbouring cards on a phone). Plain Slovak: what it will add. Hidden while the payout callout shows.
 */
export function MirrorArmed({ mirror, hidden }: { mirror: number; hidden: boolean }) {
  const [pos, setPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useKeepInside(box, pos?.x, mirror);
  useLayoutEffect(() => {
    if (mirror <= 0 || typeof document === "undefined") {
      setPos(null);
      return;
    }
    const place = () => {
      const r = document.querySelector<HTMLElement>(SRC)?.getBoundingClientRect();
      if (!r) return setPos(null);
      const below = r.top < 90;
      setPos({ x: Math.min(window.innerWidth - 8, Math.max(8, r.left + r.width / 2)), y: below ? r.bottom + 4 : r.top - 4, below });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [mirror]);
  if (mirror <= 0 || hidden || !pos || typeof document === "undefined") return null;
  const n = String(Math.round(mirror * 100) / 100).replace(".", ",");
  return createPortal(
    <div ref={box} className={"mirror-armed" + (pos.below ? " is-below" : "")} style={{ left: pos.x, top: pos.y }} role="status" title="ZRKADLO čaká na najbližšiu výhru: pripočíta sa k súčtu plechoviek.">
      <b>ZRKADLO +{n}× čaká</b>
      <small>na ďalšiu výhru pridá +{n}× k súčtu plechoviek</small>
    </div>,
    document.body,
  );
}

/**
 * ZRKADLO callout: when the stored mirror pays, a glass "mirror" plate right by the win readout shows the exact breakdown
 * (spin win + ZRKADLO = total). Fixed to the win readout, never moves layout. reduced motion: plain fade, no sweep.
 */
export function MirrorCallout({ fx, reduced, hidden = false }: { fx: MirrorFx | null; reduced: boolean; hidden?: boolean }) {
  const [pos, setPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useKeepInside(box, pos?.x, fx?.id);
  useLayoutEffect(() => {
    if (!fx || typeof document === "undefined") {
      setPos(null);
      return;
    }
    const src = document.querySelector<HTMLElement>(SRC);
    const r = src?.getBoundingClientRect();
    if (!r) {
      setPos({ x: window.innerWidth / 2, y: window.innerHeight / 2, below: false });
      return;
    }
    const below = r.top < 90;
    setPos({ x: Math.min(window.innerWidth - 8, Math.max(8, r.left + r.width / 2)), y: below ? r.bottom + 6 : r.top - 6, below });
  }, [fx]);
  if (!fx || hidden || !pos || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={box}
      key={fx.id}
      className={"mirror-callout" + (reduced ? " is-reduced" : "") + (pos.below ? " is-below" : "")}
      style={{ left: pos.x, top: pos.y, animationDuration: MIRROR_MS + "ms" }}
      role="status"
      aria-label={"ZRKADLO pridalo " + formatMoney(fx.amount)}
    >
      <b>ZRKADLO +{formatMoney(fx.amount)}</b>
      <small>
        {formatMoney(fx.base)} + {formatMoney(fx.amount)} = {formatMoney(fx.total)} · +{String(Math.round(fx.used * 100) / 100).replace(".", ",")}× k súčtu
      </small>
      <span className="mirror-sheen" aria-hidden="true" />
    </div>,
    document.body,
  );
}

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { tierBgSrc, type TierBgOrient } from "@/lib/slot/tier-bg";

/**
 * ULT-35: vrstvy pozadia podľa tieru nad pôvodnou garážou (.stage-bg). Pri zmene tieru sa nové pozadie
 * plynule prelína (crossfade); staré vrstvy sa po prelínaní odstránia. Obrázok sa najprv dekóduje,
 * aby prelínanie nezačalo na prázdnej vrstve. prefers-reduced-motion: výmena bez prelínania (CSS).
 */
interface Layer {
  key: string;
  src: string;
  on: boolean;
}

const FADE_MS = 1100;

export function TierBackground({ tierIndex, orient, active }: { tierIndex: number; orient: TierBgOrient; active: boolean }) {
  const src = tierBgSrc(tierIndex, orient);
  const [layers, setLayers] = useState<Layer[]>([]);
  const seq = useRef(0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const img = new Image();
    img.src = src;
    const ready = typeof img.decode === "function" ? img.decode().catch(() => undefined) : Promise.resolve();
    void ready.then(() => {
      if (cancelled) return;
      seq.current += 1;
      const key = src + "#" + seq.current;
      setLayers((prev) => {
        if (prev.length && prev[prev.length - 1]!.src === src) return prev;
        return [...prev.map((l) => ({ ...l })), { key, src, on: prev.length === 0 }];
      });
      // ďalší frame: nová vrstva sa zapne a spustí prechod opacity
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (cancelled) return;
          setLayers((prev) => prev.map((l) => (l.key === key ? { ...l, on: true } : l)));
        }),
      );
      window.setTimeout(() => {
        if (cancelled) return;
        setLayers((prev) => {
          const i = prev.findIndex((l) => l.key === key);
          return i > 0 ? prev.slice(i) : prev;
        });
      }, FADE_MS + 120);
    });
    return () => {
      cancelled = true;
    };
  }, [src, active]);

  // Predohrať pozadie susedného vyššieho tieru, aby bol prechod po postupe okamžitý.
  useEffect(() => {
    if (!active) return;
    const next = tierBgSrc(tierIndex + 1, orient);
    if (next === src) return;
    const t = window.setTimeout(() => {
      const img = new Image();
      img.src = next;
    }, 4000);
    return () => window.clearTimeout(t);
  }, [src, tierIndex, orient, active]);

  if (!layers.length) return null;
  return (
    <div className="tier-bg" aria-hidden="true" data-tier={tierIndex + 1}>
      {layers.map((l) => (
        <i key={l.key} className={"tier-bg-layer" + (l.on ? " is-on" : "")} style={{ backgroundImage: 'url("' + l.src + '")' } as CSSProperties} />
      ))}
      <i className="tier-bg-shade" />
    </div>
  );
}

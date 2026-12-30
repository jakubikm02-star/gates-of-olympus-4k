import { useEffect, useState, type CSSProperties } from "react";
import {
  frameDivisionLook,
  frameMoves,
  frameTier,
  MACHINE_AI_MOBILE_Q,
  machineAiSrc,
  machineFrameSrc,
  machineTileSrc,
  RANK_HALO_SRC,
  rankFrameSrc,
} from "@/lib/slot/rank-frames";

/** Sheets already decoded (or failed) this session, so a rank change / remount never flashes the SVG cabinet. */
const aiState = new Map<string, "ok" | "fail">();

/**
 * Loads the rank's AI 9-slice sheet (the size the CSS will pick). Until it is decoded, or if it fails,
 * the SVG cabinet stays on screen.
 */
function useAiSheet(id: string): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const src = machineAiSrc(id, window.matchMedia(MACHINE_AI_MOBILE_Q).matches ? "m" : "hi");
    const known = aiState.get(src);
    if (known) {
      setOk(known === "ok");
      return;
    }
    setOk(false);
    let live = true;
    const img = new Image();
    img.decoding = "async";
    const done = (state: "ok" | "fail") => {
      aiState.set(src, state);
      if (live) setOk(state === "ok");
    };
    img.onload = () => {
      // decode off the main thread before the swap; a failing decode() still means a usable image
      (img.decode ? img.decode() : Promise.resolve()).then(() => done("ok"), () => done("ok"));
    };
    img.onerror = () => done("fail");
    img.src = src;
    return () => {
      live = false;
    };
  }, [id]);
  return ok;
}

/** Pause every cabinet animation while the tab / PWA is in the background. */
function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const apply = () => setHidden(document.visibilityState === "hidden");
    apply();
    document.addEventListener("visibilitychange", apply);
    return () => document.removeEventListener("visibilitychange", apply);
  }, []);
  return hidden;
}

/**
 * Rank-themed cabinet around the 6×5 reels, built from the rank's own objects:
 * a hero object in each corner and a chain of linked objects along each side
 * (SVG tiles from scripts/gen-machine-frames.mjs). Paints only the bezel ring,
 * so no symbol is covered and the reel box never changes size.
 * Every animated layer lives in `.mf-live`, which is masked to the bezel ring.
 * Hooks for the bonus visualizer: see src/machine-frames.css header.
 */
export function MachineFrame({ id, division = 0, vsLightning = false }: { id: string; division?: number; vsLightning?: boolean }) {
  const tier = frameTier(id);
  const moving = frameMoves(id);
  const lit = division > 0 ? 5 - division : 0;
  const ai = useAiSheet(id);
  const hidden = usePageHidden();
  const look = frameDivisionLook(id, division);
  const style = {
    ["--mf-corner" as string]: `url("${machineFrameSrc(id, division)}")`,
    ["--mf-h" as string]: `url("${machineTileSrc(id, division, "h")}")`,
    ["--mf-v" as string]: `url("${machineTileSrc(id, division, "v")}")`,
    ["--mai-src" as string]: `url("${machineAiSrc(id, "hi")}")`,
    ["--mai-src-m" as string]: `url("${machineAiSrc(id, "m")}")`,
    ["--mai-sat" as string]: String(look.sat),
    ["--mai-bri" as string]: String(look.bri),
    ["--mai-glow" as string]: String(look.glow),
  } as CSSProperties;
  return (
    <div
      className={`mf mf-${id} mf-${tier} mf-l${lit || "m"}${ai ? " is-ai" : ""}${vsLightning ? " is-vs-lightning" : ""}`}
      data-rank={id}
      data-tier={division || "m"}
      data-hidden={hidden ? "" : undefined}
      style={style}
      aria-hidden="true"
    >
      {ai ? <AiCabinet tier={tier} /> : null}
      <i className="mf-rim" />
      {moving && tier !== "lux" ? (
        <span className="mf-live mf-under">
          <i className="mf-glow" />
        </span>
      ) : null}
      <i className="mf-side mf-top" />
      <i className="mf-side mf-bot" />
      <i className="mf-side mf-l" />
      <i className="mf-side mf-r" />
      <i className="mf-lip" />
      {vsLightning ? (
        <span className="mf-vs-bolts" aria-hidden="true">
          <svg className="mf-bolt-svg mf-bolt-top" viewBox="0 0 400 24" preserveAspectRatio="none">
            <path className="mf-bolt-glow" d="M0 12 L24 6 L42 18 L68 5 L92 16 L120 7 L148 19 L174 6 L204 17 L232 5 L260 18 L288 7 L316 16 L346 5 L374 17 L400 11" />
            <path className="mf-bolt-core" d="M0 12 L24 6 L42 18 L68 5 L92 16 L120 7 L148 19 L174 6 L204 17 L232 5 L260 18 L288 7 L316 16 L346 5 L374 17 L400 11" />
          </svg>
          <svg className="mf-bolt-svg mf-bolt-bot" viewBox="0 0 400 24" preserveAspectRatio="none">
            <path className="mf-bolt-glow" d="M0 13 L28 19 L54 6 L82 17 L110 5 L138 18 L166 7 L198 19 L226 6 L254 17 L284 5 L312 18 L342 7 L370 18 L400 12" />
            <path className="mf-bolt-core" d="M0 13 L28 19 L54 6 L82 17 L110 5 L138 18 L166 7 L198 19 L226 6 L254 17 L284 5 L312 18 L342 7 L370 18 L400 12" />
          </svg>
          <svg className="mf-bolt-svg mf-bolt-l" viewBox="0 0 24 320" preserveAspectRatio="none">
            <path className="mf-bolt-glow" d="M12 0 L6 24 L18 48 L5 74 L17 102 L7 130 L19 160 L6 188 L18 218 L5 246 L17 278 L11 320" />
            <path className="mf-bolt-core" d="M12 0 L6 24 L18 48 L5 74 L17 102 L7 130 L19 160 L6 188 L18 218 L5 246 L17 278 L11 320" />
          </svg>
          <svg className="mf-bolt-svg mf-bolt-r" viewBox="0 0 24 320" preserveAspectRatio="none">
            <path className="mf-bolt-glow" d="M12 0 L18 28 L6 54 L19 82 L7 112 L18 142 L5 172 L19 202 L7 232 L18 264 L6 292 L12 320" />
            <path className="mf-bolt-core" d="M12 0 L18 28 L6 54 L19 82 L7 112 L18 142 L5 172 L19 202 L7 232 L18 264 L6 292 L12 320" />
          </svg>
        </span>
      ) : null}
      {moving ? (
        <span className="mf-live">
          <i className="mf-sweep mf-top" />
          <i className="mf-sweep mf-bot" />
          {tier === "elite" ? (
            <>
              <i className="mf-wave mf-nw" />
              <i className="mf-wave mf-se" />
            </>
          ) : null}
          {tier === "apex" ? (
            <>
              <i className="mf-lane mf-l">
                <b />
                <b />
                <b />
                <b />
              </i>
              <i className="mf-lane mf-r">
                <b />
                <b />
                <b />
                <b />
              </i>
            </>
          ) : null}
        </span>
      ) : null}
      <i className="mf-c mf-nw" />
      <i className="mf-c mf-ne" />
      <i className="mf-c mf-sw" />
      <i className="mf-c mf-se" />
      <i className="mf-crest">
        {tier === "apex" ? <img className="mf-halo" src={RANK_HALO_SRC} alt="" draggable={false} /> : null}
        <img src={rankFrameSrc(id, division)} alt="" draggable={false} decoding="async" />
      </i>
      <i className="mf-tier">
        {lit ? [1, 2, 3, 4].map((n) => <b key={n} className={n <= lit ? "on" : ""} />) : <b className="on is-m" />}
      </i>
    </div>
  );
}

/**
 * AI raster cabinet: one 9-slice border-image (corners keep their shape, straight bands repeat),
 * plus tier motion on cheap layers (transform / opacity only). See src/machine-ai-frames.css.
 */
function AiCabinet({ tier }: { tier: string }) {
  const corners = ["nw", "ne", "sw", "se"] as const;
  return (
    <>
      <i className="mai-back" />
      {tier === "elite" || tier === "apex" ? <i className="mai-halo" /> : null}
      <i className="mai-img" />
      <span className="mai-fx mai-shape">
        <i className="mai-sweep" />
        {tier === "elite" || tier === "apex" ? <i className="mai-tint" /> : null}
      </span>
      {tier !== "base" ? (
        <span className="mai-fx mai-ring">
          {corners.map((c) => (
            <i key={c} className={`mai-gem mai-${c}`}>
              {tier === "rich" && (c === "nw" || c === "se") ? <b className="mai-glint" /> : null}
              {tier === "lux" ? <b className="mai-glint" /> : null}
              {tier === "elite" ? (
                <>
                  <b className="mai-ripple" />
                  <b className="mai-ripple" />
                  <b className="mai-glint" />
                </>
              ) : null}
              {tier === "apex" ? (
                <>
                  <b className="mai-ember" />
                  <b className="mai-ember" />
                  <b className="mai-ember" />
                  <b className="mai-ember" />
                  <b className="mai-glint" />
                </>
              ) : null}
            </i>
          ))}
        </span>
      ) : null}
    </>
  );
}

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { fttbHeartbeatSrc, tierEmblemSrc, type SubTier } from "@/lib/slot/deck";
import "./tier-emblem-anim.css";

export interface TierEmblemProps {
  /** 0-based tier index (0=KREDIT .. 8=4-FTTB). */
  tierIndex: number;
  /** 0=base, 1=+, 2=++. */
  subTier?: SubTier;
  /** Optional override for emblem image URL (used in local previews for OPTIKA/NEKONEČNO). */
  src?: string;
  className?: string;
  alt?: string;
  /** Set false to force static emblem. */
  animated?: boolean;
  /** Optional class for reduced-motion simulation in previews. */
  reducedMotion?: boolean;
  style?: CSSProperties;
}

/** Tiers that have live emblem animations (SLOBODA..NEKONEČNO). KREDIT (0) and 4-FTTB (8) stay static. */
const ANIMATED_TIERS = new Set([1, 2, 3, 4, 5, 6, 7]);

/** 4-FTTB je index 8; tiery nad ním zatiaľ zobrazujú emblém 4-FTTB (pozri tierEmblemSrc). */
function clampFttbEmblemIndex(tierIndex: number): boolean {
  return tierIndex >= 8;
}

function SlobodaOverlay({ uid }: { uid: string }) {
  return (
    <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <filter id={uid + "-gl-p"} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={uid + "-gl-c"} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.35" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* Outer SIM purple/magenta circuit loop */}
      <path
        className="te-sloboda-lit"
        d="M 14 76 L 13 24 Q 13 18 19 17 L 54 14 Q 62 14 63 22 L 63 27 M 14 76 Q 15 82 22 81 L 34 78"
        stroke="#d566ff"
        strokeWidth="1.9"
        filter={"url(#" + uid + "-gl-p)"}
      />
      <path
        className="te-sloboda-dash"
        pathLength={100}
        d="M 34 78 L 22 81 Q 15 82 14 76 L 13 24 Q 13 18 19 17 L 54 14 Q 62 14 63 22 L 63 27"
        stroke="#fff0ff"
        strokeWidth="2.1"
        filter={"url(#" + uid + "-gl-p)"}
      />

      {/* Middle SIM cyan circuit path */}
      <path
        className="te-sloboda-lit"
        d="M 38 74 L 37 38 Q 37 31 44 30 L 74 28 Q 81 28 81 35 L 81 44"
        stroke="#3ae4ff"
        strokeWidth="1.8"
        filter={"url(#" + uid + "-gl-c)"}
      />
      <path
        className="te-sloboda-dash is-mid"
        pathLength={100}
        d="M 38 74 L 37 38 Q 37 31 44 30 L 74 28 Q 81 28 81 35 L 81 44"
        stroke="#e8fdff"
        strokeWidth="2"
        filter={"url(#" + uid + "-gl-c)"}
      />

      {/* Front (inner) SIM cyan circuit branches */}
      <path
        className="te-sloboda-lit"
        d="M 52 57 L 60 56 L 64 49 L 64 43 M 75 42 L 75 49 L 80 54 L 86 53 M 52 72 L 60 72 L 64 78 L 64 85 M 75 83 L 75 76 L 80 71 L 86 70"
        stroke="#3ce8ff"
        strokeWidth="1.6"
        filter={"url(#" + uid + "-gl-c)"}
      />
      <path
        className="te-sloboda-dash is-inner-a"
        pathLength={100}
        d="M 52 57 L 60 56 L 64 49 L 64 43 M 75 42 L 75 49 L 80 54 L 86 53"
        stroke="#ffffff"
        strokeWidth="1.9"
        filter={"url(#" + uid + "-gl-c)"}
      />
      <path
        className="te-sloboda-dash is-inner-b"
        pathLength={100}
        d="M 52 72 L 60 72 L 64 78 L 64 85 M 75 83 L 75 76 L 80 71 L 86 70"
        stroke="#ffffff"
        strokeWidth="1.9"
        filter={"url(#" + uid + "-gl-c)"}
      />
    </svg>
  );
}

function SmartOverlay({ uid }: { uid: string }) {
  return (
    <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id={uid + "-pad"}>
          <rect x="10.8" y="44.2" width="32.2" height="36.8" rx="4.2" />
        </clipPath>
        <radialGradient id={uid + "-gg"} cx="50%" cy="48%" r="58%">
          <stop offset="0%" stopColor="#fff8d6" stopOpacity="0.95" />
          <stop offset="52%" stopColor="#ffd24c" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#ffaa1a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={uid + "-sh"} x1="0%" y1="0%" x2="100%" y2="35%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="42%" stopColor="#fff4c2" stopOpacity="0.25" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="58%" stopColor="#ffd966" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id={uid + "-blur"} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      {/* Outer soft warm halo hugging the gold SIM pad */}
      <rect
        className="te-smart-glow"
        x="11"
        y="44.5"
        width="31.5"
        height="36"
        rx="4"
        fill={"url(#" + uid + "-gg)"}
        filter={"url(#" + uid + "-blur)"}
      />
      {/* Clipped inner gold sheen sweep */}
      <g clipPath={"url(#" + uid + "-pad)"}>
        <rect
          className="te-smart-glow"
          x="10"
          y="44"
          width="33"
          height="37"
          fill={"url(#" + uid + "-gg)"}
        />
        <rect
          className="te-smart-sheen"
          x="14"
          y="36"
          width="24"
          height="54"
          transform="skewX(-22)"
          fill={"url(#" + uid + "-sh)"}
        />
      </g>
    </svg>
  );
}

function Tv4kaOverlay({ uid }: { uid: string }) {
  return (
    <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id={uid + "-bloom"} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fffbe0" stopOpacity="0.95" />
          <stop offset="48%" stopColor="#ffe14a" stopOpacity="0.72" />
          <stop offset="78%" stopColor="#ffb800" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#ffb800" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={uid + "-core"} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="65%" stopColor="#fff08a" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ffe14a" stopOpacity="0" />
        </radialGradient>
        <filter id={uid + "-gl"} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="2.1" />
        </filter>
      </defs>
      {/* Backlit golden-yellow bloom over the 4KA circle */}
      <circle
        className="te-4ka-halo"
        cx="44.5"
        cy="49.5"
        r="20"
        fill={"url(#" + uid + "-bloom)"}
        filter={"url(#" + uid + "-gl)"}
      />
      <circle
        className="te-4ka-core"
        cx="44.5"
        cy="49.5"
        r="13.8"
        fill={"url(#" + uid + "-core)"}
      />
      {/* Crisp luminous rim glint around the yellow 4KA badge */}
      <circle
        className="te-4ka-ring"
        cx="44.5"
        cy="49.5"
        r="13.6"
        stroke="#fffbe6"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function OptikaOverlay({ uid, subTier }: { uid: string; subTier: SubTier }) {
  // Base: yellow fiber, +: silver fiber, ++: gold fiber
  const mainColor = subTier === 1 ? "#cfe6ff" : subTier === 2 ? "#ffd04d" : "#ffe63b";
  const coreColor = subTier === 1 ? "#ffffff" : subTier === 2 ? "#fff8d6" : "#fffce0";
  return (
    <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <filter id={uid + "-fgl"} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="1.6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* Coiled optical fiber spool inside the cassette */}
      <g transform="rotate(-12 56 39)">
        <ellipse
          className="te-optika-ambient"
          cx="56"
          cy="39"
          rx="22.5"
          ry="20"
          stroke={mainColor}
          strokeWidth="3.4"
          filter={"url(#" + uid + "-fgl)"}
        />
        <ellipse
          className="te-optika-pulse"
          pathLength={100}
          cx="56"
          cy="39"
          rx="23.5"
          ry="21"
          stroke={coreColor}
          strokeWidth="2.1"
          filter={"url(#" + uid + "-fgl)"}
        />
        <ellipse
          className="te-optika-pulse is-b"
          pathLength={100}
          cx="56"
          cy="39"
          rx="18.2"
          ry="16.2"
          stroke={mainColor}
          strokeWidth="2"
          filter={"url(#" + uid + "-fgl)"}
        />
      </g>
      {/* Fiber feed dropping into the green SC/APC connector */}
      <path
        className="te-optika-ambient"
        d="M 62 56 Q 60 61 59 67"
        stroke={mainColor}
        strokeWidth="2.2"
        filter={"url(#" + uid + "-fgl)"}
      />
      <path
        className="te-optika-pulse is-lead"
        pathLength={100}
        d="M 62 56 Q 60 61 59 67"
        stroke={coreColor}
        strokeWidth="2"
        filter={"url(#" + uid + "-fgl)"}
      />
    </svg>
  );
}

function DuoOverlay({ uid }: { uid: string }) {
  return (
    <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id={uid + "-scr"}>
          <rect x="13.5" y="54.2" width="77" height="25.2" rx="1.6" />
        </clipPath>
        <linearGradient id={uid + "-wa"} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#32f0ff" />
          <stop offset="50%" stopColor="#b05cff" />
          <stop offset="100%" stopColor="#32f0ff" />
        </linearGradient>
        <linearGradient id={uid + "-wb"} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ff4fd8" />
          <stop offset="50%" stopColor="#ffbe42" />
          <stop offset="100%" stopColor="#ff4fd8" />
        </linearGradient>
        <radialGradient id={uid + "-oa"} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#56f6ff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#56f6ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={uid + "-ob"} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ff5ad5" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#ff5ad5" stopOpacity="0" />
        </radialGradient>
        <filter id={uid + "-dgl"} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g clipPath={"url(#" + uid + "-scr)"}>
        {/* Deep OLED dark tint so abstract visuals pop cleanly */}
        <rect x="13.5" y="54.2" width="77" height="25.2" fill="rgba(8, 12, 28, 0.44)" />
        {/* Drifting abstract aurora orbs */}
        <circle className="te-duo-orb-a" cx="32" cy="67" r="14" fill={"url(#" + uid + "-oa)"} />
        <circle className="te-duo-orb-b" cx="72" cy="66" r="14" fill={"url(#" + uid + "-ob)"} />
        {/* Seamless scrolling neon wave ribbon A */}
        <g className="te-duo-wave-a" filter={"url(#" + uid + "-dgl)"}>
          <path
            d="M 13 68 Q 32.5 55 52 68 T 91 68 T 130 68 T 169 68"
            fill="none"
            stroke={"url(#" + uid + "-wa)"}
            strokeWidth="2.8"
          />
        </g>
        {/* Seamless scrolling neon wave ribbon B */}
        <g className="te-duo-wave-b" filter={"url(#" + uid + "-dgl)"}>
          <path
            d="M 13 65 Q 32.5 78 52 65 T 91 65 T 130 65 T 169 65"
            fill="none"
            stroke={"url(#" + uid + "-wb)"}
            strokeWidth="2.3"
          />
        </g>
        {/* Abstract geometric equalizer pulses */}
        <g opacity="0.72">
          <rect className="te-duo-bars" x="22" y="65" width="3" height="11" rx="1" fill="#63f7ff" style={{ animationDelay: "0s" }} />
          <rect className="te-duo-bars" x="30" y="61" width="3" height="15" rx="1" fill="#c778ff" style={{ animationDelay: "-0.7s" }} />
          <rect className="te-duo-bars" x="38" y="64" width="3" height="12" rx="1" fill="#ff73de" style={{ animationDelay: "-1.4s" }} />
          <rect className="te-duo-bars" x="62" y="63" width="3" height="13" rx="1" fill="#ffca57" style={{ animationDelay: "-0.4s" }} />
          <rect className="te-duo-bars" x="70" y="60" width="3" height="16" rx="1" fill="#63f7ff" style={{ animationDelay: "-1.1s" }} />
          <rect className="te-duo-bars" x="78" y="65" width="3" height="11" rx="1" fill="#ff73de" style={{ animationDelay: "-1.8s" }} />
        </g>
      </g>
    </svg>
  );
}

function FiveGOverlay({ uid, subTier }: { uid: string; subTier: SubTier }) {
  const isCosmic = subTier === 2;
  if (isCosmic) {
    return (
      <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <radialGradient id={uid + "-caura"} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff7dc" stopOpacity="0.95" />
            <stop offset="28%" stopColor="#58f0ff" stopOpacity="0.72" />
            <stop offset="58%" stopColor="#c45cff" stopOpacity="0.54" />
            <stop offset="82%" stopColor="#6a2bff" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#4a16a8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={uid + "-cgrad"} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#64f7ff" />
            <stop offset="48%" stopColor="#d46bff" />
            <stop offset="100%" stopColor="#ffdc7a" />
          </linearGradient>
          <filter id={uid + "-cblur"} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.4" />
          </filter>
          <filter id={uid + "-cwgl"} x="-45%" y="-45%" width="190%" height="190%">
            <feGaussianBlur stdDeviation="2.1" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* Deep luminous cosmic nebula radiation aura around the 5G tower head */}
        <circle
          className="te-5g-cosmic-aura"
          cx="43"
          cy="25"
          r="28"
          fill={"url(#" + uid + "-caura)"}
          filter={"url(#" + uid + "-cblur)"}
        />
        {/* Expanding prismatic cosmic radiation shockwaves */}
        <g className="te-5g-cosmic-wave is-w1" filter={"url(#" + uid + "-cwgl)"}>
          <circle cx="43" cy="24" r="20" stroke={"url(#" + uid + "-cgrad)"} strokeWidth="3.2" strokeDasharray="34 12 22 12" />
        </g>
        <g className="te-5g-cosmic-wave is-w2" filter={"url(#" + uid + "-cwgl)"}>
          <circle cx="43" cy="24" r="20" stroke="#d573ff" strokeWidth="2.8" strokeDasharray="26 14 28 14" />
        </g>
        <g className="te-5g-cosmic-wave is-w3" filter={"url(#" + uid + "-cwgl)"}>
          <circle cx="43" cy="24" r="20" stroke="#68f5ff" strokeWidth="2.5" strokeDasharray="22 16 24 16" />
        </g>
        {/* Radiating cosmic stardust sparks */}
        <g className="te-5g-cosmic-dust">
          <circle cx="24" cy="14" r="1.4" fill="#fff3c4" />
          <circle cx="62" cy="13" r="1.3" fill="#7cf7ff" />
          <circle cx="65" cy="34" r="1.2" fill="#e59eff" />
          <circle cx="21" cy="35" r="1.2" fill="#7cf7ff" />
        </g>
        <g className="te-5g-cosmic-dust is-d2">
          <circle cx="31" cy="7" r="1.2" fill="#e59eff" />
          <circle cx="56" cy="40" r="1.4" fill="#fff3c4" />
          <circle cx="71" cy="47" r="1.6" fill="#9cf9ff" />
        </g>
        {/* Bright cosmic core beacon */}
        <circle className="te-5g-beacon" cx="43" cy="24" r="8" fill={"url(#" + uid + "-caura)"} />
        <circle className="te-5g-beacon-sec" cx="71" cy="47" r="6" fill={"url(#" + uid + "-caura)"} />
      </svg>
    );
  }
  return (
    <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id={uid + "-bg"} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="45%" stopColor="#58ecff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#26a9ff" stopOpacity="0" />
        </radialGradient>
        <filter id={uid + "-wgl"} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="1.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* Expanding 5G transmission wave pairs (left & right arcs from top sector antennas) */}
      <g className="te-5g-wave is-w1" filter={"url(#" + uid + "-wgl)"}>
        <path d="M 31 11 A 17 17 0 0 0 31 35" stroke="#58ecff" strokeWidth="2.4" />
        <path d="M 55 11 A 17 17 0 0 1 55 35" stroke="#58ecff" strokeWidth="2.4" />
      </g>
      <g className="te-5g-wave is-w2" filter={"url(#" + uid + "-wgl)"}>
        <path d="M 31 11 A 17 17 0 0 0 31 35" stroke="#8cf5ff" strokeWidth="2.2" />
        <path d="M 55 11 A 17 17 0 0 1 55 35" stroke="#8cf5ff" strokeWidth="2.2" />
      </g>
      <g className="te-5g-wave is-w3" filter={"url(#" + uid + "-wgl)"}>
        <path d="M 31 11 A 17 17 0 0 0 31 35" stroke="#3ad6ff" strokeWidth="2.2" />
        <path d="M 55 11 A 17 17 0 0 1 55 35" stroke="#3ad6ff" strokeWidth="2.2" />
      </g>
      {/* Pulsing transmitter beacons at main & secondary antenna heads */}
      <circle className="te-5g-beacon" cx="43" cy="23" r="6.5" fill={"url(#" + uid + "-bg)"} />
      <circle className="te-5g-beacon-sec" cx="71" cy="47" r="4.2" fill={"url(#" + uid + "-bg)"} />
    </svg>
  );
}

function NekonecnoOverlay({ uid }: { uid: string }) {
  return (
    <svg className="te-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id={uid + "-ev"} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.96" />
          <stop offset="76%" stopColor="#05020a" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <filter id={uid + "-bgl"} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="1.5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Outer slow violet-gold accretion vortex */}
      <g className="te-bh-spin-outer" filter={"url(#" + uid + "-bgl)"}>
        <circle
          cx="50"
          cy="48.5"
          r="31"
          fill="none"
          stroke="#c06bff"
          strokeWidth="1.7"
          strokeDasharray="24 22 14 26"
          strokeLinecap="round"
          opacity="0.72"
          style={{ mixBlendMode: "screen" }}
        />
        <circle cx="81" cy="48.5" r="1.4" fill="#ffe8a3" />
        <circle cx="19" cy="48.5" r="1.2" fill="#d89eff" />
      </g>

      {/* Mid counter-rotating cosmic swirl */}
      <g className="te-bh-spin-mid" filter={"url(#" + uid + "-bgl)"}>
        <circle
          cx="50"
          cy="48.5"
          r="22.5"
          fill="none"
          stroke="#ffae4a"
          strokeWidth="1.8"
          strokeDasharray="19 18 11 22"
          strokeLinecap="round"
          opacity="0.78"
          style={{ mixBlendMode: "screen" }}
        />
        <circle cx="50" cy="26" r="1.3" fill="#fff4c4" />
        <circle cx="50" cy="71" r="1.1" fill="#c77dff" />
      </g>

      {/* Inner fast golden photon ring right outside the event horizon */}
      <g className="te-bh-spin-inner" filter={"url(#" + uid + "-bgl)"}>
        <circle
          className="te-bh-photon"
          cx="50"
          cy="48.5"
          r="15.4"
          stroke="#ffe28a"
          strokeWidth="2.3"
          strokeDasharray="28 14 18 14"
          strokeLinecap="round"
        />
        <circle
          className="te-bh-photon"
          cx="50"
          cy="48.5"
          r="14.4"
          stroke="#ffffff"
          strokeWidth="1.1"
          strokeDasharray="14 28 10 24"
          strokeLinecap="round"
        />
      </g>

      {/* Breathing dark gravitational core (event horizon) */}
      <circle className="te-bh-horizon" cx="50" cy="48.5" r="13.2" fill={"url(#" + uid + "-ev)"} />
    </svg>
  );
}

/** ULT-215: stred srdca v embléme 4-FTTB (podiel šírky/výšky obrázka 512×512). */
const FTTB_HEART_ORIGIN = "57.1% 55.7%";

/**
 * ULT-215: pomalý tlkot srdca (~52 úderov/min) emblému 4-FTTB.
 * Vrstva srdca pulzuje dvojúderom lub-dub (iba scale >= 1, takže vždy prekryje srdce v základe),
 * vrstva žiary žíl a hranového svetla jemne zosilnie v rovnakom rytme. Iba transform/opacity.
 * Mimo obrazovky sa animácia pozastaví; pri prefers-reduced-motion sa vrstvy vôbec nevykreslia.
 */
function FttbHeartbeat({ subTier }: { subTier: SubTier }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [offscreen, setOffscreen] = useState(false);
  const [reduce, setReduce] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const onChange = () => setReduce(mq.matches);
    onChange();
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e) setOffscreen(!e.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [reduce]);
  const layers = fttbHeartbeatSrc(subTier);
  return (
    <span ref={ref} className={"te-hb" + (offscreen ? " is-offscreen" : "")} aria-hidden="true" style={{ "--te-hb-origin": FTTB_HEART_ORIGIN } as CSSProperties}>
      {reduce ? null : (
        <>
          <img className="te-img te-hb-glow" src={layers.glow} alt="" draggable={false} decoding="async" />
          <img className="te-img te-hb-beat" src={layers.beat} alt="" draggable={false} decoding="async" />
        </>
      )}
    </span>
  );
}

/**
 * Animated tier emblem wrapper.
 * Keeps approved base artwork untouched and layers tier-specific SVG/CSS animations on top.
 * KREDIT (0) and 4-FTTB (8) are always static.
 * ++ subTier adds soft animated blur halo + masked specular shine loop on animated tiers.
 */
export function TierEmblem({
  tierIndex,
  subTier = 0,
  src,
  className = "",
  alt = "",
  animated = true,
  reducedMotion = false,
  style,
}: TierEmblemProps) {
  const rawId = useId();
  const uid = "te-" + rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const imgSrc = src ?? tierEmblemSrc(tierIndex, subTier);
  const canAnimate = animated && !reducedMotion && ANIMATED_TIERS.has(tierIndex);
  // ULT-215: 4-FTTB (a vyššie tiery, ktoré zatiaľ používajú jeho emblém) má pomalý tlkot srdca.
  const fttbIndex = clampFttbEmblemIndex(tierIndex);
  const heartbeat = animated && !reducedMotion && fttbIndex;
  const showPlusPlusFx = canAnimate && subTier === 2;

  const rootStyle: CSSProperties = {
    ...style,
    ...(showPlusPlusFx ? ({ "--te-mask": `url("${imgSrc}")` } as CSSProperties) : {}),
  };

  return (
    <span
      className={
        "te-root" +
        (className ? " " + className : "") +
        (reducedMotion ? " is-reduced-motion" : "") +
        (canAnimate ? " is-anim" : " is-static")
      }
      style={rootStyle}
    >
      {showPlusPlusFx ? (
        <img className="te-pp-blur" src={imgSrc} alt="" draggable={false} decoding="async" aria-hidden="true" />
      ) : null}

      <img className="te-img" src={imgSrc} alt={alt} draggable={false} decoding="async" />

      {canAnimate && tierIndex === 1 ? <SlobodaOverlay uid={uid} /> : null}
      {canAnimate && tierIndex === 2 ? <SmartOverlay uid={uid} /> : null}
      {canAnimate && tierIndex === 3 ? <Tv4kaOverlay uid={uid} /> : null}
      {canAnimate && tierIndex === 4 ? <OptikaOverlay uid={uid} subTier={subTier} /> : null}
      {canAnimate && tierIndex === 5 ? <DuoOverlay uid={uid} /> : null}
      {canAnimate && tierIndex === 6 ? <FiveGOverlay uid={uid} subTier={subTier} /> : null}
      {canAnimate && tierIndex === 7 ? <NekonecnoOverlay uid={uid} /> : null}

      {heartbeat ? <FttbHeartbeat subTier={subTier === 1 || subTier === 2 ? subTier : 0} /> : null}

      {showPlusPlusFx ? <span className="te-pp-shine" aria-hidden="true" /> : null}
    </span>
  );
}

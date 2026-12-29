/**
 * ULT-187: živé pozadie tieru počas 4KA TV bonusu.
 * Vrstvy: statický obrázok tieru (poster a záloha) → video slučka (ak pre tier a orientáciu existuje)
 * → 2D plátno so svetelnými efektmi scény, ktoré jemne reaguje na hudbu bonusu. Bez WebGL.
 * Súradnice kotiev sú v priestore obrázka (0..1), takže sedia pri každom oreze "cover".
 */

export type LiveOrient = "land" | "port";
export type LiveKind = "crystal" | "garage" | "storm" | "laser" | "garden" | "bar" | "signal" | "infinity" | "gold";
export type Pt = readonly [number, number];

export interface LiveAnchors {
  /** Svetelné zdroje scény (dýchajú s hudbou). */
  glow: readonly Pt[];
  /** Druhá skupina svetiel v doplnkovej farbe. */
  glow2?: readonly Pt[];
  /** Zdroje lúčov / laserov / vĺn / pary. */
  emit: readonly Pt[];
  /** Kde začína mokrá zem (odlesky, kruhy na vode). */
  floor: number;
}

export interface LiveScene {
  kind: LiveKind;
  /** Popis pre prehľad. */
  label: string;
  a: string;
  b: string;
  mirror?: boolean;
  land: LiveAnchors;
  port: LiveAnchors;
}

/** Klipy v public/tier-bg/live (scripts/encode-tier-live.sh). */
export const LIVE_CLIPS: ReadonlySet<string> = new Set([
  "1-land", "1-port", "2-land", "2-port", "3-land", "3-port", "4-land", "4-port", "5-land", "5-port",
  "6-land", "6-port", "7-land", "7-port", "8-land", "8-port", "9-land", "9-port",
]);
export const LIVE_V = "1";
export const LIVE_SHARD = "/tier-bg/live/shard.webp?v=" + LIVE_V;

const flip = (k: LiveAnchors): LiveAnchors => {
  const f = (p: readonly Pt[]) => p.map(([x, y]) => [1 - x, y] as const);
  return { glow: f(k.glow), glow2: k.glow2 ? f(k.glow2) : undefined, emit: f(k.emit), floor: k.floor };
};

const cave = {
  land: { glow: [[0.08, 0.2], [0.22, 0.42], [0.82, 0.14], [0.9, 0.5], [0.06, 0.62]], glow2: [[0.52, 0.72]], emit: [[0.52, 0.6]], floor: 0.82 },
  port: { glow: [[0.12, 0.1], [0.88, 0.12], [0.15, 0.3], [0.85, 0.3], [0.1, 0.72], [0.9, 0.72]], glow2: [[0.5, 0.8]], emit: [[0.5, 0.78]], floor: 0.9 },
} satisfies Record<LiveOrient, LiveAnchors>;
const stage = {
  land: { glow: [[0.35, 0.64]], glow2: [[0.43, 0.645]], emit: [[0.32, 0.44], [0.57, 0.23], [0.86, 0.3]], floor: 0.84 },
  port: { glow: [[0.33, 0.735]], glow2: [[0.5, 0.745]], emit: [[0.27, 0.25], [0.58, 0.14], [0.9, 0.19]], floor: 0.9 },
} satisfies Record<LiveOrient, LiveAnchors>;
const palace = {
  land: { glow: [[0.485, 0.4], [0.485, 0.55]], glow2: [[0.305, 0.66], [0.68, 0.66], [0.18, 0.56], [0.8, 0.56]], emit: [[0.485, 0.5]], floor: 0.76 },
  port: { glow: [[0.49, 0.41], [0.49, 0.5]], glow2: [[0.25, 0.55], [0.73, 0.55], [0.08, 0.5], [0.95, 0.5]], emit: [[0.49, 0.47]], floor: 0.62 },
} satisfies Record<LiveOrient, LiveAnchors>;

export const LIVE_SCENES: readonly LiveScene[] = [
  { kind: "crystal", label: "Kryštálová jaskyňa: vlny svetla v kryštáloch, vznášajúce sa 3D úlomky, hmla", a: "70,255,170", b: "255,70,80", ...cave },
  {
    kind: "garage", label: "Podzemná garáž: valiaca sa hmla, dýchajúce neóny, svetelný pás po podlahe", a: "255,60,70", b: "70,255,140",
    land: { glow: [[0.11, 0.2], [0.87, 0.23], [0.12, 0.72], [0.87, 0.72]], glow2: [[0.6, 0.03], [0.65, 0.16], [0.71, 0.26]], emit: [[0.3, 0.04]], floor: 0.5 },
    port: { glow: [[0.1, 0.12], [0.88, 0.13], [0.1, 0.34], [0.88, 0.34]], glow2: [[0.62, 0.05], [0.67, 0.1], [0.71, 0.15]], emit: [[0.3, 0.04]], floor: 0.45 },
  },
  {
    kind: "storm", label: "Búrka pri úrade: polárna žiara, dážď, kruhy na vode, vzdialené blýskanie", a: "80,255,140", b: "150,190,255",
    land: { glow: [[0.1, 0.18], [0.3, 0.18]], glow2: [[0.74, 0.1], [0.92, 0.6]], emit: [[0.74, 0.1]], floor: 0.8 },
    port: { glow: [[0.08, 0.31], [0.3, 0.24]], glow2: [[0.72, 0.19], [0.98, 0.52]], emit: [[0.72, 0.19]], floor: 0.62 },
  },
  { kind: "laser", label: "Laserová show: vejárové lasery zo strechy, kývavé reflektory, maják", a: "60,130,255", b: "90,255,90", ...stage },
  { kind: "garden", label: "Záhrada prednostu: svetlušky, svetelné vlákna, dýchajúci neón", a: "255,60,190", b: "90,255,120", ...palace },
  {
    kind: "bar", label: "Bar: para z pohára, teplé bokeh, dýchajúce žiarovky a hviezdy", a: "255,170,80", b: "90,255,90",
    land: { glow: [[0.24, 0.17], [0.27, 0.22], [0.7, 0.2], [0.76, 0.21], [0.8, 0.23], [0.57, 0.6]], glow2: [[0.11, 0.16], [0.9, 0.11], [0.6, 0.73]], emit: [[0.55, 0.16]], floor: 0.8 },
    port: { glow: [[0.31, 0.185], [0.26, 0.225], [0.63, 0.18], [0.75, 0.205], [0.8, 0.23], [0.57, 0.56]], glow2: [[0.08, 0.16], [0.92, 0.16], [0.65, 0.64]], emit: [[0.57, 0.28]], floor: 0.75 },
  },
  { kind: "signal", label: "5G: vlny signálu z veží a kývavé lúče", a: "60,240,210", b: "200,107,255", mirror: true, land: flip(stage.land), port: flip(stage.port) },
  { kind: "infinity", label: "Nekonečno: svetelná osmička, 3D úlomky, žeravé iskry", a: "255,90,210", b: "255,59,78", mirror: true, land: flip(cave.land), port: flip(cave.port) },
  { kind: "gold", label: "Zlatý palác: stúpajúci zlatý prach a svetelné lúče", a: "255,190,70", b: "255,90,60", mirror: true, land: flip(palace.land), port: flip(palace.port) },
];

export const liveIndex = (tierIndex: number): number =>
  Math.min(LIVE_SCENES.length - 1, Math.max(0, Math.floor(Number.isFinite(tierIndex) ? tierIndex : 0)));

export const liveOrient = (o: string): LiveOrient => (o === "port" || o === "fold-port" ? "port" : "land");

export function liveClip(tierIndex: number, o: LiveOrient): { webm: string; mp4: string } | null {
  const k = liveIndex(tierIndex) + 1 + "-" + o;
  if (!LIVE_CLIPS.has(k)) return null;
  return { webm: "/tier-bg/live/tier-" + k + ".webm?v=" + LIVE_V, mp4: "/tier-bg/live/tier-" + k + ".mp4?v=" + LIVE_V };
}

/** Obdĺžnik obrázka pri background-size: cover. */
export function coverBox(w: number, h: number, o: LiveOrient) {
  const ar = o === "land" ? 16 / 9 : 9 / 16;
  const bw = Math.max(w, h * ar);
  const bh = bw / ar;
  return { x: (w - bw) / 2, y: (h - bh) / 2, w: bw, h: bh };
}

/** Zvuková obálka, ktorú zapisuje BedVisualizer (jedna analýza hudby pre obe vrstvy). */
export const liveAudio = { bass: 0, bright: 0, flow: 0, live: 0, at: 0 };

/** Asymetrické vyhladenie: mäkký nábeh, dlhý dobeh. */
export function glide(prev: number, target: number, dt: number, upMs = 140, downMs = 600): number {
  const tau = target > prev ? upMs : downMs;
  return prev + (target - prev) * (1 - Math.exp(-Math.max(0, dt) / tau));
}

/**
 * Bezpečný grafický režim (ULT-186, html.gfx-safe: Nízka, alebo Automaticky na Android tablete).
 * Číta triedu, ktorú nastaví ULT-186, a ?gfxsafe=1/0; bez nich je vypnutý.
 */
export function liveGfxSafe(): boolean {
  if (typeof location !== "undefined") {
    const m = /[?&]gfxsafe=([01])\b/.exec(location.search);
    if (m) return m[1] === "1";
  }
  return typeof document !== "undefined" && document.documentElement.classList.contains("gfx-safe");
}

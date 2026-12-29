/**
 * ULT-189: prelet nákladného lietadla s bankovkami pri Preplatku na dani (render z Blenderu).
 * Chromium / Firefox: VP9 WebM s alfou. Safari a všetky prehliadače na iOS: H.264 MP4, kde je farba
 * a maska priehľadnosti v jednom zábere (na šírku pod sebou, na výšku vedľa seba), skladá ich WebGL.
 * Súbor sa sťahuje až v záverečnej fáze Daňového Bonusu, nikdy pri štarte hry.
 */

export type FlyoverOrient = "land" | "port";
export type FlyoverKind = "webm" | "stack";

export const FLYOVER_V = "1";
export const FLYOVER_MS = 5500;
/** Ako dlho čakať na štart videa, kým nastúpi záložný efekt. */
export const FLYOVER_WAIT_MS = 1200;

export const flyoverOrient = (w: number, h: number): FlyoverOrient => (w >= h ? "land" : "port");

export function flyoverSrc(o: FlyoverOrient, k: FlyoverKind): string {
  return "/fx/tax/flyover-" + o + (k === "webm" ? ".webm" : "-stack.mp4") + "?v=" + FLYOVER_V;
}

/** WebKit (Safari, iPhone, iPad) priehľadnosť vo VP9 WebM spoľahlivo nezobrazí. */
export function isWebKitUa(ua: string, touchPoints = 0): boolean {
  if (/iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS/.test(ua)) return true;
  if (/Macintosh/.test(ua) && touchPoints > 1) return true;
  return /AppleWebKit/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/.test(ua);
}

export function flyoverKind(env: { ua: string; touchPoints?: number; vp9: boolean; search?: string }): FlyoverKind {
  if (/[?&]flyover=stack\b/.test(env.search ?? "")) return "stack";
  return !env.vp9 || isWebKitUa(env.ua, env.touchPoints) ? "stack" : "webm";
}

/** Prelet beží aj v gfxsafe (Android tablety, rozložený Fold); vypína ho len obmedzený pohyb. */
export function flyoverAllowed(env: { reduced: boolean }): boolean {
  return !env.reduced;
}

/** V gfxsafe len obyčajné video s alfou, bez WebGL. null = nastúpi záložný ohňostroj. */
export function flyoverMode(kind: FlyoverKind, gfxSafe: boolean): FlyoverKind | null {
  return gfxSafe && kind === "stack" ? null : kind;
}

/**
 * Umiestnenie klipu v okne. Klip vždy siaha od ľavého po pravý okraj, aby lietadlo vychádzalo z hrany.
 * Rozdiel pomeru strán vyrovná mierne natiahnutie (najviac 25 %), zvyšok oreže; zvislo drží horný okraj.
 */
export function flyoverRect(o: FlyoverOrient, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const ratio = o === "land" ? 16 / 9 : 9 / 16;
  let cw = w;
  let ch = w / ratio;
  const k = Math.min(1.25, Math.max(0.8, h / ch));
  ch *= k;
  if (ch < h) {
    cw *= h / ch;
    ch = h;
  }
  return { x: (w - cw) / 2, y: 0, w: cw, h: ch };
}

const cache = new Map<string, Promise<string>>();

/** Stiahne klip raz a vráti blob URL, aby prehrávanie začalo hneď. */
export function loadFlyover(src: string): Promise<string> {
  let p = cache.get(src);
  if (!p) {
    p = fetch(src)
      .then((r) => {
        if (!r.ok) throw new Error("flyover " + r.status);
        return r.blob();
      })
      .then((b) => URL.createObjectURL(new Blob([b], { type: src.includes(".webm") ? "video/webm" : "video/mp4" })));
    p.catch(() => cache.delete(src));
    cache.set(src, p);
  }
  return p;
}

export function pickFlyover(gfxSafe = false): { orient: FlyoverOrient; kind: FlyoverKind; src: string } | null {
  const orient = flyoverOrient(window.innerWidth, window.innerHeight);
  const vp9 = document.createElement("video").canPlayType('video/webm; codecs="vp9"') !== "";
  const kind = flyoverMode(flyoverKind({ ua: navigator.userAgent, touchPoints: navigator.maxTouchPoints, vp9, search: location.search }), gfxSafe);
  return kind ? { orient, kind, src: flyoverSrc(orient, kind) } : null;
}

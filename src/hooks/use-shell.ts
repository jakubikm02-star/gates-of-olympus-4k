import { useEffect, useState } from "react";

export type Shell = "pc" | "pwa" | "mw";

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone) return true;
  return window.matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches;
}

function detectFold(w: number, h: number): string {
  const q = new URLSearchParams(window.location.search).get("fold");
  const segV = window.matchMedia("(vertical-viewport-segments: 2)").matches;
  const segH = window.matchMedia("(horizontal-viewport-segments: 2)").matches;
  if (q === "flex-v" || q === "flex-h" || q === "cover" || q === "inner") return q;
  if (segV) return "flex-v";
  if (segH) return "flex-h";
  const tall = h / Math.max(1, w);
  const shortSide = Math.min(w, h);
  const longSide = Math.max(w, h);
  // Cover is ~21:9 or narrower. Phones sit around 19.5:9, so they stay on the phone layout.
  if (w <= 430 && tall >= 2.28) return "cover";
  // Unfolded inner is near-square (e.g. 673×841, 841×673, 884×1104).
  if (shortSide >= 640 && longSide <= 1280 && longSide / shortSide <= 1.32) return "inner";
  return "";
}

function readShell(): Shell {
  if (typeof window === "undefined") return "pc";
  const w = window.innerWidth;
  const h = window.innerHeight;
  const fold = detectFold(w, h);
  const phoneLand = w > h && h <= 560;
  // ULT-68: Fold unfolded (inner) and tablets (width >= 768, portrait or landscape) use PC fullscreen.
  if (!phoneLand && fold !== "cover" && (w >= 768 || fold === "inner")) return "pc";
  if (isStandalone()) return "pwa";
  return "mw";
}

function syncAppHeight(): void {
  const vv = window.visualViewport;
  const h = vv?.height ?? window.innerHeight;
  const top = vv?.offsetTop ?? 0;
  const root = document.documentElement;
  root.style.setProperty("--app-h", Math.round(h) + "px");
  root.style.setProperty("--app-top", Math.round(top) + "px");
  // Short portrait phone (browser URL bar + nav bar eat the height): the reels would be height-bound
  // and narrow, so short-vp.css compacts the chrome around them. Fold (>=640px) uses PC shell.
  const w = root.clientWidth || window.innerWidth;
  const fold = detectFold(w, h);
  const phone = w < 640 && h > w && fold !== "inner";
  root.toggleAttribute("data-phone-vp", phone);
  root.toggleAttribute("data-short-vp", phone && h < w * 0.91 + 400);
}

export function useShell(): Shell {
  // SSR always renders "pc"; reading the real shell in the initializer made hydration keep
  // the server class forever (React does not patch mismatched attributes). Resolve it after mount.
  const [shell, setShell] = useState<Shell>("pc");

  useEffect(() => {
    const apply = () => {
      syncAppHeight();
      setShell(readShell());
    };
    apply();
    const mqPc = window.matchMedia("(min-width: 768px)");
    const mqFold = window.matchMedia("(min-width: 640px)");
    const mqLand = window.matchMedia("(pointer: coarse) and (max-height: 560px)");
    const mqPwa = window.matchMedia(
      "(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)",
    );
    mqPc.addEventListener("change", apply);
    mqFold.addEventListener("change", apply);
    mqLand.addEventListener("change", apply);
    mqPwa.addEventListener("change", apply);
    window.visualViewport?.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("scroll", apply);
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    return () => {
      mqPc.removeEventListener("change", apply);
      mqFold.removeEventListener("change", apply);
      mqLand.removeEventListener("change", apply);
      mqPwa.removeEventListener("change", apply);
      window.visualViewport?.removeEventListener("resize", apply);
      window.visualViewport?.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
    };
  }, []);

  return shell;
}

export interface LayoutFlags {
  /** Phone landscape (<=560px tall) or flex-h: reels in the centre, controls in side columns. */
  land: boolean;
  /** cover | inner | flex-v | flex-h, or empty. */
  fold: string;
  /** Narrow/portrait PC shell (e.g. Fold 673×841, portrait tablets 768×1024 / 820×1180). */
  pcCompact: boolean;
  /** Na výšku alebo štvorec (h >= w). */
  upright: boolean;
}

function readLayout(): LayoutFlags {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const fold = detectFold(w, h);
  // ULT-68: Fold unfolded and tablets run PC fullscreen (land = false), NOT Android landscape.
  // Only compact phone landscape (h <= 560) and flex-h stay in Android landscape mode.
  const land = fold === "flex-h" || (w > h && h <= 560);
  // ULT-186: aj široké obrazovky na výšku (napr. 1200×1920) dostanú rozloženie na výšku, nie natiahnutý PC automat.
  // ULT-201: na šírku (w > h) nad 560 px výšky dostane PC rozloženie aj obrazovka užšia ako 960 px
  // (rozložený Fold 8 na šírku, napr. 924×698, aj rozložený Fold na šírku). V stĺpcovom rozložení na výšku
  // by sa tam automat zmenšil na zlomok šírky. Na výšku a na štvorci ostáva kompaktné rozloženie ako doteraz.
  const narrow = w < 960 && (w >= 768 || fold === "inner");
  const pcCompact = !land && ((h > w && (narrow || w >= 960)) || (h === w && narrow));
  return { land, fold, pcCompact, upright: h >= w };
}

/** Viewport class for the responsive shells. Resolved after mount, same as the shell. */
export function useLayoutFlags(): LayoutFlags {
  const [flags, setFlags] = useState<LayoutFlags>({ land: false, fold: "", pcCompact: false, upright: true });
  useEffect(() => {
    const apply = () => {
      const next = readLayout();
      const root = document.documentElement;
      root.dataset.fold = next.fold;
      root.dataset.orient = window.innerHeight >= window.innerWidth ? "portrait" : "landscape";
      root.toggleAttribute("data-land", next.land);
      root.toggleAttribute("data-pc-compact", next.pcCompact);
      setFlags(next);
    };
    apply();
    const lists = ["(orientation: landscape)", "(pointer: coarse)", "(vertical-viewport-segments: 2)", "(horizontal-viewport-segments: 2)"].map(
      (q) => window.matchMedia(q),
    );
    for (const mq of lists) mq.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    window.visualViewport?.addEventListener("resize", apply);
    return () => {
      for (const mq of lists) mq.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
      window.visualViewport?.removeEventListener("resize", apply);
    };
  }, []);
  return flags;
}

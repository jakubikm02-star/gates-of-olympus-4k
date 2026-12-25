/**
 * Systémové tlačidlo späť (telefón / prehliadač) vracia o jeden krok vnútri otvorenej sekcie.
 *
 * Každá otvorená vrstva (panel, detail, potvrdenie) si pri otvorení pridá jeden záznam do histórie.
 * Systémové späť tento záznam odoberie a zavrie len najvrchnejšiu vrstvu. Keď vrstvu zavrie
 * tlačidlo v hre, jej záznam sa z histórie odoberie tiež, aby ďalšie späť nebolo naprázdno.
 */
import { useEffect, useRef } from "react";

const MARK = "pkBackStep";

interface Layer {
  id: number;
  onBack: () => void;
  alive: boolean;
}

const stack: Layer[] = [];
let seq = 0;
let ignore = 0;
let listening = false;
let scheduled = false;

function markOf(state: unknown): number | null {
  if (!state || typeof state !== "object") return null;
  const v = (state as Record<string, unknown>)[MARK];
  return typeof v === "number" ? v : null;
}

function scheduleSettle() {
  if (scheduled) return;
  scheduled = true;
  // Po vykreslení, aby sa stihli odregistrovať vrstvy, ktoré zavrelo tlačidlo v hre.
  window.setTimeout(() => {
    scheduled = false;
    settle();
  }, 0);
}

function settle() {
  const cur = markOf(window.history.state);
  while (stack.length > 0) {
    const top = stack[stack.length - 1]!;
    if (cur === top.id) return;
    // Vyššie id znamená záznam vnorenej vrstvy, ktorú zavrelo tlačidlo v hre. Ten sa preskočí.
    if (cur !== null && cur > top.id) {
      ignore += 1;
      window.history.back();
      return;
    }
    stack.pop();
    top.alive = false;
    if (top.onBack) top.onBack();
    // onBack mení stav Reactu; vrstvy pod ním sa posúdia pri ďalšom späť, nie naraz.
    return;
  }
  // V histórii ostal záznam vrstvy, ktorú už zavrelo tlačidlo v hre. Preskočí sa potichu.
  if (cur !== null) {
    ignore += 1;
    window.history.back();
  }
}

function onPop() {
  if (ignore > 0) {
    ignore -= 1;
    scheduleSettle();
    return;
  }
  settle();
}

function ensureListening() {
  if (listening) return;
  listening = true;
  window.addEventListener("popstate", onPop);
}

function register(onBack: () => void): () => void {
  ensureListening();
  const layer: Layer = { id: ++seq, onBack, alive: true };
  stack.push(layer);
  const prev = window.history.state && typeof window.history.state === "object" ? window.history.state : {};
  window.history.pushState({ ...prev, [MARK]: layer.id }, "");
  return () => {
    if (!layer.alive) return;
    layer.alive = false;
    const idx = stack.indexOf(layer);
    if (idx >= 0) stack.splice(idx, 1);
    // Záznam tejto vrstvy ostáva v histórii, kým sa naň nedostane settle a nepreskočí ho.
    scheduleSettle();
  };
}

/** Kým je `active`, systémové späť zavolá `onBack` namiesto odchodu zo stránky alebo zatvorenia celej sekcie. */
export function useBackStep(active: boolean, onBack: () => void) {
  const cb = useRef(onBack);
  cb.current = onBack;
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    return register(() => cb.current());
  }, [active]);
}

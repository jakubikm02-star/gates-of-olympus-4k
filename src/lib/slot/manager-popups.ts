import { useSyncExternalStore } from "react";

export interface ManagerPopupData {
  id: string;
  name: string;
  kind: "magda" | "custom";
  title: string;
  from?: string;
  to: string;
  quip: string;
  explain?: string;
  face?: string;
  fallbackFace?: string;
  icon?: string;
  template?: string;
  versus?: boolean;
}
export interface ManagerPopup extends ManagerPopupData { key: number }

let queue: readonly ManagerPopup[] = [];
let seq = 0;
const subs = new Set<() => void>();
const versusLast = new Map<string, number>();

function emit(next: readonly ManagerPopup[]) {
  queue = next;
  for (const f of subs) f();
}

export function enqueueManagerPopup(data: ManagerPopupData): void {
  if (typeof window === "undefined") return;
  if (data.versus && data.id === "magda") return;
  emit([...queue, { ...data, key: ++seq }]);
}

/** Pasívy vo Versus zaberajú často; pôvodný záblesk ostáva pri každom zásahu. */
export function enqueueVersusManagerPopup(data: ManagerPopupData): void {
  if (data.id === "magda" || !data.id) return;
  const now = Date.now();
  if (now - (versusLast.get(data.id) ?? -Infinity) < 60_000) return;
  if (queue.some((q) => q.id === data.id)) return;
  versusLast.set(data.id, now);
  emit([...queue, { ...data, versus: true, key: ++seq }]);
}

export function closeManagerPopup(key: number): void {
  if (queue[0]?.key === key) emit(queue.slice(1));
}

export function clearManagerPopups(onlyVersus = false): void {
  const next = onlyVersus ? queue.filter((q) => !q.versus) : [];
  versusLast.clear();
  if (next.length !== queue.length) emit(next);
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const empty: readonly ManagerPopup[] = [];
export function useManagerPopups(): readonly ManagerPopup[] {
  return useSyncExternalStore(subscribe, () => queue, () => empty);
}

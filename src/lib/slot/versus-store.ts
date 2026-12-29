/** Client-side view of the running VERSUS (turn log, live seats, link health) for the HUD and lobby. */
import { useSyncExternalStore } from "react";
import { emptyLive, type SeatLive, type TurnRec } from "./versus-live.ts";

export interface VersusUi {
  log: TurnRec[];
  mine: SeatLive;
  peer: SeatLive;
  /** Rounded seconds since the peer was heard. */
  peerAgo: number | null;
  offline: boolean;
  /** Local end is waiting for the authoritative result. */
  confirming: boolean;
}

const EMPTY: VersusUi = { log: [], mine: emptyLive(), peer: emptyLive(), peerAgo: null, offline: false, confirming: false };
let ui: VersusUi = EMPTY;
const subs = new Set<() => void>();
let packSink: ((opening: number, opened: number) => void) | null = null;

export const getVersusUi = () => ui;
export function setVersusUi(p: Partial<VersusUi>) {
  const keys = Object.keys(p) as (keyof VersusUi)[];
  if (keys.every((k) => ui[k] === p[k])) return;
  ui = { ...ui, ...p };
  subs.forEach((f) => f());
}
export function resetVersusUi() {
  setVersusUi(EMPTY);
}
export function useVersusUi(): VersusUi {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    getVersusUi,
    () => EMPTY,
  );
}
export function bindPackSink(f: typeof packSink) {
  packSink = f;
}
/** The winner tells the lobby which pack is being opened. */
export function reportPack(opening: number, opened: number) {
  packSink?.(opening, opened);
}

/**
 * Počas hry kontroluje len riadok verzií: pri návrate do hry (najviac raz za minútu) a každých 5 minút,
 * kým je hra na obrazovke. Dáta sa sťahujú iba pri zmene. Zvukové súbory sa menia pri ďalšom spustení.
 */
import { refreshLiveAudio } from "./audio";
import { gameConfigReady, loadGameConfig } from "./game-config-api";
import { contractTitlesReady, loadContractTitles } from "./job-titles";
import { fetchRevs, noteRevs, revChanged, revs } from "./live-rev.ts";
import { loadTicketNames, ticketNamesReady } from "./ticket-names";
import { loadCustomManagers } from "./custom-managers-sync";

export const LIVE_EVERY_MS = 5 * 60 * 1000;
export const LIVE_FOCUS_MS = 60 * 1000;

export function startLiveSync(): () => void {
  let at = Date.now();
  let busy = false;
  const check = async (gap: number) => {
    if (busy || document.visibilityState !== "visible" || Date.now() - at < gap) return;
    busy = true;
    at = Date.now();
    try {
      await revs();
      await Promise.allSettled([gameConfigReady, contractTitlesReady, ticketNamesReady]);
      const now = await fetchRevs();
      if (!now) return;
      noteRevs(now);
      const jobs: Promise<unknown>[] = [refreshLiveAudio()];
      if (revChanged("cfg", now)) jobs.push(loadGameConfig(false, true));
      if (revChanged("titles", now)) jobs.push(loadContractTitles());
      if (revChanged("names", now)) jobs.push(loadTicketNames());
      if (now.mgrs && revChanged("mgrs", now, "1")) jobs.push(loadCustomManagers());
      await Promise.allSettled(jobs);
    } finally {
      busy = false;
    }
  };
  const focus = () => void check(LIVE_FOCUS_MS);
  const timer = window.setInterval(() => void check(LIVE_EVERY_MS - 5000), LIVE_EVERY_MS);
  document.addEventListener("visibilitychange", focus);
  window.addEventListener("focus", focus);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", focus);
    window.removeEventListener("focus", focus);
  };
}

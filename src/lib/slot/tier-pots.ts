import type { TicketId } from "./symbols.ts";
import { DECK_TIERS } from "./deck.ts";

export interface TierPotTheme {
  tierId: string;
  tierIndex: number;
  mark: string;
  subtitle: string;
  accent: string;
  glow: string;
  /** Názvy 4 pot lístkov pre daný tier hráča. */
  labels: Record<TicketId, string>;
  /** Stručná poznámka pod pásom potov pri nízkej stávke (< 100 €). */
  lowBetNote: string;
}

export const TIER_POT_THEMES: readonly TierPotTheme[] = [
  {
    tierId: "kredit",
    tierIndex: 0,
    mark: "KREDIT POT",
    subtitle: "Dobíjací kupón",
    accent: "#9aa2ac",
    glow: "rgba(154, 162, 172, 0.35)",
    labels: { ulica: "1-KREDIT", okres: "2-KREDIT", kraj: "3-KREDIT", stat: "4-KREDIT" },
    lowBetNote: "1-KREDIT od 1 €",
  },
  {
    tierId: "sloboda",
    tierIndex: 1,
    mark: "SIM POT",
    subtitle: "Medený roaming",
    accent: "#d98842",
    glow: "rgba(217, 136, 66, 0.38)",
    labels: { ulica: "1-SIMKA", okres: "2-SIMKA", kraj: "3-SIMKA", stat: "4-SIMKA" },
    lowBetNote: "1-SIMKA od 1 €",
  },
  {
    tierId: "smart",
    tierIndex: 2,
    mark: "WIFI POT",
    subtitle: "Strieborný signál",
    accent: "#c4d2e0",
    glow: "rgba(196, 210, 224, 0.42)",
    labels: { ulica: "1-WIFI", okres: "2-WIFI", kraj: "3-WIFI", stat: "4-WIFI" },
    lowBetNote: "1-WIFI od 1 €",
  },
  {
    tierId: "telka",
    tierIndex: 3,
    mark: "ARCHÍV POT",
    subtitle: "Zlatý set-top",
    accent: "#f0be2a",
    glow: "rgba(240, 190, 42, 0.44)",
    labels: { ulica: "1-ARCHÍV", okres: "2-ARCHÍV", kraj: "3-ARCHÍV", stat: "4-ARCHÍV" },
    lowBetNote: "1-ARCHÍV od 1 €",
  },
  {
    tierId: "optika",
    tierIndex: 4,
    mark: "OPTIKA POT",
    subtitle: "Tyrkysové vlákno",
    accent: "#38d8f0",
    glow: "rgba(56, 216, 240, 0.45)",
    labels: { ulica: "1-VLÁKNO", okres: "2-VLÁKNO", kraj: "3-VLÁKNO", stat: "4-VLÁKNO" },
    lowBetNote: "1-VLÁKNO od 1 €",
  },
  {
    tierId: "duo",
    tierIndex: 5,
    mark: "DUO POT",
    subtitle: "Kobaltový dual-link",
    accent: "#6ea8ff",
    glow: "rgba(110, 168, 255, 0.46)",
    labels: { ulica: "1-DUO", okres: "2-DUO", kraj: "3-DUO", stat: "4-DUO" },
    lowBetNote: "1-DUO od 1 €",
  },
  {
    tierId: "fiveg",
    tierIndex: 6,
    mark: "5G POT",
    subtitle: "mmWave vysielač",
    accent: "#cb74ff",
    glow: "rgba(203, 116, 255, 0.48)",
    labels: { ulica: "1-5G", okres: "2-5G", kraj: "3-5G", stat: "4-5G" },
    lowBetNote: "1-5G od 1 €",
  },
  {
    tierId: "nekonecno",
    tierIndex: 7,
    mark: "NEKON POT",
    subtitle: "Karmínový tok",
    accent: "#ff4458",
    glow: "rgba(255, 68, 88, 0.48)",
    labels: { ulica: "1-NEKON", okres: "2-NEKON", kraj: "3-NEKON", stat: "4-NEKON" },
    lowBetNote: "1-NEKON od 1 €",
  },
  {
    tierId: "fttb4",
    tierIndex: 8,
    mark: "FTTB POT",
    subtitle: "Zlatý FTTB rack",
    accent: "#ffa524",
    glow: "rgba(255, 165, 36, 0.52)",
    labels: { ulica: "1-FTTB", okres: "2-FTTB", kraj: "3-FTTB", stat: "4-FTTB" },
    lowBetNote: "1-FTTB od 1 €",
  },
];

const DEFAULT_TICKET_NAMES: Record<TicketId, string> = {
  ulica: "1-FTTB",
  okres: "2-FTTB",
  kraj: "3-FTTB",
  stat: "4-FTTB",
};

export function tierPotTheme(tierIndex: number): TierPotTheme {
  const i = Math.min(TIER_POT_THEMES.length - 1, Math.max(0, Math.floor(Number.isFinite(tierIndex) ? tierIndex : 0)));
  return TIER_POT_THEMES[i]!;
}

/**
 * Názov pot lístka podľa aktuálneho tieru hráča.
 * Ak admin cez SmrtEga premenoval lístok na vlastný názov (iný než default 1-FTTB..4-FTTB), rešpektuje ho.
 */
export function tierPotLabel(tierIndex: number, id: TicketId, adminLabel?: string): string {
  if (adminLabel && adminLabel.trim() && adminLabel.trim() !== DEFAULT_TICKET_NAMES[id]) {
    return adminLabel.trim();
  }
  return tierPotTheme(tierIndex).labels[id];
}

export function allTierPotThemesMatchDeck(): boolean {
  return TIER_POT_THEMES.length === DECK_TIERS.length && TIER_POT_THEMES.every((p, i) => p.tierId === DECK_TIERS[i]!.id);
}

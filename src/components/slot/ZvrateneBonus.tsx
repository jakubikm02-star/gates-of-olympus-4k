import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import marcipanClap from "@/assets/koleso/marcipan-clap-512.webp";
import marcipanWin from "@/assets/koleso/marcipan-win-512.webp";
import marcipanShock from "@/assets/koleso/marcipan-shock-512.webp";
import marcipanShrug from "@/assets/koleso/marcipan-shrug-512.webp";
import { hasKontraDrop } from "@/lib/slot/deck";
import { subtractKontraDrop } from "@/lib/slot/bonus-kontra";
import { formatMoney } from "@/lib/slot/format";
import {
  blackCardPickCount,
  formatCompletedJokeParts,
  HUMOR_STYLE_META,
  HUMOR_STYLES,
  WHITE_CARD_MOD_META,
  ZVRATENE_JUDGES,
  type HumorStyle,
  type JudgeId,
  type ZvrateneWhiteCard,
} from "@/lib/slot/zvratene-cards";
import {
  canUsePaidClue,
  CODE_LEN,
  computeRoundSlotAssignments,
  computeStackState,
  decodeZvrateneRoundSubmission,
  defaultTargetPositions,
  encodeZvratenePick,
  encodeZvrateneRoundSubmission,
  MAX_PAID_CLUES,
  pickPaidClueSlot,
  resolveZvrateneShow,
  ZVRATENE_CLUE_ROUNDS,
  ZVRATENE_ROUNDS,
  zvrateneHintCost,
  zvrateneSecretCode,
  type ZvrateneOutcome,
  type ZvrateneShowDeal,
} from "@/lib/slot/zvratene-bonus";
import type { ChaseModKind } from "@/lib/slot/zasah";
import * as sfx from "@/lib/slot/audio";
import { CountUp } from "./CountUp";
import { KontraIcons } from "./KontraIcons";
import "./zvratene.css";

export interface ZvrateneBonusProps {
  show: ZvrateneShowDeal;
  picks0: number[];
  onPicks: (picks: number[]) => void;
  settle: (picks: readonly number[]) => { gross: number; net: number; tax: ChaseModKind | null };
  bet: number;
  balance?: number;
  onSpendHint?: (cost: number) => boolean;
  gold?: boolean;
  reduced: boolean;
  onFinish: (picks: number[]) => void;
}

type JudgeMood = "idle" | "yes" | "no" | "gold";

const ZVRATENE_WALKTHROUGH_KEY = "zvratene_walkthrough_v1";

function readWalkthroughDone(): boolean {
  try {
    return window.localStorage.getItem(ZVRATENE_WALKTHROUGH_KEY) === "done";
  } catch {
    return false;
  }
}

function markWalkthroughDone(): void {
  try {
    window.localStorage.setItem(ZVRATENE_WALKTHROUGH_KEY, "done");
  } catch {
    // ignore storage failures (private mode / quota)
  }
}

/** High-contrast geometric inline SVG for the 4 Code Breaker symbols (● ▲ ◆ ★). */
function CodeSymbolSvg({ style, className = "" }: { style: HumorStyle; className?: string }) {
  const color = HUMOR_STYLE_META[style].accent;
  return (
    <svg
      viewBox="0 0 24 24"
      className={`zv-sym-svg ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      {style === "cierny" ? (
        <circle cx="12" cy="12" r="8.2" fill={color} stroke="#070b14" strokeWidth="2.2" />
      ) : style === "absurd" ? (
        <polygon
          points="12,3.1 21,19.9 3,19.9"
          fill={color}
          stroke="#070b14"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      ) : style === "politika" ? (
        <polygon
          points="12,2.4 21.6,12 12,21.6 2.4,12"
          fill={color}
          stroke="#070b14"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      ) : (
        <polygon
          points="12,2.2 15,8.4 21.8,9.3 16.9,14 18.1,20.8 12,17.5 5.9,20.8 7.1,14 2.2,9.3 9,8.4"
          fill={color}
          stroke="#070b14"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/** Crisp dark-backed badge around a CodeSymbolSvg for instant readability on both light & dark cards. */
function CodeSymbolBadge({
  style,
  size = "md",
}: {
  style: HumorStyle;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const meta = HUMOR_STYLE_META[style];
  return (
    <span
      className={`zv-sym-badge is-${size}`}
      style={{ ["--sym" as string]: meta.accent }}
      aria-label={`${meta.symbolName} (${meta.short})`}
    >
      <CodeSymbolSvg style={style} />
    </span>
  );
}

/** Strips redundant trailing period from white card text so Master veta never shows ". ," or "..". */
function cleanMasterSlotText(raw: string, nextSegment = ""): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  const nextTrim = nextSegment.trimStart();
  const nextStartsPunct = /^[,.;:!?–—)]/.test(nextTrim);
  if (nextStartsPunct) {
    return trimmed.replace(/[.]+$/, "");
  }
  return trimmed.replace(/.$/, "");
}

function judgeArt(id: JudgeId, state: JudgeMood): string {
  if (id === "pato") return "/zvratene/judge-pato.webp";
  if (id === "marcipan") {
    if (state === "gold") return marcipanShock;
    if (state === "yes") return marcipanWin;
    if (state === "no") return marcipanShrug;
    return marcipanClap;
  }
  if (state === "gold") return "/deck/pharmacy/pharmacist-handover.webp";
  if (state === "yes") return "/deck/pharmacy/pharmacist-smirk.webp";
  if (state === "no") return "/deck/pharmacy/pharmacist-greet.webp";
  return "/deck/pharmacy/pharmacist-idle.webp";
}

function fmtX(x: number): string {
  const r = Math.round(x * 100) / 100;
  return Number.isInteger(r) ? `${r}×` : `${r.toFixed(2).replace(/\.?0+$/, "").replace(".", ",")}×`;
}

const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 37) % 100}%`,
  delay: `${((i * 19) % 14) * 0.08}s`,
  dur: `${1.8 + ((i * 7) % 6) * 0.22}s`,
}));

const EMPTY_SLOTS: (HumorStyle | null)[] = [null, null, null, null];
const ALL_TARGETS = [0, 1, 2, 3];

interface TourStepDef {
  id: string;
  target: string;
  fallbackTarget?: string;
  title: string;
  body: string;
  showSymbols?: boolean;
  showMods?: boolean;
}

const TOUR_STEPS: readonly TourStepDef[] = [
  {
    id: "secret-code",
    target: "secret-code",
    title: "Tajný kód · FINÁLNE KOLO",
    body: "Hore je skrytý 4-miestny kód, ktorý lúštiš do 4. kola. Tvoria ho 4 jednoduché, jasne odlíšené symboly (môžu sa opakovať):",
    showSymbols: true,
  },
  {
    id: "black-slots",
    target: "play-slots",
    fallbackTarget: "black-card",
    title: "Čierna karta & cieľové pozície",
    body: "Počet medzier na čiernej karte (1–3) určuje, koľko pozícií kódu v tomto kole testuješ — žiadne mŕtve sloty! Kliknutím na slot 1–4 dole si kedykoľvek prepneš, ktoré pozície chceš otestovať.",
  },
  {
    id: "hand-area",
    target: "hand-area",
    title: "Biele karty & 3 mody",
    body: "Každá kôpka má hore výrazný odznak svojho symbolu. Približne štvrtina kariet nesie špeciálny 1-ikonový mod:",
    showMods: true,
  },
  {
    id: "clues-judges",
    target: "clues-history",
    fallbackTarget: "judges-area",
    title: "Stopy ✓/◯, porota & ? Nápoveda",
    body: "✓ znamená správny symbol na správnom mieste, ◯ správny symbol na inom mieste. Porota má 3 role: PAŤO (odpor kódu), Marcipán (× za kombo a mody), Lekárnik (bonus za diverzitu symbolov). Platenú ? Nápovedu môžeš použiť max 1× za hru.",
  },
  {
    id: "final-round",
    target: "round-pills",
    fallbackTarget: "secret-code",
    title: "4. FINÁLNE KOLO · Master veta",
    body: "Vo 4. kole skladáš 4-dielnu Master vetu zo zlatých slotov (pozície zamknuté cez ⚡ OVERLOAD sú už predvyplnené). Pri 4/4 ✓ odpáliš Zlatý bzučiak, zrazíš PAŤA o −90 % a berieš garantovaný Predpis!",
  },
];

export function ZvrateneBonus({
  show,
  picks0,
  onPicks,
  settle,
  bet,
  balance = 0,
  onSpendHint,
  gold = false,
  reduced,
  onFinish,
}: ZvrateneBonusProps) {
  const [picks, setPicks] = useState<number[]>(() => picks0.slice(0, ZVRATENE_ROUNDS));
  const [phase, setPhase] = useState<"pick" | "reveal" | "summary">(() =>
    picks0.length >= ZVRATENE_ROUNDS ? "summary" : "pick",
  );
  const [draftSlots, setDraftSlots] = useState<(HumorStyle | null)[]>(EMPTY_SLOTS);
  const [revealedHints, setRevealedHints] = useState<boolean[]>([false, false, false, false]);
  const [hintError, setHintError] = useState(false);

  // Interactive 5-step walkthrough tutorial
  const [tourStep, setTourStep] = useState<number | null>(() => {
    if (picks0.length >= ZVRATENE_ROUNDS) return null;
    if (typeof window === "undefined") return null;
    return readWalkthroughDone() ? null : 0;
  });
  const [tourRect, setTourRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const secretCode = useMemo(() => zvrateneSecretCode(show), [show]);
  const hintCost = useMemo(() => zvrateneHintCost(bet), [bet]);

  const partialOutcome: ZvrateneOutcome | null = useMemo(
    () => (picks.length > 0 ? resolveZvrateneShow(show, picks) : null),
    [show, picks],
  );

  const scannerRevealedSlots = partialOutcome?.scannerRevealedSlots ?? [false, false, false, false];
  const overloadLockedSlots = partialOutcome?.overloadLockedSlots ?? [false, false, false, false];

  const effectiveRevealed = useMemo(
    () => [0, 1, 2, 3].map((i) => Boolean(revealedHints[i] || scannerRevealedSlots[i] || overloadLockedSlots[i])),
    [revealedHints, scannerRevealedSlots, overloadLockedSlots],
  );

  const paidCluesUsed = useMemo(() => revealedHints.filter(Boolean).length, [revealedHints]);
  const paidClueUsedUp = paidCluesUsed >= MAX_PAID_CLUES;

  const roundIndex = Math.min(picks.length, ZVRATENE_ROUNDS - 1);
  const displayRoundIndex = phase === "reveal" ? Math.max(0, picks.length - 1) : roundIndex;
  const currentDeal = show.rounds[displayRoundIndex];
  const requiredAnswers = useMemo(
    () => (currentDeal.isFinal ? CODE_LEN : blackCardPickCount(currentDeal.black)),
    [currentDeal],
  );

  const [activeTargets, setActiveTargets] = useState<number[]>(() =>
    defaultTargetPositions(
      show.rounds[0].isFinal ? CODE_LEN : blackCardPickCount(show.rounds[0].black),
      [false, false, false, false],
      [false, false, false, false],
    ),
  );

  // ULT-178: aktívna prázdna pozícia vybraná na presun (ťuknutie na ňu ju vyberie, ďalšie ťuknutie na inú pozíciu ju tam presunie)
  const [moveSource, setMoveSource] = useState<number | null>(null);

  // Sync activeTargets & prefill OVERLOAD-locked slots whenever entering a new pick round
  useEffect(() => {
    if (phase !== "pick") return;
    setMoveSource(null);
    const deal = show.rounds[roundIndex];
    if (deal.isFinal) {
      setActiveTargets(ALL_TARGETS);
      setDraftSlots([0, 1, 2, 3].map((i) => (overloadLockedSlots[i] ? secretCode[i] : null)));
    } else {
      const need = blackCardPickCount(deal.black);
      setActiveTargets(defaultTargetPositions(need, overloadLockedSlots, effectiveRevealed));
      setDraftSlots(EMPTY_SLOTS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, roundIndex, show]);

  const pastSubmissions = useMemo(
    () => (partialOutcome ? partialOutcome.rounds.map((rr) => rr.testedSlots) : picks.map((p) => decodeZvrateneRoundSubmission(p))),
    [partialOutcome, picks],
  );

  const stackState = useMemo(
    () => computeStackState(show.stacks, pastSubmissions, phase === "pick" ? draftSlots : EMPTY_SLOTS),
    [show.stacks, pastSubmissions, phase, draftSlots],
  );

  const [settled, setSettled] = useState<{ gross: number; net: number; tax: ChaseModKind | null } | null>(() =>
    picks0.length >= ZVRATENE_ROUNDS ? settle(picks0.slice(0, ZVRATENE_ROUNDS)) : null,
  );

  const revealRound =
    phase === "reveal" && partialOutcome ? partialOutcome.rounds[picks.length - 1] ?? null : null;

  const finalRoundResult = partialOutcome?.rounds[ZVRATENE_ROUNDS - 1] ?? null;
  const clueHistory = useMemo(
    () => (partialOutcome ? partialOutcome.rounds.filter((r) => !r.isFinal) : []),
    [partialOutcome],
  );

  const runningX = partialOutcome?.totalX ?? 0;
  const patoPowerPct = partialOutcome?.patoPowerPct ?? 100;
  const patoDeltaPct = partialOutcome?.patoDeltaPct ?? 0;
  const uniqueSymbolsTested = partialOutcome?.uniqueArrowsTested ?? [];

  const slotAssignments = useMemo(
    () =>
      computeRoundSlotAssignments(
        currentDeal.black,
        draftSlots,
        stackState.draftCards,
        currentDeal.isFinal ? ALL_TARGETS : activeTargets,
        currentDeal.isFinal,
      ),
    [currentDeal.black, currentDeal.isFinal, draftSlots, stackState.draftCards, activeTargets],
  );

  const filledCount = useMemo(
    () =>
      currentDeal.isFinal
        ? draftSlots.filter(Boolean).length
        : activeTargets.filter((pos) => draftSlots[pos] !== null).length,
    [currentDeal.isFinal, draftSlots, activeTargets],
  );

  const canSubmit = phase === "pick" && filledCount === requiredAnswers;
  const allHintsRevealed = effectiveRevealed.every(Boolean);
  const canBuyHint =
    phase === "pick" &&
    canUsePaidClue(paidCluesUsed, effectiveRevealed) &&
    Boolean(onSpendHint) &&
    balance + 1e-6 >= hintCost;

  // Sentence answer cards for live preview on the black card (K1–K3)
  const liveAnswerCards = useMemo<(ZvrateneWhiteCard | null)[]>(() => {
    if (revealRound) return [...revealRound.answerCards];
    if (currentDeal.isFinal) return stackState.draftCards;
    return activeTargets.map((pos) => (draftSlots[pos] ? stackState.draftCards[pos] : null));
  }, [revealRound, currentDeal.isFinal, activeTargets, draftSlots, stackState.draftCards]);

  const formattedJoke = useMemo(
    () => formatCompletedJokeParts(currentDeal.black, liveAnswerCards),
    [currentDeal.black, liveAnswerCards],
  );

  // ULT-104: po kompletnom zložení vety ju vytiahni do zorného poľa (mobil) + krátky zlatý pulz
  const prevCanSubmitRef = useRef(false);
  useEffect(() => {
    const was = prevCanSubmitRef.current;
    prevCanSubmitRef.current = canSubmit;
    if (!canSubmit || was) return;
    const root = overlayRef.current;
    const card = root?.querySelector<HTMLElement>(".zv-black-card");
    if (!card) return;
    let stage: HTMLElement | null = card.parentElement;
    while (stage) {
      const oy = window.getComputedStyle(stage).overflowY;
      if ((oy === "auto" || oy === "scroll") && stage.scrollHeight > stage.clientHeight + 1) break;
      stage = stage.parentElement;
    }
    const cr = card.getBoundingClientRect();
    const sr = stage ? stage.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const viewTop = Math.max(sr.top, 0);
    const viewBottom = Math.min(sr.bottom, window.innerHeight);
    const margin = 8;
    const fullyVisible = cr.top >= viewTop - 1 && cr.bottom <= viewBottom + 1;
    if (!fullyVisible) {
      const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
      if (stage) {
        stage.scrollTo({ top: Math.max(0, stage.scrollTop + (cr.top - viewTop) - margin), behavior });
      } else {
        card.scrollIntoView({ block: "start", behavior });
      }
    }
    card.classList.remove("is-sentence-done");
    void card.offsetWidth;
    card.classList.add("is-sentence-done");
    const t = window.setTimeout(() => card.classList.remove("is-sentence-done"), 1400);
    return () => {
      window.clearTimeout(t);
      card.classList.remove("is-sentence-done");
    };
  }, [canSubmit, reduced]);

  const closeTour = useCallback(() => {
    sfx.playClick();
    markWalkthroughDone();
    setTourStep(null);
  }, []);

  const openTour = useCallback(() => {
    sfx.playClick();
    setTourStep(0);
  }, []);

  // Measure highlighted element for walkthrough spotlight
  useLayoutEffect(() => {
    if (tourStep === null) {
      setTourRect(null);
      return;
    }
    const step = TOUR_STEPS[tourStep];
    if (!step) return;

    const measure = () => {
      const root = overlayRef.current;
      if (!root) return;
      const el =
        root.querySelector<HTMLElement>(`[data-zv-tour="${step.target}"]`) ??
        (step.fallbackTarget ? root.querySelector<HTMLElement>(`[data-zv-tour="${step.fallbackTarget}"]`) : null);
      if (!el) {
        setTourRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setTourRect(null);
        return;
      }
      setTourRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };

    // Ensure target is scrolled into view if inside scrollable stage
    const root = overlayRef.current;
    const el =
      root?.querySelector<HTMLElement>(`[data-zv-tour="${step.target}"]`) ??
      (step.fallbackTarget ? root?.querySelector<HTMLElement>(`[data-zv-tour="${step.fallbackTarget}"]`) : null);
    if (el) {
      el.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    }

    measure();
    const raf = window.requestAnimationFrame(measure);
    const stageEl = root?.querySelector<HTMLElement>(".zv-center-stage");
    window.addEventListener("resize", measure);
    stageEl?.addEventListener("scroll", measure, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      stageEl?.removeEventListener("scroll", measure);
    };
  }, [tourStep, phase, reduced]);

  const handleToggleTarget = useCallback(
    (pos: number) => {
      if (phase !== "pick" || currentDeal.isFinal) return;
      if (activeTargets.includes(pos)) {
        if (draftSlots[pos] !== null) {
          // Vyplnená aktívna pozícia: odober kartu, aby sa dala vymeniť odpoveď.
          sfx.playClick();
          setMoveSource(null);
          setDraftSlots((prev) => {
            const next = [...prev];
            next[pos] = null;
            return next;
          });
          return;
        }
        // Prázdna aktívna pozícia: vyber ju na presun (ďalšie ťuknutie na ňu výber zruší).
        sfx.playClick();
        setMoveSource((prev) => (prev === pos ? null : pos));
        return;
      }
      sfx.playClick();
      const selected =
        moveSource !== null && activeTargets.includes(moveSource) && draftSlots[moveSource] === null ? moveSource : null;
      const emptyTargets = activeTargets.filter((t) => draftSlots[t] === null);
      const toRemove =
        selected ??
        (emptyTargets.length > 0 ? emptyTargets[emptyTargets.length - 1] : activeTargets[activeTargets.length - 1]);
      setMoveSource(null);
      const nextTargets = activeTargets.filter((t) => t !== toRemove).concat(pos).sort((a, b) => a - b);
      setActiveTargets(nextTargets);
      setDraftSlots((prev) => {
        const next = [...prev];
        next[toRemove] = null;
        return next;
      });
    },
    [phase, currentDeal.isFinal, activeTargets, draftSlots, moveSource],
  );

  const handlePlayFromStack = useCallback(
    (style: HumorStyle) => {
      if (phase !== "pick") return;
      const targets = currentDeal.isFinal ? ALL_TARGETS : activeTargets;
      const nextEmpty = targets.find((pos) => draftSlots[pos] === null);
      if (nextEmpty === undefined) return;
      sfx.playClick();
      setDraftSlots((prev) => {
        const next = [...prev];
        next[nextEmpty] = style;
        return next;
      });
    },
    [phase, currentDeal.isFinal, activeTargets, draftSlots],
  );

  const handleRemoveSlot = useCallback(
    (pos: number) => {
      if (phase !== "pick") return;
      if (currentDeal.isFinal && overloadLockedSlots[pos]) return;
      if (!draftSlots[pos]) return;
      sfx.playClick();
      setDraftSlots((prev) => {
        const next = [...prev];
        next[pos] = null;
        return next;
      });
    },
    [phase, currentDeal.isFinal, overloadLockedSlots, draftSlots],
  );

  const handleClearSlots = useCallback(() => {
    if (phase !== "pick") return;
    sfx.playClick();
    if (currentDeal.isFinal) {
      setDraftSlots([0, 1, 2, 3].map((i) => (overloadLockedSlots[i] ? secretCode[i] : null)));
    } else {
      setDraftSlots(EMPTY_SLOTS);
    }
  }, [phase, currentDeal.isFinal, overloadLockedSlots, secretCode]);

  const handleBuyHint = useCallback(() => {
    if (!canBuyHint || !onSpendHint) return;
    const slot = pickPaidClueSlot(paidCluesUsed, effectiveRevealed);
    if (slot === null) return;
    const paid = onSpendHint(hintCost);
    if (!paid) {
      setHintError(true);
      window.setTimeout(() => setHintError(false), 900);
      return;
    }
    sfx.playEvent("ev_zvr_hint", () => sfx.playWin("spark"));
    setRevealedHints((prev) => {
      const next = [...prev];
      next[slot] = true;
      return next;
    });
  }, [canBuyHint, onSpendHint, paidCluesUsed, effectiveRevealed, hintCost]);

  const handleSubmitRound = useCallback(() => {
    if (!canSubmit) return;
    const encoded = currentDeal.isFinal
      ? encodeZvratenePick(draftSlots.map((s) => s ?? HUMOR_STYLES[0]))
      : encodeZvrateneRoundSubmission(draftSlots);
    const nextPicks = [...picks, encoded];
    const nextOut = resolveZvrateneShow(show, nextPicks);
    const rr = nextOut.rounds[nextPicks.length - 1];

    if (rr?.isFinal) {
      if (nextOut.cracked) sfx.playEvent("ev_zvr_crack", () => sfx.playBigWin());
      else if (nextOut.finalExact >= 2) sfx.playEvent("ev_zvr_final", () => sfx.playWin("full"));
      else sfx.playClick();
    } else if (rr) {
      if (rr.modTriggers.overloadLocked.length > 0 || rr.modTriggers.scannerRevealed.length > 0) {
        sfx.playEvent("ev_zvr_mod", () => sfx.playWin("full"));
      } else if (rr.feedback.exact >= 1) {
        sfx.playEvent("ev_zvr_exact", () => sfx.playWin("spark"));
      } else if (rr.feedback.partial >= 1 || rr.judgeBonuses.marcipanX > 0 || rr.judgeBonuses.lekarnikX > 0) {
        sfx.playEvent("ev_zvr_partial", () => sfx.playWin("spark"));
      } else {
        sfx.playClick();
      }
    }

    setPicks(nextPicks);
    onPicks(nextPicks);
    setPhase("reveal");
  }, [canSubmit, currentDeal.isFinal, draftSlots, picks, show, onPicks]);

  const handleNext = useCallback(() => {
    if (phase !== "reveal") return;
    sfx.playClick();
    if (picks.length >= ZVRATENE_ROUNDS) {
      const res = settle(picks);
      setSettled(res);
      setPhase("summary");
    } else {
      setPhase("pick");
    }
  }, [phase, picks, settle]);

  const handleDone = useCallback(() => {
    sfx.playClick();
    onFinish(picks);
  }, [onFinish, picks]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (tourStep !== null) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeTour();
        } else if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (tourStep >= TOUR_STEPS.length - 1) closeTour();
          else {
            sfx.playClick();
            setTourStep((s) => (s === null ? null : Math.min(TOUR_STEPS.length - 1, s + 1)));
          }
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          if (tourStep > 0) {
            sfx.playClick();
            setTourStep((s) => (s === null ? null : Math.max(0, s - 1)));
          }
        }
        return;
      }

      if (phase === "summary" && (e.key === "Enter" || e.key === " " || e.key === "Escape")) {
        e.preventDefault();
        handleDone();
      } else if (phase === "reveal" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        handleNext();
      } else if (phase === "pick" && e.key === "Enter" && canSubmit) {
        e.preventDefault();
        handleSubmitRound();
      } else if (phase === "pick" && e.key === "Backspace") {
        const targets = currentDeal.isFinal ? ALL_TARGETS : activeTargets;
        const lastFilled = [...targets]
          .reverse()
          .find((pos) => draftSlots[pos] !== null && !(currentDeal.isFinal && overloadLockedSlots[pos]));
        if (lastFilled !== undefined) {
          e.preventDefault();
          handleRemoveSlot(lastFilled);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tourStep, closeTour, phase, handleDone, handleNext, canSubmit, handleSubmitRound, currentDeal.isFinal, activeTargets, draftSlots, overloadLockedSlots, handleRemoveSlot]);

  const judgeStates: readonly JudgeMood[] = useMemo(() => {
    if (phase === "summary" && partialOutcome?.goldenBuzzer) return ["gold", "gold", "gold"];
    if (revealRound) {
      if (revealRound.isFinal && partialOutcome?.cracked) return ["gold", "gold", "gold"];
      return revealRound.votes.map((v) => (v ? "yes" : "no")) as [JudgeMood, JudgeMood, JudgeMood];
    }
    return ["idle", "idle", "idle"];
  }, [phase, partialOutcome, revealRound]);

  const masterSlotDisplays = useMemo(() => {
    return Array.from({ length: CODE_LEN }, (_, idx) => {
      if (revealRound?.isFinal && partialOutcome) {
        return partialOutcome.masterSentence.slots[idx];
      }
      const style = draftSlots[idx];
      const card = style ? stackState.draftCards[idx] : null;
      return {
        index: idx,
        text: card?.text ?? null,
        style,
        golden: Boolean(overloadLockedSlots[idx]),
        lockedByOverload: Boolean(overloadLockedSlots[idx]),
      };
    });
  }, [revealRound, partialOutcome, draftSlots, stackState.draftCards, overloadLockedSlots]);

  // Compute smart clamped position for the walkthrough popover card
  const tourCardStyle = useMemo(() => {
    if (tourStep === null || typeof window === "undefined") return undefined;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(368, vw - 24);
    const estH = 248;

    if (!tourRect) {
      return {
        left: Math.round((vw - cardW) / 2),
        top: Math.max(12, Math.round((vh - estH) / 2)),
        width: cardW,
      };
    }

    const pad = 12;
    const spaceBelow = vh - (tourRect.top + tourRect.height + pad);
    const spaceAbove = tourRect.top - pad;
    let top: number;
    if (spaceBelow >= estH || spaceBelow >= spaceAbove) {
      top = Math.min(vh - estH - 12, tourRect.top + tourRect.height + pad);
    } else {
      top = Math.max(12, tourRect.top - estH - pad);
    }
    top = Math.max(12, Math.min(vh - estH - 12, top));

    const centerX = tourRect.left + tourRect.width / 2;
    const left = Math.max(12, Math.min(vw - cardW - 12, Math.round(centerX - cardW / 2)));
    return { left, top: Math.round(top), width: cardW };
  }, [tourStep, tourRect]);

  const activeTourStep = tourStep !== null ? TOUR_STEPS[tourStep] : null;

  return (
    <div
      ref={overlayRef}
      className={`zv-overlay${gold ? " is-gold" : ""}${phase === "summary" && partialOutcome?.goldenBuzzer ? " is-buzzer" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Zvrátené karty: Modded Code Breaker"
    >
      <div className="zv-stage-bg" aria-hidden="true">
        <div className="zv-spot zv-spot-l" />
        <div className="zv-spot zv-spot-c" />
        <div className="zv-spot zv-spot-r" />
        <div className="zv-floor-glow" />
      </div>

      {!reduced &&
      ((phase === "summary" && partialOutcome?.goldenBuzzer) || (revealRound?.isFinal && partialOutcome?.cracked)) ? (
        <div className="zv-confetti" aria-hidden="true">
          {CONFETTI.map((c) => (
            <span key={c.id} className="zv-conf" style={{ left: c.left, animationDelay: c.delay, animationDuration: c.dur }} />
          ))}
        </div>
      ) : null}

      <div className="zv-shell">
        <header className="zv-top-bar">
          <div className="zv-brand">
            <span className="zv-brand-tag">{gold ? "★ ZLATÉ ZVRÁTENÉ KARTY" : "ZVRÁTENÉ KARTY"}</span>
            <span className="zv-brand-sub">MODDED CODE BREAKER</span>
          </div>

          <div className="zv-round-pills" data-zv-tour="round-pills" aria-label="Priebeh kôl">
            {Array.from({ length: ZVRATENE_ROUNDS }, (_, i) => {
              const rr = partialOutcome?.rounds[i];
              const isFinalPill = i === ZVRATENE_ROUNDS - 1;
              const isCurrent = phase !== "summary" && i === displayRoundIndex;
              const cls = rr
                ? rr.isFinal
                  ? partialOutcome?.cracked
                    ? "is-hit"
                    : partialOutcome!.finalExact >= 2
                      ? "is-wild"
                      : "is-miss"
                  : rr.feedback.exact >= 1
                    ? "is-hit"
                    : rr.feedback.partial >= 1
                      ? "is-wild"
                      : "is-miss"
                : isCurrent
                  ? "is-now"
                  : "";
              return (
                <span key={i} className={`zv-rpill ${cls}${isFinalPill ? " is-final-pill" : ""}`}>
                  {isFinalPill ? "FINÁLE" : `K${i + 1}`}
                  {rr
                    ? rr.isFinal
                      ? ` ${partialOutcome!.finalExact}/4`
                      : ` ✓${rr.feedback.exact}`
                    : ""}
                </span>
              );
            })}
          </div>

          <div className="zv-top-right">
            {phase !== "summary" ? (
              <button
                type="button"
                className="zv-guide-btn"
                onClick={openTour}
                title="Spustiť interaktívny návod krok za krokom"
                aria-label="Návod"
              >
                <span className="zv-guide-ico">?</span>
                <span>Návod</span>
              </button>
            ) : (
              <button
                type="button"
                className="zv-close-summary-btn"
                onClick={handleDone}
                title="Zobrať výhru a zavrieť (Esc / Enter)"
                aria-label="Zobrať výhru a zavrieť"
              >
                ×
              </button>
            )}

            <div className="zv-score-box">
              <span className="zv-score-lbl">VÝHRA</span>
              <span className="zv-score-val">
                {formatMoney(settled ? settled.net : +(runningX * bet).toFixed(2))}
              </span>
            </div>
          </div>
        </header>

        {/* 3 Judges Desk — clean, breathable, unclipped layout */}
        <section className="zv-judges-area" data-zv-tour="judges-area" aria-label="Porota">
          <div className="zv-judges-row">
            {ZVRATENE_JUDGES.map((j, idx) => {
              const st = judgeStates[idx];
              const reaction = revealRound
                ? revealRound.reactions[idx]
                : phase === "summary" && partialOutcome?.goldenBuzzer
                  ? j.goldLine
                  : null;

              const roleStat =
                j.id === "pato"
                  ? `Odpor ${patoPowerPct}%`
                  : j.id === "marcipan"
                    ? `+${fmtX(partialOutcome?.judgeSummary.marcipan.multX ?? 0)}`
                    : `${uniqueSymbolsTested.length}/4 · +${fmtX(partialOutcome?.judgeSummary.lekarnik.multX ?? 0)}`;

              const roundBoost =
                revealRound && j.id === "pato" && revealRound.judgeBonuses.patoCodeX > 0
                  ? `+${fmtX(revealRound.judgeBonuses.patoCodeX)}`
                  : revealRound && j.id === "marcipan" && revealRound.judgeBonuses.marcipanX > 0
                    ? `+${fmtX(revealRound.judgeBonuses.marcipanX)}`
                    : revealRound && j.id === "lekarnik" && revealRound.judgeBonuses.lekarnikX > 0
                      ? `+${fmtX(revealRound.judgeBonuses.lekarnikX)}`
                      : null;

              return (
                <div key={j.id} className={`zv-judge-col is-${st} is-j-${j.id}`}>
                  <div className="zv-judge-card-top">
                    <div className="zv-judge-portrait">
                      <img src={judgeArt(j.id, st)} alt={j.name} draggable={false} />
                      {st === "yes" ? <span className="zv-stamp is-yes">ÁNO</span> : null}
                      {st === "no" ? <span className="zv-stamp is-no">✕</span> : null}
                      {st === "gold" ? <span className="zv-stamp is-gold">★</span> : null}
                    </div>
                    <div className="zv-judge-meta">
                      <span className="zv-judge-name">{j.name}</span>
                      <span className="zv-judge-role-pill">{j.roleBadge}</span>
                      <span className={`zv-judge-stat${roundBoost ? " is-boost" : ""}`}>
                        {roleStat}
                        {roundBoost ? <b> ({roundBoost})</b> : null}
                      </span>
                    </div>
                  </div>
                  {reaction ? <div className="zv-bubble">{reaction}</div> : null}
                </div>
              );
            })}
          </div>

          <div className="zv-desk-rail" aria-hidden="true">
            <span className={`zv-dome${judgeStates[0] === "no" ? " is-red" : judgeStates[0] === "yes" ? " is-green" : judgeStates[0] === "gold" ? " is-gold" : ""}`}>
              {judgeStates[0] === "no" ? "✕" : judgeStates[0] === "yes" ? "✓" : judgeStates[0] === "gold" ? "★" : ""}
            </span>
            <span className={`zv-dome is-gold-dome${judgeStates[1] === "gold" ? " is-gold" : judgeStates[1] === "no" ? " is-red" : judgeStates[1] === "yes" ? " is-green" : ""}`}>
              {judgeStates[1] === "no" ? "✕" : judgeStates[1] === "yes" ? "✓" : "★"}
            </span>
            <span className={`zv-dome${judgeStates[2] === "no" ? " is-red" : judgeStates[2] === "yes" ? " is-green" : judgeStates[2] === "gold" ? " is-gold" : ""}`}>
              {judgeStates[2] === "no" ? "✕" : judgeStates[2] === "yes" ? "✓" : judgeStates[2] === "gold" ? "★" : ""}
            </span>
          </div>
        </section>

        {phase !== "summary" ? (
          <>
            <section className="zv-center-stage">
              {/* Code Breaker board */}
              <div className={`zv-cb${currentDeal.isFinal ? " is-final-mode" : ""}`} aria-label="Code Breaker">
                <div className="zv-cb-final-bar">
                  <div className="zv-cb-final-left" data-zv-tour="secret-code">
                    <span className="zv-cb-final-title">🔐 FINÁLNE KOLO</span>
                    <div className="zv-cb-secret-slots" aria-label="Skrytý kód">
                      {secretCode.map((st, idx) => {
                        const meta = HUMOR_STYLE_META[st];
                        const isFinalReveal = Boolean(finalRoundResult);
                        const matched = finalRoundResult?.finalMatches?.[idx];
                        const playedStyle = finalRoundResult?.testedSlots[idx];
                        const playedMeta = playedStyle ? HUMOR_STYLE_META[playedStyle] : null;
                        const isLockedOverload = overloadLockedSlots[idx];
                        const isScanned = scannerRevealedSlots[idx];
                        const isHinted = revealedHints[idx];
                        const unlocked = isFinalReveal || isLockedOverload || isScanned || isHinted;

                        if (isFinalReveal && playedStyle && playedMeta) {
                          return (
                            <span
                              key={idx}
                              className={`zv-cb-secret-slot is-final-${matched ? "ok" : "no"}${matched ? " is-gold-unlock" : ""}`}
                              style={{ ["--cb" as string]: matched ? "#facc15" : "#f87171" }}
                              title={
                                matched
                                  ? `Zlatý slot ${idx + 1}: trafený (${meta.symbol} ${meta.symbolName})`
                                  : `Pozícia ${idx + 1}: netrafená (kód bol ${meta.symbol} ${meta.symbolName})`
                              }
                            >
                              <b className="zv-cb-final-mark">{matched ? "✓" : "✕"}</b>
                              <CodeSymbolSvg style={playedStyle} className="is-slot-sym" />
                              {!matched ? (
                                <em className="zv-cb-final-true" title={`Správny symbol: ${meta.symbol} ${meta.symbolName}`}>
                                  <CodeSymbolSvg style={st} className="is-tiny-sym" />
                                </em>
                              ) : null}
                            </span>
                          );
                        }

                        return (
                          <span
                            key={idx}
                            className={`zv-cb-secret-slot${
                              isLockedOverload
                                ? " is-overload-locked"
                                : isScanned
                                  ? " is-scanner-revealed"
                                  : isHinted
                                    ? " is-hinted"
                                    : " is-locked"
                            }`}
                            style={unlocked ? { ["--cb" as string]: isLockedOverload ? "#4ade80" : meta.accent } : undefined}
                            title={
                              isLockedOverload
                                ? `⚡ OVERLOAD zamknuté do finále: ${meta.symbol} ${meta.symbolName} (${meta.short})`
                                : isScanned
                                  ? `📡 SCANNER odhalil: ${meta.symbol} ${meta.symbolName} (${meta.short})`
                                  : isHinted
                                    ? `Odhalené nápovedou: ${meta.symbol} ${meta.symbolName} (${meta.short})`
                                    : `Zamknutá pozícia ${idx + 1}`
                            }
                          >
                            {unlocked ? (
                              <>
                                <CodeSymbolSvg style={st} className="is-slot-sym" />
                                <small className="zv-cb-src-tag">
                                  {isLockedOverload ? "⚡" : isScanned ? "📡" : "?"}
                                </small>
                              </>
                            ) : (
                              <span className="zv-cb-q">{idx + 1}</span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Lekárnik symbol diversity mini-meter */}
                  <div className="zv-div-mini" title="Lekárnik · Diverzita symbolov (otestuj rôzne symboly ● ▲ ◆ ★ v K1–K3)">
                    {HUMOR_STYLES.map((st) => {
                      const m = HUMOR_STYLE_META[st];
                      const done = uniqueSymbolsTested.includes(st);
                      return (
                        <span
                          key={st}
                          className={`zv-div-dot${done ? " is-on" : ""}`}
                          style={{ ["--cb" as string]: m.accent }}
                          title={`${m.symbol} ${m.symbolName} (${m.short})${done ? " — otestované ✓" : ""}`}
                        >
                          <CodeSymbolSvg style={st} className="is-div-sym" />
                        </span>
                      );
                    })}
                  </div>

                  {onSpendHint ? (
                    <button
                      type="button"
                      className={`zv-hint-btn${hintError ? " is-err" : ""}${paidClueUsedUp ? " is-used" : ""}`}
                      disabled={!canBuyHint}
                      onClick={handleBuyHint}
                      title={
                        paidClueUsedUp
                          ? "Platená nápoveda už bola použitá (max 1× za hru · 📡 SCANNER funguje nezávisle)"
                          : allHintsRevealed
                            ? "Všetky pozície sú už odhalené"
                            : balance + 1e-6 < hintCost
                              ? `Nedostatok kreditu (potrebuješ ${formatMoney(hintCost)})`
                              : `Odhalí 1 neodhalenú pozíciu tajného kódu za ${formatMoney(hintCost)} (max 1× za hru)`
                      }
                    >
                      {paidClueUsedUp ? (
                        <>
                          <span className="zv-hint-q is-done">✓</span>
                          <span>Nápoveda (0/{MAX_PAID_CLUES})</span>
                        </>
                      ) : (
                        <>
                          <span className="zv-hint-q">?</span>
                          <span>Nápoveda ({MAX_PAID_CLUES - paidCluesUsed}/{MAX_PAID_CLUES})</span>
                          <b>{formatMoney(hintCost)}</b>
                        </>
                      )}
                    </button>
                  ) : null}
                </div>

                {/* Clue history K1–K3: positional sparse chips + ✓ / ◯ */}
                <div className="zv-cb-history" data-zv-tour="clues-history">
                  <div className="zv-cb-legend-row">
                    <span>STOPY K1–K3</span>
                    <span className="zv-cb-legend">
                      <b className="ok">✓</b> presne · <b className="near">◯</b> inde · 📡/🃏/⚡ mody
                    </span>
                  </div>
                  {clueHistory.length > 0 ? (
                    <div className="zv-cb-rows">
                      {clueHistory.map((rr) => (
                        <div
                          key={rr.round}
                          className={`zv-cb-row is-past${phase === "reveal" && rr.round === picks.length - 1 ? " is-new" : ""}`}
                        >
                          <span className="zv-cb-k">K{rr.round + 1}</span>
                          <div className="zv-cb-chips">
                            {rr.testedSlots.map((st, k) => {
                              if (!st) {
                                return (
                                  <span key={k} className="zv-cb-chip is-skip" title={`Pozícia ${k + 1}: netestovaná`}>
                                    ·
                                  </span>
                                );
                              }
                              const m = HUMOR_STYLE_META[st];
                              const card = rr.playedCardsBySlot[k];
                              const modMeta = card?.mod ? WHITE_CARD_MOD_META[card.mod] : null;
                              const isExact = rr.exactPositions.includes(k);
                              const also = isExact ? (rr.exactElsewhere?.[k] ?? 0) : 0;
                              return (
                                <span
                                  key={k}
                                  className={`zv-cb-chip${modMeta ? " is-modded" : ""}${isExact ? " is-exact" : ""}`}
                                  style={{ ["--cb" as string]: m.accent }}
                                  title={`Poz. ${k + 1}: ${m.symbol} ${m.symbolName} (${m.short})${isExact ? ` · ✓ správne${also > 0 ? `, v kóde ešte ${also}× inde` : ""}` : ""}${modMeta ? ` · ${modMeta.icon} ${modMeta.name}` : ""}`}
                                >
                                  <CodeSymbolSvg style={st} className="is-chip-sym" />
                                  {modMeta ? <small>{modMeta.icon}</small> : null}
                                  {isExact ? (
                                    <i className="zv-cb-tick" aria-label={also > 0 ? `správne, ešte ${also}× inde` : "správne"}>
                                      ✓{also > 0 ? <em>+{also}</em> : null}
                                    </i>
                                  ) : null}
                                </span>
                              );
                            })}
                          </div>
                          <span className="zv-cb-fb" aria-label={`Správne miesto ${rr.feedback.exact}, iné miesto ${rr.feedback.partial}`}>
                            <b className="ok">✓ {rr.feedback.exact}</b>
                            <b className="near">◯ {rr.feedback.partial}</b>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="zv-cb-empty">
                      Žiadne mŕtve sloty — každá odpoveď na čiernej karte otestuje 1 zvolenú pozíciu kódu (1–4).
                    </p>
                  )}
                </div>

                {/* PAŤO resistance bar (always shown in Final Round or when CHAOS shifted it) */}
                {currentDeal.isFinal || finalRoundResult || patoPowerPct !== 100 ? (
                  <div className="zv-pato-meter" aria-label="Odpor porotcu PAŤA">
                    <span className="zv-pato-lbl">
                      ODPOR PAŤA: <b>{patoPowerPct} %</b>
                      {patoDeltaPct !== 0 ? (
                        <em className={patoDeltaPct < 0 ? "is-down" : "is-up"}>
                          {" "}({patoDeltaPct > 0 ? `+${patoDeltaPct} %` : `${patoDeltaPct} %`})
                        </em>
                      ) : null}
                    </span>
                    <div className="zv-pato-track">
                      <div
                        className={`zv-pato-fill${patoPowerPct <= 35 ? " is-crushed" : patoPowerPct > 100 ? " is-juiced" : ""}`}
                        style={{ width: `${Math.min(100, Math.round((patoPowerPct / 150) * 100))}%` }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Round 4: MASTER VETA zo zlatých slotov | Rounds 1–3: Čierna karta (pick 1/2/3) */}
              {currentDeal.isFinal ? (
                <div
                  data-zv-tour="black-card"
                  className={`zv-black-card is-final-card zv-master-card${
                    revealRound
                      ? partialOutcome?.cracked
                        ? " is-hit is-master-complete"
                        : partialOutcome!.finalExact >= 2
                          ? " is-wild"
                          : " is-miss"
                      : ""
                  }`}
                >
                  <div className="zv-card-kicker">
                    <span className="zv-kicker-left">
                      ★ MASTER VETA · FINÁLNE KOLO
                      <span className="zv-multi-badge is-gold-badge">
                        {revealRound
                          ? `${partialOutcome!.finalExact}/4 ZLATÉ SLOTY`
                          : "4 ZLATÉ SLOTY"}
                      </span>
                    </span>
                    {revealRound ? (
                      <span className={`zv-round-payout${revealRound.codeX > 0 ? " is-hit" : ""}`}>
                        +{fmtX(revealRound.multX + revealRound.codeX)} (
                        {formatMoney(+((revealRound.multX + revealRound.codeX) * bet).toFixed(2))})
                      </span>
                    ) : (
                      <span className="zv-master-sub">{show.masterSentence.title}</span>
                    )}
                  </div>

                  <p className="zv-black-text zv-master-text">
                    {show.masterSentence.segments.map((seg, i) => {
                      const slot = i < CODE_LEN ? masterSlotDisplays[i] : null;
                      const nextSeg = show.masterSentence.segments[i + 1] ?? "";
                      const cleanSlotText = slot?.text ? cleanMasterSlotText(slot.text, nextSeg) : null;
                      return (
                        <span key={i}>
                          <span>{seg}</span>
                          {slot ? (
                            revealRound ? (
                              <span
                                className={`zv-master-slot${slot.golden ? " is-golden-slot" : " is-missed-slot"}`}
                              >
                                <span className="zv-master-num">{slot.golden ? "★" : "✕"}</span>
                                {slot.golden ? cleanSlotText : `Poz. ${i + 1}`}
                              </span>
                            ) : cleanSlotText ? (
                              <span
                                className={`zv-master-slot is-draft-slot${slot.lockedByOverload ? " is-overload-slot" : ""}`}
                              >
                                <span className="zv-master-num">{slot.lockedByOverload ? "⚡" : i + 1}</span>
                                {cleanSlotText}
                              </span>
                            ) : (
                              <span className="zv-empty-blank">Slot {i + 1}</span>
                            )
                          ) : null}
                        </span>
                      );
                    })}
                  </p>

                  {revealRound ? (
                    <div
                      className={`zv-verdict-strip ${
                        partialOutcome?.cracked
                          ? "is-hit"
                          : partialOutcome!.finalExact >= 2
                            ? "is-wild"
                            : "is-miss"
                      }`}
                    >
                      {partialOutcome?.cracked
                        ? `★ MASTER VETA KOMPLETNÁ 4/4! ZLATÝ BZUČIAK · PAŤO ${patoDeltaPct} % · BONUS +${fmtX(show.buzzerBonusX)}!`
                        : `FINÁLNE KOLO: ${partialOutcome!.finalExact}/4 ZLATÝCH SLOTOV · PAŤO ${patoDeltaPct > 0 ? `+${patoDeltaPct}` : patoDeltaPct} % · KÓD +${fmtX(revealRound.codeX)}`}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div
                  data-zv-tour="black-card"
                  className={`zv-black-card${
                    revealRound
                      ? revealRound.feedback.exact >= 1
                        ? " is-hit"
                        : revealRound.feedback.partial >= 1
                          ? " is-wild"
                          : " is-miss"
                      : ""
                  }`}
                >
                  <div className="zv-card-kicker">
                    <span className="zv-kicker-left">
                      ČIERNA KARTA · KOLO {displayRoundIndex + 1}
                      <span className="zv-multi-badge">
                        {requiredAnswers === 1 ? "1 POZÍCIA" : `${requiredAnswers}× KOMBO`}
                      </span>
                    </span>
                    {revealRound ? (
                      <span className={`zv-round-payout${revealRound.multX > 0 ? " is-hit" : ""}`}>
                        +{fmtX(revealRound.multX)} ({formatMoney(+(revealRound.multX * bet).toFixed(2))})
                      </span>
                    ) : (
                      <span className="zv-target-hint">
                        Testuješ pozície: <b>{activeTargets.map((t) => t + 1).join(", ")}</b>
                      </span>
                    )}
                  </div>

                  {formattedJoke.isBlank ? (
                    <p className="zv-black-text">
                      {formattedJoke.segments.map((seg, i) =>
                        seg.kind === "answer" ? (
                          <span key={i} className="zv-filled-blank">
                            {requiredAnswers >= 2 && seg.index != null ? (
                              <sup className="zv-ans-num">{seg.index + 1}</sup>
                            ) : null}
                            {seg.text}
                          </span>
                        ) : seg.kind === "blank" ? (
                          <span key={i} className="zv-empty-blank">
                            [{seg.text}]
                          </span>
                        ) : (
                          <span key={i}>{seg.text}</span>
                        ),
                      )}
                    </p>
                  ) : (
                    <div className="zv-black-qa">
                      <p className="zv-black-text">{currentDeal.black.text}</p>
                      <div className="zv-qa-answers">
                        {formattedJoke.answers.map((ans, idx) => (
                          <p key={idx} className={`zv-punchline-answer${ans ? "" : " is-placeholder"}`}>
                            {requiredAnswers >= 2 ? <span className="zv-ans-tag">{idx + 1}.</span> : null}
                            {ans ? `„${ans}“` : `Vyber ${idx + 1}. odpoveď…`}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {revealRound ? (
                    <>
                      <div
                        className={`zv-verdict-strip ${
                          revealRound.feedback.exact === revealRound.pickCount
                            ? "is-hit"
                            : revealRound.feedback.exact + revealRound.feedback.partial >= 1
                              ? "is-wild"
                              : "is-miss"
                        }`}
                      >
                        STOPY K{revealRound.round + 1}: ✓ {revealRound.feedback.exact} presne
                        {(() => {
                          const also = (revealRound.exactElsewhere ?? []).reduce((s, n) => s + n, 0);
                          return also > 0 ? ` (+${also} inde)` : "";
                        })()}
                        {" "}· ◯ {revealRound.feedback.partial} inde
                        {revealRound.judgeBonuses.marcipanX > 0
                          ? ` · Marcipán +${fmtX(revealRound.judgeBonuses.marcipanX)}`
                          : ""}
                        {revealRound.judgeBonuses.lekarnikX > 0
                          ? ` · Lekárnik +${fmtX(revealRound.judgeBonuses.lekarnikX)}`
                          : ""}
                      </div>

                      {revealRound.modTriggers.scannerRevealed.length > 0 ||
                      revealRound.modTriggers.overloadLocked.length > 0 ||
                      revealRound.modTriggers.chaosEvents.length > 0 ? (
                        <div className="zv-mod-events">
                          {revealRound.modTriggers.scannerRevealed.map((pos) => (
                            <span key={`sc-${pos}`} className="zv-mod-ev is-scanner">
                              📡 SCANNER odhalil pozíciu #{pos + 1} ({HUMOR_STYLE_META[secretCode[pos]].symbol} {HUMOR_STYLE_META[secretCode[pos]].symbolName})!
                            </span>
                          ))}
                          {revealRound.modTriggers.overloadLocked.length > 0 ? (
                            <span className="zv-mod-ev is-overload">
                              ⚡ OVERLOAD natrvalo zamkol pozície{" "}
                              {revealRound.modTriggers.overloadLocked.map((p) => `#${p + 1}`).join(", ")} do finále!
                            </span>
                          ) : null}
                          {revealRound.modTriggers.chaosEvents.map((ev, i) => (
                            <span
                              key={`ch-${i}`}
                              className={`zv-mod-ev is-chaos-${ev.outcome}`}
                            >
                              🃏 CHAOS (Poz. #{ev.slot + 1}):{" "}
                              {ev.outcome === "bonus"
                                ? `BONUS! PAŤO ${ev.patoDeltaPct} % & +${fmtX(ev.bonusX)}`
                                : `RISK! PAŤO +${ev.patoDeltaPct} % odpor`}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              )}
            </section>

            {/* Dedicated in-flow action bar (preserved PC fix: flex-shrink: 0, z-index 5–6, never overlapped) */}
            {phase === "reveal" ? (
              <div className="zv-reveal-bar">
                <button type="button" className="zv-next-btn" onClick={handleNext} autoFocus>
                  {picks.length >= ZVRATENE_ROUNDS
                    ? "Výsledok →"
                    : picks.length === ZVRATENE_CLUE_ROUNDS
                      ? "Finálne kolo →"
                      : "Ďalej →"}
                </button>
              </div>
            ) : (
              <div className="zv-play-bar" data-zv-tour="play-slots" aria-label="Pozície kódu pre toto kolo">
                <div className="zv-play-slots">
                  {slotAssignments.map((slot) => {
                    const idx = slot.slotIndex;
                    const m = slot.style ? HUMOR_STYLE_META[slot.style] : null;
                    const isActive = currentDeal.isFinal || slot.isSentenceSlot;
                    const isOverloadLocked = currentDeal.isFinal && overloadLockedSlots[idx];
                    const isMoveSource =
                      !currentDeal.isFinal && phase === "pick" && isActive && !m && moveSource === idx && activeTargets.includes(idx);
                    const modMeta = slot.card?.mod ? WHITE_CARD_MOD_META[slot.card.mod] : null;

                    const slotLabel = currentDeal.isFinal
                      ? isOverloadLocked
                        ? `⚡ Poz. ${idx + 1}`
                        : `Zlatý ${idx + 1}`
                      : isActive
                        ? requiredAnswers >= 2 && slot.sentenceIndex != null
                          ? `Poz. ${idx + 1} · ${slot.sentenceIndex + 1}. odp.`
                          : `Poz. ${idx + 1} · Odpoveď`
                        : `Poz. ${idx + 1}`;

                    return (
                      <button
                        key={idx}
                        type="button"
                        className={`zv-play-slot${m ? " is-filled" : ""}${
                          isOverloadLocked
                            ? " is-overload-fixed"
                            : isActive
                              ? " is-answer-slot"
                              : " is-inactive-target"
                        }${isMoveSource ? " is-move-source" : ""}`}
                        style={m ? { ["--cb" as string]: isOverloadLocked ? "#4ade80" : m.accent } : undefined}
                        disabled={isOverloadLocked || (currentDeal.isFinal && !m)}
                        aria-pressed={!currentDeal.isFinal && isActive && !m ? isMoveSource : undefined}
                        onClick={() => (currentDeal.isFinal ? handleRemoveSlot(idx) : handleToggleTarget(idx))}
                        title={
                          isOverloadLocked
                            ? `⚡ Zamknuté cez OVERLOAD: ${m?.symbol ?? ""} ${m?.symbolName ?? ""}`
                            : isActive
                              ? m
                                ? `Klikni pre odobratie karty z pozície ${idx + 1}`
                                : isMoveSource
                                  ? `Pozícia ${idx + 1} je vybraná na presun — ťukni na inú pozíciu`
                                  : `Aktívna pozícia kódu ${idx + 1} — ťukni pre výber na presun, alebo klikni na kartu dole`
                              : moveSource !== null
                                ? `Presuň vybranú pozíciu ${moveSource + 1} na pozíciu ${idx + 1}`
                                : `Klikni pre prepnutie testovania na pozíciu ${idx + 1}`
                        }
                      >
                        <span className="zv-slot-lbl">{slotLabel}</span>
                        {slot.style && m ? (
                          <>
                            <span className="zv-slot-arr">
                              <CodeSymbolBadge style={slot.style} size="sm" />
                              {modMeta ? <em className="zv-slot-mod">{modMeta.icon}</em> : null}
                            </span>
                            {slot.card ? <span className="zv-slot-txt">{slot.card.text}</span> : null}
                          </>
                        ) : isActive ? (
                          <span className="zv-slot-empty">{isMoveSource ? "↔" : "+"}</span>
                        ) : (
                          <span className="zv-slot-inactive-tag">Zvoliť</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="zv-play-actions">
                  {filledCount > (currentDeal.isFinal ? overloadLockedSlots.filter(Boolean).length : 0) ? (
                    <button type="button" className="zv-clear-btn" onClick={handleClearSlots}>
                      Vymazať
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={`zv-submit-btn${currentDeal.isFinal ? " is-final" : ""}`}
                    disabled={!canSubmit}
                    onClick={handleSubmitRound}
                  >
                    {currentDeal.isFinal
                      ? `ZADAŤ MASTER KÓD (${filledCount}/4) ↵`
                      : `ODOSLAŤ (${filledCount}/${requiredAnswers}) ↵`}
                  </button>
                </div>
              </div>
            )}

            {/* 4 Symbol Stacks (16-card pool with ~25% Modded 1-icon badges) */}
            <section
              className={`zv-hand-area${phase === "reveal" ? " is-reveal" : ""}`}
              data-zv-tour="hand-area"
              aria-label="4 kôpky bielych kariet podľa symbolov"
            >
              <div className="zv-hand-grid">
                {HUMOR_STYLES.map((style) => {
                  const st = HUMOR_STYLE_META[style];
                  const top = stackState.topCards[style];
                  const modMeta = top.card.mod ? WHITE_CARD_MOD_META[top.card.mod] : null;
                  const isDisabled = phase !== "pick" || filledCount >= requiredAnswers;
                  return (
                    <button
                      key={style}
                      type="button"
                      className={`zv-white-card zv-stack-card${phase === "reveal" ? " is-dim" : ""}${
                        modMeta ? ` is-mod-card is-mod-${modMeta.id}` : ""
                      }`}
                      disabled={isDisabled}
                      onClick={() => handlePlayFromStack(style)}
                      style={{
                        ["--card-accent" as string]: st.accent,
                        ...(modMeta ? { ["--mod-accent" as string]: modMeta.accent } : {}),
                      }}
                      title={
                        modMeta
                          ? `${modMeta.icon} ${modMeta.name}: ${modMeta.fullDesc}`
                          : `Zahrať kartu (${st.symbol} ${st.symbolName} · ${st.short})`
                      }
                    >
                      <div className="zv-stack-head">
                        <span className="zv-arrow-pill">
                          <CodeSymbolBadge style={style} size="md" />
                          <span className="zv-pill-short">{st.short}</span>
                        </span>
                        <div className="zv-stack-right">
                          {modMeta ? (
                            <span
                              className={`zv-mod-badge is-mod-${modMeta.id}`}
                              title={`${modMeta.name}: ${modMeta.fullDesc}`}
                            >
                              {modMeta.icon}
                            </span>
                          ) : null}
                          <span className="zv-stack-depth">
                            {top.pointer + 1}/{top.depth}
                          </span>
                        </div>
                      </div>
                      <p className="zv-white-body">{top.card.text}</p>
                      <div className="zv-stack-foot">
                        {modMeta ? (
                          <span className="zv-mod-micro">
                            {modMeta.name} · {modMeta.shortDesc}
                          </span>
                        ) : (
                          <span className="zv-play-cue">
                            {phase === "pick" && filledCount < requiredAnswers
                              ? `ZAHRAŤ ${st.symbol}`
                              : "PLNO"}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <section className="zv-summary">
            <div className="zv-summary-scroll">
              <div className="zv-summary-inner">
                <div className={`zv-sum-badge${partialOutcome?.goldenBuzzer ? " is-gold" : ""}`}>
              {partialOutcome?.goldenBuzzer
                ? "★ MASTER VETA KOMPLETNÁ · ZLATÝ BZUČIAK! ★"
                : `FINÁLNE KOLO: ${partialOutcome?.finalExact ?? 0}/4 ZLATÝCH SLOTOV`}
            </div>

            {/* Master veta recap */}
            {partialOutcome ? (
              <div className="zv-sum-master">
                <span className="zv-sum-master-lbl">MASTER VETA</span>
                <p className="zv-sum-master-text">
                  {partialOutcome.masterSentence.sentence.segments.map((seg, i) => {
                    const slot = i < CODE_LEN ? partialOutcome.masterSentence.slots[i] : null;
                    const nextSeg = partialOutcome.masterSentence.sentence.segments[i + 1] ?? "";
                    const cleanText = slot?.text ? cleanMasterSlotText(slot.text, nextSeg) : null;
                    return (
                      <span key={i}>
                        <span>{seg}</span>
                        {slot ? (
                          <span className={`zv-master-slot${slot.golden ? " is-golden-slot" : " is-missed-slot"}`}>
                            {slot.golden ? cleanText : `Poz. ${i + 1}`}
                          </span>
                        ) : null}
                      </span>
                    );
                  })}
                </p>
              </div>
            ) : null}

            <div className="zv-sum-code" aria-label="Odhalený tajný kód">
              {secretCode.map((st, idx) => {
                const m = HUMOR_STYLE_META[st];
                const ok = partialOutcome?.finalMatches?.[idx];
                return (
                  <span
                    key={idx}
                    className={`zv-cb-secret-slot is-final-${ok ? "ok" : "no"}`}
                    style={{ ["--cb" as string]: ok ? "#facc15" : m.accent }}
                    title={`Pozícia ${idx + 1}: ${m.symbol} ${m.symbolName} (${m.short})`}
                  >
                    <b className="zv-cb-final-mark">{ok ? "✓" : "✕"}</b>
                    <CodeSymbolSvg style={st} className="is-slot-sym" />
                  </span>
                );
              })}
            </div>

            {/* 3 Judge role contributions */}
            {partialOutcome ? (
              <div className="zv-sum-judges">
                <div className="zv-sum-jcard">
                  <span>🛡️ PAŤO</span>
                  <b>Odpor {partialOutcome.patoPowerPct}% · +{fmtX(partialOutcome.judgeSummary.pato.codeX)}</b>
                </div>
                <div className="zv-sum-jcard">
                  <span>✨ Marcipán</span>
                  <b>
                    {partialOutcome.judgeSummary.marcipan.modCardsPlayed} mod · +{fmtX(partialOutcome.judgeSummary.marcipan.multX)}
                  </b>
                </div>
                <div className="zv-sum-jcard">
                  <span>🧪 Lekárnik</span>
                  <b>
                    {partialOutcome.judgeSummary.lekarnik.uniqueArrowsCount}/4 symbolov · +{fmtX(partialOutcome.judgeSummary.lekarnik.multX)}
                  </b>
                </div>
              </div>
            ) : null}

            <div className="zv-sum-win">
              <CountUp value={settled?.net ?? +(runningX * bet).toFixed(2)} ms={reduced ? 0 : 700} />
            </div>

            <div className="zv-sum-meta">
              <span>
                Celkový násobiteľ: <b>{fmtX(partialOutcome?.totalX ?? runningX)}</b>
              </span>
              {partialOutcome?.goldenBuzzer ? (
                <span className="zv-sum-gold-bonus">Zlatý bzučiak: +{fmtX(partialOutcome.buzzerBonusX)}</span>
              ) : null}
              {settled?.tax ? (
                <span className="zv-sum-tax">
                  {settled.tax === "bezDane" ? "DAŇOVÝ BONUS" : "DAŇOVÁ KOBRA"}
                </span>
              ) : null}
            </div>

            {partialOutcome && hasKontraDrop(partialOutcome.kontraDrops) ? (() => {
              const baseKx = subtractKontraDrop(partialOutcome.kontraDrops, partialOutcome.extraKontra);
              return (
                <>
                  {hasKontraDrop(baseKx) ? (
                    <div className="zv-sum-kontra">
                      <span className="zv-sum-kontra-lbl">PRIBALENÝ KONTRABAND</span>
                      <KontraIcons drop={baseKx} size={48} showNames plusPrefix animate={!reduced} className="zv-kx" />
                    </div>
                  ) : null}
                  {partialOutcome.extraKontra && hasKontraDrop(partialOutcome.extraKontra) ? (
                    <div className="zv-sum-kontra is-extra">
                      <span className="zv-sum-kontra-lbl">+ EXTRA BONUSOVÝ KONTRABAND</span>
                      <KontraIcons drop={partialOutcome.extraKontra} size={48} showNames plusPrefix animate={!reduced} className="zv-kx" />
                    </div>
                  ) : null}
                </>
              );
            })() : null}

              </div>
            </div>
            <div className="zv-summary-footer">
              <button type="button" className="zv-collect-btn" onClick={handleDone} autoFocus>
                VYBRAŤ VÝHRU & POKRAČOVAŤ ↵
              </button>
            </div>
          </section>
        )}
      </div>

      {/* Interactive 5-step Walkthrough Tutorial */}
      {activeTourStep && tourStep !== null ? (
        <div
          className="zv-tour-layer"
          role="dialog"
          aria-modal="true"
          aria-label={`Návod Zvrátené karty — krok ${tourStep + 1} z ${TOUR_STEPS.length}`}
        >
          <div className="zv-tour-click-shield" onClick={closeTour} aria-hidden="true" />
          {tourRect ? (
            <div
              className="zv-tour-spotlight"
              style={{
                left: Math.max(4, tourRect.left - 6),
                top: Math.max(4, tourRect.top - 6),
                width: tourRect.width + 12,
                height: tourRect.height + 12,
              }}
              aria-hidden="true"
            />
          ) : (
            <div className="zv-tour-dim-fallback" aria-hidden="true" />
          )}

          <div className="zv-tour-card" style={tourCardStyle}>
            <div className="zv-tour-head">
              <span className="zv-tour-step-badge">
                KROK {tourStep + 1}/{TOUR_STEPS.length}
              </span>
              <div className="zv-tour-dots" aria-hidden="true">
                {TOUR_STEPS.map((s, idx) => (
                  <span key={s.id} className={`zv-tour-dot${idx === tourStep ? " is-now" : idx < tourStep ? " is-done" : ""}`} />
                ))}
              </div>
              <button type="button" className="zv-tour-skip" onClick={closeTour}>
                Preskočiť
              </button>
            </div>

            <h3 className="zv-tour-title">{activeTourStep.title}</h3>
            <p className="zv-tour-body">{activeTourStep.body}</p>

            {activeTourStep.showSymbols ? (
              <div className="zv-tour-symbols">
                {HUMOR_STYLES.map((st) => {
                  const m = HUMOR_STYLE_META[st];
                  return (
                    <div key={st} className="zv-tour-sym-item">
                      <CodeSymbolBadge style={st} size="md" />
                      <span>
                        <b>{m.symbolName}</b>
                        <small>{m.short}</small>
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {activeTourStep.showMods ? (
              <div className="zv-tour-mods">
                <div className="zv-tour-mod-row">
                  <span>📡 <b>SCANNER</b></span>
                  <small>Pri hite odhalí 1 pozíciu kódu zadarmo</small>
                </div>
                <div className="zv-tour-mod-row">
                  <span>🃏 <b>CHAOS</b></span>
                  <small>Risk alebo bonus proti PAŤOvi; ✓ len keď symbol sedí</small>
                </div>
                <div className="zv-tour-mod-row">
                  <span>⚡ <b>OVERLOAD</b></span>
                  <small>Pri 2–3× kombe natrvalo zamkne ✓ do finále</small>
                </div>
              </div>
            ) : null}

            <div className="zv-tour-actions">
              <button
                type="button"
                className="zv-tour-btn is-back"
                disabled={tourStep === 0}
                onClick={() => {
                  sfx.playClick();
                  setTourStep((s) => (s === null ? null : Math.max(0, s - 1)));
                }}
              >
                ← Späť
              </button>
              <button
                type="button"
                className="zv-tour-btn is-next"
                onClick={() => {
                  if (tourStep >= TOUR_STEPS.length - 1) {
                    closeTour();
                  } else {
                    sfx.playClick();
                    setTourStep((s) => (s === null ? null : Math.min(TOUR_STEPS.length - 1, s + 1)));
                  }
                }}
              >
                {tourStep >= TOUR_STEPS.length - 1 ? "Hrať! ★" : "Ďalej →"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

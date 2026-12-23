import { useCallback, useEffect, useMemo, useState } from "react";
import marcipanClap from "@/assets/koleso/marcipan-clap-512.webp";
import marcipanWin from "@/assets/koleso/marcipan-win-512.webp";
import marcipanShock from "@/assets/koleso/marcipan-shock-512.webp";
import marcipanShrug from "@/assets/koleso/marcipan-shrug-512.webp";
import { hasKontraDrop } from "@/lib/slot/deck";
import { formatMoney } from "@/lib/slot/format";
import {
  blackCardPickCount,
  formatCompletedJokeParts,
  HUMOR_STYLE_META,
  HUMOR_STYLES,
  isSentenceAnswerSlot,
  selectSentenceSlotCards,
  ZVRATENE_JUDGES,
  type HumorStyle,
  type JudgeId,
} from "@/lib/slot/zvratene-cards";
import {
  CODE_LEN,
  computeRoundSlotAssignments,
  computeStackState,
  decodeZvratenePick,
  encodeZvratenePick,
  pickUnrevealedHintSlot,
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

const fmtX = (x: number) => `${(Math.round(x * 100) / 100).toString().replace(".", ",")}×`;

const CONFETTI = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: `${5 + ((i * 5.3) % 90)}%`,
  delay: `${(i % 6) * 0.08}s`,
  dur: `${1.3 + (i % 4) * 0.25}s`,
}));

const EMPTY_SLOTS: (HumorStyle | null)[] = [null, null, null, null];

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

  const secretCode = useMemo(() => zvrateneSecretCode(show), [show]);
  const hintCost = useMemo(() => zvrateneHintCost(bet), [bet]);

  const roundIndex = Math.min(picks.length, ZVRATENE_ROUNDS - 1);
  const displayRoundIndex = phase === "reveal" ? Math.max(0, picks.length - 1) : roundIndex;
  const currentDeal = show.rounds[displayRoundIndex];
  const requiredAnswers = useMemo(() => blackCardPickCount(currentDeal.black), [currentDeal.black]);

  const pastGuesses = useMemo(() => picks.map((p) => decodeZvratenePick(p)), [picks]);

  const stackState = useMemo(
    () => computeStackState(show.stacks, pastGuesses, phase === "pick" ? draftSlots : EMPTY_SLOTS),
    [show.stacks, pastGuesses, phase, draftSlots],
  );

  const partialOutcome: ZvrateneOutcome | null = useMemo(() => {
    if (picks.length === 0) return null;
    return resolveZvrateneShow(show, picks);
  }, [show, picks]);

  const runningX = partialOutcome?.totalX ?? 0;

  const settled = useMemo(() => {
    if (phase !== "summary") return null;
    return settle(picks);
  }, [phase, settle, picks]);

  const revealRound =
    phase === "reveal" && partialOutcome ? partialOutcome.rounds[picks.length - 1] ?? null : null;

  const slotAssignments = useMemo(
    () => computeRoundSlotAssignments(currentDeal.black, draftSlots, stackState.draftCards),
    [currentDeal.black, draftSlots, stackState.draftCards],
  );

  const liveAnswerCards = useMemo(() => {
    const source = phase === "reveal" && revealRound ? revealRound.answerCards : stackState.draftCards;
    return selectSentenceSlotCards(currentDeal.black, source);
  }, [phase, revealRound, stackState.draftCards, currentDeal.black]);

  const nextEmptySlot = draftSlots.indexOf(null);
  const nextIsSentenceSlot = nextEmptySlot >= 0 && isSentenceAnswerSlot(currentDeal.black, nextEmptySlot);

  const formattedJoke = useMemo(
    () => formatCompletedJokeParts(currentDeal.black, liveAnswerCards),
    [currentDeal.black, liveAnswerCards],
  );

  const filledCount = draftSlots.filter((s) => s !== null).length;
  const canSubmit = phase === "pick" && filledCount === CODE_LEN;
  const allHintsRevealed = revealedHints.every(Boolean);
  const canBuyHint =
    phase === "pick" &&
    !allHintsRevealed &&
    Boolean(onSpendHint) &&
    balance + 1e-6 >= hintCost;

  const handlePlayFromStack = useCallback(
    (style: HumorStyle) => {
      if (phase !== "pick") return;
      const nextEmpty = draftSlots.indexOf(null);
      if (nextEmpty < 0) return;
      sfx.playClick();
      setDraftSlots((prev) => {
        const idx = prev.indexOf(null);
        if (idx < 0) return prev;
        const copy = [...prev];
        copy[idx] = style;
        return copy;
      });
    },
    [phase, draftSlots],
  );

  const handleRemoveSlot = useCallback(
    (slotIdx: number) => {
      if (phase !== "pick") return;
      if (draftSlots[slotIdx] === null) return;
      sfx.playClick();
      setDraftSlots((prev) => {
        const copy = [...prev];
        copy[slotIdx] = null;
        return copy;
      });
    },
    [phase, draftSlots],
  );

  const handleClearSlots = useCallback(() => {
    if (phase !== "pick") return;
    sfx.playClick();
    setDraftSlots(EMPTY_SLOTS);
  }, [phase]);

  const handleSubmitRound = useCallback(() => {
    if (!canSubmit) return;
    const guess = draftSlots as HumorStyle[];
    sfx.playClick();
    const encoded = encodeZvratenePick(guess);
    const nextPicks = [...picks, encoded];
    setPicks(nextPicks);
    setDraftSlots(EMPTY_SLOTS);
    onPicks(nextPicks);
    setPhase("reveal");
  }, [canSubmit, draftSlots, picks, onPicks]);

  const handleBuyHint = useCallback(() => {
    if (phase !== "pick" || allHintsRevealed || !onSpendHint) return;
    if (balance + 1e-6 < hintCost) {
      setHintError(true);
      window.setTimeout(() => setHintError(false), 1200);
      return;
    }
    const slot = pickUnrevealedHintSlot(revealedHints);
    if (slot === null) return;
    const ok = onSpendHint(hintCost);
    if (!ok) {
      setHintError(true);
      window.setTimeout(() => setHintError(false), 1200);
      return;
    }
    sfx.playClick();
    setRevealedHints((prev) => prev.map((v, i) => (i === slot ? true : v)));
  }, [phase, allHintsRevealed, onSpendHint, balance, hintCost, revealedHints]);

  const handleNext = useCallback(() => {
    if (phase !== "reveal") return;
    sfx.playClick();
    setPhase(picks.length >= ZVRATENE_ROUNDS ? "summary" : "pick");
  }, [phase, picks.length]);

  useEffect(() => {
    if (phase !== "reveal") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, handleNext]);

  const handleDone = useCallback(() => {
    if (phase !== "summary") return;
    onFinish(picks);
  }, [phase, picks, onFinish]);

  useEffect(() => {
    if (phase !== "summary") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleDone();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, handleDone]);

  const isGoldenBuzzerNow =
    Boolean(partialOutcome?.goldenBuzzer) &&
    (phase === "summary" || (phase === "reveal" && Boolean(revealRound?.isFinal)));

  const clueHistory = useMemo(
    () => (partialOutcome?.rounds ?? []).filter((r) => !r.isFinal),
    [partialOutcome],
  );

  const finalRoundResult = useMemo(
    () => (partialOutcome?.rounds ?? []).find((r) => r.isFinal) ?? null,
    [partialOutcome],
  );

  const moodMeta = HUMOR_STYLE_META[currentDeal.mood];
  const patoPowerPct = finalRoundResult ? partialOutcome!.patoPowerPct : 100;
  const patoDeltaPct = finalRoundResult ? partialOutcome!.patoDeltaPct : 0;

  return (
    <div
      className={`zv-overlay${gold ? " is-gold" : ""}${isGoldenBuzzerNow ? " is-buzzer" : ""}${reduced ? " is-reduced" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Zvrátené karty: Code Breaker"
    >
      <div className="zv-stage-bg" aria-hidden="true" />
      <div className="zv-stage-scrim" aria-hidden="true" />

      {isGoldenBuzzerNow && !reduced ? (
        <div className="zv-confetti" aria-hidden="true">
          {CONFETTI.map((c) => (
            <span
              key={c.id}
              className="zv-confetti-piece"
              style={{ left: c.left, animationDelay: c.delay, animationDuration: c.dur }}
            />
          ))}
        </div>
      ) : null}

      <div className="zv-shell">
        <header className="zv-topbar">
          <div className="zv-live-tag">
            <span className="zv-live-dot" aria-hidden="true" />
            <span className="zv-live-text">
              {gold ? "ZLATÝ BONUS · ZVRÁTENÉ KARTY" : "NAŽIVO · ZVRÁTENÉ KARTY"}
            </span>
          </div>

          <div className={`zv-rounds-pill${currentDeal.isFinal ? " is-final" : ""}`}>
            <span className="zv-rounds-label">
              {currentDeal.isFinal
                ? "FINÁLNE KOLO"
                : `KOLO ${displayRoundIndex + 1}/${ZVRATENE_CLUE_ROUNDS}`}
            </span>
            <span className="zv-round-dots">
              {Array.from({ length: ZVRATENE_ROUNDS }, (_, i) => {
                const rr = partialOutcome?.rounds[i];
                const isFinalDot = i === ZVRATENE_ROUNDS - 1;
                const cls = rr
                  ? isFinalDot
                    ? rr.codeX > 0 && partialOutcome?.cracked
                      ? "is-hit"
                      : rr.codeX > 0
                        ? "is-wild"
                        : "is-miss"
                    : rr.feedback.exact === CODE_LEN
                      ? "is-hit"
                      : rr.feedback.exact + rr.feedback.partial > 0
                        ? "is-wild"
                        : "is-miss"
                  : i === roundIndex && phase === "pick"
                    ? "is-now"
                    : "";
                return (
                  <i
                    key={i}
                    className={`zv-rdot ${cls}${isFinalDot ? " is-final-dot" : ""}`}
                    title={isFinalDot ? "Finálne kolo" : `Kolo ${i + 1}`}
                  />
                );
              })}
            </span>
          </div>

          <div className="zv-top-right">
            <div className="zv-pot-pill">
              <span className="zv-pot-x">{fmtX(runningX)}</span>
              <span className="zv-pot-eur">{formatMoney(+(runningX * bet).toFixed(2))}</span>
            </div>
          </div>
        </header>

        <section className="zv-judges-area" aria-label="Porota">
          <div className="zv-judges-row">
            {ZVRATENE_JUDGES.map((j, idx) => {
              let state: JudgeMood = "idle";
              let reaction = "";
              if (isGoldenBuzzerNow) {
                state = "gold";
                reaction = j.goldLine;
              } else if (revealRound) {
                if (revealRound.isFinal && j.id === "pato") {
                  state = partialOutcome!.finalExact >= 3 ? "yes" : "no";
                  reaction =
                    partialOutcome!.finalExact >= 3
                      ? `Sila zrazená o ${Math.abs(patoDeltaPct)} %! Brácho, toto bolelo!`
                      : `Netrafil si kód! Moja sila stúpla na ${patoPowerPct} %!`;
                } else {
                  state = revealRound.offer.votes[idx] ? "yes" : "no";
                  reaction = revealRound.offer.reactions[idx];
                }
              }
              return (
                <div key={j.id} className={`zv-judge is-${state} is-j-${j.id}`}>
                  <div className={`zv-judge-light is-${state}`}>
                    {state === "gold"
                      ? "★ ZLATÝ"
                      : j.id === "pato" && (currentDeal.isFinal || finalRoundResult)
                        ? `PAŤO ${patoPowerPct}%`
                        : state === "yes"
                          ? "✓ ÁNO!"
                          : state === "no"
                            ? "✕"
                            : j.role}
                  </div>
                  <div className="zv-judge-portrait">
                    <img src={judgeArt(j.id, state)} alt={j.name} draggable={false} />
                  </div>
                  <div className="zv-judge-plate">
                    <strong>{j.name}</strong>
                  </div>
                  {reaction ? <div className="zv-judge-bubble">{reaction}</div> : null}
                </div>
              );
            })}
          </div>

          <div className="zv-desk-rail" aria-hidden="true">
            <span className={`zv-dome ${revealRound ? (revealRound.offer.votes[0] ? "is-yes" : "is-no") : ""}`}>
              {revealRound ? (revealRound.offer.votes[0] ? "✓" : "✕") : "✕"}
            </span>
            <span className={`zv-dome ${revealRound ? (revealRound.offer.votes[1] ? "is-yes" : "is-no") : ""}`}>
              {revealRound ? (revealRound.offer.votes[1] ? "✓" : "✕") : "✕"}
            </span>
            <span className={`zv-dome is-gold-dome${isGoldenBuzzerNow ? " is-fired" : ""}`}>★</span>
            <span className={`zv-dome ${revealRound ? (revealRound.offer.votes[2] ? "is-yes" : "is-no") : ""}`}>
              {revealRound ? (revealRound.offer.votes[2] ? "✓" : "✕") : "✕"}
            </span>
          </div>
        </section>

        {phase !== "summary" ? (
          <>
            <section className="zv-center-stage">
              {/* WWE SuperCard faithful Code Breaker board */}
              <div className={`zv-cb${currentDeal.isFinal ? " is-final-mode" : ""}`} aria-label="Code Breaker">
                <div className="zv-cb-final-bar">
                  <div className="zv-cb-final-left">
                    <span className="zv-cb-final-title">🔐 FINÁLNE KOLO</span>
                    <div className="zv-cb-secret-slots" aria-label="Skrytý kód">
                      {secretCode.map((st, idx) => {
                        const meta = HUMOR_STYLE_META[st];
                        const isFinalReveal = Boolean(finalRoundResult);
                        const matched = finalRoundResult?.finalMatches?.[idx];
                        const playedStyle = finalRoundResult?.guess[idx];
                        const playedMeta = playedStyle ? HUMOR_STYLE_META[playedStyle] : null;
                        const unlocked = isFinalReveal || revealedHints[idx];

                        if (isFinalReveal && playedMeta) {
                          return (
                            <span
                              key={idx}
                              className={`zv-cb-secret-slot is-final-${matched ? "ok" : "no"}`}
                              style={{ ["--cb" as string]: matched ? "#4ade80" : "#f87171" }}
                              title={matched ? `Pozícia ${idx + 1}: trafená (${meta.arrow})` : `Pozícia ${idx + 1}: netrafená (kód bol ${meta.arrow})`}
                            >
                              <b className="zv-cb-final-mark">{matched ? "✓" : "✕"}</b>
                              <span className="zv-cb-final-arr">{playedMeta.arrow}</span>
                              {!matched ? <em className="zv-cb-final-true">{meta.arrow}</em> : null}
                            </span>
                          );
                        }

                        return (
                          <span
                            key={idx}
                            className={`zv-cb-secret-slot${unlocked ? " is-hinted" : " is-locked"}`}
                            style={unlocked ? { ["--cb" as string]: meta.accent } : undefined}
                            title={unlocked ? `Odhalené: ${meta.arrow} ${meta.short}` : `Zamknutá pozícia ${idx + 1}`}
                          >
                            {unlocked ? (
                              <>
                                <span className="zv-cb-arr">{meta.arrow}</span>
                                <small>{meta.badge}</small>
                              </>
                            ) : (
                              <span className="zv-cb-q">?</span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {onSpendHint ? (
                    <button
                      type="button"
                      className={`zv-hint-btn${hintError ? " is-err" : ""}`}
                      disabled={!canBuyHint}
                      onClick={handleBuyHint}
                      title={
                        allHintsRevealed
                          ? "Všetky pozície sú odhalené"
                          : balance + 1e-6 < hintCost
                            ? `Nedostatok kreditu (potrebuješ ${formatMoney(hintCost)})`
                            : `Odhalí 1 náhodnú pozíciu tajného kódu za ${formatMoney(hintCost)}`
                      }
                    >
                      <span className="zv-hint-q">?</span>
                      <span>Nápoveda</span>
                      <b>{formatMoney(hintCost)}</b>
                    </button>
                  ) : null}
                </div>

                {/* Clue history K1–K3: ONLY ✓ and ◯ (zero ✕, zero partial code payout) */}
                <div className="zv-cb-history">
                  <div className="zv-cb-legend-row">
                    <span>STOPY K1–K3</span>
                    <span className="zv-cb-legend">
                      <b className="ok">✓</b> správne miesto · <b className="near">◯</b> iné miesto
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
                            {rr.guess.map((st, k) => {
                              const m = HUMOR_STYLE_META[st];
                              return (
                                <span
                                  key={k}
                                  className="zv-cb-chip"
                                  style={{ ["--cb" as string]: m.accent }}
                                  title={`${m.arrow} ${m.short}`}
                                >
                                  <b>{m.arrow}</b>
                                  <small>{m.badge}</small>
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
                      Zahráš 4 biele karty — ich šípky (← → ↑ ↓) tvoria tvoj tip kódu.
                    </p>
                  )}
                </div>

                {/* PAŤO resistance bar in Final Round */}
                {currentDeal.isFinal || finalRoundResult ? (
                  <div className="zv-pato-meter" aria-label="Odpor porotcu PAŤA">
                    <span className="zv-pato-lbl">
                      ODPOR PAŤA: <b>{patoPowerPct} %</b>
                      {finalRoundResult ? (
                        <em className={patoDeltaPct < 0 ? "is-down" : "is-up"}>
                          {" "}({patoDeltaPct > 0 ? `+${patoDeltaPct} %` : `${patoDeltaPct} %`}){" "}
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

              {/* Black Card with live 1× / 2× / 3× answer filling */}
              <div
                className={`zv-black-card${currentDeal.isFinal ? " is-final-card" : ""}${
                  revealRound
                    ? revealRound.isFinal
                      ? partialOutcome?.cracked
                        ? " is-hit"
                        : partialOutcome!.finalExact >= 2
                          ? " is-wild"
                          : " is-miss"
                      : revealRound.moodHit
                        ? " is-hit"
                        : revealRound.hit
                          ? " is-wild"
                          : " is-miss"
                    : ""
                }`}
              >
                <div className="zv-card-kicker">
                  <span className="zv-kicker-left">
                    {currentDeal.isFinal
                      ? "ČIERNA KARTA · FINÁLNE KOLO"
                      : `ČIERNA KARTA · KOLO ${displayRoundIndex + 1}`}
                    {requiredAnswers >= 2 ? (
                      <span className="zv-multi-badge">{requiredAnswers}× ODPOVEĎ</span>
                    ) : null}
                  </span>
                  {revealRound ? (
                    <span className={`zv-round-payout${revealRound.codeX > 0 || revealRound.moodHit ? " is-hit" : ""}`}>
                      +{fmtX(revealRound.multX + revealRound.codeX)} (
                      {formatMoney(+((revealRound.multX + revealRound.codeX) * bet).toFixed(2))})
                    </span>
                  ) : (
                    <span className="zv-mood-mini" style={{ ["--mood-accent" as string]: moodMeta.accent }}>
                      {moodMeta.arrow} {moodMeta.badge} {moodMeta.short}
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
                  <div
                    className={`zv-verdict-strip ${
                      revealRound.isFinal
                        ? partialOutcome?.cracked
                          ? "is-hit"
                          : partialOutcome!.finalExact >= 2
                            ? "is-wild"
                            : "is-miss"
                        : revealRound.feedback.exact === CODE_LEN
                          ? "is-hit"
                          : revealRound.feedback.exact + revealRound.feedback.partial >= 2
                            ? "is-wild"
                            : "is-miss"
                    }`}
                  >
                    {revealRound.isFinal ? (
                      partialOutcome?.cracked ? (
                        `★ KÓD PRELOMENÝ 4/4! ZLATÝ BZUČIAK · PAŤO −90 % · BONUS +${fmtX(show.buzzerBonusX)}!`
                      ) : (
                        `FINÁLNE KOLO: ${partialOutcome!.finalExact}/4 ✓ · PAŤO ${patoDeltaPct > 0 ? `+${patoDeltaPct}` : patoDeltaPct} % · KÓD +${fmtX(revealRound.codeX)}`
                      )
                    ) : revealRound.feedback.exact === CODE_LEN ? (
                      `🔥 4× ✓ V ${revealRound.round + 1}. KOLE! Kód máš — potvrď ho vo 4. FINÁLNOM KOLE!`
                    ) : (
                      `STOPY K${revealRound.round + 1}: ✓ ${revealRound.feedback.exact} na mieste · ◯ ${revealRound.feedback.partial} inde`
                    )}
                  </div>
                ) : null}

              </div>
            </section>

            {/* Dedicated in-flow action bar (never overlaps white cards on PC or mobile) */}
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
              <div className="zv-play-bar" aria-label="4 sloty pre tvoje zahrané karty a kód">
                <div className="zv-play-slots">
                  {slotAssignments.map((slot) => {
                    const idx = slot.slotIndex;
                    const m = slot.style ? HUMOR_STYLE_META[slot.style] : null;
                    const slotLabel = slot.isSentenceSlot
                      ? requiredAnswers >= 2
                        ? `${idx + 1}. odpoveď`
                        : "Odpoveď"
                      : `Kód ${idx + 1}`;
                    return (
                      <button
                        key={idx}
                        type="button"
                        className={`zv-play-slot${m ? " is-filled" : ""}${
                          slot.isSentenceSlot ? " is-answer-slot" : " is-code-slot"
                        }`}
                        style={m ? { ["--cb" as string]: m.accent } : undefined}
                        disabled={!m}
                        onClick={() => handleRemoveSlot(idx)}
                        title={
                          m
                            ? `Klikni pre odobratie zo slotu ${idx + 1}`
                            : slot.isSentenceSlot
                              ? `Prázdny slot vety (${slotLabel})`
                              : `Prázdna šípka kódu (${slotLabel})`
                        }
                      >
                        <span className="zv-slot-lbl">{slotLabel}</span>
                        {m ? (
                          slot.isSentenceSlot && slot.card ? (
                            <>
                              <span className="zv-slot-arr">
                                {m.arrow} {m.badge}
                              </span>
                              <span className="zv-slot-txt">{slot.card.text}</span>
                            </>
                          ) : (
                            <>
                              <span className="zv-slot-arr">
                                {m.arrow} {m.badge}
                              </span>
                              <span className="zv-slot-code-tag">Len šípka kódu</span>
                            </>
                          )
                        ) : (
                          <span className="zv-slot-empty">{slot.isSentenceSlot ? "+" : "→"}</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="zv-play-actions">
                  {filledCount > 0 ? (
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
                      ? `ZADAŤ FINÁLNY KÓD (${filledCount}/4) ↵`
                      : `ODOSLAŤ KÓD (${filledCount}/4) ↵`}
                  </button>
                </div>
              </div>
            )}

            {/* 4 Arrow Stacks (16-card pool: 4× ←, 4× →, 4× ↑, 4× ↓) */}
            <section className={`zv-hand-area${phase === "reveal" ? " is-reveal" : ""}`} aria-label="4 kôpky bielych kariet podľa šípok">
              <div className="zv-hand-grid">
                {HUMOR_STYLES.map((style) => {
                  const st = HUMOR_STYLE_META[style];
                  const top = stackState.topCards[style];
                  const isDisabled = phase !== "pick" || filledCount >= CODE_LEN;
                  const codeOnlyPick = phase === "pick" && nextEmptySlot >= 0 && !nextIsSentenceSlot;
                  return (
                    <button
                      key={style}
                      type="button"
                      className={`zv-white-card zv-stack-card${phase === "reveal" ? " is-dim" : ""}${
                        codeOnlyPick ? " is-code-only" : ""
                      }`}
                      disabled={isDisabled}
                      onClick={() => handlePlayFromStack(style)}
                      style={{ ["--card-accent" as string]: st.accent }}
                    >
                      <span className="zv-stack-head">
                        <span className="zv-arrow-pill">
                          <b>{st.arrow}</b> {st.badge} {st.short}
                        </span>
                        <span className="zv-stack-depth" title="Kôpka 4 kariet (zahraná ide naspodok)">
                          {top.pointer + 1}/{top.depth}
                        </span>
                      </span>
                      <span className="zv-white-body">{top.card.text}</span>
                      <span className="zv-white-foot">
                        <span className="zv-play-cue">
                          {codeOnlyPick
                            ? `ŠÍPKA DO KÓDU ${nextEmptySlot + 1} +`
                            : requiredAnswers >= 2 && nextEmptySlot >= 0
                              ? `DO ${nextEmptySlot + 1}. ODPOVEDE +`
                              : "DO VETY +"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <section className="zv-summary-card" aria-label="Výsledok vystúpenia">
            <div className={`zv-sum-badge${partialOutcome?.goldenBuzzer ? " is-gold" : ""}`}>
              {partialOutcome?.goldenBuzzer
                ? "★ ZLATÝ BZUČIAK · KÓD PRELOMENÝ 4/4 ★"
                : `FINÁLNE KOLO · ${partialOutcome?.finalExact ?? 0}/4 ✓ · PAŤO ${patoDeltaPct > 0 ? `+${patoDeltaPct}` : patoDeltaPct} %`}
            </div>

            <div className="zv-sum-code" aria-label="Tajný kód finálneho kola">
              {secretCode.map((st, idx) => {
                const m = HUMOR_STYLE_META[st];
                const ok = partialOutcome?.finalMatches?.[idx];
                return (
                  <span
                    key={idx}
                    className={`zv-cb-secret-slot is-final-${ok ? "ok" : "no"}`}
                    style={{ ["--cb" as string]: m.accent }}
                  >
                    <b className="zv-cb-final-mark">{ok ? "✓" : "✕"}</b>
                    <span className="zv-cb-final-arr">{m.arrow}</span>
                  </span>
                );
              })}
            </div>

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
                  {settled.tax === "bezDane" ? "BEZ DANE" : "DAŇOVÝ ÚRAD"}
                </span>
              ) : null}
            </div>

            {partialOutcome && hasKontraDrop(partialOutcome.kontraDrops) ? (
              <div className="zv-sum-kontra">
                <span className="zv-sum-kontra-lbl">PRIBALENÝ KONTRABAND</span>
                <KontraIcons drop={partialOutcome.kontraDrops} size={48} showNames plusPrefix animate={!reduced} className="zv-kx" />
              </div>
            ) : null}

            <button type="button" className="zv-collect-btn" onClick={handleDone}>
              VYBRAŤ VÝHRU
            </button>
          </section>
        )}
      </div>
    </div>
  );
}

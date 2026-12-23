import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import marcipanClap from "@/assets/koleso/marcipan-clap-512.webp";
import marcipanWin from "@/assets/koleso/marcipan-win-512.webp";
import marcipanShock from "@/assets/koleso/marcipan-shock-512.webp";
import marcipanShrug from "@/assets/koleso/marcipan-shrug-512.webp";
import { hasKontraDrop } from "@/lib/slot/deck";
import { formatMoney } from "@/lib/slot/format";
import {
  formatCompletedJoke,
  HUMOR_STYLE_META,
  ZVRATENE_JUDGES,
  type JudgeId,
} from "@/lib/slot/zvratene-cards";
import {
  resolveZvrateneShow,
  ZVRATENE_ROUNDS,
  type ZvrateneOutcome,
  type ZvrateneShowDeal,
} from "@/lib/slot/zvratene-bonus";
import type { ChaseModKind } from "@/lib/slot/zasah";
import * as sfx from "@/lib/slot/audio";
import { CountUp } from "./CountUp";
import { KontraIcons } from "./KontraIcons";
import {
  CODE_LEN,
  decodeZvratenePick,
  encodeZvratenePick,
  zvrateneSecretCode,
} from "@/lib/slot/zvratene-bonus";
import { HUMOR_STYLES as CB_STYLES, HUMOR_STYLE_META as CB_META, type HumorStyle as CBStyle } from "@/lib/slot/zvratene-cards";
import "./zvratene.css";

export interface ZvrateneBonusProps {
  show: ZvrateneShowDeal;
  picks0: number[];
  onPicks: (picks: number[]) => void;
  settle: (picks: readonly number[]) => { gross: number; net: number; tax: ChaseModKind | null };
  bet: number;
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

export function ZvrateneBonus({
  show,
  picks0,
  onPicks,
  settle,
  bet,
  gold = false,
  reduced,
  onFinish,
}: ZvrateneBonusProps) {
  const [picks, setPicks] = useState<number[]>(() => picks0.slice(0, ZVRATENE_ROUNDS));
  const [phase, setPhase] = useState<"pick" | "reveal" | "summary">(() =>
    picks0.length >= ZVRATENE_ROUNDS ? "summary" : "pick",
  );
  const [activePick, setActivePick] = useState<number | null>(null);
  const secretCode = useMemo(() => zvrateneSecretCode(show), [show]);
  const [guess, setGuess] = useState<CBStyle[]>(() => {
    const last = picks0.length ? decodeZvratenePick(picks0[picks0.length - 1]).guess : null;
    return last ?? Array.from({ length: CODE_LEN }, () => CB_STYLES[0]);
  });
  const cycleSlot = useCallback((i: number) => {
    sfx.playClick();
    setGuess((g) => g.map((v, k) => (k === i ? CB_STYLES[(CB_STYLES.indexOf(v) + 1) % CB_STYLES.length] : v)));
  }, []);
  const timerRef = useRef<number | null>(null);

  const roundIndex = Math.min(picks.length, ZVRATENE_ROUNDS - 1);
  const displayRoundIndex = phase === "reveal" ? Math.max(0, picks.length - 1) : roundIndex;
  const currentDeal = show.rounds[displayRoundIndex];

  const partialOutcome: ZvrateneOutcome | null = useMemo(() => {
    if (picks.length === 0) return null;
    return resolveZvrateneShow(show, picks);
  }, [show, picks]);

  const runningX = useMemo(() => {
    let s = 0;
    for (let i = 0; i < picks.length; i++) {
      const deal = show.rounds[i];
      const offer = deal?.hand[decodeZvratenePick(picks[i]).cardIdx];
      if (offer) s += offer.multX;
    }
    if (picks.length === 0) return 0;
    return resolveZvrateneShow(show, picks).totalX;
  }, [show, picks]);

  const settled = useMemo(() => {
    if (phase !== "summary") return null;
    return settle(picks);
  }, [phase, settle, picks]);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handlePickCard = useCallback(
    (cardIdx: number) => {
      if (phase !== "pick") return;
      sfx.playClick();
      const nextPicks = [...picks, encodeZvratenePick(cardIdx, guess)];
      setPicks(nextPicks);
      setActivePick(cardIdx);
      onPicks(nextPicks);
      setPhase("reveal");

      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    },
    [phase, picks, onPicks, guess],
  );

  const handleNext = useCallback(() => {
    if (phase !== "reveal") return;
    sfx.playClick();
    setActivePick(null);
    setPhase(picks.length >= ZVRATENE_ROUNDS ? "summary" : "pick");
  }, [phase, picks]);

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

  const handleQuickSkip = useCallback(() => {
    if (phase === "summary") return;
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    sfx.playClick();
    const filled = [...picks];
    while (filled.length < ZVRATENE_ROUNDS) {
      filled.push(0);
    }
    setPicks(filled);
    onPicks(filled);
    setActivePick(null);
    setPhase("summary");
  }, [phase, picks, onPicks]);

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

  const revealOffer =
    phase === "reveal" && activePick != null ? currentDeal.hand[activePick] : null;
  const completedJoke = revealOffer
    ? formatCompletedJoke(currentDeal.black, revealOffer.card)
    : null;

  const isGoldenBuzzerNow =
    (phase === "summary" || (phase === "reveal" && picks.length === ZVRATENE_ROUNDS)) &&
    picks.length === ZVRATENE_ROUNDS &&
    (partialOutcome?.cracked || picks.every((p, i) => show.rounds[i]?.hand[decodeZvratenePick(p).cardIdx]?.matchesMood));

  const moodMeta = HUMOR_STYLE_META[currentDeal.mood];

  return (
    <div
      className={`zv-overlay${gold ? " is-gold" : ""}${isGoldenBuzzerNow ? " is-buzzer" : ""}${reduced ? " is-reduced" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Zvrátené karty: Talent show"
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

          <div className="zv-rounds-pill">
            <span className="zv-rounds-label">
              KOLO {Math.min(phase === "reveal" ? picks.length : picks.length + 1, ZVRATENE_ROUNDS)}/{ZVRATENE_ROUNDS}
            </span>
            <span className="zv-round-dots">
              {Array.from({ length: ZVRATENE_ROUNDS }, (_, i) => {
                const picked = picks[i];
                const offer = picked != null ? show.rounds[i]?.hand[decodeZvratenePick(picked).cardIdx] : null;
                const cls = offer
                  ? offer.matchesMood
                    ? "is-hit"
                    : offer.wildcardLaugh
                      ? "is-wild"
                      : "is-miss"
                  : i === picks.length && phase === "pick"
                    ? "is-now"
                    : "";
                return <i key={i} className={`zv-rdot ${cls}`} />;
              })}
            </span>
          </div>

          <div className="zv-top-right">
            <div className="zv-pot-pill">
              <span className="zv-pot-x">{fmtX(runningX)}</span>
              <span className="zv-pot-eur">{formatMoney(+(runningX * bet).toFixed(2))}</span>
            </div>
            {phase !== "summary" ? (
              <button type="button" className="zv-skip-btn" onClick={handleQuickSkip}>
                Preskočiť
              </button>
            ) : null}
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
              } else if (revealOffer) {
                state = revealOffer.votes[idx] ? "yes" : "no";
                reaction = revealOffer.reactions[idx];
              }
              return (
                <div key={j.id} className={`zv-judge is-${state} is-j-${j.id}`}>
                  <div className={`zv-judge-light is-${state}`}>
                    {state === "gold" ? "★ ZLATÝ" : state === "yes" ? "✓ ÁNO!" : state === "no" ? "✕" : j.role}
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
            <span className={`zv-dome ${revealOffer ? (revealOffer.votes[0] ? "is-yes" : "is-no") : ""}`}>
              {revealOffer ? (revealOffer.votes[0] ? "✓" : "✕") : "✕"}
            </span>
            <span className={`zv-dome ${revealOffer ? (revealOffer.votes[1] ? "is-yes" : "is-no") : ""}`}>
              {revealOffer ? (revealOffer.votes[1] ? "✓" : "✕") : "✕"}
            </span>
            <span className={`zv-dome is-gold-dome${isGoldenBuzzerNow ? " is-fired" : ""}`}>★</span>
            <span className={`zv-dome ${revealOffer ? (revealOffer.votes[2] ? "is-yes" : "is-no") : ""}`}>
              {revealOffer ? (revealOffer.votes[2] ? "✓" : "✕") : "✕"}
            </span>
          </div>
        </section>

        {phase !== "summary" ? (
          <>
            <section className="zv-center-stage">
              <div
                className="zv-mood-banner"
                style={{ ["--mood-accent" as string]: moodMeta.accent }}
              >
                <span className="zv-mood-ico">{moodMeta.badge}</span>
                <span className="zv-mood-txt">
                  {moodMeta.judgeAsk}: <b>{moodMeta.label}</b>
                </span>
              </div>

              <div className="zv-cb" aria-label="Code Breaker poroty">
                <div className="zv-cb-head">
                  <span>🔐 KÓD POROTY · prelom 4 témy</span>
                  <span className="zv-cb-legend">✓ miesto · ◯ iné miesto · ✕ nie</span>
                </div>
                {partialOutcome?.rounds.filter((rr) => rr.feedback).map((rr) => (
                  <div key={rr.round} className={`zv-cb-row is-past${phase === "reveal" && rr.round === picks.length - 1 ? " is-new" : ""}`}>
                    <span className="zv-cb-k">K{rr.round + 1}</span>
                    {rr.guess!.map((st, k) => (
                      <span key={k} className="zv-cb-chip" style={{ ["--cb" as string]: CB_META[st].accent }}>{CB_META[st].badge}</span>
                    ))}
                    <span className="zv-cb-fb">
                      <b className="ok">✓{rr.feedback!.exact}</b>
                      <b className="near">◯{rr.feedback!.partial}</b>
                      <b className="no">✕{rr.feedback!.miss}</b>
                      {rr.codeX > 0 ? <i>+{fmtX(rr.codeX)}</i> : null}
                    </span>
                  </div>
                ))}
                {phase === "pick" ? (
                  <div className="zv-cb-row is-input">
                    <span className="zv-cb-k">TIP</span>
                    {guess.map((st, k) => (
                      <button key={k} type="button" className="zv-cb-chip is-btn" style={{ ["--cb" as string]: CB_META[st].accent }} onClick={() => cycleSlot(k)} aria-label={`Miesto ${k + 1}: ${CB_META[st].short}`}>
                        {CB_META[st].badge}<small>{CB_META[st].short}</small>
                      </button>
                    ))}
                  </div>
                ) : null}
                {partialOutcome?.cracked && phase === "reveal" ? <div className="zv-cb-cracked">★ KÓD PRELOMENÝ! ZLATÝ BZUČIAK</div> : null}
              </div>

              <div className={`zv-black-card${revealOffer ? (revealOffer.matchesMood ? " is-hit" : revealOffer.wildcardLaugh ? " is-wild" : " is-miss") : ""}`}>
                <div className="zv-card-kicker">
                  <span>ČIERNA KARTA · KOLO {displayRoundIndex + 1}</span>
                  {revealOffer ? (
                    <span className={`zv-round-payout${revealOffer.matchesMood ? " is-hit" : ""}`}>
                      +{fmtX(revealOffer.multX)} ({formatMoney(+(revealOffer.multX * bet).toFixed(2))})
                    </span>
                  ) : (
                    <span className="zv-mic-hint">🎤 Vyber odpoveď do mikrofónu</span>
                  )}
                </div>

                {completedJoke ? (
                  completedJoke.isBlank ? (
                    <p className="zv-black-text">
                      {completedJoke.before}
                      <span className="zv-filled-blank">{completedJoke.inserted}</span>
                      {completedJoke.after}
                    </p>
                  ) : (
                    <div className="zv-black-qa">
                      <p className="zv-black-text">{completedJoke.before}</p>
                      <p className="zv-punchline-answer">„{completedJoke.inserted}“</p>
                    </div>
                  )
                ) : (
                  <p className="zv-black-text">{currentDeal.black.text}</p>
                )}

                {revealOffer ? (
                  <div className={`zv-verdict-strip ${revealOffer.matchesMood ? "is-hit" : revealOffer.wildcardLaugh ? "is-wild" : "is-miss"}`}>
                    {isGoldenBuzzerNow
                      ? `★ ZLATÝ BZUČIAK! 3/3 TRAFENÉ · BONUS +${fmtX(show.buzzerBonusX)}!`
                      : revealOffer.matchesMood
                        ? "✓ POROTA NADŠENÁ! TRAFIL SI VKUS KOLA"
                        : revealOffer.wildcardLaugh
                          ? "😏 PREKVAPIVÝ SMIECH POROTY!"
                          : "✕ BZUČIAK! POROTA CHCELA INÝ ŠTÝL"}
                  </div>
                ) : null}
                {phase === "reveal" ? (
                  <button type="button" className="zv-next-btn" onClick={handleNext} autoFocus>
                    {picks.length >= ZVRATENE_ROUNDS ? "Výsledok →" : "Ďalej →"}
                  </button>
                ) : null}
              </div>
            </section>

            <section className="zv-hand-area" aria-label="Tvoje biele karty">
              <div className="zv-hand-grid">
                {currentDeal.hand.map((offer, idx) => {
                  const st = HUMOR_STYLE_META[offer.card.style];
                  const isPicked = phase === "reveal" && activePick === idx;
                  const isDim = phase === "reveal" && activePick !== idx;
                  return (
                    <button
                      key={offer.card.id}
                      type="button"
                      className={`zv-white-card${isPicked ? " is-picked" : ""}${isDim ? " is-dim" : ""}`}
                      disabled={phase !== "pick"}
                      onClick={() => handlePickCard(idx)}
                      style={{ ["--card-accent" as string]: st.accent }}
                    >
                      <span className="zv-white-body">{offer.card.text}</span>
                      <span className="zv-white-foot">
                        <span className="zv-style-chip">
                          {st.badge} {st.short}
                        </span>
                        <span className="zv-play-cue">VYLOŽIŤ ↵</span>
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
                ? "★ ZLATÝ BZUČIAK · ČIERNA KARTA JACKPOT ★"
                : `KONIEC VYSTÚPENIA · ${partialOutcome?.moodHits ?? 0}/3 TRAFENÉ KOLÁ`}
            </div>

            <div className="zv-sum-win">
              <CountUp value={settled?.net ?? +(runningX * bet).toFixed(2)} format={formatMoney} duration={reduced ? 0 : 700} />
            </div>

            <div className="zv-sum-meta">
              <span>Celkový násobiteľ: <b>{fmtX(partialOutcome?.totalX ?? runningX)}</b></span>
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

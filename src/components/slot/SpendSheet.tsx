import { useState, useEffect } from "react";
import { formatMoney } from "@/lib/slot/format";
import { ticketBonus } from "@/lib/slot/ticket-bonus";
import { BonusNote } from "./TicketBonus";
import { GoalFace, Hazard } from "./TicketFace";
import "./rp-ui.css";
import { TYPE_MULT, ticketRp } from "@/lib/slot/rp-tickets";
import { jobClock, jobLeft, jobMeter, jobScopeLabel, jobShownGoal, sayCluster, spinWord, type DailyBoard, type JobCard } from "@/lib/slot/spend";

interface Props {
  open: boolean;
  onClose: () => void;
  credit: number;
  job: JobCard | null;
  daily: DailyBoard | null;
  offer: JobCard[] | null;
  onJob: (card: JobCard) => void;
  /** Current buy multiplier. Only used to show the buy price on cards that need a buy. */
  buyX?: number;
  /** Current league: RP on the cards is shown for it (settled with the league at the end). */
  rankId?: string;
  /**
   * ULT-38b: výber s označením + POTVRDIŤ VÝBER a OTRS v spodnej lište len na PC (shell "pc").
   * Mobil má pôvodné správanie spred 6ab0b2c: ťuknutie na tiket ho rovno prijme, OTRS je tlačidlo SKONTROLOVAŤ OTRS pod kartami.
   */
  pcPick?: boolean;
}

/** "+RP · neúspech −RP" for a ticket in league `rankId`. */
export function RpTag({ card, rankId }: { card: JobCard; rankId: string }) {
  const rp = ticketRp(card, rankId);
  return (
    <span className="rp-tag" title={`RP: základ ${rp.base} × liga ${rp.league.toFixed(1)} × typ ${rp.type.toFixed(2)} × stávka ${rp.stake.toFixed(2)}${rp.capped ? " · strop" : ""}`}>
      +{rp.ok.toLocaleString("sk-SK")} RP <em>neúspech −{Math.abs(rp.fail).toLocaleString("sk-SK")} RP</em>
      {rp.tags.length ? <small>{rp.tags.join(" · ")}{rp.capped ? " · strop" : ""}</small> : null}
    </span>
  );
}

export function SpendSheet({ open, onClose, credit, job, daily, offer, onJob, buyX = 0, rankId = "kredit", pcPick = false }: Props) {
  const buyCost = (card: JobCard) => (buyX > 0 ? +((card.lockBet || 0) * buyX).toFixed(2) : undefined);
  const [otrsFail, setOtrsFail] = useState(false);
  const [otrsAck, setOtrsAck] = useState(false);
  /** ULT-38: klik kartu len označí, tiket sa prijme až tlačidlom POTVRDIŤ VÝBER (na PC klik rovno bral tiket alebo nič). */
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    if (!open) {
      setOtrsFail(false);
      setPick(null);
    }
  }, [open]);
  useEffect(() => {
    setOtrsAck(false);
  }, [job?.id]);
  if (!open) return null;
  const cards = daily?.cards ?? [];
  const marks = daily?.marks ?? [];
  const mystery = (offer ?? []).find((c) => c.mystery) ?? null;
  const done = cards.length === 3 && marks.every(Boolean);
  const reveal = Boolean(job?.mystery && !otrsAck);
  const cost = (card: JobCard) => +(card.stake + (card.lockBet || 0)).toFixed(2);
  const picked = pick === "otrs" ? mystery : (cards.find((c) => c.id === pick) ?? null);
  const pickedLocked = picked ? credit < cost(picked) : false;
  return (
    <div
      className="modal-back"
      onClick={() => {
        if (reveal) return;
        onClose();
      }}
      role="presentation"
    >
      <div
        className="modal-card spend-card"
        role="dialog"
        aria-labelledby="spend-title"
        onClick={(e) => e.stopPropagation()}
      >
        {reveal && job ? (
          <>
            <header className="modal-head">
              <h2 id="spend-title">OTRS OTVORENÝ</h2>
            </header>
            <p className="modal-lead">Úloha, podmienky, cena a zisk sú teraz známe.</p>
            <div className="otrs-note">
              <em>{sayCluster(job.title)}</em>
              <span>{jobShownGoal(job)}</span>
              <BonusNote info={ticketBonus(job)} buyCost={buyCost(job)} />
              <strong>
                {jobClock(job)} · stávka {formatMoney(job.lockBet || 0)} zamknutá
              </strong>
              <b>
                cena {formatMoney(job.stake)} · zisk {formatMoney(job.payout)}
              </b>
              <RpTag card={job} rankId={rankId} />
            </div>
            <button
              type="button"
              className="chip-btn gold"
              onClick={() => {
                setOtrsAck(true);
                onClose();
              }}
            >
              POTVRDIŤ
            </button>
          </>
        ) : (
          <>
            <header className="modal-head">
              <h2 id="spend-title">TIKETY</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Zavrieť">
                ×
              </button>
            </header>
            <p className="modal-lead">
              {done
                ? "Denné výzvy sú hotové. Dnes ostáva už len OTRS."
                : "Denná výzva. Tri tikety sa losujú raz za deň a zostanú na výber. Po všetkých troch ostáva OTRS."}
            </p>

            {job && !job.mystery ? (
              <p className={`spend-active ${jobLeft(job) <= 5 ? "is-late" : ""}`}>
                {jobShownGoal(job)} · {jobMeter(job)}
                <BonusNote info={ticketBonus(job)} compact />
                <span>
                  {jobScopeLabel(job)} · {jobClock(job)} · stávka {formatMoney(job.lockBet || 0)} zamknutá
                </span>
                <RpTag card={job} rankId={rankId} />
              </p>
            ) : null}

            {pcPick && job?.mystery ? (
              <p className={`spend-active ${jobLeft(job) <= 5 ? "is-late" : ""}`}>
                OTRS · {jobShownGoal(job)} · {jobMeter(job)}
                <BonusNote info={ticketBonus(job)} compact />
                <span>
                  {jobScopeLabel(job)} · {jobClock(job)} · stávka {formatMoney(job.lockBet || 0)} zamknutá
                </span>
                <RpTag card={job} rankId={rankId} />
              </p>
            ) : null}

            <div className="spend-jobs">
              {cards.map((card, i) => {
                const mark = marks[i];
                const running = job?.id === card.id;
                const bonus = ticketBonus(card);
                const locked = Boolean(mark) || Boolean(job) || credit < +(card.stake + (card.lockBet || 0)).toFixed(2);
                return (
                  <button
                    key={card.id}
                    type="button"
                    className={`spend-job ${card.floor} ${card.scope === "live" ? "is-live" : ""} ${card.scope === "any" ? "is-any" : ""} ${mark ? `is-done is-${mark}` : ""} ${running ? "is-run" : ""} ${pcPick && pick === card.id && !locked ? "is-picked" : ""} ${bonus.need ? `has-bonus is-${bonus.need}` : ""}`}
                    disabled={locked && !running}
                    aria-pressed={pcPick ? pick === card.id : undefined}
                    onClick={() => {
                      if (locked) return;
                      if (!pcPick) {
                        onJob(card);
                        return;
                      }
                      setPick((p) => (p === card.id ? null : card.id));
                    }}
                  >
                    <span className="spend-body">
                      {bonus.need ? <BonusNote info={bonus} buyCost={buyCost(card)} /> : null}
                      <em className="spend-title">
                        {sayCluster(card.title)}
                        <Hazard job={card} size={12} />
                      </em>
                      <span className="spend-face" title={jobShownGoal(card)}>
                        <GoalFace job={card} />
                      </span>
                      <span className="spend-goal">{jobShownGoal(card)}</span>
                      <strong className="spend-dead">
                        {card.limit} {spinWord(card.limit)} · {jobScopeLabel(card)} · stávka {formatMoney(card.lockBet)}
                      </strong>
                      <b>
                        {formatMoney(card.stake)} → {formatMoney(card.payout)}
                      </b>
                      <RpTag card={card} rankId={rankId} />
                    </span>
                    {mark ? <i className="spend-stamp">{mark === "ok" ? "ÚSPEŠNÝ" : "NEÚSPEŠNÝ"}</i> : null}
                    {running ? <i className="spend-stamp is-run">BEŽÍ</i> : null}
                  </button>
                );
              })}
            </div>
            {!pcPick && !job && mystery ? (
              <button
                type="button"
                className="spend-job mystery"
                onClick={() => {
                  if (credit < +(mystery.stake + (mystery.lockBet || 0)).toFixed(2)) {
                    setOtrsFail(true);
                    return;
                  }
                  setOtrsFail(false);
                  onJob(mystery);
                }}
              >
                <em>SKONTROLOVAŤ OTRS</em>
                <span>Neznáma úloha. Cena aj zisk až po prijatí. Môže obsahovať úlohu v 4KA TV s vlastným limitom kôl 4KA TV, oddelene od točení v hre. Uvidíš ju hneď po prijatí.</span>
                <span className="rp-tag">
                  RP po prijatí · OTRS × {String(TYPE_MULT.mystery).replace(".", ",")}, 2 ciele až × {String(TYPE_MULT.dual).replace(".", ",")}
                </span>
              </button>
            ) : null}
            {!job && otrsFail ? <p className="spend-active is-late">OTRS zamietnutý · málo kreditu</p> : null}
            {!pcPick ? null : job ? (
              <p className="spend-pick-note">Tiket už beží. Ďalší si vyberieš, keď sa tento uzavrie.</p>
            ) : (
              <div className="spend-confirm">
                <span className="spend-pick-note">
                  {picked
                    ? pickedLocked
                      ? "Málo kreditu na tento tiket."
                      : `Vybrané: ${pick === "otrs" ? "OTRS – náhodný tiket" : sayCluster(picked.title)}`
                    : "Klikni na tiket a potom potvrď výber."}
                </span>
                {!job && mystery ? (
                  <button
                    type="button"
                    className={`spend-otrs-pick ${pick === "otrs" ? "is-picked" : ""}`}
                    aria-pressed={pick === "otrs"}
                    title="Neznáma úloha. Cena aj zisk až po prijatí."
                    onClick={() => {
                      setOtrsFail(false);
                      setPick((p) => (p === "otrs" ? null : "otrs"));
                    }}
                  >
                    <b>OTRS – NÁHODNÝ TIKET</b>
                    <small>Neznáma úloha · cena a zisk až po prijatí</small>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="chip-btn gold spend-confirm-btn"
                  disabled={!picked || pickedLocked}
                  onClick={() => {
                    if (!picked || pickedLocked) return;
                    if (picked.mystery && credit < cost(picked)) {
                      setOtrsFail(true);
                      return;
                    }
                    setPick(null);
                    onJob(picked);
                  }}
                >
                  POTVRDIŤ VÝBER
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

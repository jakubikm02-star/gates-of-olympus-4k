import { useSyncExternalStore } from "react";
import { DECK_PARTS, TOKEN, bagPunishValue, type DeckState, type PartId } from "@/lib/slot/deck";
import { getDeck, getServerDeck, subscribeDeck } from "@/lib/slot/deck-store";
import { isDrMaxTask, isOrder, orderQuote, taskGoal } from "@/lib/slot/drmax-tasks";
import { formatMoney } from "@/lib/slot/format";
import { jobLeft, jobMeter, spinWord, type JobCard } from "@/lib/slot/spend";
import { tierStep } from "@/lib/slot/ticket-tier";
import { PartChips } from "./DeckParts";
import "./drmax-task.css";

export const isTask = (job: Pick<JobCard, "template" | "tier"> | null | undefined): boolean => Boolean(job && job.tier != null && isDrMaxTask(job.template));

export function taskArt(job: JobCard): { src: string; verb: string; alt: string; second?: { src: string; alt: string; join: string } } {
  switch (job.template) {
    case "drmaxKus": {
      const d = DECK_PARTS[(job.partId ?? "paas") as PartId];
      const b = job.partB && job.combo ? DECK_PARTS[job.partB] : undefined;
      return { src: d.src, verb: "Predaj", alt: d.name, ...(b ? { second: { src: b.src, alt: b.name, join: job.combo === "and" ? "+" : "/" } } : {}) };
    }
    case "drmaxMix": return { src: DECK_PARTS.zlaty_rj45.src, verb: "Výkup", alt: "Zmiešaný výkup" };
    case "drmaxPredpis": return { src: TOKEN.src, verb: "Použi", alt: TOKEN.name };
    default: return { src: DECK_PARTS.cip.src, verb: "Získaj", alt: "Kontraband" };
  }
}

const unit = (job: JobCard, n: number) => (job.template === "drmaxMix" ? `${n} b.` : `${n} ks`);

/** Čo má hráč na ruke pre túto úlohu. Len zobrazenie, tiket to nepoužíva. */
function onHand(job: JobCard, deck: DeckState): string | null {
  if (job.template === "drmaxZber") return null;
  if (job.template === "drmaxPredpis") return `${deck.tokens}`;
  if (job.template === "drmaxMix") return `${Math.floor(bagPunishValue(deck.parts) + 1e-9)} b.`;
  const a = deck.parts[(job.partId ?? "paas") as PartId] ?? 0;
  if (job.partB && job.combo === "and") return `${a} + ${deck.parts[job.partB] ?? 0}`;
  return unit(job, a + (job.partB && job.combo === "or" ? (deck.parts[job.partB] ?? 0) : 0));
}

/** Tri údaje úlohy: priebeh, zostávajúce točenia, zásoba. */
export function TaskStats({ job, offer = false }: { job: JobCard; offer?: boolean }) {
  const deck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  if (!isTask(job)) return null;
  const left = jobLeft(job);
  const hand = onHand(job, deck);
  const rx = job.template === "drmaxPredpis";
  return (
    <span className="dmt-stats">
      {offer ? null : (
        <span>
          <i>Priebeh</i>
          <b>{jobMeter(job)}</b>
        </span>
      )}
      <span className={!offer && left <= 10 ? "is-late" : ""}>
        <i>{offer ? "Limit" : "Zostáva"}</i>
        <b>{left} {spinWord(left)}</b>
      </span>
      {hand != null ? (
        <span>
          <i>{rx ? "Predpisy" : "Na sklade"}</i>
          <b>{hand}</b>
        </span>
      ) : null}
    </span>
  );
}

/** Panel bežiacej úlohy v lekárni. */
export function TaskPanel({ job, deck, onSell }: { job: JobCard; deck: DeckState; onSell: (id: string) => void }) {
  const art = taskArt(job);
  const order = isOrder(job.template);
  const q = order ? orderQuote(job.template, job.partId, job.need - job.have, deck.parts, job.partB, job.combo) : null;
  const full = q ? q.credit >= job.need - job.have : false;
  return (
    <section className="dmt-panel" aria-label="Tiket DR. MAX BET">
      <div className="dmt-head">
        <img src={art.src} alt="" draggable={false} />
        <div>
          <em>TIKET · {job.title}</em>
          <strong>{taskGoal(job.template, job.need, job.partId, job.partB, job.combo).replace(" v DR. MAX BET", "")}</strong>
          <small>Výplata {formatMoney(job.payout)} €</small>
        </div>
      </div>
      <TaskStats job={job} />
      {q ? (
        <div className="dmt-sell">
          {q.credit > 0 ? <PartChips bag={q.take} size="sm" /> : <span className="dmt-none">{job.combo === "and" ? "Na predaj potrebuješ oba kusy naraz." : "Zatiaľ nemáš čo predať. Kontraband získaš hraním."}</span>}
          <button type="button" className="dmt-btn" disabled={q.credit <= 0} onClick={() => onSell(job.id)}>
            {q.credit <= 0 ? "PREDAŤ" : full ? "PREDAŤ A SPLNIŤ" : `PREDAŤ ČASŤ · ${unit(job, q.credit)}`}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** Pre ktorý stupeň tieru je ponuka vyrátaná. */
export function tierNote(cards: readonly JobCard[]): string | null {
  const c = cards.find((x) => x.tier != null);
  return c ? `Ciele a výplaty podľa tieru ${tierStep(c.tier!).name}` : null;
}

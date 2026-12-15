import { useEffect } from "react";
import type { VeduckoMsg } from "@/hooks/use-slot-game";
import { formatMoney } from "@/lib/slot/format";
import { GoalFace, Hazard } from "./TicketFace";
import { fillNick } from "@/lib/slot/veducko";
import "./veducko.css";

const SHOW_MS = 7000;

/** WhatsApp-style message from Vedúcko. Tap closes it; it also leaves on its own. */
export function VeduckoBubble({ msg, onClose, reduced, nick }: { msg: VeduckoMsg | null; onClose: () => void; reduced: boolean; nick?: string }) {
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(onClose, SHOW_MS);
    return () => window.clearTimeout(t);
  }, [msg, onClose]);
  if (!msg) return null;
  const text = fillNick(msg.text, nick);
  const lead = msg.lead ? fillNick(msg.lead, nick) : "";
  const fx = msg.effect;
  const label = fx === "swap" ? "TIKET VYMENENÝ" : fx === "gift" ? "+ DRUHÝ TIKET" : fx === "done" ? "TIKET SPLNENÝ" : "TIKET NESPLNENÝ";
  const gift = msg.card.veducko === "gift";
  const amount =
    fx === "done"
      ? "+" + formatMoney(msg.card.payout)
      : fx === "fail"
        ? gift
          ? "0 €"
          : "−" + formatMoney(msg.card.stake)
        : gift
          ? "zadarmo → " + formatMoney(msg.card.payout)
          : "→ " + formatMoney(msg.card.payout);
  return (
    <div className={`ved-wrap ${reduced ? "is-still" : ""}`} role="status" aria-live="polite">
      <button type="button" key={msg.key} className="ved-card" onClick={onClose} aria-label={`Správa od Vedúcko: ${text}. Ťukni pre zavretie.`}>
        <span className="ved-head">
          <span className="ved-ava" aria-hidden="true">
            V
          </span>
          <span className="ved-who">
            <b>Vedúcko</b>
            <em>WhatsApp · {msg.at}</em>
          </span>
          <span className="ved-wa" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M12 2.2a9.7 9.7 0 0 0-8.4 14.6L2.2 21.8l5.1-1.3A9.7 9.7 0 1 0 12 2.2Z" />
            </svg>
          </span>
        </span>
        {lead ? <span className="ved-msg is-lead">{lead}</span> : null}
        <span className="ved-msg">
          {text}
          <i className="ved-time" aria-hidden="true">
            {msg.at} ✓✓
          </i>
        </span>
        <span className={"ved-fx is-" + fx}>
          <em>{label}</em>
          <Hazard job={msg.card} size={9} />
          <GoalFace job={msg.card} />
          <b>{amount}</b>
        </span>
      </button>
    </div>
  );
}

import { useEffect } from "react";
import type { VeduckoMsg } from "@/hooks/use-slot-game";
import { formatMoney } from "@/lib/slot/format";
import { GoalFace, Hazard } from "./TicketFace";
import { fillNick } from "@/lib/slot/veducko";
import "./veducko.css";

/** WhatsApp-style message from Vedúcko. ULT-42: it never leaves on its own; it stays until the player closes it (ZAVRIEŤ / × / tap on the card / Escape). */
export function VeduckoBubble({ msg, onClose, reduced, nick }: { msg: VeduckoMsg | null; onClose: () => void; reduced: boolean; nick?: string }) {
  const open = Boolean(msg);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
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
      <div key={msg.key} className="ved-card" onClick={onClose} role="group" aria-label={`Správa od Vedúcko: ${text}`}>
        <span className="ved-head">
          <span className="ved-ava" aria-hidden="true">
            V
          </span>
          <span className="ved-who">
            <b>Vedúcko</b>
            <em>WhatsApp · {msg.at}</em>
          </span>
          <button
            type="button"
            className="ved-x"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Zavrieť správu od Vedúcka"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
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
        <span className="ved-foot">
          <em>Správa ostane, kým ju nezavrieš</em>
          <button
            type="button"
            className="ved-ok"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            ZAVRIEŤ
          </button>
        </span>
      </div>
    </div>
  );
}

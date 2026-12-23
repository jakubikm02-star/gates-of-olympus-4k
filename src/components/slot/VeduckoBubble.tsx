import { useEffect, useState } from "react";
import type { VeduckoMsg } from "@/hooks/use-slot-game";
import { formatMoney } from "@/lib/slot/format";
import { GoalFace, Hazard } from "./TicketFace";
import { fillNick } from "@/lib/slot/veducko";
import "./veducko.css";

/** WhatsApp-style message from Vedúcko. Stays until the player closes it (OKEJ / × / Escape). */
export function VeduckoBubble({ msg, onClose, reduced, nick }: { msg: VeduckoMsg | null; onClose: () => void; reduced: boolean; nick?: string }) {
  const open = Boolean(msg);
  const [rejectClicks, setRejectClicks] = useState(0);
  const [shakeTick, setShakeTick] = useState(0);

  useEffect(() => {
    setRejectClicks(0);
    setShakeTick(0);
  }, [msg?.key]);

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
  const hasRejectMock = fx === "swap" || fx === "gift";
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

  const onRejectClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setRejectClicks((n) => n + 1);
    setShakeTick((n) => n + 1);
  };

  return (
    <div className={`ved-wrap ${reduced ? "is-still" : ""}`} role="status" aria-live="polite">
      <div key={msg.key} className="ved-card" onClick={hasRejectMock ? undefined : onClose} role="group" aria-label={`Správa od Vedúcko: ${text}`}>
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
        {hasRejectMock && rejectClicks >= 5 ? (
          <span className="ved-reject-note" role="alert">
            Tiket od vedúcka nie je možné odmietnuť
          </span>
        ) : null}
        <span className="ved-foot">
          <em>Správa ostane, kým ju nezavrieš</em>
          <span className="ved-actions">
            {hasRejectMock ? (
              <button
                key={shakeTick}
                type="button"
                className={`ved-reject${shakeTick > 0 && !reduced ? " is-shake" : ""}`}
                onClick={onRejectClick}
              >
                ODMIETNUŤ
              </button>
            ) : null}
            <button
              type="button"
              className="ved-ok"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
            >
              OKEJ
            </button>
          </span>
        </span>
      </div>
    </div>
  );
}

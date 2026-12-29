/** Oznam vlastného manažéra. Rovnaký komponent používa hra aj náhľad v Ovládači. */
import type { ReactNode } from "react";
import "./custom-manager.css";

export interface NoticeData { face: string; title: string; from?: string; to: string; quip: string; icon?: string; template: string }

export function CustomNoticeView({ n, className = "", empty }: { n: NoticeData; className?: string; empty?: ReactNode }) {
  return (
    <div className={`cmn ${n.icon ? "has-icon" : ""} ${className}`} data-tpl={n.template} role="status" aria-live="polite">
      <span className="cmn-face" aria-hidden="true">{n.face ? <img src={n.face} alt="" draggable={false} /> : empty}</span>
      <div className="cmn-body">
        <strong>{n.title}</strong>
        <span className="cmn-line">{n.from ? <><s>{n.from}</s> → </> : null}<b>{n.to}</b></span>
        {n.quip ? <q>{n.quip}</q> : null}
      </div>
      {n.icon ? <img className="cmn-icon" src={n.icon} alt="" draggable={false} /> : null}
    </div>
  );
}

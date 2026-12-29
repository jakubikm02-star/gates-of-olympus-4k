import { useEffect, useState, type ReactNode } from "react";
import { RotateCcw, X } from "lucide-react";

export function Card({ title, sub, action, children, className = "" }: { title?: string; sub?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={"pa-card " + className}>
      {title ? <header className="pa-card-h"><div><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>{action}</header> : null}
      {children}
    </section>
  );
}

export function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="pa-toggle" onClick={() => set(!on)}><i /></button>;
}

export function Slider({ value, set, max = 100, step = 1, label, mark, unit = "%", onDone }: { value: number; set: (v: number) => void; max?: number; step?: number; label: string; mark?: number; unit?: string; onDone?: () => void }) {
  return (
    <div className={"pa-slider" + (mark !== undefined && value > mark ? " hot" : "") + (value === 0 ? " zero" : "")}>
      <div className={"pa-range" + (mark === undefined ? " nomark" : "")} style={{ ["--p" as string]: `${(value / max) * 100}%`, ["--m" as string]: mark !== undefined ? `${(mark / max) * 100}%` : "-10%" }}>
        <input type="range" min={0} max={max} step={step} value={value} aria-label={label} onChange={(e) => set(Number(e.target.value))} onPointerUp={onDone} />
      </div>
      <label className="pa-num">
        <input type="number" inputMode="numeric" min={0} max={max} step={step} value={value} aria-label={label + " hodnota"}
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set(Math.max(0, Math.min(max, v))); }} />
        <span>{unit}</span>
      </label>
    </div>
  );
}

export function Reset({ show, onClick, label = "Vrátiť predvolené" }: { show: boolean; onClick: () => void; label?: string }) {
  return show ? <button type="button" className="pa-icon" title={label} aria-label={label} onClick={onClick}><RotateCcw size={15} /></button> : null;
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [close]);
  return (
    <div className="pa-modal" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header><h2>{title}</h2><button type="button" className="pa-icon" aria-label="Zavrieť" onClick={close}><X size={18} /></button></header>
        {children}
      </div>
    </div>
  );
}

/** Two-step destructive button. */
export function Danger({ children, confirm, run, disabled }: { children: ReactNode; confirm: string; run: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return <button type="button" disabled={disabled} className={"pa-btn danger" + (armed ? " armed" : "")} onClick={() => { if (armed) { setArmed(false); run(); } else setArmed(true); }}>{armed ? confirm : children}</button>;
}

export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export type Notify = (text: string, ok?: boolean) => void;

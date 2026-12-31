import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Layers, Recycle, ShieldCheck, X } from "lucide-react";
import {
  DECK_PARTS,
  MAX_PRO_RANK,
  PRO_RANK_NAMES,
  bagEntries,
  levelOf,
  symbolArt,
  symbolDef,
  type DeckState,
} from "@/lib/slot/deck";
import { plural, blueprintsText } from "@/lib/slot/owned-counts";
import { COPIES_TO_ULTRA, ultraCopies, ultraProgressText, type SurplusPlan } from "@/lib/slot/surplus-copies";
import "./surplus-copies.css";

const copiesText = (n: number) => n + " " + plural(n, "kópia", "kópie", "kópií");

export function SurplusBadge({ deck, id, className = "" }: { deck: DeckState; id: string; className?: string }) {
  const c = ultraCopies(deck, id);
  if (!c.owned && c.unlockBlueprints === 0) return null;
  if (!c.owned) {
    return (
      <span className={"sc-badge sc-unlock " + className} data-surplus="0">
        <span>Na odomknutie: <b>{blueprintsText(c.unlockBlueprints)}</b></span>
      </span>
    );
  }
  const title = "Navyše na rozobratie: " + copiesText(c.surplus) + ". " + ultraProgressText(c) +
    (c.rank < MAX_PRO_RANK ? " kópií (vrátane už zlúčených)." : ".");
  return (
    <span className={"sc-badge " + className} data-surplus={c.surplus} data-progress={c.progress} title={title} aria-label={title}>
      <span className="sc-surplus"><span>Navyše:</span> <b>{c.surplus}</b></span>
      <span className="sc-progress">
        {c.rank >= MAX_PRO_RANK ? (
          <b className="sc-max">ULTRA dosiahnuté</b>
        ) : (
          <>
            <small>Postup na ULTRA</small>
            <b>{c.progress}/{COPIES_TO_ULTRA} <em>kópie</em></b>
          </>
        )}
      </span>
    </span>
  );
}

export function SurplusDetail({ deck, id, onDismantle }: { deck: DeckState; id: string; onDismantle: () => void }) {
  const c = ultraCopies(deck, id);
  if (!c.owned) return null;
  return (
    <section className="sc-detail" aria-label="Kópie symbolu">
      <div className="sc-detail-grid">
        <div className="sc-detail-main" data-surplus={c.surplus}>
          <span className="sc-detail-label">Navyše:</span>
          <b>{c.surplus}</b>
          <small>{c.surplus > 0 ? "Môžeš bezpečne rozobrať" : "Nič navyše na rozobratie"}</small>
        </div>
        <div className="sc-detail-progress" data-progress={c.progress}>
          <span className="sc-detail-label">Postup na ULTRA</span>
          {c.rank >= MAX_PRO_RANK ? (
            <b className="sc-detail-max">ULTRA dosiahnuté</b>
          ) : (
            <b>{c.progress}<span>/{COPIES_TO_ULTRA} kópie</span></b>
          )}
          <span className="sc-meter" aria-hidden="true">
            {Array.from({ length: COPIES_TO_ULTRA }, (_, i) => (
              <i key={i} className={i < c.rank ? "is-merged" : i < c.progress ? "is-held" : ""} />
            ))}
          </span>
        </div>
      </div>
      <p className="sc-explain">
        <ShieldCheck size={15} aria-hidden="true" />
        {c.rank >= MAX_PRO_RANK ? (
          <span>Symbol zostáva ULTRA. Všetky ďalšie kópie môžeš rozobrať.</span>
        ) : (
          <span>
            Zlúčené kópie: {c.rank}. Ponechané na zlúčenie: {c.keep}.
            {c.missing > 0 ? " Do ULTRA ešte chýba: " + copiesText(c.missing) + "." : " Máš všetky kópie potrebné na ULTRA."}
          </span>
        )}
      </p>
      <button type="button" className="sc-button sc-detail-button" disabled={c.surplus === 0} onClick={onDismantle}>
        <Recycle size={15} aria-hidden="true" /> Rozobrať zbytočné
      </button>
    </section>
  );
}

export function SurplusToolbar({ plan, onDismantle }: { plan: SurplusPlan; onDismantle: () => void }) {
  return (
    <div className="sc-toolbar">
      <div className="sc-toolbar-text">
        <Layers size={17} aria-hidden="true" />
        <span>
          <b>{plan.total > 0 ? "Navyše spolu: " + copiesText(plan.total) : "Žiadne kópie navyše"}</b>
          <small>Kópie do ULTRA ti zostanú</small>
        </span>
      </div>
      <button type="button" className="sc-button sc-global" disabled={plan.total === 0} onClick={onDismantle}>
        <Recycle size={15} aria-hidden="true" /> Rozobrať všetky zbytočné
      </button>
    </div>
  );
}

export function SurplusConfirmModal({ deck, plan, all, notice, onCancel, onRefresh, onConfirm }: {
  deck: DeckState;
  plan: SurplusPlan;
  all: boolean;
  notice: string | null;
  onCancel: () => void;
  onRefresh: () => void;
  onConfirm: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      } else if (e.key === "Tab") {
        const nodes = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
        if (!nodes.length) return;
        const first = nodes[0]!;
        const last = nodes[nodes.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return createPortal(
    <div className="sc-modal-overlay" onClick={(e) => { e.stopPropagation(); onCancel(); }}>
      <div className="sc-modal" ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="sc-modal-title" aria-describedby="sc-modal-desc" onClick={(e) => e.stopPropagation()}>
        <header className="sc-modal-head">
          <div>
            <span className="sc-kicker">ROZOBRATIE KÓPIÍ NAVYŠE</span>
            <h3 id="sc-modal-title">{all ? "Rozobrať všetky zbytočné?" : "Rozobrať zbytočné?"}</h3>
          </div>
          <button type="button" className="sc-close" onClick={onCancel} aria-label="Zavrieť"><X size={17} /></button>
        </header>
        <div className="sc-modal-body">
          <p id="sc-modal-desc" className="sc-modal-desc">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>Rozoberú sa iba kópie navyše. Samotný symbol a kópie potrebné do ULTRA ti zostanú. Rozobratie sa nedá vrátiť.</span>
          </p>
          {notice ? (
            <div className="sc-notice" role="status">
              <span>{notice}</span>
              <button type="button" onClick={onRefresh}>Zobraziť aktuálne</button>
            </div>
          ) : null}
          <div className="sc-section-label">Rozoberie sa spolu: <b>{copiesText(plan.total)}</b></div>
          <ul className="sc-list">
            {plan.items.map((item) => {
              const def = symbolDef(item.id)!;
              return (
                <li key={item.id} data-symbol={item.id}>
                  <img className="sc-list-art" src={symbolArt(def, levelOf(deck, def.id) || 1)} alt="" draggable={false} />
                  <div className="sc-list-main">
                    <div className="sc-list-title">
                      <b>{def.name}</b>
                      <strong>Rozobrať: {item.count}</strong>
                    </div>
                    <small>
                      Slot {def.slot} · {PRO_RANK_NAMES[item.rank]} · {item.rank >= MAX_PRO_RANK ? "zostáva samotný ULTRA symbol" : "ponechané do ULTRA: " + item.keep}
                    </small>
                    <div className="sc-item-reward">
                      {bagEntries(item.reward).map((p) => (
                        <span key={p.id} title={DECK_PARTS[p.id].name}>
                          <img src={DECK_PARTS[p.id].src} alt="" draggable={false} />
                          {p.n} <span className="sc-sr">{DECK_PARTS[p.id].name}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="sc-total">
            <div className="sc-section-label">Celkom dostaneš</div>
            <div className="sc-total-grid">
              {bagEntries(plan.reward).map((p) => (
                <span key={p.id} data-part={p.id} data-amount={p.n}>
                  <img src={DECK_PARTS[p.id].src} alt="" draggable={false} />
                  <span>{DECK_PARTS[p.id].name}</span>
                  <b>{p.n.toLocaleString("sk-SK")}</b>
                </span>
              ))}
            </div>
          </div>
        </div>
        <footer className="sc-modal-actions">
          <button ref={cancelRef} type="button" className="sc-cancel" onClick={onCancel}>Zrušiť</button>
          <button type="button" className="sc-button sc-confirm" disabled={!!notice || plan.total === 0} onClick={onConfirm}>
            <Recycle size={15} aria-hidden="true" /> Rozobrať ({copiesText(plan.total)})
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

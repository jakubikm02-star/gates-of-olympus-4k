import { useEffect } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import {
  duplicateParts,
  symbolArt,
  symbolDef,
  DECK_TIERS,
  type DuplicateStageInfo,
} from "../../lib/slot/deck";
import { PartChips } from "./DeckParts";

interface Props {
  symbolId: string;
  targetStage: DuplicateStageInfo | null;
  canProNow?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DismantleConfirmModal({ symbolId, targetStage, canProNow, onCancel, onConfirm }: Props) {
  const def = symbolDef(symbolId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  if (!def) return null;
  const tier = DECK_TIERS[def.tierIndex] ?? DECK_TIERS[0]!;
  const reward = duplicateParts(def);

  return (
    <div
      className="dismantle-modal-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="dismantle-modal-title"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <div className="dismantle-modal-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dismantle-modal-x" onClick={onCancel} aria-label="Zavrieť">
          <X size={16} />
        </button>

        <span className="dismantle-modal-kicker">ROZOBRATIE DUPLICITY</span>
        <h3 id="dismantle-modal-title" className="dismantle-modal-title">
          Si si istý, že chceš rozobrať túto duplicitu?
        </h3>

        <div className="dismantle-modal-sym" style={{ "--sym-acc": tier.color } as React.CSSProperties}>
          <img className="dismantle-modal-art" src={symbolArt(def, 1)} alt={def.name} draggable={false} />
          <div className="dismantle-modal-sym-meta">
            <b>{def.name}</b>
            <small>
              {tier.name} · Slot {def.slot}
            </small>
            {targetStage ? (
              <span className={"dismantle-modal-stage is-r" + targetStage.nextRank}>
                {targetStage.label}
              </span>
            ) : (
              <span className="dismantle-modal-stage is-dupe">DUPLICITA</span>
            )}
          </div>
        </div>

        {targetStage ? (
          <div className="dismantle-modal-warn" role="note">
            <AlertTriangle size={16} />
            <span>
              {canProNow
                ? `Pozor: túto duplicitu môžeš hneď zlúčiť na ${targetStage.label}! Rozobratím ju stratíš.`
                : `Pozor: táto duplicita je potrebná na postup na ${targetStage.label}! Rozobratím ju stratíš.`}
            </span>
          </div>
        ) : null}

        <div className="dismantle-modal-reward">
          <span className="dismantle-modal-reward-lbl">Dostaneš kontraband:</span>
          <PartChips bag={reward} size="sm" />
        </div>

        <div className="dismantle-modal-actions">
          <button type="button" className="dismantle-btn is-cancel" onClick={onCancel}>
            Zrušiť
          </button>
          <button type="button" className="dismantle-btn is-confirm" onClick={onConfirm}>
            <Trash2 size={14} /> Rozobrať
          </button>
        </div>
      </div>
    </div>
  );
}

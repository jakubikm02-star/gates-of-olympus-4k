/**
 * MANAŽÉRI · lokálny náhľad nad skutočnou hrou (?managers_preview=1).
 * Zbierka manažérov leží nad hernou obrazovkou. Keď simulácia zásahu zabere, zbierka sa na chvíľu
 * skryje a na ovplyvnenej časti hry prebehne krátky záblesk; potom sa zbierka vráti.
 * Keď manažér nezaberie, nič sa nedeje. Manažéri nie sú zapojení do živej hry.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { SlotGame } from "../SlotGame";
import { ManagersPanel, type ManagerSimulateEvent } from "./ManagersPanel";
import { ManagerFlash, normalizeRole, type FlashRole } from "./ManagerFlash";
import { ManagerPopupHost } from "./ManagerPopups";
import "../managers-flash.css";

interface FlashState {
  key: number;
  role: FlashRole;
  character: string;
}

export function ManagersPreviewHost() {
  const [panelOpen, setPanelOpen] = useState(true);
  const [flash, setFlash] = useState<FlashState | null>(null);
  const [reduced, setReduced] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const upd = () => setReduced(mq.matches);
    upd();
    mq.addEventListener?.("change", upd);
    return () => mq.removeEventListener?.("change", upd);
  }, []);

  const onSimulate = useCallback((ev: ManagerSimulateEvent) => {
    if (!ev.hit) {
      setFlash(null);
      return;
    }
    seq.current += 1;
    setFlash({ key: seq.current, role: normalizeRole(ev.role), character: ev.character });
  }, []);

  const showing = flash !== null;

  return (
    <div className="mgr-preview-host" data-flash={showing ? flash.role : ""}>
      <SlotGame />
      <ManagerPopupHost />
      <div className="mgr-preview-panel" data-hidden={showing || !panelOpen ? "1" : "0"} aria-hidden={showing || !panelOpen}>
        <ManagersPanel onClose={() => setPanelOpen(false)} onSimulate={onSimulate} />
      </div>
      {!panelOpen && !showing ? (
        <button type="button" className="mgr-preview-reopen" onClick={() => setPanelOpen(true)}>
          MANAŽÉRI
        </button>
      ) : null}
      {flash ? (
        <ManagerFlash key={flash.key} role={flash.role} character={flash.character} reduced={reduced} onDone={() => setFlash(null)} />
      ) : null}
    </div>
  );
}

export default ManagersPreviewHost;

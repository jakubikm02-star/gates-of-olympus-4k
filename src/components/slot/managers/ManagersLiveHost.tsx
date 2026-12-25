/**
 * MANAŽÉRI v bežnej hre. Zbierka ukazuje skutočné vlastníctvo z parkizmus.managers.v1.
 * Zásah manažéra je krátky záblesk na ovplyvnenej časti hry, bez okna.
 */
import { useEffect, useRef, useState } from "react";
import { SlotGame } from "../SlotGame";
import { ManagersPanel } from "./ManagersPanel";
import { ManagerFlash, normalizeRole, type FlashRole } from "./ManagerFlash";
import { MANAGER_FLASH_EVENT } from "@/lib/slot/manager-live";
import { applyDrop, type PartBag } from "@/lib/slot/deck";
import { getDeck, setDeck } from "@/lib/slot/deck-store";
import type { ManagerContrabandOffer } from "@/lib/slot/managers";
import "../managers-flash.css";
import "../managers.css";

interface FlashState {
  key: number;
  role: FlashRole;
  character: string;
}

export function ManagersLiveHost() {
  const [panelOpen, setPanelOpen] = useState(false);
  const [flash, setFlash] = useState<FlashState | null>(null);
  const [reduced, setReduced] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const upd = () => setReduced(mq.matches);
    upd();
    mq.addEventListener?.("change", upd);
    const onFlash = (e: Event) => {
      const d = (e as CustomEvent<{ role?: string; character?: string }>).detail ?? {};
      if (!d.character) return;
      seq.current += 1;
      setFlash({ key: seq.current, role: normalizeRole(d.role ?? "peniaze"), character: d.character });
    };
    window.addEventListener(MANAGER_FLASH_EVENT, onFlash);
    return () => {
      mq.removeEventListener?.("change", upd);
      window.removeEventListener(MANAGER_FLASH_EVENT, onFlash);
    };
  }, []);

  const onOffer = (offer: ManagerContrabandOffer) => {
    const parts = offer.parts as PartBag;
    setDeck(applyDrop(getDeck(), { parts, tokens: offer.tokens }));
  };

  return (
    <div className="mgr-preview-host">
      <SlotGame />
      {!panelOpen ? (
        <button type="button" className="mgr-preview-reopen" onClick={() => setPanelOpen(true)}>
          MANAŽÉRI
        </button>
      ) : (
        <div className="mgr-preview-panel">
          <ManagersPanel live onClose={() => setPanelOpen(false)} onOffer={onOffer} />
        </div>
      )}
      {flash ? <ManagerFlash key={flash.key} role={flash.role} character={flash.character} reduced={reduced} onDone={() => setFlash(null)} /> : null}
    </div>
  );
}

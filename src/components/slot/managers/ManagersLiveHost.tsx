import { versusTimingActive } from "@/lib/slot/versus-timing";
/**
 * MANAŽÉRI v bežnej hre. Zbierka sa otvára z palubovky (menu MANAŽÉRI v docku). Zbierka ukazuje skutočné vlastníctvo z parkizmus.managers.v1.
 * Zásah manažéra je krátky záblesk na ovplyvnenej časti hry, bez okna.
 */
import { useEffect, useRef, useState } from "react";
import { SlotGame } from "../SlotGame";
import { ManagerFlash, normalizeRole, type FlashRole } from "./ManagerFlash";
import { MANAGER_FLASH_EVENT } from "@/lib/slot/manager-live";
import { CustomManagerHost } from "./CustomManagerLive";
import "../managers-flash.css";
import "../managers.css";

interface FlashState {
  key: number;
  role: FlashRole;
  character: string;
  versus: boolean;
}

export function ManagersLiveHost() {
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
      setFlash({ key: seq.current, role: normalizeRole(d.role ?? "peniaze"), character: d.character, versus: versusTimingActive() });
    };
    window.addEventListener(MANAGER_FLASH_EVENT, onFlash);
    return () => {
      mq.removeEventListener?.("change", upd);
      window.removeEventListener(MANAGER_FLASH_EVENT, onFlash);
    };
  }, []);

  return (
    <div className="mgr-preview-host">
      <SlotGame />
      <CustomManagerHost />
      {flash ? <ManagerFlash key={flash.key} role={flash.role} character={flash.character} reduced={reduced} versus={flash.versus} onDone={() => setFlash(null)} /> : null}
    </div>
  );
}

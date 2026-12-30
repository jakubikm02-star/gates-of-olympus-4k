import { useEffect, useState } from "react";

export const UPDATE_NOTICE_KEY = "parkizmus.update-notice.seen";
export const UPDATE_NOTICE_VERSION = "2026-12-30-power-versus-v1";

function isSeen(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(UPDATE_NOTICE_KEY) === UPDATE_NOTICE_VERSION;
  } catch {
    return true;
  }
}

function markSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(UPDATE_NOTICE_KEY, UPDATE_NOTICE_VERSION);
  } catch {
    /* ignore */
  }
}

export function UpdateNoticeModal({ suppressed }: { suppressed?: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isSeen()) setOpen(true);
  }, []);

  useEffect(() => {
    if (!open || suppressed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        markSeen();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, suppressed]);

  if (!open || suppressed) return null;

  const close = () => {
    markSeen();
    setOpen(false);
  };

  return (
    <div className="modal-back un-back" onClick={close} role="presentation">
      <div
        className="modal-card un-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="un-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head un-head">
          <div>
            <p className="un-kicker">VEĽKÁ AKTUALIZÁCIA · ZDRAVIE HRY</p>
            <h2 id="un-title">Jedna sila a nový Versus</h2>
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Zavrieť">
            ×
          </button>
        </header>

        <div className="un-body">
          <p className="un-lead">
            Dali sme hre poriadnu generálku, aby mal každý tier, každá karta aj každý súboj jasný zmysel do budúcna:
          </p>

          <ul className="un-list">
            <li>
              <strong>Jedna sila karty:</strong> číslo na karte teraz rozhoduje o všetkom — o tvojom tieri aj o damage vo Versus. Žiadne dve rozdielne tabuľky.
            </li>
            <li>
              <strong>Nové prahy tierov:</strong> stupnica je zrovnaná podľa 9 kariet tieru na PRO Lv 10, aby progres dával zmysel od KREDITU až po 4-FTTB.
            </li>
            <li>
              <strong>Nový Versus damage:</strong> silnejšie vylepšenia a tvoje najlepšie symboly je v súboji konečne cítiť. Pribudli pasívy manažérov, 8 % kritický zásah (×1,5), posledný dych (+15 % damage pod 25 % HP) a strop pomeru sily 2,5×.
            </li>
            <li>
              <strong>Výplaty sa nemenia:</strong> na valcoch ani na výhrach sme neškrtli ani cent.
            </li>
          </ul>

          <div className="un-apology">
            <strong>Ospravedlnenie za prípadný pokles tieru</strong>
            <p>
              Ak si po tejto zmene spadol o tier nižšie, úprimne sa ospravedlňujeme — vieme, že to vie zabolieť ako pokuta za stieračom. Ide o jednorazové narovnanie škály pre zdravie hry. Všetky tvoje karty, levely, PRO stupne, kontraband aj kredit ostávajú na svojom mieste.
            </p>
          </div>
        </div>

        <button type="button" className="un-cta" onClick={close}>
          ROZUMIEM, POĎME NA TO
        </button>
      </div>
    </div>
  );
}

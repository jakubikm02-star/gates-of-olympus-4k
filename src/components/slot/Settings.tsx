import { setZboxHelpOff, zboxHelpOff } from "@/lib/slot/zbox-help";
import { AddToHome } from "./AddToHome";
import { GfxQualitySetting } from "./GfxQualitySetting";
import { DesktopDownload } from "./DesktopApp";
import { OrientationLockSetting } from "./OrientationLock";
import { kolesoChoose, kolesoHelpOff, setKolesoChoose, setKolesoHelpOff } from "@/lib/slot/koleso-help";
import "./volume.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useBackStep } from "@/lib/slot/back-step";
import { hudState, makeTapCounter, setHudEnabled } from "@/lib/slot/debug-hud";
import { BUILD_ID } from "@/lib/slot/release";
import { updateHistory, updateLabel } from "@/lib/slot/changelog";
import { SavePortPanel } from "./SavePort";
import { PrimaryLink } from "./SaveMove";

/** Build label; five quick taps toggle the hidden debug HUD. */
function BuildTag() {
  const tap = useRef(makeTapCounter());
  return (
    <p
      className="build-tag"
      onClick={() => {
        if (tap.current()) setHudEnabled(!hudState().enabled);
      }}
    >
      <PrimaryLink /> · verzia {BUILD_ID.slice(0, 10)}
    </p>
  );
}
import {
  clearStats,
  isStatsBackupEnabled,
  setStatsBackupEnabled,
} from "@/lib/slot/stats";
import { statsDrop } from "@/lib/slot/stats-api";

function changeCount(n: number): string {
  if (n === 1) return "1 zmena";
  if (n >= 2 && n <= 4) return `${n} zmeny`;
  return `${n} zmien`;
}

function ChangeLog() {
  const groups = updateHistory();
  const [openKey, setOpenKey] = useState<string | null>(groups[0]?.key ?? null);
  const [details, setDetails] = useState<Record<string, boolean>>({});
  if (!groups.length) return <p className="sound-note">Zatiaľ žiadna zmena.</p>;
  return (
    <div className="change-log">
      <p className="sound-note change-log-lead">
        Aktualizácie najviac raz za 8 hodín, každá ako krátky zoznam zmien. Celá história je nižšie.
      </p>
      {groups.map((group, gi) => {
        const open = openKey === group.key;
        const count = group.items.reduce((sum, item) => sum + item.lines.length, 0);
        const panelId = `change-upd-${gi}`;
        return (
          <section key={group.key} className={`change-upd${open ? " is-open" : ""}${gi === 0 ? " is-latest" : ""}`}>
            <h3 className="change-upd-head">
              <button
                type="button"
                className="change-upd-toggle"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpenKey(open ? null : group.key)}
              >
                <span className="change-upd-title">
                  {gi === 0 ? <span className="change-upd-badge">Najnovšia</span> : null}
                  <span className="change-upd-when">{updateLabel(group)}</span>
                </span>
                <span className="change-upd-meta">
                  <span className="change-upd-count">{changeCount(count)}</span>
                  <span className="change-upd-chev" aria-hidden="true" />
                </span>
              </button>
            </h3>
            {open ? (
              <ul id={panelId} className="change-upd-list">
                {group.items.map((item, ii) => {
                  const id = `${group.key}#${ii}`;
                  const shown = !!details[id];
                  const same = item.lines.length === 1 && item.lines[0] === item.text;
                  return (
                    <li key={id} className="change-item">
                      {item.lines.map((line) => (
                        <p key={line} className="change-line">
                          {line}
                        </p>
                      ))}
                      {same ? null : (
                        <button
                          type="button"
                          className="change-more"
                          aria-expanded={shown}
                          onClick={() => setDetails((d) => ({ ...d, [id]: !d[id] }))}
                        >
                          {shown ? "Skryť podrobnosti" : "Podrobnosti"}
                        </button>
                      )}
                      {shown ? <p className="change-detail">{item.text}</p> : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

export function Settings({
  open,
  onClose,
  playerId = "",
  portBusy = false,
}: {
  open: boolean;
  onClose: () => void;
  playerId?: string;
  portBusy?: boolean;
}) {
  const [backup, setBackup] = useState(() => isStatsBackupEnabled());
  const [zboxHelp, setZboxHelp] = useState(() => !zboxHelpOff());
  const [kolesoHelp, setKolesoHelp] = useState(() => !kolesoHelpOff());
  const [kolesoEnv, setKolesoEnv] = useState(() => kolesoChoose());
  const [tab, setTab] = useState<"hra" | "ulozenie" | "zmeny">("hra");
  useBackStep(open, onClose);
  useBackStep(open && tab !== "hra", () => setTab("hra"));
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  useEffect(() => {
    if (!open) return;
    setZboxHelp(!zboxHelpOff());
    setKolesoHelp(!kolesoHelpOff());
    setKolesoEnv(kolesoChoose());
  }, [open]);
  useEffect(() => {
    if (open) return;
    setTab("hra");
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div className="modal-card" role="dialog" aria-labelledby="set-title" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2 id="set-title">Nastavenia</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Zavrieť">
            ×
          </button>
        </header>
        <div className="set-tabs" role="tablist" aria-label="Nastavenia">
          <button type="button" role="tab" aria-selected={tab === "hra"} className={tab === "hra" ? "on" : ""} onClick={() => setTab("hra")}>
            Hra
          </button>
          <button type="button" role="tab" aria-selected={tab === "ulozenie"} className={tab === "ulozenie" ? "on" : ""} onClick={() => setTab("ulozenie")}>
            Uloženie
          </button>
          <button type="button" role="tab" aria-selected={tab === "zmeny"} className={tab === "zmeny" ? "on" : ""} onClick={() => setTab("zmeny")}>
            Zmeny
          </button>
        </div>
        {tab === "zmeny" ? (
          <ChangeLog />
        ) : tab === "ulozenie" ? (
          <SavePortPanel busy={portBusy} playerId={playerId} />
        ) : (
          <>
        <div className="settings-privacy">
          <DesktopDownload />
          <AddToHome place="menu" />
          <OrientationLockSetting />
          <GfxQualitySetting />
          <p className="sound-note">
            Osobné štatistiky sú doživotné (prežijú EXEKÚCIU) a predvolene len na tomto zariadení.
            Cloudová záloha je vypnutá, kým ju nezapneš. Ukladajú sa herné udalosti a časy — nie IP, poloha ani nick.
          </p>
          <label className="st-toggle" style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0" }}>
            <input
              type="checkbox"
              checked={backup}
              onChange={() => {
                const next = !backup;
                setBackup(next);
                setStatsBackupEnabled(next);
                if (!next && playerId) void statsDrop(playerId).catch(() => {});
              }}
            />
            <span>Zálohovať štatistiky (cloud)</span>
          </label>
          <label className="st-toggle" style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0" }}>
            <input
              type="checkbox"
              checked={zboxHelp}
              onChange={() => {
                const next = !zboxHelp;
                setZboxHelp(next);
                setZboxHelpOff(!next);
              }}
            />
            <span>Vysvetlenie Ž-BOXu (pravidlá na začiatku a tipy v prvých kolách)</span>
          </label>
          <label className="st-toggle" style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0" }}>
            <input
              type="checkbox"
              checked={kolesoHelp}
              onChange={() => {
                const next = !kolesoHelp;
                setKolesoHelp(next);
                setKolesoHelpOff(!next);
              }}
            />
            <span>Vysvetlenie KOLESA NEŠŤASTIA (pravidlá na začiatku a tipy v prvých točeniach)</span>
          </label>
          <label className="st-toggle" style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0" }}>
            <input
              type="checkbox"
              checked={kolesoEnv}
              onChange={() => {
                const next = !kolesoEnv;
                setKolesoEnv(next);
                setKolesoChoose(next);
              }}
            />
            <span>KOLESO: písmeno si vyberám sám z 3 ponúknutých (vypnuté = vždy vyberá Jožo Pročkár; pri autohre a po odpočte tiež Jožo)</span>
          </label>
          <button
            type="button"
            className="sound-reset"
            onClick={() => {
              if (!confirm("Vymazať lokálne štatistiky?")) return;
              clearStats();
            }}
          >
            Vymazať lokálne štatistiky
          </button>
        </div>
          </>
        )}
        <BuildTag />
      </div>
    </div>
  );
}

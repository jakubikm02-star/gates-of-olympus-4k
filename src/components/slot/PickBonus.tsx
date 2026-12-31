import { useState } from "react";
import { ChevronLeft, MapPin, Search, Ticket, User, Info } from "lucide-react";
import type { PickTile } from "@/lib/slot/pick-bonus";
import { KontraIcons } from "./KontraIcons";
import { KontrolaPovScene } from "./KontrolaPovScene";
import { CustomPickExtra, CustomPickNotice, useCustomPick } from "./managers/CustomManagerLive";
import type { KontraDropSummary } from "@/lib/slot/deck";

const PIN_POS: { x: number; y: number }[] = [
  { x: 20, y: 24 },
  { x: 50, y: 20 },
  { x: 80, y: 26 },
  { x: 22, y: 40 },
  { x: 52, y: 42 },
  { x: 78, y: 38 },
  { x: 18, y: 56 },
  { x: 48, y: 54 },
  { x: 82, y: 52 },
  { x: 24, y: 68 },
  { x: 50, y: 66 },
  { x: 78, y: 64 },
];

function eur(n: number): string {
  return `${n.toFixed(2).replace(".", ",")}€`;
}

interface Props {
  tiles: PickTile[];
  revealed: boolean[];
  ended: boolean;
  totalX: number;
  bet: number;
  killId: number | null;
  picks: number;
  cleared?: boolean;
  peekIds?: number[];
  kontraDrop?: KontraDropSummary | null;
  bonusKontraDrop?: KontraDropSummary | null;
  pickedIds?: number[];
  packName?: string | null;
  onPick: (id: number) => void;
  onDone: () => void;
}


export function PickBonus({ tiles, revealed, ended, totalX, bet, killId, picks, cleared = false, peekIds = [], kontraDrop = null, bonusKontraDrop = null, pickedIds = [], packName = null, onPick, onDone }: Props) {
  const [tab, setTab] = useState<"map" | "tickets">("map");
  const cash = +(totalX * bet).toFixed(2);
  const left = tiles.filter((t) => !revealed[t.id]).length;
  const cmSaved = useCustomPick().length > 0;
  const tickets = tiles.filter((t) => revealed[t.id] && (t.payX > 0 || t.packReward || t.cmSaved));
  const packFound = tiles.some((t) => revealed[t.id] && t.packReward);

  const [offered, setOffered] = useState(false);

  if (ended) {
    if (!cleared) {
      return (
        <div className="pk-back pk-fine-back" role="dialog" aria-label="Pokuta">
          <div className="pk-fine has-paas has-pov">
            <KontrolaPovScene onOffered={() => setOffered(true)} />
            <div className={`pk-pov-hud ${offered ? "is-on" : ""}`}>
              <div className="pk-pov-card">
                <div className="pk-pov-card-head">
                  <span className="pk-pov-badge">PAAS · KONTROLA</span>
                  <span className="pk-pov-subhead">Zaparkovali ste nesprávne</span>
                </div>
                <div className="pk-fine-stamp" aria-live="assertive">
                  {cash > 0 ? (
                    <>
                      <em>POKUTA</em>
                      <b>{eur(cash)}</b>
                      <span>{picks} státí · odťah</span>
                    </>
                  ) : (
                    <>
                      <em>KONTROLA</em>
                      <b>tentoraz len varovanie</b>
                      <span>{picks} státí · odťah</span>
                    </>
                  )}
                  <CustomPickExtra />
                  {packFound ? (
                    <div className="pk-fine-extra is-pack">
                      <strong>ZLATÝ BALÍK</strong>
                      <small>{packName ?? "Balík tvojho tieru"}</small>
                    </div>
                  ) : null}
                  {kontraDrop?.label ? (
                    <div className="pk-fine-extra is-kontra">
                      <strong>KONTRABAND NA POKUTE</strong>
                      <KontraIcons drop={kontraDrop} size={46} showNames plusPrefix className="pk-kx" />
                      <small>{kontraDrop.label}</small>
                    </div>
                  ) : null}
                  {bonusKontraDrop?.label ? (
                    <div className="pk-fine-extra is-bonus-kontra">
                      <strong>+ EXTRA KONTRABAND Z POLÍČOK</strong>
                      <KontraIcons drop={bonusKontraDrop} size={42} showNames plusPrefix className="pk-kx" />
                      <small>{bonusKontraDrop.label}</small>
                    </div>
                  ) : null}
                </div>
              </div>
              <button type="button" className="pk-pov-go" onClick={onDone}>
                PRIJÍMAM POKUTU
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="pk-back pk-fine-back" role="dialog" aria-label="Pokuta">
        <div className="pk-fine">
          <div className="pk-fine-sheet">
            <img src="/art/paas-letak.webp" alt="Zaparkovali ste nesprávne" />
            <div className="pk-fine-stamp" aria-live="assertive">
              <em>PARKOVNÉ</em>
              <b>{eur(cash)}</b>
              <span>Zaplatil si všetko parkovné · 2×</span>
              <CustomPickExtra />
              {packFound ? (
                <div className="pk-fine-extra is-pack">
                  <strong>ZLATÝ BALÍK</strong>
                  <small>{packName ?? "Balík tvojho tieru"}</small>
                </div>
              ) : null}
              {kontraDrop?.label ? (
                <div className="pk-fine-extra is-kontra">
                  <strong>KONTRABAND NA POKUTE</strong>
                  <KontraIcons drop={kontraDrop} size={46} showNames plusPrefix className="pk-kx" />
                  <small>{kontraDrop.label}</small>
                </div>
              ) : null}
              {bonusKontraDrop?.label ? (
                <div className="pk-fine-extra is-bonus-kontra">
                  <strong>+ EXTRA KONTRABAND Z POLÍČOK</strong>
                  <KontraIcons drop={bonusKontraDrop} size={42} showNames plusPrefix className="pk-kx" />
                  <small>{bonusKontraDrop.label}</small>
                </div>
              ) : null}
            </div>
          </div>
          <button type="button" className="pk-outline pk-done pk-fine-go" onClick={onDone}>
            HOTOVO
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pk-back" role="dialog" aria-label="Parkoviská">
      <div className="pk-app">
        {tab === "tickets" ? (
          <>
            <header className="pk-nav">
              <button type="button" className="pk-backbtn" onClick={() => setTab("map")} aria-label="Späť na mapu">
                <ChevronLeft size={22} strokeWidth={1.8} />
              </button>
              <span>História lístkov</span>
            </header>
            <div className="pk-scroll pk-hist-view">
              <p className="pk-hist-lead">Zoznam lístkov z tejto kontroly</p>
              {tickets.length === 0 ? (
                <p className="pk-empty">Zatiaľ žiadny lístok. Ťukni pin na mape.</p>
              ) : (
                <ol className="pk-hist">
                  {tickets.map((t) => (
                    <li key={t.id}>
                      <em>{t.cmSaved ? t.cmSaved : t.packReward ? "BALÍK" : eur(+(t.payX * bet).toFixed(2))}</em>
                      <div>
                        <b>{t.zone}</b>
                        <span>
                          {t.note} · AA · SLOT{t.bonusKontra && pickedIds.includes(t.id) ? ` · +EXTRA ${t.bonusKontra.label}` : ""}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </>
        ) : (
          <div className="pk-map">
            <img src="/art/city-map.jpg" alt="" className="pk-map-img" />
            <div className="pk-search">
              <label className="pk-search-field">
                <Search size={16} strokeWidth={2} />
                <span>Adresa, parkovisko</span>
              </label>
              <span className="pk-dur">8 hod</span>
              <span className="pk-filter" aria-hidden="true">
                <Info size={16} />
              </span>
            </div>
            <div className="pk-pins">
            {tiles.map((tile) => {
              const pos = PIN_POS[tile.id] ?? { x: 50, y: 50 };
              const open = revealed[tile.id];
              const peek = !open && peekIds.includes(tile.id);
              const killer = tile.id === killId;
              return (
                <button
                  key={tile.id}
                  type="button"
                  className={`pk-pin ${open ? `is-open is-${tile.kind}` : ""} ${peek ? "is-peek" : ""} ${killer ? "is-kill" : ""}${tile.cmSaved ? " is-cm-saved" : ""}`}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%`, ["--i" as string]: String(tile.id) }}
                  disabled={open}
                  onClick={() => onPick(tile.id)}
                  aria-label={open || peek ? `${tile.title} ${tile.zone}` : `Parkovisko ${tile.id + 1}`}
                >
                  <i className="pk-pin-badge">{tile.cmSaved ? "+" : peek ? "R" : "$"}</i>
                  {open || peek ? (
                    tile.packReward ? (
                      <b>BALÍK</b>
                    ) : tile.payX > 0 ? (
                      <b>{eur(+(tile.payX * bet).toFixed(2))}</b>
                    ) : (
                      <b>{tile.cmSaved ?? "ODŤAH"}</b>
                    )
                  ) : (
                    <b>€</b>
                  )}
                  {open && tile.bonusKontra ? (
                    <span className={`pk-pin-kontra ${pickedIds.includes(tile.id) ? "is-won" : "is-missed"}`} title={`+EXTRA ${tile.bonusKontra.label}`}>
                      <KontraIcons drop={tile.bonusKontra} size={22} className="pk-pin-kx" />
                      <em>+EXTRA</em>
                    </span>
                  ) : null}
                </button>
              );
            })}
            </div>
            {cmSaved ? <CustomPickNotice /> : <div className="pk-near">
              <MapPin size={18} strokeWidth={2.2} />
              Blízke parkoviská: {Math.max(0, left)}
              {peekIds.length > 0 ? <span className="pk-rank-note">Rank ukazuje {peekIds.length === 1 ? "jedno státie" : "dve státia"}. Ťukni ho, kým nepríde odťah.</span> : null}
            </div>}
          </div>
        )}
        <nav className="pk-tabs" aria-label="Navigácia">
          <button type="button" className={tab === "map" ? "is-on" : ""} onClick={() => setTab("map")}>
            <MapPin size={20} strokeWidth={2} />
            Parkoviská
          </button>
          <button type="button" className={tab === "tickets" ? "is-on" : ""} onClick={() => setTab("tickets")}>
            <Ticket size={20} strokeWidth={2} />
            Parkovacie lístky
          </button>
          <span className="pk-tab-off">
            <User size={20} strokeWidth={2} />
            Profil
          </span>
        </nav>
      </div>
    </div>
  );
}

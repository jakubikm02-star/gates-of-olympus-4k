import { useSyncExternalStore } from "react";
import {
  GFX_LABEL,
  GFX_LEVEL_LABEL,
  autoLevel,
  getGfxChoice,
  setGfxChoice,
  subscribeGfx,
  type GfxChoice,
} from "@/lib/slot/gfx-quality";
import "./gfx-quality.css";

const OPTIONS: { id: GfxChoice; desc: string }[] = [
  { id: "auto", desc: "Vyberie úroveň podľa výkonu zariadenia (jadrá, pamäť, plynulosť)." },
  { id: "high", desc: "Plný vzhľad: 3 vrstvy 3D dymu, dúhová hmla, hviezdy, plná plynulosť." },
  { id: "medium", desc: "Menšie obrázky, bez strednej vrstvy dymu, polovičné rozlíšenie, 30 snímok/s." },
  { id: "low", desc: "Statické ľahké pozadie z malých obrázkov, bez animácie, najmenej CPU a pamäte." },
];

/** ULT-61: Nastavenia → Hra → Kvalita grafiky (pozadie 4KA TV bonusu). */
export function GfxQualitySetting() {
  const choice = useSyncExternalStore(subscribeGfx, getGfxChoice, () => "auto" as GfxChoice);
  const auto = autoLevel();
  return (
    <fieldset className="gfx-q" data-gfx-setting={choice}>
      <legend>Kvalita grafiky (pozadie 4KA TV bonusu)</legend>
      <div className="gfx-q-opts" role="radiogroup" aria-label="Kvalita grafiky">
        {OPTIONS.map((o) => (
          <label key={o.id} className={"gfx-q-opt" + (choice === o.id ? " on" : "")}>
            <input type="radio" name="gfx-quality" value={o.id} checked={choice === o.id} onChange={() => setGfxChoice(o.id)} />
            <span className="gfx-q-name">
              {GFX_LABEL[o.id]}
              {o.id === "auto" ? <small> (teraz: {GFX_LEVEL_LABEL[auto]})</small> : null}
            </span>
            <span className="gfx-q-desc">{o.desc}</span>
          </label>
        ))}
      </div>
      <p className="sound-note">Platí len pre pozadie bonusu 4KA TV na tomto zariadení. Pravidlá, šance ani symboly sa nemenia.</p>
    </fieldset>
  );
}

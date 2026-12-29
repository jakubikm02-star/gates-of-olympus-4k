import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Info, Lock, ScrollText, ShieldAlert, X } from "lucide-react";
import {
  DECK_PACKS,
  DECK_TIERS,
  RX_RANDOM_PRICE,
  formatPredpis,
  packDetailInfo,
  rxPackPartCount,
  rxRandomPackTable,
  type PackDef,
  type SubTier,
} from "@/lib/slot/deck";
import "./pack-detail.css";

export type PackDetailTarget = { kind: "pack"; pack: PackDef } | { kind: "rx" };

interface Props {
  target: PackDetailTarget | null;
  tierIndex: number;
  subTier?: SubTier;
  onClose: () => void;
}

function fmtPct(n: number): string {
  return n.toLocaleString("sk-SK", { minimumFractionDigits: n < 10 ? 1 : 0, maximumFractionDigits: 1 }) + " %";
}

export function PackDetailSheet({ target, tierIndex, subTier = 0, onClose }: Props) {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc zavrie len detail, nie celý Palubný displej pod ním.
      e.stopImmediatePropagation();
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [target, onClose]);
  if (!target) return null;

  return createPortal(
    <div className="pkd-backdrop" role="presentation" onClick={onClose}>
      <div
        className="pkd-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={target.kind === "rx" ? "Šance RNG výdaja na predpis" : "Detail balíčka " + target.pack.medicine}
        onClick={(e) => e.stopPropagation()}
        style={target.kind === "pack" ? ({ "--acc": target.pack.accent } as React.CSSProperties) : undefined}
      >
        <button type="button" className="pkd-close" aria-label="Zavrieť" onClick={onClose}>
          <X size={18} />
        </button>
        {target.kind === "pack" ? <PackBody pack={target.pack} tierIndex={tierIndex} /> : <RxBody tierIndex={tierIndex} subTier={subTier} />}
      </div>
    </div>,
    document.body,
  );
}

function PackBody({ pack, tierIndex }: { pack: PackDef; tierIndex: number }) {
  const info = packDetailInfo(pack);
  const t = DECK_TIERS[pack.tierIndex]!;
  const max = Math.max(...info.tiers.map((x) => x.pct), 1);
  const lockedByTier = pack.tierIndex > tierIndex;
  return (
    <>
      <header className="pkd-head">
        <div className="pkd-art">
          <img src={pack.packSrc} alt={pack.medicine} draggable={false} />
        </div>
        <div className="pkd-title">
          <span className={"pkd-cat" + (pack.rxRequired ? " is-rx" : "")}>
            {pack.rxRequired ? (
              <>
                <ShieldAlert size={11} /> Na predpis · Rx
              </>
            ) : (
              "Voľnopredajné · OTC"
            )}
          </span>
          <h3>{pack.medicine}</h3>
          <small>
            T{pack.tierIndex + 1} · {t.name} · {pack.strengthLabel}
          </small>
          <p className="pkd-price">
            {pack.rxRequired ? (
              <>
                <Lock size={12} /> Iba RNG výdaj u lekárnika za {formatPredpis(RX_RANDOM_PRICE)}
                {lockedByTier ? " · od tieru " + t.name : ""}
              </>
            ) : lockedByTier ? (
              <>
                <Lock size={12} /> Odomkne sa od tieru {t.name} · {formatPredpis(pack.price)}
              </>
            ) : (
              <>Cena z regálu: {formatPredpis(pack.price)}</>
            )}
          </p>
        </div>
      </header>

      <div className="pkd-facts">
        <div>
          <b>×{pack.parts}</b>
          <span>kontrabandu z regálu{" · ×" + rxPackPartCount(pack) + " pri RNG výdaji"}</span>
        </div>
        <div>
          <b>
            <ScrollText size={13} /> {fmtPct(info.blueprintPct)}
          </b>
          <span>šanca na 1 symbol alebo support</span>
        </div>
      </div>

      <h4 className="pkd-sub">Aké tiery symbolov môžu padnúť</h4>
      <ul className="pkd-list">
        {info.tiers.map((x) => (
          <li key={x.tierIndex} style={{ "--tc": x.color, "--w": (x.pct / max) * 100 + "%" } as React.CSSProperties}>
            <span className="pkd-tier">
              <i aria-hidden="true" />
              <b>{x.name}</b>
              <small>
                {x.tierIndex === 0 ? "base · " : ""}
                {x.cards} {x.cards === 1 ? "symbol" : x.cards < 5 ? "symboly" : "symbolov"}
              </small>
            </span>
            <span className="pkd-bar" aria-hidden="true">
              <span />
            </span>
            <span className="pkd-pct">
              <b>{fmtPct(x.pct)}</b>
              <small>{fmtPct(x.absPct)} / balík</small>
            </span>
          </li>
        ))}
      </ul>
      <p className="pkd-note">
        {info.hasBase
          ? "Obsahuje aj základné (base / KREDIT) symboly – ich duplicity slúžia na postup PRO → ULTRA."
          : "Základné (base / KREDIT) symboly v tomto balíčku nepadajú."}{" "}
        Percentá idú priamo zo živej drop tabuľky hry: prvý stĺpec je šanca na tier, keď symbol padne, druhý celková šanca na balík.
      </p>
    </>
  );
}

function RxBody({ tierIndex, subTier }: { tierIndex: number; subTier: SubTier }) {
  const table = rxRandomPackTable(tierIndex, subTier);
  const max = Math.max(...table.map((x) => x.pct), 1);
  return (
    <>
      <header className="pkd-head is-rx">
        <div className="pkd-title">
          <span className="pkd-cat is-rx">
            <Info size={11} /> RNG výdaj u lekárnika
          </span>
          <h3>Predložiť {formatPredpis(RX_RANDOM_PRICE)}</h3>
          <small>Lekárnik vytiahne náhodný balíček {tierIndex > 0 ? "Tier 1–" + (tierIndex + 1) : "Tier 1"} podľa tvojho tieru automatu.</small>
        </div>
      </header>
      <h4 className="pkd-sub">Aký balíček môže padnúť</h4>
      <ul className="pkd-list">
        {table.map((x) => {
          const t = DECK_TIERS[x.pack.tierIndex]!;
          return (
            <li key={x.pack.id} style={{ "--tc": x.pack.accent, "--w": (x.pct / max) * 100 + "%" } as React.CSSProperties}>
              <span className="pkd-tier">
                <img src={x.pack.packSrc} alt="" draggable={false} />
                <b>{x.pack.medicine}</b>
                <small>
                  T{x.pack.tierIndex + 1} · {t.name}
                  {x.pack.rxRequired ? " · Rx" : ""}
                </small>
              </span>
              <span className="pkd-bar" aria-hidden="true">
                <span />
              </span>
              <span className="pkd-pct">
                <b>{fmtPct(x.pct)}</b>
              </span>
            </li>
          );
        })}
        {DECK_PACKS.slice(table.length).map((p) => (
          <li key={p.id} className="is-locked" style={{ "--tc": p.accent, "--w": "0%" } as React.CSSProperties}>
            <span className="pkd-tier">
              <img src={p.packSrc} alt="" draggable={false} />
              <b>{p.medicine}</b>
              <small>T{p.tierIndex + 1} · {DECK_TIERS[p.tierIndex]!.name}{p.rxRequired ? " · Rx" : ""}</small>
            </span>
            <span className="pkd-bar" aria-hidden="true"><span /></span>
            <span className="pkd-pct"><b><Lock size={12} /></b><small>od {DECK_TIERS[p.tierIndex]!.name}</small></span>
          </li>
        ))}
      </ul>
      <p className="pkd-note">Vyšší tier automatu odomkne ďalšie balíčky vo výdaji. Detail tierov symbolov nájdeš po ťuknutí na balíček v regáli.</p>
    </>
  );
}

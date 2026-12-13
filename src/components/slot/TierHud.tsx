import type { CSSProperties } from "react";
import { DECK_TIERS, TOKEN, symbolDef, type BankruptcyResult, type DeckTierInfo, type PartBag } from "@/lib/slot/deck";
import { formatMoney } from "@/lib/slot/format";
import { PartChips } from "./DeckParts";
import "./tier-hud.css";

const num = (n: number) => Math.round(n).toLocaleString("sk-SK");

/** Tier bar v hlavičke: náhrada RP baru. Sila 9-slotovej zostavy, tier, progres do ďalšieho tieru; ťuk otvorí Zostavu / Tiery. */
export function TierBar({ info, onOpen }: { info: DeckTierInfo; onOpen: () => void }) {
  const t = info.tier;
  const label = "Tier " + t.name + ", sila zostavy " + num(info.power) + (info.next ? ", do " + info.next.name + " " + num(info.next.minPower - info.power) : ", maximum");
  return (
    <button
      type="button"
      className={"tier-bar tb-" + t.id}
      onClick={onOpen}
      aria-label={label}
      title={label}
      style={{ "--tb": t.color, "--tb-ink": t.ink, "--tb-fill": info.fill + "%" } as CSSProperties}
    >
      <span className="tb-pips" aria-hidden="true">
        {DECK_TIERS.map((d) => (
          <i key={d.id} className={d.index < t.index ? "is-done" : d.index === t.index ? "is-now" : ""} />
        ))}
      </span>
      <span className="tb-row">
        <b className="tb-name">{t.name}</b>
        <span className="tb-pow">
          <strong>{num(info.power)}</strong>
          <small>{info.nextAt !== null ? "/" + num(info.nextAt) : "MAX"}</small>
        </span>
      </span>
      <span className="tb-track" aria-hidden="true">
        <i />
      </span>
    </button>
  );
}

/** Nerušivá pilulka dropu: dieliky a Jebalgin 400 výhradne ako obrázkové symboly ×N. */
export function DeckDropPill({ drop, onClose }: { drop: { id: number; parts: PartBag; tokens: number } | null; onClose: () => void }) {
  if (!drop) return null;
  return (
    <button type="button" key={drop.id} className="deck-drop" onClick={onClose} aria-label="Drop do Zostavy" aria-live="polite">
      <span className="dd-plus" aria-hidden="true">
        +
      </span>
      <PartChips bag={drop.parts} size="sm" />
      {drop.tokens > 0 ? <TokenIcon n={drop.tokens} /> : null}
    </button>
  );
}

export function TokenIcon({ n, size = "sm" }: { n: number; size?: "sm" | "md" }) {
  const label = TOKEN.name + " ×" + n;
  return (
    <span className={"cpd-pi is-" + size + " is-token"} role="img" aria-label={label} title={label} style={{ "--rar": "#ff4d6d" } as CSSProperties}>
      <img src={TOKEN.src} alt="" draggable={false} />
      <b className="cpd-pi-n" aria-hidden="true">
        ×{n}
      </b>
    </span>
  );
}

/** EXEKÚCIA: aký trest padol, čo zabavili (ikony ×N, karty Lv X → Lv Y), Punish Points, tier po exekúcii a kredit. */
export function ExekuciaCard({ ex, onClose }: { ex: BankruptcyResult; onClose: () => void }) {
  const hasParts = Object.values(ex.parts).some((n) => n > 0);
  return (
    <button type="button" className="exekucia ex-v2" onClick={onClose} aria-label="Zavrieť exekúciu">
      <span className="exekucia-card ex2-card" style={{ "--tb": ex.postTier.color } as CSSProperties}>
        <p>EXEKÚCIA</p>
        <b className="ex2-title">{ex.title}</b>
        <span className="ex2-loot">
          {hasParts ? <PartChips bag={ex.parts} size="md" /> : null}
          {ex.tokens > 0 ? <TokenIcon n={ex.tokens} size="md" /> : null}
          {ex.cards.length
            ? ex.cards.map((c) => {
                const d = symbolDef(c.id);
                return (
                  <span key={c.id} className="ex2-card-loss" title={d?.name}>
                    {d ? <img src={d.src} alt={d.name} draggable={false} /> : null}
                    <em>
                      Lv {c.from} → Lv {c.to}
                    </em>
                  </span>
                );
              })
            : null}
          {ex.punishment === "empty" ? <em className="ex2-empty">Nebolo čo zobrať</em> : null}
        </span>
        <span className="ex2-stats">
          <span>
            <small>PUNISH POINTS</small>
            <strong>{ex.punishPoints.toLocaleString("sk-SK", { maximumFractionDigits: 2 })}</strong>
          </span>
          <span>
            <small>TIER</small>
            <strong className="ex2-tier">
              {ex.preTier.index !== ex.postTier.index ? ex.preTier.name + " → " : ""}
              {ex.postTier.name}
            </strong>
          </span>
        </span>
        <span className="ex2-credit">
          <small>KREDIT</small>
          <strong>{formatMoney(ex.bailoutCredit)}</strong>
          <em>
            {ex.spins} otočov × {formatMoney(ex.postTier.bet)}
          </em>
        </span>
      </span>
    </button>
  );
}

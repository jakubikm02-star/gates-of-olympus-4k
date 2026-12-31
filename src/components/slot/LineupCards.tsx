import type { CSSProperties } from "react";
import { Swords } from "lucide-react";
import {
  DECK_TIERS,
  MAX_LEVEL,
  PRO_RANK_NAMES,
  PRO_RANK_SHORT,
  SLOTS,
  TOKEN,
  formatPayCompact,
  formatPayRange,
  formatPredpis,
  levelOf,
  proRankOf,
  proWinsRequired,
  slotAttention,
  symbolArt,
  symbolDef,
  symbolDisplayPower,
  symbolTierPayouts,
  winsOf,
  type DeckState,
  type SlotNo,
} from "@/lib/slot/deck";
import { formatMoney } from "@/lib/slot/format";
import { surplusPlan, type SurplusPlan } from "@/lib/slot/surplus-copies";
import { SurplusBadge, SurplusToolbar } from "./SurplusCopies";
import { PackCardFrame } from "./PackCardFrame";
import "./lineup-cards.css";

export function LineupCards({ deck, credits, mute, bet, pulse, onOpen, onPacks, onDismantleSurplus }: {
  deck: DeckState;
  credits: number;
  mute: boolean;
  bet: number;
  pulse: string | null;
  onOpen: (s: SlotNo) => void;
  onPacks: () => void;
  onDismantleSurplus: (plan: SurplusPlan) => void;
}) {
  return (
    <div className="cpd-grid zc-grid">
      <SurplusToolbar plan={surplusPlan(deck)} onDismantle={() => onDismantleSurplus(surplusPlan(deck))} />
      {SLOTS.map((s, i) => {
        const def = symbolDef(deck.equipped[i]!)!;
        const lvl = levelOf(deck, def.id) || 1;
        const pr = proRankOf(deck, def.id);
        const t = DECK_TIERS[Math.min(DECK_TIERS.length - 1, Math.max(0, def.tierIndex))]!;
        const sa = slotAttention(deck, s, credits, mute);
        const badge = sa.total;
        const badgeTone =
          sa.swap > 0 && sa.upgrade === 0 && sa.blueprint === 0
            ? " is-stronger"
            : sa.potential > 0 && sa.swap === 0 && sa.upgrade === 0 && sa.blueprint === 0
              ? " is-potential"
              : "";
        const pay = symbolTierPayouts(def, lvl, bet, pr);
        const silver = pr === 0 && !!deck.owned[def.id] && (deck.blueprints[def.id] ?? 0) > 0 && winsOf(deck, def.id) < proWinsRequired(def);
        return (
          <button
            key={s}
            type="button"
            className={"cpd-tile zc-card" + (pulse === def.id ? " is-pulse" : "")}
            data-symbol={def.id}
            data-alert={badge > 0 ? "1" : "0"}
            onClick={() => onOpen(s)}
            style={{ "--i": i, "--c-acc": t.color, "--acc": t.color } as CSSProperties}
          >
            <PackCardFrame inline className="zc-face" tierIndex={def.tierIndex} pro={pr}>
              <span className="pk-solo-head zc-head">
                <span className="pk-solo-tier zc-tier">{t.name}</span>
                <span className="zc-pro" data-pro={pr} title={silver ? "Čaká na PRO, treba odohrať hry" : "PRO stupeň: " + PRO_RANK_NAMES[pr]}>
                  {pr > 0 || silver ? <img src={pr > 0 ? "/deck/pro-star-gold.png" : "/deck/pro-star-silver.png"} alt="" draggable={false} /> : null}
                  {PRO_RANK_SHORT[pr]}
                </span>
              </span>

              <span className="pk-solo-art zc-art">
                <img className="zc-symbol" src={symbolArt(def, lvl)} alt="" draggable={false} />
                <span className="zc-level">
                  <b>SLOT {s}</b>
                  <span>Lv {lvl}/{MAX_LEVEL}</span>
                </span>
                {sa.swap > 0 ? (
                  <span className="cpd-tile-hint zc-hint is-stronger" title="V slote máš symbol silnejší už teraz">▲ Silnejší</span>
                ) : sa.potential > 0 ? (
                  <span className="cpd-tile-hint zc-hint is-potential" title="Aktuálny symbol je zatiaľ silnejší, ale v slote máš symbol s vyšším potenciálom po vylepšení">⚡ Potenciál</span>
                ) : null}
              </span>

              <span className="pk-solo-foot zc-foot">
                <span className="pk-solo-name zc-name">{def.name}</span>
                <SurplusBadge deck={deck} id={def.id} className="zc-count" />
                <span className="zc-stats" title={"Sila " + symbolDisplayPower(def, lvl, pr) + " · " + PRO_RANK_NAMES[pr] + " · výplata pri stávke " + formatMoney(bet) + " €: " + formatPayRange(pay)}>
                  <span className="zc-stat">
                    <span className="zc-label"><Swords aria-hidden="true" /> Sila</span>
                    <b className="zc-power">{symbolDisplayPower(def, lvl, pr)}</b>
                  </span>
                  <span className="zc-stat">
                    <span className="zc-label">Výplata</span>
                    <b className="zc-pay">až {formatPayCompact(pay.max)} €</b>
                  </span>
                </span>
              </span>
            </PackCardFrame>
            {badge > 0 ? <span className={"cpd-badge zc-alert" + badgeTone} aria-label={"Upozornenia: " + badge}>{badge}</span> : null}
          </button>
        );
      })}

      <button type="button" className="cpd-tile zc-card is-shop" data-alert={deck.tokens > 0 ? "1" : "0"} onClick={onPacks} style={{ "--i": 9, "--c-acc": "#f472b6", "--acc": "#f472b6" } as CSSProperties}>
        <PackCardFrame inline className="zc-face" shop>
          <span className="pk-solo-head zc-head">
            <span className="pk-solo-tier zc-tier">OBCHOD</span>
            <span className="zc-shop-tag">BALÍČKY</span>
          </span>
          <span className="pk-solo-art zc-art">
            <img className="zc-symbol" src={TOKEN.src} alt="" draggable={false} />
          </span>
          <span className="pk-solo-foot zc-foot">
            <span className="pk-solo-name zc-name">DR. MAX BET</span>
            <span className="zc-shop-tokens">
              <b>{formatPredpis(deck.tokens)}</b>
            </span>
            <span className="zc-shop-cta">Otvoriť obchod →</span>
          </span>
        </PackCardFrame>
        {deck.tokens > 0 ? <span className="cpd-badge zc-alert is-token">{deck.tokens}</span> : null}
      </button>
    </div>
  );
}

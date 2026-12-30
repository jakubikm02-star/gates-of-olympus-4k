import { useEffect, useState } from "react";
import { SLOT_PAY_IDS, symbolArt, symbolDef } from "@/lib/slot/deck";
import { PAY_SYMBOLS, type PayId } from "@/lib/slot/symbols";
import { formatHp, hitCallout, type SlotMeters } from "@/lib/slot/duel-hp";
import { formatMult, formatMultBonus, slotMultiplier } from "@/lib/slot/versus-combat";
import { hpQueuedCount, type Duel } from "@/lib/slot/duel";
import type { HpHitCue } from "@/hooks/use-slot-game";
import { VERSUS_T } from "@/lib/slot/versus-timing";

function slotIconSrc(slotIndex: number, deckEquipped?: readonly string[]): { src: string; name: string; payId: PayId } {
  const payId = SLOT_PAY_IDS[slotIndex]!;
  const base = PAY_SYMBOLS.find((p) => p.id === payId);
  const eqId = deckEquipped?.[slotIndex];
  const def = eqId ? symbolDef(eqId) : undefined;
  if (def && def.tierIndex > 0) {
    return { src: symbolArt(def, 1), name: def.name, payId };
  }
  return { src: base?.src ?? PAY_SYMBOLS[0]!.src, name: def?.name ?? base?.name ?? payId, payId };
}

/** Single machine HP bar with Mortal Kombat style delayed damage ghost trail. */
function HpBarTrack({
  name,
  hp,
  maxHp,
  seatIndex,
  active,
  you,
  out,
  damaged,
  compact,
}: {
  name: string;
  hp: number;
  maxHp: number;
  seatIndex: number;
  active: boolean;
  you?: boolean;
  out?: boolean;
  damaged?: boolean;
  compact?: boolean;
}) {
  const pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
  const [ghostPct, setGhostPct] = useState(pct);

  useEffect(() => {
    if (pct >= ghostPct) {
      setGhostPct(pct);
      return;
    }
    const t = window.setTimeout(() => setGhostPct(pct), VERSUS_T.hpGhostDelay);
    return () => window.clearTimeout(t);
  }, [pct, ghostPct]);

  const low = pct > 0 && pct <= 25;
  const ko = hp <= 0 || out;
  const seatCls = [
    "duel-hp-seat",
    "is-p" + (seatIndex + 1),
    active ? "is-active" : "",
    low ? "is-low" : "",
    ko ? "is-ko" : "",
    damaged ? "is-hit" : "",
    compact ? "is-compact" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={seatCls}>
      <div className="duel-hp-meta">
        <span className="duel-hp-name">
          {name}
          {you ? <em className="duel-hp-you">TY</em> : null}
          {low && !ko ? <em className="duel-hp-lb-tag">POSLEDNÝ DYCH +15 %</em> : null}
          {ko ? <em className="duel-hp-ko-tag">K.O.</em> : null}
        </span>
        <span className="duel-hp-val">
          <strong>{formatHp(hp)}</strong>
          <small>/{formatHp(maxHp)}</small>
        </span>
      </div>
      <div
        className="duel-hp-track"
        role="progressbar"
        aria-label={"HP " + name}
        aria-valuenow={Math.round(hp)}
        aria-valuemin={0}
        aria-valuemax={Math.round(maxHp)}
      >
        <div className="duel-hp-ghost" style={{ width: ghostPct + "%" }} />
        <div className="duel-hp-fill" style={{ width: pct + "%" }} />
        <span className="duel-hp-shine" aria-hidden="true" />
      </div>
    </div>
  );
}

/** 9 slot damage meters (mapped 1:1 via SLOT_PAY_IDS). */
export function DuelMetersGrid({
  meters,
  added,
  hit,
  deckEquipped,
  variant = "card",
  ownerName,
}: {
  meters: readonly number[];
  added?: SlotMeters | null;
  hit?: HpHitCue | null;
  deckEquipped?: readonly string[];
  variant?: "card" | "strip";
  ownerName?: string;
}) {
  const firedSlots = new Set((hit?.hits ?? []).map((h) => h.slotIndex));
  return (
    <div className={"duel-meters is-" + variant} aria-label="Metre 9 slotov pre damage">
      {variant === "card" ? (
        <div className="duel-meters-head">
          <span className="duel-meters-title">METRE DAMAGE · 9 SLOTOV</span>
          {ownerName ? <span className="duel-meters-owner">{ownerName}</span> : null}
        </div>
      ) : null}
      <div className="duel-meters-grid">
        {SLOT_PAY_IDS.map((_, i) => {
          const val = meters[i] ?? 0;
          const inc = added?.[i] ?? 0;
          const fired = firedSlots.has(i);
          const icon = slotIconSrc(i, deckEquipped);
          const cls = [
            "duel-meter-cell",
            val === 0 ? "is-empty" : "is-charged",
            val >= 30 ? "is-hot" : "",
            inc > 0 ? "is-added" : "",
            fired ? "is-fired" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <div
              key={icon.payId}
              className={cls}
              title={"Slot " + (i + 1) + " (" + icon.name + "): nazbieraných " + val + " ks — pri výhre damage " + formatMult(slotMultiplier(val)) + " a kusy zhoria"}
            >
              <img src={icon.src} alt={icon.name} className="duel-meter-ico" draggable={false} />
              <span className="duel-meter-count">{formatMult(slotMultiplier(val))}</span>
              {inc > 0 ? <em className="duel-meter-plus">+{inc}</em> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** HP Arena HUD: both machine HP bars + optional 9-slot meters (desktop card) + forfeit button. */
export function DuelHpArena({
  duel,
  hit,
  added,
  deckEquipped,
  onForfeit,
  alone = false,
  canFold = true,
  ticketPaused = false,
  variant = "card",
}: {
  duel: Duel;
  hit?: HpHitCue | null;
  added?: SlotMeters | null;
  deckEquipped?: readonly string[];
  onForfeit?: () => void;
  alone?: boolean;
  canFold?: boolean;
  ticketPaused?: boolean;
  variant?: "bar" | "card" | "strip";
}) {
  const online = duel.kind === "online";
  const activeSeat = online ? duel.you : 0;
  const resolvedTurns = duel.seats.reduce((n, s) => n + (s.have || 0), 0);
  const nextSeat = duel.hpNext ?? 0;
  const queued = hpQueuedCount(duel, activeSeat);
  const turnLabel =
    duel.phase === "done"
      ? "KONIEC"
      : "ŤAH " + (resolvedTurns + 1) + " · " + (duel.seats[nextSeat]?.name ?? "");
  const queueLabel = queued > 0 ? "VO FRONTE " + queued : "";
  const activeMeters = duel.seats[activeSeat]?.meters ?? [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const compact = variant === "strip";

  const foldBtn =
    onForfeit && duel.phase === "play" ? (
      <button
        type="button"
        className="duel-fold duel-hp-fold"
        onClick={onForfeit}
        disabled={!canFold}
        title={alone ? "Súper sa odpojil." : canFold ? "Vzdať súboj" : "VZDAŤ až po dotočení"}
      >
        {alone ? "ODÍSŤ" : "VZDAŤ"}
      </button>
    ) : null;

  const arenaCls = [
    "duel-hp-arena",
    "is-" + variant,
    hit ? "has-hit is-sev-" + hit.severity : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={arenaCls} aria-live="polite">
      <div className="duel-hp-head">
        <span className="duel-hp-badge">
          <span className="duel-hp-badge-dot" aria-hidden="true" />
          HP SÚBOJ
          {ticketPaused ? <i className="duel-strip-tiket" title="Tiket pozastavený počas súboja">❚❚</i> : null}
        </span>
        {compact ? (
          <span className="duel-hp-turn">
            {duel.phase === "done"
              ? "KONIEC"
              : turnLabel + (queueLabel ? " · " + queueLabel : "")}
          </span>
        ) : null}
        {foldBtn}
      </div>
      {!compact ? (
        <div className="duel-hp-turn-line">
          {duel.phase === "done"
            ? "KONIEC SÚBOJA"
            : turnLabel + (queueLabel ? " · " + queueLabel : "")}
        </div>
      ) : null}

      <div className="duel-hp-bars">
        {duel.seats.slice(0, 2).map((s, i) => (
          <HpBarTrack
            key={i}
            seatIndex={i}
            name={s.name}
            hp={s.hp ?? 0}
            maxHp={s.maxHp ?? 1}
            active={duel.phase === "play" && i === activeSeat}
            you={online && i === duel.you}
            out={Boolean(s.out)}
            damaged={Boolean(hit && hit.target === i)}
            compact={compact}
          />
        ))}
      </div>

      {!compact ? (
        <DuelMetersGrid
          meters={activeMeters}
          added={added}
          hit={hit}
          deckEquipped={deckEquipped}
          variant="card"
          ownerName={duel.seats[activeSeat]?.name}
        />
      ) : null}
    </div>
  );
}

/** Mortal Kombat style damage hit overlay rendered over the reels stage. */
export function DuelHitOverlay({
  hit,
  duel,
  deckEquipped,
}: {
  hit: HpHitCue | null;
  duel: Duel | null;
  deckEquipped?: readonly string[];
}) {
  if (!hit || !duel || hit.damage <= 0) return null;
  const targetName = duel.seats[hit.target]?.name ?? "SÚPER";
  const callout = hit.crit ? "KRITICKÝ ZÁSAH!" : hitCallout(hit.severity);
  return (
    <div
      key={hit.key}
      className={"duel-mk-overlay is-" + hit.severity + (hit.crit ? " is-crit" : "")}
      role="status"
      aria-live="assertive"
      aria-label={callout + " -" + formatHp(hit.damage) + " HP pre " + targetName}
    >
      <div className="duel-mk-slash" aria-hidden="true" />
      <div className="duel-mk-ring" aria-hidden="true" />
      <div className="duel-mk-card">
        <span className="duel-mk-callout">{callout}</span>
        <strong className="duel-mk-dmg">-{formatHp(hit.damage)} HP</strong>
        <span className="duel-mk-target">{targetName}</span>
        {hit.lastBreath || hit.towed ? (
          <div className="duel-mk-tags">
            {hit.lastBreath ? <span className="duel-mk-tag is-lb">POSLEDNÝ DYCH +15 %</span> : null}
            {hit.towed ? <span className="duel-mk-tag is-tow">PIKER ODTIAHOL −1 ks</span> : null}
          </div>
        ) : null}
        {hit.hits.length > 0 ? (
          <div className="duel-mk-chips">
            {hit.hits.map((h) => {
              const icon = slotIconSrc(h.slotIndex, deckEquipped);
              return (
                <span key={h.slotIndex} className="duel-mk-chip">
                  <img src={icon.src} alt={icon.name} className="duel-mk-chip-ico" draggable={false} />
                  <span>
                    sila {Math.round(h.power * 1000)} · {h.meterBefore} ks → {formatMultBonus(h.mult)}
                  </span>
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

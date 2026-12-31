import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ArrowBigUp, ArrowRight, ChevronRight, ArrowRightLeft, Bell, BellOff, Check, ChevronLeft, House, LayoutGrid, Lock, Package, Users, Puzzle, ScrollText, Sparkles, Zap } from "lucide-react";
import { useBackStep } from "@/lib/slot/back-step";
import {
  DECK_PACKS,
  DROP_RULES,
  DECK_PARTS,
  DECK_SYMBOLS,
  DECK_TIERS,
  MAX_LEVEL,
  MAX_SYMBOL_TIER,
  PART_IDS,
  PAY_BANDS,
  SLOTS,
  SLOT_COUNT,
  MAX_PRO_RANK,
  PRO_RANKS,
  PRO_RANK_BG,
  PRO_RANK_NAMES,
  PRO_RANK_SHORT,
  STAGE_NAMES,
  applyDismantleDuplicate,
  applyProUpgrade,
  canProUpgrade,
  packTierDropTable,
  proRankOf,
  proWinsRequired,
  tierEmblemSrc,
  tierAccSrc,
  winsOf,
  type ProRank,
  type SubTier,
  TOKEN,
  applyUnlockBlueprint,
  applyUpgrade,
  bagEntries,
  bandOfSlot,
  canUpgradeSymbol,
  blueprintAttention,
  deckAttention,
  deckTier,
  deckDisplayPower,
  formatTierPowerK,
  tierPowerOnDisplayScale,
  duplicateParts,
  duplicateUnlockTarget,
  evolutionStageForLevel,
  levelOf,
  openPack,
  openRandomRxPack,
  packRevealItems,
  formatPredpis,
  sellPartForPredpis,
  sellMixedContrabandForPredpis,
  formatPayCompact,
  formatPayRange,
  collectionPotentialUpgradeReady,
  compareSlotSymbol,
  potentialAttentionIds,
  slotAttention,
  swapAttentionIds,
  type SymbolPowerComparison,
  swapSlotSymbol,
  symbolArt,
  symbolDef,
  symbolPayMult,
  symbolDisplayPower,
  symbolTierPayouts,
  symbolsForSlot,
  unlockCredits,
  upgradeCost,
  type DeckState,
  type PackDef,
  type PackLoot,
  type PartBag,
  type PartId,
  type RevealItem,
  type SlotNo,
  type SymbolDef,
} from "@/lib/slot/deck";
import { formatMoney } from "@/lib/slot/format";
import { PartChips, PartIcon, PartNeed } from "./DeckParts";
import { PackOpeningOverlay } from "./PackOpeningOverlay";
import { grantManagerFromPack, withManagerReveal } from "@/lib/slot/managers";
import { DismantleConfirmModal } from "./DismantleConfirmModal";
import { gfxSnapshot, startAutoFrameSample, subscribeGfx } from "@/lib/slot/gfx-quality";
import { tierPotTheme } from "@/lib/slot/tier-pots";
import type { DrMaxAction, JobCard } from "@/lib/slot/spend";
import { PharmacyShop } from "./PharmacyShop";
import { TierEmblem } from "./TierEmblem";
import "./carplay-deck.css";
import { OwnedCountBadge, OwnedCountDetail } from "./OwnedCounts";
import { symbolCounts } from "@/lib/slot/owned-counts";
import { ManagersPanel } from "./managers/ManagersPanel";
import { applyDrop } from "@/lib/slot/deck";
import type { ManagerContrabandOffer } from "@/lib/slot/managers";
import { getDeck, getMuteUpgrades, getServerDeck, getServerMuteUpgrades, setDeck, setMuteUpgrades, subscribeDeck, subscribeMuteUpgrades } from "@/lib/slot/deck-store";
import { dropVersusTokenForPredpis } from "@/lib/slot/versus-wallet";

/* ───────── Store (localStorage parkizmus.deck.v1, zdieľaný medzi SlotGame a CarPlayDeck) ───────── */

export { setDeck } from "@/lib/slot/deck-store";
export function useDeckState(): DeckState {
  return useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
}

/** Hráč si vypol červené bodky upgradu („nechcem upgrade“); odznaky odomknutí a výmen ostávajú. */
export function useMuteUpgradeDots(): boolean {
  return useSyncExternalStore(subscribeMuteUpgrades, getMuteUpgrades, getServerMuteUpgrades);
}

/* ───────── UI ───────── */

type Tab = "zostava" | "dieliky" | "blueprinty" | "balicky" | "tiery" | "manazeri";
const ROMAN = ["", "I", "II", "III"] as const;

interface Props {
  open: boolean;
  onClose: () => void;
  credits: number;
  /** Odpíše kredit v automate; false = nepodarilo sa (málo kreditu / účet sa ešte načítava). */
  spendCredit: (amount: number) => boolean;
  /** Karta, na ktorej sa displej otvorí (Tier bar v hlavičke otvára Tiery). */
  startTab?: Tab;
  userName?: string;
  /** Callback pre DR. MAX BET tikety pri predaji kontrabandu, výdaji na predpis alebo kúpe lieku. */
  onDrMaxAction?: (action: DrMaxAction) => void;
  /** Bežiaca úloha tiketu DR. MAX BET a predaj do jej objednávky. */
  task?: JobCard | null;
  onSellOrder?: (id: string) => boolean;
}

const emptyBag = (): PartBag => ({ cip: 0, gastrace: 0, paas: 0, pokuta: 0, zlaty_rj45: 0, pervitin: 0 });
const tierOf = (i: number) => DECK_TIERS[Math.min(DECK_TIERS.length - 1, Math.max(0, i))]!;
const fmtX = (n: number) => "×" + n.toFixed(2).replace(".", ",");
const num = (n: number) => Math.round(n).toLocaleString("sk-SK");

function useClock(open: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(t);
  }, [open]);
  return now.toLocaleTimeString("sk-SK", { hour: "2-digit", minute: "2-digit" });
}

interface PackFx {
  key: number;
  pack: PackDef;
  loot: PackLoot;
  items: RevealItem[];
}

export function CarPlayDeck({ open, onClose, credits, spendCredit, startTab, userName, onDrMaxAction, task, onSellOrder }: Props) {
  const gfxSnap = useSyncExternalStore(subscribeGfx, gfxSnapshot, () => "auto:high");
  const gfxLevel = (gfxSnap.split(":")[1] || "high") as "high" | "medium" | "low";
  useEffect(() => (open ? startAutoFrameSample(28) : undefined), [open]);
  const deck = useDeckState();
  const [tab, setTab] = useState<Tab>("zostava");
  const [slot, setSlot] = useState<SlotNo | null>(null);
  const [flash, setFlash] = useState<{ text: ReactNode; ok: boolean; key: number } | null>(null);
  const [packFx, setPackFx] = useState<PackFx | null>(null);
  const [dismantleAsk, setDismantleAsk] = useState<string | null>(null);
  const [pulse, setPulse] = useState<string | null>(null);
  useBackStep(open, onClose);
  useBackStep(open && slot !== null, () => setSlot(null));
  useBackStep(open && dismantleAsk !== null, () => setDismantleAsk(null));
  useBackStep(open && packFx !== null, () => setPackFx(null));
  useBackStep(open && tab === "manazeri" && slot === null, () => go("zostava"));
  const clock = useClock(open);
  const info = useMemo(() => deckTier(deck), [deck]);
  const mute = useMuteUpgradeDots();
  const attn = useMemo(() => deckAttention(deck, credits, mute), [deck, credits, mute]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (slot && !packFx && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
        e.preventDefault();
        setSlot(stepSlot(slot, e.key === "ArrowRight" ? 1 : -1));
        return;
      }
      if (e.key !== "Escape" || packFx) return;
      if (slot) setSlot(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, slot, packFx, onClose]);

  // ULT-47: 3D otváranie balíčkov – Three.js a model sa načítajú až po otvorení Zostavy (nie v úvodnom bundli)
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      try {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      } catch {
        /* nič */
      }
    /* Blender .webp balíčky sa prednačítavajú priamo v PharmacyShop */
    }, 1500);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) setPackFx(null);
    else if (startTab) {
      setTab(startTab);
      setSlot(null);
    }
  }, [open, startTab]);

  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 2600);
    return () => window.clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    if (!pulse) return;
    const t = window.setTimeout(() => setPulse(null), 1100);
    return () => window.clearTimeout(t);
  }, [pulse]);

  if (!open) return null;

  const say = (text: ReactNode, ok: boolean) => setFlash({ text, ok, key: Date.now() });

  const upgrade = (id: string) => {
    const res = applyUpgrade(deck, id, credits);
    if (!res.ok) return say(res.reason, false);
    if (res.creditCost > 0 && !spendCredit(res.creditCost)) return say("Kredit sa nepodarilo odpísať", false);
    setDeck(res.state);
    setPulse(id);
    const def = symbolDef(id)!;
    const stage = evolutionStageForLevel(res.level);
    const evolved = stage !== evolutionStageForLevel(res.level - 1);
    say(def.name + " → Lv " + res.level + (evolved ? " · " + STAGE_NAMES[stage] + "!" : ""), true);
  };
  const unlock = (id: string) => {
    const res = applyUnlockBlueprint(deck, id, credits);
    if (!res.ok) return say(res.reason, false);
    if (res.creditCost > 0 && !spendCredit(res.creditCost)) return say("Kredit sa nepodarilo odpísať", false);
    setDeck(res.state);
    const def = symbolDef(id)!;
    if (res.converted) say(<>Duplicita <ArrowRight size={13} /> <PartChips bag={res.converted} size="xs" /></>, true);
    else say(def.name + " odomknutý", true);
  };
  const equip = (s: SlotNo, id: string) => {
    const res = swapSlotSymbol(deck, s, id);
    if (!res.ok) return say(res.reason, false);
    setDeck(res.state);
    setPulse(id);
    say(symbolDef(id)!.name + " nasadený do slotu " + s, true);
  };
  const buyPack = (id: string) => {
    const res = openPack(deck, id, Math.random);
    if (!res.ok) return say(res.reason, false);
    const pack = DECK_PACKS.find((p) => p.id === id)!;
    const items = withManagerReveal(packRevealItems(res.loot, deck.owned, deck.blueprints), grantManagerFromPack(pack.tierIndex, info.subTier));
    setDeck(res.state);
    onDrMaxAction?.({ type: "buy", packId: id });
    setPackFx({ key: Date.now(), pack, loot: res.loot, items });
  };
  const buyRandomRx = (): PackDef | null => {
    const res = openRandomRxPack(deck, Math.random);
    if (!res.ok) {
      say(res.reason, false);
      return null;
    }
    const items = withManagerReveal(packRevealItems(res.loot, deck.owned, deck.blueprints), grantManagerFromPack(res.pack.tierIndex, info.subTier));
    setDeck(res.state);
    onDrMaxAction?.({ type: "rx" });
    setPackFx({ key: Date.now(), pack: res.pack, loot: res.loot, items });
    return res.pack;
  };
  const sellPart = (partId: PartId): boolean => {
    const res = sellPartForPredpis(deck, partId, 1);
    if (!res.ok) {
      say(res.reason, false);
      return false;
    }
    setDeck(res.state);
    onDrMaxAction?.({ type: "sell", sold: { ...emptyBag(), [partId]: res.sold } });
    say("Výkup: −" + res.sold + "× " + DECK_PARTS[partId].name + " → +1 Predpis", true);
    return true;
  };
  const sellMixed = (): boolean => {
    const res = sellMixedContrabandForPredpis(deck, 1);
    if (!res.ok) {
      say(res.reason, false);
      return false;
    }
    setDeck(res.state);
    onDrMaxAction?.({ type: "sell", sold: res.consumed, mixed: true });
    say("Zmiešaný výkup kontrabandu → +1 Predpis", true);
    return true;
  };
  /** Duplicitný blueprint z balíčka → dieliky (hneď, bez toastu: animáciu ukazuje otváranie). */
  const convertDup = (id: string): PartBag | null => {
    const res = applyUnlockBlueprint(deck, id, credits);
    if (!res.ok || !res.converted) return null;
    setDeck(res.state);
    return res.converted;
  };
  const proUpgrade = (id: string): ProRank | null => {
    const res = applyProUpgrade(deck, id);
    if (!res.ok) {
      say(res.reason, false);
      return null;
    }
    setDeck(res.state);
    setPulse(id);
    const def = symbolDef(id)!;
    say(def.name + " → " + PRO_RANK_NAMES[res.proRank] + "!", true);
    return res.proRank;
  };
  const dismantle = (id: string) => {
    const res = applyDismantleDuplicate(deck, id);
    if (!res.ok) return say(res.reason, false);
    setDeck(res.state);
    say(<>Rozobraté <ArrowRight size={13} /> <PartChips bag={res.converted} size="xs" /></>, true);
  };

  const go = (t: Tab) => {
    setSlot(null);
    setTab(t);
  };

  const tier = info.tier;
  const viewKey = slot ? "slot-" + slot : tab;

  return (
    <div className="cpd-overlay" data-gfx={gfxLevel} role="dialog" aria-modal="true" aria-label="Zostava, palubný displej" onClick={onClose}>
      <div className="cpd-bezel" onClick={(e) => e.stopPropagation()} style={{ "--tier": tier.color, "--tier-ink": tier.ink } as CSSProperties}>
        <div className="cpd-screen">
          {gfxLevel === "low" ? null : (
          <div className="cpd-live" aria-hidden="true">
            <i className="cpd-orb o1"><b /></i>
            <i className="cpd-orb o2"><b /></i>
            <i className="cpd-orb o3"><b /></i>
            <i className="cpd-orb o4"><b /></i>
            <i className="cpd-sheen" />
            <i className="cpd-vignette" />
          </div>
          )}

          <header className="cpd-status">
            <span className="cpd-clock">{clock}</span>
            <span className="cpd-title"><span className="cpd-title-brand">PARKIZMUS · </span>PALUBNÝ DISPLEJ</span>
            <span className="cpd-credit">
              KREDIT <b>{formatMoney(credits)}</b>
            </span>
            <button
              type="button"
              className={"cpd-mute" + (mute ? " is-muted" : "")}
              onClick={() => setMuteUpgrades(!mute)}
              aria-pressed={mute}
              aria-label={mute ? "Bodky upgradu sú stlmené, zapnúť" : "Stlmiť bodky upgradu"}
              title={mute ? "Bodky upgradu: VYP (ťuk zapne)" : "Bodky upgradu: ZAP (ťuk stlmí)"}
            >
              {mute ? <BellOff size={13} /> : <Bell size={13} />}
            </button>
          </header>

          <main className="cpd-main">
            <div className="cpd-view" key={viewKey}>
              {slot ? (
                <SlotDetail
                  deck={deck}
                  slot={slot}
                  credits={credits}
                  bet={tier.bet}
                  pulse={pulse}
                  onBack={() => setSlot(null)}
                  onStep={(d) => setSlot((cur) => (cur ? stepSlot(cur, d) : cur))}
                  onUpgrade={upgrade}
                  onEquip={equip}
                  onUnlock={unlock}
                  onProUpgrade={proUpgrade}
                  onDismantle={(id) => setDismantleAsk(id)}
                />
              ) : tab === "zostava" ? (
                <Lineup deck={deck} credits={credits} mute={mute} bet={tier.bet} pulse={pulse} onOpen={setSlot} onPacks={() => go("balicky")} />
              ) : tab === "dieliky" ? (
                <PartsView deck={deck} />
              ) : tab === "blueprinty" ? (
                <BlueprintView deck={deck} credits={credits} bet={tier.bet} onUnlock={unlock} onProUpgrade={proUpgrade} onDismantle={(id) => setDismantleAsk(id)} onOpen={setSlot} />
              ) : tab === "manazeri" ? (
                <div className="cpd-managers">
                  <ManagersPanel
                    live
                    onClose={() => go("zostava")}
                    onOffer={(offer: ManagerContrabandOffer) => {
                      const parts = offer.parts as PartBag;
                      const before = getDeck();
                      const after = applyDrop(before, { parts, tokens: offer.tokens });
                      setDeck(after);
                      dropVersusTokenForPredpis(after.tokens - before.tokens);
                    }}
                  />
                </div>
              ) : tab === "balicky" ? (
                <PharmacyShop deck={deck} tierIndex={tier.index} subTier={info.subTier} userName={userName} onBuyPack={buyPack} onBuyRandomRx={buyRandomRx} onSellPart={sellPart} onSellMixed={sellMixed} task={task} onSellOrder={(id) => {
                    const done = onSellOrder?.(id) ?? false;
                    say(done ? "Predané do objednávky tiketu" : "Tiket teraz neprijíma predaj", done);
                    return done;
                  }} />
              ) : (
                <TierView power={deckDisplayPower(deck)} tierIndex={tier.index} subTier={info.subTier} displayName={info.displayName} deck={deck} />
              )}
            </div>
            {flash ? (
              <p key={flash.key} className={"cpd-flash " + (flash.ok ? "is-ok" : "is-bad")} role="status">
                {flash.ok ? <Check size={14} /> : <Lock size={14} />} {flash.text}
              </p>
            ) : null}
          </main>

          <aside className="cpd-dock">
            <button type="button" className="cpd-tiercard" onClick={() => go("tiery")} aria-label={"Tier automatu " + tier.name}>
              <span className="cpd-tier-badge">
                <span className="cpd-dock-emwrap"><TierEmblem className="cpd-dock-emblem" tierIndex={tier.index} subTier={info.subTier} src={deckEmblem(tier.index, info.subTier).src} />{deckEmblem(tier.index, info.subTier).overlay ? <img className="acc-ov" src={tierAccSrc(info.subTier)} alt="" draggable={false} /> : null}</span>
                <span>
                  <em>TIER {tier.index + 1}</em>
                  <b>{info.displayName}</b>
                </span>
              </span>
              <span className="cpd-power">
                <span className="cpd-power-bar">
                  <i style={{ width: info.subFill + "%" }} />
                </span>
                <small>
                  <Zap size={10} /> {formatTierPowerK(deckDisplayPower(deck))}
                  {info.subNextAt ? " / " + formatTierPowerK(tierPowerOnDisplayScale(info.subNextAt, deck)) : " MAX"}
                </small>
              </span>
            </button>
            <button type="button" className="cpd-tokens" onClick={() => go("balicky")} aria-label={formatPredpis(deck.tokens)}>
              <img src={TOKEN.src} alt="" />
              <b>{deck.tokens}</b>
              <small>PREDPISY</small>
            </button>
            <nav className="cpd-tabs">
              <DockTab icon={<LayoutGrid size={20} />} label="Zostava" badge={attn.total} on={!slot && tab === "zostava"} onClick={() => go("zostava")} />
              <DockTab icon={<Puzzle size={20} />} label="Kontraband" badge={attn.upgrades} on={!slot && tab === "dieliky"} onClick={() => go("dieliky")} />
              <DockTab icon={<ScrollText size={20} />} label="Blueprinty" badge={attn.blueprints} on={!slot && tab === "blueprinty"} onClick={() => go("blueprinty")} />
              <DockTab icon={<Package size={20} />} label="DR. MAX BET" on={!slot && tab === "balicky"} onClick={() => go("balicky")} />
              <DockTab icon={<Users size={20} />} label="Manažéri" on={!slot && tab === "manazeri"} onClick={() => go("manazeri")} />
            </nav>
            <button type="button" className="cpd-home" onClick={onClose} aria-label="Späť do automatu">
              <House size={20} />
              <small>Späť do automatu</small>
            </button>
          </aside>

          {dismantleAsk ? (
            <DismantleConfirmModal
              symbolId={dismantleAsk}
              targetStage={duplicateUnlockTarget(deck.owned, dismantleAsk, 0)}
              canProNow={canProUpgrade(deck, dismantleAsk).ok}
              onCancel={() => setDismantleAsk(null)}
              onConfirm={() => {
                const targetId = dismantleAsk;
                setDismantleAsk(null);
                dismantle(targetId);
              }}
            />
          ) : null}

          {packFx ? (
            <PackOpeningOverlay key={packFx.key} pack={packFx.pack} tier={tierOf(packFx.pack.tierIndex)} items={packFx.items} onConvert={convertDup} onProUpgrade={proUpgrade} proCheck={packFx.loot.blueprint ? canProUpgrade(deck, packFx.loot.blueprint) : null} onClose={() => setPackFx(null)} canOpenAnother={!packFx.pack.rxRequired && deck.tokens >= packFx.pack.price} onOpenAnother={() => buyPack(packFx.pack.id)} />
          ) : null}
        </div>
        <i className="cpd-glare" aria-hidden="true" />
      </div>
    </div>
  );
}

function DockTab({ icon, label, on, onClick, badge = 0 }: { icon: ReactNode; label: string; on: boolean; onClick: () => void; badge?: number }) {
  return (
    <button type="button" className={"cpd-tab" + (on ? " is-on" : "")} onClick={onClick} aria-pressed={on} aria-label={badge > 0 ? label + ", pripravené: " + badge : label}>
      <span className="cpd-tab-ic">
        {icon}
        {badge > 0 ? <i className="cpd-tab-dot" aria-hidden="true">{badge > 9 ? "9+" : badge}</i> : null}
      </span>
      <small>{label}</small>
    </button>
  );
}

/**
 * Hviezda v dolnom pravom rohu symbolu v palubovke.
 * gold: symbol už je PRO (PRO, PRO PLUS, PRO MAX, ULTRA).
 * silver: BASE s duplikátom, ktorý ešte nemá 100 výhier symbolom, takže na PRO čaká a treba odohrať hry.
 * Keď je duplikát a výhry už stačia, PRO sa dá zlúčiť hneď a strieborná hviezda tam nie je.
 */
function proStarOf(deck: DeckState, id: string, proRank: ProRank): "gold" | "silver" | null {
  if (proRank > 0) return "gold";
  if (!deck.owned[id]) return null;
  if ((deck.blueprints[id] ?? 0) < 1) return null;
  const def = symbolDef(id);
  if (winsOf(deck, id) < proWinsRequired(def)) return "silver";
  return null;
}

function SymbolArt({ def, level, proRank = 0, big, deck }: { def: SymbolDef; level: number; proRank?: ProRank; big?: boolean; deck: DeckState }) {
  const t = tierOf(def.tierIndex);
  const stage = evolutionStageForLevel(level || 1);
  const star = proStarOf(deck, def.id, proRank);
  return (
    <span
      className={"cpd-art t" + (def.tierIndex + 1) + " st" + stage + " pro-" + proRank + (big ? " is-big" : "")}
      data-pro={proRank}
      data-pro-star={star ?? undefined}
      style={{ "--acc": t.color, "--pro-bg": 'url("' + PRO_RANK_BG[proRank] + '")' } as CSSProperties}
    >
      <i className="cpd-art-probg" aria-hidden="true" />
      <img src={symbolArt(def, level || 1)} alt="" draggable={false} />
      {proRank > 0 ? <em className={"cpd-art-pro is-p" + proRank}>{PRO_RANK_SHORT[proRank]}</em> : null}
      {def.tierIndex > 0 ? <em className="cpd-art-tier">{t.name}</em> : null}
      {star ? (
        <img
          className={"cpd-art-star is-" + star}
          src={star === "gold" ? "/deck/pro-star-gold.png" : "/deck/pro-star-silver.png"}
          alt=""
          draggable={false}
          aria-hidden="true"
          title={star === "gold" ? PRO_RANK_NAMES[proRank] : "Čaká na PRO, treba odohrať hry"}
        />
      ) : null}
    </span>
  );
}

function PowerCompareTags({ cmp, compact = false }: { cmp: SymbolPowerComparison; compact?: boolean }) {
  if (cmp.relation === "stronger_now") {
    return (
      <span className="cpd-cmp">
        <i className="cpd-cmp-chip is-stronger">Silnejší teraz (+{cmp.currentDelta})</i>
      </span>
    );
  }
  if (cmp.relation === "potential") {
    const proTag = cmp.potentialProRank > 0 ? " " + PRO_RANK_SHORT[cmp.potentialProRank] : "";
    const curText =
      cmp.currentDelta < 0
        ? (compact ? "Aktuálny silnejší (" : "Aktuálny zatiaľ silnejší (") + cmp.currentDelta + ")"
        : "Rovnaká sila teraz";
    const potText = cmp.canSurpassWithCurrentResources
      ? (compact ? "Vylepšením: " : "Vylepšením teraz: ") + cmp.affordablePower + " · max " + cmp.potentialPower + proTag
      : (compact ? "Potenciál: " : "Potenciál po vylepšení: ") + cmp.potentialPower + proTag + " (+" + cmp.potentialGain + ")";
    return (
      <span className="cpd-cmp">
        <i className="cpd-cmp-chip is-cur">{curText}</i>
        <i className={"cpd-cmp-chip is-potential" + (cmp.canSurpassWithCurrentResources ? " is-now" : "")}>{potText}</i>
      </span>
    );
  }
  return null;
}

function Lineup({ deck, credits, mute, bet, pulse, onOpen, onPacks }: { deck: DeckState; credits: number; mute: boolean; bet: number; pulse: string | null; onOpen: (s: SlotNo) => void; onPacks: () => void }) {
  return (
    <div className="cpd-grid">
      {SLOTS.map((s, i) => {
        const def = symbolDef(deck.equipped[i]!)!;
        const lvl = levelOf(deck, def.id) || 1;
        const pr = proRankOf(deck, def.id);
        const sa = slotAttention(deck, s, credits, mute);
        const badge = sa.total;
        const badgeTone =
          sa.swap > 0 && sa.upgrade === 0 && sa.blueprint === 0
            ? " is-stronger"
            : sa.potential > 0 && sa.swap === 0 && sa.upgrade === 0 && sa.blueprint === 0
              ? " is-potential"
              : "";
        const pay = symbolTierPayouts(def, lvl, bet, pr);
        return (
          <button key={s} type="button" className={"cpd-tile" + (pulse === def.id ? " is-pulse" : "")} onClick={() => onOpen(s)} style={{ "--i": i } as CSSProperties}>
            <span className="cpd-tile-ic">
              <span className="cpd-tile-sq" style={{ "--acc": tierOf(def.tierIndex).color } as CSSProperties}>
                <SymbolArt def={def} level={lvl} proRank={pr} deck={deck} />
                <span className="cpd-chip">
                  S{s} · Lv {lvl}
                </span>
                {badge > 0 ? <span className={"cpd-badge" + badgeTone}>{badge}</span> : null}
              </span>
            </span>
            <span className="cpd-tile-name">{def.name}</span>
            <OwnedCountBadge c={symbolCounts(deck, def.id)} className="oc-tile" />
            <span className="cpd-tile-pow" title={"Sila " + symbolDisplayPower(def, lvl, pr) + " · " + PRO_RANK_NAMES[pr] + " · výplata pri stávke " + formatMoney(bet) + " €"}>
              <b>Sila {symbolDisplayPower(def, lvl, pr)}</b>
              <em className="cpd-pay-full">{formatPayRange(pay)}</em>
              <em className="cpd-pay-top">až {formatPayCompact(pay.max)} €</em>
            </span>
            {sa.swap > 0 ? (
              <span className="cpd-tile-hint is-stronger" title="V slote máš symbol silnejší už teraz">▲ Silnejší</span>
            ) : sa.potential > 0 ? (
              <span className="cpd-tile-hint is-potential" title="Aktuálny symbol je zatiaľ silnejší, ale v slote máš symbol s vyšším potenciálom po vylepšení">⚡ Potenciál</span>
            ) : null}
          </button>
        );
      })}
      <button type="button" className="cpd-tile is-shop" onClick={onPacks} style={{ "--i": 9 } as CSSProperties}>
        <span className="cpd-tile-ic">
          <span className="cpd-tile-sq">
            <span className="cpd-art is-token">
              <img src={TOKEN.src} alt="" draggable={false} />
            </span>
            {deck.tokens > 0 ? <span className="cpd-badge is-token">{deck.tokens}</span> : null}
          </span>
        </span>
        <span className="cpd-tile-name">DR. MAX BET</span>
      </button>
    </div>
  );
}

/** Ďalší / predošlý slot dokola (1 … 9). */
function stepSlot(slot: SlotNo, d: 1 | -1): SlotNo {
  return ((((slot - 1 + d) % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT + 1) as SlotNo;
}

const SWIPE_MIN = 48;

function SlotDetail({
  deck,
  slot,
  credits,
  bet,
  pulse,
  onBack,
  onStep,
  onUpgrade,
  onEquip,
  onUnlock,
  onProUpgrade,
  onDismantle,
}: {
  deck: DeckState;
  slot: SlotNo;
  onStep: (d: 1 | -1) => void;
  credits: number;
  bet: number;
  pulse: string | null;
  onBack: () => void;
  onUpgrade: (id: string) => void;
  onEquip: (s: SlotNo, id: string) => void;
  onUnlock: (id: string) => void;
  onProUpgrade: (id: string) => ProRank | null;
  onDismantle: (id: string) => void;
}) {
  const def = symbolDef(deck.equipped[slot - 1]!)!;
  const lvl = levelOf(deck, def.id) || 1;
  const pr = proRankOf(deck, def.id);
  const wins = winsOf(deck, def.id);
  const winsNeed = proWinsRequired(def);
  const dupCount = deck.blueprints[def.id] ?? 0;
  const proCheck = canProUpgrade(deck, def.id);
  const maxed = lvl >= MAX_LEVEL;
  const cost = upgradeCost(def, lvl);
  const band = bandOfSlot(slot);
  const t = tierOf(def.tierIndex);
  const ready = canUpgradeSymbol(deck, def.id, credits);
  const pay = symbolTierPayouts(def, lvl, bet, pr);
  const payNext = maxed ? null : symbolTierPayouts(def, lvl + 1, bet, pr);
  const swapDots = new Set(swapAttentionIds(deck, slot));
  const potentialDots = new Set(potentialAttentionIds(deck, slot));
  const short = PART_IDS.some((id) => deck.parts[id] < cost.parts[id]);
  const why = maxed ? "MAX" : short ? "Chýba kontraband" : credits < cost.credits ? "Málo kreditu" : "";
  // Swipe: vodorovné potiahnutie prstom / myšou prepne na susedný symbol. Zvislý posun ostáva scrollovaniu.
  const swipe = useRef<{ id: number; x: number; y: number; lock: 0 | 1 | 2 } | null>(null);
  const swiped = useRef(false);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lock: 0 };
    swiped.current = false;
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (s.lock === 0 && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) s.lock = Math.abs(dx) > Math.abs(dy) * 1.2 ? 1 : 2;
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== e.pointerId || s.lock !== 1) return;
    const dx = e.clientX - s.x;
    if (Math.abs(dx) < SWIPE_MIN) return;
    swiped.current = true;
    onStep(dx < 0 ? 1 : -1);
  };
  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!swiped.current) return;
    swiped.current = false;
    e.preventDefault();
    e.stopPropagation();
  };
  const prev = stepSlot(slot, -1);
  const next = stepSlot(slot, 1);
  return (
    <div
      className="cpd-detail"
      style={{ "--acc": t.color } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (swipe.current = null)}
      onClickCapture={onClickCapture}
    >
      <div className="cpd-detail-head">
        <button type="button" className="cpd-back" onClick={onBack}>
          <ChevronLeft size={18} /> Zostava
        </button>
        <span className="cpd-navs" role="group" aria-label="Prechádzanie symbolov">
          <button type="button" className="cpd-nav cpd-nav-prev" onClick={() => onStep(-1)} aria-label={`Predošlý symbol, slot ${prev}`} title="Predošlý symbol (šípka ← alebo potiahnutie)">
            <ChevronLeft size={22} />
          </button>
          <span className="cpd-nav-pos" aria-live="polite">{slot} / {SLOT_COUNT}</span>
          <button type="button" className="cpd-nav cpd-nav-next" onClick={() => onStep(1)} aria-label={`Ďalší symbol, slot ${next}`} title="Ďalší symbol (šípka → alebo potiahnutie)">
            <ChevronRight size={22} />
          </button>
        </span>
        <span className="cpd-slotchip">
          SLOT {slot}
          <span className="cpd-bandparts" role="img" aria-label={"Kontraband pásma: " + band.parts.map((id) => DECK_PARTS[id].name).join(", ")} title={band.name + ": " + band.parts.map((id) => DECK_PARTS[id].name).join(", ")}>
            {band.parts.map((id, i) => (
              <PartIcon key={id} id={id} size="xs" index={i} />
            ))}
          </span>
        </span>
      </div>
      <h2 className="cpd-detail-name">{def.name}</h2>
      <div className="cpd-detail-body">
        <div className={"cpd-hero is-pro-" + pr + (pulse === def.id ? " is-pulse" : "")}>
          <SymbolArt def={def} level={lvl} proRank={pr} deck={deck} big />
          <div className="cpd-stages cpd-proranks" aria-label={"PRO stupeň: " + PRO_RANK_NAMES[pr]}>
            {PRO_RANKS.map((r) => (
              <i key={r} className={r <= pr ? "on is-r" + r : ""}>
                {PRO_RANK_SHORT[r]}
              </i>
            ))}
          </div>
          <p className="cpd-quip">„{def.quip}“</p>
        </div>
        <div className="cpd-info">
          <OwnedCountDetail c={symbolCounts(deck, def.id)} label="TVOJE KUSY" />
          <dl className="cpd-stats">
            <div>
              <dt>Tier</dt>
              <dd style={{ color: t.color }}>{t.name}</dd>
            </div>
            <div>
              <dt>Level</dt>
              <dd>
                {lvl} <small>/ {MAX_LEVEL}</small>
              </dd>
            </div>
            <div>
              <dt>PRO stupeň</dt>
              <dd className={"cpd-pro-val is-p" + pr}>
                {PRO_RANK_NAMES[pr]}
                {pr === 0 ? <small className="cpd-sub">{dupCount < 1 ? "Vyžaduje duplikát pre postup" : Math.min(wins, winsNeed) + " / " + winsNeed + " výhier"}</small> : pr < MAX_PRO_RANK ? <small className="cpd-up"> → {PRO_RANK_NAMES[(pr + 1) as ProRank]}</small> : <small className="cpd-sub">MAX FORTIFY</small>}
              </dd>
            </div>
            <div>
              <dt>Sila</dt>
              <dd>
                {symbolDisplayPower(def, lvl, pr)}
                {maxed ? null : <small className="cpd-up"> → {symbolDisplayPower(def, lvl + 1, pr)}</small>}
                <small className="cpd-sub">{formatPayRange(pay)}</small>
              </dd>
            </div>
            <div className="is-wide cpd-payrow">
              <dt>
                Výplata pri stávke {formatMoney(bet)} € <small>· {fmtX(symbolPayMult(def, lvl, pr))}{maxed ? "" : " → " + fmtX(symbolPayMult(def, lvl + 1, pr))}</small>
              </dt>
              <dd className="cpd-pays">
                {pay.rows.map((r, i) => (
                  <span key={r.label}>
                    <i>{r.label}</i>
                    <b>{formatPayCompact(r.eur)} €</b>
                    {payNext ? <small className="cpd-up">→ {formatPayCompact(payNext.rows[i]!.eur)} €</small> : null}
                  </span>
                ))}
              </dd>
            </div>
          </dl>

          <div className="cpd-req">
            {band.parts.map((id) => (
              <PartNeed key={id} id={id} have={deck.parts[id]} need={maxed ? 0 : cost.parts[id]} />
            ))}
          </div>

          <div className="cpd-buy">
            <span className="cpd-cost">
              <small>Cena</small>
              <b>{maxed ? "—" : formatMoney(cost.credits)}</b>
            </span>
            <button type="button" className="cpd-cta" disabled={!ready} onClick={() => onUpgrade(def.id)}>
              {maxed ? "MAX LVL" : ready ? (
                <>
                  <Sparkles size={16} /> Vylepšiť
                </>
              ) : (
                why
              )}
            </button>
          </div>
          {dupCount > 0 ? (() => {
            const dupTarget = duplicateUnlockTarget(deck.owned, def.id, 0);
            return (
            <div className="cpd-dupbox">
              <div className="cpd-dupbox-head">
                <span className="cpd-dupbox-title">
                  <span className={"cpd-stage-badge " + (dupTarget ? "is-r" + dupTarget.nextRank : "is-dupe")}>
                    {dupTarget ? dupTarget.label : "DUPLICITA"}
                  </span>
                  <b>
                    {dupTarget
                      ? "Postup na " + dupTarget.label + (dupCount > 1 ? " ×" + dupCount : "")
                      : "Duplicita ×" + dupCount}
                  </b>
                </span>
                <small>{dupTarget ? "Vyber si: zlúčiť na " + dupTarget.label + " alebo rozobrať na kontraband" : "ULTRA MAX · môžeš rozobrať na kontraband"}</small>
              </div>
              <div className="cpd-dupbox-acts">
                {pr < MAX_PRO_RANK ? (
                  <button
                    type="button"
                    className="cpd-pill is-pro"
                    disabled={!proCheck.ok}
                    title={proCheck.ok ? "Zlúčiť duplikát na " + PRO_RANK_NAMES[proCheck.nextRank!] : proCheck.reason}
                    onClick={() => onProUpgrade(def.id)}
                  >
                    <Sparkles size={12} /> {proCheck.ok ? "Zlúčiť → " + PRO_RANK_NAMES[proCheck.nextRank!] : (dupCount < 1 ? "Vyžaduje duplikát pre postup" : proCheck.currentRank === 0 && wins < winsNeed ? "Chýba " + (winsNeed - wins) + " výhier symbolom (" + wins + "/" + winsNeed + ")" : proCheck.reason ?? "PRO")}
                  </button>
                ) : null}
                <button type="button" className="cpd-pill is-gold" onClick={() => onDismantle(def.id)}>
                  <ArrowRight size={12} /> Rozobrať na kontraband
                </button>
              </div>
            </div>
            );
          })() : null}
        </div>
      </div>

      <section className="cpd-swap">
        <h3>
          <ArrowRightLeft size={14} /> Vymeniť v slote {slot} <small>slot je vždy plný</small>
        </h3>
        {swapDots.size > 0 ? (
          <p className="cpd-swap-banner is-stronger">
            V slote máš neosadený symbol, ktorý je <b>silnejší už teraz</b> — výmenou hneď zvýšiš silu.
          </p>
        ) : potentialDots.size > 0 ? (
          <p className="cpd-swap-banner is-potential">
            <b>Aktuálny symbol je zatiaľ silnejší</b>, ale máš tu symbol s vyšším potenciálom po vylepšení.
          </p>
        ) : null}
        <div className="cpd-swap-row">
          {symbolsForSlot(slot).map((d) => {
            const l = levelOf(deck, d.id);
            const on = d.id === def.id;
            const bp = deck.blueprints[d.id] ?? 0;
            const cmp = compareSlotSymbol(deck, slot, d.id, credits);
            const isStrongerDot = swapDots.has(d.id);
            const isPotentialDot = !isStrongerDot && potentialDots.has(d.id);
            const isBpDot = blueprintAttention(deck, d.id, credits);
            // ULT-138: vyšší potenciál + dostatok kontrabandu (a kreditu) na ďalší level → vlastná značka popri bodke potenciálu.
            const canUpgradePotential = !on && collectionPotentialUpgradeReady(deck, slot, d.id, credits);
            const dotClass = isStrongerDot ? " is-stronger" : isPotentialDot ? " is-potential" : "";
            const dotLabel = isStrongerDot
              ? "Silnejší už teraz"
              : isPotentialDot
                ? "Aktuálny zatiaľ silnejší, vyšší potenciál po vylepšení"
                : "Nový blueprint pripravený";
            const dpr = proRankOf(deck, d.id);
            const dpay = symbolTierPayouts(d, l || 1, bet, dpr);
            const hasCardOrBp = l > 0 || bp > 0;
            const cardTone = !on && hasCardOrBp
              ? cmp.relation === "stronger_now"
                ? " is-stronger"
                : cmp.relation === "potential"
                  ? " is-potential"
                  : ""
              : "";
            return (
              <div key={d.id} className={"cpd-swapcard" + (on ? " is-on" : "") + (l ? "" : " is-locked") + cardTone} style={{ "--acc": tierOf(d.tierIndex).color } as CSSProperties}>
                {isStrongerDot || isPotentialDot || isBpDot ? <i className={"cpd-dot" + dotClass} aria-label={dotLabel} title={dotLabel} /> : null}
                <SymbolArt def={d} level={l || 1} proRank={dpr} deck={deck} />
                <span className="cpd-swap-meta">
                  <b>{d.name}</b>
                  <small>
                    {tierOf(d.tierIndex).name} · {l ? "Lv " + l + (dpr > 0 ? " " + PRO_RANK_SHORT[dpr] : "") + " · sila " + symbolDisplayPower(d, l, dpr) : "sila od " + symbolDisplayPower(d, 1, 0)}
                  </small>
                  <small className="cpd-swap-pay">{formatPayRange(dpay)}</small>
                </span>
                {on ? (
                  <span className="cpd-pill is-on">
                    <Check size={12} /> Nasadený
                  </span>
                ) : l ? (
                  <button type="button" className="cpd-pill" onClick={() => onEquip(slot, d.id)}>
                    Nasadiť
                  </button>
                ) : bp > 0 ? (
                  <button type="button" className="cpd-pill is-gold" disabled={credits < unlockCredits(d)} onClick={() => onUnlock(d.id)}>
                    Odomknúť · {formatMoney(unlockCredits(d))}
                  </button>
                ) : (
                  <span className="cpd-pill is-dim">
                    <Lock size={11} /> Blueprint z balíčkov
                  </span>
                )}
                {on ? null : <PowerCompareTags cmp={cmp} />}
                <OwnedCountBadge c={symbolCounts(deck, d.id)} className="oc-swap" />
                {canUpgradePotential ? (
                  <span
                    className="cpd-upready"
                    role="img"
                    aria-label="Vyšší potenciál, dá sa vylepšiť: máš dostatok kontrabandu na ďalší level"
                    title="Vyšší potenciál a máš dostatok kontrabandu na ďalší level"
                  >
                    <ArrowBigUp size={11} strokeWidth={3} aria-hidden="true" /> Dá sa vylepšiť
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function PartsView({ deck }: { deck: DeckState }) {
  const total = PART_IDS.reduce((a, id) => a + DECK_PARTS[id].ticketWeight, 0);
  return (
    <div className="cpd-page">
      <h2 className="cpd-h">
        Kontraband <small>tikety dávajú všetkých 6, každý režim má svoj bonusový</small>
      </h2>
      <div className="cpd-parts">
        {PART_IDS.map((id, i) => {
          const p = DECK_PARTS[id];
          const bands = PAY_BANDS.filter((b) => b.parts.includes(id));
          const pct = Math.round((p.ticketWeight / total) * 100);
          const tip = p.name + " ×" + deck.parts[id] + " · " + p.source + ": " + p.sourceNote + " · tikety " + pct + " % · " + p.rarity;
          return (
            <div key={id} className={"cpd-partcard r" + i} style={{ "--i": i } as CSSProperties} role="img" aria-label={tip} title={tip}>
              <PartIcon id={id} n={deck.parts[id]} size="lg" />
              <span className="cpd-src">{p.source}</span>
              <span className="cpd-bandchips">
                <i className="cpd-weight">{pct} %</i>
                {bands.map((b) => (
                  <i key={b.id}>
                    S{b.slots[0]}–{b.slots[b.slots.length - 1]}
                  </i>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BlueprintView({ deck, credits, bet, onUnlock, onOpen, onProUpgrade, onDismantle }: { deck: DeckState; credits: number; bet: number; onUnlock: (id: string) => void; onOpen: (s: SlotNo) => void; onProUpgrade?: (id: string) => unknown; onDismantle?: (id: string) => void }) {
  const list = [...DECK_SYMBOLS.filter((d) => d.tierIndex > 0 || (deck.blueprints[d.id] ?? 0) > 0)].sort((a, b) => a.slot - b.slot || a.tierIndex - b.tierIndex);
  return (
    <div className="cpd-page">
      <h2 className="cpd-h">
        Blueprinty <small>vyšší tier v tom istom slote · duplicita = PRO / ULTRA alebo kontraband</small>
      </h2>
      <div className="cpd-bps">
        {list.map((d, i) => {
          const owned = levelOf(deck, d.id) > 0;
          const bp = deck.blueprints[d.id] ?? 0;
          const t = tierOf(d.tierIndex);
          const dpr = proRankOf(deck, d.id);
          const cmp = compareSlotSymbol(deck, d.slot, d.id, credits);
          const isBpDot = blueprintAttention(deck, d.id, credits);
          const isStrongerOwned = owned && cmp.relation === "stronger_now";
          const isPotentialOwned = owned && cmp.relation === "potential";
          const bpDotClass = isBpDot ? "" : isStrongerOwned ? " is-stronger" : isPotentialOwned ? " is-potential" : "";
          const bpDotLabel = isBpDot
            ? "Nový blueprint pripravený"
            : isStrongerOwned
              ? "Silnejší už teraz"
              : "Aktuálny zatiaľ silnejší, vyšší potenciál po vylepšení";
          const bpay = symbolTierPayouts(d, levelOf(deck, d.id) || 1, bet, dpr);
          return (
            <div key={d.id} className={"cpd-bp" + (owned ? " is-owned" : bp ? " is-ready" : " is-locked")} style={{ "--acc": t.color, "--i": i } as CSSProperties}>
              {isBpDot || isStrongerOwned || isPotentialOwned ? <i className={"cpd-dot" + bpDotClass} aria-label={bpDotLabel} title={bpDotLabel} /> : null}
              <button type="button" className="cpd-bp-art" onClick={() => onOpen(d.slot)} aria-label={"Slot " + d.slot}>
                <SymbolArt def={d} level={levelOf(deck, d.id) || 1} proRank={dpr} deck={deck} />
              </button>
              <div className="cpd-bp-meta">
                <b>{d.name}</b>
                <small>
                  Slot {d.slot} · {t.name} · sila {symbolDisplayPower(d, levelOf(deck, d.id) || 1, dpr)}
                </small>
                <small className="cpd-swap-pay">{formatPayRange(bpay)}</small>
                <PowerCompareTags cmp={cmp} compact />
              </div>
              {owned ? (
                bp > 0 ? (() => {
                  const pc = canProUpgrade(deck, d.id);
                  const dupTarget = duplicateUnlockTarget(deck.owned, d.id, 0);
                  return (
                    <span className="cpd-bp-choice">
                      {dupTarget ? (
                        <button
                          type="button"
                          className={"cpd-pill is-pro is-r" + dupTarget.nextRank}
                          disabled={!pc.ok}
                          title={pc.ok ? "Zlúčiť duplikát na " + dupTarget.label : pc.reason}
                          onClick={() => onProUpgrade?.(d.id)}
                        >
                          <Sparkles size={11} /> {pc.ok ? dupTarget.label : (pc.currentRank === 0 ? dupTarget.label + " · " + Math.min(pc.winsHave, pc.winsNeed) + "/" + pc.winsNeed : dupTarget.label)}
                        </button>
                      ) : (
                        <span className="cpd-pill is-dupe">DUPLICITA</span>
                      )}
                      <button
                        type="button"
                        className="cpd-pill is-gold"
                        onClick={() => onDismantle?.(d.id)}
                        aria-label={"Rozobrať duplikát na kontraband"}
                        title={"Rozobrať na kontraband: " + bagEntries(duplicateParts(d)).map((e) => DECK_PARTS[e.id].name + " ×" + e.n).join(", ")}
                      >
                        <ArrowRight size={12} />
                        <span className="cpd-pill-parts" aria-hidden="true">
                          {bagEntries(duplicateParts(d)).map((e) => (
                            <PartIcon key={e.id} id={e.id} size="xs" />
                          ))}
                        </span>
                        {bp > 1 ? <b>×{bp}</b> : null}
                      </button>
                    </span>
                  );
                })() : (
                  <span className="cpd-pill is-on">
                    <Check size={12} /> Vlastníš
                  </span>
                )
              ) : bp > 0 ? (
                <button type="button" className="cpd-pill is-gold" disabled={credits < unlockCredits(d)} onClick={() => onUnlock(d.id)}>
                  Odomknúť · {formatMoney(unlockCredits(d))}
                </button>
              ) : (
                <span className="cpd-pill is-dim">
                  <Lock size={11} /> Zamknuté
                </span>
              )}
              <OwnedCountBadge c={symbolCounts(deck, d.id)} className="oc-bp" />
            </div>
          );
        })}
        {MAX_SYMBOL_TIER + 1 < DECK_TIERS.length ? (
          <div className="cpd-bp is-soon">
            <div className="cpd-bp-meta">
              <b>
                {MAX_SYMBOL_TIER + 2 < DECK_TIERS.length ? "Tier " + (MAX_SYMBOL_TIER + 2) + "–" + DECK_TIERS.length + ": " : "Tier " + DECK_TIERS.length + ": "}
                {tierOf(MAX_SYMBOL_TIER + 1).name}
                {MAX_SYMBOL_TIER + 2 < DECK_TIERS.length ? " → " + DECK_TIERS.at(-1)!.name : ""}
              </b>
              <small>Ďalšie sady symbolov čoskoro</small>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}


/** Tiery, ktorých + / ++ už majú vlastný emblém (plaketa je súčasť obrázka). ULT-215: 4-FTTB má vlastné + (strieborné) a ++ (zlaté) Srdce stúpačky. */
const BAKED_SUBTIER_EMBLEMS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
function deckEmblem(tierIndex: number, subTier: SubTier | 0 | undefined) {
  const sub = subTier === 1 || subTier === 2 ? subTier : 0;
  const baked = sub > 0 && BAKED_SUBTIER_EMBLEMS.has(tierIndex);
  return { src: tierEmblemSrc(tierIndex, baked ? sub : 0), overlay: sub > 0 && !baked };
}

function TierView({ power, tierIndex, subTier, displayName, deck }: { power: number; tierIndex: number; subTier?: SubTier; displayName?: string; deck: DeckState }) {
  return (
    <div className="cpd-page">
      <h2 className="cpd-h">
        Tiery automatu <small>Tier → Tier+ → Tier++ · 3D emblémy a tierové poty</small>
      </h2>
      <ol className="cpd-tiers">
        {DECK_TIERS.map((t) => {
          const pot = tierPotTheme(t.index);
          const isNow = t.index === tierIndex;
          return (
            <li key={t.id} className={"cpd-tier-row" + (isNow ? " is-on" : t.index < tierIndex ? " is-done" : "")} style={{ "--acc": t.color } as CSSProperties}>
              <span className="cpd-tier-emwrap"><TierEmblem className="cpd-tier-emblem" tierIndex={t.index} subTier={isNow ? (subTier ?? 0) : 0} src={deckEmblem(t.index, isNow ? subTier : 0).src} alt={t.name} />{isNow && deckEmblem(t.index, subTier).overlay ? <img className="acc-ov" src={tierAccSrc(subTier!)} alt="" draggable={false} /> : null}</span>
              <div className="cpd-tier-meta">
                <b>{isNow ? displayName : t.name}</b>
                <small>sila {formatTierPowerK(tierPowerOnDisplayScale(t.minPower, deck))}+ · {pot.mark} ({pot.labels.ulica}…{pot.labels.stat})</small>
              </div>
              <span className="cpd-tier-bet">max {formatMoney(t.bet)}</span>
              {isNow ? <i className="cpd-tier-you">TY · {formatTierPowerK(power)} {subTier === 2 ? "(++)" : subTier === 1 ? "(+)" : ""}</i> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

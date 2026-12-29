import type { JobCard } from "@/lib/slot/spend";
import { TaskPanel } from "./DrMaxTask";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowRightLeft, Info, Lock, Pill, Repeat, ScrollText, ShieldAlert, Sparkles } from "lucide-react";
import {
  CONTRABAND_PART_COST,
  CONTRABAND_TRADE_PP_PER_PREDPIS,
  CONTRABAND_TRADE_RTP,
  DECK_PACKS,
  DECK_PARTS,
  DECK_TIERS,
  DROP_RULES,
  PART_IDS,
  TOKEN,
  formatPredpis,
  quoteMixedContrabandTrade,
  type DeckState,
  type PackDef,
  type PartId,
  type SubTier,
} from "@/lib/slot/deck";
import "./pharmacy-shop.css";
import { PackDetailSheet, type PackDetailTarget } from "./PackDetailSheet";
import { useBackStep } from "@/lib/slot/back-step";

export type PharmacistPose = "idle" | "greet" | "reach" | "handover" | "trade" | "smirk";

const POSES: readonly PharmacistPose[] = ["idle", "greet", "reach", "handover", "trade", "smirk"];

const POSE_SRC: Record<PharmacistPose, string> = {
  idle: "/deck/pharmacy/pharmacist-idle.webp",
  greet: "/deck/pharmacy/pharmacist-greet.webp",
  reach: "/deck/pharmacy/pharmacist-reach.webp",
  handover: "/deck/pharmacy/pharmacist-handover.webp",
  trade: "/deck/pharmacy/pharmacist-trade.webp",
  smirk: "/deck/pharmacy/pharmacist-smirk.webp",
};

type BanterKind = "greet" | "dispense" | "rare" | "trade" | "poor";

const BANTER: Record<BanterKind, readonly string[]> = {
  greet: [
    "Čakáreň je od slova čakať, {userName}. Nie si v samoobsluhe, stoj za čiarou v diskrétnej zóne.",
    "Do kostola a do DR. MAX BET sa chodí v civile, nie v montérkach zo šachty.",
    "Tvoje diagnózy z Googlu oceňujem, ale ja mám dve atestácie z Penty a 17 rokov praxe s hazardom.",
    "Papierový predpis? Vitaj v medicínskom stredoveku, sadni si a štrikuj.",
    "Na webe to stojí 5,90 €, tu za pultom 10,90 €. Urob si rezerváciu v mobile a príď o pol minúty, mudrlant.",
    "Nie som Frankenstein ani sestra. Ešte jeden hlúpy dotaz a idem sa na pol hodiny najesť a vymočiť.",
    "Kartičku DR. MAX BET máš? Bez nej ti to doplatí akurát tak exekútor.",
    "Na Slovensku prepadlo 3 milióny receptov, ale ty tu strašíš o druhej ráno po Paralen.",
  ],
  dispense: [
    "Tento liek má výpadok a nedá sa objednať… ale mám tu parádnu náhradu z nášho skladu s 300 % maržou.",
    "Doktor ti zas dojebal kód na e-recepte, dal ti 100 mg namiesto 25 mg. Ber čo podávam a nepýtaj sa.",
    "A nechceš k tomu ešte niečo na imunitu, horčík alebo predražený krém za 29,99 €?",
    "Na, tu máš balík z regálu. Dávkovanie: trikrát denne pred spinom a zapíjať slzami.",
    "S týmto predpisom ti poisťovňa preplatí presne veľké hovno. Ale aspoň máš pekný obal.",
  ],
  rare: [
    "Toto je na modrý pruh, {userName}. Schovaj to do vrecka, než zavolám kontrolu z ministerstva.",
    "JEBALGIN 400? Tebe už fakt nepomôže ani súkromná klinika v Ľubľane.",
    "Morfium zo spodného šuplíka. Keby sa niekto pýtal, vypadlo to z kamiónu.",
  ],
  trade: [
    "Tvoj kontraband vykúpim, ale s maržou ako v Dr. Maxe na pulte. Nečakaj, že na tom zarobíš.",
    "Vykupujem to s takým kurzom, že po troch kolách skončíš na nule. Čistý biznis, žiadna charita.",
  ],
  poor: [
    "Bez predpisu ti nedám ani cukríky na hrdlo. Choď k obvodnému, termín má o štyri mesiace.",
    "Nemáš Predpis? Za 50 € na súkromnej ti ho vypíšu aj cez telefón, ale tu berieme len papier.",
  ],
};

function pickLine(kind: BanterKind, userName: string, cursor: number): string {
  const list = BANTER[kind];
  const raw = list[cursor % list.length]!;
  return raw.replace(/\{userName\}/g, userName);
}

/** Preload obrázkov balíčkov aby pri otvorení nikdy nepreblikol starý dizajn. */
const decodedUrls = new Set<string>();
export function preloadPackImage(src: string): Promise<void> {
  if (typeof window === "undefined" || decodedUrls.has(src)) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.src = src;
    const done = () => {
      decodedUrls.add(src);
      resolve();
    };
    if (typeof img.decode === "function") {
      img.decode().then(done, done);
    } else {
      img.onload = done;
      img.onerror = done;
    }
  });
}

function PharmacistHost({ pose, onPoke }: { pose: PharmacistPose; onPoke: () => void }) {
  return (
    <button
      type="button"
      className={"dmb-host is-" + pose}
      onClick={onPoke}
      aria-label="Lekárnik DR. MAX BET — klikni pre hlášku"
    >
      {POSES.map((p) => (
        <img
          key={p}
          className={"dmb-pose " + (p === pose ? "is-on" : "")}
          src={POSE_SRC[p]}
          alt=""
          width={540}
          height={540}
          decoding="async"
          loading="eager"
          draggable={false}
        />
      ))}
    </button>
  );
}

interface Props {
  deck: DeckState;
  tierIndex: number;
  /** Pod-tier hráča 0 / + / ++ (posun šancí RNG výdaja). */
  subTier?: SubTier;
  userName?: string;
  onBuyPack: (packId: string) => void;
  onBuyRandomRx: () => PackDef | null;
  onSellPart: (partId: PartId) => boolean;
  onSellMixed: () => boolean;
  /** Bežiaca úloha tiketu DR. MAX BET. */
  task?: JobCard | null;
  onSellOrder?: (id: string) => boolean;
}

export function PharmacyShop({ deck, tierIndex, subTier = 0, userName, onBuyPack, onBuyRandomRx, onSellPart, onSellMixed, task, onSellOrder }: Props) {
  const cleanName = (userName ?? "").trim() || "pacient";
  const [pose, setPose] = useState<PharmacistPose>("greet");
  const [cursor, setCursor] = useState(() => Math.floor(Math.random() * 8));
  const [speech, setSpeech] = useState(() =>
    pickLine(deck.tokens > 0 ? "greet" : "poor", cleanName, Math.floor(Math.random() * 8)),
  );
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [showTrade, setShowTrade] = useState(false);
  const [detail, setDetail] = useState<PackDetailTarget | null>(null);
  const closeDetail = useCallback(() => setDetail(null), []);
  useBackStep(detail !== null, closeDetail);
  useBackStep(showTrade, () => setShowTrade(false));
  const timerRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timerRef.current) window.clearTimeout(id);
    timerRef.current = [];
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    timerRef.current.push(window.setTimeout(fn, ms));
  }, []);

  useEffect(() => {
    // Tichý preload všetkých 9 Blender liekových balíčkov hneď pri otvorení lekárne
    for (const p of DECK_PACKS) void preloadPackImage(p.packSrc);
    const id = window.setTimeout(() => setPose("idle"), 1600);
    return () => {
      window.clearTimeout(id);
      clearTimers();
    };
  }, [clearTimers]);

  const speak = useCallback(
    (kind: BanterKind, nextPose: PharmacistPose, revertMs = 2400) => {
      clearTimers();
      setCursor((c) => {
        const next = c + 1;
        setSpeech(pickLine(kind, cleanName, next));
        return next;
      });
      setPose(nextPose);
      if (revertMs > 0) later(() => setPose("idle"), revertMs);
    },
    [cleanName, clearTimers, later],
  );

  const handlePoke = useCallback(() => {
    if (deck.tokens < 1) {
      speak("poor", "smirk", 2600);
    } else {
      speak("greet", "greet", 2200);
    }
  }, [deck.tokens, speak]);

  const triggerDispense = useCallback(
    async (pack: PackDef, runBuy: () => void) => {
      if (busyPackId) return;
      setBusyPackId(pack.id);
      clearTimers();
      setPose("reach");
      const kind: BanterKind = pack.tierIndex >= 6 ? "rare" : "dispense";
      setCursor((c) => {
        const next = c + 1;
        setSpeech(pickLine(kind, cleanName, next));
        return next;
      });
      await preloadPackImage(pack.packSrc);
      later(() => setPose("handover"), 150);
      later(() => {
        setBusyPackId(null);
        runBuy();
      }, 340);
      later(() => setPose("idle"), 1800);
    },
    [busyPackId, cleanName, clearTimers, later],
  );

  const handleShelfBuy = (pack: PackDef) => {
    if (pack.tierIndex > tierIndex) {
      speak("greet", "smirk", 2200);
      return;
    }
    if (deck.tokens < pack.price) {
      speak("poor", "smirk", 2600);
      return;
    }
    void triggerDispense(pack, () => onBuyPack(pack.id));
  };

  const handleRandomRx = () => {
    if (deck.tokens < 1) {
      speak("poor", "smirk", 2600);
      return;
    }
    if (busyPackId) return;
    setBusyPackId("rx-rng");
    clearTimers();
    setPose("reach");
    later(() => setPose("handover"), 150);
    later(() => {
      setBusyPackId(null);
      const picked = onBuyRandomRx();
      if (picked) {
        const kind: BanterKind = picked.tierIndex >= 6 ? "rare" : "dispense";
        setCursor((c) => {
          const next = c + 1;
          setSpeech(pickLine(kind, cleanName, next));
          return next;
        });
      }
    }, 320);
    later(() => setPose("idle"), 1800);
  };

  const handleSellPart = (id: PartId) => {
    const ok = onSellPart(id);
    if (ok) speak("trade", "trade", 2400);
    else speak("smirk" as never, "smirk", 1800);
  };

  const handleSellMixed = () => {
    const ok = onSellMixed();
    if (ok) speak("trade", "trade", 2400);
  };

  const mixedQuote = useMemo(() => quoteMixedContrabandTrade(deck.parts), [deck.parts]);
  const rtpPct = Math.round(CONTRABAND_TRADE_RTP * 100);

  return (
    <div className="cpd-page dmb-page">
      {task && onSellOrder ? (
        <TaskPanel job={task} deck={deck} onSell={(id) => { if (onSellOrder(id)) speak("trade", "trade", 2400); }} />
      ) : null}
      {/* ─── DR. MAX BET PULT + LEKÁRNIK + HLÁŠKA ─── */}
      <section className="dmb-counter-stage" aria-label="Lekáreň DR. MAX BET — Výdaj na predpis">
        <img
          className="dmb-bg"
          src="/deck/pharmacy/dr-max-bet-bg.webp"
          alt=""
          decoding="async"
          loading="eager"
          draggable={false}
        />
        <div className="dmb-scrim" aria-hidden="true" />

        <div className="dmb-top-bar">
          <span className="dmb-brand">
            <Pill size={14} />
            <b>DR. MAX BET</b>
            <em>Výdaj na predpis</em>
          </span>
          <span className="dmb-wallet" title="Tvoje Predpisy">
            <img src={TOKEN.src} alt="" draggable={false} />
            <b>{formatPredpis(deck.tokens)}</b>
          </span>
        </div>

        <div className="dmb-stage-mid">
          <div className="dmb-host-wrap">
            <PharmacistHost pose={pose} onPoke={handlePoke} />
          </div>

          <div className="dmb-bubble-col">
            <div className="dmb-speech" role="status" aria-live="polite">
              <span className="dmb-speech-who">Lekárnik DR. MAX BET</span>
              <p>„{speech}“</p>
            </div>

            <div className="dmb-counter-actions">
              <button
                type="button"
                className="dmb-rx-btn"
                disabled={deck.tokens < 1 || busyPackId !== null}
                onClick={handleRandomRx}
              >
                <img src={TOKEN.src} alt="" draggable={false} />
                <span>
                  <em className="dmb-rx-badge">Najvýhodnejšie · 1 Predpis</em>
                  <b>Predložiť 1 Predpis</b>
                  <small>Jediná cesta k liekom na predpis (Flector → Morfium) · Tier 1–{tierIndex + 1}</small>
                </span>
              </button>

              <button type="button" className="dmb-rx-odds" onClick={() => setDetail({ kind: "rx" })}>
                <Info size={13} /> Šance výdaja
              </button>

              <button
                type="button"
                className={"dmb-trade-toggle" + (showTrade ? " is-on" : "")}
                onClick={() => setShowTrade((v) => !v)}
              >
                <ArrowRightLeft size={15} />
                <span>
                  <b>Výkup kontrabandu</b>
                  <small>{mixedQuote.maxPredpis > 0 ? "dá sa +" + formatPredpis(mixedQuote.maxPredpis) : "RTP ~" + rtpPct + " %"}</small>
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ─── VÝKUP NADBYTOČNÉHO KONTRABANDU ZA PREDPISY (ZÁPORNÉ RTP) ─── */}
      {showTrade ? (
        <section className="dmb-trade-panel" aria-label="Výkup kontrabandu za Predpisy">
          <div className="dmb-trade-head">
            <div>
              <h3>
                <Repeat size={15} /> Výkup kontrabandu za Predpisy
              </h3>
              <p>
                Kurz: <b>{CONTRABAND_TRADE_PP_PER_PREDPIS} výkupných bodov = 1 Predpis</b> · Cyklus kúpa → výkup má{" "}
                <b>záporné RTP ≈ {rtpPct} %</b> (opakovaný predaj a nákup vždy klesá na 0).
              </p>
            </div>
            <button
              type="button"
              className="dmb-mixed-btn"
              disabled={mixedQuote.maxPredpis < 1}
              onClick={handleSellMixed}
            >
              <Sparkles size={14} /> Zmiešaný výkup (+1 Predpis)
            </button>
          </div>

          <div className="dmb-trade-grid">
            {PART_IDS.map((id) => {
              const part = DECK_PARTS[id];
              const have = deck.parts[id] ?? 0;
              const cost = CONTRABAND_PART_COST[id];
              const can = have >= cost;
              return (
                <div key={id} className={"dmb-trade-card" + (can ? " is-ready" : "")}>
                  <img src={part.src} alt="" draggable={false} />
                  <div className="dmb-trade-meta">
                    <b>{part.name}</b>
                    <span>
                      Kurz: <em>{cost} ks → 1 Predpis</em> · máš <b>{have}</b>
                    </span>
                  </div>
                  <button type="button" className="dmb-sell-btn" disabled={!can} onClick={() => handleSellPart(id)}>
                    −{cost} → +1 <img src={TOKEN.src} alt="" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* ─── KDE PADAJÚ PREDPISY ─── */}
      <p className="dmb-src-note">
        <b>Predpisy</b> padajú z hrania: splnený tiket {Math.round(DROP_RULES.ticket.tokenChance * 100)} %, Kontrola{" "}
        {Math.round(DROP_RULES.kontrola.tokenChance * 100)} %, Koleso nešťastia {Math.round(DROP_RULES.koleso.tokenChance * 100)} %, Z-BOX{" "}
        {Math.round(DROP_RULES.zbox.tokenChance * 100)} %, ZÁSAH {DROP_RULES.zasah.tokenChance >= 1 ? "vždy" : `${Math.round(DROP_RULES.zasah.tokenChance * 100)} %`}.
      </p>

      {/* ─── LEKÁRENSKÝ REGÁL (9 LIEKOVÝCH BALÍKOV OD PARALENU PO MORFIUM) ─── */}
      <section className="dmb-shelf" aria-label="Lekárenský regál — 9 liekových balíčkov">
        <div className="dmb-shelf-header">
          <span className="dmb-shelf-cat">VOĽNOPREDAJNÉ · TIER 1–4</span>
          <span className="dmb-shelf-cat is-rx">
            <ShieldAlert size={12} /> NA PRÍSNY PREDPIS · TIER 5–9
          </span>
        </div>

        <div className="dmb-shelf-grid">
          {DECK_PACKS.map((p, i) => {
            const t = DECK_TIERS[p.tierIndex]!;
            const rxOnly = p.rxRequired;
            const locked = rxOnly || p.tierIndex > tierIndex;
            const poor = deck.tokens < p.price;
            const pulling = busyPackId === p.id;
            return (
              <article
                key={p.id}
                className={"dmb-pack" + (locked ? " is-locked" : "") + (p.rxRequired ? " is-rx" : "") + (pulling ? " is-pulling" : "")}
                style={
                  {
                    "--acc": p.accent,
                    "--pearl": p.pearlColor,
                    "--pearl-tint": p.pearlTint,
                    "--i": i,
                  } as CSSProperties
                }
              >
                <div className="dmb-pack-head">
                  <span className="dmb-pack-tier">
                    T{p.tierIndex + 1} · {t.name}
                  </span>
                  <span className={"dmb-pack-rx" + (p.rxRequired ? " is-strict" : "")}>
                    {p.rxRequired ? "NA PREDPIS" : "OTC"}
                  </span>
                  <button
                    type="button"
                    className="dmb-pack-info-btn"
                    aria-label={"Detail balíčka " + p.medicine}
                    title="Detail balíčka – aké tiery môžu padnúť"
                    onClick={() => setDetail({ kind: "pack", pack: p })}
                  >
                    <Info size={13} />
                  </button>
                </div>

                <div className="dmb-pack-art" role="button" tabIndex={0} aria-label={"Detail balíčka " + p.medicine} onClick={() => setDetail({ kind: "pack", pack: p })} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDetail({ kind: "pack", pack: p }); } }}>
                  <img src={p.packSrc} alt={p.medicine} loading="eager" decoding="async" draggable={false} />
                  <i className="dmb-pack-pearl" aria-hidden="true" style={{ ["--pack-mask" as string]: "url(" + p.packSrc + ")" } as CSSProperties} />
                </div>

                <div className="dmb-pack-info">
                  <h3>{p.medicine}</h3>
                  <small className="dmb-pack-str">{p.strengthLabel}</small>
                  <p className="dmb-pack-humor">
                    {p.humorLine} <span>{p.humorSub}</span>
                  </p>
                </div>

                <div className="dmb-pack-foot">
                  <span className="dmb-pack-loot" title={p.parts + " kontrabandu · " + Math.round(p.blueprintChance * 100) + " % symbol alebo support"}>
                    <b>×{p.parts}</b>
                    <span>
                      <ScrollText size={11} /> {Math.round(p.blueprintChance * 100)} % symbol alebo support
                    </span>
                  </span>

                  <button
                    type="button"
                    className="dmb-buy-btn"
                    title="Priamy výber z regálu – RNG výdaj na predpis stojí len 1 Predpis"
                    disabled={locked || poor || busyPackId !== null}
                    onClick={() => handleShelfBuy(p)}
                  >
                    {rxOnly ? (
                      <span className="dmb-rx-only">
                        <Lock size={12} /> IBA NA PREDPIS · RNG U LEKÁRNIKA
                      </span>
                    ) : locked ? (
                      <>
                        <Lock size={12} /> od {t.name}
                      </>
                    ) : (
                      <>
                        <img src={TOKEN.src} alt="" /> {formatPredpis(p.price)}
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <PackDetailSheet target={detail} tierIndex={tierIndex} subTier={subTier} onClose={closeDetail} />
    </div>
  );
}

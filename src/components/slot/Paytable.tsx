import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useBackStep } from "@/lib/slot/back-step";
import { BarChart3, Gauge, Info, Settings as SettingsIcon, Siren, Sparkles, Swords, Ticket, Trophy, Volume2 } from "lucide-react";
import {
  ANTE_COST,
  BETS,
  BUY_COST_X,
  BUY_X_BY_FS,
  COLS,
  FS_EXTRA_PER_SCATTER,
  FS_RETRIGGER,
  FS_RETRIGGER_SCATTERS,
  FS_SYMBOL,
  FS_TRIGGER_SCATTERS,
  MATH_NOTE,
  MAX_WIN_X,
  ORB_TABLE,
  ORB_VALUES,
  PAY_SYMBOLS,
  ROWS,
  SCATTER,
  START_BALANCE,
  TICKETS,
  WIN_POP_X,
  canSrc,
  fsTriggerSpins,
} from "@/lib/slot/symbols";
import { formatMoney } from "@/lib/slot/format";
import { RulesKontraCan, RulesQuick, RulesSpektrum, RulesTiketSpin, RulesZostava } from "./RulesCards";
import { jackpotPack, levelOf, symbolDef, symbolTierPayouts, SLOT_PAY_IDS, type SymbolDef } from "@/lib/slot/deck";
import { getDeck, getServerDeck, subscribeDeck } from "@/lib/slot/deck-store";
import { subscribeTicketNames, ticketLabel } from "@/lib/slot/ticket-names";
import { tierPotRange, tierPotLabel, tierPotTheme } from "@/lib/slot/tier-pots";
import type { DeskDay } from "@/lib/slot/desk-api";
import { HEAT_MAX } from "@/lib/slot/heat";
import { MUST_HIT_SPINS, POOL_ELIGIBLE_BET, TIERS } from "@/lib/slot/jackpot";
import { PICK_BAYS, PITY_GOAL, pityGain } from "@/lib/slot/pick-bonus";
import { liveBonusModes } from "@/lib/slot/bonus-mode";
import { RANKS, RANK_PERKS, REBATE_CAP_BETS, REBATE_WINDOW, anteMulOf, fsSpinsOf } from "@/lib/slot/ranks";
import { ZASAH, ZASAH_FS_MUL } from "@/lib/slot/zasah";
import { ZBOX_VIP } from "@/lib/slot/zbox";
import { KOLESO_VIP } from "@/lib/slot/koleso";
import { HEAL_TABLE } from "@/lib/slot/versus-combat";
import { TOKEN_DROPS, TOKEN_SOURCES, VERSUS_TOKEN_MAX } from "@/lib/slot/versus-tokens";
import { ZboxRules } from "./ZboxRules";
import { KolesoRules } from "./KolesoRules";
import "./rp-ui.css";
import "./manual.css";
import { PrimaryLink } from "./SaveMove";
import { GameGuide } from "./GameGuide";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Section to jump to on open. */
  focus?: string | null;
  bet: number;
  desk?: DeskDay;
  mine?: DeskDay;
  tierIndex?: number;
  /** ULT-110: znova spustí úvodný walkthrough. */
  onReplayWalkthrough?: () => void;
}

/** Slovak decimal comma for factors (1.13 → 1,13). */
const n = (v: number) => String(v).replace(".", ",");
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d).replace(".", ",")} %`;

const SECTIONS: { id: string; chip: string; title: string; icon: ReactNode }[] = [
  { id: "prehlad", chip: "Prehľad", title: "Prehľad hry v obrázkoch", icon: <Sparkles size={15} /> },
  { id: "zaklady", chip: "Základy", title: "Základy", icon: <Info size={15} /> },
  { id: "tabulka", chip: "Výherná tabuľka", title: "Výherná tabuľka", icon: <img src={PAY_SYMBOLS[PAY_SYMBOLS.length - 1].src} alt="" /> },
  { id: "symboly", chip: "Symboly", title: "Symboly", icon: <img src={canSrc(2)} alt="" /> },
  { id: "spektrum", chip: "Plechovky", title: "Plechovky SPEKTRUM · dobrá a zlá strana", icon: <img src={canSrc(10)} alt="" /> },
  { id: "fs", chip: "4KA TV", title: "4KA TV · voľné točenia", icon: <img src={SCATTER.src} alt="" /> },
  { id: "zasah", chip: "ZÁSAH", title: "ZÁSAH", icon: <Siren size={15} /> },
  { id: "bar", chip: "Cashback bonus: KONTROLA, Ž-BOX, KOLESO", title: "Cashback bonus: KONTROLA, Ž-BOX a KOLESO NEŠŤASTIA", icon: <Gauge size={15} /> },
  { id: "jackpoty", chip: "Jackpoty", title: "Jackpoty", icon: <img src={TICKETS.stat.src} alt="" /> },
  { id: "tikety", chip: "Tikety", title: "Tikety", icon: <Ticket size={15} /> },
  { id: "zostava", chip: "Zostava", title: "Zostava · tiery, Kontraband, Predpisy", icon: <Gauge size={15} /> },
  { id: "ranky", chip: "Ranky", title: "Ranky", icon: <Trophy size={15} /> },
  { id: "duel", chip: "Versus", title: "Versus", icon: <Swords size={15} /> },
  { id: "nastavenia", chip: "Nastavenia a zvuky", title: "Nastavenia a zvuky", icon: <SettingsIcon size={15} /> },
];

function Sec({ id, children, lead }: { id: string; children: ReactNode; lead?: ReactNode }) {
  const s = SECTIONS.find((x) => x.id === id)!;
  return (
    <section id={`man-${id}`} className="man-sec" aria-labelledby={`man-h-${id}`}>
      <h3 id={`man-h-${id}`} className="man-h">
        <i aria-hidden="true">{s.icon}</i>
        {s.title}
      </h3>
      {lead ? <p className="man-lead">{lead}</p> : null}
      {id === "prehlad" ? (
        children
      ) : (
        <details className="man-details" open={id === "tabulka"}>
          <summary>PODROBNOSTI</summary>
          {children}
        </details>
      )}
    </section>
  );
}

/** Two-column fact list: label → value. */
function Facts({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="man-facts">
      {rows.map(([k, v], i) => (
        <div key={i}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Mean can value and the 2–5 share, computed from the live table (never typed in). */
function canStats() {
  const tot = ORB_TABLE.reduce((s, o) => s + o.w, 0);
  const mean = ORB_TABLE.reduce((s, o) => s + o.value * o.w, 0) / tot;
  const low = ORB_TABLE.filter((o) => o.value <= 5).reduce((s, o) => s + o.w, 0) / tot;
  return { mean, low };
}

/**
 * Pravidlá: the game manual. Every number is read from the code it describes (symbols, ranks, zasah, zbox,
 * jackpot, pick-bonus, duel-deposit), so the text cannot drift from the game. Jump chips scroll inside the card.
 */
export function Paytable({ open, onClose, focus = null, bet, desk, mine, tierIndex = 0, onReplayWalkthrough }: Props) {
  const [, names] = useState(0);
  const deck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const cardRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [here, setHere] = useState("prehlad");
  useBackStep(open, onClose);
  useEffect(() => subscribeTicketNames(() => names((v) => v + 1)), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  // Active chip follows the scroll position.
  useEffect(() => {
    const card = cardRef.current;
    if (!open || !card) return;
    const onScroll = () => {
      const top = card.scrollTop + (navRef.current?.offsetHeight ?? 0) + 24;
      let cur = SECTIONS[0].id;
      for (const s of SECTIONS) {
        const el = card.querySelector<HTMLElement>(`#man-${s.id}`);
        if (el && el.offsetTop <= top) cur = s.id;
      }
      setHere(cur);
    };
    card.addEventListener("scroll", onScroll, { passive: true });
    return () => card.removeEventListener("scroll", onScroll);
  }, [open]);
  useEffect(() => {
    // Scroll only the chip row: scrollIntoView would also touch the card and cancel its smooth jump.
    const nav = navRef.current;
    const chip = nav?.querySelector<HTMLElement>(`[data-id="${here}"]`);
    if (nav && chip) nav.scrollTo({ left: chip.offsetLeft - (nav.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [here]);

  useEffect(() => {
    if (!open || !focus) return;
    const t = window.setTimeout(() => {
      const card = cardRef.current;
      const el = card?.querySelector<HTMLElement>(`#man-${focus}`);
      if (!card || !el) return;
      card.scrollTo({ top: el.offsetTop - (navRef.current?.offsetHeight ?? 0) - 8 });
      setHere(focus);
    }, 60);
    return () => window.clearTimeout(t);
  }, [open, focus]);

  if (!open) return null;
  const go = (id: string) => {
    const card = cardRef.current;
    const el = card?.querySelector<HTMLElement>(`#man-${id}`);
    if (!card || !el) return;
    card.scrollTo({ top: el.offsetTop - (navRef.current?.offsetHeight ?? 0) - 8, behavior: "smooth" });
    setHere(id);
  };

  const cs = canStats();
  const fsBase = fsSpinsOf("kredit");
  const fsRanks = RANKS.filter((r) => fsSpinsOf(r.id) > fsBase).map((r) => `${r.name} ${fsSpinsOf(r.id)}`);
  const anteRank = RANKS.find((r) => anteMulOf(r.id) < ANTE_COST);
  const peekRanks = RANK_PERKS.filter((p) => p.peekCount > 0);
  const firstVip = RANKS.find((r) => (ZBOX_VIP[r.id] ?? []).length > 0);
  const modeShare = liveBonusModes();
  const modeTotal = modeShare.reduce((s, m) => s + m.weight, 0);
  const modeEven = modeShare.every((m) => m.weight === modeShare[0]!.weight);
  const deadAdd = pityGain(0, true);
  const threeAdd = pityGain(3, false);
  const winSpins = (i: number) => ZASAH.WINDOWS.filter((w) => w === i).length;

  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div ref={cardRef} className="modal-card man-card" role="dialog" aria-labelledby="pay-title" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2 id="pay-title">Informácie o hre</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Zavrieť">
            ×
          </button>
        </header>
        <p className="modal-lead">
          Výhry pri stávke {formatMoney(bet)}. Demo — žiadne vklady, žiadne skutočné peniaze.
        </p>

        <nav ref={navRef} className="man-nav" aria-label="Obsah">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" data-id={s.id} className={`man-chip ${here === s.id ? "is-on" : ""}`} onClick={() => go(s.id)}>
              <i aria-hidden="true">{s.icon}</i>
              {s.chip}
            </button>
          ))}
        </nav>

        <Sec id="prehlad" lead="Hra v obrázkoch: čo sa deje a prečo.">
          <GameGuide
            onReplay={
              onReplayWalkthrough
                ? () => {
                    onClose();
                    onReplayWalkthrough();
                  }
                : undefined
            }
          />
          <details className="man-details">
            <summary>RÝCHLY PREHĽAD V KARTÁCH</summary>
            <RulesQuick />
          </details>
        </Sec>

        <Sec id="zaklady" lead={`Mriežka ${COLS} × ${ROWS}. Výhra je 8 a viac rovnakých symbolov kdekoľvek na mriežke, nemusia byť vedľa seba.`}>
          <ul className="man-list">
            <li>
              <b>Tumble:</b> výherné symboly zmiznú, nové spadnú zhora a reťaz pokračuje, kým je výhra. Plechovky, scatter aj lístok
              tumble prežijú.
            </li>
            <li>
              <b>Stávka:</b> od {formatMoney(BETS[0])} do stávky tvojho tieru zo Zostavy (KREDIT 1 €, SLOBODA 5 €, SMART 40 €, 4KA TV 200 €, OPTIKA 1 000 € … 4-FTTB 16 000 €). Výplata symbolu sa násobí násobičom karty vybavenej v jeho slote.
            </li>
            <li>
              <b>Ante:</b> stojí {n(ANTE_COST)}× stávky{anteRank ? `, od ranku ${anteRank.name} ${anteMulOf(anteRank.id).toFixed(2).replace(".", ",")}×` : ""}. 4KA TV padá približne
              dvakrát častejšie (1 z {MATH_NOTE.bonusEvery} → 1 z {MATH_NOTE.anteBonusEvery} spinov), šancu lístka nemení.
            </li>
            <li>
              <b>Kúpa 4KA TV:</b> cena podľa počtu točení tvojho ranku: 15 točení {BUY_X_BY_FS[15]}×, 16 točení {BUY_X_BY_FS[16]}×, 17 točení {BUY_X_BY_FS[17]}× stávky. Každá kúpa vráti v priemere približne 100 % ceny. Ante sa na kúpu nevzťahuje (cena aj kúpená 4KA TV sú bez ante). Vo VERSUS je kúpa zamknutá.
            </li>
            <li>
              <b>Banery:</b> BIG WIN od {WIN_POP_X.big}× stávky, MEGA WIN od {WIN_POP_X.mega}×, SUPER MEGA WIN od {WIN_POP_X.epic}×, MASÍVNA VÝHRA od{" "}
              {WIN_POP_X.massive}×. MAX WIN {MAX_WIN_X}× je strop a ukončí 4KA TV.
            </li>
            <li>
              <b>EXEKÚCIA:</b> keď kredit klesne pod najnižšiu stávku ({formatMoney(BETS[0])}), exekútor náhodne siahne na Zostavu: polovica alebo všetok
              kontraband, jeden symbol na Lv 1, viac symbolov na polovicu levelov, alebo Predpisy. Zo zabavenej hodnoty sa zrátajú Punish Points a kredit
              = (200 + min(400, 100 × log2(1 + PP / 25))) otočov × stávka tvojho tieru po exekúcii, teda vždy aspoň 200 otočov.
            </li>
            <li>
              <b>Ukladanie:</b> kredit, bar Cashback bonusu aj rank sa ukladajú v tomto prehliadači.
            </li>
          </ul>
          <details className="math-box">
            <summary>MATEMATIKA</summary>
            <p>
              Simulácia {MATH_NOTE.spins.toLocaleString("sk-SK")} platených spinov na engine hry, len základná hra a 4KA TV (bez Cashback bonusu,
              ZÁSAHU, jackpotov a výhod ranku): RTP okolo {pct(MATH_NOTE.rtp, 1)}, výhra na {pct(MATH_NOTE.hit, 1)} spinov, 4KA TV 1 z{" "}
              {MATH_NOTE.bonusEvery} (s ante 1 z {MATH_NOTE.anteBonusEvery}). Kúpa za {BUY_COST_X}× (15 točení) vráti v priemere {pct(MATH_NOTE.buyEv)} ceny; 16 a 17 točení sú drahšie v rovnakom pomere. MAX WIN{" "}
              {MAX_WIN_X}×: {MATH_NOTE.maxEvery ? `približne 1 z ${MATH_NOTE.maxEvery}` : "v tejto vzorke ani raz"}. Demo s vysokou volatilitou, nie
              certifikované RTP.
            </p>
          </details>
        </Sec>

        <Sec id="tabulka" lead="Výplata podľa počtu rovnakých symbolov na mriežke: 8 až 9, 10 až 11, alebo 12 a viac.">
          <div className="pay-list">
            {[...PAY_SYMBOLS].reverse().map((s) => {
              // Zostava: názov, art a výplata patria karte vybavenej v slote symbolu (KREDIT karta = pôvodný symbol).
              const card = symbolDef(deck.equipped[SLOT_PAY_IDS.indexOf(s.id)] ?? "") as SymbolDef | undefined;
              const lvl = card ? levelOf(deck, card.id) || 1 : 1;
              const pay = card ? symbolTierPayouts(card, lvl, bet) : null;
              const custom = !!card && card.tierIndex > 0;
              return (
                <div key={s.id} className="pay-row">
                  <img src={custom ? card!.src : s.src} alt="" className="pay-ico" />
                  <div>
                    <div className="pay-name">
                      {card?.name ?? s.name}
                      {card ? <small> · Lv {lvl}{pay && pay.mult !== 1 ? " · ×" + pay.mult.toFixed(2).replace(".", ",") : ""}</small> : null}
                    </div>
                    <div className="man-pays">
                      {(pay?.rows ?? [{ label: "8–9", eur: s.pays[0] * bet }, { label: "10–11", eur: s.pays[1] * bet }, { label: "12+", eur: s.pays[2] * bet }]).map((row) => (
                        <span key={row.label}>
                          <i>{row.label}</i>
                          {formatMoney(row.eur)}
                        </span>
                      ))}
                    </div>
                    <div className="pay-quip">{card?.quip || s.quip}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Sec>

        <Sec id="symboly">
          <div className="pay-list">
            <div className="pay-row">
              <img src={canSrc(2)} alt="" className="pay-ico" />
              <div>
                <div className="pay-name">Energy plechovka · násobič</div>
                <div className="pay-vals">
                  <span>{ORB_VALUES.map((v) => `${v}×`).join(" ")}</span>
                </div>
                <p className="man-p">
                  Hodí ju rampa, nepadá z valca. Plechovky sa sčítajú, nenásobia (50 + 100 = 150×, nie {"5\u00a0000×"}). Zapnú sa až na konci tumble
                  reťaze a len vtedy, keď bola výhra; bez výhry ostanú na mieste a nič nespravia. V základnej hre platí súčet plechoviek × celá
                  reťaz. Hodnoty 2–5× tvoria asi {pct(cs.low)} plechoviek, priemer je asi {n(+cs.mean.toFixed(2))}×.
                  Farebné plechovky SPEKTRUM majú dobrú a zlú stranu 50 / 50, pozri <a onClick={() => go("spektrum")}>Plechovky</a>.
                </p>
              </div>
            </div>
            <div className="pay-row">
              <img src={SCATTER.src} alt="" className="pay-ico" />
              <div>
                <div className="pay-name">{SCATTER.name} · scatter</div>
                <div className="man-pays">
                  {[4, 5, 6].map((c, i) => (
                    <span key={c}>
                      <i>{c === 6 ? "6+" : c}</i>
                      {formatMoney(SCATTER.pays[i] * bet)} + {fsTriggerSpins(c, fsBase)}{c === 6 ? "+" : ""} FS
                    </span>
                  ))}
                </div>
                <p className="man-p">
                  {FS_TRIGGER_SCATTERS} a viac kdekoľvek, aj počas tumble, spustí 4KA TV (pozri <a onClick={() => go("fs")}>4KA TV</a>).
                </p>
              </div>
            </div>
            <div className="pay-row">
              <img src={TICKETS.ulica.src} alt="" className="pay-ico" />
              <div>
                <div className="pay-name">LÍSTOK · {tierPotTheme(tierIndex).mark} ({tierPotTheme(tierIndex).subtitle})</div>
                <div className="pay-vals">
                  <span>SIVÝ {tierPotLabel(tierIndex, "ulica", ticketLabel("ulica"))}</span>
                  <span>MODRÝ {tierPotLabel(tierIndex, "okres", ticketLabel("okres"))}</span>
                  <span>FIALOVÝ {tierPotLabel(tierIndex, "kraj", ticketLabel("kraj"))}</span>
                  <span>ZLATÝ {tierPotLabel(tierIndex, "stat", ticketLabel("stat"))}</span>
                </div>
                <p className="man-p">
                  Neráta sa do 8+ ani do násobiča, najviac 1 na spin. {tierPotLabel(tierIndex, "ulica", ticketLabel("ulica"))} už od stávky 1 € (šanca úmerná stávke), {tierPotLabel(tierIndex, "okres", ticketLabel("okres"))} až {tierPotLabel(tierIndex, "stat", ticketLabel("stat"))} od stávky {POOL_ELIGIBLE_BET} (pozri <a onClick={() => go("jackpoty")}>Jackpoty</a>).
                </p>
              </div>
            </div>
            <div className="pay-row">
              <img src={FS_SYMBOL.src} alt="" className="pay-ico" />
              <div>
                <div className="pay-name">{FS_SYMBOL.name}</div>
                <p className="man-p">
                  Počas ZÁSAHU obsadí jeden symbol. Okno na ňom je zásah proti tebe (pozri <a onClick={() => go("zasah")}>ZÁSAH</a>).
                </p>
              </div>
            </div>
          </div>
        </Sec>

        <Sec id="spektrum">
          <RulesSpektrum />
        </Sec>

        <Sec id="fs" lead={`${FS_TRIGGER_SCATTERS} a viac scatterov ${SCATTER.name} kdekoľvek na mriežke, aj počas tumble.`}>
          <Facts
            rows={[
              [`${FS_TRIGGER_SCATTERS} scattery`, `${fsBase} voľných točení${fsRanks.length ? ` (rank ${fsRanks.join(", ")})` : ""}`],
              ["Každý ďalší scatter", `+${FS_EXTRA_PER_SCATTER} točenia (6 scatterov = ${fsTriggerSpins(6, fsBase)})`],
              [`${FS_RETRIGGER_SCATTERS}+ scattery vo 4KA TV`, `+${FS_RETRIGGER} točení`],
              ["Kúpa", `${BUY_X_BY_FS[15]}× / ${BUY_X_BY_FS[16]}× / ${BUY_X_BY_FS[17]}× stávky (15 / 16 / 17 točení)`],
              ["Strop", `MAX WIN ${MAX_WIN_X}× ukončí 4KA TV`],
            ]}
          />
          <ul className="man-list">
            <li>
              <b>Mbps (násobič 4KA TV):</b> plechovka na výhernom spine sa najprv pripočíta k Mbps (50 + 5 = 55) a výhra spinu sa vyplatí 55×.
              Výhra bez novej plechovky platí bez Mbps. Bez výhry plechovka nič nespraví.
            </li>
            <li>Scatter ostane na mriežke, kým 4KA TV nezačne. Keď naraz padne aj lístok, ceremónia jackpotu počká na koniec 4KA TV.</li>
            <li>
              4KA TV spustená spinom ZÁSAHU platí každú výhru ×{ZASAH_FS_MUL} (nie pri kúpe).
            </li>
          </ul>
          <RulesKontraCan />
        </Sec>

        <Sec id="zasah" lead={`HLÁSENIE plnia výhry (väčší násobok stávky = rýchlejšie, mŕtvy spin nič). Pri ${HEAT_MAX} začne na ďalšom platenom spine ZÁSAH.`}>
          <Facts
            rows={[
              ["Dĺžka", `${ZASAH.SPINS} spinov za bežnú stávku, výhry ×${n(ZASAH.BOOST)}`],
              ["Finančná správa", "na celý ZÁSAH obsadí jeden symbol (aj 4KA TV)"],
              ["Okná za spin", `1 (${winSpins(1)} spiny), 2 (${winSpins(2)} spiny), 3 (${winSpins(3)} spiny)`],
              ["HIT", "okno na cieľovom symbole (iný symbol = MIMO, nemení sa)"],
              ["Zásah", "okno na symbole Finančnej správy"],
              ["EVIDENCE", "po ustálení spinu sa cieľové symboly označia ako EVIDENCE a nevyplácajú. Ak sú všetky okná MIMO, EVIDENCE aj symboly FS ostanú na mieste aj ďalší spin (nové sa pridajú). HACK alebo zásah FS ich uvoľní, príde nový cieľ a čistý spin"],
            ]}
          />
          <div className="man-outcomes">
            <div className="is-good">
              <b>ÚSPEŠNÝ ZÁSAH</b>
              <span>
                {ZASAH.HITS} HITy · {ZASAH.MOD_SPINS} spinov DAŇOVÝ BONUS, Top-Up +{pct(ZASAH.TOPUP)} · 2 Predpisy
              </span>
            </div>
            <div className="is-bad">
              <b>DAŇOVÁ KOBRA</b>
              <span>
                {ZASAH.STRIKES} zásahy · {ZASAH.MOD_SPINS} spinov −{pct(1 - ZASAH.UNIK_MUL)}, symbol FS za 0 € · bez Predpisu
              </span>
            </div>
            <div>
              <b>UNIKOL SI</b>
              <span>ani jedno do konca · bez bonusu aj trestu · 1 Predpis</span>
            </div>
          </div>
          <ul className="man-list">
            <li><b>Daňový Bonus.</b> Každá výhra sa vyplatí celá a navyše dopíše +{pct(ZASAH.TOPUP)} Top-Up do daňovej tabule. Spiny 1–{ZASAH.MOD_SPINS - ZASAH.FINAL_SPINS} sú Čistý zisk, spiny {ZASAH.MOD_SPINS - ZASAH.FINAL_SPINS + 1}–{ZASAH.MOD_SPINS} Záverečné zúčtovanie („Posledné dni pred uzávierkou“).</li>
            <li>Ak v Záverečnom zúčtovaní trafíš aspoň {ZASAH.PREPLATOK_WINS} výherné spiny, <b>Preplatok na dani</b> vyplatí celý nazbieraný Top-Up naraz. Pri menej výhrach Top-Up prepadne. Bonusy z baru pridávajú Top-Up, ale nerátajú sa ako výherný spin.</li>
            <li><b>Daňová Kobra.</b> Okrem −{pct(1 - ZASAH.UNIK_MUL)} vypláca symbol, ktorý v ZÁSAHU obsadila Finančná správa, celých {ZASAH.MOD_SPINS} spinov 0 €. Ak to bola 4KA TV, bonus sa spustí, len jej peňažná výplata je 0 €.</li>
            <li>Daňové obdobie platí na každú výplatu okrem spinov ZÁSAHU a VERSUS. Odpočítava sa na platených spinoch, vo 4KA TV aj pri kúpe.</li>
            <li>Počas ZÁSAHU stávku nezvýšiš, AUTO sa zastaví. Vo 4KA TV a vo VERSUS sa ZÁSAH nespustí.</li>
          </ul>
        </Sec>

        <Sec
          id="bar"
          lead={`Bar Cashback bonusu má vlastný stav pre každú stávku (0 – ${PITY_GOAL}). Mŕtvy spin +${deadAdd}, ${FS_TRIGGER_SCATTERS - 1} scattery +${threeAdd} (${FS_TRIGGER_SCATTERS} spustia 4KA TV, bar nič). Výhry bar neplnia.`}
        >
          <ul className="man-list">
            <li>
              Plný bar hneď vylosuje režim {modeShare.map((m) => m.label).join(" alebo ")} ({modeEven ? `každý 1/${modeShare.length}` : modeShare.map((m) => `${m.label} ${Math.round((m.weight / modeTotal) * 100)} %`).join(", ")}) a uloží ho; obnovenie stránky
              ho nezmení. Bar spadne na 0. Kúpiť sa nedá.
            </li>
            <li>Vo 4KA TV a vo VERSUS sa bar neplní. Bonus sa odohrá mimo 4KA TV a VERSUS a platí na stávku, na ktorej sa bar naplnil.</li>
            <li>Všetky {modeShare.length} režimy majú pre každý rank rovnakú priemernú výhru.</li>
            <li>
              <b>Cashback:</b> v ranku NEKONEČNO plechovka VERNOSŤ (PARKVOLT SPEKTRUM) ukladá násobič. Dobrá strana +0,5×, najviac ×3; zlá strana −0,5×, a keď nie je
              čo ubrať, vynuluje sériu výhier. Násobič použije prvý Cashback bonus, ktorý niečo vyplatí (výhra po strope a zlatom, pred daňou a SUCHOM), potom
              spadne na 0. Polnoc ho nezmaže. Vo VERSUS sa nepoužije; mimo NEKONEČNA počká.
            </li>
          </ul>
          <h4 className="man-sub">
            <img src="/symbols/park.svg" alt="" /> KONTROLA · parkovné
          </h4>
          <p className="man-p">
            {PICK_BAYS} parkovacích miest, z toho 3 ODŤAHY. Ťukáš, kým nenarazíš na odťah. Za miesto: LÍSTOK 0,2–1×, ZÓNA 1,5×, POKUTA 2× alebo 5× stávky.
          </p>
          <Facts
            rows={peekRanks.map((p) => [
              RANKS.find((r) => r.id === p.id)?.name ?? p.id,
              p.peekCount > 1 ? `ukáže ${p.peekCount} ceny bezpečných miest (do ${n(p.peekCap)}×)` : `ukáže cenu 1 bezpečného miesta do ${n(p.peekCap)}×`,
            ])}
          />
          <h4 id="man-zbox" className="man-sub">
            <img src="/zbox/parcel.webp" alt="" /> Ž-BOX · Pakeťák
          </h4>
          <ZboxRules />
          {firstVip ? (
            <Facts
              rows={RANKS.filter((r) => (ZBOX_VIP[r.id] ?? []).length).map((r) => [
                r.name,
                `prioritná zásielka ${(ZBOX_VIP[r.id] ?? []).map((x) => `${n(x)}×`).join(" + ")}`,
              ])}
            />
          ) : null}
          <h4 id="man-koleso" className="man-sub">
            <img src="/koleso/hub.webp" alt="" /> KOLESO NEŠŤASTIA · s Petrom Marcipánom
          </h4>
          <KolesoRules />
          <Facts rows={RANKS.map((r) => [r.name, `Sponzorský šek +${n(KOLESO_VIP[r.id] ?? 0)}× stávky`])} />
          <p className="man-p">Všetky postavy (Peter Marcipán, Jožo Pročkár, Betka Frekvencová, Lukáš Adapter, JUDr. Zabavil, Daňová Danka, Kuriér Nezastihol) sú vymyslené paródie.</p>
        </Sec>

        <Sec id="jackpoty" lead={`Štyri spoločné poty pre všetkých hráčov. Padnú len cez LÍSTOK. ${tierPotLabel(tierIndex, "ulica", ticketLabel("ulica"))} môže padnúť už od stávky 1 €: pod stávkou ${POOL_ELIGIBLE_BET} prispievaš do ${tierPotLabel(tierIndex, "ulica", ticketLabel("ulica"))} úmerne stávke a šanca na jeho lístok je stávka/${POOL_ELIGIBLE_BET} oproti plnej. ${tierPotLabel(tierIndex, "okres", ticketLabel("okres"))} až ${tierPotLabel(tierIndex, "stat", ticketLabel("stat"))} padnú len pri stávke od ${POOL_ELIGIBLE_BET} (kúpa 4KA TV sa ráta vždy). Lístok, ktorý padne, patrí len hráčovi, ktorému padol. TIKET POT sa ponúka od stávky 50 €.`}>
          <div className="man-pots">
            {TIERS.map((t) => (
              <div key={t.id} className={`is-${t.id}`}>
                <img src={TICKETS[t.id].src} alt="" />
                <b>{tierPotLabel(tierIndex, t.id, ticketLabel(t.id))}</b>
                <span>
                  min {tierPotRange(t.id, tierIndex).min.toLocaleString("sk-SK", { maximumFractionDigits: 0 })} → max {tierPotRange(t.id, tierIndex).cap.toLocaleString("sk-SK", { maximumFractionDigits: 0 })}
                </span>
                <em>výherca dostane celý pot</em>
                <em className="man-pot-pack">+ balíček {jackpotPack(t.id).medicine}</em>
              </div>
            ))}
          </div>
          <ul className="man-list">
            <li>Lístok padne až po dokončení tumble, nikdy uprostred reťaze. Neráta sa do 8+ ani do násobiča.</li>
            <li>Každý pot má skrytý prah. Keď ho pot prekročí, musí padnúť do {MUST_HIT_SPINS} spinov. Pot nikdy nepadne pod svoje minimum, ani náhodne, ani povinne. Výherca dostane celý pot. Po výplate začína pot od 0 a znova sa plní.</li>
            <li>Lístok vo 4KA TV počká; ceremónia príde po jej konci.</li>
            <li>Každý jackpot dá okrem peňazí aj liekový balíček: najväčší Morfium, druhý Lexaurin, tretí Novocaine, najmenší Novalgin. Otvorí sa hneď po VIDENÉ.</li>
          </ul>
        </Sec>

        <Sec id="tikety" lead="Úlohy so vkladom: splníš cieľ v limite točení a tiket vyplatí výhru. Dajú sa brať pri akomkoľvek kredite, vklad sa riadi kreditom.">
          <ul className="man-list">
            <li>
              <b>Dokopy</b> = súčet, nemusí ísť po sebe. Po sebe sú len REŤAZ (mŕtvy spin rad vynuluje) a SUCHO (výhra tiket hneď ukončí).
            </li>
            <li>
              <b>Tumble</b> = jeden pád nových symbolov po výhre. „Tumble dokopy“ sčíta všetky tumble, „spinov s 2+ tumble“ ráta spiny,
              v ktorých boli aspoň 2 tumble.
            </li>
            <li>
              <b>Výherný zhluk</b> = jedna výhra 8 a viac rovnakých symbolov. „Spinov s aspoň 2 výhernými zhlukmi“ ráta spiny, v ktorých
              boli dokopy (aj cez tumble) aspoň 2 také výhry. Zhluk nie je tumble.
            </li>
            <li>Tikety so 4KA TV (TACHYKARDIA, PLECHOVKY) sa plnia len vo 4KA TV, POHOTOVOSŤ len v kúpenej 4KA TV.</li>
            <li>TIKET POT (sivý lístok {tierPotLabel(tierIndex, "ulica", ticketLabel("ulica"))}) sa ponúka len pri stávke od 50 €, aj ako časť OTRS. Pod 50 € dostaneš namiesto neho iný tiket. Pri stávke 50 až 99 € má dlhšie okno, lebo {tierPotLabel(tierIndex, "ulica", ticketLabel("ulica"))} tam padá zriedkavejšie.</li>
            <li>
              Tikety na ZÁSAH, Cashback bonus, KONTROLU a Ž-BOX rátajú platené spiny základnej hry (spiny ZÁSAHU áno, 4KA TV nie). ZÁSAH alebo bonus,
              ktorý začal včas, sa dohrá aj po poslednom točení.
            </li>
            <li>Kým beží tiket, stávka je zamknutá. Vo VERSUS sa tikety neberú.</li>
          </ul>
          <RulesTiketSpin />
        </Sec>

        <Sec id="zostava">
          <RulesZostava />
        </Sec>

        <Sec id="ranky" lead={`Tiery: ${RANKS.map((r) => r.name).join(" → ")}. Tier určuje sila tvojej Zostavy (9 nasadených symbolov), nie body. Každý tier má svoje výhody:`}>
          <div className="man-ranks">
            {RANKS.map((r) => {
              const p = RANK_PERKS.find((x) => x.id === r.id);
              return (
                <div key={r.id} style={{ ["--rc" as string]: r.color }}>
                  <b>
                    {r.name}
                  </b>
                  <span>{p?.detail}</span>
                </div>
              );
            })}
          </div>
          <ul className="man-list">
            <li>
              Cashback (od OPTIKA): z mŕtveho spinu vráti percento stávky, najviac {REBATE_CAP_BETS} stávok za {REBATE_WINDOW} spinov.
            </li>
          </ul>
        </Sec>

        <Sec id="duel" lead="DUEL (2), TRIPLE THREAT (3) alebo FANTASTIC FOUR (4 hráči) pri jednom stole (jeden kredit, telefón koluje) alebo online cez kód. Hra štartuje, keď je miestnosť plná. Všetci točia rovnakou stávkou aj ante.">
          <Facts
            rows={[
              ["Dĺžka", "5, 10 alebo 20 točení"],
              ["Skóre", "súčet výhier; víťaz berie celý bank (výhry všetkých). Remíza dvoch hráčov: každý má svoje; remíza na čele pri 3–4 hráčoch: bank sa delí"],
              ["Vstup", "1 VERSUS token + 10× max bet tieru; každý ďalší vstup v ten deň o 10× max bet viac, bez stropu; po dohraní sa nevracia"],
              ["VERSUS tokeny", `na začiatok 5, najviac ${VERSUS_TOKEN_MAX}; ` + TOKEN_SOURCES.map((s) => `${TOKEN_DROPS[s].label} ${Math.round(TOKEN_DROPS[s].chance * 100)} %`).concat(["priemerne 1 token na 2 Predpisy"]).join(", ")],
              ["HP", "800 × odmocnina z počtu kariet, duplikátov a kontrabandu, plus bonus manažéra; nezávisí od stávky"],
              ["Damage", "100 × odmocnina zo (sila karty / 1000) × (1 + 0,1 za každý nazbieraný symbol slotu), bez stropu; 9 kusov = +0,9×, 30 kusov = +3×; pri zásahu kusy slotu zhoria; nezávisí od stávky"],
              ["Liečenie", "len dopĺňa HP, nič nenásobí: " + HEAL_TABLE.map((r) => `${r.pct} % HP (${String(r.weight).replace(".", ",")} %)`).join(", ")],
              ["Odmeny", "po normálnom dohraní víťaz dostane 3 náhodné balíčky od lekárnika zadarmo, každý ďalší hráč náhodný kontraband ako z tiketu; pri remíze bez odmien"],
              ["Chyba hry / odchod súperov", "token aj kredit za vstup sa vrátia; pri 3–4 hráčoch kto vzdá, vypadne a jeho výhry ostávajú v banku"],
            ]}
          />
          <p className="man-p man-off">
            <b>Vo VERSUS je vypnuté:</b> kúpa 4KA TV, ZÁSAH (HLÁSENIE sa neplní), Cashback bonus KONTROLA · Ž-BOX · KOLESO (bar sa neplní, čakajúci bonus počká na koniec
            hry), daňové obdobie ±23 %, extra plechovka NEKONEČNA a tikety.
          </p>
        </Sec>

        <Sec id="nastavenia">
          <Facts
            rows={[
              [
                <span className="man-ico" key="v">
                  <Volume2 size={14} /> Zvuk
                </span>,
                "stlmí alebo zapne všetky zvuky",
              ],
              ["QUICK / TURBO", "rýchlejšie spiny; zapnutie jedného vypne druhé (Ž-BOX aj KOLESO v TURBO bežia asi 2× rýchlejšie)"],
              ["AUTO", `TIKET, 25, 50 alebo 100 spinov. TIKET (Tiket spin) točí sám, kým sa aktívny tiket neuzavrie ako úspešný alebo neúspešný, a hneď potom zastaví, do ďalšieho tiketu už netočí. Ak by ďalší spin mohol vytočiť kredit do sucha (po ňom by nezostalo na ďalší spin s tou istou stávkou), zastaví skôr. Bez aktívneho tiketu sa nespustí. Výhra a bonus AUTO len pozastavia, po odkliknutí pokračuje. ZÁSAH zostane na ručnom točení. Pod polovicou kreditu, jackpot a málo kreditu AUTO zastavia.`],
              [
                <span className="man-ico" key="s">
                  <SettingsIcon size={14} /> Nastavenia
                </span>,
                "cloudová záloha štatistík (predvolene vypnutá), vymazanie lokálnych štatistík, vysvetlenie Ž-BOXu a KOLESA zapnúť / vypnúť, obálky v KOLESE",
              ],
              ["Uloženie", "Nastavenia → Uloženie: prenos hry zo starého linku na parkizmus.vercel.app (starý link sa potom zamkne), a EXPORT a IMPORT kódom."],
              [
                <span className="man-ico" key="b">
                  <BarChart3 size={14} /> Štatistiky · <Trophy size={14} /> Rebríček
                </span>,
                "tvoja história hry a poradie hráčov",
              ],
            ]}
          />
          <p className="man-p">Hlasitosť jednotlivých zvukov a vlastné zvuky nastavuje správca hry; platia pre všetkých hráčov.</p>
          <p className="man-p pt-satire">
            Satira. Akákoľvek podobnosť s reálnymi doručovacími službami je zveličená pre zábavu. Všetky balíky, e-shopy a čísla zásielok v hre sú
            fiktívne a doručené včas.
          </p>
          <p className="man-p man-link">
            Link hry: <PrimaryLink />
          </p>
        </Sec>
        {desk && mine ? (
          <section className="man-sec man-bank" aria-label="Park Bank dnes">
            <div className="atm-desk in-info" aria-label="Dnešný counter automatu">
              <header>
                <span>PARK BANK</span>
                <b>DNES</b>
              </header>
              <p className="atm-kicker">COUNTER AUTOMATU · VŠETCI HRÁČI · klik na online nad AUTO</p>
              <dl>
                <div>
                  <dt>PRETOČENÉ</dt>
                  <dd>{formatMoney(desk.wagered)}</dd>
                  <dd className="atm-me">TY {formatMoney(mine.wagered)}</dd>
                </div>
                <div>
                  <dt>VÝHRY</dt>
                  <dd>{formatMoney(desk.paid)}</dd>
                  <dd className="atm-me">TY {formatMoney(mine.paid)}</dd>
                </div>
                <div>
                  <dt>MAX</dt>
                  <dd>{formatMoney(desk.best)}</dd>
                  <dd className="atm-me">TY {formatMoney(mine.best)}</dd>
                </div>
              </dl>
              <p className="atm-kicker atm-ticket-kicker">TIKETY · LEN TY · MIMO OBRATU</p>
              <dl className="atm-tickets">
                <div>
                  <dt>VYHRANÉ</dt>
                  <dd>{formatMoney(mine.ticketWon)}</dd>
                  <dd className="atm-me">zisk · výhra − vklad</dd>
                </div>
                <div>
                  <dt>PREHRANÉ</dt>
                  <dd className="is-loss">{formatMoney(mine.ticketLost)}</dd>
                  <dd className="atm-me">vklad nesplneného tiketu</dd>
                </div>
              </dl>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

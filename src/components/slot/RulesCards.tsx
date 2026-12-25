import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { deckTier, formatTierPowerK, tierPowerOnDisplayScale } from "@/lib/slot/deck";
import { getDeck, getServerDeck, subscribeDeck } from "@/lib/slot/deck-store";
import { tierPotLabel } from "@/lib/slot/tier-pots";
import { ticketLabel } from "@/lib/slot/ticket-names";
import { canSrc, PAY_SYMBOLS, FS_RETRIGGER, FS_RETRIGGER_SCATTERS, FS_SPINS, FS_TRIGGER_SCATTERS, MAX_WIN_X, SCATTER } from "@/lib/slot/symbols";
import { CARRY_CAP, ECHO_FRAC, LOCK_MAX } from "@/lib/slot/spectrum";
import { CAN_FACES, SPEKTRUM_RULES } from "@/lib/slot/spektrum-faces";
import { spekCanSrc } from "@/lib/slot/spektrum-art";
import { DECK_PACKS, DECK_PARTS, DECK_TIERS, DROP_RULES, PART_IDS, TOKEN } from "@/lib/slot/deck";
import { KONTRA_CAN_P } from "@/lib/slot/kontra-can";
import "./rules-cards.css";

/**
 * PRAVIDLÁ v kartách (ULT-34, 15. 12. 2026). Krátke riadky, ikona pri vysvetlení, podrobnosti až pod tým.
 * Každé číslo sa číta z kódu, ktorý popisuje (symbols, spectrum, spektrum-faces, deck, kontra-can).
 */

const pc = (v: number) => Math.round(v * 100) + " %";

function Card({ icon, title, tone, children }: { icon: ReactNode; title: string; tone?: "good" | "bad" | "gold" | "violet"; children: ReactNode }) {
  return (
    <article className={"rc-card" + (tone ? " is-" + tone : "")}>
      <span className="rc-ico" aria-hidden="true">
        {icon}
      </span>
      <div className="rc-body">
        <h4>{title}</h4>
        {children}
      </div>
    </article>
  );
}

/** Rýchly prehľad hry: 6 kariet, každá max 2 krátke riadky. */
export function RulesQuick() {
  return (
    <div className="rc-grid">
      <Card icon={<img src={PAY_SYMBOLS[0]!.src} alt="" />} title="VÝHRA">
        <p>8+ rovnakých symbolov kdekoľvek.</p>
      </Card>
      <Card icon={<b>↓</b>} title="TUMBLE">
        <p>Výherné zmiznú, nové spadnú. Kým je výhra.</p>
      </Card>
      <Card icon={<img src={canSrc(5)} alt="" />} title="PLECHOVKA">
        <p>Násobič. Platí len pri výhre spinu.</p>
      </Card>
      <Card icon={<img src={SCATTER.src} alt="" />} title="4KA TV" tone="gold">
        <p>
          {FS_TRIGGER_SCATTERS} scattery = {FS_SPINS} točení. {FS_RETRIGGER_SCATTERS} vo 4KA TV = +{FS_RETRIGGER}.
        </p>
      </Card>
      <Card icon={<b>⚑</b>} title="MAX WIN">
        <p>{MAX_WIN_X.toLocaleString("sk-SK")}× stávky. Ukončí 4KA TV.</p>
      </Card>
      <Card icon={<img src={TOKEN.src} alt="" />} title="ZOSTAVA" tone="violet">
        <p>Sila symbolov = tier = tvoja max stávka.</p>
      </Card>
    </div>
  );
}

/** SPEKTRUM: každá farba ako karta s ▲ DOBRÁ / ▼ ZLÁ stranou + 5 špeciálnych mechaník v jednom riadku. */
export function RulesSpektrum() {
  // ULT-112: najmenší pot sa volá podľa tieru Zostavy (1-KREDIT … 1-FTTB).
  const potDeck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const potLow = tierPotLabel(deckTier(potDeck).tier.index, "ulica", ticketLabel("ulica"));
  return (
    <>
      <p className="rc-lead">
        <b>{SPEKTRUM_RULES.odds}</b> {SPEKTRUM_RULES.where}
      </p>
      <div className="rc-cans">
        {CAN_FACES.map((f) => (
          <article key={f.id} className="rc-can" style={{ "--hex": f.hex } as CSSProperties}>
            <header>
              {spekCanSrc(f.id) ? <img src={spekCanSrc(f.id)!} alt="" /> : null}
              <h4>{f.color}</h4>
            </header>
            <div className="rc-face is-good">
              <em>▲ DOBRÁ</em>
              <b>{f.good.name}</b>
              <small>{f.good.does}</small>
            </div>
            <div className="rc-face is-bad">
              <em>▼ ZLÁ</em>
              <b>{f.bad.name}</b>
              <small>{f.bad.does}</small>
            </div>
          </article>
        ))}
      </div>
      <div className="rc-grid is-tight">
        <Card icon={<b>↺</b>} title="ODRAZ" tone="bad">
          <p>Svietiaca zlá strana: ďalšia plechovka dostane {pc(ECHO_FRAC)} jej účinku.</p>
        </Card>
        <Card icon={<b>◐</b>} title="ZRKADLO" tone="violet">
          <p>35 % plechovky (max +{CARRY_CAP}×) k súčtu najbližšej výhry.</p>
        </Card>
        <Card icon={<b>⛓</b>} title="REŤAZOVKA" tone="good">
          <p>Okolie na 1 symbol. 8+ vyplatí, tumble ide ďalej.</p>
        </Card>
        <Card icon={<b>⇢</b>} title={potLow} tone="gold">
          <p>PRÍPLATOK ▼ pošle výhru do potu {potLow}. Uvidíš, ako odletí.</p>
        </Card>
        <Card icon={<b>✦</b>} title="KOMBÁ">
          <p>{SPEKTRUM_RULES.combos}</p>
        </Card>
        <Card icon={<b>⏱</b>} title="ZÁMOK">
          <p>Plechovka drží náhodný počet spinov (1 až {LOCK_MAX}, najčastejšie krátko). Pri mŕtvom spine nerobí nič, pri výhre sa pripočíta ako bežná plechovka.</p>
        </Card>
      </div>
    </>
  );
}

/** 4KA TV: Kontraband nosič. */
export function RulesKontraCan() {
  return (
    <div className="rc-grid is-tight">
      <Card icon={<img src="/symbols/can-kontra.webp" alt="" />} title="KONTRABAND NOSIČ" tone="gold">
        <p>
          Obyčajná plechovka v 4KA TV: {pc(KONTRA_CAN_P)} šanca, že nesie kus. Pásková plechovka, kus v rohu.
        </p>
        <p className="rc-sub">Zoberieš ho len pri výhre spinu. Bez výhry prepadne.</p>
      </Card>
    </div>
  );
}

/** Tiket spin v 2 riadkoch. */
export function RulesTiketSpin() {
  return (
    <div className="rc-grid is-tight">
      <Card icon={<b>▶</b>} title="TIKET SPIN">
        <p>AUTO točí, kým tiket nie je úspešný alebo neúspešný.</p>
        <p className="rc-sub">Zastaví pred spinom, po ktorom by si nemal na ďalší. STOP TIKET kedykoľvek.</p>
      </Card>
    </div>
  );
}

/** Zostava: tiery a sila, Kontraband (kde padá), Jebalgin 400 (kde padá, na čo je), Exekúcia. */
export function RulesZostava() {
  const rulesDeck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const pr = DECK_PACKS.map((p) => p.price);
  const jeb: [string, number][] = [
    ["Tiket", DROP_RULES.ticket.tokenChance],
    ["KONTROLA", DROP_RULES.kontrola.tokenChance],
    ["KOLESO", DROP_RULES.koleso.tokenChance],
    ["Ž-BOX", DROP_RULES.zbox.tokenChance],
    ["ZÁSAH", DROP_RULES.zasah.tokenChance],
  ];
  return (
    <>
      <p className="rc-lead">
        <b>Sila</b> = súčet 9 symbolov v slotoch. Vyššia sila = vyšší tier = vyššia max stávka a výplata.
      </p>
      <div className="rc-tiers" role="table" aria-label="Tiery: sila a max stávka">
        {DECK_TIERS.map((t) => (
          <span key={t.id} role="row" className="rc-tier" style={{ "--tc": t.color, "--ti": t.ink } as CSSProperties}>
            <b role="cell">{t.name}</b>
            <small role="cell">sila {formatTierPowerK(tierPowerOnDisplayScale(t.minPower, rulesDeck))}</small>
            <i role="cell">{t.bet.toLocaleString("sk-SK")} €</i>
          </span>
        ))}
      </div>
      <h4 className="rc-h">KONTRABAND · odkiaľ padá</h4>
      <div className="rc-parts">
        {PART_IDS.map((id) => {
          const p = DECK_PARTS[id];
          return (
            <span key={id} className="rc-part">
              <img src={p.src} alt="" />
              <b>{p.name}</b>
              <small>{p.sourceNote}</small>
            </span>
          );
        })}
      </div>
      <p className="rc-sub">Každý splnený tiket: 1 kus (25 % šanca na 2.). V 4KA TV aj plechovka nosič.</p>
      <h4 className="rc-h">JEBALGIN 400 · kedy padá</h4>
      <div className="rc-grid is-tight">
        <Card icon={<img src={TOKEN.src} alt="" />} title="JEBALGIN 400" tone="bad">
          <p className="rc-chips">
            {jeb.map(([k, v]) => (
              <span key={k}>
                {k} <b>{v >= 1 ? "vždy" : pc(v)}</b>
              </span>
            ))}
          </p>
          <p className="rc-sub">
            Platíš ním balíčky ({Math.min(...pr)}–{Math.max(...pr)} ks): kusy Kontrabandu a šanca na blueprint.
          </p>
        </Card>
        <Card icon={<b>⚖</b>} title="EXEKÚCIA" tone="bad">
          <p>Kredit pod min. stávku: exekútor zoberie Kontraband, levely symbolov alebo Predpisy.</p>
          <p className="rc-sub">Dostaneš kredit na 200–600 spinov.</p>
        </Card>
      </div>
    </>
  );
}

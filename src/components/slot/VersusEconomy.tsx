import { VERSUS_T } from "@/lib/slot/versus-timing";
import { useEffect, useState, useSyncExternalStore } from "react";
import { deckTier } from "@/lib/slot/deck";
import { calcMachineHp, formatHp } from "@/lib/slot/duel-hp";
import { liveVersusHpMultiplier } from "@/lib/slot/manager-live";
import { getDeck, getServerDeck, subscribeDeck } from "@/lib/slot/deck-store";
import { formatMoney } from "@/lib/slot/format";
import { braDay, serverNow } from "@/lib/slot/server-day";
import { VERSUS_HEAL_ART, VERSUS_TOKEN_ICON, type HealTier } from "@/lib/slot/versus-assets";
import { HEAL_TABLE, HEAL_TIER_NAME, healHp, healTier } from "@/lib/slot/versus-combat";
import { TOKEN_DROPS, TOKEN_SOURCES, VERSUS_ENTRY_STEP, VERSUS_TOKEN_MAX, entryQuote, type EntryQuote } from "@/lib/slot/versus-tokens";
import { getServerWallet, getWallet, subscribeVersusFx, subscribeWallet, type VersusFx } from "@/lib/slot/versus-wallet";
import "./versus-economy.css";

export function useVersusQuote(): EntryQuote & { maxBet: number; maxHp: number } {
  const w = useSyncExternalStore(subscribeWallet, getWallet, getServerWallet);
  const deck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  // Otvorené lobby prepočíta cenu aj cez polnoc.
  const [, setDay] = useState(() => braDay(serverNow()));
  useEffect(() => {
    const id = window.setInterval(() => setDay(braDay(serverNow())), 15000);
    return () => window.clearInterval(id);
  }, []);
  const maxBet = deckTier(deck).tier.bet;
  const maxHp = deck === getServerDeck() ? calcMachineHp(deck).maxHp : calcMachineHp(deck).maxHp * liveVersusHpMultiplier();
  return { ...entryQuote(w, maxBet, braDay(serverNow())), maxBet, maxHp };
}

export function VersusTokenIcon({ size = 20 }: { size?: number }) {
  return <img className="vtok-ico" src={VERSUS_TOKEN_ICON} width={size} height={size} alt="" draggable={false} />;
}

const pct = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",") + " %";
const TIERS: HealTier[] = ["small", "medium", "large"];

/** Karta vstupu v lobby VERSUS: tokeny, cena dnešného vstupu a pravidlá. */
export function VersusEntryCard() {
  const q = useVersusQuote();
  return (
    <section className={"ventry" + (q.tokens < 1 ? " is-empty" : "")} aria-label="Vstup do VERSUS">
      <div className="ventry-top">
        <div className="ventry-tokens">
          <VersusTokenIcon size={34} />
          <div>
            <small>TOKENY</small>
            <b>{q.tokens}<i>/{VERSUS_TOKEN_MAX}</i></b>
          </div>
        </div>
        <div className="ventry-price">
          <small>{q.n}. VSTUP DNES</small>
          <b>{formatMoney(q.price)} <em>+ 1</em><VersusTokenIcon size={16} /></b>
        </div>
      </div>
      <div className="ventry-pips" aria-hidden="true">
        {Array.from({ length: VERSUS_TOKEN_MAX }, (_, i) => <i key={i} className={i < q.tokens ? "on" : ""} />)}
      </div>
      <p className="ventry-sub">{q.mult}× max bet {formatMoney(q.maxBet)} · ďalší vstup {formatMoney(q.nextPrice)}</p>
      <details className="ventry-more" open={q.tokens < 1}>
        <summary>{q.tokens < 1 ? "Kde získať tokeny" : "Tokeny, damage a liečenie"}</summary>
        <ul>
          {TOKEN_SOURCES.map((s) => <li key={s}><span>{TOKEN_DROPS[s].label}</span><b>{pct(TOKEN_DROPS[s].chance * 100)}</b></li>)}
        </ul>
        <p>Každý spadnutý Predpis dá 50 % šancu na VERSUS token. V priemere tak padne 1 token na každé 2 Predpisy.</p>
        <p>Každý ďalší vstup v ten deň stojí o {VERSUS_ENTRY_STEP}× max bet viac, bez stropu. O polnoci sa cena vráti na {VERSUS_ENTRY_STEP}×. Vstup sa po dohraní nevracia.</p>
        <p>HP rastie s veľkosťou zbierky a damage so silou karty. Stávka HP ani damage neovplyvňuje.</p>
        <p>Každý nazbieraný symbol pridá +0,1× damage bez stropu: 9 kusov = +0,9×, 30 kusov = +3×. Pri zásahu všetky zhoria. Liečivé symboly len dopĺňajú HP a nič nenásobia.</p>
        <div className="ventry-heals">
          {TIERS.map((t) => {
            const rows = HEAL_TABLE.filter((r) => r.tier === t);
            return (
              <div key={t}>
                <img src={VERSUS_HEAL_ART[t]} alt="" draggable={false} />
                <b>{HEAL_TIER_NAME[t]}</b>
                <span>+{formatHp(healHp(q.maxHp, rows[0]!.pct))}–{formatHp(healHp(q.maxHp, rows[2]!.pct))} HP</span>
                <small>{rows.map((r) => r.pct).join("/")} % HP</small>
                <small>šanca {pct(rows.reduce((a, r) => a + r.weight, 0))}</small>
              </div>
            );
          })}
        </div>
      </details>
    </section>
  );
}

/** Cena pri výzve. */
export function VersusChallengePrice() {
  const q = useVersusQuote();
  return <span className="vchal-price"><VersusTokenIcon size={14} /> 1 + {formatMoney(q.price)}</span>;
}

/** Plávajúce oznámenie: získaný token alebo liečenie. */
export function VersusFxToast() {
  const [fx, setFx] = useState<(VersusFx & { key: number }) | null>(null);
  useEffect(() => {
    let t = 0;
    let key = 0;
    const off = subscribeVersusFx((e) => {
      window.clearTimeout(t);
      setFx({ ...e, key: ++key });
      t = window.setTimeout(() => setFx(null), e.kind === "token" ? 3200 : VERSUS_T.heal);
    });
    return () => { off(); window.clearTimeout(t); };
  }, []);
  if (!fx) return null;
  if (fx.kind === "token") {
    return (
      <div key={fx.key} className="vfx is-token" role="status">
        <VersusTokenIcon size={36} />
        <div><b>+{fx.got} VERSUS TOKEN</b><small>{TOKEN_DROPS[fx.source].label} · {fx.total}/{VERSUS_TOKEN_MAX}</small></div>
      </div>
    );
  }
  return (
    <div key={fx.key} className={"vfx is-heal heal-" + healTier(fx.best)} role="status">
      <img src={VERSUS_HEAL_ART[healTier(fx.best)]} width={40} height={40} alt="" />
      <div><b>{fx.full ? "+0 HP" : "+" + formatHp(fx.hp) + " HP"}</b><small>{fx.full ? "Máš plné HP" : (fx.queued ? "Liečenie čaká na tvoj ťah" : "Liečenie") + " · " + fx.pct + " %"}</small></div>
    </div>
  );
}

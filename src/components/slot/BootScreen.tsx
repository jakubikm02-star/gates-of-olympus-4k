import { useState, useSyncExternalStore, type ReactNode } from "react";
import { deckDisplayPower, deckTier, formatTierPowerK } from "@/lib/slot/deck";
import { getDeck, getServerDeck, subscribeDeck } from "@/lib/slot/deck-store";
import { tierPotLabel } from "@/lib/slot/tier-pots";
import { ticketLabel } from "@/lib/slot/ticket-names";
import { AlertTriangle, BarChart3, Check, ChevronRight, Lock, RotateCcw, Siren, Sparkles, Swords, Ticket } from "lucide-react";
import type { BootSnapshot } from "@/lib/slot/preloader";
import { formatMB, SLOW_HINT } from "@/lib/slot/preload-plan";
import type { Standing } from "@/lib/slot/ranks";
import { WIN_POP_X } from "@/lib/slot/symbols";
import { POOL_ELIGIBLE_BET } from "@/lib/slot/jackpot";
import { RankFrame } from "./RankFrame";
import { AddToHome } from "./AddToHome";
import { BootPullCard, PrimaryLink } from "./SaveMove";

/**
 * Intro / loading screen. HRAŤ stays locked until the boot preloader (lib/slot/preloader.ts) has every
 * image, font, sound and the start data on the device; the bar is byte-based (MB of MB), with the slow-network
 * hint after 5 s and Skúsiť znova when a game file keeps failing.
 * Layout is pure CSS (boot-screen.css): stacked on phones, hero + side panel from 821 px.
 */

interface Feat {
  id: string;
  title: string;
  sub: string;
  icon: ReactNode;
}

const FEATS: readonly Feat[] = [
  { id: "tv", title: "4KA TV", sub: "Voľné točenia od 15 FS", icon: <img src="/symbols/tv4ka.png" alt="" decoding="async" /> },
  { id: "zasah", title: "ZÁSAH", sub: "Finančná správa ide po tebe", icon: <Siren size={20} strokeWidth={2.2} /> },
  { id: "kontrola", title: "KONTROLA", sub: "Cashback bonus · KONTROLA, Ž-BOX, KOLESO", icon: <img src="/symbols/park.svg" alt="" decoding="async" /> },
  { id: "jp", title: "JACKPOTY", sub: "4 poty cez lístok", icon: <img src="/symbols/fttb-stat.png?v=fttb3" alt="" decoding="async" /> },
  { id: "tikety", title: "TIKETY", sub: "Úlohy pri akomkoľvek kredite", icon: <Ticket size={20} strokeWidth={2.2} /> },
  { id: "duel", title: "DUEL", sub: "1 v 1 pri stole aj online · víťaz berie oboje", icon: <Swords size={20} strokeWidth={2.2} /> },
  { id: "massive", title: "MASÍVNA VÝHRA", sub: `Ceremónia od ${WIN_POP_X.massive}× stávky`, icon: <Sparkles size={20} strokeWidth={2.2} /> },
  { id: "stats", title: "ŠTATISTIKY", sub: "Celá tvoja história hry", icon: <BarChart3 size={20} strokeWidth={2.2} /> },
];

interface Props {
  ready: boolean;
  pct: number;
  snap: BootSnapshot | null;
  onRetry: () => void;
  onSkip: () => void;
  booting: boolean;
  rank: Standing;
  onStart: () => void;
  onNocna: () => void;
  nocnaPrice: number;
  nocnaBlock: string | null;
  onRank: () => void;
  onTransfer: () => void;
}

export function BootScreen({ ready, pct, snap, onRetry, onSkip, booting, rank, onStart, onRank, onTransfer }: Props) {
  // ULT-112: poty sa volajú podľa tieru Zostavy hráča.
  const potDeck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const potTier = deckTier(potDeck).tier.index;
  const potLo = tierPotLabel(potTier, "ulica", ticketLabel("ulica"));
  const potMid = tierPotLabel(potTier, "okres", ticketLabel("okres"));
  const potHi = tierPotLabel(potTier, "stat", ticketLabel("stat"));
  const [yard, setYard] = useState(false);
  const shown = ready ? 100 : Math.max(0, Math.min(100, Math.round(pct)));
  const failed = snap?.phase === "error";
  const prog = snap?.progress;
  const label = `${rank.name}${rank.roman ? ` ${rank.roman}` : ""}`;
  const into = rank.need > 0 ? Math.min(100, (rank.into / rank.need) * 100) : 100;
  return (
    <div className={`bs ${ready ? "is-ready" : ""}`}>
      <div className="bs-bg" aria-hidden="true" />
      <div className="bs-light" aria-hidden="true" />
      <div className="bs-hero" aria-hidden="true">
        <i className="bs-halo" />
        <div className="bs-emblem-stage">
          <img
            src="/intro-emblem-3d.webp"
            alt=""
            className="bs-emblem"
            width={512}
            height={512}
            fetchPriority="high"
            decoding="async"
          />
          <i className="bs-floor" />
        </div>
      </div>
      <AddToHome />

      <section className="bs-panel" aria-label="Ports of Parkizmus">
        <header className="bs-brand">
          <span className="bs-kicker">
            <i />
            PORTS <em>of</em>
            <i />
          </span>
          <h1 className="bs-logo" data-text="PARKIZMUS">
            <span>PARKIZMUS</span>
          </h1>
          <span className="bs-tag">6×5 · TUMBLE · NÁSOBIČE AŽ 500×</span>
          <PrimaryLink className="bs-link" />
        </header>

        <div className="bs-max">
          <span className="bs-max-k">VÝHRA AŽ</span>
          <b data-text="5 000×">5 000×</b>
          <span className="bs-max-k">STÁVKY</span>
        </div>

        <ul className="bs-feats">
          {FEATS.map((f) => (
            <li key={f.id} className={`bs-feat f-${f.id}`}>
              <span className="bs-ico">{f.icon}</span>
              <span className="bs-ft">
                <b>{f.title}</b>
                <small>{f.id === "jp" ? `4 poty cez lístok · ${potLo} od 1 €, ${potMid}–${potHi} od ${POOL_ELIGIBLE_BET}` : f.sub}</small>
              </span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="bs-rank"
          onClick={onRank}
          aria-label={`Tier zostavy · ${label}`}
          style={{ ["--rk" as string]: rank.color }}
        >
          <span className="bs-rank-ico">
            <RankFrame id={rank.id} division={rank.division} size={30} scale={1.5} />
          </span>
          <span className="bs-rank-txt">
            <small>ZOSTAVA · TVOJ TIER</small>
            <b>{label}</b>
            <i className="bs-rank-bar" aria-hidden="true">
              <i style={{ width: `${into}%` }} />
            </i>
          </span>
          <span className="bs-rank-rp">
            <b>{formatTierPowerK(deckDisplayPower(potDeck))}</b>
            <small>SILA</small>
          </span>
          <ChevronRight className="bs-rank-go" size={18} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div
          className={`bs-load ${failed ? "is-failed" : ""}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shown}
          aria-label="Načítanie hry"
          data-phase={snap?.phase ?? "list"}
        >
          <div className="bs-load-row">
            <span>
              {ready ? (
                <>
                  <Check size={13} strokeWidth={3} /> PRIPRAVENÉ
                </>
              ) : failed ? (
                <>
                  <AlertTriangle size={13} strokeWidth={2.6} /> CHÝBAJÚ SÚBORY
                </>
              ) : (
                "NAČÍTAVAM GARÁŽ"
              )}
            </span>
            <b>{shown} %</b>
          </div>
          <div className="bs-track">
            <i style={{ width: `${shown}%` }} />
          </div>
          {prog && !ready ? (
            <div className="bs-load-meta">
              <span>
                {formatMB(prog.loadedBytes)} / {formatMB(prog.totalBytes)}
              </span>
              <span>
                {prog.done} / {prog.total} súborov
              </span>
            </div>
          ) : null}
          {snap?.slow && !failed ? (
            <p className="bs-load-slow" role="status">
              {SLOW_HINT}
            </p>
          ) : null}
          {failed ? (
            <div className="bs-load-fail" role="alert">
              <p>{snap?.failMsg}</p>
              <button type="button" className="bs-retry" onClick={onRetry}>
                <RotateCcw size={15} strokeWidth={2.6} aria-hidden="true" /> SKÚSIŤ ZNOVA
              </button>
              {(snap?.rounds ?? 0) >= 2 ? (
                <button type="button" className="bs-skip" onClick={onSkip}>
                  Hrať bez chýbajúcich súborov
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="bs-modes" role="group" aria-label="Režim hry">
          <button type="button" className="bs-mode" disabled={!ready || booting} onClick={onStart}>
            <img src="/nocna/tiles/tile-klasicky-automat.webp" alt="Klasický automat" />
          </button>
          <button
            type="button"
            className="bs-mode is-night is-locked"
            onClick={() => setYard(true)}
            aria-describedby="ns-entry"
          >
            <img src="/nocna/tiles/tile-nocna-smena.webp" alt="" />
            <span className="bs-lock">
              <Lock size={22} strokeWidth={1.6} aria-hidden="true" />
              <b>UNDER CONSTRUCTION</b>
            </span>
          </button>
        </div>
        <p id="ns-entry" className="bs-fine">Nočná smena je zatvorená.</p>
        {yard ? (
          <div className="ns-yard" role="dialog" aria-modal="true" aria-label="Under construction">
            <div>
              <Lock size={26} strokeWidth={1.6} aria-hidden="true" />
              <b>UNDER CONSTRUCTION</b>
              <span>Nočná smena je zatvorená.</span>
              <button type="button" onClick={() => setYard(false)}>SPÄŤ</button>
            </div>
          </div>
        ) : null}

        <BootPullCard />

        <button type="button" className="bs-transfer" onClick={onTransfer}>
          Prenos uloženia
        </button>
      </section>
    </div>
  );
}

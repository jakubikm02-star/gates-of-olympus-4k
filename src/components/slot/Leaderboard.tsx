import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useBackStep } from "@/lib/slot/back-step";
import { publicId, putBoardPower, boardPowerSyncMissing, boardNickLabel, isAnonNick, type BoardRow } from "@/lib/slot/board-api";
import { formatDec, formatMoneyShort } from "@/lib/slot/format";
import { deckDisplayPower, deckPower, formatTierPowerK, starterDeck, tierForPower } from "@/lib/slot/deck";
import { getDeck, getServerDeck, subscribeDeck } from "@/lib/slot/deck-store";
import { readBestDeck, snapArtFor, snapNameFor, snapshotDeck, type DeckSnap } from "@/lib/slot/board-deck";
import { deskToday } from "@/lib/slot/desk-api";
import "./tier-hud.css";
import "./board-unit.css";
import { FitNick, RibbonTag, RibbonWatch } from "./RibbonBadge";
import { canSrc, equippedPayName, PAY_SYMBOLS, SCATTER, TICKETS, type PayId } from "@/lib/slot/symbols";
import { deckTier } from "@/lib/slot/deck";
import { tierPotLabel } from "@/lib/slot/tier-pots";
import { ticketLabel } from "@/lib/slot/ticket-names";
import { recipeSentence, type WinRecipe } from "@/lib/slot/win-recipe";
import { BOARD_KIND, boardMark, isPoolKind, type BoardKind, type BoardMark } from "@/lib/slot/win-label";
import { ZASAH } from "@/lib/slot/zasah";
import { BoardHub } from "./BoardHub";

/* ---------- 7-segment LED ---------- */

const SEGS: Record<string, string> = {
  "0": "abcdef",
  "1": "bc",
  "2": "abged",
  "3": "abgcd",
  "4": "fgbc",
  "5": "afgcd",
  "6": "afgedc",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcdfg",
  "-": "g",
  " ": "",
};

const T = 2.3;
function hSeg(x1: number, x2: number, y: number): string {
  const h = T / 2;
  return `${x1 + h},${y} ${x1 + T},${y - h} ${x2 - T},${y - h} ${x2 - h},${y} ${x2 - T},${y + h} ${x1 + T},${y + h}`;
}
function vSeg(x: number, y1: number, y2: number): string {
  const h = T / 2;
  return `${x},${y1 + h} ${x + h},${y1 + T} ${x + h},${y2 - T} ${x},${y2 - h} ${x - h},${y2 - T} ${x - h},${y1 + T}`;
}
const SEG_PTS: Record<string, string> = {
  a: hSeg(2.4, 11.6, 2),
  g: hSeg(2.4, 11.6, 12),
  d: hSeg(2.4, 11.6, 22),
  f: vSeg(2, 2.4, 11.6),
  b: vSeg(12, 2.4, 11.6),
  e: vSeg(2, 12.4, 21.6),
  c: vSeg(12, 12.4, 21.6),
};
const DIGIT_W = 15;
const GAP_W = 5;

/** Splits "1 334 550" / "25,59" into glyphs; "," is the lit decimal point of the digit before it. */
function glyphs(text: string): { ch: string; dp: boolean; gap: boolean }[] {
  const out: { ch: string; dp: boolean; gap: boolean }[] = [];
  for (const ch of text) {
    if (ch === "," || ch === ".") {
      if (out.length) out[out.length - 1].dp = true;
    } else if (ch === "\u2009") {
      out.push({ ch: "", dp: false, gap: true });
    } else out.push({ ch, dp: false, gap: false });
  }
  return out;
}

/** Fixed window like a price board: 7 digits + 2 group gaps; unused places stay as dark "8"s. */
const WINDOW_W = 7 * DIGIT_W + 2 * GAP_W;

export function SegLed({ text, label, size = "lg" }: { text: string; label?: string; size?: "lg" | "sm" }) {
  const gl = glyphs(text);
  const contentW = gl.reduce((w, g) => w + (g.gap ? GAP_W : DIGIT_W), 0);
  const total = Math.max(WINDOW_W, contentW);
  const lead = Math.floor((total - contentW) / DIGIT_W);
  const pad = Array.from({ length: lead }, () => ({ ch: " ", dp: false, gap: false }));
  let x = total - contentW - lead * DIGIT_W;
  const parts = [...pad, ...gl].map((g, i) => {
    const at = x;
    x += g.gap ? GAP_W : DIGIT_W;
    if (g.gap) return null;
    const on = SEGS[g.ch] ?? "";
    return (
      <g key={i} transform={`translate(${at} 0) skewX(-7) translate(1.6 0)`}>
        {Object.entries(SEG_PTS).map(([k, pts]) => (
          <polygon key={k} points={pts} className={on.includes(k) ? "seg-on" : "seg-off"} />
        ))}
        <circle cx={14} cy={22} r={1.25} className={g.dp ? "seg-on" : "seg-off"} />
      </g>
    );
  });
  return (
    <svg
      className={`seg seg-${size}`}
      viewBox={`-1 -1 ${total + 2} 26`}
      style={{ aspectRatio: `${total + 2} / 26`, width: `calc(var(--seg-h, 34px) * ${((total + 2) / 26).toFixed(4)})` }}
      role="img"
      aria-label={label ?? text}
    >
      {parts}
    </svg>
  );
}

const THIN = "\u2009";
/** Price-board style: small wins keep 2 decimals like fuel (25,59), big ones are grouped (1 334 550). */
function ledText(n: number): string {
  const v = Math.max(0, n);
  if (v < 1000 && Math.round(v * 100) % 100 !== 0) return v.toFixed(2).replace(".", ",");
  const s = String(Math.round(v));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, THIN);
}

/** ULT-116: bilancia so znamienkom pre LED (mínus je segment „-“; plus sa kreslí vedľa číslic). */
function ledSigned(n: number): string {
  return (n < 0 ? "-" : "") + ledText(Math.abs(n));
}

/** ULT-119 náhľad: STAVENÉ / VYHRANÉ od 1 000 000 skrátené („62M“, „21.9M“); CSS ukáže skrátený tvar len na 820×1180 a telefóne na šírku, kde sa čísla prekrývajú. */
const SHORT_FROM: 1_000_000 | 100_000 = 1_000_000;
function metaAmount(n: number): string {
  const v = Math.max(0, n);
  if (v >= 999_995 || (SHORT_FROM === 100_000 && v >= 100_000)) return formatMoneyShort(v, SHORT_FROM);
  return plain(v);
}

function plain(n: number): string {
  return Math.round(n).toLocaleString("sk-SK");
}

function stakeText(n: number): string {
  return n.toLocaleString("sk-SK", { maximumFractionDigits: 2 });
}

/* ---------- recipe strip ---------- */

const PAY_BY_ID = new Map(PAY_SYMBOLS.map((s) => [s.id, s]));
const payLabel = (id: PayId) => (PAY_BY_ID.has(id) ? equippedPayName(id) : id);

function ModeIcon({ mode }: { mode: BoardKind }) {
  // Small inline glyphs, drawn here so they match the board ink.
  if (mode === "base")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2" y="4" width="16" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7.3 4v12M12.7 4v12" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  if (mode === "fs")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="4.5" width="15" height="10" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7 17.5h6M10 14.5v3M8.6 7.4l3.4 2.1-3.4 2.1z" stroke="currentColor" strokeWidth="1.3" fill="currentColor" strokeLinejoin="round" />
      </svg>
    );
  if (mode === "buy")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M2.5 4h2.6l2 8.6h8.4l1.8-6H6.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="8.4" cy="15.8" r="1.4" fill="currentColor" />
        <circle cx="14.2" cy="15.8" r="1.4" fill="currentColor" />
      </svg>
    );
  if (mode === "zasah")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="10" cy="10" r="2.2" fill="currentColor" />
        <path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  if (mode === "duel")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 3l9 9M17 3l-9 9M5.5 14.5l-2 2M14.5 14.5l2 2M4 11l5 5M16 11l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  if (mode === "kontrola")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12.3 12.3 17.5 17.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  if (mode === "zbox")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="2.5" width="15" height="15" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M2.5 10h15M10 2.5v15" stroke="currentColor" strokeWidth="1.3" />
        <rect x="11.6" y="11.6" width="4.4" height="4.4" fill="currentColor" />
      </svg>
    );
  if (mode === "koleso")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10.5" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 3.5v14M3 10.5h14M5 5.5l10 10M15 5.5l-10 10" stroke="currentColor" strokeWidth="1" />
        <path d="M8 1h4l-2 3z" fill="currentColor" />
      </svg>
    );
  if (mode === "unknown")
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7.6 7.6a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.6v.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="14.6" r="1" fill="currentColor" />
      </svg>
    );
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M10 7v6M7 10h6" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function Icon({ src, alt, badge, title }: { src: string; alt: string; badge?: string; title?: string }) {
  return (
    <span className="fb-ico" title={title ?? alt}>
      <img src={src} alt={alt} loading="lazy" draggable={false} />
      {badge ? <b>{badge}</b> : null}
    </span>
  );
}

function Can({ value }: { value: number }) {
  return (
    <span className="fb-ico fb-can" title={`Plechovka ${value}×`}>
      <img src={canSrc(value)} alt={`plechovka ${value}×`} loading="lazy" draggable={false} />
      <b>{value}×</b>
    </span>
  );
}

/** Falling block onto a settled row: reads as "symbols dropping in", not as a download arrow. */
function CascadeIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M8.2 1.2v2.2M11.8 1.2v2.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.6" />
      <rect x="6.5" y="5" width="7" height="5.6" rx="1.4" fill="currentColor" />
      <rect x="1.8" y="12.6" width="7" height="5.6" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="11.2" y="12.6" width="7" height="5.6" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function CascadeChip({ n }: { n: number }) {
  return (
    <span className="fb-chip is-cascade" title={`${n} TUMBLE · koľkokrát po výhre spadli nové symboly`}>
      <CascadeIcon />
      <b>{n}</b>
      {" "}
      TUMBLE
    </span>
  );
}

function ModeChip({ mark, ante }: { mark: BoardMark; ante?: boolean }) {
  return (
    <>
      <span className={`fb-mode is-${mark.kind}`} title={BOARD_KIND[mark.kind].title}>
        <ModeIcon mode={mark.kind} />
        {BOARD_KIND[mark.kind].label}
        {ante ? <i>ANTE</i> : null}
      </span>
      {mark.gold ? (
        <span className="fb-chip is-gold" title="ZLATÝ BONUS: prvý bonus z lišty v ten deň">
          ZLATÝ BONUS
        </span>
      ) : null}
      {mark.massive ? (
        <span className="fb-chip is-massive" title="MASÍVNA VÝHRA: 250× stávky a viac">
          MASÍVNA
        </span>
      ) : null}
    </>
  );
}

function markSentence(mark: BoardMark): string {
  const bits = [BOARD_KIND[mark.kind].title];
  if (mark.gold) bits.push("ZLATÝ BONUS");
  if (mark.massive) bits.push("MASÍVNA VÝHRA");
  return bits.join(", ") + ".";
}

export function RecipeStrip({
  recipe,
  how = "",
  best = 0,
  stake = 0,
  deck = null,
}: {
  recipe: WinRecipe | null;
  how?: string;
  best?: number;
  stake?: number;
  /** ULT-35: Zostava hráča v čase najväčšej výhry; ak je, symboly sa ukážu tak, ako ich hráč naozaj mal. */
  deck?: DeckSnap | null;
}) {
  // ULT-112: jackpotový lístok sa v rebríčku volá podľa tieru Zostavy diváka, ako panel potov.
  const potDeck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const potTier = deckTier(potDeck).tier.index;
  const potName = (id: PayId | string) => tierPotLabel(potTier, id as "ulica", ticketLabel(id as "ulica"));
  const mark = boardMark(how, recipe, best, stake);
  if (!recipe && mark.kind === "unknown") {
    return (
      <div className="fb-recipe is-empty" aria-label="Spôsob výhry nie je zaznamenaný">
        <span className="fb-mode is-unknown">
          <ModeIcon mode="unknown" />
          bez záznamu
        </span>
        <small>Detail sa ukladá až od novej verzie.</small>
      </div>
    );
  }
  if (!recipe) {
    // KONTROLA / Ž-BOX / KOLESO / ZLATÝ BONUS: the server keeps no recipe for these, the text says enough.
    return (
      <div className="fb-recipe" aria-label={markSentence(mark)}>
        <ModeChip mark={mark} />
      </div>
    );
  }
  const r = recipe;
  const showFs = r.mode === "fs" || r.mode === "buy";
  return (
    <div className="fb-recipe" aria-label={`${recipeSentence(r, payLabel)}${mark.kind !== r.mode || mark.gold || mark.massive ? ` ${markSentence(mark)}` : ""}`}>
      <ModeChip mark={mark} ante={r.ante} />
      {r.mode === "ticket" && r.ticket ? (
        <>
          <span className="fb-ico fb-ticket" title={`Parkovací lístok ${potName(r.ticket)} (jackpot)`}>
            <img src={TICKETS[r.ticket].src} alt={`lístok ${potName(r.ticket)}`} loading="lazy" draggable={false} />
          </span>
          <span className="fb-chip">
            <b>{potName(r.ticket)}</b> jackpot
          </span>
        </>
      ) : null}
      {r.scatters ? <Icon src={SCATTER.src} alt={`${r.scatters}× ${SCATTER.name}`} badge={`${r.scatters}×`} title={`${r.scatters}× ${SCATTER.name}`} /> : null}
      {showFs && r.spins ? (
        <span className="fb-chip" title="odohrané točenia 4KA TV">
          <b>{r.spins}</b> FS{r.extra ? <em>+{r.extra}</em> : null}
        </span>
      ) : null}
      {r.pays.map((p) => (
        <Icon
          key={p.id}
          src={snapArtFor(deck, p.id) ?? PAY_BY_ID.get(p.id)?.src ?? ""}
          alt={snapNameFor(deck, p.id) ?? payLabel(p.id)}
          badge={r.legacy ? undefined : `${p.n}×`}
          title={r.legacy ? (snapNameFor(deck, p.id) ?? payLabel(p.id)) : `${p.n}× ${snapNameFor(deck, p.id) ?? payLabel(p.id)}`}
        />
      ))}
      {r.cans?.slice(0, showFs ? 3 : 4).map((c, i) => <Can key={`${c}-${i}`} value={c} />)}
      {r.cans && r.cans.length > (showFs ? 3 : 4) ? <span className="fb-chip is-more">+{r.cans.length - (showFs ? 3 : 4)}</span> : null}
      {r.mult ? (
        <span className="fb-chip is-mult" title={showFs ? "celkový násobič na konci 4KA TV" : "násobič výhry"}>
          {showFs ? "Σ" : "×"} <b>{r.mult}×</b>
        </span>
      ) : null}
      {r.tumbles ? <CascadeChip n={r.tumbles} /> : null}
      {r.vs ? (
        <span className="fb-chip">
          <b>{plain(r.vs[0])}</b>:<b>{plain(r.vs[1])}</b>
        </span>
      ) : null}
      {r.mod ? <span className={`fb-chip ${r.mod > 1 ? "is-bonus" : "is-tax"}`}>{r.mod > 1 ? `BONUS ${r.mod}×` : `DAŇ ${r.mod}×`}</span> : null}
      {r.legacy ? (
        <span className="fb-chip is-legacy" title="Prečítané zo starého textového zápisu: bez počtov symbolov a plechoviek">
          starý zápis
        </span>
      ) : null}
    </div>
  );
}

/* ---------- board ---------- */

/** Najnižšia možná sila: štartovacia zostava 9/9 KREDIT. Server uloží 0, kým hráč silu nepošle → „—“. */
const MIN_DECK_POWER = Math.max(1, Math.round(deckPower(starterDeck())));

/** Tier + Sila hráča. Vlastný riadok = živá Zostava; cudzí = hodnota zo servera (ak ju pošle), inak „—“. */
function TierChip({ row, mine }: { row: BoardRow; mine: boolean }) {
  const deck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const serverPower = row.power !== null && row.power >= MIN_DECK_POWER ? row.power : null;
  const power = mine ? Math.round(deckPower(deck)) : serverPower;
  if (power === null) {
    return (
      <div className="fb-tier is-unknown" title="Tier a sila ostatných hráčov sa zatiaľ na tabuľu neposielajú">
        <b>TIER</b>
        <em>—</em>
      </div>
    );
  }
  const tier = tierForPower(power);
  // Text sily na škále zobrazenej sily symbolov. Tier sa ďalej určuje z internej sily.
  // Cudzí riadok pozná len uloženú internú silu (bez zostavy), preto sa prepočíta pomerom vlastnej Zostavy.
  const shown = mine ? deckDisplayPower(deck) : Math.round((power * deckDisplayPower(deck)) / Math.max(1, deckPower(deck)));
  return (
    <div className="fb-tier" style={{ "--tb": tier.color, "--tb-ink": tier.ink } as CSSProperties} title={`Tier ${tier.name} · sila Zostavy ${formatTierPowerK(shown)}`}>
      <b>{tier.name}</b>
      <em>Sila {formatTierPowerK(shown)}</em>
    </div>
  );
}

/**
 * ULT-35: snímka Zostavy pre riadok. Server (ak raz pošle best_recipe.deck) má prednosť.
 * Vlastný riadok: lokálna snímka z času denného maxima; ak chýba (staršia výhra), aktuálna Zostava.
 * Cudzí riadok bez dát zo servera: null → pôvodný art ako doteraz.
 */
function deckFor(row: BoardRow, mine: boolean, scope: "today" | "all" = "today"): DeckSnap | null {
  if (row.deck) return row.deck;
  // lokálna snímka platí len pre dnešný deň; CELKOVO môže byť maximum z iného dňa → aktuálna Zostava
  if (!mine) return null;
  if (scope !== "today") return snapshotDeck(getDeck());
  return readBestDeck(deskToday()) ?? snapshotDeck(getDeck());
}

function Grade({
  row,
  rank,
  mine,
  scope = "today",
  balance,
}: {
  row: BoardRow;
  rank: number;
  mine: boolean;
  scope?: "today" | "all";
  /** ULT-116: DO VÝPLATY ĎALEKO – LED ukazuje týždennú bilanciu (všetky zisky − všetky výdavky kreditu) namiesto najväčšej výhry. */
  balance?: { value: number; side: "plus" | "minus" };
}) {
  const rawX = row.stake > 0 && row.best > 0 ? row.best / row.stake : 0;
  // A slot round tops out at 5000x (x1.23 bonus). Above that the stored stake is wrong — old clients saved
  // a stale bet for base-game wins — so don't print a fake multiple.
  const pool = isPoolKind(boardMark(row.how, row.recipe).kind);
  const badStake = rawX > 6200 && !pool;
  const x = badStake ? 0 : rawX;
  return (
    <li
      className={`fb-row ${mine ? "is-me" : ""} ${rank <= 3 ? `is-top is-top${rank}` : ""}${balance ? ` fb-bal-row is-${balance.side}` : ""}`}
    >
      <div className="fb-grade">
        <span className="fb-rank" aria-label={`${rank}. miesto`}>
          {rank}
        </span>
        <span className="rib-who">
          <FitNick className={`fb-nick${isAnonNick(row.nick) ? " is-anon" : ""}`} nick={boardNickLabel(row.nick)} />
          <RibbonTag playerId={row.id} nick={row.nick} mine={mine} size={18} />
        </span>
        {mine ? <em className="fb-me">TY</em> : null}
        <div className="fb-tierline">
          <TierChip row={row} mine={mine} />
        </div>
      </div>
      {balance ? (
        <div className={`fb-price fb-bal is-${balance.side}`}>
          {balance.value > 0 ? (
            <span className="fb-bal-sign" aria-hidden="true">
              +
            </span>
          ) : null}
          <SegLed
            text={ledSigned(balance.value)}
            label={`Bilancia týždňa ${balance.value > 0 ? "plus" : balance.value < 0 ? "mínus" : ""} ${plain(Math.abs(balance.value))}`}
          />
          <span className="fb-unit">bilancia</span>
        </div>
      ) : (
        <div className="fb-price">
          <SegLed text={row.best > 0 ? ledText(row.best) : "-"} label={`Najväčšia výhra ${plain(row.best)}`} />
          <span className="fb-unit">kredit</span>
        </div>
      )}
      {row.best > 0 ? <RecipeStrip recipe={row.recipe} how={row.how} best={row.best} stake={row.stake} deck={deckFor(row, mine, scope)} /> : <RecipeStrip recipe={null} />}
      <dl className="fb-meta">
        <div title={badStake ? "Starý záznam: stávka sa pri tejto výhre uložila chybne" : "Stávka na spin, pri ktorom padla najväčšia výhra"}>
          <dt>stávka</dt>
          <dd>{badStake ? "?" : row.stake > 0 ? stakeText(row.stake) : "—"}</dd>
        </div>
        <div title="Najväčšia výhra delená stávkou">
          <dt>× stávky</dt>
          <dd>{x > 0 ? `${x >= 100 ? plain(x) : formatDec(x)}×` : "—"}</dd>
        </div>
        <div title="Koľko kreditu hráč spolu stavil">
          <dt>stavené</dt>
          <dd>{plain(row.wagered) !== metaAmount(row.wagered) ? (<><span className="fb-amt-full">{plain(row.wagered)}</span><span className="fb-amt-short" aria-hidden="true">{metaAmount(row.wagered)}</span></>) : plain(row.wagered)}</dd>
        </div>
        <div title="Koľko kreditu hráč spolu vyhral">
          <dt>vyhrané</dt>
          <dd>{plain(row.paid) !== metaAmount(row.paid) ? (<><span className="fb-amt-full">{plain(row.paid)}</span><span className="fb-amt-short" aria-hidden="true">{metaAmount(row.paid)}</span></>) : plain(row.paid)}</dd>
        </div>
      </dl>
    </li>
  );
}

export function PriceBoard({
  rows,
  scope,
  onScope,
  isMine,
  note,
  sample,
}: {
  rows: BoardRow[];
  scope: "today" | "all";
  onScope: (s: "today" | "all") => void;
  isMine: (row: BoardRow) => boolean;
  note?: string;
  sample?: boolean;
}) {
  return (
    <div className="fb-pylon">
      <div className="fb-cap">
        <span className="fb-mark" aria-hidden="true">
          <i />
        </span>
        <div className="fb-title">
          <strong>CENNÍK VÝHIER</strong>
          <span>Ports of Parkizmus · najväčšia výhra</span>
        </div>
      </div>
      {sample ? <p className="fb-sample">UKÁŽKA · vymyslené vzorové dáta, nie skutočná tabuľa</p> : null}
      <div className="fb-tabs" role="tablist" aria-label="Obdobie">
        <button type="button" role="tab" aria-selected={scope === "today"} className={scope === "today" ? "on" : ""} onClick={() => onScope("today")}>
          DNES
        </button>
        <button type="button" role="tab" aria-selected={scope === "all"} className={scope === "all" ? "on" : ""} onClick={() => onScope("all")}>
          CELKOVO
        </button>
      </div>
      {note ? <p className="fb-note">{note}</p> : null}
      <ol className="fb-list">
        {rows.map((row, i) => (
          <Grade key={row.id || row.nick} row={row} rank={i + 1} mine={isMine(row)} scope={scope} />
        ))}
      </ol>
      <details className="fb-legend">
        <summary>AKO ČÍTAŤ RIADOK</summary>
        <ul>
          <li>
            <Icon src={PAY_SYMBOLS[8].src} alt="symbol" badge="12×" />
            <span>symbol, ktorý platil · koľko kusov naraz</span>
          </li>
          <li>
            <Can value={50} />
            <span>plechovka = násobič, ktorý padol s výhrou</span>
          </li>
          <li>
            <span className="fb-chip is-mult">
              Σ <b>64×</b>
            </span>
            <span>celkový násobič na konci 4KA TV</span>
          </li>
          <li>
            <Icon src={SCATTER.src} alt={SCATTER.name} badge="4×" />
            <span>4KA TV, ktoré otvorili točenia</span>
          </li>
          <li>
            <span className="fb-chip">
              <b>20</b> FS<em>+5</em>
            </span>
            <span>odohrané točenia 4KA TV · z toho navyše</span>
          </li>
          <li>
            <CascadeChip n={3} />
            <span>koľkokrát po výhre spadli nové symboly (TUMBLE) · pri 4KA TV súčet za všetky točenia</span>
          </li>
          <li>
            <span className="fb-mode is-zasah">
              <ModeIcon mode="zasah" />
              ZÁSAH
            </span>
            <span>výhra počas ZÁSAHU (bonus {String(ZASAH.BOOST).replace(".", ",")}×)</span>
          </li>
          <li>
            <span className="fb-mode is-buy">
              <ModeIcon mode="buy" />
              KÚPA
            </span>
            <span>4KA TV kúpená tlačidlom KÚPIŤ</span>
          </li>
          <li>
            <span className="fb-mode is-koleso">
              <ModeIcon mode="koleso" />
              KOLESO
            </span>
            <span>výhra z bonusu z lišty: KONTROLA, Ž-BOX alebo KOLESO · ZLATÝ BONUS = prvý bonus dňa</span>
          </li>
          <li>
            <span className="fb-mode is-ticket">
              <ModeIcon mode="ticket" />
              LÍSTOK
            </span>
            <span>jackpot z parkovacieho lístka (pot podľa tvojho tieru)</span>
          </li>
          <li>
            <span className="fb-mode is-duel">
              <ModeIcon mode="duel" />
              VERSUS
            </span>
            <span>výhra vo VERSUS, skóre ty : najlepší súper</span>
          </li>
          <li>
            <span className="fb-meta-key">stávka · × stávky</span>
            <span>stávka pri výhre a koľkonásobok to bol</span>
          </li>
        </ul>
      </details>
      <p className="fb-foot">Spôsob výhry hlási hra z tvojho zariadenia. Server kontroluje rozsahy, nie samotný spin.</p>
    </div>
  );
}

/* ---------- ULT-116: nové kategórie v dizajne tabule LEGACY ---------- */

export interface EraBoardRow extends BoardRow {
  balance: number;
}

function eraAsBoard(r: EraBoardRow): BoardRow {
  return r;
}


function FoldedEraInfo({ lead, note }: { lead?: string; note?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="fb-era-info">
      <button
        type="button"
        className={"fb-era-info-btn" + (open ? " is-open" : "")}
        aria-label={open ? "Skryť vysvetlenie bilancie" : "Zobraziť vysvetlenie bilancie"}
        aria-expanded={open}
        aria-controls="fb-era-info-text"
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">i</span>
      </button>
      {open ? (
        <div id="fb-era-info-text">
          {lead ? <p className="fb-note fb-era-lead">{lead}</p> : null}
          {note ? <p className="fb-note">{note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Tabuľa čerpacej stanice pre ALL TIME HIGH, WEEKLY a DO VÝPLATY ĎALEKO.
 * Používa tie isté časti ako LEGACY (fb-pylon, hlavička, Grade s LED, tierom, receptom a spodnými údajmi).
 */
export function EraPriceBoard({
  subtitle,
  lead,
  foldLead,
  sample,
  note,
  isMine,
  rows,
  balance,
  scope = "all",
  empty = "Zatiaľ tu nie je žiadna výhra. Prvý záznam môže byť tvoj.",
}: {
  /** ULT-190: denná tabuľa použije scope "today" (vlastná snímka Zostavy z dnešného maxima). */
  scope?: "today" | "all";
  subtitle: string;
  lead?: string;
  /** ULT-144: dlhý text DO VÝPLATY ĎALEKO je predvolene skrytý pod ikonou info. */
  foldLead?: boolean;
  sample?: boolean;
  note?: string;
  isMine: (row: BoardRow) => boolean;
  rows?: EraBoardRow[];
  balance?: { plus: EraBoardRow[]; minus: EraBoardRow[] };
  empty?: string;
}) {
  const legend = (
    <>
      <details className="fb-legend">
        <summary>AKO ČÍTAŤ RIADOK</summary>
        <ul>
          <li>
            <Icon src={PAY_SYMBOLS[8].src} alt="symbol" badge="12×" />
            <span>symbol, ktorý platil · koľko kusov naraz</span>
          </li>
          <li>
            <Can value={50} />
            <span>plechovka = násobič, ktorý padol s výhrou</span>
          </li>
          <li>
            <span className="fb-chip is-mult">
              Σ <b>64×</b>
            </span>
            <span>celkový násobič na konci 4KA TV</span>
          </li>
          <li>
            <Icon src={SCATTER.src} alt={SCATTER.name} badge="4×" />
            <span>4KA TV, ktoré otvorili točenia</span>
          </li>
          <li>
            <span className="fb-chip">
              <b>20</b> FS<em>+5</em>
            </span>
            <span>odohrané točenia 4KA TV · z toho navyše</span>
          </li>
          <li>
            <CascadeChip n={3} />
            <span>koľkokrát po výhre spadli nové symboly (TUMBLE) · pri 4KA TV súčet za všetky točenia</span>
          </li>
          <li>
            <span className="fb-mode is-zasah">
              <ModeIcon mode="zasah" />
              ZÁSAH
            </span>
            <span>výhra počas ZÁSAHU (bonus {String(ZASAH.BOOST).replace(".", ",")}×)</span>
          </li>
<li>
            <span className="fb-mode is-buy">
              <ModeIcon mode="buy" />
              KÚPA
            </span>
            <span>4KA TV kúpená tlačidlom KÚPIŤ</span>
          </li>
          <li>
            <span className="fb-mode is-koleso">
              <ModeIcon mode="koleso" />
              KOLESO
            </span>
            <span>výhra z bonusu z lišty: KONTROLA, Ž-BOX alebo KOLESO · ZLATÝ BONUS = prvý bonus dňa</span>
          </li>
          <li>
            <span className="fb-mode is-ticket">
              <ModeIcon mode="ticket" />
              LÍSTOK
            </span>
            <span>jackpot z parkovacieho lístka (pot podľa tvojho tieru)</span>
          </li>
          <li>
            <span className="fb-mode is-duel">
              <ModeIcon mode="duel" />
              VERSUS
            </span>
            <span>výhra vo VERSUS, skóre ty : najlepší súper</span>
          </li>
                    <li>
            <span className="fb-meta-key">stávka · × stávky</span>
            <span>stávka pri najväčšej výhre obdobia a koľkonásobok to bol</span>
          </li>
          {balance ? (
            <li>
              <span className="fb-meta-key">+ / −</span>
              <span>bilancia týždňa = vyhrané − stavené a ostatné pohyby kreditu od pondelka; podrobnosti sú pod ikonou i; + je v pluse, − v mínuse</span>
            </li>
          ) : null}
        </ul>
      </details>
      <p className="fb-foot">Spôsob výhry hlási hra z tvojho zariadenia. Server kontroluje rozsahy, nie samotný spin.</p>
    </>
  );
  return (
    <div className={`fb-pylon fb-era${balance ? " is-balance" : ""}`}>
      <div className="fb-cap">
        <span className="fb-mark" aria-hidden="true">
          <i />
        </span>
        <div className="fb-title">
          <strong>CENNÍK VÝHIER</strong>
          <span>{subtitle}</span>
        </div>
      </div>
      {sample ? <p className="fb-sample">UKÁŽKA · vzoroví hráči z tutoriálu</p> : null}
      {foldLead && (lead || note) ? <FoldedEraInfo lead={lead} note={note} /> : null}
      {!foldLead && lead ? <p className="fb-note fb-era-lead">{lead}</p> : null}
      {!foldLead && note ? <p className="fb-note">{note}</p> : null}
      {balance ? (
        <>
          {(
            [
              ["plus", "▲ TOP PLUS", balance.plus, "Tento týždeň zatiaľ nikto nie je v pluse."],
              ["minus", "▼ TOP MÍNUS", balance.minus, "Tento týždeň zatiaľ nikto nie je v mínuse."],
            ] as const
          ).map(([side, label, list, emptyText]) => (
            <section key={side} className={`fb-era-side is-${side}`} aria-label={label.replace(/^\S+\s/, "")}>
              <h4 className={`fb-era-side-head is-${side}`}>
                <span>{label}</span>
                <small>{side === "plus" ? "zisky väčšie než výdavky" : "výdavky väčšie než zisky"}</small>
              </h4>
              {list.length ? (
                <ol className="fb-list">
                  {list.slice(0, 10).map((row, i) => (
                    <Grade
                      key={row.id || row.nick}
                      row={eraAsBoard(row)}
                      rank={i + 1}
                      mine={isMine(row)}
                      scope={scope}
                      balance={{ value: row.balance, side }}
                    />
                  ))}
                </ol>
              ) : (
                <p className="fb-note">{emptyText}</p>
              )}
            </section>
          ))}
        </>
      ) : rows && rows.length ? (
        <ol className="fb-list">
          {rows.slice(0, 40).map((row, i) => (
            <Grade key={row.id || row.nick} row={eraAsBoard(row)} rank={i + 1} mine={isMine(row)} scope={scope} />
          ))}
        </ol>
      ) : (
        <p className="fb-note">{empty}</p>
      )}
      {legend}
    </div>
  );
}

export function NickAsk({
  onSave,
  onSkip,
}: {
  onSave: (name: string) => Promise<string | null>;
  onSkip: () => void;
}) {
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-back" role="presentation">
      <form
        className="modal-card nick-ask"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void onSave(name).then((msg) => {
            setBusy(false);
            setErr(msg ?? "");
          });
        }}
      >
        <header className="modal-head">
          <h2>Meno na tomto mobile</h2>
        </header>
        <p className="modal-lead">2 až 12 znakov. Čísla ostanú na tomto zariadení. Dva mobily s rovnakým menom sú dva riadky.</p>
        <input
          className="sound-pass"
          value={name}
          maxLength={12}
          placeholder="Meno na tomto mobile"
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
        {err ? <p className="sound-err">{err}</p> : null}
        <div className="nick-actions">
          <button type="submit" className="sound-reset" disabled={busy || name.trim().length < 2}>
            {busy ? "…" : "ULOŽIŤ"}
          </button>
          <button type="button" className="sound-one" onClick={onSkip}>
            Neskôr
          </button>
        </div>
      </form>
    </div>
  );
}

export function Leaderboard({
  open,
  nick,
  deviceId,
  onClose,
  onSave,
}: {
  open: boolean;
  nick: string;
  deviceId: string;
  onClose: () => void;
  onSave: (name: string) => Promise<string | null>;
}) {
  const [name, setName] = useState(nick);
  useBackStep(open, onClose);
  const [nickErr, setNickErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pub, setPub] = useState("");
  useEffect(() => setName(nick), [nick]);
  useEffect(() => {
    let stop = false;
    void publicId(deviceId)
      .then((h) => {
        if (!stop) setPub(h);
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [deviceId]);
  // ULT-30: vlastná sila Zostavy na server, aby ostatní videli tvoj tier. Po zmene Zostavy s odstupom 4 s,
  // a pri každom otvorení tabule. Kým server RPC nemá, putBoardPower to po prvom 404 už neskúša.
  const deckNow = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const powerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!deviceId || boardPowerSyncMissing()) return;
    const power = Math.round(deckPower(deckNow));
    if (powerTimer.current) clearTimeout(powerTimer.current);
    powerTimer.current = setTimeout(() => void putBoardPower(deviceId, power), 4000);
    return () => {
      if (powerTimer.current) clearTimeout(powerTimer.current);
    };
  }, [deviceId, deckNow]);
  useEffect(() => {
    if (!open || !deviceId || boardPowerSyncMissing()) return;
    void putBoardPower(deviceId, Math.round(deckPower(getDeck())));
  }, [open, deviceId]);
  if (!open) return null;
  const isMine = (row: BoardRow) => Boolean(deviceId) && (row.id === deviceId || (Boolean(pub) && row.id === pub));
  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div className="modal-card fb-sheet" role="dialog" aria-labelledby="board-title" onClick={(e) => e.stopPropagation()}>
        <RibbonWatch />
        <div className="fb-sticky">
          <header className="modal-head fb-head">
            <h2 id="board-title">Tabuľa</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Zavrieť">
              ×
            </button>
          </header>
        </div>
        <>
        <form
          className="nick-line"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void onSave(name).then((msg) => {
              setBusy(false);
              setNickErr(msg ?? "");
            });
          }}
        >
          <label>
            Meno na tomto mobile
            <input value={name} maxLength={12} placeholder="2–12 znakov" onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" disabled={busy || name.trim().length < 2}>
            {nick ? "Premenovať" : "Uložiť"}
          </button>
        </form>
        {nickErr ? <p className="sound-err">{nickErr}</p> : null}
        {!nick ? (
          <p className="sound-note">Bez mena si na tabuli Anonym. Výhra, stávka, stavené aj vyhrané sa zapíšu aj tak.</p>
        ) : null}
        <BoardHub isMine={isMine} />
        </>
      </div>
    </div>
  );
}

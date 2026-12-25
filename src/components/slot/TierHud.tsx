import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { DECK_PARTS, DECK_TIERS, PART_IDS, TOKEN, emptyParts, symbolDef, tierEmblemSrc, type BankruptcyResult, type DeckTierInfo, type PartBag, deckDisplayPower, formatTierPowerK, tierPowerOnDisplayScale } from "@/lib/slot/deck";
import { getDeck, getServerDeck, subscribeDeck } from "@/lib/slot/deck-store";
import { partColor } from "./deck-part-color";
import { formatMoney } from "@/lib/slot/format";
import { PartChips } from "./DeckParts";
import { TierEmblem } from "./TierEmblem";
import "./tier-hud.css";

/** 3D metalické + (striebro, Tier+) / ++ (zlato, Tier++) v metri Tier baru. Čisté SVG, ostré aj na malom displeji. */
function MetalPip({ kind }: { kind: 1 | 2 }) {
  const uid = "mp" + kind;
  const P = "M3.1 0.6h2.8v3.1h3.1v2.8h-3.1v3.1H3.1V6.5H0V3.7h3.1z";
  const w = kind === 1 ? 9 : 19.4;
  return (
    <svg className={"tb-pip tb-pip-" + kind} viewBox={`-0.8 -0.6 ${w + 1.6} 10.6`} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={uid + "f"} x1="0" y1="0" x2="0" y2="1">
          {kind === 1 ? (
            <>
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.28" stopColor="#eef2f7" />
              <stop offset="0.5" stopColor="#aab4c2" />
              <stop offset="0.56" stopColor="#d9e0e9" />
              <stop offset="1" stopColor="#6f7a89" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#fff8cf" />
              <stop offset="0.28" stopColor="#ffd766" />
              <stop offset="0.5" stopColor="#d9900f" />
              <stop offset="0.56" stopColor="#ffc23d" />
              <stop offset="1" stopColor="#8a4f05" />
            </>
          )}
        </linearGradient>
        <linearGradient id={uid + "e"} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={kind === 1 ? "#5b6472" : "#6b3c02"} />
          <stop offset="1" stopColor={kind === 1 ? "#1d222a" : "#2a1600"} />
        </linearGradient>
      </defs>
      {[0, kind === 2 ? 10.4 : -100].filter((x) => x >= 0).map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          {/* bočná hrana (extrúzia) pre 3D hĺbku */}
          <path d={P} transform="translate(0 1)" fill={`url(#${uid}e)`} stroke={`url(#${uid}e)`} strokeWidth="1.1" strokeLinejoin="round" />
          {/* tmavý obrys + kovová výplň */}
          <path d={P} fill={`url(#${uid}f)`} stroke={kind === 1 ? "#2a303a" : "#4a2a00"} strokeWidth="1" strokeLinejoin="round" />
          {/* svetelný odlesk na hornej hrane */}
          <path d="M3.6 1.25h1.8" stroke="#ffffff" strokeOpacity={kind === 1 ? 0.95 : 0.9} strokeWidth="0.7" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}

/** Viditeľné hranice loga (vrátane + / ++ evolúcie) v zlomkoch šírky/výšky emblému. */
const jtp3BoundsCache = new Map<string, Promise<[number, number, number, number]>>();
function jtp3LogoBounds(embSrc: string): Promise<[number, number, number, number]> {
  let pr = jtp3BoundsCache.get(embSrc);
  if (!pr) {
    const load = (src: string) =>
      new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = src;
      });
    pr = load(embSrc)
      .then((em) => {
        const S = 256;
        const c = document.createElement("canvas");
        c.width = S;
        c.height = S;
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(em, 0, 0, S, S);
        const d = g.getImageData(0, 0, S, S).data;
        let x0 = S, y0 = S, x1 = -1, y1 = -1;
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            if (d[(y * S + x) * 4 + 3] > 24) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
          }
        }
        if (x1 < 0) return [0, 0, 1, 1] as [number, number, number, number];
        return [x0 / S, y0 / S, (x1 + 1) / S, (y1 + 1) / S] as [number, number, number, number];
      })
      .catch(() => [0.05, 0.05, 0.95, 0.95] as [number, number, number, number]);
    jtp3BoundsCache.set(embSrc, pr);
  }
  return pr;
}

/** Logo čo najväčšie v ľavom rohu bez orezu, progress bar vychádza spod loga, názov hneď za viditeľným okrajom loga. */
function useJtp3Layout(tierBarKey: string) {
  useEffect(() => {
    let alive = true;
    let raf = 0;
    const run = async () => {
      const tb = document.querySelector<HTMLElement>(".tier-bar");
      const table = document.querySelector<HTMLElement>(".table");
      if (!tb || !table) return;
      table.classList.add("is-jp-tier", "is-jtp2", "is-jtp3");
      const em = tb.querySelector<HTMLElement>(".tb-em-now");
      const img = tb.querySelector<HTMLImageElement>(".tb-em-now img.tb-emblem, .tb-em-now .tb-emblem img");
      const name = tb.querySelector<HTMLElement>(".tb-name");
      const meter = tb.querySelector<HTMLElement>(".tb-meter");
      const pots = document.querySelector<HTMLElement>(".jp-stack");
      if (!em || !img || !name || !meter || !pots) return;
      const src = img.currentSrc || img.src;
      if (!src) return;
      const [fl, ft, fr, fb] = await jtp3LogoBounds(src);
      if (!alive) return;
      tb.style.removeProperty("--j3-size");
      const pr = pots.getBoundingClientRect();
      const tbr = tb.getBoundingClientRect();
      const land = !!document.querySelector(".stage.is-land");
      const tops: number[] = [];
      for (const e of Array.from(document.querySelectorAll<HTMLElement>(".spk-can"))) {
        const r = e.getBoundingClientRect();
        if (r.height > 4 && r.top > pr.top + 10) tops.push(r.top + r.height * 0.14);
      }
      for (const e of Array.from(document.querySelectorAll<HTMLElement>(".spk-ring"))) {
        const r = e.getBoundingClientRect();
        if (r.height > 4 && r.top > pr.top + 10) tops.push(r.top);
      }
      const bottomLimit = (land ? pr.bottom + 3 : tops.length ? Math.min(...tops) : pr.bottom + 4) - 2;
      const topLimit = 2;
      const leftLimit = Math.max(2, Math.min(pr.left, tbr.left) + 1);
      // Martin 24. 12. 2026 21:22: „Symbol too big, zmensi“ + „Logo tieru“ — logo tieru o 25 % menšie, zvisle vycentrované na tier bar.
      const S0 = Math.floor(((bottomLimit - topLimit) / Math.max(0.1, fb - ft)) * 10) / 10;
      let S = Math.floor(S0 * 0.75 * 10) / 10;
      // 4KA TV je široká a nízka karta: výška obsahu ju zväčší viac než ostatné schválené logá.
      // Šírku karty zjednotíme so SMART (pomer šírky a výšky obsahu asi 1,33), bez orezu a bez zmeny obsahu.
      if (/\/tier-4(?:-plus|-plusplus)?\.webp(?:$|[?#])/.test(src)) {
        const visW = (fr - fl) * S;
        const visH = (fb - ft) * S;
        const maxW = visH * 1.33;
        if (visW > maxW) S = Math.floor(S * (maxW / visW) * 10) / 10;
      }
      const embLeft = leftLimit - fl * S;
      const barMid = tbr.top + tbr.height / 2;
      const embTop = barMid - ((ft + fb) / 2) * S;
      const visRight = embLeft + fr * S;
      tb.style.setProperty("--j3-size", S + "px");
      tb.style.setProperty("--j3-left", embLeft - tbr.left + "px");
      tb.style.setProperty("--j3-top", embTop - tbr.top + "px");
      const barLeft = embLeft + (fl + (fr - fl) * 0.5) * S;
      tb.style.setProperty("--j3-bar", barLeft - tbr.left + "px");
      const gap = Math.max(3, Math.round(S * 0.07));
      tb.style.setProperty("--j3-name", visRight + gap + "px");
      tb.dataset.j3 = JSON.stringify({ S, embLeft, embTop, visRight, barLeft, bottomLimit, b: [fl, ft, fr, fb] });
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        void run();
        setTimeout(() => void run(), 120);
      });
    };
    schedule();
    const t1 = setTimeout(schedule, 600);
    const t2 = setTimeout(schedule, 1800);
    window.addEventListener("resize", schedule);
    const mo = new MutationObserver(schedule);
    const tb0 = document.querySelector(".tier-bar");
    if (tb0) mo.observe(tb0, { attributes: true, attributeFilter: ["class"], childList: true, subtree: true });
    return () => {
      alive = false;
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener("resize", schedule);
      mo.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [tierBarKey]);
}

const num = (n: number) => Math.round(n).toLocaleString("sk-SK");

/** Tier bar v hlavičke. Sila 9-slotovej zostavy, tier, progres do ďalšieho tieru; ťuk otvorí Zostavu / Tiery. */
export function TierBar({ info, onOpen }: { info: DeckTierInfo; onOpen: () => void }) {
  const t = info.tier;
  const emblemSrc = tierEmblemSrc(t.index, info.subTier);
  useJtp3Layout(t.id + ":" + info.subTier + ":" + info.displayName + ":" + emblemSrc);
  const deck = useSyncExternalStore(subscribeDeck, getDeck, getServerDeck);
  const shownPower = deckDisplayPower(deck);
  const shownNext = info.subNextAt !== null ? tierPowerOnDisplayScale(info.subNextAt, deck) : null;
  const nextTarget = shownNext !== null && info.nextLabel ? ", do " + info.nextLabel + " " + formatTierPowerK(Math.max(0, shownNext - shownPower)) : ", maximum";
  const label = "Tier " + info.displayName + ", sila zostavy " + formatTierPowerK(shownPower) + nextTarget;
  return (
    <button
      type="button"
      className={"tier-bar tb-" + t.id + (info.subTier > 0 ? " is-sub-" + info.subTier : "")}
      onClick={onOpen}
      aria-label={label}
      title={label}
      style={{ "--tb": t.color, "--tb-ink": t.ink, "--tb-fill": (info.next ? info.tierFrac * 100 : ((info.subTier + info.subProgress) / 3) * 100) + "%" } as CSSProperties}
    >
      <span className="tb-em tb-em-now" aria-hidden="true">
        <TierEmblem className="tb-emblem" tierIndex={t.index} subTier={info.subTier} src={emblemSrc} />
      </span>
      <span className="tb-mid">
        <b className="tb-name">
          {info.subSuffix ? info.displayName.slice(0, -info.subSuffix.length) : info.displayName}
          {info.subSuffix ? (
            <span className={"tb-sfx is-s" + info.subTier} aria-hidden="true">
              {info.subSuffix}
            </span>
          ) : null}
        </b>
        <span className="tb-meter" aria-hidden="true">
          <i className="tb-meter-fill" />
          <span className="tb-seg" />
          <span className={"tb-seg tb-seg-plus" + (info.subTier >= 1 ? " is-on" : "")}><MetalPip kind={1} /></span>
          <span className={"tb-seg tb-seg-plus" + (info.subTier >= 2 ? " is-on" : "")}><MetalPip kind={2} /></span>
        </span>
      </span>
      <span className={"tb-em tb-em-next" + (info.next ? "" : " is-max")} aria-hidden="true">
        {info.next ? <TierEmblem className="tb-emblem" tierIndex={info.next.index} subTier={0} animated={false} /> : <img className="tb-emblem" src="/deck/tiers/acc-pip-gold.webp" alt="" draggable={false} />}
      </span>
    </button>
  );
}

type FlyDrop = { id: number; parts: PartBag; tokens: number };
type FlyShown = { key: number; parts: PartBag; tokens: number; holdKey: number; startedAt: number };

const POP_HOLD_MS = 1050;
const POP_HOLD_CAP_MS = 2300;
const FLY_MS = 780;
const REDUCED_HOLD_MS = 1900;

const prefersReduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Zostava / kufor: tlačidlo v hlavičke (data-deck-trunk). Ak nie je vidno, padá do pravého horného rohu. */
function trunkTarget(): { el: HTMLElement | null; x: number; y: number } {
  const el = document.querySelector<HTMLElement>("[data-deck-trunk]");
  const r = el?.getBoundingClientRect();
  if (el && r && r.width > 0 && r.height > 0) return { el, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  return { el: null, x: window.innerWidth - 28, y: 28 };
}

function addBags(a: PartBag, b: PartBag): PartBag {
  const out = { ...a };
  for (const id of PART_IDS) out[id] += b[id];
  return out;
}

/** Veľký badge dielika / Jebalgin 400: obrázok + výrazné +N, vždy symbol, nikdy holý text. */
function DropBadge({ src, n, color, label, idx }: { src: string; n: number; color: string; label: string; idx: number }) {
  return (
    <span className="dfly-item" role="img" aria-label={label + " +" + n} style={{ "--rar": color, "--k": idx } as CSSProperties}>
      <i className="dfly-ring" aria-hidden="true" />
      <img src={src} alt="" draggable={false} />
      <b className="dfly-n" aria-hidden="true">
        +{n}
      </b>
      <em className="dfly-name" aria-hidden="true">
        {label}
      </em>
    </span>
  );
}

/**
 * Drop dielikov / Jebalgin 400: veľké žiariace symboly +N vyskočia do horného stredu, ~1 s sú jasne vidieť,
 * potom sa oblúkom zletia presne na tlačidlo Zostava (kufor, skutočné súradnice) a to „otvorí kufor“ (bounce + žiara).
 * Nikdy neblokuje (pointer-events: none). prefers-reduced-motion: výrazný badge bez letu + žiara na tlačidle.
 */
export function DeckDropFly({ drops, onConsume }: { drops: FlyDrop[]; onConsume: (ids: number[]) => void }) {
  const [shown, setShown] = useState<FlyShown | null>(null);
  const [phase, setPhase] = useState<"pop" | "fly">("pop");
  const [land, setLand] = useState<{ x: number; y: number; k: number } | null>(null);
  const keySeq = useRef(0);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const flying = phase === "fly";

  // Fronta → zobrazená dávka (počas letu čaká ďalšia dávka).
  useEffect(() => {
    if (!drops.length || (shown && flying)) return;
    const ids = drops.map((d) => d.id);
    const parts = drops.reduce((acc, d) => addBags(acc, d.parts), emptyParts());
    const tokens = drops.reduce((n, d) => n + d.tokens, 0);
    const now = Date.now();
    onConsume(ids);
    if (parts && PART_IDS.every((id) => parts[id] === 0) && tokens === 0) return;
    setShown((cur) => {
      if (!cur) {
        keySeq.current += 1;
        return { key: keySeq.current, parts, tokens, holdKey: 1, startedAt: now };
      }
      return { ...cur, parts: addBags(cur.parts, parts), tokens: cur.tokens + tokens, holdKey: cur.holdKey + 1 };
    });
    setPhase("pop");
  }, [drops, shown, flying, onConsume]);

  // Podržanie: po POP_HOLD_MS (max POP_HOLD_CAP_MS od začiatku) štart letu.
  useEffect(() => {
    if (!shown || flying) return;
    const reduced = prefersReduced();
    const left = reduced ? REDUCED_HOLD_MS : Math.max(250, Math.min(POP_HOLD_MS, shown.startedAt + POP_HOLD_CAP_MS - Date.now()));
    const t = window.setTimeout(() => {
      if (reduced) {
        pulseTrunk(true);
        setShown(null);
      } else setPhase("fly");
    }, left);
    return () => window.clearTimeout(t);
  }, [shown?.key, shown?.holdKey, flying]); // eslint-disable-line react-hooks/exhaustive-deps

  // Let: každý symbol po oblúku na tlačidlo Zostava.
  useEffect(() => {
    if (!shown || !flying) return;
    const target = trunkTarget();
    const els = itemRefs.current.filter((e): e is HTMLElement => !!e);
    const anims: Animation[] = [];
    els.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const dx = target.x - (r.left + r.width / 2);
      const dy = target.y - (r.top + r.height / 2);
      const cx = dx * 0.35;
      const cy = Math.min(0, dy) - Math.max(90, Math.abs(dx) * 0.25);
      const frames: Keyframe[] = [];
      const N = 16;
      for (let s = 0; s <= N; s++) {
        const t = s / N;
        const e = t * t * (1.7 - 0.7 * t);
        const x = 2 * (1 - e) * e * cx + e * e * dx;
        const y = 2 * (1 - e) * e * cy + e * e * dy;
        const sc = 1 - 0.72 * e;
        frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc.toFixed(3)}) rotate(${(e * (i % 2 ? 18 : -18)).toFixed(1)}deg)`, opacity: t > 0.9 ? 1 - (t - 0.9) * 6 : 1, offset: t });
      }
      anims.push(el.animate(frames, { duration: FLY_MS, delay: i * 80, easing: "linear", fill: "forwards" }));
    });
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setLand((l) => ({ x: target.x, y: target.y, k: (l?.k ?? 0) + 1 }));
      pulseTrunk(false);
      setShown(null);
      setPhase("pop");
    };
    const total = FLY_MS + Math.max(0, els.length - 1) * 80;
    const t = window.setTimeout(finish, total + 30);
    return () => {
      window.clearTimeout(t);
      anims.forEach((an) => an.cancel());
      if (!done) done = true;
    };
  }, [flying, shown?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!land) return;
    const t = window.setTimeout(() => setLand(null), 900);
    return () => window.clearTimeout(t);
  }, [land]);

  const items: { src: string; n: number; color: string; label: string }[] = [];
  if (shown) {
    for (const id of PART_IDS) if (shown.parts[id] > 0) items.push({ src: DECK_PARTS[id].src, n: shown.parts[id], color: partColor(id), label: DECK_PARTS[id].name });
    if (shown.tokens > 0) items.push({ src: TOKEN.src, n: shown.tokens, color: "#ff4d6d", label: TOKEN.name });
  }
  itemRefs.current.length = items.length;
  return (
    <>
      {shown ? (
        <div key={shown.key} className={"dfly" + (flying ? " is-flying" : "")} role="status" aria-live="polite" aria-label={"Získané: " + items.map((i) => i.label + " +" + i.n).join(", ")}>
          <span className="dfly-tag">ZÍSKANÉ → KUFOR</span>
          <span className="dfly-row">
            {items.map((it, i) => (
              <span key={it.label} className="dfly-slot" ref={(el) => { itemRefs.current[i] = el; }}>
                <DropBadge src={it.src} n={it.n} color={it.color} label={it.label} idx={i} />
              </span>
            ))}
          </span>
        </div>
      ) : null}
      {land ? <i key={land.k} className="dfly-land" aria-hidden="true" style={{ left: land.x, top: land.y }} /> : null}
    </>
  );
}

/** Tlačidlo Zostava „otvorí kufor“: bounce + žiara + veko (class is-trunk-hit sa po animácii odoberie). */
function pulseTrunk(reduced: boolean) {
  const el = document.querySelector<HTMLElement>("[data-deck-trunk]");
  if (!el) return;
  el.classList.remove("is-trunk-hit", "is-trunk-soft");
  void el.offsetWidth;
  el.classList.add(reduced ? "is-trunk-soft" : "is-trunk-hit");
  window.setTimeout(() => el.classList.remove("is-trunk-hit", "is-trunk-soft"), 1000);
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

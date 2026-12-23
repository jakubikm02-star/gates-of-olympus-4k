import { useEffect, useRef, useState, type CSSProperties } from "react";
import { DECK_PARTS, DECK_TIERS, PART_IDS, TOKEN, emptyParts, symbolDef, tierAccSrc, tierEmblemSrc, type BankruptcyResult, type DeckTierInfo, type PartBag } from "@/lib/slot/deck";
import { partColor } from "./deck-part-color";
import { formatMoney } from "@/lib/slot/format";
import { PartChips } from "./DeckParts";
import "./tier-hud.css";

const num = (n: number) => Math.round(n).toLocaleString("sk-SK");

/** Tier bar v hlavičke. Sila 9-slotovej zostavy, tier, progres do ďalšieho tieru; ťuk otvorí Zostavu / Tiery. */
export function TierBar({ info, onOpen }: { info: DeckTierInfo; onOpen: () => void }) {
  const t = info.tier;
  const nextTarget = info.subNextAt !== null && info.nextLabel ? ", do " + info.nextLabel + " " + num(Math.max(0, info.subNextAt - info.power)) : ", maximum";
  const label = "Tier " + info.displayName + ", sila zostavy " + num(info.power) + nextTarget;
  return (
    <button
      type="button"
      className={"tier-bar tb-" + t.id + (info.subTier > 0 ? " is-sub-" + info.subTier : "")}
      onClick={onOpen}
      aria-label={label}
      title={label}
      style={{ "--tb": t.color, "--tb-ink": t.ink, "--tb-fill": info.subFill + "%" } as CSSProperties}
    >
      <span className="tb-pips" aria-hidden="true">
        {DECK_TIERS.map((d) => (
          <i key={d.id} className={d.index < t.index ? "is-done" : d.index === t.index ? "is-now" : ""} />
        ))}
      </span>
      <span className="tb-row">
        <span className="tb-id">
          <span className="tb-emwrap"><img className="tb-emblem" src={tierEmblemSrc(t.index)} alt="" draggable={false} decoding="async" />{info.subTier > 0 ? <img className="acc-ov" src={tierAccSrc(info.subTier)} alt="" draggable={false} decoding="async" /> : null}</span>
          <b className="tb-name">{info.displayName}</b>
        </span>
        <span className="tb-pow">
          <strong>{num(info.power)}</strong>
          <small>{info.subEndScore !== null ? "/" + num(info.subEndScore) : "MAX"}</small>
        </span>
      </span>
      <span className="tb-track" aria-hidden="true">
        <i />
      </span>
      <span className="tb-subpips" aria-hidden="true">
        <em className={info.subTier >= 0 ? "is-on" : ""}>•</em>
        <em className={info.subTier >= 1 ? "is-on is-acc" : "is-acc"}><img src="/deck/tiers/acc-pip-silver.webp" alt="" /></em>
        <em className={info.subTier >= 2 ? "is-on is-acc" : "is-acc"}><img src="/deck/tiers/acc-pip-gold.webp" alt="" /></em>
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

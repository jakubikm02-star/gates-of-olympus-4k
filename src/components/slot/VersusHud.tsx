import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Duel } from "@/lib/slot/duel";
import { formatHp, hitCallout, type SlotMeters } from "@/lib/slot/duel-hp";
import { buildStrip, LOBBY_AWAY_MS, turnsDone, type StripCell, type TurnRec } from "@/lib/slot/versus-live";
import { useVersusUi } from "@/lib/slot/versus-store";
import type { HpHitCue } from "@/hooks/use-slot-game";
import { DuelMetersGrid } from "./DuelHpHud";
import { VERSUS_T, versusCssVars, versusHitMs } from "@/lib/slot/versus-timing";
import emblem from "@/assets/versus/mk-emblem.webp";
import "./versus-hud.css";

type R = { x: number; y: number; w: number; h: number };
export type HudMode = "portrait" | "land" | "pc";
interface Geo {
  bars: R;
  strip: R;
  meters: R;
}

const me = (d: Duel) => (d.kind === "online" ? d.you : 0);
const dmgText = (n: number) => (n > 0 && n < 1 ? "1" : formatHp(n));

function rect(sel: string, o: DOMRect): R | null {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
}

/** Place the HUD over existing slots of the layout; nothing in the layout moves. */
function measure(layer: HTMLElement, mode: HudMode): Geo | null {
  const o = layer.getBoundingClientRect();
  const reel = rect(".reel-host", o);
  const meter = rect(".board-meter", o);
  const job = rect(".board-job", o);
  const side = rect(".side-left", o);
  const tick = rect(".top-ticker", o);
  if (!reel || !meter) return null;
  const bottom = (r: R) => r.y + r.h;
  if (mode === "pc") {
    const head = rect(".table-head", o);
    const top = Math.max(head ? bottom(head) + 6 : 0, meter.y - 22);
    const bars = { x: reel.x, y: top, w: reel.w, h: Math.max(56, reel.y - top - 4) };
    const hud = rect(".bottom-hud", o);
    const sx = Math.min(side?.x ?? 16, 20);
    const sw = Math.max(150, Math.min(240, reel.x - sx - 12));
    const sy = Math.max(side?.y ?? 150, 112);
    const sh = Math.max(280, Math.min(600, (hud?.y ?? o.height - 120) - sy - 10));
    const col = { x: sx, y: sy, w: sw, h: sh };
    return { bars, strip: col, meters: col };
  }
  if (mode === "land") {
    const win = rect(".reel-window", o);
    const reelTop = win ? win.y - 8 : reel.y + 50;
    const j = job ?? { x: 6, y: meter.y, w: reel.x - 14, h: 72 };
    const s = side ?? { x: j.x, y: bottom(j) + 4, w: j.w, h: 56 };
    const bars = { x: j.x, y: j.y, w: j.w, h: Math.max(j.h, bottom(s) - j.y) };
    const area = Math.max(48, reelTop - meter.y);
    const mh = Math.round(area * 0.4);
    return {
      bars,
      strip: { x: meter.x, y: meter.y, w: meter.w, h: area - mh - 2 },
      meters: { x: meter.x, y: meter.y + area - mh, w: meter.w, h: mh },
    };
  }
  const j = job ?? { x: reel.x, y: bottom(reel) + 6, w: reel.w, h: 56 };
  const win = rect(".win-line", o);
  const credit = rect(".credit-stack", o);
  const limit = Math.min(win ? win.y - 2 : Infinity, credit ? credit.y - 10 : Infinity);
  const bh = Math.max(Math.min(j.h, 80), Math.min(80, limit - j.y));
  const s = side ?? { x: meter.x, y: bottom(meter) + 3, w: meter.w, h: 42 };
  const end = Math.max(bottom(s), tick ? Math.min(bottom(tick), reel.y - 2) : bottom(s));
  return {
    bars: { x: reel.x, y: j.y, w: reel.w, h: bh },
    meters: { x: meter.x, y: meter.y, w: meter.w, h: Math.max(24, s.y - meter.y - 3) },
    strip: { x: s.x, y: s.y, w: s.w, h: end - s.y },
  };
}

const at = (r: R): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h });

function useGeo(mode: HudMode) {
  const ref = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo | null>(null);
  useLayoutEffect(() => {
    let last = "";
    const run = () => {
      const el = ref.current;
      if (!el || (last && el.closest(".stage.is-shake"))) return;
      const g = measure(el, mode);
      const k = JSON.stringify(g, (_k, v) => (typeof v === "number" ? Math.round(v / 2) : v));
      if (g && k !== last) {
        last = k;
        setGeo(g);
      }
    };
    run();
    const ro = new ResizeObserver(run);
    for (const s of [".reel-host", ".board-meter", ".board-job", ".side-left"]) {
      const e = document.querySelector(s);
      if (e) ro.observe(e);
    }
    window.addEventListener("resize", run);
    const id = window.setInterval(run, 1000);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", run);
      window.clearInterval(id);
    };
  }, [mode]);
  return { ref, geo };
}

/** Floating number whenever a bar's HP moves. */
function useDelta(hp: number, max: number) {
  const prev = useRef({ hp, max, k: 0 });
  const [d, setD] = useState<{ k: number; v: number } | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = { hp, max, k: p.k + 1 };
    if (p.max !== max || p.hp === hp) return;
    setD({ k: p.k + 1, v: hp - p.hp });
  }, [hp, max]);
  useEffect(() => {
    if (!d) return;
    const t = window.setTimeout(() => setD(null), VERSUS_T.hpDelta);
    return () => window.clearTimeout(t);
  }, [d]);
  return d;
}

function Bar({ d, seat, side }: { d: Duel; seat: number; side: "l" | "r" }) {
  const s = d.seats[seat]!;
  const hp = Math.max(0, s.hp ?? 0);
  const max = s.maxHp ?? 1;
  const pct = Math.max(0, Math.min(100, (hp / max) * 100));
  const delta = useDelta(hp, max);
  const mine = side === "l";
  const turn = d.phase === "play" && (d.hpNext ?? 0) === seat;
  const cls = ["vh-bar", "is-" + side, pct <= 25 && hp > 0 ? "is-low" : "", hp <= 0 ? "is-ko" : "", turn ? "is-turn" : "", delta && delta.v < 0 ? "is-hit" : ""].join(" ");
  return (
    <div className={cls} data-seat={seat}>
      <div className="vh-track" role="progressbar" aria-label={"HP " + s.name} aria-valuemin={0} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(hp)}>
        <i className="vh-ghost" style={{ width: pct + "%" }} />
        <i className="vh-fill" style={{ width: pct + "%" }} />
      </div>
      <div className="vh-sub">
        <span className="vh-name">{s.name}</span>
        <span className="vh-hp" aria-label={`HP ${s.name}`}>
          {hp <= 0 ? "K.O." : formatHp(hp)}
          <small> / {formatHp(max)}</small>
        </span>
        <span className="vh-who">{mine ? "TY" : "SÚPER"}</span>
        <span className={"vh-total " + (mine ? "is-dealt" : "is-taken")}>
          {mine ? "DAL SI " : "DOSTAL SI "}
          <b>{formatHp(s.score)}</b>
        </span>
      </div>
      {delta ? (
        <b key={delta.k} className={"vh-pop " + (delta.v > 0 ? "is-heal" : "")}>
          {(delta.v > 0 ? "+" : "−") + dmgText(Math.abs(delta.v))}
        </b>
      ) : null}
    </div>
  );
}

const CELL: Record<StripCell["state"], string> = { done: "", queued: "VO FRONTE", spinning: "TOČÍ", wait: "NA ŤAHU", next: "·" };

function Strip({ d, cells }: { d: Duel; cells: StripCell[] }) {
  const m = me(d);
  return (
    <ol className="vh-strip" aria-label="Spoločný pás spinov">
      {cells.map((c) => {
        const mine = c.seat === m;
        const name = d.seats[c.seat]?.name ?? "";
        const val = c.state === "done" ? (c.dmg > 0 ? "−" + dmgText(c.dmg) : c.heal > 0 ? "+" + dmgText(c.heal) : "0") : CELL[c.state];
        return (
          <li
            key={c.t}
            className={`vh-cell ${mine ? "is-me" : "is-foe"} is-${c.state}${c.head ? " is-head" : ""}${c.dmg > 0 ? " has-dmg" : c.heal > 0 ? " has-heal" : ""}`}
            title={`Ťah ${c.t} · ${name} · ${c.state === "done" ? "damage " + formatHp(c.dmg) : CELL[c.state]}`}
          >
            <small>
              <em>{c.t}</em> {mine ? "TY" : name}
            </small>
            <b key={c.state}>
              {c.state === "spinning" ? <i className="vh-spin" aria-hidden="true" /> : null}
              {val}
            </b>
          </li>
        );
      })}
    </ol>
  );
}

function statusLine(d: Duel, offline: boolean, peerAgo: number | null, confirming: boolean): { t: string; warn?: boolean } {
  const m = me(d);
  const foe = d.seats[1 - m]?.name ?? "SÚPER";
  if (confirming || d.hpPending) return { t: offline ? "BEZ SIETE · ČAKÁM NA POTVRDENIE VÝSLEDKU" : "POTVRDZUJEM VÝSLEDOK…", warn: true };
  if (offline) return { t: "BEZ SPOJENIA · PRIPÁJAM…", warn: true };
  if (d.kind === "online" && peerAgo != null && peerAgo > LOBBY_AWAY_MS) return { t: `${foe} NEODPOVEDÁ`, warn: true };
  const q = d.seats[m]?.queue?.length ?? 0;
  const fq = d.seats[1 - m]?.queue?.length ?? 0;
  if (d.hpMatch != null) return { t: d.hpMatch === m ? "POSLEDNÁ ŠANCA · DOTOČ SVOJ ŤAH" : `${foe} DOTÁČA POSLEDNÝ ŤAH`, warn: true };
  if ((d.hpNext ?? 0) === m) return { t: fq ? `TVOJ ŤAH · ${foe} MÁ ${fq} VO FRONTE` : `ŤAH ${turnsDone(d) + 1} · SI NA RADE` };
  return { t: q ? `ČAKÁ SA NA ${foe} · TVOJICH ${q} VO FRONTE` : `ŤAH ${turnsDone(d) + 1} · ${foe}` };
}

export function VersusHud({
  duel,
  mode,
  busy,
  hit,
  added,
  deckEquipped,
  onForfeit,
  alone,
  canFold,
}: {
  duel: Duel;
  mode: HudMode;
  busy: boolean;
  hit: HpHitCue | null;
  added: SlotMeters | null;
  deckEquipped?: readonly string[];
  onForfeit: () => void;
  alone: boolean;
  canFold: boolean;
}) {
  const ui = useVersusUi();
  const { ref, geo } = useGeo(mode);
  const m = me(duel);
  const foe = 1 - m;
  const spinning = [false, false];
  spinning[m] = busy;
  spinning[foe] = duel.kind === "online" && (ui.peer.rev ? ui.peer.spinning : Boolean(duel.peerNet));
  const st = statusLine(duel, ui.offline, ui.peerAgo, ui.confirming);
  const size = !geo ? 6 : mode === "pc" ? Math.max(3, Math.min(8, Math.floor((geo.strip.h - 340) / 32))) : Math.max(4, Math.min(10, Math.floor((geo.strip.w - 60) / 64)));
  const cells = buildStrip(duel, ui.log, spinning, size, mode === "pc" ? 3 : 2);
  const fold = (
    <button type="button" className="vh-fold" onClick={onForfeit} disabled={!canFold || duel.hpPending} title={alone ? "Súper sa odpojil. Odchod vráti vstup." : "Vzdať súboj"}>
      {alone ? "ODÍSŤ" : "VZDAŤ"}
    </button>
  );
  const meters = <DuelMetersGrid meters={duel.seats[m]?.meters ?? []} added={added} hit={hit} deckEquipped={deckEquipped} variant={mode === "pc" ? "card" : "strip"} />;
  const status = (
    <span className={"vh-status" + (st.warn ? " is-warn" : "")} role="status">
      {st.t}
    </span>
  );
  const recent: TurnRec[] = ui.log.filter((t) => t.dmg > 0).slice(-3).reverse();
  return (
    <div ref={ref} className={"vh-layer is-" + mode} style={versusCssVars() as CSSProperties}>
      {geo ? (
        <>
          <div className="vh-bars" style={{ ...at(geo.bars), ["--vh-h" as string]: geo.bars.h + "px", ["--vh-w" as string]: geo.bars.w + "px" }}>
            <Bar d={duel} seat={m} side="l" />
            <img className="vh-emblem" src={emblem} alt="VS" draggable={false} />
            <Bar d={duel} seat={foe} side="r" />
          </div>
          {mode === "pc" ? (
            <aside className={"vh-side" + (geo.strip.h < 420 ? " is-short" : "")} style={at(geo.strip)}>
              <header>
                <span>HP SÚBOJ</span>
                {fold}
              </header>
              <div className="vh-score">
                <div className="is-dealt">
                  <small>DAL SI</small>
                  <b>{formatHp(duel.seats[m]?.score ?? 0)}</b>
                </div>
                <div className="is-taken">
                  <small>DOSTAL SI</small>
                  <b>{formatHp(duel.seats[foe]?.score ?? 0)}</b>
                </div>
              </div>
              {status}
              <Strip d={duel} cells={cells} />
              {geo.strip.h > 520 && recent.length ? (
                <ul className="vh-feed">
                  {recent.map((t) => (
                    <li key={t.t} className={t.seat === m ? "is-dealt" : "is-taken"}>
                      <span>{t.seat === m ? "Tvoj zásah" : "Zásah súpera"}</span>
                      <b>−{dmgText(t.dmg)}</b>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="vh-meters">{meters}</div>
            </aside>
          ) : (
            <>
              <div className="vh-meters" style={at(geo.meters)}>
                {meters}
              </div>
              <div className={"vh-dock" + (geo.strip.h < 46 ? " is-thin" : "")} style={at(geo.strip)}>
                {status}
                <Strip d={duel} cells={cells} />
                {fold}
              </div>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

/** Directional hit callout over the reels: dealt toward the foe's side, received on mine. */
export function VersusHit({ hit, duel }: { hit: HpHitCue | null; duel: Duel | null }) {
  if (!hit || !duel || hit.damage <= 0) return null;
  const taken = hit.target === me(duel);
  const pct = hit.targetMaxHp > 0 ? Math.round((hit.damage / hit.targetMaxHp) * 100) : 0;
  const big = hit.severity === "heavy" || hit.severity === "brutal" || hit.severity === "finish";
  return (
    <div key={hit.key} style={{ animationDuration: (hit.durationMs ?? versusHitMs(hit.severity)) + "ms" }} className={`vh-hit ${taken ? "is-taken" : "is-dealt"} is-${hit.severity}`} role="status" aria-live="assertive">
      <div className="vh-hit-card">
        <small>{taken ? "◀ DOSTAL SI ZÁSAH" : "ZASIAHOL SI SÚPERA ▶"}</small>
        <strong>−{dmgText(hit.damage)}</strong>
        <span>
          {pct >= 1 ? `${Math.min(100, pct)} % HP · ` : ""}
          {taken ? duel.seats[hit.attacker]?.name : duel.seats[hit.target]?.name}
        </span>
        {big ? <em>{hitCallout(hit.severity)}</em> : null}
      </div>
    </div>
  );
}

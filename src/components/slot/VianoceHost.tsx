import { onGameConfig } from "@/lib/slot/game-config";
import { onServerClock, serverNow, syncServerClock } from "@/lib/slot/server-day";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { plannedTier } from "@/lib/slot/tier-plan";
import { DECK_TIERS } from "@/lib/slot/deck";
import { formatMoney } from "@/lib/slot/format";
import { playEvent, playClick, playCoin, playCollect, playZboxOpen } from "@/lib/slot/audio";
import {
  ADVENT_DAYS,
  GIFT_X,
  VIANOCE_END_MS,
  vianoceAvailable,
  TICKETS_IN_GIFT,
  adventAmount,
  adventUnlocked,
  adventX,
  bratislavaDay,
  giftAmount,
  hashSeed,
  inSeason,
  loadState,
  makeTicket,
  saveState,
  ticketIdsFor,
  tierBase,
  tierName,
  totalClaimed,
  winningSymbols,
  type ScratchTicket,
  type VianoceState,
} from "@/lib/slot/vianoce";
import { KontraIcons } from "./KontraIcons";
import { applyDrop, formatKontraDrop } from "@/lib/slot/deck";
import { getDeck, updateDeck } from "@/lib/slot/deck-store";
import { dropVersusTokenForPredpis } from "@/lib/slot/versus-wallet";
import { KONTRA_DOORS, KONTRA_TICKETS, addKontra, doorKontra, emptyKontra, giftKontra, kontraCount, ticketKontra, type KontraGift } from "@/lib/slot/vianoce";
import "./vianoce.css";

type View = "offer" | "opened" | "advent" | "tickets" | "scratch" | "tiers";

/** 24 dvierok v kruhu ako na adventnom kalendári z fotky; 1 hore, ďalej po smere hodinových ručičiek. */
function doorPos(d: number): CSSProperties {
  const a = ((d - 1) / ADVENT_DAYS) * Math.PI * 2 - Math.PI / 2;
  const r = 41.5;
  return { left: 50 + r * Math.cos(a) + "%", top: 50 + r * Math.sin(a) + "%", transform: "translate(-50%, -50%)", "--kx-dx": (Math.cos(a) * 36).toFixed(1) + "%", "--kx-dy": (Math.sin(a) * 36).toFixed(1) + "%" } as CSSProperties;
}

const doorMoney = (n: number) => (n >= 1000 ? formatMoney(n).replace(/,00$/, "") : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ","));
const money = (n: number) => formatMoney(n) + " €";
const KONTRA_TICKET_IDS = KONTRA_TICKETS;
const dayLabel = (d: string) => {
  const [, m, dd] = d.split("-");
  return Number(dd) + ". " + Number(m) + ".";
};
const ticketLabel = (id: string) => (id.startsWith("gift-") ? "Žreb " + id.slice(5) + " z darčeka" : "Denný žreb " + dayLabel(id.slice(4)));

function currentAvailable(): boolean {
  const preview = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("vianoce") === "1";
  return vianoceAvailable(preview);
}

function useReduced(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const upd = () => setR(mq.matches);
    upd();
    mq.addEventListener?.("change", upd);
    return () => mq.removeEventListener?.("change", upd);
  }, []);
  return r;
}

/* ───────────── Stieracia vrstva ───────────── */
function ScratchLayer({ done, reduced, onDone }: { done: boolean; reduced: boolean; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const moves = useRef(0);
  const finished = useRef(done);

  const paint = useCallback(() => {
    const c = ref.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(rect.width * dpr));
    c.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (finished.current) {
      ctx.clearRect(0, 0, rect.width, rect.height);
      return;
    }
    const g = ctx.createLinearGradient(0, 0, rect.width, rect.height);
    g.addColorStop(0, "#d8302a");
    g.addColorStop(0.5, "#a8161a");
    g.addColorStop(1, "#c9241f");
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, rect.width, rect.height);
    // jemná štruktúra stieracej vrstvy
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    for (let y = 3; y < rect.height; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < rect.width; x += 6) ctx.fillRect(x, y, 1.5, 1.5);
    ctx.strokeStyle = "rgba(255,214,140,0.55)";
    ctx.lineWidth = 1;
    ctx.strokeRect(3.5, 3.5, rect.width - 7, rect.height - 7);
    ctx.fillStyle = "rgba(255,226,170,0.9)";
    ctx.font = "700 " + Math.max(9, Math.min(13, rect.width * 0.16)) + "px Oswald, Arial Narrow, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ZOŠKRIAB", rect.width / 2, rect.height / 2);
  }, []);

  useEffect(() => {
    finished.current = done;
    paint();
    const c = ref.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      // pri zmene veľkosti prekresliť len neodkryté pole
      if (!finished.current) paint();
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, [paint, done]);

  const scratchAt = (e: RPointerEvent<HTMLCanvasElement>) => {
    const c = ref.current;
    if (!c || finished.current) return;
    const rect = c.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const rad = Math.max(9, Math.min(rect.width, rect.height) * 0.2);
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = rad * 2;
    ctx.beginPath();
    const l = last.current;
    ctx.moveTo(l ? l.x : x, l ? l.y : y);
    ctx.lineTo(x, y);
    ctx.stroke();
    last.current = { x, y };
    moves.current++;
    if (moves.current % 4 === 0) checkCleared();
  };

  const checkCleared = () => {
    const c = ref.current;
    if (!c || finished.current) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let clear = 0;
    let total = 0;
    for (let i = 3; i < data.length; i += 16) {
      total++;
      if (data[i]! < 40) clear++;
    }
    if (total && clear / total > 0.58) reveal();
  };

  const reveal = () => {
    if (finished.current) return;
    finished.current = true;
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (c && ctx) {
      if (reduced) ctx.clearRect(0, 0, c.width, c.height);
      else {
        let a = 1;
        const step = () => {
          a -= 0.12;
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalCompositeOperation = "destination-out";
          ctx.fillStyle = "rgba(0,0,0,1)";
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.restore();
          if (a > 0) requestAnimationFrame(step);
          else ctx.clearRect(0, 0, c.width, c.height);
        };
        step();
      }
    }
    onDone();
  };

  if (done) return null;
  return (
    <canvas
      ref={ref}
      className="vx-scratch"
      aria-label="Stieracie pole, zoškrab prstom alebo myšou"
      onPointerDown={(e) => {
        drawing.current = true;
        last.current = null;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        scratchAt(e);
      }}
      onPointerMove={(e) => {
        if (drawing.current) scratchAt(e);
      }}
      onPointerUp={() => {
        drawing.current = false;
        last.current = null;
        checkCleared();
      }}
      onPointerCancel={() => {
        drawing.current = false;
        last.current = null;
      }}
    />
  );
}

/* ───────────── Darčeková krabica (CSS) ───────────── */
function GiftBox({ open }: { open: boolean }) {
  return (
    <div className={"vx-gift" + (open ? " is-open" : "")} aria-hidden="true">
      <div className="vx-gift-glow" />
      <div className="vx-gift-rays" />
      <div className="vx-gift-inner" />
      <div className="vx-gift-lidwrap">
      <div className="vx-gift-lid">
        <i className="vx-ribbon-v" />
        <span className="vx-bow">
          <b />
          <b />
          <em />
        </span>
      </div>
      </div>
      <div className="vx-gift-body">
        <i className="vx-ribbon-v" />
        <i className="vx-ribbon-h" />
      </div>
      <div className="vx-gift-shadow" />
    </div>
  );
}

function Snow({ reduced }: { reduced: boolean }) {
  const flakes = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ l: (i * 37) % 100, d: (i * 1.7) % 9, s: 2 + ((i * 7) % 4), t: 7 + ((i * 3) % 8) })), []);
  if (reduced) return null;
  return (
    <div className="vx-snow" aria-hidden="true">
      {flakes.map((f, i) => (
        <i key={i} style={{ left: f.l + "%", animationDelay: -f.d + "s", width: f.s, height: f.s, animationDuration: f.t + "s" }} />
      ))}
    </div>
  );
}

/* ───────────── Hlavný komponent ───────────── */
export function VianoceHost({ tierIndex, started, onCredit }: { tierIndex: number; started: boolean; onCredit: (amount: number) => boolean }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("offer");
  const [st, setSt] = useState<VianoceState | null>(null);
  const [today, setToday] = useState("2026-12-24");
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [cleared, setCleared] = useState<boolean[]>([]);
  const [prizePop, setPrizePop] = useState<{ title: string; amount: number; sub?: string; kontra?: KontraGift } | null>(null);
  const [opening, setOpening] = useState(false);
  const reduced = useReduced();

  const hideRef = useRef<() => void>(() => {});
  useEffect(() => {
    let dead = false;
    let was: boolean | null = null;
    let deadline: number | undefined;
    const hide = () => {
      was = false;
      setOn(false);
      setOpen(false);
      setPrizePop(null);
      setTicketId(null);
      setCleared([]);
      setOpening(false);
      setView("offer");
    };
    hideRef.current = hide;
    const check = () => {
      if (dead) return;
      const ok = currentAvailable();
      if (ok) {
        setToday(bratislavaDay(new Date(serverNow())));
        if (was !== true) {
          was = true;
          const s = loadState();
          stRef.current = s;
          setSt(s);
          setOn(true);
          if (!s.openedAt) setOpen(true);
        }
      } else if (was !== false) {
        // Uložený stav ostáva nedotknutý; neotvorené odmeny sa po skončení už nezobrazia ani nepripíšu.
        hide();
      }
      if (deadline !== undefined) window.clearTimeout(deadline);
      deadline = undefined;
      const left = VIANOCE_END_MS - serverNow();
      if (left > 0 && left <= 60_000) deadline = window.setTimeout(check, left + 10);
    };
    const offConfig = onGameConfig(check);
    const offClock = onServerClock(check);
    const resume = () => {
      if (document.visibilityState === "hidden") return;
      check();
      // Po skončení už nie je potrebné kvôli Vianociam zisťovať čas.
      if (serverNow() < VIANOCE_END_MS) void syncServerClock().then(check);
    };
    const interval = window.setInterval(check, 15_000);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      dead = true;
      offConfig();
      offClock();
      window.clearInterval(interval);
      if (deadline !== undefined) window.clearTimeout(deadline);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  /** Každý nárok a odložená animácia overí čas tesne pred pripísaním. */
  const blocked = useCallback(() => {
    if (currentAvailable()) return false;
    hideRef.current();
    return true;
  }, []);

  // Zdroj pravdy je ref, aby sa dva zápisy po sebe (nárok + pripísanie) nikdy navzájom neprepísali.
  const stRef = useRef<VianoceState | null>(null);
  const commit = useCallback((next: VianoceState) => {
    stRef.current = next;
    saveState(next);
    setSt(next);
  }, []);
  const update = useCallback(
    (fn: (s: VianoceState) => VianoceState) => {
      commit(fn(stRef.current ?? loadState()));
    },
    [commit],
  );

  /** Pripíše kontraband do Zostavy (parkizmus.deck.v1) najviac raz; id zdieľa zoznam paid s kreditom. */
  const grantKontra = (id: string, k: KontraGift) => {
    if (blocked()) return;
    if (kontraCount(k) <= 0) return;
    const cur = stRef.current ?? loadState();
    const key = "kontra-" + id;
    if (cur.paid.includes(key)) return;
    const before = getDeck().tokens;
    const after = updateDeck((d) => applyDrop(d, k));
    dropVersusTokenForPredpis(after.tokens - before);
    commit({ ...cur, paid: [...cur.paid, key] });
  };

  /** Pripíše odmenu do kreditu najviac raz (id v paid). */
  const pay = useCallback(
    (id: string, amount: number) => {
      if (blocked()) return;
      if (!(amount > 0)) return;
      const cur = stRef.current ?? loadState();
      if (cur.paid.includes(id)) return;
      if (!onCredit(amount)) return;
      commit({ ...cur, paid: [...cur.paid, id] });
    },
    [onCredit, commit, blocked],
  );

  useEffect(() => {
    const tk = ticketId && st ? st.tickets.find((t) => t.id === ticketId) : null;
    const all = cleared.length === 6 && cleared.every(Boolean);
    if (view === "scratch" && all && tk && !tk.scratched) {
      const t = window.setTimeout(finishTicket, reduced ? 100 : 650);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, cleared, ticketId, st]);

  if (!on || !st || !vianoceAvailable(new URLSearchParams(window.location.search).get("vianoce") === "1")) return null;

  const tier = tierIndex;
  const base = tierBase(tier);
  const opened = !!st.openedAt;
  const ids = opened ? ticketIdsFor(today) : [];
  const ticketsLeft = ids.filter((id) => !st.tickets.find((t) => t.id === id)?.scratched).length;
  const doorsLeft = Array.from({ length: ADVENT_DAYS }, (_, i) => i + 1).filter((d) => adventUnlocked(d, today) && !st.doors[String(d)]).length;
  const pending = !opened || ticketsLeft > 0 || doorsLeft > 0 || !st.gift;
  const season = inSeason(today);

  const openGift = () => {
    if (blocked()) return;
    if (opening) return;
    playEvent("ev_xmas_open", () => playZboxOpen());
    setOpening(true);
    const finish = () => {
      if (blocked()) return;
      update((s) => (s.openedAt ? s : { ...s, openedAt: new Date(serverNow()).toISOString(), openedTier: tier }));
      setOpening(false);
      setView("opened");
    };
    if (reduced) finish();
    else window.setTimeout(finish, 1100);
  };

  const claimGift = () => {
    if (blocked()) return;
    if (st.gift) return;
    const amount = giftAmount(tier);
    const kontra = giftKontra(tier);
    update((s) => (s.gift ? s : { ...s, gift: { amount, tier, kontra } }));
    pay("gift", amount);
    grantKontra("gift", kontra);
    playEvent("ev_xmas_prize", () => playCoin());
    setPrizePop({ title: "VIANOČNÝ DARČEK", amount, sub: "Tier " + tierName(tier), kontra });
  };

  const openDoor = (d: number) => {
    if (blocked()) return;
    if (!adventUnlocked(d, today) || st.doors[String(d)]) return;
    const amount = adventAmount(d, tier);
    const kontra = doorKontra(d, tier);
    update((s) => (s.doors[String(d)] ? s : { ...s, doors: { ...s.doors, [String(d)]: { amount, tier, kontra } } }));
    pay("door-" + d, amount);
    grantKontra("door-" + d, kontra);
    playEvent("ev_xmas_door", () => playCollect());
    setPrizePop({ title: "ADVENTNÉ DVIERKA " + d, amount, sub: "Tier " + tierName(tier) + (d === 24 ? " · Štedrý deň" : ""), kontra });
  };

  const startTicket = (id: string) => {
    if (blocked()) return;
    let t = st.tickets.find((x) => x.id === id);
    if (!t) {
      t = makeTicket(id, tier, hashSeed(id + "|" + Math.random().toString(36).slice(2)));
      const nt = t;
      update((s) => (s.tickets.find((x) => x.id === id) ? s : { ...s, tickets: [...s.tickets, nt] }));
    }
    setTicketId(id);
    setCleared(t.panels.map(() => t!.scratched));
    setView("scratch");
  };

  const ticket: ScratchTicket | null = ticketId ? (st.tickets.find((t) => t.id === ticketId) ?? null) : null;
  const allCleared = cleared.length === 6 && cleared.every(Boolean);

  const finishTicket = () => {
    if (blocked()) return;
    if (!ticket || ticket.scratched) return;
    const id = ticket.id;
    const prize = ticket.prize;
    const kontra = ticketKontra(id, ticket.tier);
    update((s) => ({ ...s, tickets: s.tickets.map((t) => (t.id === id ? { ...t, scratched: true, kontra } : t)) }));
    grantKontra("ticket-" + id, kontra);
    if (prize > 0) {
      pay("ticket-" + id, prize);
      playEvent("ev_xmas_prize", () => playCoin());
    } else playClick();
    setPrizePop({ title: prize > 0 ? "VÝHRA ZO ŽREBU" : kontraCount(kontra) > 0 ? "KONTRABAND ZO ŽREBU" : "TENTORAZ BEZ VÝHRY", amount: prize, sub: ticketLabel(id) + " · tier " + tierName(ticket.tier), kontra });
  };


  const close = () => {
    setOpen(false);
    setPrizePop(null);
  };

  const tierStyle = { "--vx-tier": plannedTier(tier).color } as CSSProperties;

  return (
    <div className="vx-root" style={tierStyle} data-reduced={reduced ? "1" : "0"}>
      {/* ULT-125: keď je všetko dostupné otvorené (pending = false), tlačidlo DARČEK sa skryje; nový denný žreb ho znova ukáže. Otvorený dialóg ostáva. */}
      {started && pending ? (
        <button
          type="button"
          className={"vx-fab" + (pending ? " is-pending" : "")}
          onClick={() => {
            playClick();
            setView(opened ? "opened" : "offer");
            setOpen(true);
          }}
          aria-label="Vianočný darček"
        >
          <span className="vx-fab-ico" aria-hidden="true">
            🎁
          </span>
          <span className="vx-fab-txt">DARČEK</span>
          {pending ? <i className="vx-fab-dot" aria-hidden="true" /> : null}
        </button>
      ) : null}

      {open ? (
        <div className="vx-back" role="dialog" aria-modal="true" aria-label="Vianočné darčeky">
          <Snow reduced={reduced} />
          <div className={"vx-panel vx-view-" + view}>
            <header className="vx-head">
              <div className="vx-head-l">
                {view !== "offer" && view !== "opened" ? (
                  <button
                    type="button"
                    className="vx-back-btn"
                    onClick={() => {
                      playClick();
                      setView(view === "scratch" ? "tickets" : "opened");
                    }}
                    aria-label="Späť"
                  >
                    ‹
                  </button>
                ) : null}
                <div>
                  <small>VIANOCE 2026 · ZADARMO</small>
                  <h2>
                    {view === "advent" ? "ADVENTNÝ KALENDÁR" : view === "tickets" || view === "scratch" ? "VIANOČNÁ LOTÉRIA" : view === "tiers" ? "ODMENY PODĽA TIERU" : "VIANOČNÝ DARČEK"}
                  </h2>
                </div>
              </div>
              <button type="button" className="vx-x" onClick={close} aria-label="Zavrieť">
                ×
              </button>
            </header>

            <div className="vx-tierbar">
              <span className="vx-tier-chip">{tierName(tier)}</span>
              <span>
                Odmeny podľa tvojho tieru{tier > 2 ? " (od SMART rovnaké)" : ""} · základ <b>{money(base)}</b>
              </span>
              <button type="button" className="vx-link" onClick={() => setView(view === "tiers" ? (opened ? "opened" : "offer") : "tiers")}>
                {view === "tiers" ? "Skryť tabuľku" : "Všetky tiery"}
              </button>
            </div>

            <div className="vx-body">
              {view === "tiers" ? (
                <TierTable tier={tier} />
              ) : view === "offer" && !opened ? (
                <div className="vx-offer">
                  <GiftBox open={opening} />
                  <p className="vx-lead">Pre teba je pripravený vianočný darček zadarmo.</p>
                  <ul className="vx-contents">
                    <li>
                      <b>{money(giftAmount(tier))}</b>
                      <span>kredit v krabici</span>
                    </li>
                    <li>
                      <b>24</b>
                      <span>adventných dvierok</span>
                    </li>
                    <li>
                      <b>{TICKETS_IN_GIFT} + denné</b>
                      <span>stieracie žreby</span>
                    </li>
                  </ul>
                  <div className="vx-kontra-line">
                    <span>Kontraband v krabici</span>
                    <KontraIcons drop={giftKontra(tier)} size={30} animate={false} plusPrefix />
                  </div>
                  <button type="button" className="vx-btn vx-btn-gold" onClick={openGift} disabled={opening}>
                    {opening ? "OTVÁRAM…" : "OTVORIŤ DARČEK"}
                  </button>
                  {!season ? <p className="vx-note">Mimo vianočnej sezóny – zobrazené len v náhľade.</p> : null}
                </div>
              ) : view === "opened" || (view === "offer" && opened) ? (
                <div className="vx-opened">
                  <div className="vx-opened-top">
                    <GiftBox open />
                    <div>
                      <p className="vx-lead">Veselé Vianoce! Tvoj darček je otvorený.</p>
                      {st.gift ? (
                        <div className="vx-claimed">
                          <small>KREDIT Z KRABICE</small>
                          <b>+{money(st.gift.amount)}</b>
                          <span>pripísané · tier {tierName(st.gift.tier)}</span>
                          {kontraCount(st.gift.kontra) > 0 ? <KontraIcons drop={st.gift.kontra} size={30} animate={!reduced} plusPrefix /> : null}
                        </div>
                      ) : (
                        <>
                        <button type="button" className="vx-btn vx-btn-gold" onClick={claimGift}>
                          VYZDVIHNÚŤ {money(giftAmount(tier))} + KONTRABAND
                        </button>
                        <div className="vx-kontra-line">
                          <KontraIcons drop={giftKontra(tier)} size={30} animate={false} plusPrefix />
                        </div>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="vx-cards">
                    <button type="button" className="vx-card vx-card-advent" onClick={() => setView("advent")}>
                      <span className="vx-card-art" aria-hidden="true">
                        <i>24</i>
                      </span>
                      <b>ADVENTNÝ KALENDÁR</b>
                      <span>{doorsLeft > 0 ? doorsLeft + " dvierok na otvorenie" : "Všetky dvierka otvorené"}</span>
                    </button>
                    <button type="button" className="vx-card vx-card-ticket" onClick={() => setView("tickets")}>
                      <span className="vx-card-art" aria-hidden="true">
                        <i>★</i>
                      </span>
                      <b>STIERACIE ŽREBY</b>
                      <span>{ticketsLeft > 0 ? ticketsLeft + " žrebov na zoškrabanie" : "Všetky žreby zoškrabané"}</span>
                    </button>
                  </div>
                  <p className="vx-total">
                    Spolu z vianočných darčekov: <b>{money(totalClaimed(st))}</b>
                  </p>
                  {kontraCount(claimedKontra(st)) > 0 ? (
                    <div className="vx-kontra-line">
                      <span>Kontraband z darčekov</span>
                      <KontraIcons drop={claimedKontra(st)} size={28} animate={false} plusPrefix />
                    </div>
                  ) : null}
                  <p className="vx-note">Darčeky platia do 29. 12. 2026 do polnoci. Zmeškané dvierka a denné žreby do toho času neprepadnú.</p>
                </div>
              ) : view === "advent" ? (
                <div className="vx-advent">
                  <div className="vx-adv-board">
                    <div className="vx-adv-grid">
                      {Array.from({ length: ADVENT_DAYS }, (_, i) => i + 1).map((d) => {
                        const got = st.doors[String(d)];
                        const unlocked = adventUnlocked(d, today);
                        return (
                          <button
                            key={d}
                            type="button"
                            className={"vx-door" + (got ? " is-open" : "") + (!unlocked ? " is-locked" : "") + (d === 24 ? " is-xmas" : "") + (adventX(d) > 2 && d !== 24 ? " is-sunday" : "")}
                            style={doorPos(d)}
                            onClick={() => openDoor(d)}
                            disabled={!unlocked || !!got}
                            aria-label={"Dvierka " + d + (got ? ", otvorené, " + money(got.amount) : unlocked ? "" : ", zamknuté")}
                          >
                            {got ? (
                              <>
                                <small>{d}</small>
                                <b>{doorMoney(got.amount)}</b>
                              </>
                            ) : (
                              <b>{d}</b>
                            )}
                            {kontraCount(doorKontra(d, tier)) > 0 ? <em className="vx-door-k" aria-label="obsahuje kontraband" /> : null}
                          </button>
                        );
                      })}
                      <div className="vx-adv-center" aria-hidden="true">
                        <svg viewBox="0 0 200 200">
                          <defs>
                            <radialGradient id="vxMoon" cx="50%" cy="50%" r="50%">
                              <stop offset="0" stopColor="#fff6cf" />
                              <stop offset="1" stopColor="#e8c36a" stopOpacity="0" />
                            </radialGradient>
                            <linearGradient id="vxSky" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0" stopColor="#0b1d4a" />
                              <stop offset="1" stopColor="#1d3f86" />
                            </linearGradient>
                          </defs>
                          <circle cx="100" cy="100" r="98" fill="url(#vxSky)" stroke="#e8c36a" strokeWidth="3" />
                          <circle cx="140" cy="58" r="30" fill="url(#vxMoon)" />
                          <circle cx="140" cy="58" r="12" fill="#fff3c4" />
                          {[
                            [30, 40],
                            [60, 26],
                            [90, 44],
                            [40, 80],
                            [170, 100],
                            [24, 120],
                            [110, 30],
                          ].map(([x, y], i) => (
                            <circle key={i} cx={x} cy={y} r="1.6" fill="#fff" opacity="0.85" />
                          ))}
                          <path d="M0 150 Q50 128 100 146 T200 142 V200 H0 Z" fill="#e9f1ff" />
                          <path d="M0 168 Q60 150 120 166 T200 160 V200 H0 Z" fill="#ffffff" />
                          {/* domčeky */}
                          <g>
                            <rect x="38" y="128" width="34" height="30" fill="#8e2b24" />
                            <path d="M32 130 L55 110 L78 130 Z" fill="#f4f7ff" stroke="#b9c6e6" />
                            <rect x="50" y="140" width="9" height="9" fill="#ffd36b" />
                            <rect x="118" y="122" width="40" height="36" fill="#6b3a22" />
                            <path d="M112 124 L138 100 L164 124 Z" fill="#f4f7ff" stroke="#b9c6e6" />
                            <rect x="126" y="134" width="9" height="9" fill="#ffd36b" />
                            <rect x="142" y="134" width="9" height="9" fill="#ffd36b" />
                            <rect x="134" y="146" width="8" height="12" fill="#3a1f12" />
                          </g>
                          {/* stromček */}
                          <g>
                            <rect x="92" y="150" width="6" height="12" fill="#5a3a1e" />
                            <path d="M95 96 L116 128 H74 Z" fill="#1f6b3a" />
                            <path d="M95 112 L122 148 H68 Z" fill="#1a5c31" />
                            <path d="M95 128 L128 164 H62 Z" fill="#15502a" />
                            <circle cx="95" cy="96" r="3.5" fill="#ffd86b" />
                            <circle cx="88" cy="124" r="2" fill="#ff5a5a" />
                            <circle cx="104" cy="136" r="2" fill="#ffd86b" />
                            <circle cx="84" cy="150" r="2" fill="#7fc8ff" />
                            <circle cx="108" cy="154" r="2" fill="#ff5a5a" />
                          </g>
                          <circle cx="100" cy="100" r="98" fill="none" stroke="#e8c36a" strokeWidth="3" />
                        </svg>
                      </div>
                    </div>
                  </div>
                  <div className="vx-adv-side">
                    <p className="vx-rule">
                      Dvierka 1–23 zo zmeškaného adventu sa dajú otvoriť teraz ako súčasť darčeka. Každé dvierka raz, do 29. 12. 2026 do polnoci.
                    </p>
                    <ul className="vx-legend">
                      <li>
                        <i className="vx-lg-n" /> Bežné dvierka <b>{money(adventAmount(1, tier))}</b>
                      </li>
                      <li>
                        <i className="vx-lg-s" /> Nedele 6, 13, 20 <b>{money(adventAmount(6, tier))}</b>
                      </li>
                      <li>
                        <i className="vx-lg-x" /> Štedrý deň 24 <b>{money(adventAmount(24, tier))}</b>
                      </li>
                    </ul>
                    <div className="vx-kontra-doors">
                      <span className="vx-kontra-h"><i className="vx-door-k is-static" /> Každé dvierka obsahujú kontraband</span>
                      <div className="vx-kontra-all">
                      {KONTRA_DOORS.map((d) => (
                        <div key={d} className="vx-kontra-row">
                          <b>{d}</b>
                          <KontraIcons drop={st.doors[String(d)]?.kontra ?? doorKontra(d, tier)} size={24} animate={false} plusPrefix />
                        </div>
                      ))}
                      </div>
                    </div>
                    <p className="vx-total">
                      Otvorené {Object.keys(st.doors).length} / 24 ·{" "}
                      <b>{money(Object.values(st.doors).reduce((a, d) => a + d.amount, 0))}</b>
                    </p>
                  </div>
                </div>
              ) : view === "tickets" ? (
                <div className="vx-tickets">
                  <p className="vx-rule">
                    V darčeku sú {TICKETS_IN_GIFT} žreby. Od 25. 12. do 6. 1. pribudne každý deň 1 ďalší; nevyzdvihnuté dni sa nestrácajú. Nájdi 3 rovnaké symboly
                    – vyhrávaš súčet súm na týchto poliach.
                  </p>
                  <div className="vx-tlist">
                    {ids.map((id) => {
                      const t = st.tickets.find((x) => x.id === id);
                      const done = !!t?.scratched;
                      return (
                        <button key={id} type="button" className={"vx-titem" + (done ? " is-done" : "")} onClick={() => startTicket(id)}>
                          <span className="vx-titem-art" aria-hidden="true">
                            ★
                          </span>
                          <span className="vx-titem-txt">
                            <b>{ticketLabel(id)}</b>
                            <small>{done ? (t!.prize > 0 ? "Výhra " + money(t!.prize) : "Bez výhry") : t ? "Rozostieraný" : "Nový · tier " + tierName(tier)}</small>
                            {kontraCount(ticketKontra(id, tier)) > 0 ? (
                              <span className="vx-titem-k">
                                <KontraIcons drop={done && t!.kontra ? t!.kontra : ticketKontra(id, tier)} size={20} animate={false} plusPrefix />
                                <small>kontraband{done ? " získaný" : ""}</small>
                              </span>
                            ) : null}
                          </span>
                          <span className="vx-titem-go">{done ? "POZRIEŤ" : "ZOŠKRABAŤ"}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : view === "scratch" && ticket ? (
                <div className="vx-scratchwrap">
                  <div className={"vx-ticket" + (ticket.scratched ? " is-done" : "")}>
                    <div className="vx-ticket-head">
                      <span className="vx-ticket-logo">
                        <b>P</b> PARKIZMUS
                      </span>
                      <span className="vx-ticket-title">Vianočná lotéria</span>
                      <span className="vx-ticket-free">ZADARMO</span>
                    </div>
                    <div className="vx-ticket-main">
                      <div className="vx-ticket-side">
                        <small>HLAVNÁ VÝHRA</small>
                        <b>{money(12 * tierBase(ticket.tier))}</b>
                        <span>tier {tierName(ticket.tier)}</span>
                      </div>
                      <div className="vx-panels">
                        {ticket.panels.map((p, i) => {
                          const win = winningSymbols(ticket.panels).has(p.sym);
                          const shown = cleared[i] || ticket.scratched;
                          return (
                            <div key={i} className={"vx-panel-cell" + (shown && win ? " is-win" : "") + (shown ? " is-shown" : "")}>
                              <span className="vx-psym">{p.sym}</span>
                              <span className="vx-pamt">{formatMoney(p.amount)}</span>
                              <ScratchLayer
                                done={!!shown}
                                reduced={reduced}
                                onDone={() =>
                                  setCleared((c) => {
                                    const n = c.slice();
                                    n[i] = true;
                                    return n;
                                  })
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="vx-ticket-foot">
                      <span>{ticketLabel(ticket.id)}</span>
                      <span>3 rovnaké symboly = súčet ich súm</span>
                    </div>
                  </div>
                  <div className="vx-scratch-actions">
                    {ticket.scratched ? (
                      <>
                      <p className={"vx-result" + (ticket.prize > 0 ? " is-win" : "")}>{ticket.prize > 0 ? "Výhra " + money(ticket.prize) + " pripísaná do kreditu" : "Tentoraz bez výhry"}</p>
                      {kontraCount(ticket.kontra) > 0 ? (
                        <div className="vx-kontra-line">
                          <span>Kontraband zo žrebu</span>
                          <KontraIcons drop={ticket.kontra} size={28} animate={!reduced} plusPrefix />
                        </div>
                      ) : null}
                      </>
                    ) : (
                      <>
                        <p className="vx-hint">Zoškrab všetkých 6 polí prstom alebo myšou.</p>
                        <button
                          type="button"
                          className="vx-btn"
                          onClick={() => {
                            setCleared(ticket.panels.map(() => true));
                          }}
                        >
                          ZOŠKRABAŤ VŠETKO
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {prizePop ? (
            <div className="vx-prize" role="status" onClick={() => setPrizePop(null)}>
              <div className={"vx-prize-card" + (prizePop.amount > 0 || kontraCount(prizePop.kontra) > 0 ? "" : " is-lose")} onClick={(e) => e.stopPropagation()}>
                <div className="vx-prize-rays" aria-hidden="true" />
                <small>{prizePop.title}</small>
                <b>{prizePop.amount > 0 ? "+" + money(prizePop.amount) : "0,00 €"}</b>
                {prizePop.sub ? <span>{prizePop.sub}</span> : null}
                {prizePop.amount > 0 ? <em>pripísané do kreditu</em> : null}
                {kontraCount(prizePop.kontra) > 0 ? (
                  <div className="vx-prize-kontra">
                    <KontraIcons drop={prizePop.kontra} size={40} animate={!reduced} plusPrefix />
                    <em>kontraband pridaný do Zostavy</em>
                  </div>
                ) : null}
                <button type="button" className="vx-btn vx-btn-gold" onClick={() => setPrizePop(null)}>
                  POKRAČOVAŤ
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function claimedKontra(st: VianoceState): KontraGift {
  let k = st.gift?.kontra ? addKontra(emptyKontra(), st.gift.kontra) : emptyKontra();
  for (const d of Object.values(st.doors)) k = addKontra(k, d.kontra);
  for (const t of st.tickets) if (t.scratched) k = addKontra(k, t.kontra);
  return k;
}

function TierTable({ tier }: { tier: number }) {
  return (
    <div className="vx-table-wrap">
      <table className="vx-table">
        <thead>
          <tr>
            <th>Tier</th>
            <th>Základ</th>
            <th>Darček</th>
            <th>Dvierka</th>
            <th>Nedeľa</th>
            <th>24. 12.</th>
            <th>Advent spolu</th>
          </tr>
        </thead>
        <tbody>
          {DECK_TIERS.map((t) => (
            <tr key={t.id} className={t.index === tier ? "is-me" : ""}>
              <td>
                <i style={{ background: t.color }} />
                {t.name}
              </td>
              <td>{formatMoney(t.bet)}</td>
              <td>{formatMoney(giftAmount(t.index))}</td>
              <td>{formatMoney(adventAmount(1, t.index))}</td>
              <td>{formatMoney(adventAmount(6, t.index))}</td>
              <td>{formatMoney(adventAmount(24, t.index))}</td>
              <td>{formatMoney(Array.from({ length: 24 }, (_, i) => adventAmount(i + 1, t.index)).reduce((a, b) => a + b, 0))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="vx-note">
        Základ = maximálna stávka tieru, najviac však základ tieru SMART (40 €). Darček = {GIFT_X}× základ. Dvierka = 1×, nedele 3×, Štedrý deň 6×. Stierací žreb: sumy na poliach 0,25× až 2× základ,
        výhra je súčet troch rovnakých symbolov. Odmena sa počíta podľa tieru v okamihu prevzatia.
      </p>
      <div className="vx-kontra-table">
        <h3 className="vx-kontra-title">KONTRABAND PODĽA TIERU</h3>
        {DECK_TIERS.map((t) => {
          let sum = addKontra(emptyKontra(), giftKontra(t.index));
          for (const d of KONTRA_DOORS) sum = addKontra(sum, doorKontra(d, t.index));
          for (const id of KONTRA_TICKET_IDS) sum = addKontra(sum, ticketKontra(id, t.index));
          return (
            <div key={t.id} className={"vx-ktier" + (t.index === tier ? " is-me" : "")}>
              <div className="vx-ktier-h">
                <span>
                  <i style={{ background: t.color }} />
                  {t.name}
                  {t.index > 2 ? <small> · ako SMART</small> : null}
                </span>
                <b>spolu {kontraCount(sum)} ks</b>
              </div>
              <div className="vx-ktier-grid">
                <div className="vx-krow">
                  <span>Krabica</span>
                  <KontraIcons drop={giftKontra(t.index)} size={26} animate={false} plusPrefix />
                </div>
                {KONTRA_DOORS.map((d) => (
                  <div key={d} className="vx-krow">
                    <span>Dvierka {d}</span>
                    <KontraIcons drop={doorKontra(d, t.index)} size={26} animate={false} plusPrefix />
                  </div>
                ))}
                {KONTRA_TICKET_IDS.map((id) => (
                  <div key={id} className="vx-krow">
                    <span>{id === "gift-2" ? "Žreb 2 z darčeka" : "Žreb " + dayLabel(id.slice(4))}</span>
                    <KontraIcons drop={ticketKontra(id, t.index)} size={26} animate={false} plusPrefix />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        <p className="vx-note">Kontraband ide do Zostavy rovnako ako z tiketov a bonusov. Kontraband zo žrebu dostaneš aj vtedy, keď žreb nevyhrá kredit. Od 4KA TV vyššie je kontraband rovnaký ako pri SMART.</p>
      </div>
    </div>
  );
}

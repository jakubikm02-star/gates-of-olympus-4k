import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
const VersusLobbyMascot = lazy(() => import("./VersusMascot").then((m) => ({ default: m.VersusLobbyMascot })));
import { DECK_PACKS, DECK_PARTS, PART_IDS, symbolArt, symbolDef } from "@/lib/slot/deck";
import { duelWinner, type Duel } from "@/lib/slot/duel";
import { formatHp } from "@/lib/slot/duel-hp";
import { LOBBY_LABEL, lobbyStatus, type LobbyPack, type SeatLive } from "@/lib/slot/versus-live";
import { useVersusUi } from "@/lib/slot/versus-store";
import { VersusManagerReward } from "./VersusManagerReward";
import "./versus-manager-reward.css";
import emblem from "@/assets/versus/mk-emblem.webp";
import "./versus-hud.css";

const packDef = (id: string) => DECK_PACKS.find((p) => p.id === id);

function Loot({ p }: { p: LobbyPack }) {
  const bp = p.bp ? symbolDef(p.bp) : undefined;
  return (
    <>
    <span className="vl-loot">
      {PART_IDS.filter((id) => (p.parts[id] ?? 0) > 0).map((id) => (
        <i key={id} title={DECK_PARTS[id].name}>
          <img src={DECK_PARTS[id].src} alt={DECK_PARTS[id].name} draggable={false} />+{p.parts[id]}
        </i>
      ))}
      {bp ? (
        <i className="is-bp">
          <img src={symbolArt(bp, 1)} alt="" draggable={false} />
          {bp.name}
        </i>
      ) : null}
    </span>
    {p.mgr ? <VersusManagerReward id={p.mgr.id} duplicate={p.mgr.duplicate} /> : null}
    </>
  );
}

/** Pack show at the winner's nameplate. Follows the winner live; packs left unopened play out by themselves. */
function PackShow({ live, mine }: { live: SeatLive; mine: boolean }) {
  const n = live.packs.length;
  const [auto, setAuto] = useState({ shown: 0, opening: false });
  const [stale, setStale] = useState(-1);
  useEffect(() => {
    if (live.opening < 0) return;
    const t = window.setTimeout(() => setStale(live.opening), 6000);
    return () => window.clearTimeout(t);
  }, [live.opening]);
  const manual = live.opening >= 0 && stale !== live.opening;
  const shown = Math.max(live.opened, auto.shown);
  useEffect(() => {
    if (!n || manual || shown >= n) return;
    const t = window.setTimeout(
      () => setAuto((a) => (a.opening ? { shown: shown + 1, opening: false } : { shown, opening: true })),
      auto.opening ? 1700 : shown === 0 ? 2500 : 1400,
    );
    return () => window.clearTimeout(t);
  }, [n, manual, shown, auto.opening]);
  if (!n) return <div className="vl-packs is-empty">Odmena sa pripravuje…</div>;
  const cur = manual ? live.opening : auto.opening ? shown : -1;
  const def = cur >= 0 && live.packs[cur] ? packDef(live.packs[cur]!.id) : undefined;
  return (
    <div className="vl-packs" aria-live="polite">
      {def ? (
        <div className="vl-opening" key={cur}>
          <span className="vl-pack-art">
            <img src={def.packSrc} alt="" draggable={false} />
          </span>
          <span>
            <small>{mine ? "OTVÁRAŠ BALÍČEK" : "OTVÁRA BALÍČEK"} {cur + 1}/{n}</small>
            <b>{def.name}</b>
          </span>
        </div>
      ) : null}
      <ul>
        {live.packs.map((p, i) => {
          const d = packDef(p.id);
          if (!d) return null;
          const open = i < shown && i !== cur;
          return (
            <li key={i} className={(open ? "is-open" : i === cur ? "is-cur" : "") + (open && p.mgr ? " has-mgr" : "")}>
              <img src={d.packSrc} alt="" draggable={false} />
              <span className="vl-pname">{d.name}</span>
              {open ? <Loot p={p} /> : <span className="vl-sealed">{i === cur ? "OTVÁRA SA…" : "ZATVORENÝ"}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function VersusLobby({
  duel,
  votes,
  onVote,
  onEnd,
  onOpenPacks,
  gain,
  note,
  children,
  overlay,
  winnerPacks,
}: {
  duel: Duel;
  votes: (string | null)[];
  onVote?: (v: "rematch" | "port") => void;
  onEnd: () => void;
  onOpenPacks?: () => void;
  gain: string;
  note: string;
  children?: ReactNode;
  overlay?: ReactNode;
  winnerPacks?: LobbyPack[];
}) {
  const ui = useVersusUi();
  const m = duel.you;
  const w = duelWinner(duel);
  const foe = duel.seats[1 - m]!.name;
  const status = (i: number) => lobbyStatus(votes[i], i === m ? 0 : ui.peerAgo);
  const peer = status(1 - m);
  const voted = votes[m] === "rematch";
  const title = duel.aborted ? "ZRUŠENÝ" : w == null ? "REMÍZA" : w === m ? "VÍŤAZSTVO" : "PREHRA";
  const why = duel.aborted
    ? "Súboj sa skončil bez výsledku, vstup sa vracia."
    : duel.forfeit != null
      ? duel.forfeit === m
        ? "Vzdal si sa alebo si vypadol zo súboja."
        : `${foe} sa vzdal alebo vypadol zo súboja.`
      : w == null
        ? "Oba automaty padli v tom istom ťahu."
        : w === m
          ? `K.O. · ${foe} skončil na 0 HP`
          : `K.O. · ${foe} zničil tvoj automat`;
  const canVote = !duel.aborted && Boolean(onVote);
  return (
    <div className="modal-back vl-back" role="presentation">
      <div className={"vl-card " + (w === m ? "is-win" : w == null ? "is-draw" : "is-loss")} role="dialog" aria-labelledby="duel-title">
        <header className="vl-head">
          <img src={emblem} alt="" draggable={false} />
          <div>
            <h2 id="duel-title">{title}</h2>
            <p className="vl-why">{why}</p>
          </div>
          {gain ? <b className="vl-gain">{gain}</b> : null}
        </header>
        <Suspense fallback={null}>
          <VersusLobbyMascot outcome={w === m ? "win" : w == null ? "draw" : "loss"} />
        </Suspense>
        <div className="vl-body">
          <p className="vl-kicker">
            <i /> ŽIVÉ LOBBY · KOLO {duel.round ?? 1}
            {ui.offline ? <em> · bez spojenia</em> : null}
          </p>
          {[m, 1 - m].map((i) => {
            const s = duel.seats[i]!;
            const st = status(i);
            const pct = Math.max(0, Math.min(100, ((s.hp ?? 0) / (s.maxHp ?? 1)) * 100));
            return (
              <section key={i} className={`vl-seat ${i === m ? "is-me" : "is-foe"} is-${st}${w === i ? " is-winner" : ""}`} data-status={st}>
                <div className="vl-plate">
                  <i className="vl-dot" aria-hidden="true" />
                  <b className="vl-nick">{s.name}</b>
                  {i === m ? <small className="vl-you">TY</small> : null}
                  {w === i ? <small className="vl-crown">VÍŤAZ</small> : null}
                  <span className="vl-state">{LOBBY_LABEL[st]}</span>
                </div>
                <div className="vl-hp">
                  <i style={{ width: pct + "%" }} />
                </div>
                <div className="vl-stats">
                  <span>
                    HP <b>{formatHp(s.hp ?? 0)}</b>/{formatHp(s.maxHp ?? 0)}
                  </span>
                  <span>
                    {i === m ? "DAL SI" : "DOSTAL SI"} <b>{formatHp(s.score)}</b>
                  </span>
                  <span>
                    ŤAHY <b>{s.have}</b>
                  </span>
                </div>
                {w === i && duel.forfeit == null ? (
                    <PackShow
                      live={
                        i === m
                          ? winnerPacks?.length
                            ? ui.mine.packs.length
                              ? { ...ui.mine, packs: ui.mine.packs.map((p, k) => (winnerPacks[k]?.id === p.id ? winnerPacks[k]! : p)) }
                              : { ...ui.mine, packs: winnerPacks }
                            : ui.mine
                          : ui.peer
                      }
                      mine={i === m}
                    />
                  ) : null}
                {i === m && onOpenPacks ? (
                  <button type="button" className="vl-btn is-ghost" onClick={onOpenPacks}>
                    OTVORIŤ BALÍČKY
                  </button>
                ) : null}
              </section>
            );
          })}
          {children}
          {note ? <p className="vl-note">{note}</p> : null}
        </div>
        <footer className="vl-foot">
          {canVote && peer !== "left" ? (
            <button type="button" className="vl-btn is-go" disabled={voted || peer === "away"} onClick={() => onVote!("rematch")}>
              {voted ? `ČAKÁM NA ${foe}…` : peer === "vote" ? "PRIJAŤ ĎALŠIE KOLO" : "ĎALŠIE KOLO"}
            </button>
          ) : null}
          {canVote && peer === "left" ? <p className="vl-gone">{foe} dobrovoľne odišiel z lobby.</p> : null}
          <button type="button" className="vl-btn" onClick={() => (canVote ? onVote!("port") : onEnd())}>
            ODÍSŤ
          </button>
        </footer>
      </div>
      {overlay}
    </div>
  );
}

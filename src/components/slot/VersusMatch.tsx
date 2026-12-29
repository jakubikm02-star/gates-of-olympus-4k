import { useEffect, useRef, useState } from "react";
import { challengeText } from "@/lib/slot/versus-match";
import { duelPoll } from "@/lib/slot/duel-api";
import {
  matchedRole,
  queueBeat,
  queueCancel,
  queuePoll,
  queueSearch,
  versusPlayerId,
  type QueueChallenge,
} from "@/lib/slot/versus-queue-api";
import { formatHp, type MachineHpBreakdown } from "@/lib/slot/duel-hp";
import { VersusChallengePrice, VersusEntryCard, useVersusQuote } from "./VersusEconomy";
import { bindWallet } from "@/lib/slot/versus-wallet";
import { VERSUS_WINNER_PACKS } from "@/lib/slot/versus-rewards";
import { formatMoney } from "@/lib/slot/format";
import "./live-hit.css";
import "./versus-match.css";

export interface MatchSelf {
  id: string;
  nick: string;
  tier: number;
  tierName: string;
}

export interface MatchedRoom {
  room: string;
  role: "host" | "guest";
  partnerId: string;
  partnerNick: string;
}

export interface VersusMatchPanelProps {
  self: MatchSelf;
  onClose: () => void;
  machineHp?: MachineHpBreakdown;
  bet?: number;
  credit?: number;
  ticketReserve?: number;
  onMatched?: (match: MatchedRoom) => string;
}

function validId(id: string): boolean {
  return /^[A-Za-z0-9-]{8,64}$/.test(id);
}

/** VERSUS setup without room codes: shared queue, one HĽADAŤ action, any tier with any tier. */
export function VersusMatchPanel({
  self,
  onClose,
  machineHp,
  bet = 1,
  credit = 0,
  ticketReserve = 0,
  onMatched,
}: VersusMatchPanelProps) {
  const selfId = versusPlayerId(self.id);
  self = { ...self, id: selfId };
  const [online, setOnline] = useState(0);
  const [looking, setLooking] = useState(0);
  const [searching, setSearching] = useState(false);
  const [partner, setPartner] = useState<{ id: string; nick: string; room: string } | null>(null);
  const [block, setBlock] = useState("");
  const [err, setErr] = useState("");
  const launched = useRef(false);
  const searchingRef = useRef(false);
  searchingRef.current = searching;

  void bet;
  const quote = useVersusQuote();
  const minCredit = +(quote.price + ticketReserve).toFixed(2);
  const noToken = quote.tokens < 1 && !partner;
  const short = noToken || credit < minCredit;
  useEffect(() => bindWallet(selfId), [selfId]);

  const takePair = (partnerId: string | null, room: string | null, nick: string | null) => {
    if (!partnerId || !room || launched.current) return;
    launched.current = true;
    void duelPoll(room)
      .then((snap) => {
        if (snap.phase === "done" || snap.forfeit != null) {
          launched.current = false;
          setPartner(null);
          setSearching(false);
          setBlock("Súper už nie je v hre. HĽADAŤ spojí len hráča, ktorý je práve online.");
          if (validId(self.id)) void queueCancel(self.id).catch(() => {});
          return;
        }
        finishPair(partnerId, room, nick);
      })
      .catch(() => {
        // Room not created yet: the paired opponent is about to open it.
        finishPair(partnerId, room, nick);
      });
  };

  const finishPair = (partnerId: string, room: string, nick: string | null) => {
    setSearching(false);
    setPartner({ id: partnerId, nick: nick || "SÚPER", room });
    if (!onMatched) return;
    const role = matchedRole(self.id, partnerId);
    const msg = onMatched({ room, role, partnerId, partnerNick: nick || "SÚPER" });
    if (msg) {
      launched.current = false;
      setBlock(msg);
    }
  };

  useEffect(() => {
    if (!validId(self.id)) {
      setErr("Účet sa ešte načítava. Skús o chvíľu.");
      return;
    }
    let stop = false;
    const beat = async () => {
      try {
        const b = await queueBeat(self.id, self.nick, self.tier);
        if (stop) return;
        setErr("");
        setOnline(b.online);
        setLooking(b.searching);
        if (b.pairedWith && b.room) takePair(b.pairedWith, b.room, null);
      } catch (e) {
        if (!stop) setErr(e instanceof Error ? e.message : "Fronta nie je dostupná.");
      }
    };
    void beat();
    const id = window.setInterval(() => void beat(), 2000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [self.id, self.nick, self.tier]);

  const search = () => {
    setBlock("");
    if (short) return;
    if (!validId(self.id)) {
      setErr("Účet sa ešte načítava. Skús o chvíľu.");
      return;
    }
    setSearching(true);
    void queueSearch(self.id, self.nick, self.tier)
      .then((r) => {
        if (r.pairedWith && r.room) takePair(r.pairedWith, r.room, r.pairedNick);
      })
      .catch((e) => {
        setSearching(false);
        setErr(e instanceof Error ? e.message : "Hľadanie zlyhalo.");
      });
  };

  const cancel = () => {
    setBlock("");
    setSearching(false);
    setPartner(null);
    launched.current = false;
    if (validId(self.id)) void queueCancel(self.id).catch(() => {});
  };

  const close = () => {
    if (searchingRef.current && validId(self.id) && !launched.current) void queueCancel(self.id).catch(() => {});
    onClose();
  };

  return (
    <div className="modal-back duel-setup-back" onClick={close} role="presentation">
      <div
        className="modal-card spend-card duel-card duel-setup vm-setup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="duel-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="duel-setup-head">
          <div>
            <h2 id="duel-title">VERSUS</h2>
            <p>Online · bez kódov · každý s každým</p>
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Zavrieť">
            ×
          </button>
        </header>

        <div className="duel-setup-body vm-body">
          <div className="vm-counts" aria-live="polite">
            <div className="vm-count is-online">
              <i className="vm-dot" aria-hidden="true" />
              <b>{online}</b>
              <span>ONLINE</span>
            </div>
            <div className="vm-count is-search">
              <b>{looking}</b>
              <span>HĽADÁ HRU</span>
            </div>
          </div>

          <div className="vm-tier">
            <small>Tvoj tier</small>
            <b>{self.tierName}</b>
            <span>Hráč · {self.nick}</span>
          </div>

          {machineHp ? (
            <div className="vm-hp-box" aria-label="Život tvojho automatu">
              <div className="vm-hp-top">
                <span>ŽIVOT TVOJHO AUTOMATU</span>
                <b>{formatHp(machineHp.maxHp)} HP</b>
              </div>
              <small>
                {machineHp.ownedCount} kariet · {machineHp.duplicateCount} duplikátov · {machineHp.contrabandCount} kontraband · tier stávka {machineHp.tierBet}
              </small>
            </div>
          ) : null}

          <VersusEntryCard />

          <div className="vm-rules-box">
            <span>
              <b>Točenia zadarmo</b>
            </span>
            <small>
              Víťaz: {VERSUS_WINNER_PACKS}× balíček od lekárnika (otváranie po jednom) · Porazený: náhodný kontraband
            </small>
          </div>

          {partner ? (
            <div className="vm-paired" role="status">
              <small>SPOJENÍ</small>
              <b>
                {self.nick} <em>VS</em> {partner.nick}
              </b>
              <span>Súboj sa spúšťa bez kódu.</span>
            </div>
          ) : searching ? (
            <div className="vm-waiting" role="status">
              <i className="vm-radar" aria-hidden="true" />
              <b>HĽADÁM SÚPERA…</b>
              <span>Keď niekto ďalší tiež klikne HĽADAŤ alebo prijme tvoju výzvu, spojí vás to samo.</span>
            </div>
          ) : (
            <p className="vm-lead">
              Klikni <b>HĽADAŤ</b>. Keď hľadá aj ďalší hráč, spojí vás to automaticky. Ostatným hráčom vyskočí výzva „{self.nick} hľadá výzvu, prijať?“.
            </p>
          )}

          {block || err || short ? (
            <p className="vm-warn" role="alert">
              {block || err || (noToken ? "Na vstup potrebuješ VERSUS token." : "") || `Málo kreditu na vstup · treba ${formatMoney(minCredit)}${ticketReserve > 0 ? " (s rezervou tiketu)" : ""}`}
            </p>
          ) : null}
        </div>

        <footer className="duel-setup-foot vm-foot">
          {partner ? (
            <button type="button" className="duel-cta vm-cancel" onClick={cancel}>
              NOVÉ HĽADANIE
            </button>
          ) : searching ? (
            <button type="button" className="duel-cta vm-cancel" onClick={cancel}>
              ZRUŠIŤ HĽADANIE
            </button>
          ) : (
            <button type="button" className="duel-cta" disabled={short} onClick={search}>
              {noToken ? "CHÝBA TOKEN" : "HĽADAŤ"}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

/** Challenge popup: "[meno] hľadá výzvu, prijať?" + PRIJAŤ. */
export function VersusChallenge({
  self,
  enabled,
  onAccepted,
}: {
  self: MatchSelf;
  enabled: boolean;
  onAccepted?: (match: MatchedRoom | null) => void;
}) {
  self = { ...self, id: versusPlayerId(self.id) };
  const [challenge, setChallenge] = useState<QueueChallenge | null>(null);
  const dismissed = useRef<Set<string>>(new Set());
  const canEnter = useVersusQuote().tokens > 0;
  enabled = enabled && canEnter;

  useEffect(() => {
    if (!enabled || !validId(self.id)) {
      setChallenge(null);
      return;
    }
    let stop = false;
    const tick = async () => {
      try {
        const list = await queuePoll(self.id, self.tier);
        if (stop) return;
        const next = list.find((c) => !dismissed.current.has(c.playerId + "@" + c.since)) ?? null;
        setChallenge(next);
      } catch {
        if (!stop) setChallenge(null);
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 2500);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [enabled, self.id, self.tier]);

  if (!challenge) return null;
  const key = challenge.playerId + "@" + challenge.since;
  const accept = () => {
    dismissed.current.add(key);
    setChallenge(null);
    void queueSearch(self.id, self.nick, self.tier)
      .then((r) => {
        if (r.pairedWith && r.room) {
          onAccepted?.({
            room: r.room,
            role: matchedRole(self.id, r.pairedWith),
            partnerId: r.pairedWith,
            partnerNick: r.pairedNick || challenge.nick,
          });
        } else onAccepted?.(null);
      })
      .catch(() => {});
  };
  const close = () => {
    dismissed.current.add(key);
    setChallenge(null);
  };

  return (
    <div className="live-hit is-massive vs-challenge" role="alertdialog" aria-label={challengeText(challenge.nick)}>
      <i className="lh-bar" aria-hidden="true" />
      <span className="lh-kicker">
        <span className="lh-tag">VERSUS · VÝZVA</span>
        <em>VS</em>
      </span>
      <b className="lh-nick">{challenge.nick}</b>
      <span className="vs-challenge-q">hľadá výzvu, prijať?</span>
      <VersusChallengePrice />
      <span className="vs-challenge-actions">
        <button type="button" className="vs-challenge-accept" onClick={accept}>
          PRIJAŤ
        </button>
        <button type="button" className="vs-challenge-dismiss" onClick={close} aria-label="Odmietnuť výzvu">
          ✕
        </button>
      </span>
    </div>
  );
}

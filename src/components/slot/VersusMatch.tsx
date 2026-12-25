import { useEffect, useState } from "react";
import {
  CHALLENGE_SHOW_MS,
  MATCH_CHANNEL,
  acceptChallenge,
  challengeKey,
  challengeText,
  dismissChallenge,
  myEntry,
  onlineCount,
  partnerOf,
  pendingChallenge,
  readState,
  markOnline,
  searchingCount,
  seedPreviewCrowd,
  simulateChallenge,
  startSearch,
  stopSearch,
  updateState,
  type PreviewState,
  type QueueEntry,
} from "@/lib/slot/versus-match";
import { formatHp, type MachineHpBreakdown } from "@/lib/slot/duel-hp";
import { DUEL_DEPOSIT_MULT, duelEntryCost } from "@/lib/slot/duel-deposit";
import { VERSUS_WINNER_PACKS } from "@/lib/slot/versus-rewards";
import { formatMoney } from "@/lib/slot/format";
import "./live-hit.css";
import "./versus-match.css";

/** Subscribe to the local preview queue (same tab writes + other tabs via BroadcastChannel / storage). */
function usePreviewState(): [PreviewState, (s: PreviewState) => void] {
  const [state, setState] = useState<PreviewState>(() => readState());
  useEffect(() => {
    const refresh = () => setState(readState());
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(MATCH_CHANNEL);
      bc.onmessage = refresh;
    } catch {
      bc = null;
    }
    window.addEventListener("storage", refresh);
    const id = window.setInterval(refresh, 1000);
    return () => {
      bc?.close();
      window.removeEventListener("storage", refresh);
      window.clearInterval(id);
    };
  }, []);
  return [state, setState];
}

export interface MatchSelf {
  id: string;
  nick: string;
  tier: number;
  tierName: string;
}

export interface VersusMatchPanelProps {
  self: MatchSelf;
  onClose: () => void;
  machineHp?: MachineHpBreakdown;
  bet?: number;
  credit?: number;
  ticketReserve?: number;
  onStartPreviewDuel?: (opponentName: string) => string;
}

/** VERSUS setup without room codes: counters + one HĽADAŤ action. Local preview queue. */
export function VersusMatchPanel({
  self,
  onClose,
  machineHp,
  bet = 1,
  credit = 0,
  ticketReserve = 0,
  onStartPreviewDuel,
}: VersusMatchPanelProps) {
  const [state, setState] = usePreviewState();
  const [block, setBlock] = useState("");

  useEffect(() => {
    setState(updateState((s) => seedPreviewCrowd(markOnline(s, self, Date.now()), self.tier, Date.now())));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [self.tier]);

  const me = myEntry(state, self.id);
  const partner = partnerOf(state, self.id);
  const searching = Boolean(me?.searching && !me.pairedWith);
  const online = onlineCount(state);
  const looking = searchingCount(state);
  const lookingTier = searchingCount(state, self.tier);

  const entry = duelEntryCost({ bet, need: 10, seats: 1 }).perSeat;
  const minCredit = +(entry + ticketReserve).toFixed(2);
  const short = credit < minCredit;

  const search = () => {
    setBlock("");
    setState(updateState((s) => startSearch(s, self, Date.now())));
  };
  const cancel = () => {
    setBlock("");
    setState(updateState((s) => stopSearch(s, self.id, Date.now())));
  };
  const challenge = () => setState(updateState((s) => simulateChallenge(s, self.tier, Date.now())));
  const launch = () => {
    if (!partner || !onStartPreviewDuel) return;
    const err = onStartPreviewDuel(partner.nick);
    if (err) setBlock(err);
    else setState(updateState((s) => stopSearch(s, self.id, Date.now())));
  };

  return (
    <div className="modal-back duel-setup-back" onClick={onClose} role="presentation">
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
            <p>Online · bez kódov · súper z rovnakého tieru</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Zavrieť">
            ×
          </button>
        </header>

        <div className="duel-setup-body vm-body">
          <p className="vm-preview" role="note">
            <b>LOKÁLNY NÁHĽAD</b> Párovanie beží len v tomto prehliadači. Živá fronta medzi telefónmi potrebuje novú tabuľku na serveri, ktorá ešte nie je nasadená.
          </p>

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
            <div className="vm-count is-tier">
              <b>{lookingTier}</b>
              <span>V TVOJOM TIERI</span>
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

          <div className="vm-rules-box">
            <span>
              <b>Vstup {DUEL_DEPOSIT_MULT}× stávka</b> ({formatMoney(entry)}) · <b>točenia zadarmo</b>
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
              <span>Obaja ste hľadali v tieri {self.tierName}. Automatické spárovanie bez kódu.</span>
            </div>
          ) : searching ? (
            <div className="vm-waiting" role="status">
              <i className="vm-radar" aria-hidden="true" />
              <b>HĽADÁM SÚPERA…</b>
              <span>Keď niekto z tieru {self.tierName} tiež klikne HĽADAŤ alebo prijme tvoju výzvu, spojí vás to samo.</span>
            </div>
          ) : (
            <p className="vm-lead">
              Klikni <b>HĽADAŤ</b>. Keď hľadá aj ďalší hráč z tvojho tieru, spojí vás to automaticky. Ostatným hráčom vyskočí výzva „{self.nick} hľadá výzvu, prijať?“.
            </p>
          )}

          {block || short ? (
            <p className="vm-warn" role="alert">
              {block || `Málo kreditu na vstup · treba ${formatMoney(minCredit)}${ticketReserve > 0 ? " (s rezervou tiketu)" : ""}`}
            </p>
          ) : null}

          <button type="button" className="vm-sim" onClick={challenge}>
            Náhľad: simulovať hráča, ktorý hľadá výzvu
          </button>
        </div>

        <footer className="duel-setup-foot vm-foot">
          {partner ? (
            <div className="vm-foot-row">
              {onStartPreviewDuel ? (
                <button type="button" className="duel-cta" disabled={short} onClick={launch}>
                  SPUSTIŤ HP SÚBOJ
                </button>
              ) : null}
              <button type="button" className="duel-cta vm-cancel" onClick={cancel}>
                NOVÉ HĽADANIE
              </button>
            </div>
          ) : searching ? (
            <button type="button" className="duel-cta vm-cancel" onClick={cancel}>
              ZRUŠIŤ HĽADANIE
            </button>
          ) : (
            <button type="button" className="duel-cta" onClick={search}>
              HĽADAŤ
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

/**
 * Challenge popup for other players, styled like the 100× live-hit card.
 * "[meno] hľadá výzvu, prijať?" + PRIJAŤ.
 */
export function VersusChallenge({ self, enabled }: { self: MatchSelf; enabled: boolean }) {
  const [state, setState] = usePreviewState();
  const [shownKey, setShownKey] = useState<string | null>(null);
  const challenge: QueueEntry | null = enabled ? pendingChallenge(state, self, Date.now()) : null;
  const key = challenge ? challengeKey(challenge) : null;

  useEffect(() => {
    if (!key) return;
    setShownKey(key);
    const t = window.setTimeout(() => {
      const c = readState().entries.find((e) => challengeKey(e) === key);
      if (c) setState(updateState((s) => dismissChallenge(s, c)));
    }, CHALLENGE_SHOW_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!challenge) return null;
  const accept = () => setState(updateState((s) => acceptChallenge(s, self, challenge, Date.now())));
  const close = () => setState(updateState((s) => dismissChallenge(s, challenge)));

  return (
    <div className="live-hit is-massive vs-challenge" role="alertdialog" aria-label={challengeText(challenge.nick)} key={shownKey ?? key}>
      <i className="lh-bar" aria-hidden="true" />
      <span className="lh-kicker">
        <span className="lh-tag">VERSUS · VÝZVA</span>
        <em>VS</em>
      </span>
      <b className="lh-nick">{challenge.nick}</b>
      <span className="vs-challenge-q">hľadá výzvu, prijať?</span>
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

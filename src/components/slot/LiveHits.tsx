import { useEffect, useState } from "react";
import { formatMoney, formatX } from "@/lib/slot/format";
import { liveHitDurationMs, liveHitHead, liveHitPoll, liveHitTier, type LiveHit } from "@/lib/slot/live-hit";
import "./live-hit.css";

interface Props {
  /** This phone. Its own hits are not shown. */
  selfId: string;
  /** Regular game is on screen (not the boot). */
  on: boolean;
  /** VERSUS / duel: the card stays off. */
  paused: boolean;
}

/** One other player's high-multiplier win. Highlights wins above 250× / 500× strongly. */
export function LiveHits({ selfId, on, paused }: Props) {
  const [hit, setHit] = useState<LiveHit | null>(null);
  const [queue, setQueue] = useState<LiveHit[]>([]);

  useEffect(() => {
    if (!on || paused) return;
    let stop = false;
    let after = 0;
    let ready = false;
    let dead = false;
    const pull = async () => {
      if (stop || dead) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        if (!ready) {
          after = await liveHitHead();
          ready = true;
          return;
        }
        const rows = await liveHitPoll(after, selfId);
        if (stop || rows.length === 0) return;
        after = rows[rows.length - 1].id;
        setQueue((q) => [...q, ...rows].slice(-4));
      } catch {
        dead = true;
      }
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 20_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [on, paused, selfId]);

  useEffect(() => {
    if (paused) {
      setHit(null);
      setQueue([]);
    }
  }, [paused]);

  useEffect(() => {
    if (hit || queue.length === 0) return;
    setHit(queue[0]);
    setQueue((q) => q.slice(1));
  }, [hit, queue]);

  useEffect(() => {
    if (!hit) return;
    const ms = liveHitDurationMs(hit.mult);
    const timer = window.setTimeout(() => setHit(null), ms);
    return () => window.clearTimeout(timer);
  }, [hit]);

  if (!hit || paused) return null;
  const tier = liveHitTier(hit.mult);
  const ms = liveHitDurationMs(hit.mult);
  const badge = tier === "mega" ? "MEGA VÝHRA" : tier === "massive" ? "MASÍVNA VÝHRA" : "VEĽKÁ VÝHRA";
  return (
    <div
      className={`live-hit is-${tier}`}
      style={{ ["--lh-ms" as string]: `${ms}ms` }}
      role="status"
      aria-live="polite"
      key={hit.id}
    >
      <i className="lh-bar" aria-hidden="true" />
      <span className="lh-kicker">
        <span className="lh-tag">{badge}</span>
        <em>{formatX(hit.mult)}</em>
      </span>
      <b className="lh-nick">{hit.nick}</b>
      <span className="lh-pay">
        <span className="lh-sub">vyhral na automate</span>
        <b>{formatMoney(hit.amount)}</b>
      </span>
    </div>
  );
}

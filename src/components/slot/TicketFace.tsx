import type { ReactElement } from "react";
import { PAY_SYMBOLS, SCATTER, TICKETS, canSrc, deckReelArtOf, payName, type PayId } from "@/lib/slot/symbols";
import { betMeter } from "@/lib/slot/bet-ticket";
import { formatMoney } from "@/lib/slot/format";
import { betTarget, jobDifficulty, jobShownGoal, sayCluster, signedMoney, type JobCard } from "@/lib/slot/spend";
import { urokRate } from "@/lib/slot/bet-ticket";
import { isTask, taskArt } from "./DrMaxTask";
import "./ticket-face.css";

/** Difficulty 1–5 as hazard triangles (filled up to the level). */
export function Hazard({ job, size = 11 }: { job: Pick<JobCard, "diff" | "floor">; size?: number }) {
  const level = jobDifficulty(job);
  return (
    <span className={`tf-hazard is-l${level}`} role="img" aria-label={`Obťažnosť ${level} z 5`} title={`Obťažnosť ${level} z 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} viewBox="0 0 24 22" width={size} height={size * 0.92} className={i <= level ? "on" : ""} aria-hidden="true">
          <path d="M12 1.6 23 20.4H1Z" />
          {i <= level ? <path className="ex" d="M11 7.5h2l-.35 7h-1.3ZM12 16.2a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z" /> : null}
        </svg>
      ))}
    </span>
  );
}

function payIcon(id: PayId): string {
  return deckReelArtOf(id) ?? PAY_SYMBOLS.find((p) => p.id === id)?.src ?? "";
}

function Icon({ src, miss = false, alt }: { src: string; miss?: boolean; alt: string }) {
  return (
    <span className={`tf-ico ${miss ? "is-miss" : ""}`}>
      <img src={src} alt={alt} draggable={false} />
    </span>
  );
}

/** Small drawn glyphs for goals that have no symbol art. */
function Glyph({ kind }: { kind: "dead" | "win" | "tumble" | "chain" | "duo" | "cash" }) {
  return (
    <span className={`tf-ico is-glyph is-${kind}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="100%" height="100%">
        {kind === "dead" ? (
          <>
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d="M7 12h10" />
          </>
        ) : kind === "win" ? (
          <path d="M12 2.5l2.6 6 6.4.6-4.9 4.3 1.5 6.3L12 16.4 6.4 19.7l1.5-6.3L3 9.1l6.4-.6Z" />
        ) : kind === "tumble" ? (
          <path d="M7 4v10M7 14l-3-3M7 14l3-3M17 8v10M17 18l-3-3M17 18l3-3" />
        ) : kind === "chain" ? (
          <path d="M9.5 14.5l5-5M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2" />
        ) : kind === "duo" ? (
          <>
            <circle cx="8.5" cy="12" r="4.5" />
            <circle cx="15.5" cy="12" r="4.5" />
          </>
        ) : (
          <path d="M16.5 6.5a6 6 0 1 0 0 11M5 10.5h9M5 13.5h9" />
        )}
      </svg>
    </span>
  );
}

interface Leg {
  kind: JobCard["kind"];
  template: string;
  need: number;
  payId?: PayId;
}

/** One goal as icon + count. Null when the goal has no compact form (feature tickets): caller shows text. */
function legFace(leg: Leg, key: string): ReactElement | null {
  const n = <b className="tf-n">×{leg.need}</b>;
  const pay = leg.payId;
  const t = leg.template;
  const wrap = (body: ReactElement, tag?: string) => (
    <span className="tf-leg" key={key}>
      {body}
      {n}
      {tag ? <em className="tf-tag">{tag}</em> : null}
    </span>
  );
  if (leg.kind === "symbol" && pay) return wrap(<Icon src={payIcon(pay)} alt={payName(pay)} />);
  if (leg.kind === "collect" && pay) return wrap(<Icon src={payIcon(pay)} alt={`${payName(pay)} bez výhry`} miss />);
  if (leg.kind === "deads") return wrap(<Glyph kind="dead" />, t === "sucho" ? "v rade" : undefined);
  if (leg.kind === "wins") {
    if (t === "duo") return wrap(<Glyph kind="duo" />);
    if (t === "retaz") return wrap(<Glyph kind="chain" />, "v rade");
    return wrap(<Glyph kind="win" />);
  }
  if (leg.kind === "chain") return wrap(<Glyph kind="tumble" />, "2+");
  if (leg.kind === "tumbles") {
    if (t === "plechovky") return wrap(<Icon src={canSrc(5)} alt="plechovky" />, "TV");
    return wrap(<Glyph kind="tumble" />);
  }
  if (leg.kind === "live") return wrap(<Icon src={SCATTER.src} alt="4KA TV" />);
  if (leg.kind === "ticket") return wrap(<Icon src={TICKETS.ulica.src} alt="pot lístok" />);
  if (leg.kind === "pdf") return wrap(<Icon src={payIcon("pdf")} alt="PDF" />, "8+");
  if (leg.kind === "signal") return wrap(<Icon src={canSrc(25)} alt="násobiče" />, "Mbps");
  if (leg.kind === "buy") return wrap(<Icon src={SCATTER.src} alt="kúpená 4KA TV" />, "kúpa");
  if (leg.kind === "cash")
    return (
      <span className="tf-leg" key={key}>
        <Glyph kind="cash" />
        <b className="tf-n">{formatMoney(leg.need)} €</b>
      </span>
    );
  return null;
}

const MODE_TAG = { tutovka: "TUTOVKA", poistka: "POISTKA", urok: "SADZBA" } as const;

/** The goal as pictures: symbol art instead of names, count instead of sentences. */
export function GoalFace({ job }: { job: JobCard }) {
  const label = sayCluster(jobShownGoal(job));
  if (job.bet) {
    return (
      <span className={`tf-goal is-bet is-${job.bet.mode}`} title={label} aria-label={label}>
        <em className={`tf-mode is-${job.bet.mode}`}>{MODE_TAG[job.bet.mode]}</em>
        <b className="tf-n">{betTarget(job.bet, job.limit)}</b>
      </span>
    );
  }
  if (job.kind === "hydra" && job.payId && job.payIdB) {
    return (
      <span className="tf-goal" title={label} aria-label={label}>
        {legFace({ kind: "symbol", template: "vyherne", need: job.need, payId: job.payId }, "a")}
        <i className="tf-plus">+</i>
        {legFace({ kind: "symbol", template: "vyherne", need: job.needB ?? 1, payId: job.payIdB }, "b")}
      </span>
    );
  }
  if (isTask(job)) {
    const art = taskArt(job);
    return (
      <span className="tf-goal is-task" title={label} aria-label={label}>
        <span className="tf-leg">
          <em className="dmt-verb">{art.verb}</em>
          <Icon src={art.src} alt={art.alt} />
          {art.second ? <><i className="dmt-join">{art.second.join}</i><Icon src={art.second.src} alt={art.second.alt} /></> : null}
          {job.combo === "and" ? null : <b className="tf-n">{job.template === "drmaxMix" ? `${job.need} b.` : `×${job.need}`}</b>}
          {job.template === "drmaxMix" ? <em className="tf-tag">mix</em> : null}
        </span>
      </span>
    );
  }
  const a = legFace({ kind: job.kind, template: job.template, need: job.need, payId: job.payId }, "a");
  const b = job.kindB
    ? legFace({ kind: job.kindB, template: job.templateB ?? "", need: job.needB ?? 1, payId: job.payIdB }, "b")
    : null;
  if (!a || (job.kindB && !b)) return <span className="tf-goal is-text" title={label}>{label}</span>;
  return (
    <span className="tf-goal" title={label} aria-label={label}>
      {a}
      {b ? (
        <>
          <i className="tf-plus">+</i>
          {b}
        </>
      ) : null}
    </span>
  );
}

/**
 * BURZA meter: 0 in the middle, the needle walks right when the player gets closer to the goal and left when
 * it drifts away. The goal (TUTOVKA, SADZBA) or the loss limit (POISTKA) is the flag on the scale.
 */
export function BetMeter({ job, big = false }: { job: JobCard; big?: boolean }) {
  const b = job.bet;
  if (!b) return null;
  const m = betMeter(b.mode, b.net, b.goal, b.prev);
  const pct = (v: number) => `${50 + v * 50}%`;
  const good = b.mode === "poistka" ? b.net >= 0 || b.net > -b.goal * 0.5 : b.net >= Math.min(0, b.goal);
  const label = `Bilancia ${signedMoney(b.net)} €, cieľ ${betTarget(b, job.limit)}`;
  return (
    <span className={`tf-meter ${big ? "is-big" : ""} ${good ? "is-good" : "is-bad"} trend-${m.trend}`} role="meter" aria-label={label} aria-valuenow={b.net} aria-valuemin={-Math.abs(b.goal)} aria-valuemax={Math.abs(b.goal)}>
      <span className="tf-track" aria-hidden="true">
        <i className="tf-zero" />
        <i className={`tf-flag is-${b.mode}`} style={{ left: pct(m.mark) }} />
        <i className="tf-fill" style={{ left: m.pos >= 0 ? "50%" : pct(m.pos), width: `${Math.abs(m.pos) * 50}%` }} />
        <i className="tf-needle" style={{ left: pct(m.pos) }} />
      </span>
      {big ? (
        <span className="tf-scale" aria-hidden="true">
          <em>{b.mode === "poistka" ? `−${formatMoney(b.goal)} €` : "−"}</em>
          <em>0</em>
          <em>{b.mode === "urok" ? `${urokRate(b.goalX, job.limit)} %` : b.mode === "tutovka" ? `+${formatMoney(b.goal)} €` : "+"}</em>
        </span>
      ) : null}
    </span>
  );
}

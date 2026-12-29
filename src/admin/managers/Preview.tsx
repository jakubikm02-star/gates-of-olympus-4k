/** Náhľad so skutočnými štýlmi hry. */
import { useState, type CSSProperties } from "react";
import { Shuffle, UserRound } from "lucide-react";
import { CURRENCIES, RANKS, ROLES, TIERS, TIER_SLOTS, customBonusText, customPercent, headlineOf, noticeLine, templateOf, type ArtSlot, type CustomManager } from "@/lib/slot/custom-managers";
import { CustomNoticeView } from "@/components/slot/managers/CustomNoticeView";
import "@/components/slot/managers.css";

export type Srcs = Partial<Record<ArtSlot, string>>;

function Art({ src, label }: { src?: string; label: string }) {
  return src ? <img src={src} alt="" draggable={false} /> : <span className="cma-ph"><UserRound size={34} strokeWidth={1.3} /><small>{label}</small></span>;
}

export function Preview({ m, src }: { m: CustomManager; src: Srcs }) {
  const [ti, setTi] = useState(4);
  const [rank, setRank] = useState(0);
  const [q, setQ] = useState(0);
  const t = templateOf(m.template), role = ROLES[t.role], tier = TIERS[ti]!;
  const name = m.name.trim() || "Nový manažér";
  const scene = src[TIER_SLOTS[ti]!];
  const quips = m.quips.filter((x) => x.trim());
  const style = { "--role": role.color, "--tier": tier.color, "--tier-ink": tier.ink } as CSSProperties;
  return (
    <div className="cma-prev">
      <div className="cma-tiers" role="group" aria-label="Tier náhľadu">
        {TIERS.map((x, i) => <button key={x.name} type="button" aria-pressed={i === ti} style={{ "--c": x.color } as CSSProperties} onClick={() => setTi(i)}>{x.name}</button>)}
      </div>
      <div className="mgr-root cma-stage" style={style}>
        <div className="cma-stage-top">
          <figure>
            <div className="mgr-card" data-selected="1" data-locked="0">
              <span className="mgr-card-tier">{tier.name}</span>
              <span className="mgr-card-active">AKTÍVNY</span>
              <span className="mgr-card-art"><Art src={scene || src.card} label="Obrázok karty" /></span>
              <span className="mgr-card-info">
                <span className="mgr-card-role"><i className="mgr-dot" />{role.label}</span>
                <span className="mgr-card-name">{name}</span>
                <span className="mgr-pips">{TIERS.map((x, i) => <i key={x.name} data-on={i <= ti ? "1" : "0"} style={{ "--pip": x.color } as CSSProperties} />)}</span>
              </span>
            </div>
            <figcaption>Karta v zbierke</figcaption>
          </figure>
          <div className="cma-stage-side">
            <figure>
              <div className="mgr-duty-slot" data-empty="0" data-leaving="0"><span className="mgr-duty-art">{src.face ? <img src={src.face} alt="" /> : null}</span><span className="mgr-duty-name">{name}</span></div>
              <figcaption>Lišta aktívnych</figcaption>
            </figure>
            <figure className="cma-pack">
              <div><em>MANAŽÉR · {tier.name}</em><span><Art src={scene || src.portrait || src.card} label="Portrét" /></span><b>{name}</b></div>
              <figcaption>Otvorenie balíčka</figcaption>
            </figure>
          </div>
        </div>
        <figure>
          <div className="mgr-detail">
            <div className="mgr-hero">
              <div className="mgr-hero-art" data-locked="0"><Art src={scene || src.portrait || src.card} label="Portrét" /></div>
              <div className="mgr-hero-text">
                <span className="mgr-role-badge"><i className="mgr-dot" />{role.label}</span>
                <h3>{name}</h3>
                <span className="mgr-hero-tier">TIER {ti + 1} · {tier.name}</span>
                <p className="mgr-trait">{m.desc || t.about}</p>
              </div>
            </div>
            <div className="mgr-bonus" data-locked="0">
              <span className="mgr-bonus-label">TRVALÝ BONUS · {role.part.toUpperCase()}</span>
              <strong>{customBonusText(m, ti, rank)}</strong>
              <span className="mgr-bonus-state">Aktívny: platí najvyššia vlastnená verzia.</span>
            </div>
          </div>
          <figcaption>Detail manažéra</figcaption>
        </figure>
        <figure>
          <CustomNoticeView key={q + m.template} empty={<UserRound size={26} strokeWidth={1.4} />} n={{ face: src.face ?? "", title: headlineOf({ ...m, name }), ...noticeLine(m, customPercent(m, ti, rank)), quip: quips.length ? quips[q % quips.length]! : "", icon: m.template === "odtah" ? CURRENCIES[m.currency].src : undefined, template: m.template }} />
          <figcaption>Oznam v hre</figcaption>
        </figure>
      </div>
      <div className="pa-row-a wrap">
        <select className="pa-select" aria-label="Stupeň náhľadu" value={rank} onChange={(e) => setRank(Number(e.target.value))}>{RANKS.map((r, i) => <option key={r} value={i}>{r}</option>)}</select>
        {quips.length > 1 ? <button type="button" className="pa-btn sm" onClick={() => setQ(q + 1)}><Shuffle size={14} />Ďalšia hláška</button> : null}
      </div>
      {t.kind === "boost" ? <p className="pa-note">Pri trvalom efekte sa oznam ukáže najviac raz za 90 sekúnd.</p> : null}
    </div>
  );
}

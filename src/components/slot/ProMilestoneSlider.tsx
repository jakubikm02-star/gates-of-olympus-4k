import { useEffect, useRef, useState, type CSSProperties } from "react";
import { detectProWinMilestones, levelOf, symbolArt, symbolDef, type DeckState, type ProWinMilestone } from "@/lib/slot/deck";
import { getServerDeck } from "@/lib/slot/deck-store";
import "./pro-milestone.css";

const SHOW_MS = 5000;
const OUT_MS = 380;

/** Vysúvacie okno pri kufri (Zostava) pre každý míľnik 25 výhier na PRO. Nikdy neblokuje klik. */
export function ProMilestoneSlider({ deck }: { deck: DeckState }) {
  const prev = useRef(deck);
  // Pri štarte je prvý stav serverový starter deck. Načítané uloženie nie je nový míľnik.
  const baselineReady = useRef(deck !== getServerDeck());
  const [queue, setQueue] = useState<ProWinMilestone[]>([]);
  const [phase, setPhase] = useState<"in" | "out">("in");
  const [pos, setPos] = useState<{ style: CSSProperties; cls: string } | null>(null);

  useEffect(() => {
    if (!baselineReady.current) {
      prev.current = deck;
      if (deck !== getServerDeck()) baselineReady.current = true;
      return;
    }
    const found = detectProWinMilestones(prev.current, deck);
    prev.current = deck;
    if (found.length) setQueue((q) => [...q, ...found]);
  }, [deck]);

  const cur = queue[0];
  useEffect(() => {
    if (!cur) return;
    const el = document.querySelector<HTMLElement>("[data-deck-trunk]");
    if (el) {
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const below = r.top + r.height / 2 < vh / 2;
      const leftSide = r.left + r.width / 2 < vw / 2;
      const style: CSSProperties = below ? { top: Math.round(r.bottom + 10) } : { bottom: Math.round(vh - r.top + 10) };
      if (leftSide) style.left = Math.max(8, Math.round(r.left));
      else style.right = Math.max(8, Math.round(vw - r.right));
      setPos({ style, cls: (below ? " is-below" : " is-above") + (leftSide ? " is-left" : " is-right") });
    } else setPos(null);
    setPhase("in");
    const t1 = window.setTimeout(() => setPhase("out"), SHOW_MS);
    const t2 = window.setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS + OUT_MS);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [cur]);

  if (!cur) return null;
  const def = symbolDef(cur.id);
  const art = def ? (def.tierIndex > 0 ? symbolArt(def, levelOf(deck, def.id) || 1) : def.src) : "";
  const pct = Math.min(100, (cur.milestone / cur.required) * 100);
  return (
    <div
      className={"pms " + (phase === "out" ? "is-out" : "is-in") + (cur.ready ? " is-ready" : "") + (pos ? pos.cls : " is-below is-right")}
      style={pos ? pos.style : undefined}
      role="status"
      aria-live="polite"
    >
      <span className="pms-arrow" aria-hidden="true" />
      {art ? <img className="pms-art" src={art} alt="" draggable={false} /> : null}
      <div className="pms-body">
        <span className="pms-tag">{cur.ready ? "PRO PRIPRAVENÉ!" : "PRO POSTUP"}</span>
        <b className="pms-name">{def?.name ?? cur.id}</b>
        <div className="pms-bar"><i style={{ width: pct + "%" }} /></div>
        <span className="pms-count">{cur.milestone}/{cur.required}</span>
      </div>
    </div>
  );
}

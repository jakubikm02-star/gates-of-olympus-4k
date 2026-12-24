import { useEffect, useMemo, useState } from "react";
import { type BoardRow } from "@/lib/slot/board-api";
import {
  ERA_START,
  coveredDays,
  eraAllTime,
  eraBalance,
  eraRange,
  eraWeekly,
  loadEra,
  type DayArchive,
} from "@/lib/slot/board-era";
import { EraPriceBoard, PriceBoard } from "./Leaderboard";
import "./board-era.css";

export type BoardCat = "all" | "week" | "balance" | "legacy";

const CATS: { id: BoardCat; label: string; sub: string }[] = [
  { id: "all", label: "ALL TIME HIGH", sub: "nový rebríček" },
  { id: "week", label: "WEEKLY", sub: "tento týždeň" },
  { id: "balance", label: "DO VÝPLATY ĎALEKO", sub: "týždenná bilancia" },
  { id: "legacy", label: "LEGACY", sub: "staré top výhry" },
];


export interface BoardHubProps {
  isMine: (row: BoardRow) => boolean;
  /** Legacy: pôvodná tabuľa DNES / CELKOVO. */
  legacyRows: BoardRow[];
  legacyScope: "today" | "all";
  onLegacyScope: (s: "today" | "all") => void;
  legacyErr?: string;
  /** Demo v tutoriáli: vzorové dáta, nič sa nenačítava ani neukladá. */
  demo?: { archive: DayArchive; today: string; cat?: BoardCat };
  initialCat?: BoardCat;
}

export function BoardHub({ isMine, legacyRows, legacyScope, onLegacyScope, legacyErr, demo, initialCat = "all" }: BoardHubProps) {
  const [cat, setCat] = useState<BoardCat>(demo?.cat ?? initialCat);
  const [archive, setArchive] = useState<DayArchive>(demo?.archive ?? {});
  const [today, setToday] = useState(demo?.today ?? ERA_START);
  const [server, setServer] = useState(false);
  const [legacySub, setLegacySub] = useState<"today" | "all">(legacyScope);
  useEffect(() => {
    if (demo) {
      setArchive(demo.archive);
      setToday(demo.today);
      return;
    }
    let stop = false;
    const load = () =>
      void loadEra(true).then((d) => {
        if (stop) return;
        setArchive(d.archive);
        setToday(d.today);
        setServer(d.server);
      });
    load();
    const iv = window.setInterval(load, 60_000);
    return () => {
      stop = true;
      window.clearInterval(iv);
    };
  }, [demo]);
  useEffect(() => setLegacySub(legacyScope), [legacyScope]);

  const all = useMemo(() => eraAllTime(archive, today), [archive, today]);
  const week = useMemo(() => eraWeekly(archive, today), [archive, today]);
  const bal = useMemo(() => eraBalance(archive, today), [archive, today]);
  const mineEra = (r: BoardRow) => isMine(r);

  const range = eraRange(cat === "all" ? "all" : "week", today);
  const cov = coveredDays(archive, range.from, range.to);
  const partial = !demo && !server && cov.have < cov.total;
  const partialNote =
    "Dnešok je živý z tabule. Staršie dni obdobia sú len z denných tabúľ uložených v tomto zariadení (" +
    cov.have +
    " z " +
    cov.total +
    " dní), takže nejde o úplný spoločný súčet za celé obdobie.";

  return (
    <div className="be-hub" data-cat={cat}>
      <div className="be-cats" role="tablist" aria-label="Kategórie rebríčka">
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={cat === c.id}
            className={"be-cat is-" + c.id + (cat === c.id ? " on" : "")}
            onClick={() => setCat(c.id)}
          >
            <b>{c.label}</b>
            <small>{c.sub}</small>
          </button>
        ))}
      </div>

      {cat === "legacy" ? (
        <div className="be-legacy">
          <p className="be-legacy-note">
            <b>LEGACY</b> · pôvodný rebríček top výhier s tiermi a silou Zostavy. História ostáva celá zachovaná.
          </p>
          <PriceBoard
            rows={legacyRows}
            scope={legacySub}
            onScope={(s) => {
              setLegacySub(s);
              onLegacyScope(s);
            }}
            isMine={isMine}
            sample={Boolean(demo)}
            note={legacyRows.length === 0 && !legacyErr ? "Zatiaľ tu nikto nie je." : undefined}
          />
        </div>
      ) : (
        <div className={"be-era is-" + cat} aria-live="polite">
          {cat === "all" || cat === "week" ? (
            <EraPriceBoard
              subtitle={
                cat === "all"
                  ? "Ports of Parkizmus · all time high"
                  : "Ports of Parkizmus · weekly · od pondelka"
              }
              lead={
                cat === "all"
                  ? "Najväčšia jedna výhra každého hráča od štartu nového rebríčka. Staré rekordy sú v LEGACY."
                  : "Najväčšia jedna výhra každého hráča v tomto týždni (od pondelka). V pondelok začína odznova."
              }
              sample={Boolean(demo)}
              note={partial ? partialNote : undefined}
              rows={cat === "all" ? all : week}
              isMine={mineEra}
            />
          ) : (
            <EraPriceBoard
              subtitle={"Ports of Parkizmus · týždenná bilancia"}
              lead="Aktuálna bilancia tohto týždňa = vyhrané − stavené od pondelka po dnešok, vrátane dnešných priebežných výsledkov. Hore TOP PLUS: tí, ktorí sú práve najviac v pluse. Dole TOP MÍNUS: tí, ktorí sú práve najviac v mínuse. V pondelok sa počíta odznova."
              sample={Boolean(demo)}
              note={partial ? partialNote : undefined}
              balance={bal}
              isMine={mineEra}
            />
          )}
        </div>
      )}
    </div>
  );
}

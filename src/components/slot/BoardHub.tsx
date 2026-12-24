import { useEffect, useMemo, useState } from "react";
import { boardNickLabel, isAnonNick, type BoardRow } from "@/lib/slot/board-api";
import {
  ERA_START,
  coveredDays,
  eraAllTime,
  eraBalance,
  eraRange,
  eraWeekly,
  loadEra,
  type DayArchive,
  type EraRow,
} from "@/lib/slot/board-era";
import { PriceBoard } from "./Leaderboard";
import "./board-era.css";

export type BoardCat = "all" | "week" | "balance" | "legacy";

const CATS: { id: BoardCat; label: string; sub: string }[] = [
  { id: "all", label: "ALL TIME HIGH", sub: "nový rebríček" },
  { id: "week", label: "WEEKLY", sub: "tento týždeň" },
  { id: "balance", label: "DO VÝPLATY ĎALEKO", sub: "týždenná bilancia" },
  { id: "legacy", label: "LEGACY", sub: "staré top výhry" },
];

const fmt = (n: number) => Math.round(n).toLocaleString("sk-SK");
const fmtBal = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.round(Math.abs(n)).toLocaleString("sk-SK");
const daySk = (d: string) => {
  const [y, m, dd] = d.split("-");
  return dd && m ? Number(dd) + ". " + Number(m) + ". " + y : d;
};

function Medal({ rank }: { rank: number }) {
  return (
    <span className={"be-rank" + (rank <= 3 ? " is-m" + rank : "")} aria-label={rank + ". miesto"}>
      {rank}
    </span>
  );
}

function WinRow({ row, rank, mine }: { row: EraRow; rank: number; mine: boolean }) {
  const x = row.stake > 0 && row.best > 0 ? row.best / row.stake : 0;
  return (
    <li className={"be-row" + (mine ? " is-me" : "") + (rank <= 3 ? " is-top is-top" + rank : "")}>
      <Medal rank={rank} />
      <div className="be-who">
        <b className={isAnonNick(row.nick) ? "is-anon" : ""}>{boardNickLabel(row.nick)}</b>
        {mine ? <em>TY</em> : null}
        <small>
          {row.how || "výhra"} · {daySk(row.day)}
        </small>
      </div>
      <div className="be-val">
        <strong>{fmt(row.best)}</strong>
        <small>{x > 0 && x < 6200 ? (x >= 100 ? fmt(x) : x.toFixed(2).replace(".", ",")) + "× stávky" : "kredit"}</small>
      </div>
    </li>
  );
}

function BalRow({ row, rank, mine, side }: { row: EraRow; rank: number; mine: boolean; side: "plus" | "minus" }) {
  return (
    <li className={"be-row is-" + side + (mine ? " is-me" : "")}>
      <Medal rank={rank} />
      <div className="be-who">
        <b className={isAnonNick(row.nick) ? "is-anon" : ""}>{boardNickLabel(row.nick)}</b>
        {mine ? <em>TY</em> : null}
        <small>
          stavené {fmt(row.wagered)} · vyhrané {fmt(row.paid)}
        </small>
      </div>
      <div className="be-val">
        <strong>{fmtBal(row.balance)}</strong>
        <small>bilancia</small>
      </div>
    </li>
  );
}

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
  const mineEra = (r: EraRow) => isMine(r as unknown as BoardRow);

  const range = eraRange(cat === "all" ? "all" : "week", today);
  const cov = coveredDays(archive, range.from, range.to);
  const partial = !demo && !server && cov.have < cov.total;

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
        <section className={"be-board is-" + cat} aria-live="polite">
          <header className="be-head">
            <div>
              <span className="be-kicker">PORTS OF PARKIZMUS · REBRÍČEK</span>
              <h3>{CATS.find((c) => c.id === cat)!.label}</h3>
            </div>
            <span className="be-range">
              {cat === "all" ? "od " + daySk(ERA_START) : daySk(range.from) + " – " + daySk(range.to)}
            </span>
          </header>
          {demo ? <p className="be-sample">UKÁŽKA · vzoroví hráči z tutoriálu</p> : null}

          {cat === "all" || cat === "week" ? (
            <>
              <p className="be-lead">
                {cat === "all"
                  ? "Najväčšia jedna výhra každého hráča od štartu nového rebríčka. Staré rekordy sú v LEGACY."
                  : "Najväčšia jedna výhra každého hráča v tomto týždni (od pondelka). V pondelok začína odznova."}
              </p>
              {(cat === "all" ? all : week).length ? (
                <ol className="be-list">
                  {(cat === "all" ? all : week).slice(0, 40).map((r, i) => (
                    <WinRow key={r.id || r.nick} row={r} rank={i + 1} mine={mineEra(r)} />
                  ))}
                </ol>
              ) : (
                <p className="be-empty">Zatiaľ tu nie je žiadna výhra. Prvý záznam môže byť tvoj.</p>
              )}
            </>
          ) : (
            <>
              <p className="be-lead">
                Aktuálna bilancia tohto týždňa = vyhrané − stavené od pondelka po dnešok, vrátane dnešných priebežných
                výsledkov. Hore tí, ktorí sú práve najviac v pluse, dole tí, ktorí sú práve najviac v mínuse. V pondelok sa
                počíta odznova.
              </p>
              <div className="be-balance">
                <div className="be-side is-plus">
                  <h4>
                    <span aria-hidden="true">▲</span> TOP PLUS
                  </h4>
                  {bal.plus.length ? (
                    <ol className="be-list">
                      {bal.plus.slice(0, 10).map((r, i) => (
                        <BalRow key={r.id || r.nick} row={r} rank={i + 1} mine={mineEra(r)} side="plus" />
                      ))}
                    </ol>
                  ) : (
                    <p className="be-empty">Tento týždeň zatiaľ nikto nie je v pluse.</p>
                  )}
                </div>
                <div className="be-side is-minus">
                  <h4>
                    <span aria-hidden="true">▼</span> TOP MÍNUS
                  </h4>
                  {bal.minus.length ? (
                    <ol className="be-list">
                      {bal.minus.slice(0, 10).map((r, i) => (
                        <BalRow key={r.id || r.nick} row={r} rank={i + 1} mine={mineEra(r)} side="minus" />
                      ))}
                    </ol>
                  ) : (
                    <p className="be-empty">Tento týždeň zatiaľ nikto nie je v mínuse.</p>
                  )}
                </div>
              </div>
            </>
          )}
          {partial ? (
            <p className="be-foot">
              Dnešok je živý z tabule. Staršie dni obdobia sú len z denných tabúľ uložených v tomto zariadení ({cov.have} z{" "}
              {cov.total} dní), takže nejde o úplný spoločný súčet za celé obdobie.
            </p>
          ) : null}
        </section>
      )}
    </div>
  );
}

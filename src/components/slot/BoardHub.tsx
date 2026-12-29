import { useEffect, useMemo, useState } from "react";
import { fetchBoard, readNick, type BoardRow } from "@/lib/slot/board-api";
import {
  ERA_START,
  coveredDays,
  eraAllTime,
  eraBalance,
  eraRange,
  eraToday,
  eraWeekly,
  loadEra,
  ownServerExtraBefore,
  weekStart,
  withOwnLocalExtra,
  withOwnOffBoard,
  type DayArchive,
} from "@/lib/slot/board-era";
import { readLedger, weekOffBoard } from "@/lib/slot/credit-ledger";
import { EraPriceBoard } from "./Leaderboard";
import "./board-era.css";

export type BoardCat = "day" | "all" | "week" | "balance";

const CATS: { id: BoardCat; label: string; sub: string }[] = [
  { id: "day", label: "DNES", sub: "denný · 24 h" },
  { id: "all", label: "ALL TIME HIGH", sub: "nový rebríček" },
  { id: "week", label: "WEEKLY", sub: "tento týždeň" },
  { id: "balance", label: "DO VÝPLATY ĎALEKO", sub: "týždenná bilancia" },
];


export interface BoardHubProps {
  isMine: (row: BoardRow) => boolean;
  /** Demo v tutoriáli: vzorové dáta, nič sa nenačítava ani neukladá. */
  demo?: { archive: DayArchive; today: string; cat?: BoardCat };
  initialCat?: BoardCat;
}

export function BoardHub({ isMine, demo, initialCat = "all" }: BoardHubProps) {
  const [cat, setCat] = useState<BoardCat>(demo?.cat ?? initialCat);
  const [archive, setArchive] = useState<DayArchive>(demo?.archive ?? {});
  const [today, setToday] = useState(demo?.today ?? ERA_START);
  const [server, setServer] = useState(false);
  const [extraReady, setExtraReady] = useState(false);
  // ULT-190: bývalý denný rebríček (board_today) – najväčšia výhra každého hráča za dnešný deň.
  const [dayRows, setDayRows] = useState<BoardRow[]>([]);
  const [dayErr, setDayErr] = useState("");
  useEffect(() => {
    if (demo) {
      setArchive(demo.archive);
      setToday(demo.today);
      return;
    }
    let stop = false;
    const load = () => {
      void loadEra(true).then((d) => {
        if (stop) return;
        setArchive(d.archive);
        setToday(d.today);
        setServer(d.server);
        setExtraReady(d.extraReady);
      });
      void fetchBoard("today", true)
        .then((list) => {
          if (stop) return;
          setDayRows(list);
          setDayErr("");
        })
        .catch(() => {
          if (!stop) setDayErr("Dennú tabuľu sa nepodarilo načítať.");
        });
    };
    load();
    const iv = window.setInterval(load, 60_000);
    return () => {
      stop = true;
      window.clearInterval(iv);
    };
  }, [demo]);

  const day = useMemo(() => {
    if (demo) return eraToday(demo.archive[demo.today] ?? [], demo.today);
    const live = dayRows.length ? dayRows : (archive[today] ?? []);
    return eraToday(live, today);
  }, [demo, dayRows, archive, today]);
  const all = useMemo(() => eraAllTime(archive, today), [archive, today]);
  const week = useMemo(() => eraWeekly(archive, today), [archive, today]);
  // ULT-144: bez stĺpca extra vlastný riadok berie lokálny denník, ostatní ostávajú paid − wagered.
  // So stĺpcom extra každý riadok už má paid − wagered + extra; vlastný lokálny denník extra nahradí, nepripočíta.
  const bal = useMemo(() => {
    const base = eraBalance(archive, today);
    if (demo) return base;
    const ws = weekStart(today);
    const from = ws > ERA_START ? ws : ERA_START;
    const mineIds = Object.values(archive)
      .flat()
      .find((r) => isMine(r));
    const mine = { id: mineIds?.id ?? "", nick: mineIds?.nick || readNick() || "Ty", isMine };
    const off = weekOffBoard(from, today);
    if (!extraReady) return withOwnOffBoard(base, off, mine, today);
    if (off === null) return base;
    const ledger = readLedger();
    const before = ledger && ledger.since > from ? ownServerExtraBefore(archive, from, ledger.since, isMine) : 0;
    return withOwnLocalExtra(base, Math.round((off + before) * 100) / 100, mine, today);
    // isMine je nová funkcia pri každom rendere; archív a deň stačia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archive, today, demo, extraReady]);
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

      <div className={"be-era is-" + cat} aria-live="polite">
          {cat === "day" ? (
            <EraPriceBoard
              subtitle={"Ports of Parkizmus · dnes · " + today.split("-").reverse().join(". ")}
              lead="Najväčšia jedna výhra každého hráča za dnešný deň (od polnoci do polnoci, Europe/Bratislava). O polnoci začína odznova."
              sample={Boolean(demo)}
              note={dayErr && day.length === 0 ? dayErr : undefined}
              empty="Dnes tu zatiaľ nikto nie je. Prvý záznam môže byť tvoj."
              rows={day}
              isMine={mineEra}
              scope="today"
            />
          ) : cat === "all" || cat === "week" ? (
            <EraPriceBoard
              subtitle={
                cat === "all"
                  ? "Ports of Parkizmus · all time high"
                  : "Ports of Parkizmus · weekly · od pondelka"
              }
              lead={
                cat === "all"
                  ? "Najväčšia jedna výhra každého hráča od štartu nového rebríčka."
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
              lead={
                extraReady
                  ? "Aktuálna bilancia tohto týždňa = vyhrané − stavené + ostatné pohyby kreditu od pondelka po dnešok, vrátane dnešných priebežných výsledkov. Pri každom hráčovi sú započítané aj tikety, nákupy, upgrady, kaucia VERSUS, exekúcia a darčeky, ktoré jeho zariadenie poslalo ako denný súčet. Pohyby spred toho, ako si hráč túto zmenu načítal, sa spätne nedopočítajú. Hore TOP PLUS: tí, ktorí sú práve najviac v pluse. Dole TOP MÍNUS: tí, ktorí sú práve najviac v mínuse. V pondelok sa počíta odznova."
                  : "Aktuálna bilancia tohto týždňa = všetky zisky − všetky výdavky kreditu od pondelka po dnešok, vrátane dnešných priebežných výsledkov. Pri tvojom riadku sú započítané aj tikety, nákupy, upgrady, kaucia VERSUS, exekúcia a darčeky z tohto zariadenia, od chvíle, keď sa táto zmena načítala. Pri ostatných hráčoch je zatiaľ vyhrané − stavené z tabule, lebo ich ostatné pohyby kreditu server ešte neukladá. Hore TOP PLUS: tí, ktorí sú práve najviac v pluse. Dole TOP MÍNUS: tí, ktorí sú práve najviac v mínuse. V pondelok sa počíta odznova."
              }
              foldLead
              sample={Boolean(demo)}
              note={partial ? partialNote : undefined}
              balance={bal}
              isMine={mineEra}
            />
          )}
      </div>
    </div>
  );
}

/**
 * ULT-110: úvodný walkthrough (demo sekvencia) pre nového hráča + kontextové tipy pri prvom výskyte.
 * Demo beží len vo vlastnom stave komponentu. Nikdy nezapisuje kredit, Zostavu, štatistiky ani tabuľu.
 * Jediné zápisy: príznak „návod videný“, videné kontextové tipy a (ak hráč chce) meno cez existujúce uloženie mena.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BoardHub } from "./BoardHub";
import type { BoardRow } from "@/lib/slot/board-api";
import type { DayArchive } from "@/lib/slot/board-era";
import "./walkthrough.css";

export const WALK_SEEN_KEY = "parkizmus-walkthrough-v1";
const TIPS_KEY = "parkizmus-context-tips-v1";

export function walkthroughSeen(): boolean {
  try {
    return localStorage.getItem(WALK_SEEN_KEY) === "1";
  } catch {
    return true;
  }
}
export function markWalkthroughSeen(): void {
  try {
    localStorage.setItem(WALK_SEEN_KEY, "1");
  } catch {
    /* ignore */
  }
}
/** Nový hráč = žiadne uloženie hry a návod ešte nevidel. Existujúci hráči ho dostanú len na požiadanie. */
/** Či v tomto prehliadači bolo uloženie hry už pri načítaní stránky (hra si ho inak zapíše sama pri štarte). */
const HAD_SAVE_AT_LOAD: boolean = (() => {
  try {
    if (typeof localStorage === "undefined") return false;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? "";
      if (k === "parkizmus-v1" || k.startsWith("parkizmus-save:") || k === "parkizmus-moved") return true;
    }
    return false;
  } catch {
    return true;
  }
})();

export function isNewPlayer(): boolean {
  try {
    if (walkthroughSeen()) return false;
    return !HAD_SAVE_AT_LOAD;
  } catch {
    return false;
  }
}

const S = {
  rj45: "/symbols/rj45.png",
  router: "/symbols/router.png?v=3",
  hap: "/symbols/hap.png",
  roof: "/symbols/roof.png",
  arris: "/symbols/arris.png",
  kufor: "/symbols/case.png",
  dacia: "/symbols/dacia.png",
  meter: "/symbols/meter.png",
  pdf: "/symbols/pdf.png",
  tv: "/symbols/tv4ka.png",
  can: "/symbols/can-t2.webp",
  ticket: "/symbols/fttb-stat.png?v=fttb3",
};

type Sym = keyof typeof S;

/** Predprogramované mriežky 6 × 5 (stĺpce). */
const GRID_IDLE: Sym[][] = [
  ["rj45", "hap", "pdf", "roof", "meter"],
  ["dacia", "router", "kufor", "arris", "rj45"],
  ["pdf", "meter", "hap", "dacia", "roof"],
  ["arris", "kufor", "router", "rj45", "hap"],
  ["roof", "pdf", "dacia", "meter", "kufor"],
  ["hap", "arris", "rj45", "router", "pdf"],
];
const GRID_WIN: Sym[][] = [
  ["router", "hap", "pdf", "router", "meter"],
  ["dacia", "router", "kufor", "arris", "router"],
  ["pdf", "router", "hap", "dacia", "roof"],
  ["arris", "kufor", "router", "rj45", "router"],
  ["roof", "router", "dacia", "meter", "kufor"],
  ["hap", "arris", "router", "router", "pdf"],
];
const GRID_TUMBLE: Sym[][] = [
  ["kufor", "hap", "pdf", "dacia", "meter"],
  ["dacia", "meter", "kufor", "arris", "pdf"],
  ["pdf", "can", "hap", "dacia", "roof"],
  ["arris", "kufor", "tv", "kufor", "hap"],
  ["roof", "dacia", "dacia", "meter", "kufor"],
  ["hap", "arris", "meter", "pdf", "pdf"],
];

function Grid({ grid, win, tumble, spinning }: { grid: Sym[][]; win?: boolean; tumble?: boolean; spinning?: boolean }) {
  return (
    <div className={"wt-grid" + (spinning ? " is-spin" : "")} aria-label="Ukážková mriežka 6 × 5">
      {grid.map((col, c) => (
        <div className="wt-col" key={c}>
          {col.map((s, r) => {
            const isWin = win && s === "router";
            const gone = tumble && false;
            return (
              <div
                key={r}
                className={"wt-cell" + (isWin ? " is-win" : "") + (s === "can" ? " is-can" : "") + (s === "tv" ? " is-tv" : "") + (gone ? " is-gone" : "")}
                style={{ "--d": (c * 60 + r * 25) + "ms" } as CSSProperties}
              >
                <img src={S[s]} alt="" draggable={false} />
                {s === "can" ? <b className="wt-canv">10×</b> : null}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const demoRow = (id: string, nick: string, best: number, how: string, stake: number, wagered: number, paid: number): BoardRow => ({
  id, nick, best, how, stake, wagered, paid, recipe: null, power: null, deck: null,
});

export const DEMO_ARCHIVE: DayArchive = {
  "2026-12-24": [
    demoRow("d1", "ParkMajster", 18450, "4KA TV · 38× · 15 točení", 50, 6200, 21900),
    demoRow("d2", "KabelQueen", 9200, "KOLESO · 46×", 200, 9100, 12800),
    demoRow("d3", "RouterRex", 4750, "ZÁSAH · 95×", 50, 7400, 3900),
    demoRow("d4", "Odtahovka", 2310, "12× PDF · plechovka 5×", 10, 5600, 1450),
    demoRow("d5", "NočnáZmena", 1180, "Ž-BOX · 12×", 100, 4800, 900),
  ],
};
export const DEMO_LEGACY: BoardRow[] = [
  demoRow("l1", "Palica360", 4317750, "4KA TV · 104× · 17 točení", 1000, 22546070, 38117171),
  demoRow("l2", "Technikubík", 2712000, "VERSUS", 16000, 48907238, 59876642),
  demoRow("l3", "ParkMajster", 18450, "4KA TV · 38×", 50, 6200, 21900),
];

type StepId = "welcome" | "spin" | "tumble" | "can" | "bonus" | "board" | "finish";
const STEPS: StepId[] = ["welcome", "spin", "tumble", "can", "bonus", "board", "finish"];

export interface WalkthroughProps {
  open: boolean;
  nick: string;
  onSaveNick: (name: string) => Promise<string | null>;
  onClose: () => void;
}

export function Walkthrough({ open, nick, onSaveNick, onClose }: WalkthroughProps) {
  const [i, setI] = useState(0);
  const [spun, setSpun] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [name, setName] = useState(nick);
  const [nameErr, setNameErr] = useState("");
  const [payout, setPayout] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const reduced = useMemo(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    if (open) {
      setI(0);
      setSpun(false);
      setSpinning(false);
      setName(nick);
      setNameErr("");
      setPayout(null);
      setRolling(false);
    }
    return () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
    };
  }, [open, nick]);
  if (!open) return null;
  const step = STEPS[i]!;
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, reduced ? 0 : ms));
  };
  const finish = () => {
    markWalkthroughSeen();
    onClose();
  };
  const next = () => setI((v) => Math.min(STEPS.length - 1, v + 1));
  const back = () => setI((v) => Math.max(0, v - 1));

  const doSpin = () => {
    if (spinning || spun) return;
    setSpinning(true);
    later(() => {
      setSpinning(false);
      setSpun(true);
    }, 1100);
  };
  const rollPayout = () => {
    if (rolling) return;
    setRolling(true);
    setPayout(null);
    const target = 1250;
    if (reduced) {
      setPayout(target);
      setRolling(false);
      return;
    }
    let k = 0;
    const tick = () => {
      k++;
      if (k >= 16) {
        setPayout(target);
        setRolling(false);
        return;
      }
      setPayout(Math.round(50 + Math.random() * 2400));
      timers.current.push(window.setTimeout(tick, 60 + k * 12));
    };
    tick();
  };

  const saveName = async () => {
    const err = await onSaveNick(name);
    setNameErr(err ?? "");
    return !err;
  };

  return (
    <div className={"wt-back" + (reduced ? " is-reduced" : "")} role="dialog" aria-modal="true" aria-labelledby="wt-title" data-step={step}>
      <div className="wt-card">
        <header className="wt-top">
          <div className="wt-dots" aria-label={"Krok " + (i + 1) + " z " + STEPS.length}>
            {STEPS.map((s, k) => (
              <i key={s} className={k === i ? "on" : k < i ? "done" : ""} />
            ))}
          </div>
          <button type="button" className="wt-skip" onClick={finish}>
            {step === "finish" ? "Zavrieť" : "Preskočiť ✕"}
          </button>
        </header>

        <div className="wt-body">
          {step === "welcome" ? (
            <div className="wt-welcome">
              <img src="/intro-emblem-3d.webp" alt="" className="wt-emblem" />
              <span className="wt-kicker">RÝCHLY SPRIEVODCA · DEMO</span>
              <h2 id="wt-title">Vitaj v Ports of Parkizmus</h2>
              <p>
                Za pár krokov ti ukážeme, ako hra funguje, na vopred pripravených ukážkach. <b>Tvoj kredit, Zostava ani
                rebríček sa pri tom nezmenia.</b>
              </p>
              <ul className="wt-points">
                <li><img src={S.router} alt="" /> Točenie, výhra a tumble</li>
                <li><img src={S.can} alt="" /> Plechovky a násobiče</li>
                <li><img src="/zbox/parcel.webp" alt="" /> Bonusy a Zostava</li>
                <li><img src="/intro-emblem-3d.webp" alt="" /> Rebríček a tvoja výplata</li>
              </ul>
            </div>
          ) : null}

          {step === "spin" ? (
            <>
              <h2 id="wt-title">1 · Pretoč a hľadaj 8 rovnakých</h2>
              <Grid grid={spun ? GRID_WIN : GRID_IDLE} win={spun} spinning={spinning} />
              <p className="wt-text">
                Mriežka má 6 × 5 polí. <b>Výhra je 8 a viac rovnakých symbolov kdekoľvek</b>, nemusia byť vedľa seba.
              </p>
              {!spun ? (
                <button type="button" className="wt-spin" onClick={doSpin} disabled={spinning}>
                  {spinning ? "TOČÍ SA…" : "PRETOČIŤ UKÁŽKU"}
                </button>
              ) : (
                <div className="wt-win" role="status">
                  <img src={S.router} alt="" /> <b>9× ROUTER</b> → výhra <strong>4,00</strong> pri stávke 1,00
                </div>
              )}
            </>
          ) : null}

          {step === "tumble" ? (
            <>
              <h2 id="wt-title">2 · Tumble: výhra padá znova</h2>
              <div className="wt-two">
                <Grid grid={GRID_WIN} win />
                <span className="wt-arrow" aria-hidden="true">➜</span>
                <Grid grid={GRID_TUMBLE} tumble />
              </div>
              <p className="wt-text">
                Výherné symboly zmiznú a <b>zhora spadnú nové</b>. Ak vznikne ďalšia výhra, pripočíta sa a tumble pokračuje.
                Plechovky, 4KA TV aj lístky ostávajú na mieste.
              </p>
            </>
          ) : null}

          {step === "can" ? (
            <>
              <h2 id="wt-title">3 · Plechovky násobia výhru</h2>
              <div className="wt-cans">
                <img src={S.can} alt="" />
                <div className="wt-eq">
                  <span>výhra z tumble <b>4,00</b></span>
                  <span>× plechovka <b>10×</b></span>
                  <span className="wt-eq-sum">= <b>40,00</b></span>
                </div>
              </div>
              <Grid grid={GRID_TUMBLE} />
              <p className="wt-text">
                Plechovka nesie násobič (2× až 500×). Viac plechoviek sa <b>sčíta</b>. Vo <b>4KA TV</b> (3 a viac televízorov)
                dostaneš voľné točenia a násobiče sa zbierajú počas celej série.
              </p>
            </>
          ) : null}

          {step === "bonus" ? (
            <>
              <h2 id="wt-title">4 · Bonusy, Zostava a lekáreň</h2>
              <div className="wt-bonus">
                <figure><img src="/symbols/park.svg" alt="" /><figcaption><b>KONTROLA</b>odkrývaj miesta, vyhni sa odťahu</figcaption></figure>
                <figure><img src="/zbox/parcel.webp" alt="" /><figcaption><b>Ž-BOX</b>otváraj balíky v boxoch</figcaption></figure>
                <figure><img src="/koleso/disc.webp" alt="" /><figcaption><b>KOLESO</b>zatoč kolesom nešťastia</figcaption></figure>
                <figure><img src="/zvratene/judge-pato.webp" alt="" /><figcaption><b>ZVRÁTENÉ KARTY</b>skladaj vety pre porotu</figcaption></figure>
              </div>
              <p className="wt-text">
                Prehry plnia <b>lištu Cashback bonusu</b>, výhry nie. Keď je plná, spustí sa jeden zo štyroch bonusov. Každý môže navyše dať
                <b> kontraband</b>.
              </p>
              <div className="wt-deck">
                <img src="/deck/packs/pack-paralen.webp" alt="" />
                <img src="/deck/pharmacy/pharmacist-greet.webp" alt="" />
                <p>
                  <b>Zostava</b> = 9 kariet, ktoré menia symboly a výplaty. Dieliky a balíčky kupuješ v <b>DR. MAX BET</b> u
                  lekárnika. Silnejšia Zostava = vyšší tier.
                </p>
              </div>
            </>
          ) : null}

          {step === "board" ? (
            <>
              <h2 id="wt-title">5 · Rebríček</h2>
              <p className="wt-text">
                <b>ALL TIME HIGH</b> je nový rebríček najväčších výhier. <b>WEEKLY</b> ráta tento týždeň a{" "}
                <b>DO VÝPLATY ĎALEKO</b> ukáže, kto je tento týždeň najviac v pluse a v mínuse. Staré rekordy nájdeš v{" "}
                <b>LEGACY</b>. Prepni si kategórie:
              </p>
              <div className="wt-board">
                <BoardHub isMine={() => false} legacyRows={DEMO_LEGACY} legacyScope="all" onLegacyScope={() => {}} demo={{ archive: DEMO_ARCHIVE, today: "2026-12-24" }} />
              </div>
            </>
          ) : null}

          {step === "finish" ? (
            <div className="wt-finish">
              <span className="wt-kicker">POSLEDNÝ KROK</span>
              <h2 id="wt-title">Zadaj meno a pretoč výplatu</h2>
              <p className="wt-text">
                S menom ťa ostatní uvidia v rebríčku. Parkizmus je spoločenská hra: porovnávaj výplaty s kamarátmi a
                sleduj, kto je tento týždeň najbližšie k výplate.
              </p>
              <label className="wt-name">
                Tvoje meno v rebríčku
                <span>
                  <input value={name} maxLength={12} placeholder="2–12 znakov" onChange={(e) => setName(e.target.value)} autoComplete="off" />
                  <button type="button" onClick={() => void saveName()} disabled={name.trim().length < 2}>
                    Uložiť
                  </button>
                </span>
              </label>
              {nameErr ? <p className="wt-err">{nameErr}</p> : null}
              <div className={"wt-payout" + (payout !== null && !rolling ? " is-done" : "")}>
                <small>TVOJA UKÁŽKOVÁ VÝPLATA</small>
                <strong>{payout === null ? "– – –" : payout.toLocaleString("sk-SK")}</strong>
                <button type="button" className="wt-spin" onClick={rollPayout} disabled={rolling}>
                  {rolling ? "TOČÍ SA…" : payout === null ? "PRETOČIŤ VÝPLATU" : "PRETOČIŤ ZNOVA"}
                </button>
                {payout !== null && !rolling ? (
                  <p className="wt-share">
                    {(name.trim() || nick || "Hráč") + " pretočil výplatu " + payout.toLocaleString("sk-SK") + "! Ukáž to kamarátom a vyzvi ich, nech pretočia svoju."}
                  </p>
                ) : null}
              </div>
              <p className="wt-note">Ukážková výplata je len na zábavu a nemení tvoj kredit.</p>
            </div>
          ) : null}
        </div>

        <footer className="wt-nav">
          <button type="button" className="wt-btn is-ghost" onClick={back} disabled={i === 0}>
            Späť
          </button>
          {step === "finish" ? (
            <button
              type="button"
              className="wt-btn is-gold"
              onClick={() => {
                if (name.trim().length >= 2 && name.trim() !== nick) void saveName().then(finish);
                else finish();
              }}
            >
              HRAŤ
            </button>
          ) : (
            <button type="button" className="wt-btn is-gold" onClick={next} disabled={step === "spin" && !spun}>
              {step === "welcome" ? "ZAČAŤ" : "Ďalej"}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

/* ───────── kontextové tipy pri prvom výskyte ───────── */

export type TipId = "fs" | "bonus" | "zostava" | "drmax" | "ticket" | "zasah";

const TIPS: Record<TipId, { title: string; text: string; img: string }> = {
  fs: { title: "4KA TV · voľné točenia", img: S.tv, text: "Tri a viac televízorov spustí sériu voľných točení. Plechovky sa počas nej zbierajú do celkového násobiča." },
  bonus: { title: "Cashback bonus", img: "/zbox/parcel.webp", text: "Lišta je plná a spúšťa sa bonus: KONTROLA, Ž-BOX, KOLESO alebo ZVRÁTENÉ KARTY. Hraj podľa pokynov v bonuse, môže padnúť aj kontraband." },
  zasah: { title: "ZÁSAH", img: "/symbols/park.svg", text: "HLÁSENIE je plné. Najbližší platený spin spustí ZÁSAH s bonusom k výhram." },
  zostava: { title: "Zostava", img: "/deck/packs/pack-paralen.webp", text: "Tu meníš 9 kariet symbolov. Vyšší level a vyšší tier karty = vyššia výplata. Duplikáty posúvajú kartu na PRO." },
  drmax: { title: "DR. MAX BET", img: "/deck/pharmacy/pharmacist-greet.webp", text: "U lekárnika kúpiš balíčky, predáš kontraband a vyberieš Predpis. Nové tikety DR. MAX BET chce práve tieto akcie." },
  ticket: { title: "Tiket", img: S.ticket, text: "Tiket je úloha so vkladom: splň cieľ v limite točení a dostaneš výhru. TIKET SPIN točí za teba." },
};

function readTips(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(TIPS_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function ContextTip({ tip, onSeen }: { tip: TipId | null; onSeen?: () => void }) {
  const [show, setShow] = useState<TipId | null>(null);
  useEffect(() => {
    if (!tip) return;
    // Tipy až po tom, čo hráč prešiel alebo preskočil úvodný návod.
    if (!walkthroughSeen()) return;
    if (readTips().includes(tip)) return;
    setShow(tip);
    try {
      localStorage.setItem(TIPS_KEY, JSON.stringify([...readTips(), tip]));
    } catch {
      /* ignore */
    }
    const t = window.setTimeout(() => setShow(null), 9000);
    onSeen?.();
    return () => window.clearTimeout(t);
  }, [tip, onSeen]);
  if (!show) return null;
  const t = TIPS[show];
  return (
    <div className="wt-tip" role="status" data-tip={show}>
      <img src={t.img} alt="" />
      <div>
        <b>{t.title}</b>
        <p>{t.text}</p>
      </div>
      <button type="button" onClick={() => setShow(null)} aria-label="Zavrieť tip">×</button>
    </div>
  );
}

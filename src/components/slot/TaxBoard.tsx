import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TaxFly } from "@/hooks/use-slot-game";
import { ZASAH, fsSymName, isTaxFinalPhase, type ChaseMod } from "@/lib/slot/zasah";
import { LED_COLS, LED_RIGHT_COL, LED_ROWS, TAX_BOARD, ledDots, ledStripCell, taxBoardState, textWidth, type TaxBoardRow, type TaxBoardTone } from "@/lib/slot/tax-board";
import "./tax-board.css";

/**
 * ULT-51: DAŇOVÝ ÚRAD ako úradná LED vyvolávacia tabuľa (podľa Martinovej fotky).
 * Šasi (hliníková hlavička + čierne LED moduly + tieň) je Blender render public/slot/tax-board.webp,
 * živé čísla sú červeno-purpurové body 5×7 kreslené na canvas presne do okien modulov.
 * Ukáže sa len počas DAŇOVÉHO ÚRADU; len zobrazenie, nič v hre nemení.
 *
 * where: "side" = PC, bočný stĺpec nad KÚPIŤ / ANTE BET; "head" = mobil na výšku, pod 1-FTTB potom
 * v hlavičke (nad radom KÚPIŤ / ANTE BET); "rank" = mobil na šírku, ľavý stĺpec nad KÚPIŤ / ANTE BET.
 * Na mobile ide cez absolútnu pozíciu do voľného miesta, takže automat ani valce nemenia veľkosť.
 */
export type TaxBoardWhere = "side" | "head" | "rank" | "ramp" | "strip";

/** Posledná skutočná zmena výhry (delta z čipu DAŇOVÝ ÚNIK / BEZ DANE) v bežiacom období; mimo obdobia null. */
export function useLastDanTax(mod: ChaseMod | null | undefined, taxFly: TaxFly | null | undefined): number | null {
  const [last, setLast] = useState<number | null>(null);
  const kind = mod && mod.left > 0 ? mod.kind : null;
  const on = kind != null;
  useEffect(() => {
    if (!on) setLast(null);
  }, [on, kind]);
  useEffect(() => {
    if (!taxFly || !kind || taxFly.kind !== kind) return;
    if (kind === "danUrad" && taxFly.delta < 0) setLast(taxFly.delta);
    if (kind === "bezDane" && taxFly.delta > 0) setLast(taxFly.delta);
  }, [taxFly, kind]);
  return on ? last : null;
}

const pct = (v: number) => (v * 100).toFixed(3) + "%";

const LED: Record<TaxBoardTone, { off: string; glow: string; body: string; core: string }> = {
  red: { off: "rgba(150, 30, 80, 0.2)", glow: "rgba(255, 30, 120, 0.95)", body: "#ff3d96", core: "rgba(255, 214, 236, 0.95)" },
  green: { off: "rgba(20, 110, 55, 0.28)", glow: "rgba(0, 255, 110, 0.9)", body: "#12f06e", core: "rgba(214, 255, 228, 0.95)" },
};

export function TaxBoard({ mod, lastTax, reduced, where }: { mod: ChaseMod | null | undefined; lastTax: number | null; reduced: boolean; where: TaxBoardWhere }) {
  const state = taxBoardState(mod, ZASAH.MOD_SPINS, lastTax);
  const baseRows = state?.rows ?? null;
  // DAŇOVÝ BONUS: spodný riadok strieda Top-Up a názov fázy (ČISTÝ ZISK / UZÁVIERKA).
  const phase = state?.phase;
  const [showPhase, setShowPhase] = useState(false);
  useEffect(() => {
    setShowPhase(false);
    if (!phase) return;
    const id = setInterval(() => setShowPhase((v) => !v), 2200);
    return () => clearInterval(id);
  }, [phase]);
  const rows = baseRows && phase && showPhase ? [baseRows[0], { left: "", arrow: false, right: "", full: phase }] : baseRows;
  const tone: TaxBoardTone = state?.tone ?? "red";
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  const [blink, setBlink] = useState(true);
  const on = rows != null;

  useEffect(() => {
    if (!on || reduced) {
      setBlink(true);
      return;
    }
    const id = setInterval(() => setBlink((b) => !b), 640);
    return () => clearInterval(id);
  }, [on, reduced]);

  // Mobil: výška = voľné miesto medzi hlavičkou a radom KÚPIŤ / ANTE BET (nič sa neposúva).
  useLayoutEffect(() => {
    if (!on || where === "side" || where === "ramp" || where === "strip") return;
    const el = ref.current;
    const anchor = el?.parentElement;
    const side = el?.closest(".table")?.querySelector<HTMLElement>(".side-left");
    if (!el || !anchor || !side) return;
    const fit = () => {
      const a = anchor.getBoundingClientRect();
      const s = side.getBoundingClientRect();
      let next = 44;
      if (where === "head") {
        // ULT-68: tabuľa sedí priamo v .side-left vpravo od KÚPIŤ 4KA TV + ANTE BET (pod Bonus metrom).
        const bet = side.querySelector<HTMLElement>(":scope > .bet-box");
        const availW = bet ? Math.max(40, (s.right - bet.getBoundingClientRect().right - 8) / (1 + TAX_BOARD.bleed.l + TAX_BOARD.bleed.r)) : 120;
        const maxH = Math.max(38, Math.min(56, s.height || 46));
        next = Math.round(Math.max(34, Math.min(maxH, availW / TAX_BOARD.aspect)));
      } else {
        const gap = s.top - a.bottom - 8;
        const maxW = where === "rank" ? a.width - 6 : Math.min(a.width, 300);
        next = Math.round(Math.max(34, Math.min(96, gap, maxW / TAX_BOARD.aspect)));
      }
      setH((p) => (p === next ? p : next));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(anchor);
    ro.observe(side);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [on, where]);

  if (!rows) return null;
  const b = TAX_BOARD.bleed;
  const label =
    tone === "green"
      ? "Daňový Bonus, " + (phase === "UZAVIERKA" ? "Posledné dni pred uzávierkou" : "Čistý zisk") + ": spin " + Number(rows[0].left.slice(1)) + ", zostáva " + Number(rows[0].right) + " spinov, nazbieraný Top-Up " + (mod?.pot ?? 0).toFixed(2) + " €" + (isTaxFinalPhase(mod) ? ", výhry pred uzávierkou " + (mod?.finalWins ?? 0) + " z " + ZASAH.PREPLATOK_WINS : "")
      : "Daňová Kobra: poradové číslo " + rows[0].left + ", zostáva " + Number(rows[0].right) + " spinov, " + (rows[1].right === "€" ? "posledná daň " + rows[1].left + " €" : "daň −23 %");
  if (where === "strip") {
    // ULT-186: vodorovný pás vo voľnom mieste nad metrom HLÁSENIE. Absolútna pozícia, nič neposúva.
    return (
      <div className={"tax-board is-strip" + (tone === "green" ? " is-green" : "")} role="status" aria-label={label}>
        <div className="tax-strip-mod">
          <span className="tax-strip-cap"><b>{tone === "green" ? "DAŇOVÝ BONUS" : "DAŇOVÁ KOBRA"}</b><i>ZOSTÁVA</i></span>
          <div className="tax-strip-led"><LedRow row={rows[0]} lit={blink} tone={tone} strip={44} /></div>
        </div>
        <div className="tax-strip-mod">
          <span className="tax-strip-cap"><b>{tone === "green" ? (rows[1].full ? "FÁZA" : rows[1].right === "€" ? "TOP-UP +23 %" : "TOP-UP · VÝHRY") : rows[1].right === "€" ? "POSLEDNÁ SUMA" : rows[1].right ? "SADZBA" : "STAV"}</b></span>
          <div className="tax-strip-led"><LedRow row={rows[1]} lit={blink} tone={tone} strip={48} /></div>
        </div>
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className={"tax-board is-" + where + (tone === "green" ? " is-green" : "")}
      style={where === "side" || where === "ramp" || h == null ? undefined : { height: h + "px" }}
      role="status"
      aria-label={label}
      title={tone === "green" ? "DAŇOVÝ BONUS: +23 % z každej výhry ide sem. 3 výhry v spinoch 11–15 = Preplatok na dani." : "DAŇOVÁ KOBRA: −23 % z každej výhry" + (mod?.zeroSym ? ", " + fsSymName(mod.zeroSym) + " vypláca 0 €" : "")}
    >
      <img
        className="tax-board-chassis"
        src="/slot/tax-board.webp"
        alt=""
        draggable={false}
        style={{ left: pct(-b.l), width: pct(1 + b.l + b.r), top: pct(-b.t), height: pct(1 + b.t + b.b) }}
      />
      {TAX_BOARD.windows.map((w, i) => (
        <div key={i} className="tax-board-led" style={{ left: pct(w.x), top: pct(w.y), width: pct(w.w), height: pct(w.h) }}>
          <LedRow row={rows[i]} lit={blink} tone={tone} />
        </div>
      ))}
    </div>
  );
}

/** Jeden LED modul: mriežka bodov, zhasnuté body tlmene, svietiace červeno-purpurové s jadrom a žiarou. */
function LedRow({ row, lit, tone, strip = 0 }: { row: TaxBoardRow; lit: boolean; tone: TaxBoardTone; strip?: number }) {
  const pal = LED[tone];
  const cv = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);

  useLayoutEffect(() => {
    const c = cv.current;
    if (!c) return;
    const measure = () => {
      const r = c.getBoundingClientRect();
      setSize((p) => (p[0] === r.width && p[1] === r.height ? p : [r.width, r.height]));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = cv.current;
    const [w, h] = size;
    if (!c || w < 4 || h < 4) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cols = strip ? (row.full ? Math.max(strip, textWidth(row.full) + 4) : ledStripCell(row, strip).cols) : LED_COLS;
    const p = Math.min(w / cols, h / LED_ROWS);
    const grid = strip ? Math.max(cols, Math.floor(w / p)) : cols;
    const ox = (w - p * grid) / 2;
    const oy = (h - p * LED_ROWS) / 2;
    const on = new Set<string>();
    const put = (text: string, col: number) => {
      for (const [x, y] of ledDots(text, col)) on.add(x + "," + y);
    };
    if (strip) {
      // DAŇOVÝ BONUS: názov fázy cez celý modul pásu.
      if (row.full) put(row.full, Math.max(1, Math.round((grid - textWidth(row.full)) / 2)));
      else for (const part of ledStripCell(row, grid).parts) if (!part.blink || lit) put(part.text, part.col);
    } else if (row.full) {
      put(row.full, Math.max(1, Math.round((LED_COLS - textWidth(row.full)) / 2)));
    } else {
      put(row.left, 2);
      if (row.arrow && lit) put(">", 2 + textWidth(row.left) + 3);
      put(row.right, LED_RIGHT_COL);
    }
    // zhasnuté LED body za akrylom
    ctx.fillStyle = pal.off;
    for (let y = 0; y < LED_ROWS; y++)
      for (let x = 0; x < grid; x++) {
        if (on.has(x + "," + y)) continue;
        ctx.beginPath();
        ctx.arc(ox + (x + 0.5) * p, oy + (y + 0.5) * p, p * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    // svietiace body: žiara + červeno-ružové teleso + svetlé jadro
    ctx.save();
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = Math.max(3, p * 2.2);
    ctx.fillStyle = pal.body;
    for (const k of on) {
      const [x, y] = k.split(",").map(Number);
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * p, oy + (y + 0.5) * p, p * 0.47, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = pal.core;
    for (const k of on) {
      const [x, y] = k.split(",").map(Number);
      ctx.beginPath();
      ctx.arc(ox + (x + 0.5) * p, oy + (y + 0.5) * p, p * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [size, row.left, row.right, row.arrow, row.full, lit, pal, strip]);

  return <canvas ref={cv} className="tax-board-canvas" aria-hidden="true" />;
}

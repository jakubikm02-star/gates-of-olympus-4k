import { useEffect, useRef, useState, type MutableRefObject, type PointerEvent as PE } from "react";
import type { Backend } from "./backend";

export interface View { a: number; b: number }
export interface Band { start: number; len: number; on: boolean; label: string }
interface Props {
  be: Backend; orig: boolean; total: number; rate: number; ver: number;
  view: View; setView: (v: View) => void;
  sel: [number, number] | null; setSel: (s: [number, number] | null) => void; commitSel: (s: [number, number]) => void;
  head: MutableRefObject<number>; seek: (t: number) => void;
  bands: Band[]; pan: boolean; fades?: { a: number; b: number; fi: number; fo: number; curve: (t: number) => number }[];
}
const RULER = 22;
const COLORS = ["62,198,224", "240,196,25", "167,139,250", "79,209,161", "255,138,101"];

export function clampView(a: number, span: number, total: number, rate: number): View {
  const s = Math.min(total, Math.max(Math.min(total, rate * 0.03), span));
  const x = Math.max(0, Math.min(total - s, a));
  return { a: x, b: x + s };
}
function label(s: number, step: number) {
  if (step >= 1 || s >= 60) { const m = Math.floor(s / 60), r = s - m * 60; return m + ":" + (step < 1 ? r.toFixed(1).padStart(4, "0") : String(Math.round(r)).padStart(2, "0")); }
  return (step < 0.1 ? s.toFixed(2) : s.toFixed(1)).replace(".", ",") + "s";
}

export function Wave(p: Props) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null), hd = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const live = useRef(p); live.current = p;
  const cache = useRef<{ k: string; d: Float32Array; ok: string; o: Float32Array }>({ k: "", d: new Float32Array(0), ok: "", o: new Float32Array(0) });

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const draw = (c: HTMLCanvasElement, w: number, h: number) => {
    const r = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    const g = c.getContext("2d")!; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return g;
  };

  useEffect(() => {
    const { w, h } = size; if (!w || !h) return;
    const { view, total, rate, sel, bands, orig } = p;
    const span = view.b - view.a, X = (t: number) => ((t - view.a) / span) * w;
    const n = Math.max(1, Math.floor(w / 2)), key = [orig, p.ver, Math.round(view.a), Math.round(view.b), n].join();
    if (cache.current.k !== key) { cache.current.k = key; cache.current.d = p.be.peaks(orig, view.a, view.b, n); }
    const d = cache.current.d, g = draw(cv.current!, w, h), mid = RULER + (h - RULER) / 2, amp = (h - RULER) / 2 - 6;
    // pravítko
    g.fillStyle = "rgba(255,255,255,.03)"; g.fillRect(0, 0, w, RULER);
    const want = (span / rate) / Math.max(2, w / 90);
    const step = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600].find((s) => s >= want) ?? 7200;
    g.font = '10.5px "IBM Plex Mono",monospace'; g.textBaseline = "middle";
    for (let s = Math.ceil(view.a / rate / step) * step; s * rate <= view.b; s += step) {
      const x = Math.round(X(s * rate)) + 0.5;
      g.fillStyle = "rgba(255,255,255,.045)"; g.fillRect(x, RULER, 1, h);
      g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(x, RULER - 5, 1, 5);
      g.fillStyle = "#8e98a4"; if (x < w - 34) g.fillText(label(s, step), x + 4, RULER / 2);
    }
    g.fillStyle = "rgba(255,255,255,.08)"; g.fillRect(0, mid, w, 1);
    bands.forEach((b, i) => {
      const col = orig ? "160,170,182" : COLORS[i % COLORS.length];
      const x0 = Math.max(0, X(b.start)), x1 = Math.min(w, X(b.start + b.len));
      if (x1 <= x0) return;
      if (bands.length > 1) { g.fillStyle = `rgba(${col},.06)`; g.fillRect(x0, RULER, x1 - x0, h); }
      g.globalAlpha = b.on ? 1 : 0.3;
      for (let k = Math.floor(x0 / 2); k < Math.min(n, Math.ceil(x1 / 2)); k++) {
        const m = Math.max(0.5, Math.sqrt(d[k * 2]) * amp), r = Math.sqrt(d[k * 2 + 1]) * amp;
        g.fillStyle = `rgba(${col},.42)`; g.fillRect(k * 2, mid - m, 1.6, m * 2);
        g.fillStyle = `rgba(${col},.95)`; g.fillRect(k * 2, mid - r, 1.6, r * 2);
      }
      g.globalAlpha = 1;
      if (bands.length > 1) {
        g.fillStyle = `rgba(${col},.9)`; if (b.start >= view.a && i > 0) g.fillRect(x0 - 1, RULER, 2, h);
        g.font = '600 11px "Outfit",sans-serif'; g.fillText(b.label, x0 + 8, RULER + 12);
      }
    });
    for (const f of p.fades ?? []) {
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.2;
      const line = (t0: number, t1: number, up: boolean) => {
        if (t1 - t0 <= 0) return; g.beginPath();
        for (let i = 0; i <= 24; i++) { const u = i / 24, v = f.curve(up ? u : 1 - u); g.lineTo(X(t0 + (t1 - t0) * u), mid + amp - v * amp * 2); }
        g.stroke();
      };
      line(f.a, f.a + f.fi, true); line(f.b - f.fo, f.b, false);
    }
    if (sel) {
      const x0 = X(sel[0]), x1 = X(sel[1]);
      g.fillStyle = "rgba(5,7,10,.55)"; g.fillRect(0, RULER, Math.max(0, x0), h); g.fillRect(x1, RULER, w, h);
      g.fillStyle = "rgba(255,226,122,.10)"; g.fillRect(x0, RULER, x1 - x0, h);
      for (const [x, dir] of [[x0, 1], [x1, -1]] as const) {
        g.fillStyle = "#ffe27a"; g.fillRect(x - 1, RULER, 2, h);
        const y = dir > 0 ? RULER + 4 : h - 34;
        g.beginPath(); if (g.roundRect) g.roundRect(dir > 0 ? x : x - 14, y, 14, 30, dir > 0 ? [0, 7, 7, 0] : [7, 0, 0, 7]); else g.rect(dir > 0 ? x : x - 14, y, 14, 30); g.fill();
        g.fillStyle = "#1a1303"; g.fillRect(x + dir * 7 - 1, y + 9, 2, 12);
      }
    }
    // prehľad
    const oh = ov.current!.clientHeight, on = Math.max(1, Math.floor(w / 2)), okey = [orig, p.ver, on, total].join();
    if (cache.current.ok !== okey) { cache.current.ok = okey; cache.current.o = p.be.peaks(orig, 0, total, on); }
    const o = draw(ov.current!, w, oh), od = cache.current.o;
    o.fillStyle = "rgba(142,152,164,.55)";
    for (let k = 0; k < on; k++) { const m = Math.max(0.5, Math.sqrt(od[k * 2]) * (oh / 2 - 3)); o.fillRect(k * 2, oh / 2 - m, 1.4, m * 2); }
    const ox = (view.a / total) * w, ow = Math.max(6, (span / total) * w);
    o.fillStyle = "rgba(240,196,25,.14)"; o.fillRect(ox, 0, ow, oh); o.strokeStyle = "rgba(240,196,25,.8)"; o.lineWidth = 1.5; o.strokeRect(ox + 0.75, 0.75, ow - 1.5, oh - 1.5);
  });

  useEffect(() => {
    let id = 0;
    const f = () => {
      const { view, head } = live.current, el = hd.current;
      if (el) { const u = (head.current - view.a) / (view.b - view.a); el.style.display = u < -0.001 || u > 1.001 ? "none" : ""; el.style.transform = `translateX(${u * (box.current?.clientWidth ?? 0)}px)`; }
      id = requestAnimationFrame(f);
    };
    f(); return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { view, total, rate, setView } = live.current, span = view.b - view.a;
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { setView(clampView(view.a + ((e.deltaX || e.deltaY) / el.clientWidth) * span, span, total, rate)); return; }
      const u = (e.clientX - el.getBoundingClientRect().left) / el.clientWidth, ns = span * Math.exp(e.deltaY * 0.002);
      setView(clampView(view.a + u * span - u * ns, ns, total, rate));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const pts = useRef(new Map<number, number>());
  const g = useRef<{ mode: "" | "tap" | "sel" | "pan" | "scrub" | "pinch"; x: number; anchor: number; view: View; dist: number; cx: number }>({ mode: "", x: 0, anchor: 0, view: { a: 0, b: 1 }, dist: 1, cx: 0 });
  const rel = (cx: number) => cx - box.current!.getBoundingClientRect().left;
  const at = (cx: number, v = live.current.view) => Math.max(0, Math.min(live.current.total, v.a + (rel(cx) / box.current!.clientWidth) * (v.b - v.a)));
  const down = (e: PE) => {
    box.current!.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, e.clientX);
    const { view, sel, orig } = live.current, w = box.current!.clientWidth, s = g.current;
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      Object.assign(s, { mode: "pinch", view, dist: Math.max(20, Math.abs(a - b)), cx: rel((a + b) / 2) });
      return;
    }
    if (pts.current.size > 2) return;
    Object.assign(s, { mode: "tap", x: e.clientX, anchor: at(e.clientX), view });
    const y = e.clientY - box.current!.getBoundingClientRect().top;
    if (y < RULER + 4 && !(sel && !orig && y > RULER)) { s.mode = "scrub"; live.current.seek(s.anchor); return; }
    if (sel && !orig) {
      const X = (t: number) => ((t - view.a) / (view.b - view.a)) * w, x = rel(e.clientX), d0 = Math.abs(x - X(sel[0])), d1 = Math.abs(x - X(sel[1]));
      const tol = e.pointerType === "mouse" ? 10 : 24;
      if (Math.min(d0, d1) <= tol) { s.mode = "sel"; s.anchor = d0 < d1 ? sel[1] : sel[0]; }
    }
  };
  const move = (e: PE) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, e.clientX);
    const s = g.current, L = live.current, w = box.current!.clientWidth, span = s.view.b - s.view.a;
    if (s.mode === "pinch" && pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()], ns = (span * s.dist) / Math.max(20, Math.abs(a - b)), c = s.view.a + (s.cx / w) * span;
      L.setView(clampView(c - (rel((a + b) / 2) / w) * ns, ns, L.total, L.rate)); return;
    }
    if (s.mode === "tap" && Math.abs(e.clientX - s.x) > 6) s.mode = L.pan || L.orig ? "pan" : "sel";
    if (s.mode === "scrub") L.seek(at(e.clientX));
    else if (s.mode === "pan") L.setView(clampView(s.view.a - ((e.clientX - s.x) / w) * span, span, L.total, L.rate));
    else if (s.mode === "sel") { const t = at(e.clientX); L.setSel([Math.min(s.anchor, t), Math.max(s.anchor, t)]); }
  };
  const up = (e: PE) => {
    if (!pts.current.delete(e.pointerId)) return;
    const s = g.current, L = live.current;
    if (s.mode === "tap" && e.type === "pointerup") { L.seek(at(e.clientX)); if (L.sel) L.setSel(null); }
    if (s.mode === "sel") { const t = at(e.clientX), r: [number, number] = [Math.min(s.anchor, t), Math.max(s.anchor, t)]; if (r[1] - r[0] > 32) L.commitSel(r); else L.setSel(null); }
    if (!pts.current.size) s.mode = ""; else if (s.mode === "pinch") s.mode = "";
  };
  const scrubOv = (e: PE) => {
    const L = live.current, r = ov.current!.getBoundingClientRect(), span = L.view.b - L.view.a;
    L.setView(clampView(((e.clientX - r.left) / r.width) * L.total - span / 2, span, L.total, L.rate));
  };
  return (
    <div className="ae-wavebox">
      <div ref={box} className={"ae-wave" + (p.pan ? " pan" : "")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} aria-label="Priebeh zvuku">
        <canvas ref={cv} /><div ref={hd} className="ae-head" />
      </div>
      <canvas ref={ov} className="ae-over" aria-label="Prehľad celej nahrávky" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrubOv(e); }} onPointerMove={(e) => e.buttons && scrubOv(e)} />
    </div>
  );
}

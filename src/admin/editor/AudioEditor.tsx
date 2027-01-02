import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, AudioWaveform, Check, Clock3, Crop, Eraser, FlipHorizontal2, Hand, LoaderCircle, Link2, Magnet, Maximize2, Pause, Play, Redo2, Repeat, Scissors, SkipBack, Split, Trash2, Undo2, Upload, Volume2, X, ZoomIn, ZoomOut, TextSelect } from "lucide-react";
import type { Backend, Info } from "./backend";
import { curveAt, dbToLin, type Curve } from "./dsp";
import * as E from "./edl";
import type { Rendered } from "./render";
import { Wave, clampView, type View } from "./Wave";
import "./editor.css";

export interface Target { lufs: number; from: string }
export interface EditorJob {
  be: Backend;
  slot: string; when: string; replace: string | null;
  lo: number | null; hi: number | null; expect: string;
  loop: boolean; music: boolean; maxS: number | null;
  /** Koľko súborov sa ešte zmestí. */
  room: number; preview: boolean;
  target: () => Promise<Target | null>;
  /** Uloží jeden súbor; index 0 pri nahradení nahrádza, ďalšie sa pridávajú. */
  save: (f: File, index: number) => Promise<string | null>;
  done: (msg: string | null) => void;
}

const ERR: Record<string, string> = {
  space: "V telefóne nie je dosť voľného miesta na spracovanie.",
  size: "Výsledok by bol väčší ako 50 MB, čo je limit úložiska hry. Skráť ho.",
  long: "V prehliadači editor zvládne najviac 10 minút. V aplikácii Ovládač limit nie je.",
  "video-noaudio": "Toto video nemá zvukovú stopu. Vyber video so zvukom alebo zvukový súbor.",
  "video-decode": "Zvuk z tohto videa sa nepodarilo načítať. Zariadenie nemusí podporovať jeho kodek alebo je súbor poškodený. Skús MP4 so zvukom AAC alebo iný súbor.",
};
const msg = (e: unknown, d: string) => ERR[(e as Error)?.message] ?? d;
const num = (v: number, d = 1) => v.toFixed(d).replace(".", ",").replace("-", "−");
const signed = (v: number, d = 1) => (v > 0 ? "+" : "") + num(v, d);
const CURVES: [Curve, string][] = [["linear", "Rovná"], ["smooth", "Plynulá"], ["soft", "Mäkká"], ["fast", "Rýchla"]];
type Tab = "cut" | "time" | "vol" | "fade";

function Ctl({ label, value, min, max, step, zero, show, set, hint }: { label: string; value: number; min: number; max: number; step: number; zero: number; show: string; set: (v: number) => void; hint?: string }) {
  const pc = (v: number) => ((v - min) / (max - min)) * 100, a = Math.min(pc(zero), pc(value)), b = Math.max(pc(zero), pc(value));
  return (
    <div className="ae-ctl">
      <div className="ae-ctl-h"><span>{label}</span><button type="button" className={value !== zero ? "on" : ""} title="Vynulovať" aria-label={label + ": " + show + (value !== zero ? ", vynulovať" : "")} onClick={() => set(zero)}>{show}</button></div>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ background: `linear-gradient(90deg,#2a313a ${a}%,#f0c419 ${a}%,#f0c419 ${b}%,#2a313a ${b}%)` }} onChange={(e) => set(Number(e.target.value))} />
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}
function Tool({ icon, label, run, off, on }: { icon: ReactNode; label: string; run: () => void; off?: boolean; on?: boolean }) {
  return <button type="button" className={"ae-tool" + (on ? " on" : "")} disabled={off} onClick={run}>{icon}<span>{label}</span></button>;
}
function Switch({ on, set, label, sub }: { on: boolean; set: (v: boolean) => void; label: string; sub: string }) {
  return <button type="button" role="switch" aria-checked={on} className="ae-switch" onClick={() => set(!on)}><span><b>{label}</b><small>{sub}</small></span><i /></button>;
}

export default function AudioEditor({ job }: { job: EditorJob }) {
  const { be } = job;
  const [info, setInfo] = useState<Info | null>(null);
  const [fatal, setFatal] = useState("");
  const hist = useRef<E.History<E.Doc> | null>(null);
  const [doc, setDoc] = useState<E.Doc | null>(null);
  const [res, setRes] = useState<{ r: Rendered; k: string; v: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [work, setWork] = useState("");
  const [note, setNote] = useState("");
  const [loadStage, setLoadStage] = useState("");
  const [view, setView] = useState<View>({ a: 0, b: 1 });
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const pendingMode = useRef<"here" | "sel" | "seam">("here");
  const [loop, setLoop] = useState(false);
  const [orig, setOrig] = useState(false);
  const [snap, setSnap] = useState(true);
  const [pan, setPan] = useState(false);
  const [tab, setTab] = useState<Tab>("cut");
  const [target, setTarget] = useState<Target | null | undefined>(undefined);
  const [perClip, setPerClip] = useState(false);
  const [wav, setWav] = useState(job.loop && !job.music);
  const [ask, setAsk] = useState(false);
  const [cur, setCur] = useState(0);
  const head = useRef(0), clockEl = useRef<HTMLOutputElement>(null), saved = useRef(0), resume = useRef(false);
  const rate = info?.rate ?? 44100;
  const spans = useMemo(() => (doc ? E.layout(doc, rate) : []), [doc, rate]);
  const total = E.totalLen(spans);
  const key = useMemo(() => (doc ? JSON.stringify(doc.clips.map((c) => [c.segs, c.fx])) : ""), [doc]);
  const fresh = !!res && res.k === key;
  const shown = orig && info ? info.frames : total;
  const base = be.name.replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, 70) || "Zvuk";

  useEffect(() => {
    let dead = false;
    job.target().then((t) => !dead && setTarget(t), () => !dead && setTarget(null));
    be.open(!job.loop).then((i) => {
      if (dead) return;
      const d = E.newDoc(i.frames); hist.current = new E.History(d);
      if (i.frames / i.rate > 30) setWav(false);
      setInfo(i); setDoc(d); setView({ a: 0, b: i.frames });
    }, (e) => { if (!dead && (e as Error).message !== "cancel") setFatal(msg(e, "Tento súbor editor nevie otvoriť.")); });
    return () => { dead = true; };
  }, [be, job]);
  useEffect(() => () => be.close(), [be]);

  const S = useRef({ spans, total, view, sel, loop, orig, info, fresh, doc });
  S.current = { spans, total, view, sel, loop, orig, info, fresh, doc };

  const halt = useCallback(() => { resume.current = false; pendingMode.current = "here"; setWaiting(false); be.stop(); setPlaying(false); }, [be]);
  const start = useCallback((mode: "here" | "sel" | "seam" = "here") => {
    const s = S.current;
    if (!s.info || (!s.orig && !s.fresh)) { resume.current = true; pendingMode.current = mode; setWaiting(true); return; }
    setWaiting(false);
    const T = s.orig ? s.info.frames : s.total;
    let a = 0, b = T, st = Math.min(head.current, T), lp = s.loop;
    if (!s.orig && mode === "seam") { const c = s.spans[E.clipAt(s.spans, st)]; a = c.start; b = c.start + c.len; st = Math.max(a, b - 2 * s.info.rate); lp = true; }
    else if (!s.orig && s.sel && (mode === "sel" || (st >= s.sel[0] && st < s.sel[1]))) { [a, b] = s.sel; if (mode === "sel" || st < a || st >= b - 64) st = a; }
    else if (st >= b - 256) st = 0;
    if (b - st < 64 && !lp) return;
    be.play(s.orig, a, b, lp, st); head.current = st; setPlaying(true);
  }, [be]);

  // Prepočet po každej zmene; starší výpočet sa zruší.
  useEffect(() => {
    const doc = S.current.doc;
    if (!doc) return;
    let dead = false; setBusy(true); setProg(0); be.cancel();
    const t = setTimeout(() => {
      be.render(doc.clips).then((r) => {
        if (dead) return;
        setRes((o) => ({ r, k: key, v: (o?.v ?? 0) + 1 })); setBusy(false);
      }, (e) => { if (dead || (e as Error).message === "cancel") return; setBusy(false); resume.current = false; setWaiting(false); setNote(msg(e, "Úpravu sa nepodarilo vypočítať.")); });
    }, res ? 180 : 0);
    return () => { dead = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, be]);
  useEffect(() => {
    if (info && (fresh || S.current.orig) && resume.current) {
      resume.current = false;
      const mode = pendingMode.current; pendingMode.current = "here";
      start(mode);
    }
  }, [fresh, info, start]);
  useEffect(() => { if (fatal) { resume.current = false; setWaiting(false); } }, [fatal]);
  useEffect(() => {
    if (!(busy || work || (!info && !fatal))) return;
    const t = setInterval(() => { setProg(be.progress()); setLoadStage(be.loadStage?.() ?? ""); }, 150); return () => clearInterval(t);
  }, [busy, work, info, fatal, be]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 3500); return () => clearTimeout(t); }, [note]);

  useEffect(() => {
    let id = 0;
    const f = () => {
      const s = S.current;
      if (playing) {
        const p = be.pos();
        if (p < 0) { setPlaying(false); if (!s.orig && s.sel && Math.abs(head.current - s.sel[1]) < rate * 0.3) head.current = s.sel[0]; }
        else {
          head.current = p;
          const span = s.view.b - s.view.a;
          if (p > s.view.b || p < s.view.a) setView(clampView(p - span * 0.05, span, s.orig ? s.info!.frames : s.total, rate));
        }
      }
      if (clockEl.current) { const c = E.clock(head.current / rate); if (clockEl.current.textContent !== c) clockEl.current.textContent = c; }
      if (s.spans.length) setCur(E.clipAt(s.spans, head.current));
      id = requestAnimationFrame(f);
    };
    f(); return () => cancelAnimationFrame(id);
  }, [playing, be, rate]);

  const apply = (d: E.Doc) => {
    if (playing && !orig && JSON.stringify(d.clips.map((c) => [c.segs, c.fx])) !== key) { halt(); resume.current = true; }
    const old = S.current.total, nt = E.totalLen(E.layout(d, rate)), v = S.current.view;
    if (nt !== old) {
      const full = v.b - v.a >= old - 1;
      setView(full ? { a: 0, b: nt } : clampView((v.a / old) * nt, ((v.b - v.a) / old) * nt, nt, rate));
      head.current = Math.min(head.current, nt);
    }
    setDoc(d);
  };
  const edit = (d: E.Doc, tag = "", fail = "") => { if (hist.current!.push(d, tag)) { apply(d); return true; } if (fail) setNote(fail); return false; };
  const undo = () => { if (hist.current?.canUndo) { setSel(null); apply(hist.current.undo()); } };
  const redo = () => { if (hist.current?.canRedo) { setSel(null); apply(hist.current.redo()); } };
  const seek = (t: number) => { head.current = t; if (playing) { halt(); S.current.sel = null; start(); } };
  const minLen = Math.round(rate * 0.02);
  const ci = Math.min(cur, Math.max(0, spans.length - 1));
  const clip = doc?.clips[ci], fx = clip?.fx ?? E.FX0, sp = spans[ci];
  const setFx = (f: Partial<E.Fx>, tag = "") => doc && edit(E.setFx(doc, f, perClip && doc.clips.length > 1 ? clip!.id : undefined), tag);
  const z = (t: number) => (snap && fresh ? be.snap(t) : Math.round(t));
  const commitSel = (s: [number, number]) => { const a = z(s[0]), b = z(s[1]); setSel(b > a ? [a, b] : s); head.current = b > a ? a : s[0]; };
  const zoom = (k: number) => { const span = view.b - view.a, c = head.current > view.a && head.current < view.b ? head.current : (view.a + view.b) / 2, ns = span * k; setView(clampView(c - ((c - view.a) / span) * ns, ns, shown, rate)); };
  const toggleAB = () => {
    if (!info) return;
    const was = playing; halt(); resume.current = false;
    const to = orig ? total : info.frames;
    head.current = (head.current / shown) * to; setOrig(!orig); setView({ a: 0, b: to });
    S.current.orig = !orig; if (was) start();
  };
  const toggleLoop = () => { S.current.loop = !loop; setLoop(!loop); if (playing) start(); };

  const trim = () => { if (doc && sel && edit(E.keep(doc, rate, sel[0], sel[1], minLen), "", "Výber je príliš krátky.")) { head.current = 0; setSel(null); setView({ a: 0, b: E.totalLen(E.layout(hist.current!.now, rate)) }); } };
  const del = () => { if (doc && sel && edit(E.cut(doc, rate, sel[0], sel[1], minLen), "", "Nedá sa vymazať celý zvuk.")) { head.current = sel[0]; setSel(null); } };
  const splitHere = () => {
    if (!doc) return;
    if (sel) { const d = E.split(E.split(doc, rate, sel[0], minLen), rate, sel[1], minLen); if (edit(d, "", "Tu sa nedá rozdeliť.")) setSel(null); return; }
    edit(E.split(doc, rate, z(head.current), minLen), "", "Najprv ťukni do priebehu, kde chceš zvuk rozdeliť.");
  };
  const rev = () => { if (doc) edit(sel ? E.reverse(doc, rate, sel[0], sel[1]) : E.reverse(doc, rate)); };
  const desilence = async () => {
    if (!doc || !fresh) return;
    const r = await be.silence(spans.map((s) => [s.start, s.start + s.len]));
    if (S.current.doc !== doc) return;
    const rr = r.map(([a, b], i): [number, number] => [a - spans[i].start < rate * 0.01 ? spans[i].start : a, spans[i].start + spans[i].len - b < rate * 0.03 ? spans[i].start + spans[i].len : b]);
    if (edit(E.keepEach(doc, rate, rr), "", "Na začiatku ani na konci nie je ticho.")) { head.current = 0; setSel(null); }
  };

  const chosen = doc ? doc.clips.map((c, i) => ({ c, i, s: spans[i] })).filter((x) => x.c.on) : [];
  const warnOf = (s: E.Span) => E.lengthWarning(s.len / rate, job.lo, job.hi, job);
  const bytesOf = (s: E.Span) => (wav ? s.len * (info?.ch ?? 2) * 2 : (s.len / rate) * (info?.kbps ?? 160) * 125);
  const tooBig = chosen.some((x) => bytesOf(x.s) > 50 * 1024 * 1024);
  const block = !chosen.length ? "Vyber aspoň jeden klip." : chosen.length > job.room ? `Do slotu sa zmestí už len ${job.room} zvukov.` : tooBig ? ERR.size : chosen.map((x) => warnOf(x.s)).find((w) => w?.level === "block")?.text ?? "";
  const warn = sp ? warnOf(sp) : null;

  const upload = async () => {
    if (!fresh || block || work) return;
    halt();
    try {
      for (let k = 0; k < chosen.length; k++) {
        const x = chosen[k], many = doc!.clips.length > 1;
        setWork(chosen.length > 1 ? `Pripravujem ${k + 1}/${chosen.length}…` : "Pripravujem zvuk…");
        const f = await be.exportClip(x.i, wav, many ? `${base} ${x.i + 1}` : base);
        setWork("Ukladám…");
        const e = await job.save(f, saved.current);
        if (e) throw new Error("!" + e);
        saved.current++;
        if (k < chosen.length - 1) { const d = E.toggleClip(hist.current!.now, x.c.id); hist.current!.now = d; }
      }
      job.done(job.preview ? "Zmenené len v náhľade." : saved.current > 1 ? "Zvuky sú uložené." : job.replace ? "Zvuk je nahradený." : "Zvuk je pridaný.");
    } catch (e) {
      const m = (e as Error).message ?? "";
      setWork("");
      if (hist.current && hist.current.now !== doc) { hist.current = new E.History(hist.current.now); setDoc(hist.current.now); }
      setNote((m.startsWith("!") ? m.slice(1) : m === "cancel" ? "Zrušené." : msg(e, "Zvuk sa nepodarilo pripraviť.")) + (saved.current ? ` Uložených: ${saved.current}.` : ""));
    }
  };
  const skip = async () => {
    if (work) return; halt(); setWork(be.video ? "Ukladám zvuk z videa…" : "Ukladám pôvodný súbor…");
    try {
      const e = await job.save(await be.original(), saved.current);
      if (e) { setWork(""); setNote(e); return; }
      job.done(job.preview ? "Zmenené len v náhľade." : job.replace ? "Zvuk je nahradený." : "Zvuk je pridaný.");
    } catch (e) { setWork(""); setNote(msg(e, "Súbor sa nepodarilo načítať.")); }
  };
  const close = () => { if (work) return; if (ask) { setAsk(false); return; } if (hist.current?.canUndo) { halt(); setAsk(true); } else job.done(null); };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const t = e.target as HTMLInputElement;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (!doc || work || ask || (t.tagName === "INPUT" && t.type !== "range")) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && k === "y") { e.preventDefault(); redo(); }
    else if (k === " ") { e.preventDefault(); if (playing || resume.current) halt(); else start(); }
    else if (mod || orig) return;
    else if (k === "s") splitHere();
    else if (k === "t") trim();
    else if (k === "delete" || k === "backspace") del();
    else if (k === "l") toggleLoop();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    const w = window as unknown as { parkEditor?: { back: () => void; pause: () => void } };
    w.parkEditor = { back: () => keys.current(new KeyboardEvent("keydown", { key: "Escape" })), pause: halt };
    addEventListener("keydown", f);
    return () => { removeEventListener("keydown", f); delete w.parkEditor; };
  }, [halt]);

  const ri = res && res.r.clips.length === spans.length ? res.r.clips[ci] : undefined;
  const lock = orig || !fresh;
  const body = sp ? sp.body / rate : 1;
  const fadeMax = Math.max(0.1, Math.min(10, Math.round((body / 2) * 10) / 10));
  const xMax = Math.max(0.1, Math.min(8, Math.round((body / 3) * 10) / 10));
  const size = chosen.reduce((s, x) => s + bytesOf(x.s), 0);
  const sizeTxt = size > 1048576 ? num(size / 1048576) + " MB" : Math.max(1, Math.round(size / 1024)) + " kB";
  const fitTo = job.lo && job.hi && !job.music && sp ? (sp.src / rate) : 0;
  const want = job.maxS && job.hi && job.maxS < job.hi ? job.maxS : job.lo && job.hi ? (job.lo + job.hi) / 2 : 0;
  const fitK = fitTo ? (want * fx.speed) / fitTo : 0;
  const eq = ri ? Math.round(dbToLin(ri.gainDb) * 100) : 100;
  const many = (doc?.clips.length ?? 0) > 1;
  const bar = busy || work || (!info && !fatal) ? <div className={"ae-prog" + (prog > 0 ? "" : " ind")}><i style={prog > 0 ? { width: prog * 100 + "%" } : undefined} /></div> : null;
  const uneditedSize = be.video
    ? (info ? (!be.native && info.frames / info.rate <= 30 ? 44 + info.frames * info.ch * 2 : info.frames / info.rate * info.kbps * 125) : Infinity)
    : be.size;
  const canSkip = uneditedSize <= 50 * 1024 * 1024 && !saved.current && !(be.video && fatal);

  const ui = (
    <div className="ae" role="dialog" aria-modal="true" aria-label="Editor zvuku">
      <header className="ae-top">
        <button type="button" className="ae-ib" aria-label="Zavrieť editor" onClick={close}><X size={20} /></button>
        <div className="ae-title"><small>Editor zvuku · {be.video ? "iba zvuk z videa" : job.replace ? "nahradenie" : "nový zvuk"}</small><b>{be.name}</b></div>
        <button type="button" className="ae-ib" aria-label="Späť" title="Späť (Ctrl+Z)" disabled={!hist.current?.canUndo || orig} onClick={undo}><Undo2 size={19} /></button>
        <button type="button" className="ae-ib" aria-label="Znova" title="Znova (Ctrl+Shift+Z)" disabled={!hist.current?.canRedo || orig} onClick={redo}><Redo2 size={19} /></button>
      </header>
      {!info || !doc || !sp ? (
        <div className="ae-load">
          {fatal ? <><AlertTriangle size={30} /><p role="alert">{fatal}</p><div className="ae-row"><button type="button" className="pa-btn" onClick={() => job.done(null)}>Zavrieť</button>{canSkip ? <button type="button" className="pa-btn gold" disabled={!!work} onClick={() => void skip()}>{work || "Nahrať bez úprav"}</button> : null}</div></> : <><div className={be.video ? "ae-extract" : "ae-load-plain"} role="status" aria-live="polite">
            {be.video ? <AudioWaveform size={34} /> : null}
            <p>{be.video ? (loadStage || "Oddeľujem zvuk od videa") : "Načítavam zvuk"}{prog > 0 ? " · " + Math.round(prog * 100) + " %" : "…"}</p>{bar}
            {be.video ? <small>Do editora prejde iba zvuková stopa. Video sa nenahráva.</small> : null}
          </div></>}
        </div>
      ) : (
        <div className="ae-body">
          <section className="ae-stage">
            <div className="ae-bar">
              <output ref={clockEl} className="ae-clock">0:00,00</output><span className="ae-of">/ {E.clock(shown / rate)}</span>
              <span className="grow" />
              <div className="ae-ab" role="group" aria-label="Porovnanie">
                <button type="button" aria-pressed={orig} onClick={() => !orig && toggleAB()}>Originál</button>
                <button type="button" aria-pressed={!orig} onClick={() => orig && toggleAB()}>Úprava</button>
              </div>
            </div>
            <div className="ae-screen">
              <Wave be={be} orig={orig} total={shown} rate={rate} ver={orig ? 0 : res?.v ?? 0} view={view} setView={setView} sel={orig ? null : sel} setSel={setSel} commitSel={commitSel} head={head} seek={seek} pan={pan}
                bands={orig ? [{ start: 0, len: info.frames, on: true, label: "" }] : spans.map((s, i) => ({ start: s.start, len: s.len, on: doc.clips[i].on, label: String(i + 1) }))}
                fades={orig ? [] : spans.map((s, i) => ({ a: s.start, b: s.start + s.len, fi: doc.clips[i].fx.fadeIn * rate, fo: doc.clips[i].fx.fadeOut * rate, curve: (t: number) => curveAt(doc.clips[i].fx.curve, t) }))} />
              {bar}
              {busy ? <span className="ae-busy">Počítam{prog > 0 ? " " + Math.round(prog * 100) + " %" : "…"}</span> : null}
            </div>
            <div className="ae-selrow">
              <span>{orig ? "Počúvaš pôvodný súbor" : sel ? <>Výber <b>{E.fmt((sel[1] - sel[0]) / rate)}</b></> : pan ? "Ťahaním posúvaš" : "Ťahaním označíš výber"}</span>
              {sel && !orig ? <button type="button" className="ae-chip" onClick={() => setSel(null)}><X size={13} />Zrušiť</button> : null}
              <span className="grow" />
              <button type="button" className={"ae-ib sm" + (pan ? " on" : "")} aria-pressed={pan} aria-label={pan ? "Režim výberu" : "Režim posúvania"} title="Posúvanie ťahaním" onClick={() => setPan(!pan)}>{pan ? <Hand size={16} /> : <TextSelect size={16} />}</button>
              <button type="button" className="ae-ib sm" aria-label="Oddialiť" onClick={() => zoom(2)}><ZoomOut size={17} /></button>
              <button type="button" className="ae-ib sm" aria-label="Priblížiť" onClick={() => zoom(0.5)}><ZoomIn size={17} /></button>
              <button type="button" className="ae-ib sm" aria-label={sel && !orig ? "Priblížiť výber" : "Zobraziť celé"} onClick={() => { const full = view.b - view.a >= shown - 1; setView(sel && !orig && full ? clampView(sel[0] - (sel[1] - sel[0]) * 0.1, (sel[1] - sel[0]) * 1.2, shown, rate) : { a: 0, b: shown }); }}><Maximize2 size={16} /></button>
            </div>
            <div className="ae-transport">
              <button type="button" className="ae-ib" aria-label="Na začiatok" onClick={() => seek(sel && !orig ? sel[0] : 0)}><SkipBack size={19} /></button>
              <button type="button" className="ae-play" aria-label={playing ? "Pozastaviť" : waiting ? "Zrušiť načítavanie" : "Prehrať"} aria-busy={waiting} onClick={() => (playing || waiting ? halt() : start())}>{waiting ? <LoaderCircle size={24} className="pa-spin" /> : playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}</button>
              <button type="button" className={"ae-ib" + (loop ? " on" : "")} aria-pressed={loop} aria-label="Prehrávať v slučke" title="Slučka (L)" onClick={toggleLoop}><Repeat size={19} /></button>
              <button type="button" className="ae-chip" disabled={!sel || orig} aria-busy={waiting && pendingMode.current === "sel"} onClick={() => start("sel")}>{waiting && pendingMode.current === "sel" ? <LoaderCircle size={13} className="pa-spin" /> : <Play size={13} />}Výber</button>
            </div>
            {many && !orig ? (
              <div className="ae-clips" aria-label="Klipy">
                {doc.clips.map((c, i) => (
                  <div key={c.id} className={"ae-clip c" + (i % 5) + (i === ci ? " cur" : "") + (c.on ? "" : " off")}>
                    <button type="button" role="checkbox" aria-checked={c.on} aria-label={"Nahrať klip " + (i + 1)} className="ae-check" onClick={() => edit(E.toggleClip(doc, c.id))}>{c.on ? <Check size={13} /> : null}</button>
                    <button type="button" onClick={() => { seek(spans[i].start); }}><b>Klip {i + 1}</b> {E.fmt(spans[i].len / rate)}</button>
                    {i === ci && i < doc.clips.length - 1 ? <button type="button" aria-label="Spojiť s ďalším" title="Spojiť s ďalším" onClick={() => edit(E.merge(doc, c.id))}><Link2 size={14} /></button> : null}
                    {i === ci ? <button type="button" aria-label="Zmazať klip" title="Zmazať klip" onClick={() => { setSel(null); edit(E.dropClip(doc, c.id)); }}><Trash2 size={14} /></button> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
          <aside className="ae-side">
            <div className="ae-slot">
              <div className="ae-slot-h"><b>{job.slot}</b><span>{job.expect}</span></div>
              <p>{job.when}</p>
              {warn && warn.level === "warn" ? <p className="ae-warn"><AlertTriangle size={15} />{warn.text}</p> : null}
            </div>
            <div className="ae-tabs" role="tablist">
              {([["cut", "Strih", Scissors], ["time", "Čas a tón", Clock3], ["vol", "Hlasitosť", Volume2], ["fade", job.loop ? "Slučka" : "Prechody", AudioWaveform]] as const).map(([id, l, I]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><I size={16} />{l}</button>
              ))}
            </div>
            <div className={"ae-panel" + (orig ? " dim" : "")} role="tabpanel">
              {many && tab !== "cut" ? <div className="ae-seg"><button type="button" aria-pressed={!perClip} onClick={() => setPerClip(false)}>Všetky klipy</button><button type="button" aria-pressed={perClip} onClick={() => setPerClip(true)}>Len klip {ci + 1}</button></div> : null}
              {tab === "cut" ? <>
                <div className="ae-tools">
                  <Tool icon={<Crop size={20} />} label="Orezať" run={trim} off={!sel || lock} />
                  <Tool icon={<Eraser size={20} />} label="Vymazať" run={del} off={!sel || lock} />
                  <Tool icon={<Split size={20} />} label="Rozdeliť" run={splitHere} off={lock} />
                  <Tool icon={<FlipHorizontal2 size={20} />} label="Otočiť" run={rev} off={lock} />
                  <Tool icon={<Scissors size={20} />} label="Odstrihnúť ticho" run={() => void desilence()} off={lock} />
                  <Tool icon={<Magnet size={20} />} label="Bez lupnutia" run={() => setSnap(!snap)} on={snap} />
                </div>
                <p className="ae-hint">{many ? "Každý zaškrtnutý klip sa uloží ako samostatný zvuk a hra z nich bude vyberať náhodne." : "Orezať ponechá výber, Vymazať ho odstráni. Rozdeliť spraví z nahrávky viac klipov, každý ako vlastný zvuk v slote."}</p>
              </> : null}
              {tab === "time" ? <>
                <Ctl label="Natiahnutie" hint="Mení dĺžku, výška tónu ostáva." value={Math.round(fx.stretch * 100)} min={50} max={200} step={1} zero={100} show={Math.round(fx.stretch * 100) + " %"} set={(v) => setFx({ stretch: v / 100 }, "st")} />
                {fitK >= 0.5 && fitK <= 2 && Math.abs(fitK - fx.stretch) > 0.01 ? <button type="button" className="ae-chip wide" onClick={() => setFx({ stretch: Math.round(fitK * 1000) / 1000 })}>Prispôsobiť dĺžke slotu ({E.fmt(want)})</button> : null}
                <Ctl label="Rýchlosť" hint="Mení dĺžku aj výšku tónu." value={Math.round(fx.speed * 100)} min={50} max={200} step={1} zero={100} show={num(fx.speed, 2) + "×"} set={(v) => setFx({ speed: v / 100 }, "sp")} />
                <Ctl label="Výška tónu" hint="Mení tón, dĺžka ostáva." value={fx.semis} min={-12} max={12} step={0.5} zero={0} show={signed(fx.semis) + " pt"} set={(v) => setFx({ semis: v }, "pi")} />
              </> : null}
              {tab === "vol" ? <>
                <div className="ae-meter">
                  <div><small>Pred úpravou</small><b>{ri?.raw != null ? num(ri.raw) : "—"}</b><i>LUFS</i></div>
                  <div className="hl"><small>Výsledok</small><b>{ri?.lufs != null ? num(ri.lufs) : "—"}</b><i>LUFS</i></div>
                  <div><small>Cieľ slotu</small><b>{target ? num(target.lufs) : "—"}</b><i>LUFS</i></div>
                </div>
                {target ? <Switch on={fx.norm !== null} set={(v) => setFx({ norm: v ? target.lufs : null })} label="Vyrovnať na hlasitosť hry" sub={"Podľa: " + target.from} /> : <p className="ae-hint">{target === undefined ? "Meriam hlasitosť zvukov v hre…" : "Hlasitosť vzoru sa nepodarilo zmerať."}</p>}
                <Ctl label={fx.norm !== null ? "Doladenie" : "Zosilnenie"} value={fx.gainDb} min={-24} max={24} step={0.5} zero={0} show={signed(fx.gainDb) + " dB"} set={(v) => setFx({ gainDb: v }, "g")} />
                <p className="ae-hint">Zodpovedá hlasitosti súboru <b>{eq} %</b>{eq > 200 ? ", teda viac, než dovolí posuvník 0–200 %" : ""}. Zmena sa zapíše do zvuku a posuvník súboru začne na 100 %.{ri && ri.limited > 0.5 ? ` Limiter tlmí špičky o ${num(ri.limited)} dB.` : ""}</p>
              </> : null}
              {tab === "fade" ? <>
                <div className="ae-group" style={{ order: job.loop ? 0 : 2 }}>
                  <Ctl label="Plynulá slučka" hint="Prelína koniec do začiatku, aby pri opakovaní nebolo počuť skok." value={fx.xfade} min={0} max={xMax} step={0.05} zero={0} show={fx.xfade ? E.fmt(fx.xfade) : "vyp."} set={(v) => setFx({ xfade: v }, "x")} />
                  <button type="button" className="ae-chip wide" disabled={lock} aria-busy={waiting && pendingMode.current === "seam"} onClick={() => (playing || waiting ? halt() : start("seam"))}>{waiting && pendingMode.current === "seam" ? <LoaderCircle size={13} className="pa-spin" /> : <Repeat size={13} />}{playing || waiting ? "Zastaviť" : "Vypočuť spoj slučky"}</button>
                </div>
                <div className="ae-group" style={{ order: 1 }}>
                  <Ctl label="Nábeh (fade in)" value={fx.fadeIn} min={0} max={fadeMax} step={0.01} zero={0} show={fx.fadeIn ? E.fmt(fx.fadeIn) : "vyp."} set={(v) => setFx({ fadeIn: v }, "fi")} />
                  <Ctl label="Doznenie (fade out)" value={fx.fadeOut} min={0} max={fadeMax} step={0.01} zero={0} show={fx.fadeOut ? E.fmt(fx.fadeOut) : "vyp."} set={(v) => setFx({ fadeOut: v }, "fo")} />
                  <div className="ae-seg" role="group" aria-label="Krivka">{CURVES.map(([c, l]) => <button key={c} type="button" aria-pressed={fx.curve === c} onClick={() => setFx({ curve: c })}>{l}</button>)}</div>
                </div>
              </> : null}
            </div>
          </aside>
          <footer className="ae-foot">
            {block ? <p className="ae-warn bad"><AlertTriangle size={15} />{block}</p> : null}
            <div className="ae-fmt">
              <button type="button" onClick={() => setWav(!wav)} title="Prepnúť formát" aria-label="Prepnúť formát exportu"><b>{wav ? "WAV bez straty" : `${be.format} ${info.kbps} kb/s`}</b><span>{E.fmt(chosen.reduce((s, x) => s + x.s.len, 0) / rate)} · {sizeTxt}</span></button>
            </div>
            {canSkip ? <button type="button" className="pa-btn ae-skip" disabled={!!work} onClick={() => void skip()}>Bez úprav</button> : null}
            <button type="button" className="pa-btn gold ae-go" disabled={!fresh || !!block || !!work} onClick={() => void upload()}><Upload size={16} />{chosen.length > 1 ? `Uložiť ${chosen.length}` : job.replace ? "Nahradiť" : "Pridať"}</button>
          </footer>
        </div>
      )}
      {note ? <div className="ae-note" role="status">{note}</div> : null}
      {work && info ? <div className="ae-veil"><div><b>{work}</b>{bar}{work.startsWith("Priprav") && be.native ? <button type="button" className="pa-btn sm" onClick={() => be.cancel()}>Zrušiť</button> : null}</div></div> : null}
      {ask ? <div className="ae-veil"><div><b>Zahodiť úpravy?</b><div className="ae-row"><button type="button" className="pa-btn" onClick={() => setAsk(false)}>Pokračovať</button><button type="button" className="pa-btn danger armed" onClick={() => job.done(null)}>Zahodiť</button></div></div></div> : null}
    </div>
  );
  return createPortal(ui, document.querySelector(".pa-root") ?? document.body);
}

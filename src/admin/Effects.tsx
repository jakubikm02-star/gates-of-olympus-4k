import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Dices, Layers, LoaderCircle, Play, Plus, RefreshCw, Square, Trash2 } from "lucide-react";
import * as a from "@/lib/slot/audio";
import { LAYER_GAIN_MAX, LAYER_TIME_MAX, MAX_EFFECTS, MAX_LAYERS, defaultMusic, layerEnvelope, newFxId, parseLayerTiming, pickEffect, type FxEffect, type FxLayer, type FxMusic } from "@/lib/slot/sound-fx";
import type { EditorJob } from "./editor/AudioEditor";
import type { Backend } from "./editor/backend";
import { isVideoFile, SOUND_ACCEPT } from "./editor/video";
import type { Slot } from "./slots";
import { Card, Slider, Toggle, type Notify } from "./ui";
import { BUILTIN_DUR } from "./durations";
import "./effects.css";

const AudioEditor = lazy(() => import("./editor/AudioEditor"));
type PoolItem = { src: string; label: string };

export function EffectsPanel({ slot, set, pool, notify, musicSlot }: { slot: Slot; set: number; pool: PoolItem[]; notify: Notify; musicSlot: boolean }) {
  const [, bump] = useState(0);
  const endTimer = useRef(0);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState("");
  const [loading, setLoading] = useState("");
  const sequence = useRef(0);
  const [log, setLog] = useState<string[]>([]);
  const [job, setJob] = useState<EditorJob | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingEdits = useRef(0);
  const queued = useRef<{ key: string; effects: FxEffect[] } | null>(null);
  useEffect(() => { void a.loadFxAdmin().then(() => a.restoreLocalLayers()).then(() => bump((n) => n + 1)); }, []);
  useEffect(() => a.subscribePreviewStop(() => { sequence.current++; window.clearTimeout(endTimer.current); setPlaying(""); setLoading(""); }), []);
  useEffect(() => () => { window.clearTimeout(endTimer.current); a.stopFxPreview(); }, []);
  const saved = a.getFxSlot(slot.id, set);
  const derived = useMemo<FxEffect[]>(() => pool.slice(0, MAX_EFFECTS).map((p, i) => ({
    id: "d" + i, label: "", weight: 1,
    layers: [{ id: "l" + i, src: p.src, label: p.label, gain: 1, offsetMs: 0 }],
  })), [pool]);
  const shownKey = slot.id + ":" + set;
  const effects = queued.current?.key === shownKey ? queued.current.effects : saved ? saved.effects : derived;
  const music = saved?.music ?? (musicSlot ? defaultMusic(slot.id, true) : null);
  const local = a.isFxLocal();

  const persist = async (next: FxEffect[], m: FxMusic | null = music, msg = "Efekty sú uložené.") => {
    setBusy(true);
    pendingEdits.current += 1;
    queued.current = { key: shownKey, effects: next };
    const run = async () => {
      try {
        const err = await a.saveFxSlot(slot.id, set, { effects: next, music: musicSlot ? m : null });
        notify(err ?? (a.isFxLocal() ? "Náhľad: uložené len v tomto zariadení, kým nebude schválená migrácia." : msg), !err);
      } finally {
        pendingEdits.current -= 1;
        if (!pendingEdits.current) { queued.current = null; setBusy(false); }
        bump((n) => n + 1);
      }
    };
    const task = saveQueue.current.then(run, run);
    saveQueue.current = task.catch(() => undefined);
    bump((n) => n + 1);
    await task;
  };
  const edit = (fn: (list: FxEffect[]) => FxEffect[]) => persist(fn(structuredClone(queued.current?.key === shownKey ? queued.current.effects : effects)));
  const move = (i: number, d: number) => edit((list) => { const j = i + d; if (j < 0 || j >= list.length) return list; [list[i], list[j]] = [list[j], list[i]]; return list; });

  const preloadKey = JSON.stringify([...new Set(effects.flatMap((e) => e.layers.map((l) => l.src)))]);
  useEffect(() => {
    const keys = JSON.parse(preloadKey) as string[];
    const t = window.setTimeout(() => a.preloadAdminLayers(keys), 0);
    return () => window.clearTimeout(t);
  }, [preloadKey, slot.id, set]);

  const play = async (id: string, layers: FxLayer[], restart = false) => {
    window.clearTimeout(endTimer.current);
    if (playing === id && !restart) { a.stopFxPreview(); sequence.current++; setPlaying(""); setLoading(""); return; }
    a.stopFxPreview();
    const loop = musicSlot && Boolean(music?.loop);
    let ok = false;
    let pending: Promise<boolean>;
    try { pending = a.previewFxEffect(slot.id, set, layers, loop); } catch { pending = Promise.resolve(false); }
    const seq = ++sequence.current;
    setPlaying(id);
    setLoading(id);
    try { ok = await pending; } catch { ok = false; }
    if (seq !== sequence.current) return;
    setLoading("");
    if (!ok) { setPlaying(""); notify("Zvuk sa nepodarilo načítať ani po opakovanom pokuse.", false); return; }
    endTimer.current = window.setTimeout(() => setPlaying((now) => now === id ? "" : now), a.fxPreviewLength(layers, loop));
  };
  const randomTest = async () => {
    if (!effects.some((e) => e.layers.length)) return;
    const lastLabel = log.length ? log[log.length - 1] : "";
    const lastId = effects.find((_, i) => "Efekt " + (i + 1) === lastLabel)?.id;
    const e = pickEffect(effects, lastId);
    if (!e) return;
    const n = effects.indexOf(e) + 1;
    setLog((l) => [...l.slice(-11), "Efekt " + n]);
    await play("fx" + e.id, e.layers, true);
  };

  const openEditor = (apply: (key: string) => Promise<void>, replaceKey?: string) => {
    const begin = async (file: File | null) => {
      try {
        const m = await import("./editor/backend");
        const be: Backend | null = file ? m.webBackend(file) : await m.pickNative();
        if (!be) return;
        setJob({
          be, slot: slot.name, when: "Zvuk prejde editorom a uloží sa ako vrstva.", replace: null,
          lo: null, hi: null, expect: "dĺžka voľná", loop: musicSlot, music: musicSlot, maxS: null,
          room: 1, preview: false,
          target: async () => null,
          save: async (out) => {
            if (isVideoFile(out)) return "Video sa nedá uložiť ako zvuk.";
            const r = await a.putLayerFile(out, replaceKey);
            if (typeof r === "string") return r;
            await apply(r.key);
            return null;
          },
          done: (t) => { setJob(null); bump((n) => n + 1); if (t) notify(a.isFxLocal() ? "Náhľad: vrstva je uložená len v tomto zariadení." : t); },
        });
      } catch { notify("Súbor sa nepodarilo otvoriť.", false); }
    };
    // V aplikácii ako ostatné zvuky: natívny výber a natívny editor (väčšie súbory, menšia pamäť).
    if (typeof window !== "undefined" && (window as unknown as { ParkAudio?: unknown }).ParkAudio) {
      void begin(null);
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = SOUND_ACCEPT;
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void begin(file);
    };
    input.click();
  };

  // Aj keď bol pôvodný zvuk zo slotu odstránený, do konkrétneho efektu sa dá vrátiť ako vrstva.
  const choices: PoolItem[] = pool.length ? pool : slot.members.map((k) => ({ src: k, label: "Predvolený zvuk" }));
  function setTiming(i: number, k: number, patch: Partial<FxLayer>) {
    void edit((list) => {
      const l = list[i]?.layers[k];
      if (l) Object.assign(l, parseLayerTiming({ ...l, ...patch }));
      return list;
    });
  }
  const labelOf = (l: FxLayer) => l.label || a.layerLabel(l.src) || pool.find((p) => p.src === l.src)?.label || l.src;
  const totalWeight = effects.reduce((s, e) => s + (e.layers.length ? Math.max(0, e.weight) : 0), 0);

  return (
    <Card className="fx-card" title={"Efekty (" + effects.length + ")"} sub="Pri spustení hra náhodne vyberie jeden efekt. Vrstvy efektu zaznejú spolu.">
      {local ? <p className="fx-local">Náhľad bez migrácie: zmeny efektov ostávajú len v tomto zariadení a hra ich ešte nedostane.</p> : null}
      <div className="fx-toolbar">
        <button type="button" className="pa-btn gold" disabled={busy || effects.length >= MAX_EFFECTS} onClick={() => void edit((list) => [...list, { id: newFxId(), label: "", weight: 1, layers: [] }])}><Plus size={16} />Pridať efekt</button>
        <button type="button" className="pa-btn" disabled={!effects.some((e) => e.layers.length)} onClick={() => void randomTest()}>{loading && log.length ? <LoaderCircle size={16} className="pa-spin" /> : <Dices size={16} />}Náhodný výber</button>
        {saved ? <button type="button" className="pa-btn" disabled={busy} onClick={() => void a.saveFxSlot(slot.id, set, null).then((err) => { bump((n) => n + 1); notify(err ?? "Slot je späť v pôvodnom stave.", !err); })}>Vrátiť pôvodné</button> : null}
      </div>
      {log.length ? <p className="fx-log" data-fx-log>Poradie testu: {log.join(" → ")}</p> : null}
      <div className="fx-list">
        {effects.map((e, i) => (
          <section key={e.id} className="fx-effect" data-effect={i + 1}>
            <header className="fx-head">
              <span className="fx-num">{i + 1}</span>
              <div className="fx-title"><b>Efekt {i + 1}</b><input className="fx-name" aria-label={"Názov efektu " + (i + 1)} placeholder="voliteľný názov" defaultValue={e.label} maxLength={60}
                onBlur={(ev) => { const v = ev.target.value.trim(); if (v !== e.label) void edit((list) => { list[i].label = v; return list; }); }} /></div>
              <button type="button" className="pa-play" aria-label={"Prehrať Efekt " + (i + 1)} aria-busy={loading === "fx" + e.id} disabled={!e.layers.length} onClick={() => void play("fx" + e.id, e.layers)}>{loading === "fx" + e.id ? <LoaderCircle size={18} className="pa-spin" /> : playing === "fx" + e.id ? <Square size={14} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
            </header>
            <div className="fx-meta">
              <label>Váha <input type="number" min={0} max={100} step={0.5} aria-label={"Váha efektu " + (i + 1)} defaultValue={e.weight}
                onBlur={(ev) => { const v = Math.max(0, Math.min(100, Number(ev.target.value) || 0)); if (v !== e.weight) void edit((list) => { list[i].weight = v; return list; }); }} /></label>
              <span>{totalWeight > 0 && e.layers.length ? Math.round((Math.max(0, e.weight) / totalWeight) * 100) + " % šanca" : "nehraje"}</span>
              <span className="grow" />
              <button type="button" className="pa-icon" aria-label={"Posunúť Efekt " + (i + 1) + " hore"} disabled={busy || i === 0} onClick={() => void move(i, -1)}><ArrowUp size={16} /></button>
              <button type="button" className="pa-icon" aria-label={"Posunúť Efekt " + (i + 1) + " dole"} disabled={busy || i === effects.length - 1} onClick={() => void move(i, 1)}><ArrowDown size={16} /></button>
              <button type="button" className="pa-icon" aria-label={"Odstrániť Efekt " + (i + 1)} disabled={busy} onClick={() => void edit((list) => list.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
            </div>
            <div className="fx-layers">
              <p className="fx-cap"><Layers size={14} />Vrstvy ({e.layers.length}){e.layers.length ? <span className="fx-cap-time">{fmtTime(effectLength(e.layers))}</span> : null}</p>
              {e.layers.map((l, k) => (
                <div key={l.id} className="fx-layer" data-layer={k + 1}>
                  <div className="fx-layer-h">
                    <button type="button" className="pa-play sm" aria-label={"Prehrať vrstvu " + (k + 1) + " efektu " + (i + 1)} aria-busy={loading === "l" + l.id} onClick={() => void play("l" + l.id, [{ ...l, offsetMs: 0 }])}>{loading === "l" + l.id ? <LoaderCircle size={16} className="pa-spin" /> : playing === "l" + l.id ? <Square size={12} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button>
                    <b>Vrstva {k + 1}</b><span title={labelOf(l)}>{labelOf(l)}</span>
                    <button type="button" className="pa-icon" aria-label={"Nahradiť vrstvu " + (k + 1) + " efektu " + (i + 1)} onClick={() => openEditor(async (key) => { await edit((list) => { list[i].layers[k] = { ...list[i].layers[k], src: key, label: a.layerLabel(key), trimStartMs: 0, lengthMs: null }; return list; }); }, l.src.startsWith("xl_") ? l.src : undefined)}><RefreshCw size={15} /></button>
                    <button type="button" className="pa-icon" aria-label={"Odstrániť vrstvu " + (k + 1) + " efektu " + (i + 1)} onClick={() => void edit((list) => { list[i].layers = list[i].layers.filter((_, j) => j !== k); return list; })}><Trash2 size={15} /></button>
                  </div>
                  <div className="fx-layer-c">
                    <span className="fx-vol">Hlasitosť</span>
                    <Slider value={Math.round(l.gain * 100)} max={LAYER_GAIN_MAX * 100} mark={100} label={"Hlasitosť vrstvy " + (k + 1) + " efektu " + (i + 1)} set={(n) => { void edit((list) => { list[i].layers[k].gain = n / 100; return list; }); }} />
                  </div>
                  <LayerTimeline layer={l} index={k} effect={i} total={effectLength(e.layers)} />
                  <div className="fx-times">
                    <TimeField label="Štart" hint="kedy v efekte" aria={"Oneskorenie vrstvy " + (k + 1) + " efektu " + (i + 1)} value={l.offsetMs} max={10000}
                      save={(v) => void edit((list) => { if (list[i]?.layers[k]) list[i].layers[k].offsetMs = Math.max(0, Math.min(10000, Math.round(v ?? 0))); return list; })} />
                    <TimeField label="Od (v súbore)" hint="začiatok v nahrávke" aria={"Od vrstvy " + (k + 1) + " efektu " + (i + 1)} value={l.trimStartMs ?? 0}
                      save={(v) => setTiming(i, k, { trimStartMs: v ?? 0 })} />
                    <TimeField label="Dĺžka" hint="prázdne = do konca" aria={"Dĺžka vrstvy " + (k + 1) + " efektu " + (i + 1)} value={l.lengthMs ?? null} placeholder="do konca"
                      save={(v) => setTiming(i, k, { lengthMs: v })} />
                    <TimeField label="Fade in" hint="zosilnenie" aria={"Fade in vrstvy " + (k + 1) + " efektu " + (i + 1)} value={l.fadeInMs ?? 0}
                      save={(v) => setTiming(i, k, { fadeInMs: v ?? 0 })} />
                    <TimeField label="Fade out" hint="zoslabenie" aria={"Fade out vrstvy " + (k + 1) + " efektu " + (i + 1)} value={l.fadeOutMs ?? 0}
                      save={(v) => setTiming(i, k, { fadeOutMs: v ?? 0 })} />
                    <SourceInfo layer={l} />
                  </div>
                </div>
              ))}
              {!e.layers.length ? <p className="fx-empty">Efekt zatiaľ nemá vrstvu a nezaznie.</p> : null}
              <button type="button" className="pa-btn sm" disabled={busy || e.layers.length >= MAX_LAYERS} onClick={() => openEditor(async (key) => {
                await edit((list) => { list[i].layers.push({ id: newFxId(), src: key, label: a.layerLabel(key), gain: 1, offsetMs: 0 }); return list; });
              })}><Plus size={14} />Pridať vrstvu</button>
              {choices.length ? <select className="fx-existing" aria-label={"Pridať existujúci zvuk do efektu " + (i + 1)} value="" disabled={busy || e.layers.length >= MAX_LAYERS}
                onChange={(ev) => { const p0 = choices.find((x) => x.src === ev.target.value); if (p0) void edit((list) => { list[i].layers.push({ id: newFxId(), src: p0.src, label: p0.label, gain: 1, offsetMs: 0 }); return list; }); }}>
                <option value="">…alebo použiť zvuk tohto slotu</option>
                {choices.map((p0) => <option key={p0.src} value={p0.src}>{p0.label}</option>)}
              </select> : null}
            </div>
          </section>
        ))}
        {!effects.length ? <p className="fx-empty">Slot nemá žiadny efekt.</p> : null}
      </div>
      {musicSlot && music ? <MusicBox music={music} disabled={busy} save={(m) => void persist(structuredClone(effects), m, "Nastavenie hudby je uložené.")} /> : null}
      {job ? <Suspense fallback={null}><AudioEditor job={job} /></Suspense> : null}
    </Card>
  );
}

const LAYER_COLORS = ["#e9c766", "#72cfe0", "#b8a4f5", "#8ed6a5", "#f0a37e", "#ed9abb", "#8fb5f5", "#d4d58a"];

function sourceSeconds(src: string): number | null {
  const known = a.fxSourceDuration(src);
  if (known) return known;
  if (a.hasOwnUpload(src)) return null;
  return BUILTIN_DUR[a.fxBuiltinUrl(src).slice(5)] ?? null;
}

function layerView(l: FxLayer) {
  const source = sourceSeconds(l.src);
  const t = parseLayerTiming(l);
  const duration = source ?? (t.trimStartMs / 1000 + (t.lengthMs !== null ? t.lengthMs / 1000 : 1.2));
  return { source, env: layerEnvelope(l, duration) };
}

function effectLength(layers: FxLayer[]): number {
  return Math.max(0, ...layers.map((l) => l.offsetMs / 1000 + layerView(l).env.duration));
}

function fmtTime(sec: number): string {
  return (Math.round(sec * 100) / 100).toLocaleString("sk-SK", { maximumFractionDigits: 2 }) + " s";
}

function LayerTimeline({ layer: l, index, effect, total }: { layer: FxLayer; index: number; effect: number; total: number }) {
  const { source, env } = layerView(l);
  const scale = Math.max(total, 0.001);
  const start = l.offsetMs / 1000;
  const x = (v: number) => (v / scale) * 1000;
  const x0 = x(start), x1 = x(start + env.fadeIn), x2 = x(start + env.duration - env.fadeOut), x3 = x(start + env.duration);
  const color = LAYER_COLORS[index % LAYER_COLORS.length];
  const text = fmtTime(start) + " – " + fmtTime(start + env.duration);
  const points = [x0 + ",24", x1 + ",3", x2 + ",3", x3 + ",24"].join(" ");
  return (
    <div className="fx-tl">
      <svg viewBox="0 0 1000 26" preserveAspectRatio="none" role="img" aria-label={"Časová os vrstvy " + (index + 1) + " efektu " + (effect + 1) + ": " + text}>
        <rect x="0" y="0" width="1000" height="26" rx="5" fill="rgba(255,255,255,.035)" />
        {[250, 500, 750].map((v) => <line key={v} x1={v} x2={v} y1="0" y2="26" stroke="rgba(255,255,255,.07)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {start > 0 ? <line x1="0" x2={x0} y1="23" y2="23" stroke={color} strokeOpacity=".35" strokeWidth="2" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" /> : null}
        <polygon points={points} fill={color} fillOpacity=".28" />
        <polyline points={points} fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="fx-tl-info">
        <span><i style={{ background: color }} />{text}</span>
        <span>{source ? "Zo súboru " + fmtTime(env.start) + " – " + fmtTime(env.end) : "Syntetický zvuk"}</span>
      </div>
    </div>
  );
}

function SourceInfo({ layer }: { layer: FxLayer }) {
  const source = sourceSeconds(layer.src);
  const beyond = source !== null && (layer.trimStartMs ?? 0) >= source * 1000;
  return (
    <div className={"fx-source" + (beyond ? " warn" : "")}>
      <span>{beyond ? "Od je za koncom" : "Celý súbor"}</span>
      <b>{source !== null ? fmtTime(source) : "syntéza"}</b>
    </div>
  );
}

function TimeField({ label, hint, aria, value, save, max = LAYER_TIME_MAX, placeholder = "0" }: {
  label: string; hint: string; aria: string; value: number | null; save: (v: number | null) => void; max?: number; placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancel = useRef(false);
  return (
    <label className="fx-time" title={label + " – " + hint}>
      <span>{label}</span>
      <div>
        <input type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" aria-label={aria} placeholder={placeholder}
          value={draft ?? (value === null ? "" : String(value))}
          onFocus={(ev) => { cancel.current = false; setDraft(value === null ? "" : String(value)); ev.currentTarget.select(); }}
          onChange={(ev) => setDraft(ev.target.value)}
          onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); if (ev.key === "Escape") { cancel.current = true; ev.currentTarget.blur(); } }}
          onBlur={(ev) => {
            const raw = ev.currentTarget.value.trim();
            setDraft(null);
            if (cancel.current) { cancel.current = false; return; }
            if (raw === (value === null ? "" : String(value))) return;
            if (raw === "") { save(null); return; }
            const n = Number(raw.replace(",", "."));
            if (!Number.isFinite(n)) return;
            save(Math.max(0, Math.min(max, Math.round(n))));
          }} />
        <em>ms</em>
      </div>
    </label>
  );
}

function MusicBox({ music, save, disabled }: { music: FxMusic; save: (m: FxMusic) => void; disabled: boolean }) {
  const [m, setM] = useState(music);
  useEffect(() => setM(music), [music]);
  const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v.replace(",", ".")) || 0));
  return (
    <div className="fx-music" data-music>
      <h3>Hudba a podklad</h3>
      <label className="fx-row"><span>Slučka</span><Toggle on={m.loop} label="Slučka" set={(v) => setM({ ...m, loop: v })} /></label>
      <label className="fx-row"><span>Náhodný štart v skladbe</span><Toggle on={m.randomStart} label="Náhodný štart v skladbe" set={(v) => setM({ ...m, randomStart: v })} /></label>
      {m.randomStart ? <div className="fx-range">
        <label>Od <input inputMode="decimal" aria-label="Náhodný štart od (s)" placeholder="0" defaultValue={m.startMin ?? ""} onBlur={(e) => setM({ ...m, startMin: num(e.target.value) })} /> s</label>
        <label>Do <input inputMode="decimal" aria-label="Náhodný štart do (s)" placeholder="koniec" defaultValue={m.startMax ?? ""} onBlur={(e) => setM({ ...m, startMax: num(e.target.value) })} /> s</label>
      </div> : null}
      <div className="fx-range">
        <label>Fade in <input type="number" min={0} max={30000} step={100} aria-label="Fade in (ms)" value={m.fadeInMs} onChange={(e) => setM({ ...m, fadeInMs: Math.max(0, Number(e.target.value) || 0) })} /> ms</label>
        <label>Fade out <input type="number" min={0} max={30000} step={100} aria-label="Fade out (ms)" value={m.fadeOutMs} onChange={(e) => setM({ ...m, fadeOutMs: Math.max(0, Number(e.target.value) || 0) })} /> ms</label>
        <label>Prelínanie slučky <input type="number" min={0} max={15000} step={100} aria-label="Prelínanie slučky (ms)" value={m.crossfadeMs} onChange={(e) => setM({ ...m, crossfadeMs: Math.max(0, Number(e.target.value) || 0) })} /> ms</label>
      </div>
      <label className="fx-row"><span>Striedať efekty ako playlist</span><Toggle on={m.shuffle} label="Striedať efekty ako playlist" set={(v) => setM({ ...m, shuffle: v })} /></label>
      <button type="button" className="pa-btn gold" disabled={disabled} onClick={() => save(m)}>Uložiť nastavenie hudby</button>
    </div>
  );
}

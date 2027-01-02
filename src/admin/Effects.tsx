import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Dices, Layers, Play, Plus, RefreshCw, Square, Trash2 } from "lucide-react";
import * as a from "@/lib/slot/audio";
import { LAYER_GAIN_MAX, MAX_EFFECTS, MAX_LAYERS, defaultMusic, newFxId, pickEffect, type FxEffect, type FxLayer, type FxMusic } from "@/lib/slot/sound-fx";
import type { EditorJob } from "./editor/AudioEditor";
import type { Backend } from "./editor/backend";
import { isVideoFile, SOUND_ACCEPT } from "./editor/video";
import type { Slot } from "./slots";
import { Card, Slider, Toggle, type Notify } from "./ui";
import "./effects.css";

const AudioEditor = lazy(() => import("./editor/AudioEditor"));
type PoolItem = { src: string; label: string };

export function EffectsPanel({ slot, set, pool, notify, musicSlot }: { slot: Slot; set: number; pool: PoolItem[]; notify: Notify; musicSlot: boolean }) {
  const [, bump] = useState(0);
  const endTimer = useRef(0);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [job, setJob] = useState<EditorJob | null>(null);
  useEffect(() => { void a.loadFxAdmin().then(() => a.restoreLocalLayers()).then(() => bump((n) => n + 1)); }, []);
  useEffect(() => () => { window.clearTimeout(endTimer.current); a.stopFxPreview(); }, []);
  const saved = a.getFxSlot(slot.id, set);
  const derived = useMemo<FxEffect[]>(() => pool.slice(0, MAX_EFFECTS).map((p, i) => ({
    id: "d" + i, label: "", weight: 1,
    layers: [{ id: "l" + i, src: p.src, label: p.label, gain: 1, offsetMs: 0 }],
  })), [pool]);
  const effects = saved ? saved.effects : derived;
  const music = saved?.music ?? (musicSlot ? defaultMusic(slot.id, true) : null);
  const local = a.isFxLocal();

  const persist = async (next: FxEffect[], m: FxMusic | null = music, msg = "Efekty sú uložené.") => {
    setBusy(true);
    const err = await a.saveFxSlot(slot.id, set, { effects: next, music: musicSlot ? m : null });
    setBusy(false);
    bump((n) => n + 1);
    notify(err ?? (a.isFxLocal() ? "Náhľad: uložené len v tomto zariadení, kým nebude schválená migrácia." : msg), !err);
  };
  const edit = (fn: (list: FxEffect[]) => FxEffect[]) => persist(fn(structuredClone(effects)));
  const move = (i: number, d: number) => edit((list) => { const j = i + d; if (j < 0 || j >= list.length) return list; [list[i], list[j]] = [list[j], list[i]]; return list; });

  const play = async (id: string, layers: FxLayer[], restart = false) => {
    window.clearTimeout(endTimer.current);
    if (playing === id && !restart) { a.stopFxPreview(); setPlaying(""); return; }
    setPlaying(id);
    const loop = musicSlot && Boolean(music?.loop);
    let ok = false;
    try { ok = await a.previewFxEffect(slot.id, set, layers, loop); } catch { ok = false; }
    if (!ok) { setPlaying(""); notify("Zvuk sa nepodarilo načítať, skús to znova.", false); return; }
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
  const labelOf = (l: FxLayer) => l.label || a.layerLabel(l.src) || pool.find((p) => p.src === l.src)?.label || l.src;
  const totalWeight = effects.reduce((s, e) => s + (e.layers.length ? Math.max(0, e.weight) : 0), 0);

  return (
    <Card className="fx-card" title={"Efekty (" + effects.length + ")"} sub="Pri spustení hra náhodne vyberie jeden efekt. Vrstvy efektu zaznejú spolu.">
      {local ? <p className="fx-local">Náhľad bez migrácie: zmeny efektov ostávajú len v tomto zariadení a hra ich ešte nedostane.</p> : null}
      <div className="fx-toolbar">
        <button type="button" className="pa-btn gold" disabled={busy || effects.length >= MAX_EFFECTS} onClick={() => void edit((list) => [...list, { id: newFxId(), label: "", weight: 1, layers: [] }])}><Plus size={16} />Pridať efekt</button>
        <button type="button" className="pa-btn" disabled={!effects.some((e) => e.layers.length)} onClick={() => void randomTest()}><Dices size={16} />Náhodný výber</button>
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
              <button type="button" className="pa-play" aria-label={"Prehrať Efekt " + (i + 1)} disabled={!e.layers.length} onClick={() => void play("fx" + e.id, e.layers)}>{playing === "fx" + e.id ? <Square size={14} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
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
              <p className="fx-cap"><Layers size={14} />Vrstvy ({e.layers.length})</p>
              {e.layers.map((l, k) => (
                <div key={l.id} className="fx-layer" data-layer={k + 1}>
                  <div className="fx-layer-h">
                    <button type="button" className="pa-play sm" aria-label={"Prehrať vrstvu " + (k + 1) + " efektu " + (i + 1)} onClick={() => void play("l" + l.id, [{ ...l, offsetMs: 0 }])}>{playing === "l" + l.id ? <Square size={12} fill="currentColor" /> : <Play size={14} fill="currentColor" />}</button>
                    <b>Vrstva {k + 1}</b><span>{labelOf(l)}</span>
                    <button type="button" className="pa-icon" aria-label={"Nahradiť vrstvu " + (k + 1) + " efektu " + (i + 1)} onClick={() => openEditor(async (key) => { await edit((list) => { list[i].layers[k] = { ...list[i].layers[k], src: key, label: a.layerLabel(key) }; return list; }); }, l.src.startsWith("xl_") ? l.src : undefined)}><RefreshCw size={15} /></button>
                    <button type="button" className="pa-icon" aria-label={"Odstrániť vrstvu " + (k + 1) + " efektu " + (i + 1)} onClick={() => void edit((list) => { list[i].layers = list[i].layers.filter((_, j) => j !== k); return list; })}><Trash2 size={15} /></button>
                  </div>
                  <div className="fx-layer-c">
                    <Slider value={Math.round(l.gain * 100)} max={LAYER_GAIN_MAX * 100} mark={100} label={"Hlasitosť vrstvy " + (k + 1) + " efektu " + (i + 1)} set={(n) => { void edit((list) => { list[i].layers[k].gain = n / 100; return list; }); }} />
                    <label className="fx-off">Štart <input type="number" min={0} max={10000} step={10} aria-label={"Oneskorenie vrstvy " + (k + 1) + " efektu " + (i + 1)} defaultValue={l.offsetMs}
                      onBlur={(ev) => { const v = Math.max(0, Math.min(10000, Math.round(Number(ev.target.value) || 0))); if (v !== l.offsetMs) void edit((list) => { list[i].layers[k].offsetMs = v; return list; }); }} /> ms</label>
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
